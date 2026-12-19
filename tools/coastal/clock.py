"""Build a single published 84-hour cycle with no browser or desktop interaction."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,os,sys,subprocess,tempfile,shutil
from datetime import datetime,timezone
from publish import Zone,stage,stage_points,release,complete,point_index,sha,valid
HERE=Path(__file__).resolve().parent

def runner(modules):
 env={k:v for k,v in os.environ.items() if k not in ['BUNNY_STORAGE_PASSWORD','TEST_FRAME_LIMIT','PHASE']}
 if modules:env['NODE_PATH']=str(modules)
 def run(*args):subprocess.run(args,env=env,check=True,cwd=HERE,timeout=7200)
 return run

def repair_points(zone,node='node',scratch=None,modules=None):
 """Recover a missing index from the active cycle's immutable numeric PNGs only."""
 current=zone.read('current.json')
 pack=json.loads(current)
 folder='cycles/'+valid(pack['run'])+'/'
 if pack['town']!='north' or pack['folder']!=folder:
  raise ValueError('Unexpected point forecast source')
 complete(pack)
 index=zone.read(folder+'points-v1.json')
 if index is not None:
  point_index(pack,index)
  zone.verify(folder+'points-v1.json',index)
  return False
 print('Recovering point forecasts',pack['run'],flush=True)
 with tempfile.TemporaryDirectory(dir=scratch) as tmp:
  out=Path(tmp)
  (out/'current.json').write_bytes(current)
  files=out/'files'
  files.mkdir()
  def download(key):
   name=key+'.png'
   data=zone.request('GET',folder+name,cdn=True)
   if sha(data)[:24].lower()!=key:
    raise ValueError('Depth table checksum mismatch '+name)
   (files/name).write_bytes(data)
  keys={valid(row['query']) for row in pack['frames'].values()}
  with ThreadPoolExecutor(max_workers=8) as pool:
   list(pool.map(download,sorted(keys)))
  runner(modules)(node,HERE/'point_series.cjs',out)
  if json.loads(zone.read('current.json'))!=pack:
   raise RuntimeError('Forecast changed during point repair')
  stage_points(zone,out,pack,active_only=True)
 return True

def produce(zone,node='node',scratch=None,modules=None):
 cfg=json.loads((HERE/'config.json').read_bytes())
 town=cfg['town']
 run=runner(modules)
 with tempfile.TemporaryDirectory(dir=scratch) as tmp:
  tmp=Path(tmp);fc=tmp/'input.json';out=tmp/'fresh'
  run(node,HERE/'forecast_source.cjs',fc)
  source=json.loads(fc.read_bytes())
  current=zone.read('current.json')
  if current:
   live=json.loads(current)['forecast']
   stamp=lambda f:datetime.fromisoformat((f.get('sourceCycleUtc') or f['petssCycleUtc']).replace('Z','+00:00'))
   if stamp(source)<stamp(live):raise RuntimeError('Older guidance refused')
   if (stamp(source)==stamp(live) and source['issuedUtc']==live['issuedUtc'] and source['sourceType']==live['sourceType']):
    if town=='north':repair_points(zone,node,scratch,modules)
    print(town,'No newer issue. Current run retained.');return
  if shutil.disk_usage(tmp).free<2200*1024**2:
   raise RuntimeError('Insufficient disk space to stage the cycle')
  now=datetime.now(timezone.utc)
  if now.day<=2:
   try:run(sys.executable,HERE/'gauge.py','--if-missing')
   except subprocess.CalledProcessError:print('Previous month unavailable')
  try:run(sys.executable,HERE/'gauge.py','--current')
  except subprocess.CalledProcessError:print('Gauge unavailable. Applying Highlands measurement gap rules.')
  run(node,HERE/'build_raster_catalog.cjs',out,fc)
  run(node,HERE/'verify_forecast.cjs',out)
  complete(json.loads((out/'current.json').read_bytes()))
  pack=stage(zone,out,'current',town)
  if town=='north':
   try:
    run(node,HERE/'point_series.cjs',out)
    stage_points(zone,out,pack)
   except Exception:
    # Keep the forecast fresh. A nonzero exit leaves this scheduler slot
    # open, so the next attempt can recover the index without rendering again.
    release(zone,pack)
    raise RuntimeError('Forecast published without point series. Retry the current cycle.')
  release(zone,pack)
if __name__=='__main__':
 town=json.loads((HERE/'config.json').read_bytes())['town']
 produce(Zone(town,os.environ['BUNNY_STORAGE_PASSWORD']))
