"""Conform roof facets to real outlines and evaluate the resulting triangle surfaces."""

import numpy as np
import shapely as sh
from scipy.spatial import Delaunay, cKDTree
from surfaces import planes, pred, smooth, split


def triangles(poly):
    faces = sh.get_parts(sh.constrained_delaunay_triangles(poly))
    return sh.get_coordinates(faces).reshape(-1, 4, 2)[:, :3]


def indexed(tris):
    xy, index = np.unique(np.round(tris.reshape(-1, 2), 5), axis=0, return_inverse=True)
    cells = index.reshape(-1, 3)
    a, b, c = xy[cells].transpose(1, 0, 2)
    twice = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (
        c[:, 0] - a[:, 0]
    )
    cells[twice < 0] = cells[twice < 0, ::-1]
    return xy, cells[np.abs(twice) > 1e-10]


def planar(poly, m):
    # Each plane owns the portion where it is lower than all its peers.
    P = planes(m)
    facets = []
    for i, a in enumerate(P):
        region = poly
        for j, b in enumerate(P):
            if i == j:
                continue
            u = a - b
            norm = np.linalg.norm(u[:2])
            v = u[:2] / norm
            point = -u[2] / norm * v
            along = np.array([-v[1], v[0]]) * 1000
            side = sh.Polygon(
                [
                    point - along,
                    point + along,
                    point + along - v * 1000,
                    point - along - v * 1000,
                ]
            )
            region = region.intersection(side)
        if region.area > 1e-7:
            facets.append(triangles(region))
    xy, cells = indexed(np.concatenate(facets))
    return xy, cells, pred(m, xy)


def patchwork(poly, xy, z, H):
    # An adaptive network preserves multi-level sections. Add vertices where the
    # points disagree with a coarse network rather than terracing every return.
    spacing = np.clip(np.sqrt(poly.area / 180.0), 0.85, 2.6)
    edge = sh.get_coordinates(sh.segmentize(poly, spacing * 1.24))
    xy0 = np.unique(edge, axis=0)
    inside = sh.contains_xy(poly.buffer(-0.22), *xy.T)
    candidates = xy[inside]
    target = smooth(xy, z, candidates) if len(candidates) else np.empty(0)
    for factor in (2.7, 1.5, 0.89, 0.58):
        if not len(candidates):
            break
        dist = cKDTree(xy0).query(candidates)[0]
        available = dist >= factor * spacing
        if not available.any():
            continue
        trial = Delaunay(xy0)
        node = smooth(xy, z, xy0)
        idx = trial.find_simplex(candidates)
        xform = trial.transform[idx]
        uv = np.einsum("nij,nj->ni", xform[:, :2], candidates - xform[:, 2])
        estimate = (
            node[trial.simplices[idx]] * np.column_stack([uv, 1 - uv.sum(1)])
        ).sum(1)
        error = np.abs(estimate - target)
        score = (np.minimum(error, 1.2) + 0.035) * np.sqrt(dist)
        allowed = available & ((error > 0.092) | (dist > spacing * 2.4))
        extra = []
        if not allowed.any():
            continue
        for j in np.argsort(-score):
            if not allowed[j]:
                continue
            extra.append(candidates[j])
            allowed &= (
                np.sum((candidates - candidates[j]) ** 2, axis=1)
                > (spacing * factor) ** 2
            )
            if len(extra) > 120:
                break
        if not extra:
            break
        xy0 = np.vstack([xy0, extra])
    # Bisect missing boundary constraints until every edge of every ring is
    # an actual edge of the network. This avoids hairline seams and phantom
    # interior walls caused by intersecting nearly collinear floating vertices.
    rings = [
        np.asarray(r.coords)[:-1]
        for part in sh.get_parts(sh.segmentize(poly, spacing * 1.24))
        for r in [part.exterior, *part.interiors]
    ]
    seed_count = len(np.unique(edge, axis=0))
    for _ in range(9):
        uv = np.concatenate(rings + [xy0[seed_count:]])
        cells = Delaunay(uv).simplices
        pairs = np.concatenate((cells[:, [0, 1]], cells[:, [1, 2]], cells[:, [2, 0]]))
        key = np.sort(pairs, axis=1) @ np.array([len(uv), 1])
        start = 0
        next_rings = []
        done = True
        for ring in rings:
            ids = np.arange(start, start + len(ring))
            segment = np.sort(np.column_stack((ids, np.roll(ids, -1))), axis=1)
            missing = ~np.isin(segment @ np.array([len(uv), 1]), key)
            start += len(ring)
            if missing.any():
                mid = (ring + np.roll(ring, -1, axis=0)) * 0.5
                which = np.flatnonzero(missing)
                ring = np.insert(ring, which + 1, mid[which], axis=0)
                done = False
            next_rings.append(ring)
        if done:
            break
        rings = next_rings
    else:
        raise ValueError("ring constraints")
    centers = uv[cells].mean(1)
    areas = sh.area(sh.polygons(uv[cells]))
    idx = cells[sh.contains_xy(poly, *centers.T) & (areas > 1e-7)]
    values = smooth(xy, z, uv)
    return uv, idx, np.clip(values, max(1.65, H * 0.35), H + 0.36)


def outer(faces):
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    _, ix, n = np.unique(
        np.sort(e, axis=1), axis=0, return_index=True, return_counts=True
    )
    assert n.max() <= 2
    return e[ix[n == 1]]


def sample(xy, faces, z, q):
    # Barycentric audit independent of the estimator and vertex generation.
    tri = xy[faces]
    low = tri.min(1) - 0.0001
    high = tri.max(1) + 0.0001
    out = np.full(len(q), np.nan)
    for j in range(0, len(q), 384):
        coords = q[j : j + 384]
        p, f = np.where(
            (coords[:, 0, None] >= low[:, 0])
            & (coords[:, 1, None] >= low[:, 1])
            & (coords[:, 0, None] <= high[:, 0])
            & (coords[:, 1, None] <= high[:, 1])
        )
        if not len(p):
            continue
        A = tri[f, 1:] - tri[f, :1]
        delta = coords[p] - tri[f, 0]
        uv = np.linalg.solve(A.transpose(0, 2, 1), delta[:, :, None])[:, :, 0]
        bary = np.column_stack((1 - uv.sum(1), uv))
        k = bary.min(1) >= -1e-5
        out[j + p[k]] = (z[faces[f[k]]] * bary[k]).sum(1)
    return out


def construct(poly, m, xy, z, H):
    ok = (z > max(1.45, 0.34 * H)) & (z < H + 1.1)
    coords, zz = xy[ok], z[ok]
    test = split(coords)
    if m[0] == "piecewise":
        vertices, faces, values = patchwork(poly, coords[~test], zz[~test], H)
    else:
        vertices, faces, values = planar(poly, m)
    sides = outer(faces)
    area = sh.area(sh.polygons(vertices[faces])).sum()
    perimeter = np.linalg.norm(
        vertices[sides[:, 0]] - vertices[sides[:, 1]], axis=1
    ).sum()
    if abs(area - poly.area) > 0.02 or abs(perimeter - poly.length) > 0.04:
        raise ValueError("boundary")
    if min(values) < 1.42 or max(values) > H + 1:
        raise ValueError("range")
    if m[0] == "unresolved":
        return vertices, faces, values, None
    q = coords[test]
    forecast = sample(vertices, faces, values, q)
    valid = np.isfinite(forecast)
    if valid.sum() < max(4, len(q) * 0.82):
        raise ValueError("support")
    error = abs(forecast[valid] - zz[test][valid])
    median, p85 = np.percentile(error, [50, 85])
    summary = [
        int(valid.sum()),
        round(float(median), 3),
        round(float(p85), 3),
        round(float(np.median(abs(zz[test][valid] - H))), 3),
    ]
    return vertices, faces, values, summary
