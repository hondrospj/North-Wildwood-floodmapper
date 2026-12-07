#!/usr/bin/env python3
"""Extract gutter candidates and preserve the supporting NOAA ground returns."""

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

import laspy
import numpy as np
from osgeo import ogr
from pyproj import Transformer
from scipy.spatial import cKDTree

NAVD88_FEET_PER_METER = 3937 / 1200
MOTOR_ROADS = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
DATASETS = {
    "2019": "https://www.fisheries.noaa.gov/inport/item/63238",
    "2022": "https://www.fisheries.noaa.gov/inport/item/70177",
}
SEARCH_RADIUS_FT = 40


def stations(roads_path, boundary_path):
    project = Transformer.from_crs(4326, 6527, always_xy=True)
    inverse = Transformer.from_crs(6527, 4326, always_xy=True)
    ogr.UseExceptions()
    rings = ogr.Open(str(boundary_path))
    polygon = None
    layer = rings.GetLayer()
    for feature in layer:
        geometry = feature.GetGeometryRef()
        polygon = geometry.Clone() if polygon is None else polygon.Union(geometry)
    if polygon is None:
        raise ValueError("No municipal geometry")
    roads = [
        way for way in json.loads(roads_path.read_text())["elements"]
        if way["type"] == "way" and way["tags"].get("highway") in MOTOR_ROADS and way["tags"].get("name")
        and not any(way["tags"].get(key) in ("yes", "private") for key in ("bridge", "tunnel", "access"))
    ]
    def nodes(road):
        return [(round(point["lon"], 7), round(point["lat"], 7)) for point in road["geometry"]]

    node_counts = Counter(node for road in roads for node in set(nodes(road)))
    intersections = {}
    coordinates = {}
    for road in roads:
        points = np.asarray(project.transform(
            [point["lon"] for point in road["geometry"]],
            [point["lat"] for point in road["geometry"]],
        )).T
        coordinates[road["id"]] = points
        intersections.update((node, point) for node, point in zip(nodes(road), points) if node_counts[node] > 1)
    intersection_tree = cKDTree(list(intersections.values()))
    rows = []
    for road in roads:
        points = coordinates[road["id"]]
        spans = np.diff(points, axis=0)
        lengths = np.linalg.norm(spans, axis=1)
        offsets = np.r_[0, np.cumsum(lengths)]
        for distance in np.arange(30, offsets[-1] - 30, 60):
            i = min(len(spans) - 1, np.searchsorted(offsets, distance, side="right") - 1)
            if lengths[i] < 20 or min(distance - offsets[i], offsets[i + 1] - distance) < 8:
                continue
            tangent = spans[i] / lengths[i]
            center = points[i] + tangent * (distance - offsets[i])
            if intersection_tree.query(center)[0] < 36:
                continue
            point = ogr.Geometry(ogr.wkbPoint)
            point.AddPoint_2D(*inverse.transform(*center))
            if not polygon.Intersects(point):
                continue
            rows.append((road["id"], road["tags"]["name"], round(float(distance)), center, tangent))
    return rows


def read_ground(files, sections):
    project = Transformer.from_crs(6347, 6527, always_xy=True)
    centers = np.asarray([section[3] for section in sections])
    tree = cKDTree(centers)
    west, south = np.min(centers, axis=0) - SEARCH_RADIUS_FT
    east, north = np.max(centers, axis=0) + SEARCH_RADIUS_FT
    kept = defaultdict(list)
    raw_ground = 0
    for path in files:
        with laspy.open(path) as reader:
            for batch in reader.chunk_iterator(250_000):
                ground = (np.asarray(batch.classification) == 2) & ~np.asarray(batch.withheld, dtype=bool)
                raw_ground += int(np.count_nonzero(ground))
                if not ground.any():
                    continue
                x, y = project.transform(np.asarray(batch.x)[ground], np.asarray(batch.y)[ground])
                z = np.asarray(batch.z)[ground] * NAVD88_FEET_PER_METER
                near = (x >= west) & (x <= east) & (y >= south) & (y <= north)
                if not near.any():
                    continue
                xy = np.column_stack((x[near], y[near]))
                z = z[near]
                matches = tree.query_ball_point(xy, SEARCH_RADIUS_FT)
                for i, station_ids in enumerate(matches):
                    for station_id in station_ids:
                        dx, dy = xy[i] - centers[station_id]
                        tx, ty = sections[station_id][4]
                        along = dx * tx + dy * ty
                        cross = -dx * ty + dy * tx
                        if abs(along) <= 7 and abs(cross) <= 36:
                            kept[station_id].append((along, cross, z[i], path.name))
    return kept, raw_ground


def gutter_samples(points):
    sides = {}
    if len(points) < 35:
        return sides
    data = np.asarray([p[:3] for p in points])
    distance, cross, elev = data.T
    crown = elev[abs(cross) <= 2.5]
    if len(crown) < 5:
        return sides
    crown_z = float(np.median(crown))
    for name, sign in (("left", 1), ("right", -1)):
        offsets = cross * sign
        options = []
        for offset in range(9, 31):
            selectors = [
                (offsets >= offset + lo) & (offsets < offset + hi)
                for lo, hi in ((-1.25, 1.25), (-4.5, -1.25), (1.25, 4.5))
            ]
            if any(np.count_nonzero(selection) < 4 for selection in selectors):
                continue
            bottom, inside, outside = (np.median(elev[selection]) for selection in selectors)
            if not (inside - bottom >= 0.04 and outside - bottom >= 0.12 and crown_z - bottom >= 0.08):
                continue
            match = np.flatnonzero(selectors[0])
            measurement = match[np.argmin(abs(elev[match] - bottom) + abs(distance[match]) / 150)]
            options.append((crown_z - bottom, offset, bottom, inside, outside, measurement, len(match)))
        if len(options) < 2:
            continue
        best = max(options, key=lambda option: (min(option[3], option[4]) - option[2], option[6]))
        if not any(0 < abs(best[1] - candidate[1]) <= 2 for candidate in options):
            continue
        if any(abs(best[1] - candidate[1]) > 5 and abs(best[2] - candidate[2]) < 0.15 for candidate in options):
            continue
        sides[name] = (*best, crown_z)
    return sides


def extract(roads, boundary, files, output, collection):
    sections = stations(roads, boundary)
    if not sections or not files:
        raise ValueError("Road stations and classified NOAA tiles are required")
    points, ground_count = read_ground(files, sections)
    inverse = Transformer.from_crs(6527, 4326, always_xy=True)
    fields = [
        "street", "osm_way_id", "station_ft", "way_side", "longitude", "latitude",
        "ground_return_navd88_ft", "gutter_estimate_navd88_ft", "crown_center_estimate_navd88_ft",
        "inside_band_navd88_ft", "outside_band_navd88_ft", "offset_ft", "supporting_returns", "source_tile",
    ]
    result = []
    for i, samples in points.items():
        way, street, distance, center, (tx, ty) = sections[i]
        for side, estimate in gutter_samples(samples).items():
            _, offset, bottom, inside, outside, measurement, support, crown = estimate
            along, across, z, filename = samples[measurement]
            lon, lat = inverse.transform(
                center[0] + along * tx - across * ty,
                center[1] + along * ty + across * tx,
            )
            result.append((
                street, way, distance, side, round(lon, 8), round(lat, 8),
                round(z, 3), round(bottom, 3), round(crown, 3), round(inside, 3), round(outside, 3),
                offset, support, filename,
            ))
    output.mkdir(parents=True, exist_ok=True)
    table = output / "north-wildwood-gutter-candidates.csv"
    with table.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(fields)
        writer.writerows(sorted(result))
    metadata = {
        "classification": "LiDAR-inferred gutter candidates with supporting measured ground returns",
        "acquisition": collection,
        "verticalDatum": "NAVD88 US survey feet, NOAA GEOID18 heights converted from meters",
        "lidarSource": DATASETS[collection],
        "roadGeometry": "OpenStreetMap contributors",
        "groundReturnsScreened": ground_count,
        "roadStationsSearched": len(sections),
        "roadStationsWithCandidates": len({(row[1], row[2]) for row in result}),
        "candidateSides": len(result),
        "streetsWithCandidates": len({row[0] for row in result}),
        "limitations": [
            "An inferred gutter still needs confirmation against an as-built survey or current ground survey.",
            "The classified point cloud predates later road reconstruction. Review survey dates before conditioning terrain.",
            "The center is an OpenStreetMap alignment. The sampled elevation is a crown estimate.",
            "A curb top, curb face and gutter invert are separate features. This file identifies candidates for the gutter only.",
        ],
    }
    (output / "north-wildwood-gutter-provenance.json").write_text(json.dumps(metadata, indent=2) + "\n")
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roads", type=Path, required=True)
    parser.add_argument("--boundary", type=Path, required=True)
    parser.add_argument("--lidar", type=Path, required=True)
    parser.add_argument("--collection", choices=DATASETS, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    extract(args.roads, args.boundary, sorted(args.lidar.glob("*.laz")), args.output, args.collection)
