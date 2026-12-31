"""Create one model per North Wildwood source ID and its local evidence log."""

import collections
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import pyproj
import shapely as s
from shapely.geometry import mapping, shape

from decision import supported
from site_floor import apply_site_floor
from measure import frame
from tiles import ORIGIN, project, read

YEARS = (2019, 2020, 2022)
FT = 0.3048
load = lambda path: json.loads(Path(path).read_bytes())


def qualify(r, c):
    if not supported(r) or "above" not in c or c["interior"] < 8:
        return False
    return (
        abs(c["grade"] - r["base"]) <= 0.85
        and c["groundProportion"] <= 0.4
        and (
            abs(c["above"] - r["height"]) <= 1.6
            or (
                r["coverage"] > 0.8 and r["support"] > 12 and r["roof"] - r["q90"] < 0.7
            )
        )
    )


def decide(a, records, checks, built):
    years = [y for y in YEARS if qualify(records[y], checks[y])]
    if not years:
        return None, ["insufficient support"]
    y = years[-1]
    if built > y:
        return None, ["newer construction"]
    flags = []
    r = records[y]
    if abs(checks[y]["above"] - r["height"]) > 1.3 and not any(
        abs(records[j]["height"] - r["height"]) < 0.5 for j in years[:-1]
    ):
        return None, ["height check disagrees"]
    for later in YEARS:
        if later <= y:
            continue
        c = checks[later]
        if c.get("interior", 0) < max(12, a * 0.7):
            continue
        if c.get("groundProportion", 0) >= 0.65:
            return None, ["later ground returns"]
        if "above" in c and abs(c["above"] - r["height"]) > 1.75:
            return None, ["later returns disagree"]
        flags.append("later scan inconclusive")
    if len(years) > 1:
        prev = records[years[-2]]
        if abs(r["height"] - prev["height"]) > 1:
            if (
                r["coverage"] < 0.73
                or r["ratio"] < 0.38
                or r["support"] < 6
                or abs(checks[y]["above"] - r["height"]) > 0.95
            ):
                return None, ["inconsistent surveys"]
            flags.append("survey change")
    if built == y:
        flags.append("built in survey year")
    if r["groundRange"] > 0.7 or r["sectors"] < 5:
        flags.append("uneven or partial ground")
    if r["coverage"] < 0.72 or r["ratio"] < 0.36 or r["n"] < 25 or r["support"] < 6:
        flags.append("partial roof")
    if r["roof"] - r["q90"] > 1.4 or r["q99"] - r["roof"] > 1.4:
        flags.append("multiple roof levels")
    if abs(checks[y]["above"] - r["height"]) > 0.85:
        flags.append("independent height check")
    return y, flags


def proposal(poly, rec):
    # Use only the denser topographic survey for plan adjustment. Retain all
    # original corners, not the four corners of the enclosing rectangle.
    if (
        "gap" not in rec
        or rec["rect"] < 0.94
        or rec["spread"] > 0.36
        or rec["edgeSupport"] < 0.5
        or rec["gap"] > 0.72
        or rec["coverage"] < 0.78
        or rec["ratio"] < 0.46
        or rec["n"] < 50
        or poly.geom_type != "Polygon"
        or len(poly.interiors) > 0
    ):
        return
    offsets = np.array(rec["edges"]).reshape(2, 2)
    center, axes, spans = frame(poly)
    size = spans + offsets.sum(axis=1)
    shift = (offsets[:, 1] - offsets[:, 0]) / 2
    if (
        np.max(abs(offsets)) > 1.45
        or np.linalg.norm(shift) > 1.25
        or np.max(abs(size / spans - 1)) > 0.105
    ):
        return
    candidate = s.transform(
        poly,
        lambda xy: ((xy - center) @ axes * (size / spans) + shift) @ axes.T + center,
    )
    if (
        candidate.is_valid
        and candidate.intersection(poly).area / float(candidate.union(poly).area) > 0.76
        and abs(candidate.area / poly.area - 1) < 0.17
    ):
        return candidate


def build(source, cache, repo, out, audit):
    assert (
        hashlib.sha256(source.read_bytes()).hexdigest()
        == "229c0402d35ffb055f2bcfd112ff821b8d91f0e42c5894c5585cbbc2667ee487"
    )
    d, polys = read(source)
    assert s.is_valid(polys).all()
    feats = d["features"]
    ids = [f["id"] for f in feats]
    assert len(feats) == len(set(ids)) == 4622
    records = {y: load(cache / str(y) / "measurements.json") for y in YEARS}
    checks = {y: load(cache / str(y) / "control.json") for y in YEARS}
    boundary = shape(load(repo / "Boundaries/North Wildwood.geojson")["geometry"])
    nsi = load(repo / "assets/nsi-2026/NorthWildwoodNSI2026Structures.geojson")[
        "features"
    ]
    points = s.STRtree([shape(q["geometry"]) for q in nsi])
    parcels = load(repo / "assets/parcel-history-v2/NorthWildwoodParcels.geojson")[
        "features"
    ]
    properties = s.STRtree([shape(q["geometry"]) for q in parcels])
    built = collections.defaultdict(int)
    for parcel in parcels:
        row = parcel["properties"]
        if row.get("nsi2026FootprintId") and row.get("yearBuilt"):
            ident = row["nsi2026FootprintId"]
            built[ident] = max(built[ident], int(row["yearBuilt"]))
    tree = s.STRtree(polys)
    updated = polys.copy()
    s.prepare(boundary)
    proj = pyproj.Proj(6347)
    quality = []
    geoms = []
    reasons = []
    report = []
    for i, (f, poly) in enumerate(zip(feats, polys)):
        R = {y: records[y][i] for y in YEARS}
        C = {y: checks[y][i] for y in YEARS}
        p = f["properties"]
        ident = f["id"]
        y, flags = decide(poly.area, R, C, built[ident])
        m = R[y] if y else {}
        src = shape(f["geometry"])
        candidate = None
        if (
            y
            and qualify(R[2019], C[2019])
            and built[ident] < 2019
            and abs(R[2019]["height"] - m["height"]) < 0.55
            and not flags
        ):
            candidate = proposal(poly, R[2019])
        if candidate is not None:
            geo = s.transform(
                candidate, lambda xy: np.round(project(xy + ORIGIN, 2019, True), 10)
            )
            orig_ids = set(points.query(src, predicate="contains"))
            near = tree.query(poly.envelope.buffer(4))
            near = near[near != i]
            if (
                geo.is_valid
                and boundary.contains(geo)
                and not s.intersects(candidate, updated[near]).any()
                and not s.intersects(poly, polys[near]).any()
                and set(points.query(geo, predicate="contains")) == orig_ids
                and set(properties.query(src, predicate="intersects"))
                == set(properties.query(geo, predicate="intersects"))
                and set(properties.query(src.centroid, predicate="within"))
                == set(properties.query(geo.centroid, predicate="within"))
            ):
                f["geometry"] = mapping(geo)
                updated[i] = candidate
        changed = updated[i] is not poly
        method = "lidar" if changed else "vector"
        plan = updated[i]
        _center, _, spans = frame(plan)
        scale = proj.get_factors(*src.centroid.coords[0]).meridional_scale
        lengths = spans / (scale * FT)
        area = plan.area / (scale * FT) ** 2
        if not boundary.covers(src):
            raise ValueError(("outside source", ident))
        # Leave original inventory dimensions available for auditing only.
        p["inventoryFootprintSqFt"] = p.get("footprintSqFt")
        if y is None:
            p["heightUnavailable"] = flags[0]
        p.update(
            footprintSqFt=round(area, 1),
            planLengthFt=round(float(lengths[0]), 2),
            planWidthFt=round(float(lengths[1]), 2),
            outlineMethod=method,
            lidarYear=y,
            lidarGroundM=round(m["base"], 3) if y else None,
            lidarRoofM=round(m["roof"], 3) if y else None,
            calculatedHeightM=round(m["height"], 3) if y else None,
            calculatedHeightFt=round(round(m["height"], 3) / FT, 1) if y else None,
            heightSource=f"{y} LiDAR" if y else "Unresolved",
            heightReview=bool(flags),
            roofPointCount=m.get("n", 0),
            roofCoveragePct=round(100 * m["coverage"], 1) if y else None,
        )
        apply_site_floor(p)
        geoms.append(method)
        quality.append(y)
        reasons.extend(flags)
        geoCenter = shape(f["geometry"]).centroid
        report.append(
            dict(
                id=ident,
                address=p.get("address", ""),
                latitude=round(geoCenter.y, 7),
                longitude=round(geoCenter.x, 7),
                survey=y or "",
                height_ft=p["calculatedHeightFt"],
                length_ft=p["planLengthFt"],
                width_ft=p["planWidthFt"],
                area_sq_ft=p["footprintSqFt"],
                plan="2019 LiDAR fit" if changed else "Mapped outline",
                roof_points=m.get("n", 0),
                coverage_pct=p["roofCoveragePct"],
                ground_points=m.get("ground", 0),
                ground_elev_m=p["lidarGroundM"],
                roof_elev_m=p["lidarRoofM"],
                check_height_ft=round(C[y]["above"] / FT, 1) if y else None,
                year_built=built[ident] or "",
                review=", ".join(flags),
                **{
                    f"h{j}_ft": round(R[j]["height"] / FT, 1)
                    if qualify(R[j], C[j])
                    else ""
                    for j in YEARS
                },
            )
        )
    # A near-identical tile outline must not draw a second wall over its own
    # roof. Retain source IDs and measurements. Favor the unique matched ID.
    left, right = tree.query(polys, predicate="intersects")
    suppressed = set()
    for i, j in sorted((int(i), int(j)) for i, j in zip(left, right) if i < j):
        inter = polys[i].intersection(polys[j]).area
        if inter < 0.02 * min(polys[i].area, polys[j].area):
            continue
        for pos in (i, j):
            report[pos]["overlapping_source"] = True
        if (
            inter < 0.85 * polys[i].union(polys[j]).area
            or i in suppressed
            or j in suppressed
        ):
            continue
        if (
            not (quality[i] and quality[j])
            or abs(
                feats[i]["properties"]["calculatedHeightM"]
                - feats[j]["properties"]["calculatedHeightM"]
            )
            > 0.45
        ):
            continue

        def priority(k):
            return (
                feats[k]["properties"]["geometryMatch"] == "point-in-footprint",
                polys[k].area,
            )

        first, second = sorted((i, j), key=priority, reverse=True)
        if report[first].get("representative") or any(
            t.get("representative") == ids[second] for t in report
        ):
            continue
        if feats[second]["properties"]["geometryMatch"] == "point-in-footprint":
            continue
        feats[second]["properties"]["sameRoofAs"] = ids[first]
        report[second]["representative"] = ids[first]
        suppressed.add(second)
    for r in report:
        r.setdefault("overlapping_source", False)
        r.setdefault("representative", "")
    with audit.open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=list(report[0]))
        writer.writeheader()
        for row in report:
            if row["address"].lstrip().startswith(("=", "-", "+", "@")):
                row["address"] = "'" + row["address"]
            writer.writerow(row)
    counts = {str(y): quality.count(y) for y in YEARS}
    meta = d["metadata"]
    for key in ("generatedUtc", "heightPriority", "limitations"):
        meta.pop(key, None)
    meta.update(
        modelDate="2026-12-30",
        schema="north-wildwood-3d-buildings-v3",
        heightCounts=counts,
        unknownHeights=quality.count(None),
        lidarFittedOutlines=geoms.count("lidar"),
        coincidentRoofs=len(suppressed),
        heightMethod="97th percentile of coherent inset roof returns minus median local class 2 perimeter ground. Heights in meters, relative to grade.",
        footprintMethod="Measured plan extents of each minimum-area oriented box and net polygon area. LiDAR fit only where all four sides pass. Otherwise retain the original polygon.",
        sources=[
            "https://www.fisheries.noaa.gov/inport/item/" + str(n)
            for n in [63238, 66979, 70177]
        ],
        limitations="Historical estimates. Roof edges may include overhangs. Not a survey, a first floor or a flood threshold. Zero extrusion denotes an unresolved height.",
    )
    out.write_text(
        json.dumps(d, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    )
    print(
        counts,
        "insufficient",
        quality.count(None),
        "refined",
        geoms.count("lidar"),
        "duplicate",
        len(suppressed),
    )
    print(collections.Counter(reasons))


if __name__ == "__main__":
    import sys

    build(*map(Path, sys.argv[1:]))
