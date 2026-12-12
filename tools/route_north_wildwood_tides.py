"""Route the North Wildwood DEM from documented tidal waters at half-foot spacing.

First run pack_half_foot_reporting_grid.py to extract the original ground, land
use and candidate source fields from the checksummed native tile archive.
"""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

os.environ["PROJ_NETWORK"] = "OFF"
import numpy as np
from osgeo import gdal, ogr, osr
from PIL import Image
from scipy.ndimage import distance_transform_edt

WATER_URL = "https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_34009_areawater.zip"


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def projection(epsg):
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(epsg)
    srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return srs


def receiving_water(water_zip, width, height):
    state_plane = projection(6527)
    ds = ogr.Open('/vsizip/' + str(water_zip.resolve()))
    water = ds.GetLayer()
    water.SetAttributeFilter("MTFCC IN ('H2051','H2053')")
    origin = water.GetSpatialRef().Clone()
    origin.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    to_state = osr.CoordinateTransformation(origin, state_plane)
    marine = ogr.GetDriverByName('MEM').CreateDataSource('marine')
    interior = marine.CreateLayer('water', state_plane, geom_type=ogr.wkbUnknown)
    for record in water:
        geom = record.GetGeometryRef().Clone()
        geom.Transform(to_state)
        geom = geom.Buffer(-40, 4)
        if not geom.IsEmpty():
            f = ogr.Feature(interior.GetLayerDefn())
            f.SetGeometry(geom)
            interior.CreateFeature(f)
    mask = gdal.GetDriverByName('MEM').Create('', width, height, 1, gdal.GDT_Byte)
    mask.SetProjection(state_plane.ExportToWkt())
    mask.SetGeoTransform((401465, 5, 0, 70425, 0, -5))
    gdal.RasterizeLayer(mask, [1], interior, burn_values=[1])
    return mask.ReadAsArray().astype(bool)


def reviewed_open_water(reference, candidates):
    """Apply each explicitly reviewed water-side boundary within its surveyed grid neighbourhood."""
    accepted = np.zeros_like(candidates)
    to_state = osr.CoordinateTransformation(projection(4326), projection(6527))
    features = json.loads(reference.read_text())['features']
    for feature in features:
        lng, lat = feature['geometry']['coordinates']
        radius = feature['properties']['seedRadiusFt']
        cx, cy, _ = to_state.TransformPoint(lng, lat)
        col = (cx - 401465) / 5 - .5
        row = (70425 - cy) / 5 - .5
        half = int(np.ceil(radius / 5))
        y0, y1 = max(0, int(row)-half), min(candidates.shape[0], int(row)+half+2)
        x0, x1 = max(0, int(col)-half), min(candidates.shape[1], int(col)+half+2)
        yy, xx = np.ogrid[y0:y1, x0:x1]
        within = ((yy-row)**2 + (xx-col)**2) <= (radius/5)**2
        local = within & candidates[y0:y1,x0:x1]
        if not local.any():
            raise ValueError('No qualified low boundary cell at ' + feature['properties']['id'])
        accepted[y0:y1, x0:x1] |= local
    return accepted


def encode(path, name, pixels):
    image = Image.fromarray(pixels)
    image.save(path / (name + '.png'), compress_level=8)
    image.save(path / (name + '.webp'), lossless=True, method=5)
    for ext in ['png', 'webp']:
        with Image.open(path / (name + '.' + ext)) as encoded:
            if not np.array_equal(np.asarray(encoded.convert('RGB')), pixels):
                raise ValueError('Lossless verification failed for ' + name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, required=True, help='Unmodified output from the native tile packer')
    parser.add_argument('--terrain', type=Path, required=True, help='Original half-foot conditioned terrain.tif')
    parser.add_argument('--water', type=Path, required=True, help='TIGER county AREAWATER ZIP')
    parser.add_argument('--open-shore', type=Path, required=True, help='Reviewed supplemental water-side boundary points')
    parser.add_argument('--router', type=Path, required=True, help='Compiled marine_half_foot.cpp')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    gdal.UseExceptions()
    water_sha = sha(args.water)
    if water_sha != 'e2814ffff08d31303b548fc4c54ee0fa41db70cbc1af33c7c66542dcb0643d53':
        raise ValueError('County water source differs from the reviewed release')
    with Image.open(args.catalog/'hydraulic-query.png') as image:
        query = np.array(image.convert('RGB'))
    with Image.open(args.catalog/'developed-road.png') as image:
        land = np.array(image.convert('RGB'))
    valid = (query[:,:,0]!=0) | (query[:,:,1]!=0)
    candidates = (land[:,:,0]==0) & (land[:,:,1]==0) & valid
    height, width = valid.shape
    sea = receiving_water(args.water, width, height)
    supplemental = reviewed_open_water(args.open_shore, candidates)
    seeds = (candidates & sea) | supplemental
    args.output.mkdir(exist_ok=True, parents=True)
    native_path = args.output/'north-wildwood-first-tide-0p5ft.tif'
    with tempfile.TemporaryDirectory() as tmp:
        prefix = Path(tmp)
        def route(mask, name):
            input_path, output_path = prefix/(name+'.seeds'), prefix/(name+'.sill')
            mask.astype('u1').tofile(input_path)
            command = [str(args.router.resolve()), str(args.terrain), str(input_path), str(output_path)]
            if name == 'tidal':
                command.append(str(native_path))
            subprocess.run(command, check=True)
            return np.fromfile(output_path, np.uint8).reshape(height, width)
        baseline = route(candidates, 'baseline')
        if not np.array_equal(query[:,:,2], baseline):
            raise ValueError('Native replay must recover every archived five-foot connection stage')
        routed = route(seeds, 'tidal')
    if np.any(routed < baseline) or not seeds.any():
        raise ValueError('Restricting tidal sources must not reduce an admission stage')
    changed = (routed != baseline) & valid
    query[:,:,2] = routed
    distance = np.where(valid, np.minimum(65534, np.rint(5*distance_transform_edt(~seeds))), 65535).astype(np.uint16)
    land[:,:,0], land[:,:,1] = distance >> 8, distance & 255
    args.output.mkdir(exist_ok=True, parents=True)
    encode(args.output, 'hydraulic-query', query)
    encode(args.output, 'developed-road', land)
    info = json.loads((args.catalog/'manifest.json').read_text())
    info.update({
        'qualifiedSourceWebCells':int(seeds.sum()), 'originalCandidateSourceWebCells':int(candidates.sum()),
        'hydraulicBoundary':{'waterUrl':WATER_URL,'waterSha256':water_sha,
            'conditionedTerrainSha256':sha(args.terrain),'boundaryInsetFt':40,
            'reviewedOpenShoreSha256':sha(args.open_shore),
            'supplementalBoundarySamples':int((supplemental & ~sea).sum()),
            'nativeSillGeoTiff':native_path.name, 'nativeSillSha256':sha(native_path),
            'originalFiveFootSillsVerified':int(valid.sum()),
            'fiveFootCellsWithHigherEntryStage':int(changed.sum())}
    })
    (args.output/'manifest.json').write_text(json.dumps(info, indent=2)+'\n')
    print(json.dumps(info['hydraulicBoundary']))


if __name__ == '__main__':
    main()
