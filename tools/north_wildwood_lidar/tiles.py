"""Index local NOAA Digital Coast COPC data around the North Wildwood footprints."""

import hashlib
import json
import sys
from pathlib import Path

import laspy
import numpy as np
import pyproj
import shapely as sh
from shapely.geometry import shape

ORIGIN = np.array([516000.0, 4315000.0])
EPOCHS = {2019: 2019.25, 2020: 2020.50, 2022: 2022.86}


def project(points, year, inverse=False):
    # Resolve the datum at the acquisition epoch. GeoJSON doesn't specify a
    # WGS84 realization. G1762 is an explicit alignment hypothesis, validated
    # against rooftop edges. Never apply a vertical datum shift to LAS z.
    t = pyproj.Transformer.from_crs(7665, 6347, always_xy=True, allow_ballpark=False)
    x, y, _z, _tt = t.transform(
        *points.T,
        np.zeros(len(points)),
        np.full(len(points), EPOCHS[int(year)]),
        direction="INVERSE" if inverse else "FORWARD",
        errcheck=True,
    )
    return np.column_stack((x, y))


def read(source, year=2019):
    data = json.loads(Path(source).read_bytes())
    outlines = sh.transform(
        [shape(f["geometry"]) for f in data["features"]], lambda xy: project(xy, year)
    )
    return data, sh.transform(outlines, lambda xy: xy - ORIGIN)


def index(source, dataset, cache):
    _d, shapes = read(source)
    # Only store data within 30 m cells containing a footprint and a 24 m collar.
    cells = set()
    for l, b, r, t in sh.bounds(shapes):
        cells.update(
            (i, j)
            for i in range(int((l - 24) // 30), int((r + 24) // 30) + 1)
            for j in range(int((b - 24) // 30), int((t + 24) // 30) + 1)
        )
    valid = np.zeros((150, 190), bool)
    for i, j in cells:
        valid[i, j] = True
    for year, sub, src in [
        (2020, "laz-2020", "9482"),
        (2022, "laz-2022", "9689/nj"),
        (2019, "laz", "9202"),
    ]:
        dest = Path(cache) / str(year)
        dest.mkdir(exist_ok=True, parents=True)
        manifest = []
        for f in sorted((Path(dataset) / sub).glob("*.copc.laz")):
            path = dest / (f.name + ".npy")
            with laspy.open(f) as r:
                h = r.header
                crs = h.parse_crs()
                assert (
                    crs.sub_crs_list[0].to_epsg() == 6347
                    and crs.sub_crs_list[1].to_epsg() == 5703
                )
                bbox = sh.box(*(h.mins[:2] - ORIGIN), *(h.maxs[:2] - ORIGIN))
                if not sh.dwithin(shapes, bbox, 24).any():
                    continue
                rec = {
                    "url": "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/"
                    + src
                    + "/"
                    + f.name,
                    "sha256": hashlib.sha256(f.read_bytes()).hexdigest(),
                    "returns": h.point_count,
                }
                manifest.append(rec)
                if not path.exists():
                    parts = []
                    for a in r.chunk_iterator(800000):
                        x = a.x[:] - ORIGIN[0]
                        y = a.y[:] - ORIGIN[1]
                        ok = (x > 0) & (y > 0) & (x < 3800) & (y < 5400)
                        ix = np.where(ok)[0]
                        ix = ix[
                            valid[(x[ix] // 30).astype(int), (y[ix] // 30).astype(int)]
                        ]
                        k = np.asarray(a.classification)[ix]
                        keep = ((k == 1) | (k == 2)) & (np.asarray(a.withheld)[ix] == 0)
                        ix = ix[keep]
                        if not len(ix):
                            continue
                        # Ground / single or multiple returns / overlap and flight line retained separately.
                        parts.append(
                            np.column_stack(
                                (
                                    x[ix],
                                    y[ix],
                                    a.z[ix],
                                    k[keep],
                                    a.number_of_returns[ix],
                                    a.return_number[ix],
                                    a.point_source_id[ix],
                                    a.overlap[ix],
                                )
                            ).astype("f4")
                        )
                    ps = (
                        np.concatenate(parts) if parts else np.zeros((0, 8), dtype="f4")
                    )
                    np.save(path, ps)
                    del parts, ps
                rec["selected"] = len(np.load(path, mmap_mode="r"))
                print(year, f.name, rec["selected"], flush=True)
        (dest / "sources.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    index(*sys.argv[1:])
