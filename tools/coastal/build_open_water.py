"""Make the fixed bed for directly connected North Wildwood tidal cells.

Input is the saved Wildwoods NOAA CUDEM 2018 v2 positive-down NAVD88 depth
raster in international feet. Nothing here edits the municipal routing grid.
"""
import gzip
import hashlib
import json
from pathlib import Path
import sys

from PIL import Image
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


def build(path, group_path):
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
    ground, entry, outlet, seconds = grid('routes.gz', '<i2').reshape(*SHAPE, 4).transpose(2, 0, 1)
    # Model.depthAt uses the unattenuated tide here. Never open a routed basin,
    # change a sill, or use submerged historical terrain underneath developed land.
    source = ((flags == 0) & (ground != -32768) & (entry <= 0) & (seconds == 0))
    # Segments between source polygons have a short but nonzero travel time.
    # Only adjust the unimpeded, flat -3.5 ft channel there. Carry the real
    # routing group so a delayed water level never becomes an undelayed tide.
    routed = ((flags == 0) & (ground == -35) & (entry == -35) & (seconds > 0)
              & (seconds < 32767) & (outlet == -35) & (depths > 0))
    with Image.open(group_path) as img:
        rgb = np.asarray(img.convert('RGB'))
    if (rgb.shape != (*SHAPE, 3) or hashlib.sha256(rgb.tobytes()).hexdigest()[:24]
            != '91227de34be172960c158e3e'):
        raise ValueError('Unknown coastal routing groups')
    group = rgb[routed].astype('uint32') @ [65536, 256, 1]
    if np.any((group <= 0) | (group > 65535)) or np.count_nonzero(routed) != 45466:
        raise ValueError('Unexpected routed channel groups')
    eligible = (source | routed) & (depths > 0)
    if np.count_nonzero(eligible) != 486084 or depths[eligible].max() > 55:
        raise ValueError('Unexpected CUDEM coverage or vertical scale')
    # Zero means keep the original model. Store only the static bed, never
    # pre-encode stage + depth into the 65.535 ft limit of old query tables.
    result = np.zeros(SHAPE, dtype='<u4')
    result[eligible] = np.maximum(1, np.rint(depths[eligible].astype(float) * 1000))
    result[routed] |= group.astype('uint32') << 16
    data = result.tobytes()
    print('count', np.count_nonzero(result), 'sample', result[523,1443],
          'maximum', (result & 65535).max(), 'sha256', hashlib.sha256(data).hexdigest())
    (GRID / 'open-water.gz').write_bytes(gzip.compress(data, compresslevel=9, mtime=0))


if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2])
