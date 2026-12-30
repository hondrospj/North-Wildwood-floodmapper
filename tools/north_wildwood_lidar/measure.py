"""Estimate roof heights and test mapped outlines against independent point clouds."""

import json
import sys
from pathlib import Path

import numpy as np
import shapely as s
from scipy.spatial import cKDTree

from crosscheck import control
from tiles import read


def frame(g):
    r = g.minimum_rotated_rectangle
    xy = np.array(r.exterior.coords)[:3]
    d = np.diff(xy, axis=0)
    length = np.linalg.norm(d, axis=1)
    order = np.argsort(-length)
    return (xy[0] + xy[2]) / 2, (d / length[:, None])[order].T, length[order]


def coherent(xyz):
    """Require spatial support and local planarity. No isolated antenna or tree peaks."""
    delta, ids = cKDTree(xyz[:, :2]).query(xyz[:, :2], k=8)
    offsets = xyz[ids] - xyz[:, None, :]
    X, Y, Z = offsets.transpose(2, 0, 1)
    A = (X * X).sum(1)
    B = (X * Y).sum(1)
    C = (Y * Y).sum(1)
    D = (X * Z).sum(1)
    E = (Y * Z).sum(1)
    den = A * C - B * B
    dx = (C * D - B * E) / np.maximum(den, 1e-8)
    dy = (A * E - B * D) / np.maximum(den, 1e-8)
    residual = np.abs(Z - dx[:, None] * X - dy[:, None] * Y)
    return (
        ((residual < 0.19).sum(1) >= 7)
        & (den > 0.01)
        & (dx * dx + dy * dy < 1.65)
        & (delta[:, 7] < 1.85)
    )


def outline_check(uvz, half, zlow, zhigh):
    """Bracket eaves between rooftop hits and lower returns in independent strips.
    Reject weak, ragged and partially occluded edges rather than growing a polygon
    to an unrelated roof. Distances are relative to the original oriented box.
    """
    uv = uvz[:, :2]
    z = uvz[:, 2]
    top = (z >= zlow - 0.65) & (z < zhigh + 0.6)
    below = z < zlow - 1.1
    if np.sum(top) < 15:
        return {}
    shifts = []
    deviations = []
    counts = []
    gaps = []
    for k in [0, 1]:
        n = max(3, min(26, round(1.72 * half[1 - k] / 2.1)))
        ind = np.floor((uv[:, 1 - k] / (0.86 * half[1 - k]) + 1) * n / 2).astype(int)
        inside = (ind >= 0) & (ind < n)
        for sign in [-1, 1]:
            d = uv[:, k] * sign - half[k]
            # Closest low return outside the observed roof edge. At least two
            # elevated points in the strip and a closely spaced pair required.
            selected = inside & top & (d >= -2.1) & (d <= 1.65)
            if not selected.any():
                return {}
            count = np.bincount(ind[selected], minlength=n)
            peaks = np.full(n, -np.inf)
            np.maximum.at(peaks, ind[selected], d[selected])
            edges = np.full(n, np.inf)
            out = inside & below & (d > peaks[ind.clip(0, n - 1)]) & (d < 1.8)
            np.minimum.at(edges, ind[out], d[out])
            use = (count >= 2) & ((edges - peaks) < 1.05) & (peaks > -1.7)
            if use.sum() < 3:
                return {}
            offsets = (peaks[use] + edges[use]) / 2
            offset = np.median(offsets)
            shifts.append(offset)
            deviations.append(np.percentile(abs(offsets - offset), 80))
            counts.append(float(use.sum() / n))
            gaps.append(np.median(edges[use] - peaks[use]))
    return {
        "edges": np.round(shifts, 3).tolist(),
        "spread": round(float(max(deviations)), 3),
        "edgeSupport": round(min(counts), 3),
        "gap": round(float(max(gaps)), 3),
    }


def cell_sample(data, scale):
    # Spatial-tree enumeration order varies with nearby tile buffers. Use
    # the median observed Z per cell and a deterministic XY tie-break.
    cells = np.floor(data[:, 0] * scale) * 50000 + np.floor(data[:, 1] * scale)
    order = np.lexsort((data[:, 1], data[:, 0], data[:, 2], cells))
    keys = cells[order]
    starts = np.r_[0, np.flatnonzero(keys[1:] != keys[:-1]) + 1]
    counts = np.diff(np.r_[starts, len(keys)])
    return data[order[starts + counts // 2]]


def measure(poly, neighbors, raw):
    if len(raw) == 0:
        return {}
    center, axes, dims = frame(poly)
    xy = raw[:, :2]
    outside = ~s.contains_xy(poly, *xy.T)
    # Exclude all neighboring polygons from ground and edge searches.
    other = np.zeros(len(raw), bool)
    # Nested vector-tile outlines can describe the same physical roof. Test
    # each in its own interior. Keep neighboring roofs out of the search.
    any_other = other.copy()
    for n in neighbors:
        inside = s.contains_xy(n, *xy.T)
        any_other |= inside
        if not n.intersects(poly) or n.intersection(poly).area < 0.45 * min(
            n.area, poly.area
        ):
            other |= inside
    ground = raw[(raw[:, 3] == 2) & outside & ~any_other, :3]
    result = {"inside": int((~outside).sum())}
    if len(ground) < 8:
        return result
    dist = s.distance(poly, s.points(ground[:, :2]))
    available = dist[dist >= 0.15]
    if len(available) < 8:
        return result
    radius = min(
        12,
        max(
            3.5,
            np.partition(available, min(59, len(available) - 1))[
                min(59, len(available) - 1)
            ]
            + 0.15,
        ),
    )
    ground = ground[(dist >= 0.15) & (dist <= radius)]
    if len(ground) < 8:
        return result
    # One vote per metre cell keeps a denser flight line from dominating the grade.
    sample = cell_sample(ground, 1)
    z = sample[:, 2]
    base = np.median(z)
    angle = np.arctan2(sample[:, 1] - center[1], sample[:, 0] - center[0])
    sectors = len(set(np.floor(angle * 4 / np.pi)))
    result.update(
        base=float(base),
        ground=len(ground),
        groundCells=len(z),
        groundRange=float(np.ptp(np.percentile(z, [10, 90]))),
        sectors=sectors,
        radius=float(radius),
    )
    # Ground-classified points inside the outline are useful negative evidence.
    first = raw[
        (raw[:, 3] == 1)
        & (raw[:, 5] == 1)
        & (raw[:, 2] > base + 1.65)
        & (raw[:, 2] < base + 95)
        & ~other
    ]
    if len(first) < 10:
        return result
    close = s.contains_xy(poly.buffer(1.85), *first[:, :2].T)
    first = first[close]
    first = first[np.lexsort((first[:, 4], first[:, 2], first[:, 1], first[:, 0]))]
    if len(first) < 10:
        return result
    roof = first[coherent(first[:, :3])]
    if len(roof) < 8:
        return result
    inset = min(0.5, dims[1] * 0.075)
    core = poly.buffer(-inset)
    good = roof[s.contains_xy(core, *roof[:, :2].T)]
    if len(good) < 7:
        return result
    # Sample spatially, not by return density. Keep a single point per 25 cm cell.
    p = cell_sample(good, 4)
    # Equal-area coverage detects displaced outlines and point-cloud boundaries.
    u, v, w, t = core.bounds
    step = min(1.0, max(0.45, min(dims) / 6))
    xx, yy = np.meshgrid(
        np.arange(u + step / 2, w, step), np.arange(v + step / 2, t, step)
    )
    ok = s.contains_xy(core, xx, yy)
    probe = np.column_stack((xx[ok], yy[ok]))
    if not len(probe):
        return result
    ds = cKDTree(p[:, :2]).query(probe)[0]
    cover = float(np.mean(ds <= 0.95))
    # Use upper supported roof surface. Ignore small areas of mechanical equipment.
    q = np.percentile(p[:, 2], [5, 25, 50, 90, 97, 99])
    high = p[p[:, 2] >= q[4] - 0.45]
    upper = np.max(
        cKDTree(high[:, :2]).query_ball_point(high[:, :2], 1.6, return_length=True)
    )

    footprint = roof[s.contains_xy(poly, *roof[:, :2].T)]
    areaRatio = poly.area / np.prod(dims)
    # First returns must be broadly distributed along both footprint axes.
    extent = np.ptp((footprint[:, :2] - center) @ axes, axis=0) / dims
    unoccluded = ~other & ~outside
    total = max(1, int((unoccluded & (raw[:, 5] == 1)).sum()))
    points01 = good[good[:, 4] == 1]
    result.update(
        n=len(p),
        height=float(q[4] - base),
        roof=float(q[4]),
        low=float(q[0]),
        mid=float(q[2]),
        q90=float(q[3]),
        q99=float(q[5]),
        coverage=cover,
        extent=extent.tolist(),
        support=int(upper),
        single=len(points01) / len(good),
        density=len(p) / core.area,
        ratio=len(footprint) / total,
        groundInside=int((unoccluded & (raw[:, 3] == 2)).sum()),
        rect=float(areaRatio),
    )
    sel = raw[(raw[:, 5] == 1) & (~any_other | (~outside & ~other))]
    uvz = np.column_stack(((sel[:, :2] - center) @ axes, sel[:, 2]))
    result.update(outline_check(uvz, dims / 2, q[0], q[5]))
    # Four independent checks on the reach of roof returns across the building.
    extentCloud = (p[:, :2] - center) @ axes
    result["coreSpan"] = np.round(np.ptp(extentCloud, axis=0), 3).tolist()
    result["upperBase"] = float(q[4] - np.percentile(z, 75))
    result["roofHits"] = len(high)
    result["narrowSpan"] = float(np.ptp(np.percentile(p[:, 2], [20, 80])))
    return result


def run(source, cache, epoch):
    _data, polys = read(source, epoch)
    city = s.STRtree(polys)
    folder = Path(cache) / str(epoch)
    # Spatial partitions include a full search halo across file boundaries.
    tiles = [np.load(f, mmap_mode="r") for f in sorted(folder.glob("*.npy"))]
    bounds = np.array(
        [[*np.min(a[:, :2], axis=0), *np.max(a[:, :2], axis=0)] for a in tiles]
    )
    centroids = s.get_coordinates(s.centroid(polys))
    radii = np.array(
        [
            np.linalg.norm(s.get_coordinates(poly) - c, axis=1).max()
            for c, poly in zip(centroids, polys)
        ]
    )
    grid = (centroids // 320).astype(int)
    records = [{} for _ in polys]
    checks = [{} for _ in polys]
    for x, y in np.unique(grid, axis=0):
        ids = np.where((grid[:, 0] == x) & (grid[:, 1] == y))[0]
        bb = s.total_bounds(polys[ids])
        l, b = bb[:2] - 14
        r, t = bb[2:] + 14
        pieces = []
        for a, (x0, y0, x1, y1) in zip(tiles, bounds):
            if x1 < l or x0 > r or y1 < b or y0 > t:
                continue
            part = a[(a[:, 0] >= l) & (a[:, 0] <= r) & (a[:, 1] >= b) & (a[:, 1] <= t)]
            if len(part):
                pieces.append(part)
        if not pieces:
            continue
        raw = np.concatenate(pieces).astype("f8")
        tree = cKDTree(raw[:, :2])
        for i in ids:
            p = polys[i]
            indices = city.query(p, predicate="dwithin", distance=12)
            select = tree.query_ball_point(centroids[i], radii[i] + 12)
            other = polys[indices[indices != i]]
            points = raw[select]
            if "--check-only" not in sys.argv:
                records[i] = measure(p, other, points)
            checks[i] = control(p, other, points)
        print(epoch, x, y, len(ids), len(raw), flush=True)
    (folder / "control.json").write_text(json.dumps(checks, allow_nan=False))
    if "--check-only" in sys.argv:
        return
    (folder / "measurements.json").write_text(json.dumps(records, allow_nan=False))


if __name__ == "__main__":
    for epoch in sys.argv[3:]:
        if epoch.isdigit():
            run(*sys.argv[1:3], epoch)
