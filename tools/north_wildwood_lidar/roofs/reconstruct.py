"""Reproduce the city roof package from local survey files. No network calls."""

import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent))


def reconstruct(points, work, ortho):
    from assemble_roofs import run
    from samples import samples
    from surfaces import process

    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    source = ROOT / "assets/3d/NorthWildwoodBuildings3D.geojson"
    if (
        hashlib.sha256(source.read_bytes()).hexdigest()
        != "e029f07d1d40ad96c0a4ba786c2c4482269fc54f0770fe3a9e828566960293e2"
    ):
        raise ValueError("Use the matching inventory version")
    work.mkdir(parents=True)
    for y, tiles in json.loads((HERE.parent / "sources.json").read_bytes()).items():
        if json.loads((points / y / "sources.json").read_bytes()) != tiles:
            raise ValueError("Tiles differ from the reviewed point index")
    (work / "points").symlink_to(points.resolve(), target_is_directory=True)
    samples(source, work)
    for start in (0, 1550, 3100):
        process(source, work, start, start + 1550)
    checked = gzip.decompress((HERE / "alignment.json.gz").read_bytes())
    if ortho:
        from register import align

        from edges import gather

        folder = work / "ortho"
        folder.mkdir()
        (folder / "manifest.json").write_bytes((HERE / "ortho.json").read_bytes())
        for item in json.loads((HERE / "ortho.json").read_bytes()):
            name = item["key"] + ".jpg"
            (folder / name).symlink_to((ortho / name).resolve(strict=True))
        gather(source, work)
        align(source, work)
        if checked != (work / "alignment.json").read_bytes():
            raise ValueError("Recomputed photo control differs from the release")
    else:
        (work / "alignment.json").write_bytes(checked)
    run(source, work, ROOT)
    published = gzip.decompress(
        (ROOT / "assets/3d/NorthWildwoodRoofs.bin.gz").read_bytes()
    )
    if (work / "models.bin").read_bytes() != published:
        raise ValueError("Model bytes differ from the deployed version")
    print("Verified identical geometry", hashlib.sha256(published).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "points",
        type=Path,
        help="Validated point index from the building measurement pipeline",
    )
    parser.add_argument("work", type=Path, help="New local working folder")
    parser.add_argument(
        "--ortho",
        type=Path,
        help="Recompute alignment from the original NJOGIS JPEG extracts",
    )
    args = parser.parse_args()
    reconstruct(args.points, args.work, args.ortho)
