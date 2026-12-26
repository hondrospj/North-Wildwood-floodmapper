"""Release gate for the externally hosted image sets. No storage access required."""
import json, re, hashlib, time, struct
from urllib.request import Request, urlopen
from pathlib import Path
from datetime import datetime
base=Path(__file__).resolve().parent
cfg=json.loads((base/'config.json').read_bytes())
town=cfg['town']
url=re.search('"base":"(https://floodmapperv1.b-cdn.net/ShorelySafe/[a-zA-Z]+/coastal-v1/)"',(base/'reader.js').read_text())[1]
def get(s):
 with urlopen(Request(url+s,headers={'Origin':'https://hondrospj.github.io'}),timeout=30) as r:
  if r.headers.get('Access-Control-Allow-Origin') not in ('*','https://hondrospj.github.io'):raise ValueError('CORS missing')
  return r.read()
def check(p,kind):
 raw=(base/'grid/grid.json').read_bytes()
 grid=json.loads(raw)
 gridid=hashlib.sha256(json.dumps(grid,separators=(',',':')).encode()).hexdigest()[:24]
 assert p['town']==town and p['gridId']==gridid
 assert (p['width'],p['height'])==(grid['width'],grid['height'])
 if kind=='current':
  assert re.fullmatch('[0-9a-f]{24}',p['run']) and p['folder']=='cycles/'+p['run']+'/'
  f=p['forecast']; start=int(datetime.fromisoformat(f['forecastStartUtc'].replace('Z','+00:00')).timestamp())
  end=int(datetime.fromisoformat(f['forecastEndUtc'].replace('Z','+00:00')).timestamp())
  issue=int(datetime.fromisoformat(f['sourceCycleUtc'].replace('Z','+00:00')).timestamp())
  for record in (p, f):
   assert record.get('variant') is None and not record.get('replay') and record.get('issued_crest_hold') is None
   assert record.get('physical_paths',103)==103
   for name in ('family_weights','v41_family_weights'):
    if record.get(name) is not None:
     assert record[name]==dict.fromkeys(('ifs','eps','aifs','aifs_ens'),0.25)
  assert f['hours']==f['scenarioForecasts']['mean']['hours']
  assert f['sourceType']=='SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS' and f['weatherPaths']==103
  assert issue%21600==0 and start==issue+3600 and end==issue+144*3600 and end>time.time()
  assert (f['stationId'],f['usgsGaugeId'],f['navd88OffsetFromMllwFt'])==(cfg['site']['petssGaugeId'],cfg['site']['usgsGaugeId'],cfg['datums']['navd88OffsetFromMllwFt'])
  keys={s+'/'+str(t) for s in ['mean','lowEnd','highEnd'] for t in range(start,end+1,900)}
 else:
  assert p['folder']=='past/'+gridid+'/'
  keys={s+'/'+str(t) for s in ['rising','crest','ebb-2','ebb-6','ebb-12','ebb-24','peak'] for t in range(-50,201)}
 assert keys==set(p['frames'])
 for key in keys:
  assert all(re.fullmatch('[a-f0-9]{24}',p['frames'][key][m]) for m in ('dynamic','depth','query'))
 row=p['frames'][sorted(keys)[len(keys)//2]]
 for m in ('depth','dynamic','query'):
  png=get(p['folder']+row[m]+'.png')
  assert hashlib.sha256(png).hexdigest()[:24]==row[m]
  assert struct.unpack('>II',png[16:24])==((p['queryWidth'],p['queryHeight']) if m=='query' else (p['width'],p['height']))
  if m!='query':
   webp=get(p['folder']+row[m]+'.webp')
   assert webp[8:16]==b'WEBPVP8L'
 print(town,kind,len(keys),p['folder'])
if __name__=='__main__':
 current=json.loads(get('current.json?release='+str(time.time_ns())))
 check(current,'current')
 archive=json.loads(get('past/'+current['gridId']+'/catalog.json'))
 assert archive['groupId']==current['groupId'] and archive['groundId']==current['groundId']
 check(archive,'past')
