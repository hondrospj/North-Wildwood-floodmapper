#!/usr/bin/env python3
"""Validate local hydraulic manifests and every rendered query/color pair."""

from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from atomic_json import atomic_write_json as atomic_json
from cache_contract import sha256_file as sha256
from zoneinfo import ZoneInfo
from cache_contract import identity_matches, render_identity, simulation_identity
from frame_alignment import load_guidance_frames

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG = ROOT / "model/config/north_wildwood.json"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def decode_query(path: Path) -> tuple[np.ndarray, np.ndarray]:
    with Image.open(path) as image:
        encoded = np.asarray(image.convert("RGB"), dtype=np.uint16)
    wet = encoded[..., 2] == 1
    depth_mm = (encoded[..., 0] << 8) + encoded[..., 1]
    if np.any((encoded[..., 2] != 0) & (encoded[..., 2] != 1)):
        raise RuntimeError(f"Invalid wet flag in {path}")
    if np.any((~wet) & (depth_mm != 0)):
        raise RuntimeError(f"Dry pixels contain depth in {path}")
    return depth_mm, wet


def decode_visible(path: Path) -> tuple[np.ndarray, np.ndarray]:
    with Image.open(path) as image:
        codes = np.asarray(image, dtype=np.uint8)
        opaque = np.asarray(image.convert("RGBA"), dtype=np.uint8)[..., 3] > 0
    return codes, opaque


def depth_code_bounds(manifest):
    """Allow either color at a boundary rounded to the same query millimetre."""
    breaks = np.asarray(manifest["visibleEncoding"]["breaksFt"], dtype=np.float64)
    if (breaks.ndim != 1 or not 0 < len(breaks) < 255 or not np.isfinite(breaks).all()
            or breaks[0] <= 0 or np.any(np.diff(breaks) <= 0)):
        raise RuntimeError("Invalid depth color breaks")
    millimetres = np.arange(65536, dtype=np.float64)
    # The renderer classifies the unrounded float depth before PNG encoding.
    return tuple((1 + np.searchsorted(breaks, (millimetres + offset) / 304.8, side="right")).astype(np.uint8)
                 for offset in (-0.5001, 0.5001))


def verify_depth_codes(codes, depth_mm, wet, bounds):
    lower, upper = bounds
    depths, colors = depth_mm[wet], codes[wet]
    if np.any(colors < lower[depths]) or np.any(colors > upper[depths]):
        raise RuntimeError("Visible depth band differs from packed query depth")


def verify_file_record(
    public_directory: Path,
    record: dict[str, Any],
) -> Path:
    path = public_directory / record["path"]
    if not path.is_file():
        raise FileNotFoundError(path)
    if path.stat().st_size != int(record["bytes"]):
        raise RuntimeError(f"Byte-count mismatch for {path}")
    if sha256(path) != record["sha256"]:
        raise RuntimeError(f"SHA-256 mismatch for {path}")
    return path


def impact_code(boundary_stage_navd88_ft: float, thresholds: dict[str, Any]) -> int:
    if boundary_stage_navd88_ft < float(thresholds["moderate"]):
        return 1
    if boundary_stage_navd88_ft < float(thresholds["major"]):
        return 2
    return 3


def frame_local_date(time_utc: str, time_zone: ZoneInfo) -> str:
    value = datetime.fromisoformat(time_utc.replace("Z", "+00:00"))
    return value.astimezone(time_zone).date().isoformat()


def validate_web_grid(manifest: dict[str, Any]) -> tuple[int, int]:
    """Check that PNG edges and browser Mercator bounds describe one grid."""
    image = manifest.get("image") or {}
    if (manifest.get("schema") != "north-wildwood-physics-forecast-v2"
            or image.get("crs") != "EPSG:3857"
            or image.get("coordinateSystem") != "web-mercator"):
        raise RuntimeError("Unsupported physics image grid; rerender these products")
    width, height = image.get("width"), image.get("height")
    if type(width) is not int or type(height) is not int or min(width, height) <= 0:
        raise RuntimeError("Invalid physics image dimensions")
    try:
        a, b, c, d, e, f = map(float, image["transform"])
        (south, west), (north, east) = manifest["boundsWgs84"]
        south, west, north, east = map(float, (south, west, north, east))
        if (not all(math.isfinite(value) for value in (a, b, c, d, e, f, south, west, north, east))
                or a <= 0 or e >= 0 or b != 0 or d != 0
                or not (-180 <= west < east <= 180)
                or not (-85.05112878 < south < north < 85.05112878)):
            raise ValueError("Invalid Web Mercator transform or bounds")
        radius = 6378137.0
        merc_y = lambda latitude: radius * math.log(math.tan(math.pi / 4 + math.radians(latitude) / 2))
        projected_bounds = (radius * math.radians(west), merc_y(south),
                            radius * math.radians(east), merc_y(north))
        pixel_bounds = (c, f + e * height, c + a * width, f)
        if any(abs(actual - expected) > 1e-5 for actual, expected in zip(pixel_bounds, projected_bounds)):
            raise ValueError("PNG pixel edges do not match the browser bounds")
    except (KeyError, TypeError, ValueError) as error:
        raise RuntimeError(f"Invalid physics image georeferencing: {error}") from error
    return height, width


def validate_scenario(
    config: dict[str, Any],
    cycle_id: str,
    scenario: str,
) -> dict[str, Any]:
    run_directory = ROOT / "model/runs" / cycle_id / scenario
    run_manifest = read_json(run_directory / "run_manifest.json")
    public_directory = run_directory / "public"
    manifest = read_json(public_directory / "manifest.json")
    if run_manifest.get("status") != "complete" or manifest.get("status") != "complete":
        raise RuntimeError(f"{scenario} is not marked complete")
    if run_manifest.get("cycleId") != cycle_id or manifest.get("cycleId") != cycle_id:
        raise RuntimeError(f"{scenario} cycle mismatch")
    if run_manifest.get("scenario") != scenario or manifest.get("scenario") != scenario:
        raise RuntimeError(f"{scenario} scenario mismatch")
    render_shape = validate_web_grid(manifest)
    depth_bounds = depth_code_bounds(manifest)
    if run_manifest["output"]["frameCount"] != manifest["frameCount"]:
        raise RuntimeError(f"{scenario} frame count mismatch")
    maximum_speed = float(run_manifest["qualitySummary"]["maximumSpeedMps"])
    if not np.isfinite(maximum_speed) or maximum_speed > 5.0:
        raise RuntimeError(
            f"{scenario} has an implausible maximum speed of {maximum_speed:.3f} m/s"
        )

    frames = manifest["frames"]
    expected_interval = int(manifest["frameIntervalSeconds"])
    if len(frames) != manifest["frameCount"] or expected_interval != int(run_manifest["output"]["intervalSeconds"]):
        raise RuntimeError(f"{scenario} solver/render output interval or count mismatch")
    timestamps = [
        datetime.fromisoformat(frame["timeUtc"].replace("Z", "+00:00"))
        for frame in frames
    ]
    for before, after in zip(timestamps, timestamps[1:]):
        if int((after - before).total_seconds()) != expected_interval:
            raise RuntimeError(f"{scenario} contains an unexpected frame interval")

    time_zone = ZoneInfo(config["render"]["dailyMaximumTimeZone"])
    daily_maximums: dict[str, np.ndarray] = {}
    daily_impacts: dict[str, np.ndarray] = {}
    impact_thresholds = config["render"]["impactThresholdsNavd88Ft"]
    impact_arrival_codes: np.ndarray | None = None
    cycle_guidance_path = ROOT / "model/state" / f"petss_{cycle_id}.json"
    guidance = read_json(
        cycle_guidance_path
        if cycle_guidance_path.is_file()
        else ROOT / "model/state/latest_petss.json"
    )
    if guidance.get("cycleId") != cycle_id:
        raise RuntimeError(f"{scenario} validation guidance cycle mismatch")
    simulation = simulation_identity(ROOT, config, guidance, scenario, run_manifest.get("runOptions"))
    rendered = render_identity(ROOT, config, simulation)
    if not identity_matches(run_manifest.get("simulationIdentity"), simulation):
        raise RuntimeError(f"{scenario} simulation identity does not match current inputs/settings")
    if (not identity_matches(manifest.get("renderIdentity"), rendered)
            or manifest.get("simulationIdentitySha256") != simulation["sha256"]):
        raise RuntimeError(f"{scenario} render identity does not match current inputs/settings")
    statistics = read_json(run_directory / "hydraulic/frame_statistics.json")
    guidance_frames = load_guidance_frames(guidance, scenario, statistics, run_manifest.get("runOptions", {}).get("constant_stage_m"))
    if len(guidance_frames) != len(frames):
        raise RuntimeError(f"{scenario} guidance/render frame count mismatch")
    total_bytes = 0
    for index, frame in enumerate(frames):
        guidance_frame = guidance_frames[index]
        if (
            frame["timeUtc"] != guidance_frame["timeUtc"]
            or int(frame["modelTimeSeconds"])
            != int(guidance_frame["secondsFromModelStart"])
            or abs(
                float(frame["boundaryStageNavd88M"])
                - float(guidance_frame["navd88M"])
            )
            > 1e-6
            or abs(
                float(frame["boundaryStageNavd88Ft"])
                - float(guidance_frame["navd88Ft"])
            )
            > 1e-6
        ):
            raise RuntimeError(f"{scenario} frame {index} does not match PETSS")
        visible_path = verify_file_record(public_directory, frame["visible"])
        impact_path = verify_file_record(public_directory, frame["impact"])
        query_path = verify_file_record(public_directory, frame["query"])
        total_bytes += (
            visible_path.stat().st_size
            + impact_path.stat().st_size
            + query_path.stat().st_size
        )
        depth_mm, wet = decode_query(query_path)
        if depth_mm.shape != render_shape:
            raise RuntimeError(f"Query/image grid shape mismatch at {scenario} frame {index}")
        visible_codes, visible_mask = decode_visible(visible_path)
        impact_codes, impact_mask = decode_visible(impact_path)
        if visible_codes.shape != depth_mm.shape:
            raise RuntimeError(f"Visible/query shape mismatch at {scenario} frame {index}")
        if not np.array_equal(visible_codes > 0, wet) or not np.array_equal(visible_mask, wet):
            raise RuntimeError(f"Visible/query wet mask mismatch at {scenario} frame {index}")
        verify_depth_codes(visible_codes, depth_mm, wet, depth_bounds)
        if impact_codes.shape != depth_mm.shape:
            raise RuntimeError(f"Impact/query shape mismatch at {scenario} frame {index}")
        if impact_arrival_codes is None:
            impact_arrival_codes = np.zeros(impact_codes.shape, dtype=np.uint8)
        newly_wet = wet & (impact_arrival_codes == 0)
        impact_arrival_codes[newly_wet] = impact_code(
            float(frame["boundaryStageNavd88Ft"]),
            impact_thresholds,
        )
        expected_impact = np.where(wet, impact_arrival_codes, 0)
        if not np.array_equal(impact_codes, expected_impact) or not np.array_equal(impact_mask, wet):
            raise RuntimeError(f"Impact classification or wet mask mismatch at {scenario} frame {index}")
        if int(np.count_nonzero(wet)) != int(frame["wetPixelCount"]):
            raise RuntimeError(f"Wet pixel count mismatch at {scenario} frame {index}")
        decoded_maximum_m = float(np.max(depth_mm)) / 1000.0
        if abs(decoded_maximum_m - float(frame["maximumDepthM"])) > 0.002:
            raise RuntimeError(f"Maximum depth mismatch at {scenario} frame {index}")
        date_local = frame_local_date(frame["timeUtc"], time_zone)
        if date_local not in daily_maximums:
            daily_maximums[date_local] = depth_mm.copy()
            daily_impacts[date_local] = impact_codes.copy()
        else:
            np.maximum(daily_maximums[date_local], depth_mm, out=daily_maximums[date_local])
            np.maximum(daily_impacts[date_local], impact_codes, out=daily_impacts[date_local])
        if index % 100 == 0 or index == len(frames) - 1:
            print(f"  {scenario}: validated {index + 1}/{len(frames)} frames")

    daily_records = {record["dateLocal"]: record for record in manifest["dailyMaximums"]}
    if set(daily_records) != set(daily_maximums):
        raise RuntimeError(f"{scenario} daily-maximum date set mismatch")
    for date_local, expected_depth_mm in daily_maximums.items():
        record = daily_records[date_local]
        query_path = verify_file_record(public_directory, record["query"])
        visible_path = verify_file_record(public_directory, record["visible"])
        impact_path = verify_file_record(public_directory, record["impact"])
        actual_depth_mm, actual_wet = decode_query(query_path)
        if actual_depth_mm.shape != render_shape:
            raise RuntimeError(f"{scenario} {date_local} daily query/image grid shape mismatch")
        visible_codes, visible_mask = decode_visible(visible_path)
        impact_codes, impact_mask = decode_visible(impact_path)
        if not np.array_equal(actual_depth_mm, expected_depth_mm):
            raise RuntimeError(
                f"{scenario} {date_local} is not the cellwise 15-minute maximum"
            )
        if not np.array_equal(visible_codes > 0, actual_wet) or not np.array_equal(visible_mask, actual_wet):
            raise RuntimeError(f"{scenario} {date_local} daily visible/query mismatch")
        verify_depth_codes(visible_codes, actual_depth_mm, actual_wet, depth_bounds)
        if not np.array_equal(impact_codes, daily_impacts[date_local]) or not np.array_equal(impact_mask, actual_wet):
            raise RuntimeError(f"{scenario} {date_local} daily impact is not exact")
        total_bytes += (
            query_path.stat().st_size
            + visible_path.stat().st_size
            + impact_path.stat().st_size
        )

    return {
        "scenario": scenario,
        "simulationIdentitySha256": simulation["sha256"],
        "renderIdentitySha256": rendered["sha256"],
        "runManifestSha256": sha256(run_directory / "run_manifest.json"),
        "publicManifestSha256": sha256(public_directory / "manifest.json"),
        "frameCount": len(frames),
        "dailyMaximumCount": len(daily_records),
        "maximumSpeedMps": maximum_speed,
        "triangleCount": run_manifest["domain"]["triangleCount"],
        "openBoundaryEdgeCount": run_manifest["domain"]["openBoundaryEdgeCount"],
        "renderWidth": manifest["image"]["width"],
        "renderHeight": manifest["image"]["height"],
        "publicBytes": total_bytes,
        "boundsWgs84": manifest["boundsWgs84"],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--cycle-id")
    args = parser.parse_args()

    config = read_json(args.config.resolve())
    guidance = read_json(ROOT / "model/state/latest_petss.json")
    cycle_id = args.cycle_id or guidance["cycleId"]
    results = [
        validate_scenario(config, cycle_id, scenario)
        for scenario in config["petss"]["scenarios"]
    ]
    if len({json.dumps(result["boundsWgs84"]) for result in results}) != 1:
        raise RuntimeError("Scenario render bounds do not match")
    if len({result["frameCount"] for result in results}) != 1:
        raise RuntimeError("Scenario frame counts do not match")

    report = {
        "schema": "north-wildwood-product-validation-v1",
        "status": "passed",
        "validatedUtc": utc_now(),
        "cycleId": cycle_id,
        "scenarios": results,
        "productIdentitySha256ByScenario": {result["scenario"]: result["renderIdentitySha256"] for result in results},
        "totalPublicBytes": sum(result["publicBytes"] for result in results),
    }
    path = ROOT / "model/state" / f"validation_{cycle_id}.json"
    atomic_json(path, report)
    print(
        f"Validated {cycle_id}: {report['totalPublicBytes'] / 1048576:.1f} MiB "
        "across all scenarios."
    )
    print(path)


if __name__ == "__main__":
    main()
