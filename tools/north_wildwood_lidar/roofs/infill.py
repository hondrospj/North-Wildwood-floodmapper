"""Build the display-only town-profile infill from the local footprint and survey inventory."""

import gzip
import json
import math
import statistics
from pathlib import Path

import shapely as sh

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def build():
    features = json.loads((ROOT / "assets/3d/NorthWildwoodBuildings3D.geojson").read_bytes())["features"]
    colors = json.loads(gzip.decompress((HERE / "alignment.json.gz").read_bytes()))
    reference, missing = [], []
    for feature, color in zip(features, colors, strict=True):
        p = feature["properties"]
        if p.get("sameRoofAs"):
            continue
        poly = sh.geometry.shape(feature["geometry"])
        x, y = poly.centroid.coords[0]
        area = p["footprintSqFt"]
        use = (p.get("occupancyType") or "")[:3]
        floors = int(p.get("stories") or 1) if use else 0
        # Floor corrections must not change the reference sample for other roofs.
        base = (p.get("nsiFoundationHeightFt", p.get("foundationHeightFt")) or 0) * .3048
        group = (use, floors, not use and area < 230)
        if p["calculatedHeightM"]:
            if not p.get("heightReview"):
                reference.append((group, x, y, area, p["calculatedHeightM"] - base))
        else:
            missing.append((feature["id"], group, x, y, area, base, poly, color, p["planWidthFt"]))

    models = {}
    for key, group, x, y, area, base, poly, color, width in missing:
        use, floors, small = group
        # Prefer comparable occupancy, size and story count. Do not transfer
        # flood elevations, first floors, parcel attributes or survey fields.
        candidates = []
        for (kind, levels, accessory), cx, cy, size, h in reference:
            if accessory != small or levels != floors:
                continue
            distance = math.hypot((x - cx) * 86400, (y - cy) * 111200)
            score = distance / 260 + 2.6 * abs(math.log(area / size)) + 2 * (kind != use)
            candidates.append((score, h))
        upper = statistics.median(v for _, v in sorted(candidates)[:9]) if candidates else 3.05 * max(1, floors) + 1
        height = round(base + max(2.45, 2.4 * floors, upper), 2)
        rgb = color["rgb"] if color["rgb"] and color["match"] >= 1.5 else [147, 149, 145]
        ring = list(poly.exterior.coords)[:-1]
        # Only regular four-sided footprints get an inferred ridge. Respect
        # concave walls and setbacks on all other roofs with constrained faces.
        rise = 0
        if (len(ring) == 4 and poly.equals(poly.convex_hull) and floors <= 2 and
                use in ("", "RES") and not small and area < 3100):
            rise = round(max(0, min(width * .3048 * .17, 1.85, height - base - 2.5 * max(floors, 1))), 2)
        faces = []
        if not rise:
            for triangle in sh.constrained_delaunay_triangles(poly).geoms:
                faces.extend(ring.index(point) for point in list(triangle.exterior.coords)[:3])
        models[key] = [height, rgb, rise, faces]
    return models


if __name__ == "__main__":
    print(json.dumps(build(), separators=(",", ":")))
