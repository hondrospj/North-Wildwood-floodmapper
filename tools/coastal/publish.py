"""Stage verified images under a per-town path. Advance current.json only for complete runs."""
import argparse,hashlib,json,mimetypes,os,re,time,threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests
TOWNS={'north':'NorthWildwood','cape':'CapeMay','avalon':'Avalon','stone':'StoneHarbor','crest':'WildwoodCrest'}
def sha(data):return hashlib.sha256(data).hexdigest().upper()
def valid(s):
 if not re.fullmatch('[0-9a-f]{24}',s):raise ValueError('Invalid raster id')
 return s
class Zone:
 def __init__(self,town,key):
  suffix='/ShorelySafe/'+TOWNS[town]+'/coastal-v1/'
  self.api='https://storage.bunnycdn.com/floodmapperv1'+suffix
  self.public='https://floodmapperv1.b-cdn.net'+suffix
  self.local=threading.local();self.key=key
 def request(self,method,path,body=None,cdn=False,optional=False):
  if not re.fullmatch('[A-Za-z0-9_./-]+',path) or '..' in path:raise ValueError('Invalid path')
  if not hasattr(self.local,'s'):
   self.local.s=requests.Session()
   self.local.s.trust_env=False
  url=(self.public if cdn else self.api)+path
  headers={'Origin':'https://hondrospj.github.io'} if cdn else {'AccessKey':self.key}
  if cdn and path.endswith('.json'):url+='?v='+str(time.time_ns())
  if body is not None:headers.update({'Checksum':sha(body),'Content-Type':mimetypes.guess_type(path)[0] or 'application/octet-stream'})
  for attempt in range(6):
   try:
    r=self.local.s.request(method,url,data=body,headers=headers,timeout=(10,60),allow_redirects=False)
    if optional and r.status_code==404:return None
    if r.status_code in (401,403):raise PermissionError('Storage access denied')
    if r.status_code not in (200,201,204):raise RuntimeError(str(r.status_code)+' '+path)
    if cdn and r.headers.get('Access-Control-Allow-Origin') not in ('*','https://hondrospj.github.io'):raise RuntimeError('CORS '+path)
    return r.content
   except (requests.RequestException, RuntimeError):
    if attempt==5:raise
    time.sleep(2**attempt)
 def put(self,path,data):self.request('PUT',path,data)
 def read(self,path):return self.request('GET',path,optional=True)
 def verify(self,path,data):
  if self.request('GET',path,cdn=True)!=data:raise RuntimeError('CDN bytes differ for '+path)
 def store(self,path,data):
  self.put(path,data)
  if self.read(path)!=data:raise RuntimeError('Storage verification failed')
def checks(d,kind,town):
 p=json.loads((d/('catalog.json' if kind=='past' else 'current.json')).read_bytes())
 if p['town']!=town:raise ValueError('Town mismatch')
 names={valid(p[k])+'.png' for k in ('groupId','groundId')}
 for r in p['frames'].values():
  for mode in ['depth','dynamic','query']:
   name=valid(r[mode]); names.add(name+'.png')
   if mode!='query':names.add(name+'.webp')
 if not all((d/'files'/name).is_file() for name in names):raise ValueError('Missing image')
 return p,names
def stage(z,d,kind,town,workers=10):
 p,names=checks(d,kind,town)
 folder=('past/'+valid(p['gridId']) if kind=='past' else 'cycles/'+valid(p['run']))+'/'
 files=d/'files'
 existing=z.read(folder)
 prev={} if not existing else {r['ObjectName']:(r['Length'],r.get('Checksum')) for r in json.loads(existing)}
 def send(name):
  data=(files/name).read_bytes()
  if prev.get(name)!=(len(data),sha(data)):z.put(folder+name,data)
 print('Staging',town,folder,len(names),'files',flush=True)
 with ThreadPoolExecutor(max_workers=workers) as pool:
  for i,_ in enumerate(pool.map(send,sorted(names))):
   if i and i%500==0:print(town,i,'uploaded',flush=True)
 listed={r['ObjectName']:(r['Length'],r.get('Checksum')) for r in json.loads(z.read(folder))}
 for name in names:
  length,digest=listed[name];data=(files/name).read_bytes()
  if length!=len(data) or (digest and digest.upper()!=sha(data)):raise RuntimeError('Remote checksum mismatch '+name)
 rows=list(p['frames'].values())
 for name in [p['groupId']+'.png',p['groundId']+'.png',rows[0]['depth']+'.webp',rows[-1]['dynamic']+'.png',rows[len(rows)//2]['query']+'.png']:
  z.verify(folder+name,(files/name).read_bytes())
 p['folder']=folder
 print(town,'verified',folder,flush=True)
 return p

def point_index(p,raw):
 """Validate a point index against its exact forecast, including all three scenarios."""
 folder='cycles/'+valid(p['run'])+'/'
 index=json.loads(raw)
 if (p['town']!='north' or p['folder']!=folder or index['version']!=1 or
     any(index[k]!=p[k] for k in ('run','gridId','groupId')) or
     index['forecastStartUtc']!=p['forecast']['forecastStartUtc'] or
     index['steps']!=573 or index['blockSize']!=2048):
  raise ValueError('Incompatible point forecast')
 count=(p['queryWidth']*p['queryHeight']+2047)//2048
 lists=index['scenarios']
 if set(lists)!={'mean','lowEnd','highEnd'} or any(not isinstance(ids,list) or len(ids)!=count for ids in lists.values()):
  raise ValueError('Incomplete point forecast')
 for ids in lists.values():
  for key in ids:valid(key)
 return lists

def stage_points(z,d,p,workers=8,active_only=False):
 """Add a verified point index to this cycle without touching the forecast pointer."""
 folder=p['folder']
 raw=(d/'points-v1.json').read_bytes()
 lists=point_index(p,raw)
 names={key+'.png' for ids in lists.values() for key in ids}
 def send(name):
  data=(d/'files'/name).read_bytes()
  if sha(data)[:24].lower()!=name[:-4]:raise ValueError('Point forecast checksum mismatch')
  z.store(folder+name,data)
 with ThreadPoolExecutor(max_workers=workers) as pool:
  list(pool.map(send,sorted(names)))
 for ids in lists.values():
  name=ids[len(ids)//2]+'.png'
  z.verify(folder+name,(d/'files'/name).read_bytes())
 # The index is the last object to become visible. Incomplete sets are ignored.
 if active_only and json.loads(z.read('current.json'))!=p:
  raise RuntimeError('Forecast changed during point repair')
 z.store(folder+'points-v1.json',raw)
 z.verify(folder+'points-v1.json',raw)
 print('Verified point forecasts',p['run'],len(names),'unique blocks',flush=True)

def standard(f):
 # An 84-hour predecessor can only be read for migration, never published.
 from datetime import datetime,timedelta,timezone
 def stamp(k):
  dt=datetime.fromisoformat(f[k].replace('Z','+00:00'))
  if dt.tzinfo is None:raise ValueError('Missing time zone')
  return dt.astimezone(timezone.utc)
 try:
  issue=stamp('sourceCycleUtc')
  if (f['sourceType']!='SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS' or f.get('weatherPaths')!=103
      or f['mapDatum']!='NAVD88' or f['sourceDatum']!='MLLW' or issue.timestamp()%21600
      or stamp('issuedUtc')<issue or stamp('forecastStartUtc')!=issue+timedelta(hours=1)
      or stamp('forecastEndUtc')!=issue+timedelta(hours=144) or len(f['hours'])!=144
      or not re.fullmatch('[a-f0-9]{64}',f.get('forecastReceiptSha256') or f.get('sourceCsvSha256',''))):
   return False
  return all(len(f['scenarioForecasts'][k]['hours'])==144 for k in ['mean','lowEnd','highEnd'])
 except (KeyError,TypeError,ValueError,AttributeError):return False

def complete(p,previous=False):
 from datetime import datetime
 f=p['forecast'];start=int(datetime.fromisoformat(f['forecastStartUtc'].replace('Z','+00:00')).timestamp())
 end=int(datetime.fromisoformat(f['forecastEndUtc'].replace('Z','+00:00')).timestamp())
 if not standard(f) and not (previous and end-start==84*3600):
  raise ValueError('Wrong V41 input or hourly coverage')
 if set(p['frames'])!={s+'/'+str(t) for s in ['mean','lowEnd','highEnd'] for t in range(start,end+1,900)}:
  raise ValueError('Incomplete cycle')
 if not previous and end<=time.time():raise ValueError('Expired forecast')
 return start

def release(z,p):
 complete(p)
 from datetime import datetime,timezone,timedelta
 def timestamp(f,k):return datetime.fromisoformat(f[k].replace('Z','+00:00'))
 now=datetime.now(timezone.utc)
 issue=timestamp(p['forecast'],'sourceCycleUtc')
 if not now-timedelta(hours=18)<=issue<=now or timestamp(p['forecast'],'issuedUtc')>now+timedelta(minutes=5):
  raise ValueError('Stale or future forecast')
 cfg=json.loads(Path(__file__).with_name('config.json').read_bytes())
 f=p['forecast']
 if (p['town']!=cfg['town'] or f['stationId']!=cfg['site']['petssGaugeId'] or
     f['usgsGaugeId']!=cfg['site']['usgsGaugeId'] or f['navd88OffsetFromMllwFt']!=cfg['datums']['navd88OffsetFromMllwFt']):
  raise ValueError('Wrong town, station or datum')
 hist=json.loads(z.read('past/'+valid(p['gridId'])+'/catalog.json'))
 if hist['groupId']!=p['groupId'] or len(hist['frames'])!=1757:raise ValueError('Incompatible archive')
 old=z.read('current.json')
 if old:
  prev=json.loads(old)
  active=prev['forecast']
  prior=timestamp(active,'sourceCycleUtc' if active.get('sourceCycleUtc') else 'petssCycleUtc')
  if prior>issue or (prior==issue and standard(active) and timestamp(active,'issuedUtc')>timestamp(f,'issuedUtc')):
   raise ValueError('Newer V41 issue already active')
  if prev['run']==p['run']:return
 payload=json.dumps(p,separators=(',',':')).encode()
 z.store(p['folder']+'manifest.json',payload)
 z.verify(p['folder']+'manifest.json',payload)
 z.store('current.json',payload)
 z.verify('current.json',payload)
 print('Published',p['town'],p['run'],flush=True)
 # Only remove a verified, obsolete run in this town's private cycles prefix.
 # Keep the preceding cycle as a grace period for already open browsers.
 for r in json.loads(z.read('cycles/')):
  name=r['ObjectName']
  if not r['IsDirectory'] or not re.fullmatch('[a-f0-9]{24}',name) or name==p['run'] or (old and name==prev['run']):continue
  path='cycles/'+name+'/'
  raw=z.read(path+'manifest.json')
  if not raw:continue
  item=json.loads(raw)
  if item['town']==p['town'] and item['run']==name and item['forecast']['forecastStartUtc']<p['forecast']['forecastStartUtc'] and z.read('current.json')==payload:
   z.request('DELETE',path,optional=True)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('town',choices=TOWNS);a.add_argument('directory',type=Path);a.add_argument('--stage-only',action='store_true')
 o=a.parse_args();z=Zone(o.town,os.environ['BUNNY_STORAGE_PASSWORD'])
 p=stage(z,o.directory,'current',o.town)
 if not o.stage_only:release(z,p)
