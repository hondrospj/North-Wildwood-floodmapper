"""Make the fixed bed for directly connected North Wildwood tidal cells.

Input is the saved Wildwoods NOAA CUDEM 2018 v2 positive-down NAVD88 depth
raster in international feet. Nothing here edits the municipal routing grid.
"""
import gzip
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from rasterio import Affine, open as open_raster
from rasterio.warp import reproject, Resampling

GRID = Path(__file__).resolve().parent / 'grid'
SPEC = json.loads((GRID / 'grid.json').read_bytes())
SHAPE = (SPEC['height'], SPEC['width'])


def grid(name, dtype):
    raw = (GRID / name).read_bytes()
    if hashlib.sha256(raw).hexdigest() != SPEC['hashes'][name]:
        raise ValueError('Unrecognized municipal input ' + name)
    return np.frombuffer(gzip.decompress(raw), dtype=dtype)


def build(path):
    # Same 5-US-survey-foot grid as the municipal master and its published PNGs.
    depths = np.zeros(SHAPE, dtype='float32')
    with open_raster(path) as src:
        if (src.crs.to_epsg() != 6526 or src.transform != Affine(3, 0, 117450, 0, -3, 23310)
                or src.shape != (3570, 3450) or src.units != ('ft',)
                or src.tags().get('VERTICAL_DATUM') != 'NAVD88'
                or src.tags().get('POSITIVE') != 'down' or src.nodata != -9999):
            raise ValueError('Expected the 3 m Wildwoods depth grid in ft below NAVD88')
        reproject(source=src.read(1), destination=depths, src_transform=src.transform,
                  src_crs=src.crs, src_nodata=src.nodata, dst_nodata=0,
                  dst_transform=Affine(5, 0, 401465, 0, -5, 70425),
                  dst_crs='EPSG:6527', resampling=Resampling.nearest)
    flags = grid('masks.gz', 'u1').reshape(SHAPE)
    ground, entry, _, seconds = grid('routes.gz', '<i2').reshape(*SHAPE, 4).transpose(2, 0, 1)
    # Model.depthAt uses the unattenuated tide here. Never open a routed basin,
    # change a sill, or use submerged historical terrain underneath developed land.
    source = ((flags == 0) & (ground != -32768) & (entry <= 0) & (seconds == 0))
    eligible = source & (depths > 0)
    if np.count_nonzero(eligible) != 440618 or depths[eligible].max() > 55:
        raise ValueError('Unexpected CUDEM coverage or vertical scale')
    # Zero means keep the original model. Store only the static bed, never
    # pre-encode stage + depth into the 65.535 ft limit of old query tables.
    result = np.zeros(SHAPE, dtype='<u2')
    result[eligible] = np.maximum(1, np.rint(depths[eligible].astype(float) * 1000))
    data = result.tobytes()
    print('count', np.count_nonzero(result), 'sample', result[523,1443],
          'maximum', result.max(), 'sha256', hashlib.sha256(data).hexdigest())
    (GRID / 'open-water.gz').write_bytes(gzip.compress(data, compresslevel=9, mtime=0))


if __name__ == '__main__':
    build(sys.argv[1])
