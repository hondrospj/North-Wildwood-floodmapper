#!/usr/bin/env python3
"""Pack North Wildwood terrain once into lossless WebP tiles shared by all tide stages."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path

import numpy as np
from osgeo import osr
from PIL import Image

TILE_SIZE = 512
SCALES = (16, 8, 4, 2, 1)
NO_TERRAIN = -32768
NO_CONNECTION = 32767
VALUE_OFFSET = 301
DEVELOPED_BIT = 1 << 20
SOURCE_BIT = 1 << 21
SCHEMA = "north-wildwood-half-foot-webp-v1"


def tile_payload(elevation, activation, developed, source, row, col, scale):
    step = TILE_SIZE * scale
    section = np.s_[row * step:(row + 1) * step:scale, col * step:(col + 1) * step:scale]
    ground = np.asarray(elevation[section], dtype=np.int32)
    connection = np.asarray(activation[section], dtype=np.int32)
    valid = ground != NO_TERRAIN
    if not valid.any():
        return None
    if np.any(valid & ((ground < -300) | (ground > 300))):
        raise ValueError("Ground elevation is outside the encoder's -30 to 30 ft range")
    if np.any((connection != NO_CONNECTION) & ((connection < -300) | (connection > 200))):
        raise ValueError("Connection stage is outside the encoder's -30 to 20 ft range")
    packed = np.where(valid, ground + VALUE_OFFSET, 0)
    packed |= np.where(valid & (connection != NO_CONNECTION), connection + VALUE_OFFSET, 0) << 10
    packed |= np.where(valid & (developed[section] != 0), DEVELOPED_BIT, 0)
    packed |= np.where(valid & (source[section] != 0), SOURCE_BIT, 0)
    rgb = np.zeros((TILE_SIZE, TILE_SIZE, 3), dtype=np.uint8)
    block = rgb[:packed.shape[0], :packed.shape[1]]
    for channel in range(3):
        block[..., channel] = (packed >> (8 * channel)) & 255
    buffer = BytesIO()
    Image.fromarray(rgb).save(buffer, format="WEBP", lossless=True, method=4)
    return buffer.getvalue()


def corners(transform, width, height):
    x, cell, _, y, _, _ = transform
    source, target = osr.SpatialReference(), osr.SpatialReference()
    source.ImportFromEPSG(6527)
    target.ImportFromEPSG(4326)
    target.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    project = osr.CoordinateTransformation(source, target)
    points = [(x, y), (x + width * cell, y), (x + width * cell, y - height * cell), (x, y - height * cell)]
    return [[lat, lon] for lon, lat, *_ in project.TransformPoints(points)]


def pack(graph, output):
    osr.UseExceptions()
    info = json.loads((graph / "graph_manifest.json").read_text())
    if info["cellSizeFt"] != 0.5:
        raise ValueError("Half-foot graph rasters are required")
    width, height = info["width"], info["height"]
    arrays = [
        np.memmap(graph / name, dtype=dtype, mode="r", shape=(height, width))
        for name, dtype in (
            ("elevation10.raw", "<i2"), ("connection10.raw", "<i2"),
            ("developed_flag.raw", "u1"), ("source_flag.raw", "u1"),
        )
    ]
    output.mkdir(parents=True, exist_ok=True)
    tile_dir = output / "tiles"
    tile_dir.mkdir(exist_ok=True)
    unique = {}
    scales = {}

    def encode(job):
        row, col, scale = job
        return row, col, tile_payload(*arrays, row, col, scale)

    with ThreadPoolExecutor(max_workers=4) as workers:
        for scale in SCALES:
            cols = math.ceil(width / (TILE_SIZE * scale))
            rows = math.ceil(height / (TILE_SIZE * scale))
            hashes = [""] * (rows * cols)
            for row in range(rows):
                for y, x, data in workers.map(encode, [(row, col, scale) for col in range(cols)]):
                    if data is None:
                        continue
                    name = hashlib.sha256(data).hexdigest()
                    hashes[y * cols + x] = name
                    if name not in unique:
                        unique[name] = len(data)
                        tile = tile_dir / f"{name}.webp"
                        if not tile.exists() or tile.read_bytes() != data:
                            temporary = tile.with_suffix(".tmp")
                            temporary.write_bytes(data)
                            temporary.replace(tile)
            scales[scale] = {"columns": cols, "rows": rows, "tiles": hashes}
            print(f"{scale}× spacing: {sum(bool(name) for name in hashes)} tiles", flush=True)
    manifest = {
        "schema": SCHEMA,
        "tileSize": TILE_SIZE,
        "cellSizeFt": 0.5,
        "size": [width, height],
        "origin": [info["geotransform"][0], info["geotransform"][3]],
        "corners": corners(info["geotransform"], width, height),
        "levels": scales,
        "storedTileBytes": sum(unique.values()),
        "uniqueTiles": len(unique),
        "verticalDatum": "NAVD88 ft",
        "terrainDescription": "Five-foot 2019 South Jersey LiDAR DEM resampled to half-foot cells",
    }
    (output / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    print(f"{len(unique)} unique WebP tiles, {manifest['storedTileBytes']:,} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pack(args.graph, args.output)
