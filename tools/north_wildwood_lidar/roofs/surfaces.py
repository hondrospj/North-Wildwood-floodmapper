"""Validate parametric roof planes against a spatially separate return subset."""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

from measure import frame
from tiles import read


def robust(A, z):
    w = np.ones(len(z))
    for _ in range(5):
        p = np.linalg.lstsq(A * w[:, None], z * w, rcond=None)[0]
        w = np.minimum(1.0, 0.18 / (np.abs(A @ p - z) + 1e-6)) ** 0.55
    return p


def smooth(xy, z, q):
    # Fit a local tangent plane to the nearest returns. Shrink towards the
    # observed range at the eaves. Downweight isolated second levels.
    dist, ids = cKDTree(xy).query(q, k=min(15, len(z)))
    zz = z[ids]
    X, Y = (xy[ids] - q[:, None]).transpose(2, 0, 1)
    W = 1 / (0.09 + dist**2)
    median = np.median(zz, axis=1)
    W /= 1 + np.maximum(np.abs(zz - median[:, None]) - 0.55, 0) ** 2 * 6
    A = np.stack([np.ones_like(X), X, Y], axis=2)
    B = A.transpose(0, 2, 1) * W[:, None, :]
    P = (B @ A) + np.diag([0.0, 0.11, 0.11])
    out = np.linalg.solve(P, B @ zz[:, :, None])[:, 0, 0]
    return np.clip(out, zz.min(1) - 0.32, zz.max(1) + 0.32)


def planes(p):
    kind = p[0]
    h = p[1]
    if kind in ("level", "plane", "unresolved"):
        return np.array([[p[2], p[3], h]])
    if kind.startswith("gable"):
        # Intersecting planes can have different left and right slopes.
        axis = int(kind[-1])
        a = p[2]
        b = p[3]
        offset = p[4]
        along = p[5]
        A = np.array([[a, along, h - a * offset], [-b, along, h + b * offset]])
        return A if axis == 0 else A[:, [1, 0, 2]]
    if kind == "hip":
        a, b, ox, oy, ridge = p[2:]
        return np.array(
            [
                [a, 0, h + a * (ridge - ox)],
                [-a, 0, h + a * (ridge + ox)],
                [0, b, h - b * oy],
                [0, -b, h + b * oy],
            ]
        )
    raise ValueError(kind)


def pred(p, xy):
    m = planes(p)
    return np.min(xy @ m[:, :2].T + m[:, 2], axis=1)


def candidates(xy, z, dims, H):
    n = len(z)
    o = np.ones(n)
    yield ["level", float(np.median(z)), 0.0, 0.0]
    if n < 16:
        return
    slope = robust(np.column_stack((o, xy)), z)
    if 0.055 < np.linalg.norm(slope[1:]) <= 1.35:
        yield ["plane", *map(float, slope)]
    if np.ptp(np.percentile(z, [8, 97])) < 0.32:
        return
    for k in (0, 1):
        a = xy[:, k]
        if np.count_nonzero(a < 0) < 7 or np.count_nonzero(a >= 0) < 7:
            continue
        b = xy[:, 1 - k]
        lim = min(2.2, dims[k] * 0.22)
        rise = np.clip((H - np.percentile(z, 10)) / (dims[k] * 0.43), 0.12, 1.05)

        def difference(v, a=a, b=b):
            h, l, r, t, u = v
            return h + np.minimum(l * (a - t), -r * (a - t)) + u * b - z

        def jac(v, a=a, b=b):
            _, l, r, t, _ = v
            return np.column_stack(
                (
                    o,
                    np.minimum(a - t, 0),
                    -np.maximum(a - t, 0),
                    np.where(a < t, -l, r),
                    b,
                )
            )

        fit = least_squares(
            difference,
            [H, rise, rise, 0, 0],
            jac=jac,
            loss="soft_l1",
            f_scale=0.16,
            bounds=(
                [H - 1.1, 0.085, 0.085, -lim, -0.16],
                [H + 0.7, 1.45, 1.45, lim, 0.16],
            ),
            max_nfev=17,
        )
        v = fit.x
        if min(np.count_nonzero(a < v[3]), np.count_nonzero(a >= v[3])) < max(
            0.12 * n, 6
        ):
            continue
        if abs(v[4]) * dims[1 - k] > 1.5:
            continue
        if max(v[1:3]) / min(v[1:3]) > 4.0:
            continue
        yield ["gable" + str(k), *map(float, v)]
    if n < 42:
        return
    a, b = xy.T
    L, W = dims
    rise = np.clip((H - np.percentile(z, 10)) / (W * 0.44), 0.12, 1.15)
    limits = np.minimum(1.7, dims * 0.17)

    def hip(v):
        h, sl, sw, x, y, r = v
        return h - np.maximum(sl * (abs(a - x) - r), sw * abs(b - y)) - z

    def jac_hip(v):
        _, sl, sw, x, y, r = v
        l = np.abs(a - x) - r
        w = np.abs(b - y)
        xdom = l * sl > w * sw
        return np.column_stack(
            (
                o,
                -l * xdom,
                -w * ~xdom,
                sl * np.sign(a - x) * xdom,
                sw * np.sign(b - y) * ~xdom,
                sl * xdom,
            )
        )

    fit = least_squares(
        hip,
        [H, rise, rise, 0.0, 0.0, max(0, (L - W) / 2)],
        jac=jac_hip,
        loss="soft_l1",
        f_scale=0.15,
        bounds=(
            [H - 0.85, 0.09, 0.09, *-limits, 0],
            [H + 0.85, 1.45, 1.45, *limits, L / 2 - 0.2],
        ),
        max_nfev=20,
    )
    v = fit.x
    if max(v[1:3]) / min(v[1:3]) > 3.5:
        return
    cand = ["hip", *map(float, v)]
    m = planes(cand)
    counts = np.bincount(np.argmin(xy @ m[:, :2].T + m[:, 2], 1), minlength=4)
    if counts.min() >= max(0.025 * n, 3):
        yield cand


def split(xy):
    cells = np.floor(xy / 0.98).astype("i8")
    check = ((cells[:, 0] * 3 + cells[:, 1] * 7) % 11) < 2
    if check.sum() < 5 or (~check).sum() < 12:
        check = np.arange(len(xy)) % 4 == 1
    return check


def score(e):
    return np.mean(np.minimum(abs(e), 1.65)) + 0.24 * np.median(abs(e))


def choose(xy, z, dims, H):
    good = (z > max(1.45, 0.34 * H)) & (z < H + 1.1)
    xy, z = xy[good], z[good]
    n = len(xy)
    unknown = ["unresolved", H, 0.0, 0.0]
    if n < 18:
        return unknown, {"points": n, "reason": "few returns"}
    val = split(xy)
    train = ~val
    q, v = xy[val], z[val]
    x, t = xy[train], z[train]
    if len(v) < 4 or len(t) < 12:
        return unknown, {"points": n, "reason": "few returns"}
    models = list(candidates(x, t, dims, H))
    best = np.inf
    est = None
    tested = None
    if len(x) > 35:
        models.append(["piecewise"])
    for m in models:
        if m[0] == "piecewise":
            err = smooth(x, t, q) - v
            penalty = 0.09
        else:
            err = pred(m, q) - v
            penalty = {
                "level": 0.0,
                "plane": 0.018,
                "gable0": 0.032,
                "gable1": 0.032,
                "hip": 0.047,
            }[m[0]]
            corner = pred(
                m, np.array([[a, b] for a in [-1, 1] for b in [-1, 1]]) * dims * 0.5
            )
            if min(corner) < max(1.45, H * 0.30) or max(corner) > H + 0.8:
                continue
            if m[0] == "level" and abs(m[1] - H) > 0.65:
                continue
        e = score(err) + penalty
        if e < best:
            best, est, tested = e, m, err
    meta = {
        "points": n,
        "held": int(val.sum()),
        "baseError": round(float(np.median(abs(v - H))), 3),
    }
    if est is None:
        return unknown, dict(meta, reason="unsupported eaves")
    median, p85 = np.percentile(abs(tested), [50, 85])
    meta.update(validation=round(float(median), 3), error85=round(float(p85), 3))
    if (
        median > 0.46
        or p85 > 1.5
        or (est[0] != "level" and score(tested) + 0.01 > score(v - H))
    ):
        return unknown, dict(meta, reason="weak prediction")
    # Holdout points are never used to tune a selected surface.
    return est, meta


def process(source, work, start, end):
    d, polys = read(source)
    a = np.load(work / "samples.npz")
    pts = a["xyz"]
    ix = a["offset"]
    res = {}
    for i in range(start, min(end, len(polys))):
        if ix[i] == ix[i + 1]:
            continue
        c, axes, dims = frame(polys[i])
        p = pts[ix[i] : ix[i + 1]]
        H = d["features"][i]["properties"]["calculatedHeightM"]
        res[i] = choose((p[:, :2] - c) @ axes, p[:, 2], dims, H)
        if i % 300 == 0:
            print(i, flush=True)
    (work / f"fits-{start}.json").write_text(
        json.dumps(res, separators=(",", ":"), allow_nan=False)
    )


if __name__ == "__main__":
    process(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]))
