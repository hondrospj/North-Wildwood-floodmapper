"""Reproducible annual predictive bands for the six existing CDF curves.
The reported interval includes the map's original uncertainty in the fitted mean.
"""
import json, hashlib, calendar
from pathlib import Path
from statistics import NormalDist
from datetime import datetime, timezone
import numpy as np
from timeline import peaks

here=Path(__file__).resolve().parent
root=here.parents[2]
cdf_path=root/'assets/parcel-history-v2/NorthWildwoodHouseAlertCDF.json'
model=json.loads(cdf_path.read_bytes())
noaa=json.loads((here/'cape-may-2022.json').read_bytes())
years=np.array(model['years'])
base=int(years[0])
annual=model['independentTidesPerYear']
thresholds=np.array(model['elevationGridFtNavd88'])+model['floodDefinition']['minimumDepthFt']

def reference():
    t0=datetime(base,1,1,tzinfo=timezone.utc).timestamp()
    trend=model['annualRelativeSeaLevelTrendFt']
    blocks={}
    batch=[]
    prev=None
    def flush():
        for h,stamp,year in peaks(batch,900):
            blocks.setdefault(year,[]).append(h/100+trend*(t0-stamp)/(365.2425*86400))
        batch.clear()
    days=json.loads((root/'stone_harbor_observed15min.json').read_bytes())['days']
    total={}
    for d in days:
        year=int(d['d'][:4])
        if year>=base: break
        for i,h in enumerate(d['v']):
            if h is None:continue
            t=d['u']+900*i
            if prev!=t-900: flush()
            total[year]=total.get(year,0)+1
            batch.append((h,t,year))
            prev=t
    flush()
    return {y:np.sort(values) for y,values in blocks.items()
            if total[y]>=0.90*96*(365+calendar.isleap(y)) and len(values)>=600}

def deviations(key):
    # Equal-probability quadrature, stratified by complete reference year.
    z=np.array([NormalDist().inv_cdf((i+.5)/128) for i in range(128)])
    if key=='observedTrend':
        return np.zeros((len(years),1))
    scenario=model['scenarioCurves'][key]['sourceScenario']
    dates,lo,center,hi=np.array(noaa[scenario]).T
    def scale(width):
        spread=np.interp(years,dates,width)
        return np.maximum.accumulate(spread-spread[0])/30.48/NormalDist().inv_cdf(.83)
    return np.where(z<0,scale(center-lo)[:,None],scale(hi-center)[:,None])*z

def calculate():
    blocks=reference()
    assert len(blocks)>=15
    result={}
    for key in model['scenarioOrder']:
        counts=model['annualFloodEventCount'][key]
        output=[]
        for j,(delta,spread) in enumerate(zip(model['scenarioSlrDeltaFtFrom2026'][key],deviations(key))):
            limits=thresholds[:,None]-delta-spread
            sample=np.concatenate([annual*(1-np.searchsorted(block,limits,side='right')/len(block))
                                   for block in blocks.values()],axis=1)
            low,high=np.quantile(sample,[.025,.975],axis=1)
            low=np.minimum(low,np.array(counts['lower95'])[:,j])
            high=np.maximum(high,np.array(counts['upper95'])[:,j])
            output.append([np.floor(low).astype(int),np.ceil(high).astype(int)])
        pair=np.array(output).transpose(1,2,0)
        assert (0<=pair).all() and (pair<=annual).all()
        assert (pair[0]<=counts['estimate']).all() and (pair[1]>=counts['estimate']).all()
        assert (np.diff(pair,axis=1)<=0).all()
        print(key,'2100 at 9 ft', counts['lower95'][90][-1],counts['upper95'][90][-1],'=>',pair[:,90,-1])
        result[key]=pair.tolist()
    return dict(blocks=list(blocks),sha256=hashlib.sha256(cdf_path.read_bytes()).hexdigest(),
                years=model['years'],grid=model['elevationGridFtNavd88'],curves=result)

if __name__=='__main__':
    (here/'bands.json').write_text(json.dumps(calculate(),separators=(',',':'))+'\n')
