"""Exercise the release validator against a small independently rendered catalog."""
import argparse
import contextlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

import numpy as np
from osgeo import gdal, osr
from PIL import Image

import simulate_north_wildwood_hydraulics as model
import validate_north_wildwood_render_connectivity as validator
from test_north_wildwood_developed_render import write_raster


def run(directory):
    graph = directory / "graph"
    graph.mkdir()
    terrain = np.full((35, 35), 20, dtype="<i2")
    connection = terrain.copy()
    # One enclosed five-foot pixel has low ground and high direct activation.
    # A second low pocket on the border stays disconnected and turns green.
    for cells in (np.s_[15:20, 15:20], np.s_[20:25, 30:35]):
        terrain[cells] = 10
        connection[cells] = 90
    source = np.zeros(terrain.shape, dtype=np.uint8)
    source[:5, :5] = 1
    for name, values in (
        ("elevation10", terrain),
        ("connection10", connection),
        ("developed_flag", np.zeros_like(source)),
        ("source_flag", source),
        ("zone_id", np.zeros(terrain.shape, dtype="<i4")),
    ):
        values.tofile(graph / f"{name}.raw")
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(6527)
    projection = srs.ExportToWkt()
    dem = directory / "terrain.tif"
    road = directory / "roads.tif"
    write_raster(dem, terrain, (0, 1, 0, 35, 0, -1), projection, gdal.GDT_Int16)
    write_raster(road, np.ones((7, 7), dtype=np.uint8), (0, 5, 0, 35, 0, -5), projection, gdal.GDT_Byte)
    atlas = directory / "atlas"
    with patch.multiple(model, WIDTH=35, HEIGHT=35, PHASE_DIRECTORIES={"filling": "filling"}):
        model.render_assets(graph, dem, road, atlas, {})
    options = SimpleNamespace(graph=graph, assets=atlas, road_mask=road)
    checks = TestCase()
    with patch.multiple(
        validator, WIDTH=35, HEIGHT=35, RENDER_WIDTH=7, RENDER_HEIGHT=7,
        PHASE_DIRECTORIES={"filling": "filling"}, parse_args=lambda: options,
    ):
        validator.main()
        frame = atlas / "StagePNGs/North Wildwood/filling/NorthWildwoodStagep0330.png"
        original = frame.read_bytes()
        for coordinate, expected, replacement, error in (
            ((3, 3), 3, 2, "stage category"),
            ((6, 4), 4, 0, "green diagnostic"),
            ((6, 4), 4, 6, "palette index"),
        ):
            with Image.open(frame) as image:
                checks.assertEqual(image.getpixel(coordinate), expected)
                image.putpixel(coordinate, replacement)
                image.save(frame)
            with checks.assertRaisesRegex(AssertionError, error):
                validator.main()
            frame.write_bytes(original)

    # Keep alpha constant so a check that compares only opacity would miss this.
    with Image.open(frame) as indexed:
        colored = indexed.convert("RGBA")
        companion = frame.with_suffix(".webp")
        colored.save(companion, lossless=True)
        check_webp(indexed, companion)
        colored.putpixel((3, 3), (1, 2, 3, colored.getpixel((3, 3))[3]))
        colored.save(companion, lossless=True)
        with checks.assertRaisesRegex(AssertionError, "WebP pixels"):
            check_webp(indexed, companion)


def check_webp(indexed, path):
    with Image.open(path) as companion:
        if companion.format != "WEBP" or companion.size != indexed.size:
            raise AssertionError(f"Unexpected WebP format or dimensions in {path}")
        if indexed.convert("RGBA").tobytes() != companion.convert("RGBA").tobytes():
            raise AssertionError(f"WebP pixels differ from the indexed PNG in {path}")


def check_published_atlas(assets):
    """Check the two user-visible products even when raw engineering inputs are absent."""
    failures = []
    checked = 0
    depth_palette = model.palette(model.DEPTH_COLORS, 12)
    stage_palette = model.palette(model.STAGE_COLORS, 4)
    for phase, folder in validator.PHASE_DIRECTORIES.items():
        for value in range(0, 2001, 10):
            code = f"p{value:04d}"
            depth_path = assets / "DepthPNGs" / "North Wildwood" / folder / f"NorthWildwoodDepth{code}.png"
            stage_path = assets / "StagePNGs" / "North Wildwood" / folder / f"NorthWildwoodStage{code}.png"
            with Image.open(depth_path) as depth, Image.open(stage_path) as stage:
                if (depth.mode != "P" or stage.mode != "P" or depth.size != stage.size
                        or depth.size != (validator.RENDER_WIDTH, validator.RENDER_HEIGHT)):
                    raise AssertionError(f"Unexpected indexed products for {phase} {code}")
                for image, palette in ((depth, depth_palette), (stage, stage_palette)):
                    if (image.getpalette(), image.info.get("transparency")) != palette:
                        raise AssertionError(f"Incorrect color or opacity table for {phase} {code}")
                check_webp(depth, depth_path.with_suffix(".webp"))
                check_webp(stage, stage_path.with_suffix(".webp"))
                d, s = np.array(depth), np.array(stage)
            # Equal clear and diagnostic footprints imply equal wet footprints
            # once both palettes have been bounded to their supported ranges.
            if np.any(d > 12) or np.any(s > 4):
                raise AssertionError(f"Unknown indexed class for {phase} {code}")
            disagree = np.count_nonzero(
                ((d == 0) != (s == 0)) | ((d == 12) != (s == 4))
            )
            if disagree:
                failures.append(f"{phase} {code}: {disagree} pixels")
            checked += 1
    if failures:
        raise AssertionError(f"{len(failures)} inconsistent Stage/Depth frames: " + ", ".join(failures))
    print(f"Matched wet, clear, and diagnostic pixels in all {checked} published Stage/Depth frames and all {checked * 2} WebPs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, help="Also validate every final published Stage/Depth pair")
    args = parser.parse_args()
    with TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
        run(Path(directory))
    print("Validated 201 stages, enclosed low ground, and four single-pixel corruptions")
    if args.assets:
        check_published_atlas(args.assets)
