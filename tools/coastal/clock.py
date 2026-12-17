"""Build a single published 84-hour cycle with no browser or desktop interaction."""
from pathlib import Path
import json,os,sys,subprocess,tempfile,shutil,time
from datetime import datetime,timezone,timedelta
from publish import Zone,stage,stage_points,release,complete
from urllib.request import urlopen
HERE=Path(__file__).resolve().parent
def produce(zone,node='node',scratch=None,modules=None):
 cfg=json.loads((HERE/'config.json').read_bytes())
 town=cfg['town']
 if shutil.disk_usage(scratch or tempfile.gettempdir()).free<2200*1024**2:
  raise RuntimeError('Insufficient disk space to stage the cycle')
 env={k:v for k,v in os.environ.items() if k not in ['BUNNY_STORAGE_PASSWORD','TEST_FRAME_LIMIT','PHASE']}
 if modules:env['NODE_PATH']=str(modules)
 def run(*args):subprocess.run(args,env=env,check=True,cwd=HERE,timeout=7200)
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
    print(town,'No newer issue. Current run retained.');return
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
   except Exception as exc:
    # A failed optional optimization must not leave the forecast out of date.
    print('Point series unavailable, retaining individual tables:',type(exc).__name__,flush=True)
  release(zone,pack)
if __name__=='__main__':
 town=json.loads((HERE/'config.json').read_bytes())['town']
 produce(Zone(town,os.environ['BUNNY_STORAGE_PASSWORD']))
