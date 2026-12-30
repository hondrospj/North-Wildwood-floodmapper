"""Rebuild the checked release with exact input tiles and an empty working directory."""

import argparse
import hashlib
import json
from pathlib import Path

from assemble import build
from measure import run
from tiles import index
from validate import validate

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LAYER = ROOT / "assets/3d/NorthWildwoodBuildings3D.geojson"
SUBDIR = {"2019": "laz", "2020": "laz-2020", "2022": "laz-2022"}


def rebuild(source, survey, work):
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    manifest = json.loads((HERE / "sources.json").read_bytes())
    work.mkdir(parents=True, exist_ok=False)
    for year, tiles in manifest.items():
        for tile in tiles:
            path = survey / SUBDIR[year] / tile["url"].rsplit("/", 1)[1]
            with path.open("rb") as stream:
                sha = hashlib.file_digest(stream, "sha256").hexdigest()
            if sha != tile["sha256"]:
                raise ValueError(f"Unexpected tile content: {path}")
    index(source, survey, work)
    for year, tiles in manifest.items():
        if json.loads((work / year / "sources.json").read_bytes()) != tiles:
            raise ValueError(f"Unexpected survey coverage in {year}")
        run(source, work, year)
    output = work / LAYER.name
    build(source, work, ROOT, output, work / "measurements.csv")
    validate(source, output, ROOT / "Boundaries/North Wildwood.geojson")
    if output.read_bytes() != LAYER.read_bytes():
        raise ValueError("Rebuilt layer differs from the checked-in file")
    print("Byte-identical release", hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("survey", type=Path)
    parser.add_argument("work", type=Path)
    args = parser.parse_args()
    rebuild(args.original, args.survey, args.work)
