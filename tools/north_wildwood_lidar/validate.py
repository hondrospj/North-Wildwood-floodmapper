"""Recompute dimensions with ellipsoidal distances and independently enumerated oriented boxes."""

import collections
import json
import sys
from pathlib import Path

import numpy as np
import shapely as s
from pyproj import Geod
from scipy.spatial import ConvexHull
from site_floor import apply_site_floor
from shapely.geometry import shape

geod = Geod(ellps="WGS84")


def validate(src, updated, boundary):
    original = json.loads(Path(src).read_bytes())["features"]
    doc = json.loads(Path(updated).read_bytes())
    city = shape(json.loads(Path(boundary).read_bytes())["geometry"])
    current = doc["features"]
    by = {f["id"]: f for f in current}
    assert (
        len(original)
        == len(current)
        == len(by)
        == doc["metadata"]["featureCount"]
        == 4622
    )
    check = []
    fits = 0
    protected = 0
    summary = collections.Counter()
    before = np.array([shape(f["geometry"]) for f in original])
    after = np.array([shape(f["geometry"]) for f in current])
    assert s.is_valid(after).all() and s.covered_by(after, city).all()
    tree = s.STRtree(after)
    for i, (o, f) in enumerate(zip(original, current)):
        p = f["properties"]
        assert o["id"] == f["id"] and (
            p["footprintId"] == f["id"]
            or (not p["footprintId"] and f["id"].startswith("vector-"))
        )
        original_fields = o["properties"].copy()
        apply_site_floor(original_fields)
        for k, v in original_fields.items():
            if k not in (
                "heightSource",
                "calculatedHeightFt",
                "calculatedHeightM",
                "footprintSqFt",
            ):
                assert p[k] == v, (i, k)
                protected += 1
        geom = after[i]
        assert geom.geom_type == before[i].geom_type
        if p["outlineMethod"] == "lidar":
            fits += 1
            assert len(tree.query(geom, predicate="intersects")) == 1
            assert before[i] != geom
            assert s.get_num_coordinates(geom) == s.get_num_coordinates(before[i])
        else:
            assert f["geometry"] == o["geometry"]
        # Standalone azimuthal equidistant construction for each individual plan.
        lon, lat = s.get_coordinates(geom).T
        az, _, dist = geod.inv(
            np.full_like(lon, lon.mean()), np.full_like(lat, lat.mean()), lon, lat
        )
        pos = (
            np.column_stack((np.sin(np.radians(az)), np.cos(np.radians(az))))
            * dist[:, None]
            / 0.3048
        )
        hull = pos[ConvexHull(pos).vertices]
        e = np.roll(hull, -1, axis=0) - hull
        e = e / np.linalg.norm(e, axis=1, keepdims=True)
        projections = np.stack(
            (pos @ e.T, pos @ np.column_stack((-e[:, 1], e[:, 0])).T), axis=2
        )
        spans = np.sort(np.ptp(projections, axis=0), axis=1)[:, ::-1]
        areas = spans[:, 0] * spans[:, 1]
        close = spans[areas <= areas.min() * 1.00002]
        discrepancy = np.max(
            abs(close - [p["planLengthFt"], p["planWidthFt"]]), axis=1
        ).min()
        actual = (
            abs(geod.geometry_area_perimeter(s.orient_polygons(geom))[0]) / 0.3048**2
        )
        sqdiff = abs(actual - p["footprintSqFt"])
        assert 0 < p["planWidthFt"] <= p["planLengthFt"]
        assert discrepancy < 0.03 and sqdiff < 0.20, (f["id"], discrepancy, sqdiff)
        check.append((discrepancy, sqdiff))
        y = p["lidarYear"]
        h = p["calculatedHeightM"]
        summary[y] += 1
        if y:
            assert (
                y in (2019, 2020, 2022)
                and p["roofPointCount"] >= 12
                and 55 <= p["roofCoveragePct"] <= 100
            )
            assert (
                1.85 <= h <= 65 and abs(h / 0.3048 - p["calculatedHeightFt"]) <= 0.05001
            )
            assert abs(p["lidarRoofM"] - p["lidarGroundM"] - h) < 0.0011
        else:
            assert (
                h is None and p["calculatedHeightFt"] is None and p["heightUnavailable"]
            )
        if "sameRoofAs" in p:
            second = by[p["sameRoofAs"]]
            assert "sameRoofAs" not in second["properties"]
            assert abs(second["properties"]["calculatedHeightM"] - h) <= 0.45
    assert fits == doc["metadata"]["lidarFittedOutlines"]
    assert summary[None] == doc["metadata"]["unknownHeights"]
    assert {str(y): count for y, count in summary.items() if y} == doc["metadata"][
        "heightCounts"
    ]
    print(
        "Verified",
        len(current),
        summary,
        "refits",
        fits,
        "unchanged attributes",
        protected,
    )
    print("Maximum recomputation differences in ft and sq ft", np.max(check, axis=0))


if __name__ == "__main__":
    validate(*sys.argv[1:])
