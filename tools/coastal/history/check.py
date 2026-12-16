"""Run after assembly against the generated public index."""
from datetime import date
from pathlib import Path
import json, sys
from timeline import peaks

def check(filepath):
    root = Path(__file__).resolve().parents[3]
    d = json.loads(Path(filepath).read_bytes())
    model = json.loads((root/'assets/parcel-history-v2/NorthWildwoodHouseAlertCDF.json').read_bytes())
    assert peaks([(v,'day','A') for v in [0,50,50,10,40,0]],3600)==[(50,'day','A')]
    assert not peaks([(v,'day','A') for v in [0,19,0]],900)
    assert not peaks([(v,'day','A') for v in [0,40]],3600)
    assert d['years']['1962']['events'][0][:2]==[7500,307]
    assert d['years']['2012']['events'][0][:2]==[6730,1029]
    assert d['years']['2016']['events'][0][:2]==[6690,123]
    for year in range(1920, int(d['end'][:4])+1):
        series = d['years'][str(year)]['events']
        assert series == sorted(series,reverse=True)
        for h,md,tag in series:
            date(year,md//100,md%100)
            assert tag[0] in 'DANSLC'
    shapes = json.loads((root/'assets/3d/NorthWildwoodBuildings3D.geojson').read_bytes())['features']
    for f in shapes:
        p = f['properties']
        if p['footprintId']:
            assert p['footprintId'] in d['structures']
        else:
            assert d['roofs'][str(p['sourceFootprintIndex'])][1] is not None
    for key,y,kind,g,f in d['structures'].values():
        assert key in d['parcels'] and (1800<=y<=2026 or (y==0 and kind in ('unknown','conflict')))
        assert f>=g and 0<=f<=20
    for row in d['shares'].values():
        vals=[v for v in row if v is not None]
        assert sorted(vals)==vals
    for key in model['scenarioOrder']:
        lo,hi=d['bands']['curves'][key]
        old=model['annualFloodEventCount'][key]
        for i in range(len(d['bands']['grid'])):
            for j in range(len(model['years'])):
                assert 0<=lo[i][j]<=old['lower95'][i][j]<=old['estimate'][i][j]<=old['upper95'][i][j]<=hi[i][j]<=705
    print(len(shapes),'3D shapes,',len(d['structures']),'structures,',len(d['years']),'years and all projection limits passed')

if __name__=='__main__':check(sys.argv[1])
