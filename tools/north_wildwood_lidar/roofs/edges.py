"""Find cross-sections bracketing a footprint with elevated and lower returns."""

import json
from pathlib import Path

import numpy as np
import shapely as sh
from scipy.spatial import cKDTree

from measure import frame
from tiles import read


def cross_sections(uvz, dims, height, eaves):
    z = uvz[:, 2]
    high = (z > eaves) & (z < height + 0.85)
    low = z < eaves - 0.48
    found = []
    for k in [0, 1]:
        m = 1 - k
        n = max(4, round(dims[m] * 0.84 / 1.35))
        bins = np.floor((uvz[:, m] / (0.84 * dims[m]) + 0.5) * n).astype(int)
        valid = (bins >= 0) & (bins < n)
        for sign in [-1, 1]:
            d = uvz[:, k] * sign - dims[k] * 0.5
            top = valid & high & (d > -3) & (d < 2.0)
            support = np.bincount(bins[top], minlength=n) >= 2
            peak = np.full(n, -np.inf)
            np.maximum.at(peak, bins[top], d[top])
            near = valid & low & (d < 2.5) & (d > peak[np.clip(bins, 0, n - 1)])
            out = np.full(n, np.inf)
            np.minimum.at(out, bins[near], d[near])
            ok = support & (out - peak < 1.55) & (peak > -1.95)
            indices = np.where(ok)[0]
            found.append(
                [n, np.round(np.column_stack([indices, peak[ok], out[ok]]), 3).tolist()]
            )
    return found


def gather(source, work):
    d, polys = read(source)
    info = [f["properties"] for f in d["features"]]
    result = [{} for p in polys]
    frames = [frame(p) for p in polys]
    for year in [2019, 2020, 2022]:
        _, geoms = read(source, year)
        ctr = sh.get_coordinates(sh.centroid(geoms))
        city = sh.STRtree(geoms)
        grid = (ctr // 320).astype(int)
        files = [
            np.load(t, mmap_mode="r")
            for t in sorted((work / "points" / str(year)).glob("*.npy"))
        ]
        bb = np.array([[*f[:, :2].min(0), *f[:, :2].max(0)] for f in files])
        for x, b in np.unique(grid, axis=0):
            ix = np.flatnonzero((grid[:, 0] == x) & (grid[:, 1] == b))
            l, v, r, t = sh.total_bounds(geoms[ix]) + [-7, -7, 7, 7]
            blocks = []
            for tile, (x0, y0, x1, y1) in zip(files, bb):
                if x0 > r or x1 < l or y0 > t or y1 < v:
                    continue
                pts = tile[
                    (tile[:, 0] >= l)
                    & (tile[:, 0] <= r)
                    & (tile[:, 1] >= v)
                    & (tile[:, 1] <= t),
                    :,
                ]
                if len(pts):
                    blocks.append(pts[pts[:, 5] == 1, :3])
            if not blocks:
                continue
            data = np.concatenate(blocks).astype("f8")
            near = cKDTree(data[:, :2])
            for i in ix:
                p = geoms[i]
                prop = info[i]
                center, axes, dims = frames[i]
                c = center + ctr[i] - sh.get_coordinates(polys[i].centroid)[0]
                pts = data[near.query_ball_point(c, np.linalg.norm(dims * 0.5 + 3.2))]
                if len(pts) < 8:
                    continue
                for j in city.query(p, predicate="dwithin", distance=3.3):
                    if j == i:
                        continue
                    q = geoms[j]
                    if p.intersection(q).area < 0.45 * min(p.area, q.area):
                        pts = pts[~sh.contains_xy(q, *pts[:, :2].T)]
                if len(pts) < 8:
                    continue
                grade = prop["lidarGroundM"]
                if grade is None:
                    outside = pts[~sh.contains_xy(p.buffer(0.7), *pts[:, :2].T)]
                    if len(outside) < 10:
                        continue
                    grade = float(np.percentile(outside[:, 2], 25))
                height = prop["calculatedHeightM"] or 5.0
                inset = pts[sh.contains_xy(p.buffer(-0.45), *pts[:, :2].T)]
                if len(inset) < 8:
                    continue
                check = float(np.percentile(inset[:, 2], 95) - grade)
                if (
                    check < 1.85
                    or abs(check - height) > max(1.75, 0.22 * height)
                    and prop["lidarYear"]
                ):
                    continue
                uvz = np.column_stack(((pts[:, :2] - c) @ axes, pts[:, 2] - grade))
                elevated = inset[:, 2] - grade
                elevated = elevated[
                    (elevated > max(1.7, height * 0.45)) & (elevated < height + 1.0)
                ]
                if len(elevated) < 8:
                    continue
                eaves = max(
                    1.68,
                    height * 0.45,
                    min(height * 0.70, np.percentile(elevated, 14) - 0.50),
                )
                result[i][year] = cross_sections(uvz, dims, height, eaves)
        print(year, sum(year in r for r in result), flush=True)
    (work / "strips.json").write_text(
        json.dumps(result, separators=(",", ":"), allow_nan=False)
    )


if __name__ == "__main__":
    import sys

    gather(*map(Path, sys.argv[1:]))
