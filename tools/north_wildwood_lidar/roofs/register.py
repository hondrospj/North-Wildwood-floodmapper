"""Use other buildings' point-cloud eaves as controls for image displacement.
All coordinates in metres, except the NJ state plane raster in survey feet.
"""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import shapely as sh
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

from measure import frame
from tiles import ORIGIN, read


def mosaic(work):
    img = np.zeros((13400, 8250, 3), np.uint8)
    for record in json.loads((work / "ortho/manifest.json").read_bytes()):
        tile = work / "ortho" / (record["key"] + ".jpg")
        if hashlib.sha256(tile.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError(tile)
        l, b, r, t = record["bounds"]
        img[69800 - t : 69800 - b, l - 402600 : r - 402600] = np.asarray(
            Image.open(tile)
        )
    return img


def sections(row, k):
    near = []
    for edges in row.values():
        n, intervals = edges[k]
        if not intervals:
            continue
        for idx, high, low in intervals:
            near.append([(idx + 0.5) / n, (high + low) / 2.0, low - high])
    if not near:
        return [0.0, 0.0, 0.0, 0.0]
    a, m, gap = np.array(near).T
    mid = np.median(m)
    dev = np.abs(m - mid)
    keep = dev < 0.58
    if not keep.any():
        return [0.0, 0.0, len(m), float(np.median(gap))]
    certainty = (
        min(1, len(m) / 4)
        * min(1, np.ptp(a) * 2)
        * min(1, (keep.mean() / 0.8) ** 2)
        * min(1, 0.36 / (np.percentile(dev, 75) + 0.02))
        * min(1, 0.75 / max(0.01, np.median(gap)))
    )
    return [float(np.median(m[keep])), certainty, len(m), np.median(gap)]


D = np.arange(-65, 66) * 0.10
T = Transformer.from_crs(6347, 6527, always_xy=True)


def address(xy):
    x, y = T.transform(*(xy + ORIGIN).T)
    return np.array([69800 - y - 0.5, x - 402600 - 0.5])


def profile(img, c, axis, dims):
    """Sample gradients normal to each envelope side in its own direction."""
    response = []
    for j in range(4):
        k = j // 2
        s = 1 if j % 2 else -1
        tangents = np.linspace(-0.388, 0.388, min(72, max(15, int(dims[1 - k] * 2.5))))
        xy = (
            c
            + (axis[:, 1 - k] * dims[1 - k]) * tangents[:, None, None]
            + (axis[:, k] * s) * (D[:, None] + dims[k] / 2)
        )
        idx = address(xy.reshape(-1, 2))
        rgb = (
            np.stack([map_coordinates(img[:, :, i], idx, order=1) for i in range(3)], 1)
            .reshape(len(tangents), len(D), 3)
            .astype(float)
        )
        # Trim the brightest shadow boundaries and avoid a single bright chimney.
        contrast = np.linalg.norm(rgb[:, 4:] - rgb[:, :-4], axis=2) / np.sqrt(3)
        strong = np.clip(contrast, 0, 60).mean(0)
        response.append(np.pad(strong, (2, 2)))
    return response


def stats(a):
    return np.round(np.percentile(a, [5, 25, 50, 75, 95], axis=0), 2)


def align(source, work):
    d, polys = read(source)
    strips = json.loads((work / "strips.json").read_bytes())
    img = mosaic(work)
    boxes = [frame(p) for p in polys]
    centers, axes, dims = map(np.array, zip(*boxes))
    normal = np.stack(
        [-axes[:, :, 0], axes[:, :, 0], -axes[:, :, 1], axes[:, :, 1]], axis=1
    )
    height = np.array(
        [f["properties"]["calculatedHeightM"] or 0.0 for f in d["features"]]
    )
    qual = np.array(
        [
            not f["properties"].get("sameRoofAs") and f["properties"]["lidarYear"]
            for f in d["features"]
        ],
        float,
    )
    rect = sh.area(polys) / np.prod(dims, axis=1)
    br = np.array([[sections(row, j) for j in range(4)] for row in strips])
    cache = work / "profiles.npy"
    if not cache.exists():
        np.save(cache, np.array([profile(img, *item) for item in boxes]))
    E = np.load(cache)
    print(
        "Profile support and gradient",
        stats(br[:, :, 1].mean(1)),
        stats(E.max(2).mean(1)),
        flush=True,
    )
    # Each building votes for plausible local viewing angles using four independent edges.
    # Magnitude varies with height. Never use a target's own colour edges to calibrate it.
    norm = (E - E.mean(2)[:, :, None]) / (E.std(2)[:, :, None] + 2)
    choices = (
        np.array(
            np.meshgrid(np.arange(-0.40, 0.401, 0.02), np.arange(-0.40, 0.401, 0.02))
        )
        .reshape(2, -1)
        .T
    )
    controls = (
        (height > 2.5)
        & (height < 20)
        & (rect > 0.9)
        & (br[:, :, 1].mean(1) > 0.48)
        & (qual > 0)
    )
    votes = np.zeros((len(boxes), len(choices)), dtype="f4")
    for i in np.flatnonzero(controls):
        pos = normal[i] @ choices.T * height[i] + br[i, :, 0, None]
        for j in range(4):
            votes[i] += (
                np.clip(np.interp(pos[j], D, norm[i, j], left=-1, right=-1), -0.9, 3.4)
                * br[i, j, 1]
            )
    rows = np.flatnonzero(controls)
    tree = cKDTree(centers[rows])
    dist, ids = tree.query(centers, k=25)
    angles = np.zeros_like(centers)
    stability = np.zeros(len(centers))
    for i in range(len(boxes)):
        nbr = rows[ids[i]]
        weights = np.exp(-dist[i] / 33) * (nbr != i)
        weighted = votes[nbr] * weights[:, None]
        score = weighted.sum(0) / max(np.sum(weights), 0.01)
        best = np.argmax(score)
        angles[i] = choices[best]
        stability[i] = score[best]
    print("Camera calibration", len(rows), stats(angles), stats(stability), flush=True)
    offsets = angles * np.where(height > 0, height, 6.5)[:, None]
    matches = np.zeros((len(boxes), 4, 3))
    colors = []
    for i, poly in enumerate(polys):
        shft = offsets[i]
        for j in range(4):
            along = normal[i, j] @ shft
            anchor = br[i, j, 0] if br[i, j, 1] > 0.28 else 0.0
            signed = D - along
            # Score a measured brightness break, never pull it towards the model position.
            valid = abs(signed - anchor) < 1.18
            if not valid.any():
                continue
            peak = np.argmax(np.where(valid, E[i, j], -1))
            matches[i, j] = [signed[peak], norm[i, j, peak], E[i, j, peak]]
        c, axis, size = boxes[i]
        grid = (
            np.array(
                np.meshgrid(
                    *[
                        np.linspace(-0.33, 0.33, min(42, max(9, int(v * 1.5))))
                        for v in size
                    ]
                )
            )
            .reshape(2, -1)
            .T
        )
        xy = c + (grid * size) @ axis.T
        inside = sh.contains_xy(poly, *xy.T)
        nx, ny = np.rint(address(xy[inside] + shft)).astype(int)
        rgb = img[nx, ny].astype(float)
        rgb = rgb[rgb.max(1) > 12]
        colors.append(
            np.median(rgb, axis=0).round().astype(int).tolist() if len(rgb) > 10 else []
        )
    delta = matches[:, :, 0] - br[:, :, 0]
    reliable = (
        (br[:, :, 1] > 0.55) & (matches[:, :, 1] > 1.05) & (matches[:, :, 2] > 12)
    )
    print(
        "Edge differences",
        reliable.sum(),
        stats(abs(delta[reliable])),
        stats(
            abs(
                (
                    matches[:, :, 0]
                    + np.einsum("ijk,ik->ij", normal, offsets)
                    - br[:, :, 0]
                )[reliable]
            )
        ),
    )
    result = []
    for i in range(len(boxes)):
        result.append(
            {
                "shift": offsets[i].round(2).tolist(),
                "match": round(float(stability[i]), 3),
                "rgb": colors[i],
                "bracket": br[i].round(3).tolist(),
                "image": matches[i].round(3).tolist(),
            }
        )
    (work / "alignment.json").write_text(
        json.dumps(result, separators=(",", ":"), allow_nan=False)
    )


if __name__ == "__main__":
    align(*map(Path, sys.argv[1:]))
