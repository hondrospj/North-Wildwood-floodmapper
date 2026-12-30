"""Collect spatially balanced roof returns at the chosen epoch for each released outline."""

from pathlib import Path

import numpy as np
import shapely as sh
from scipy.spatial import cKDTree

from measure import cell_sample, coherent
from tiles import read


def samples(source, work):
    d, polys = read(source)
    out = [np.empty((0, 3)) for p in polys]
    for y in [2019, 2020, 2022]:
        _, geoms = read(source, y)
        ids = np.array(
            [
                i
                for i, f in enumerate(d["features"])
                if f["properties"]["lidarYear"] == y
                and not f["properties"].get("sameRoofAs")
            ]
        )
        ctr = sh.get_coordinates(sh.centroid(geoms))
        tree = sh.STRtree(geoms)
        grid = (ctr[ids] // 320).astype(int)
        files = [
            np.load(t, mmap_mode="r")
            for t in sorted((work / "points" / str(y)).glob("*.npy"))
        ]
        bb = np.array([[*f[:, :2].min(0), *f[:, :2].max(0)] for f in files])
        for x, b in np.unique(grid, axis=0):
            ix = ids[(grid[:, 0] == x) & (grid[:, 1] == b)]
            l, v, r, t = sh.total_bounds(geoms[ix]) + [-4, -4, 4, 4]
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
                    blocks.append(pts[(pts[:, 3] == 1) & (pts[:, 5] == 1), :3])
            data = np.concatenate(blocks).astype("f8")
            near = cKDTree(data[:, :2])
            for i in ix:
                p = geoms[i]
                prop = d["features"][i]["properties"]
                grade = prop["lidarGroundM"]
                radius = (
                    np.linalg.norm(sh.get_coordinates(p) - ctr[i], axis=1).max() + 2
                )
                pts = data[near.query_ball_point(ctr[i], radius)]
                pts = pts[
                    (pts[:, 2] > grade + 1.65) & (pts[:, 2] < prop["lidarRoofM"] + 2.5)
                ]
                pts = pts[sh.contains_xy(p.buffer(1.85), *pts[:, :2].T)]
                for j in tree.query(p, predicate="dwithin", distance=2):
                    if j == i:
                        continue
                    q = geoms[j]
                    if p.intersection(q).area < 0.45 * min(p.area, q.area):
                        pts = pts[~sh.contains_xy(q, *pts[:, :2].T)]
                if len(pts) < 8:
                    continue
                pts = pts[np.lexsort((pts[:, 2], pts[:, 1], pts[:, 0]))]
                pts = pts[coherent(pts)]
                pts = pts[sh.contains_xy(p.buffer(-0.22), *pts[:, :2].T)]
                if not len(pts):
                    continue
                pts = cell_sample(pts, 4)
                pts[:, :2] += ctr[i] * -1 + sh.get_coordinates(polys[i].centroid)[0]
                pts[:, 2] -= grade
                out[i] = pts
        print(
            y,
            len(ids),
            sum(len(out[i]) for i in ids),
            min(len(out[i]) for i in ids),
            flush=True,
        )
    np.savez(
        work / "samples.npz",
        xyz=np.concatenate(out),
        offset=np.cumsum([0] + [len(a) for a in out]),
    )


if __name__ == "__main__":
    import sys

    samples(*map(Path, sys.argv[1:]))
