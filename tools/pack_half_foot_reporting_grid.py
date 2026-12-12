"""Sample the verified North Wildwood half-foot connectivity model on the web grid."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from osgeo import gdal
from PIL import Image
from scipy.ndimage import distance_transform_edt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path, help="Half-foot data directory containing manifest.json and lossless tiles")
    parser.add_argument("road", type=Path, help="Aligned five-foot public road corridor mask")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((args.model / "manifest.json").read_bytes())
    width, height = manifest["size"]
    assert manifest["cellSizeFt"] == 0.5 and (width, height) == (21860, 28240)
    size = manifest["tileSize"]
    level = manifest["levels"]["1"]
    values = np.zeros((height // 10, width // 10), np.uint32)
    for idx, digest in enumerate(level["tiles"]):
        if not digest:
            continue
        path = args.model / "tiles" / (digest + ".webp")
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Invalid native terrain tile {path}")
        y, x = divmod(idx, level["columns"])
        x0, y0 = x * size, y * size
        # Lower/right central cell of each ten-by-ten block, matching a floor()
        # lookup at the exact center of the 5-foot parent.
        xs = np.arange((5 - x0) % 10, min(size, width - x0), 10)
        ys = np.arange((5 - y0) % 10, min(size, height - y0), 10)
        with Image.open(path) as image:
            rgb = np.asarray(image.convert("RGB"))[np.ix_(ys, xs)].astype(np.uint32)
        values[np.ix_((y0 + ys) // 10, (x0 + xs) // 10)] = rgb[..., 0] | rgb[..., 1] << 8 | rgb[..., 2] << 16
    code = (values & 1023).astype(np.int32)
    ground = code - 301
    connection_code = (values >> 10 & 1023).astype(np.int32)
    sill = connection_code - 301
    valid = code != 0
    connected = valid & (connection_code != 0)
    assert valid.any() and connected.any() and np.all(sill[connected] >= ground[connected])
    ground_bits = np.where(valid, ground + 32768, 0)
    query = np.zeros((*values.shape, 3), np.uint8)
    query[..., 0] = ground_bits >> 8
    query[..., 1] = ground_bits & 255
    query[..., 2] = np.where(connected & (sill <= 204), np.clip(sill + 50, 0, 254), 255)
    args.output.mkdir(parents=True, exist_ok=True)

    def save(name, rgb):
        Image.fromarray(rgb).save(args.output / (name + ".png"), compress_level=8)
        Image.fromarray(rgb).save(args.output / (name + ".webp"), lossless=True, method=5)
        for ext in ["png", "webp"]:
            with Image.open(args.output / (name + "." + ext)) as saved:
                assert np.array_equal(np.asarray(saved.convert("RGB")), rgb)

    save("hydraulic-query", query)
    source = (values & (1 << 21)) != 0
    developed = (values & (1 << 20)) != 0
    distance = np.where(valid, np.minimum(65534, np.rint(distance_transform_edt(~source) * 5)), 65535).astype(np.uint16)
    road = gdal.Open(str(args.road))
    assert road and (road.RasterXSize, road.RasterYSize) == (width // 10, height // 10)
    np.testing.assert_allclose(road.GetGeoTransform(), (401465, 5, 0, 70425, 0, -5), atol=0.000001, rtol=0)
    paved = road.GetRasterBand(1).ReadAsArray() != 0
    companion = np.zeros_like(query)
    companion[..., 0] = distance >> 8
    companion[..., 1] = distance & 255
    companion[..., 2] = developed.astype(np.uint8) * 128 + paved.astype(np.uint8) * 64
    save("developed-road", companion)
    facts = {"terrainCellSizeFt": 0.5, "webCellSizeFt": 5, "nativeWidth": width, "nativeHeight": height,
             "nativeSampleOffset": [5, 5], "sourceModelCommit": "b453d851f091003864dcee1cb47ef234438ffae9",
             "tileManifestSha256": hashlib.sha256((args.model / "manifest.json").read_bytes()).hexdigest(),
             "roadMaskSha256": hashlib.sha256(args.road.read_bytes()).hexdigest(), "validWebCells": int(valid.sum()),
             "connectedWebCells": int(connected.sum()), "developedWebCells": int(developed.sum()),
             "qualifiedSourceWebCells": int(source.sum()), "webCellsWithRoadCorridors": int(paved.sum())}
    (args.output / "manifest.json").write_text(json.dumps(facts, indent=2) + "\n")
    print(json.dumps(facts))


if __name__ == "__main__":
    main()
