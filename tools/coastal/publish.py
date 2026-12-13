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
def complete(p):
 from datetime import datetime
 f=p['forecast'];start=int(datetime.fromisoformat(f['forecastStartUtc'].replace('Z','+00:00')).timestamp())
 end=int(datetime.fromisoformat(f['forecastEndUtc'].replace('Z','+00:00')).timestamp())
 if end-start!=84*3600 or set(p['frames'])!={s+'/'+str(t) for s in ['mean','lowEnd','highEnd'] for t in range(start,end+1,900)}:raise ValueError('Incomplete cycle')
 if end<=time.time():raise ValueError('Expired forecast')
 return start
def release(z,p):
 start=complete(p)
 hist=json.loads(z.read('past/'+valid(p['gridId'])+'/catalog.json'))
 if hist['groupId']!=p['groupId'] or len(hist['frames'])!=1757:raise ValueError('Incompatible archive')
 old=z.read('current.json')
 if old:
  prev=json.loads(old)
  if prev['forecast']['forecastStartUtc']>p['forecast']['forecastStartUtc']:raise ValueError('Newer cycle already active')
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
   z.request('DELETE',path)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('town',choices=TOWNS);a.add_argument('directory',type=Path);a.add_argument('--stage-only',action='store_true')
 o=a.parse_args();z=Zone(o.town,os.environ['BUNNY_STORAGE_PASSWORD'])
 p=stage(z,o.directory,'current',o.town)
 if not o.stage_only:release(z,p)
