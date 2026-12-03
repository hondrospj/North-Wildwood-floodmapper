#!/usr/bin/env python3
"""Validate generated JSON without treating a data update as an application release."""
from datetime import datetime, timedelta, timezone
import csv
import hashlib
import json
import math
from pathlib import Path

from release_schemas import validate_generated


# PETSS is normally issued every six hours. A release may retain up to three
# days of a source outage only while real future guidance remains. Rebuilding a
# JSON file does not reset this age: it is measured from petssCycleUtc.
MAX_SOURCE_AGE_HOURS = 72
MAX_FUTURE_CLOCK_SKEW_HOURS = 1
RESEARCH_GUIDANCE_PATH = "data/experimental_petss_guidance.json"
V41_FORECAST_FILES = ("data/v41/latest.json", "data/v41/latest.png", "data/v41/latest.csv")

# NOAA Stone Harbor station 8535581 / NWPS gauge SHBN4. North Wildwood's
# municipal gauge and local impact categories have separate reference values.
STONE_HARBOR_NAVD88_OFFSET_FT = -2.66
STONE_HARBOR_THRESHOLDS_MLLW = {"minorLow": 6.1, "moderateLow": 7.1, "majorLow": 8.1}
STONE_HARBOR_THRESHOLDS_NAVD88 = {
    key: round(level + STONE_HARBOR_NAVD88_OFFSET_FT, 2)
    for key, level in STONE_HARBOR_THRESHOLDS_MLLW.items()
}


# Keep these entries aligned with paths-ignore in all four regression workflows.
GENERATED_FILES = frozenset({
    "forecast.json", "data/experimental_petss_guidance.json", "observed.json",
    "observed15min.json", "stone_harbor_observed15min.json", "toptides.json",
    "observed_archive_index.json", "lewes_archive_index.json", "lewes_hourly.json",
})
GENERATED_DIRECTORIES = (
    "observed_archive/", "city-gauge/data/", "city-gauge/comparison/",
)


def is_generated_data(path):
    """Only known generated JSON can inherit the application ancestor's checks."""
    return path in GENERATED_FILES or path in V41_FORECAST_FILES or (
        path.endswith(".json") and any(path.startswith(prefix) for prefix in GENERATED_DIRECTORIES)
    )


def read_json(path):
    def reject_constant(value):
        raise ValueError(f"{path}: nonfinite JSON number {value}")

    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"{path}: duplicate JSON key {key}")
            result[key] = value
        return result

    def finite_float(value):
        result = float(value)
        if not math.isfinite(result):
            raise ValueError(f"{path}: nonfinite JSON number")
        return result

    payload = json.loads(path.read_text(), parse_constant=reject_constant, parse_float=finite_float,
                         object_pairs_hook=unique_object)
    if not isinstance(payload, (dict, list)) or not payload:
        raise ValueError(f"{path}: generated data must be a nonempty JSON object or array")
    return payload


def utc_time(value, label):
    if not isinstance(value, str):
        raise ValueError(f"{label}: UTC timestamp is required")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset().total_seconds() != 0:
        raise ValueError(f"{label}: timestamp must identify UTC")
    return parsed.astimezone(timezone.utc)


def finite_number(value, label):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{label}: finite numeric water level is required")
    return value


def available_v41_paths(source):
    paths = tuple(path for path in V41_FORECAST_FILES if (source / path).exists())
    if paths and paths != V41_FORECAST_FILES:
        raise ValueError("V41 forecast must include its manifest, chart, and hourly data")
    return paths


def validate_v41(source, now=None):
    for relative in V41_FORECAST_FILES:
        path = source / relative
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(source.resolve()):
            raise ValueError(f"Missing or invalid V41 artifact: {relative}")
    manifest, chart, hourly = (source / filename for filename in V41_FORECAST_FILES)
    payload = read_json(manifest)
    if not isinstance(payload, dict) or payload.get("status") not in ("passed", "ready", "ok"):
        raise ValueError("V41 forecast has not passed validation")
    issue = utc_time(payload.get("issue_utc"), "V41 issue_utc")
    now = datetime.now(timezone.utc) if now is None else now
    if issue.hour not in (0, 6, 12, 18) or issue.minute or issue.second or issue.microsecond:
        raise ValueError("V41 issue must be a supported UTC cycle")
    if issue > now:
        raise ValueError("V41 issue is in the future")
    hours = payload.get("forecast_hours")
    paths = payload.get("weather_paths")
    if type(hours) is not int or not 1 <= hours <= (144 if issue.hour in (6, 18) else 360):
        raise ValueError("V41 forecast horizon is invalid for the issue cycle")
    if type(paths) is not int or not 1 <= paths <= 103:
        raise ValueError("V41 weather path count is invalid")
    if payload.get("chart_url") != chart.name or payload.get("csv_url") != hourly.name:
        raise ValueError("V41 output URLs must identify the published same-directory files")
    label = payload.get("proxy_label")
    if not isinstance(label, str) or not 1 <= len(label.strip()) <= 180:
        raise ValueError("V41 forecast must identify its gauge proxy")
    if not 1 <= manifest.stat().st_size <= 1_000_000:
        raise ValueError("V41 forecast manifest is too large")
    if not 8 <= chart.stat().st_size <= 5_000_000:
        raise ValueError("V41 chart size is invalid")
    with chart.open("rb") as content:
        if content.read(8) != b"\x89PNG\r\n\x1a\n":
            raise ValueError("V41 chart must be a PNG")
    if not 1 <= hourly.stat().st_size <= 5_000_000 or "\x00" in hourly.read_text(encoding="utf-8"):
        raise ValueError("V41 hourly data must be a nonempty UTF-8 CSV")
    # Older chart-only snapshots predate the map feed and its file inventory.
    if "files" in payload or "mapForecast" in payload:
        files = payload.get("files")
        for artifact in (hourly, chart):
            declared = files.get(artifact.name) if isinstance(files, dict) else None
            if (not isinstance(declared, dict) or type(declared.get("bytes")) is not int
                    or declared["bytes"] != artifact.stat().st_size
                    or declared.get("sha256") != hashlib.sha256(artifact.read_bytes()).hexdigest()):
                raise ValueError(f"V41 {artifact.name} differs from its manifest")
    if "mapForecast" in payload:
        feed = payload["mapForecast"]
        expected_hours = 144 if issue.hour in (6, 18) else 360
        if (not isinstance(feed, dict) or payload["status"] != "passed" or payload.get("experimental") is not True
                or paths != 103 or hours != expected_hours or feed.get("sourceCsvSha256") != files[hourly.name]["sha256"]
                or feed.get("sourceType") != "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS"
                or (feed.get("stationId"), feed.get("usgsGaugeId")) != ("8535581", "01411360")
                or (feed.get("sourceDatum"), feed.get("mapDatum")) != ("MLLW", "NAVD88")
                or utc_time(feed.get("sourceCycleUtc"), "V41 map cycle") != issue):
            raise ValueError("V41 map feed differs from the declared station, cycle or CSV")
        levels = ("weighted_mean_ft_NAVD88", "weighted_p10_ft_NAVD88", "weighted_p90_ft_NAVD88")
        with hourly.open(encoding="utf-8", newline="") as stream:
            rows = csv.DictReader(stream)
            columns = rows.fieldnames or []
            if (len(set(columns)) != len(columns)
                    or not {"issue_utc", "valid_time_utc", "lead_hours", *levels} <= set(columns)):
                raise ValueError("V41 hourly map CSV columns are invalid")
            count = 0
            for count, row in enumerate(rows, start=1):
                if (None in row or None in row.values() or utc_time(row["issue_utc"], "V41 row issue") != issue
                        or utc_time(row["valid_time_utc"], "V41 valid time") != issue + timedelta(hours=count)
                        or int(row["lead_hours"]) != count):
                    raise ValueError(f"V41 timeline mismatch at lead {count}")
                mean, low, high = (float(row[key]) for key in levels)
                if not all(-50 < value < 50 for value in (mean, low, high)) or low > high:
                    raise ValueError(f"V41 forecast levels are invalid at lead {count}")
            if count != hours:
                raise ValueError("V41 hourly map CSV is incomplete")
    return {"cycle": issue.isoformat(), "forecastHours": hours, "weatherPaths": paths}


def validate_forecast(payload, now=None):
    """Protect time, scenario, and datum invariants consumed by the browser."""
    if not isinstance(payload, dict):
        raise ValueError("Forecast must be a JSON object")
    if payload.get("sourceDatum") != "MLLW" or payload.get("mapDatum") != "NAVD88":
        raise ValueError("Forecast must explicitly identify MLLW input and NAVD88 map datums")
    offset = finite_number(payload.get("navd88OffsetFromMllwFt"), "forecast datum offset")
    if offset != STONE_HARBOR_NAVD88_OFFSET_FT:
        raise ValueError("Forecast datum conversion differs from the NOAA Stone Harbor reference")
    issued = utc_time(payload.get("issuedUtc"), "forecast issuedUtc")
    cycle = utc_time(payload.get("petssCycleUtc"), "forecast petssCycleUtc")
    now = datetime.now(timezone.utc) if now is None else now
    if now.tzinfo is None or now.utcoffset().total_seconds() != 0:
        raise ValueError("Forecast validation clock must identify UTC")
    if cycle > issued:
        raise ValueError("Forecast source cycle cannot follow its generation timestamp")
    start = utc_time(payload.get("forecastStartUtc"), "forecast start")
    end = utc_time(payload.get("forecastEndUtc"), "forecast end")
    if end <= start or end <= issued:
        raise ValueError("Forecast must cover a positive interval after generation")
    if end <= now:
        raise ValueError("Forecast guidance has expired; no future coverage remains")
    source_age = (now - cycle).total_seconds() / 3600
    if source_age > MAX_SOURCE_AGE_HOURS:
        raise ValueError("Forecast source cycle is older than the 72-hour release policy")
    if (issued - now).total_seconds() > MAX_FUTURE_CLOCK_SKEW_HOURS * 3600:
        raise ValueError("Forecast generation timestamp is implausibly in the future")
    scenarios = payload.get("scenarioForecasts", {})
    timelines = {}
    for scenario in ("mean", "lowEnd", "highEnd"):
        hours = scenarios.get(scenario, {}).get("hours")
        if not isinstance(hours, list) or not hours:
            raise ValueError(f"Forecast {scenario} scenario has no hours")
        times = []
        for hour in hours:
            timestamp = utc_time(hour.get("timeUtc"), f"{scenario} timeUtc")
            if times and timestamp - times[-1] != timedelta(hours=1):
                raise ValueError(f"Forecast {scenario} must have consecutive hourly timestamps")
            navd = finite_number(hour.get("navd88StageFt"), f"{scenario} NAVD88")
            mllw = finite_number(hour.get("mllwStageFt"), f"{scenario} MLLW")
            if abs(navd - (mllw + offset)) > 0.021:
                raise ValueError(f"Forecast {scenario} has inconsistent MLLW/NAVD88 conversion")
            times.append(timestamp)
        if times[0] != start or times[-1] != end:
            raise ValueError(f"Forecast {scenario} hours do not match the declared interval")
        timelines[scenario] = times
    if not (timelines["mean"] == timelines["lowEnd"] == timelines["highEnd"]):
        raise ValueError("Forecast scenarios must use identical valid times")
    for mean, low, high in zip(*(scenarios[key]["hours"] for key in ("mean", "lowEnd", "highEnd"))):
        if not low["navd88StageFt"] - 0.021 <= mean["navd88StageFt"] <= high["navd88StageFt"] + 0.021:
            raise ValueError("Forecast low/mean/high scenario levels are out of order")
    if payload.get("hours") != scenarios["mean"]["hours"]:
        raise ValueError("Operational forecast hours must equal the published mean scenario")
    return {"hours": len(timelines["mean"]), "cycle": cycle.isoformat(), "sourceAgeHours": round(source_age, 3),
            "remainingCoverageHours": round((end - now).total_seconds() / 3600, 3)}


def validate_operational_petss(source, now=None):
    """Validate the Stone Harbor PETSS forecast and its matching research sidecar."""
    source = Path(source)
    now = datetime.now(timezone.utc) if now is None else now
    forecast = read_json(source / "forecast.json")
    receipt = validate_forecast(forecast, now=now)
    cycle = utc_time(forecast["petssCycleUtc"], "forecast petssCycleUtc")
    issued = utc_time(forecast["issuedUtc"], "forecast issuedUtc")
    if cycle.hour not in (0, 6, 12, 18) or any((cycle.minute, cycle.second, cycle.microsecond)):
        raise ValueError("Forecast source must be an exact 00Z, 06Z, 12Z or 18Z PETSS cycle")
    if utc_time(forecast["forecastStartUtc"], "forecast start") != issued:
        raise ValueError("Forecast coverage must start at issuance")

    directory = f"petss.{cycle:%Y%m%d}"
    cycle_name = f"t{cycle:%H}z"
    source_url = f"https://nomads.ncep.noaa.gov/pub/data/nccf/com/petss/prod/{directory}/petss.{cycle_name}.csv.tar.gz"
    source_member = f"{directory}/{cycle_name}.csv/8535581.csv"
    if (forecast.get("stationId"), forecast.get("noaaGaugeId"), forecast.get("usgsGaugeId")) != (
        "8535581", "8535581", "01411360"
    ):
        raise ValueError("Forecast reference station differs from the Stone Harbor gauges")
    if (forecast.get("sourceUrl"), forecast.get("sourceMember"), forecast.get("sourceType")) != (
        source_url, source_member, "NOMADS_PETSS_FORECAST_ONLY_station_csv_TWL_TWL10p_TWL90p"
    ):
        raise ValueError("Forecast source does not match the NOAA PETSS cycle and station")
    if (forecast.get("operationalForecastProduct"), forecast.get("operationalForecastStatistic")) != (
        "TWL", "ensemble_mean"
    ):
        raise ValueError("Operational forecast must use the NOAA PETSS ensemble mean")
    if (forecast.get("thresholdsMLLW") != STONE_HARBOR_THRESHOLDS_MLLW
        or forecast.get("thresholdsNAVD88") != STONE_HARBOR_THRESHOLDS_NAVD88):
        raise ValueError("Forecast flood thresholds differ from the NOAA Stone Harbor reference")

    scenarios = forecast["scenarioForecasts"]
    if forecast.get("forecasts") != scenarios:
        raise ValueError("Forecast scenario copies disagree")
    for key, product, column in (("mean", "mean", "TWL"), ("lowEnd", "e90", "TWL90p"),
                                 ("highEnd", "e10", "TWL10p")):
        metadata = forecast.get("products", {}).get(key, {})
        if (metadata.get("sourceUrl"), metadata.get("sourceMember"), metadata.get("petssCycleUtc"),
            metadata.get("product")) != (source_url, source_member, forecast["petssCycleUtc"], product):
            raise ValueError(f"Forecast {key} product does not match the issued PETSS source")
        for hour in scenarios[key]["hours"]:
            raw = finite_number(hour.get("rawPetssValue"), f"{key} raw PETSS level")
            scale = finite_number(hour.get("rawPetssScale"), f"{key} raw PETSS scale")
            mllw = hour["mllwStageFt"]
            navd = hour["navd88StageFt"]
            if ((hour.get("product"), hour.get("sourceColumn"), hour.get("scenario"),
                 hour.get("sourceDatum")) != (product, column, key, "NAVD88")
                or scale != 1.0 or hour.get("twlMllwFt") != mllw or hour.get("sourceStageFt") != navd
                or abs(mllw - raw) > 0.005001
                or abs(navd - (raw + forecast["navd88OffsetFromMllwFt"])) > 0.005001):
                raise ValueError(f"Forecast {key} does not retain the issued PETSS levels")

    research = read_json(source / RESEARCH_GUIDANCE_PATH)
    validate_generated(RESEARCH_GUIDANCE_PATH, research)
    generated = utc_time(research["generatedUtc"], "research generatedUtc")
    if not issued <= generated <= now + timedelta(hours=MAX_FUTURE_CLOCK_SKEW_HOURS):
        raise ValueError("Research guidance generation does not match forecast issuance")
    zones = research["zones"]
    if len(zones) != 1 or (
        zones[0].get("zoneId"), zones[0].get("stationId"), zones[0].get("sourceUrl"), zones[0].get("petssCycleUtc")
    ) != ("default", "8535581", source_url, forecast["petssCycleUtc"]):
        raise ValueError("Research guidance does not match the issued PETSS station and cycle")
    research_hours = zones[0].get("hours", [])
    if [hour["validUtc"] for hour in research_hours] != [hour["timeUtc"] for hour in forecast["hours"]]:
        raise ValueError("Research guidance hours do not match the issued forecast")
    return receipt


def validate_data(source, changed_paths, now=None, *, operational_petss=False):
    """Validate every changed generated file, plus the shared operational forecast."""
    source = Path(source)
    paths = sorted(set(changed_paths))
    for path in paths:
        if not is_generated_data(path):
            raise ValueError(f"Application file cannot use the generated-data release path: {path}")
        if path == "forecast.json" or (operational_petss and path == RESEARCH_GUIDANCE_PATH):
            continue  # The shared forecast validation below also checks required files.
        if path in V41_FORECAST_FILES:
            continue  # Validate the complete forecast trio below.
        validate_generated(path, read_json(source / path))
    forecast = (validate_operational_petss(source, now=now) if operational_petss else
                validate_forecast(read_json(source / "forecast.json"), now=now))
    if any(path in {"observed.json", "observed15min.json", "stone_harbor_observed15min.json", "observed_archive_index.json"}
           or path.startswith(("city-gauge/", "observed_archive/stone-harbor/")) for path in paths):
        from validate_observed_contract import validate
        validate(source / "observed15min.json")
    result = {"validatedGeneratedFiles": len(paths), "forecast": forecast}
    if any(path in V41_FORECAST_FILES for path in paths):
        result["v41"] = validate_v41(source, now=now)
    return result
