#!/usr/bin/env python3
"""Prepare the North Wildwood half-foot terrain and aligned hydraulic masks."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from osgeo import gdal

CELL_FT = 0.5
BULKHEAD_NAVD88_FT = 7.5
NO_DATA = -9999.0
CREATION_OPTIONS = ["TILED=YES", "COMPRESS=ZSTD", "BIGTIFF=IF_SAFER"]


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def resample(source, bounds, width, height, algorithm, *, nodata):
    return gdal.Warp(
        "", str(source), format="VRT", outputBounds=bounds, width=width, height=height,
        resampleAlg=algorithm, dstNodata=nodata,
    )


def prepare(dem_path, hard_path, developed_path, output):
    gdal.UseExceptions()
    gdal.SetCacheMax(128 * 1024 * 1024)
    source = gdal.Open(str(dem_path))
    x, dx, skew_x, y, skew_y, dy = source.GetGeoTransform()
    spatial = source.GetSpatialRef()
    if (dx, dy, skew_x, skew_y) != (5, -5, 0, 0) or spatial.GetAuthorityCode(None) != "6527":
        raise ValueError("Use the unconditioned five-foot EPSG:6527 model DEM in NAVD88 feet")
    transform = (x, CELL_FT, 0, y, 0, -CELL_FT)
    width = source.RasterXSize * 10
    height = source.RasterYSize * 10
    bounds = (x, y - height * CELL_FT, x + width * CELL_FT, y)
    output.mkdir(parents=True, exist_ok=True)

    terrain = resample(dem_path, bounds, width, height, "bilinear", nodata=NO_DATA)
    masks = {}
    for key, path in (("bulkhead", hard_path), ("developed", developed_path)):
        mask_source = gdal.Open(str(path))
        if not mask_source.GetSpatialRef().IsSame(spatial):
            raise ValueError(f"{key} mask projection must match the model DEM")
        mask = resample(path, bounds, width, height, "near", nodata=0)
        masks[key] = gdal.Translate(
            str(output / f"{key}.tif"), mask, format="GTiff", outputType=gdal.GDT_Byte,
            creationOptions=CREATION_OPTIONS,
        )

    dem = gdal.GetDriverByName("GTiff").Create(
        str(output / "terrain.tif"), width, height, 1, gdal.GDT_Float32,
        options=[*CREATION_OPTIONS, "PREDICTOR=3"],
    )
    dem.SetSpatialRef(spatial)
    dem.SetGeoTransform(transform)
    dem.SetMetadataItem("VERTICAL_DATUM", "NAVD88 (ft)")
    dem.SetMetadataItem("SOURCE_RESAMPLING", "bilinear from five-foot DEM; half-foot output spacing")
    dem.GetRasterBand(1).SetNoDataValue(NO_DATA)
    valid = hard_total = 0
    for row in range(0, height, 128):
        rows = min(128, height - row)
        values = terrain.ReadAsArray(0, row, width, rows)
        supported = np.isfinite(values) & (values != NO_DATA)
        wall = masks["bulkhead"].ReadAsArray(0, row, width, rows) != 0
        if (wall & ~supported).any():
            raise ValueError("Bulkhead mask extends beyond supported elevation")
        values[wall] = np.maximum(values[wall], BULKHEAD_NAVD88_FT)
        dem.GetRasterBand(1).WriteArray(values, 0, row)
        valid += int(np.count_nonzero(supported))
        hard_total += int(np.count_nonzero(wall))
    dem = None
    masks.clear()
    if not valid or not hard_total:
        raise ValueError("Both terrain coverage and the existing bulkhead are required")
    manifest = {
        "cellSizeFt": CELL_FT,
        "bounds": bounds,
        "width": width,
        "height": height,
        "terrainCells": valid,
        "bulkheadCells": hard_total,
        "datum": "NAVD88 ft",
        "horizontalCrs": "EPSG:6527",
        "sourceCellSizeFt": dx,
        "elevationResampling": "bilinear",
        "inputs": {
            key: {"filename": path.name, "sha256": digest(path)}
            for key, path in (("bareEarth", dem_path), ("bulkhead", hard_path), ("developed", developed_path))
        },
    }
    (output / "terrain.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"{width} × {height} grid at {CELL_FT} ft, {valid:,} terrain cells, {hard_total:,} bulkhead cells")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dem", type=Path, required=True)
    parser.add_argument("--hard", type=Path, required=True)
    parser.add_argument("--developed", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    prepare(args.dem, args.hard, args.developed, args.output)
