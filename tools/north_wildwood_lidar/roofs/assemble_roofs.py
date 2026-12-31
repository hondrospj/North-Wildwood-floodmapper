"""Generate checked roof triangles and facade strips for the live MapLibre depth buffer."""

import collections
import csv
import hashlib
import json
import struct
import sys
from pathlib import Path

import numpy as np
import pyproj
import shapely as sh
from mesh import construct, outer
from shapely.geometry import shape

from measure import frame
from tiles import ORIGIN, project, read

TYPES = ["unresolved", "level", "plane", "gable0", "gable1", "hip", "piecewise"]
ORIGIN_LON = -74.80
ORIGIN_LAT = 39.005
R = 6371008.8


def read_json(p):
    return json.loads(p.read_bytes())


def merc(coords):
    ll = project(coords + ORIGIN, 2019, True)
    xy = np.deg2rad(ll)
    xy[:, 0] -= np.deg2rad(ORIGIN_LON)
    xy[:, 1] = np.arcsinh(np.tan(np.deg2rad(ORIGIN_LAT))) - np.arcsinh(np.tan(xy[:, 1]))
    return xy * (R * np.cos(np.deg2rad(ORIGIN_LAT)))


def envelope(poly, basis, alignment, eligible):
    center, axes, dims = basis
    p = sh.transform(poly, lambda xy: (xy - center) @ axes)
    q = np.array(alignment["bracket"])
    img = np.array(alignment["image"])
    support = (
        (q[:, 1] >= 0.36)
        & (q[:, 2] >= 3)
        & (q[:, 3] <= 1.05)
        & (np.abs(q[:, 0]) < 1.55)
    )
    photo = (
        (abs(q[:, 0] - img[:, 0]) <= 0.58)
        & (img[:, 1] > 0.90)
        & (img[:, 2] >= 13)
        & (alignment["match"] >= 1.65)
    )
    counts = (int(support.sum()), int((photo & support).sum()))
    if (
        not eligible
        or not support.all()
        or p.area < 0.928 * np.prod(dims)
        or p.geom_type != "Polygon"
        or len(p.interiors)
        or not (photo.sum() >= 3 or (photo.sum() >= 2 and np.min(q[:, 1]) >= 0.65))
    ):
        return p, p, counts
    off = q[:, 0].reshape(2, 2)
    size = dims + off.sum(axis=1)
    shift = (off[:, 1] - off[:, 0]) * 0.5
    if (
        np.linalg.norm(shift) > 1.15
        or max(abs(size / dims - 1)) > 0.12
        or max(abs(off.flatten())) > 1.28
        or max(abs(off.flatten())) < 0.045
    ):
        return p, p, counts
    new = sh.transform(p, lambda xy: xy * (size / dims) + shift)
    if (
        not new.is_valid
        or new.intersection(p).area / new.union(p).area < 0.77
        or abs(new.area / p.area - 1) > 0.16
    ):
        return p, p, counts
    return p, new, counts


def align_walls(vertices, sides, poly):
    # Relate each triangle edge to its whole facade so subdivisions don't restart a bay.
    starts = []
    ends = []
    for part in sh.get_parts(poly):
        for ring in [part.exterior, *part.interiors]:
            pts = np.array(ring.coords)
            starts.extend(pts[:-1])
            ends.extend(pts[1:])
    a = np.array(starts)
    b = np.array(ends)
    lengths = np.linalg.norm(b - a, axis=1)
    tangent = (b - a) / lengths[:, None]
    paths = vertices[sides]
    mid = paths.mean(1)
    shift = mid[:, None] - a
    u = (shift * tangent).sum(2)
    err = np.linalg.norm(shift - np.clip(u, 0, lengths)[:, :, None] * tangent, axis=2)
    ids = np.argmin(err, axis=1)
    if np.max(np.min(err, axis=1)) > 0.01:
        raise ValueError("detached wall")
    t = ((paths - a[ids, None]) * tangent[ids, None]).sum(2)
    return np.clip(np.rint(np.column_stack([t, lengths[ids]]) * 100), 0, 65535).astype(
        "<u2"
    )


def fit_one(poly, m, xy, z, H):
    try:
        uv, faces, values, metrics = construct(poly, m, xy, z, H)
        if metrics and (
            metrics[1] > 0.48
            or metrics[2] > 1.50
            or (m[0] not in ("level", "unresolved") and metrics[1] > metrics[3] + 0.035)
        ):
            raise ValueError("triangle prediction")
        kind = m[0]
        error = ""
    except (ValueError, AssertionError, np.linalg.LinAlgError) as e:
        error = str(e) or "topology"
        kind = "unresolved"
        uv, faces, values, metrics = construct(poly, [kind, H, 0.0, 0.0], xy, z, H)
    return uv, faces, values, metrics, kind, error


def run(source, work, repo):
    incoming = source.read_bytes()
    assert (
        hashlib.sha256(incoming).hexdigest()
        == "bf17163227bed7087e71df6dd4e9177241da7597343546f8f189483f4553fdbf"
    )
    d, polys = read(source)
    tree = sh.STRtree(polys)
    boundary = shape(read_json(repo / "Boundaries/North Wildwood.geojson")["geometry"])
    sh.prepare(boundary)
    f = d["features"]
    assert len(f) == 4622
    fits = {
        int(k): v
        for p in [work / f"fits-{start}.json" for start in (0, 1550, 3100)]
        for k, v in read_json(p).items()
    }
    assert len(fits) == 4356
    pts = np.load(work / "samples.npz")
    xyz = pts["xyz"]
    ix = pts["offset"]
    alignment = read_json(work / "alignment.json")
    frames = [frame(poly) for poly in polys]
    # Three projected control points give a metre-accurate local basis for every building.
    anchors = np.stack(
        [np.stack([c, c + a[:, 0], c + a[:, 1]]) for c, a, dims in frames]
    )
    transform = merc(anchors.reshape(-1, 2)).reshape(-1, 3, 2)
    proj = pyproj.Proj(6347)
    lonlat = project(anchors[:, 0] + ORIGIN, 2019, True)
    factors = proj.get_factors(*lonlat.T).meridional_scale
    records = []
    audit = []
    updated = polys.copy()
    for i, feature in enumerate(f):
        if i % 500 == 0:
            print(i, flush=True)
        p = feature["properties"]
        ident = feature["id"]
        H = p["calculatedHeightM"]
        c, axis, _dims = frames[i]
        meta = alignment[i]
        candidate = (
            i in fits and fits[i][0][0] != "unresolved" and not p["heightReview"]
        )
        old, poly, signals = envelope(polys[i], frames[i], meta, candidate)
        if poly is not old:
            alternate = sh.transform(poly, lambda xy, axis=axis, c=c: xy @ axis.T + c)
            near = tree.query(polys[i], predicate="dwithin", distance=3.2)
            near = near[near != i]
            if (
                sh.intersects(polys[i], polys[near]).any()
                or sh.intersects(alternate, updated[near]).any()
                or not boundary.covers(
                    sh.transform(alternate, lambda xy: project(xy + ORIGIN, 2019, True))
                )
            ):
                poly = old
            else:
                updated[i] = alternate
        row = {
            "id": ident,
            "address": p.get("address", ""),
            "year": p["lidarYear"],
            "height_ft": p["calculatedHeightFt"],
            "plan_length_ft": p["planLengthFt"],
            "plan_width_ft": p["planWidthFt"],
            "lidar_edges": signals[0],
            "corroborated_edges": signals[1],
            "roof_extent_refined": poly is not old,
            "roof_length_ft": None,
            "roof_width_ft": None,
            "roof_form": "duplicate" if p.get("sameRoofAs") else "height unavailable",
            "held_out": 0,
            "median_error_m": None,
            "p85_error_m": None,
            "previous_median_error_m": None,
            "faces": 0,
            "review": p.get("heightUnavailable", ""),
            "representative": p.get("sameRoofAs", ""),
            "windows": "unverified",
        }
        if row["address"].lstrip().startswith(("=", "-", "+", "@")):
            row["address"] = "'" + row["address"]
        audit.append(row)
        if i not in fits:
            continue
        m, pre = fits[i]
        cloud = xyz[ix[i] : ix[i + 1]]
        xy = (cloud[:, :2] - c) @ axis
        z = cloud[:, 2]
        uv, faces, values, metrics, kind, error = fit_one(poly, m, xy, z, H)
        if kind == "unresolved" and poly is not old:
            poly = old
            updated[i] = polys[i]
            row["roof_extent_refined"] = False
            uv, faces, values, metrics, kind, error = fit_one(poly, m, xy, z, H)
        sides = outer(faces)
        walls = align_walls(uv, sides, poly)
        anchor = transform[i, 0]
        matrix = transform[i, 1:] - anchor
        coords = uv @ matrix
        # Millimetre planar quantization in local metres, 1 cm vertical.
        delta = np.column_stack([np.rint(coords * 1000), np.rint(values * 100)]).astype(
            "i4"
        )
        assert max(abs(delta.flatten())) < 2**30
        extent = frame(poly)[2] / factors[i] / 0.3048
        assert len(uv) < 65535 and len(faces) < 65535
        row.update(
            roof_length_ft=round(float(extent[0]), 2),
            roof_width_ft=round(float(extent[1]), 2),
            roof_form=kind,
            faces=len(faces),
            review=error
            or pre.get("reason")
            or ("height flagged" if p["heightReview"] else ""),
        )
        if metrics:
            row.update(
                held_out=metrics[0],
                median_error_m=metrics[1],
                p85_error_m=metrics[2],
                previous_median_error_m=metrics[3],
            )
        # Approximate visible material tone only, with clipped highlights.
        color = meta["rgb"] or [147, 149, 145]
        if p.get("heightReview") and meta["match"] < 1.5:
            color = [147, 149, 145]
        raw = feature["id"].encode()
        flags = int(poly is not old) + 2 * int(p["heightReview"])
        records.append(
            struct.pack(
                "<HHHHff fff BBBBBB",
                i,
                len(uv),
                len(faces),
                len(sides),
                *anchor,
                p["lidarGroundM"],
                float(extent[0]),
                float(extent[1]),
                TYPES.index(kind),
                flags,
                *color,
                len(raw),
            )
            + raw
            + delta.astype("<i4").tobytes()
            + faces.astype("<u2").tobytes()
            + np.column_stack([sides, walls]).astype("<u2").tobytes()
        )
    packed = struct.pack("<4sI", b"NWR1", len(records)) + b"".join(records)
    with (work / "geometry.csv").open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=list(audit[0]))
        writer.writeheader()
        writer.writerows(audit)
    (work / "models.bin").write_bytes(packed)
    print("Model", len(packed), hashlib.sha256(packed).hexdigest())
    print(collections.Counter(a["roof_form"] for a in audit))
    print(collections.Counter(a["review"] for a in audit))
    print(
        "Refined",
        sum(r["roof_extent_refined"] for r in audit),
        "triangles",
        sum(r["faces"] for r in audit),
    )


if __name__ == "__main__":
    run(*map(Path, sys.argv[1:]))
