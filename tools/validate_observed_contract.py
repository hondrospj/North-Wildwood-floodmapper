"""Validate the generated North Wildwood composite archive before publication."""
import argparse
import json
from pathlib import Path

from observation_quality import POLICY_VERSION
from release_schemas import validate_compact


def validate(path: Path) -> dict:
    payload = json.loads(path.read_text())
    validate_compact(payload, "north-wildwood-composite-observed-15min-v2")
    if payload.get("qualityPolicyVersion") != POLICY_VERSION:
        raise ValueError("Archive quality policy is missing or stale")

    city_count = calibrated = missing = total = 0
    for day in payload["days"]:
        for source, quality, span in zip(day["s"], day["q"], day["g"]):
            if quality == "-" and (source != "-" or span is not None):
                raise ValueError(f"Missing composite sample has source or span on {day['d']}")
            if source == "L" and (quality != "C" or not day.get("replay")):
                raise ValueError("Lewes replay must retain its calibration provenance")
        city_samples = day["s"].count("N")
        if day.get("n", 0) != city_samples:
            raise ValueError(f"Daily city count differs from sample provenance on {day['d']}")
        city_count += city_samples
        calibrated += day["q"].count("C")
        missing += day["q"].count("-")
        total += len(day["v"])

    counts = {
        "cityQuarterHours": city_count,
        "calibratedReplayQuarterHours": calibrated,
        "unavailableQuarterHours": missing,
        "validQuarterHours": total - missing,
        "totalQuarterHours": total,
    }
    for key, actual in counts.items():
        if payload["quality"].get(key) != actual:
            raise ValueError(f"Archive {key} differs from sample provenance")
    return {"days": len(payload["days"]), "cityQuarterHours": city_count,
            "qualityPolicyVersion": POLICY_VERSION}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", nargs="?", type=Path, default=Path("observed15min.json"))
    print(json.dumps(validate(parser.parse_args().archive), indent=2))
