"""Check inset first returns and a wider ground band, independently of planar filtering."""

import numpy as np
import shapely as s


def control(poly, neighbors, raw):
    if not len(raw):
        return {}
    inner = poly.buffer(-0.75)
    if inner.area < max(0.45 * poly.area, 4):
        inner = poly.buffer(-0.22)
    mask = s.contains_xy(inner, *raw[:, :2].T)
    core = raw[mask & (raw[:, 5] == 1)]
    check = {"interior": len(core), "groundCount": int((core[:, 3] == 2).sum())}
    if not len(core):
        return check
    z = core[:, 2]
    check.update(mid=float(np.median(z)), upper=float(np.percentile(z, 96)))
    gnd = raw[(raw[:, 3] == 2) & ~s.contains_xy(poly.buffer(0.9), *raw[:, :2].T), :3]
    if len(gnd) == 0:
        return check
    gnd = gnd[s.contains_xy(poly.buffer(6), *gnd[:, :2].T)]
    for n in neighbors:
        gnd = gnd[~s.contains_xy(n, *gnd[:, :2].T)]
    if len(gnd) < 8:
        return check
    check["grade"] = float(np.median(gnd[:, 2]))
    check["groundProportion"] = float(np.mean(z < check["grade"] + 1.55))
    check["above"] = check["upper"] - check["grade"]
    return check
