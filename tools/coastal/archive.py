from publish import *
import shutil,subprocess,sys,tempfile
PHASES=['rising','crest','ebb-2','ebb-6','ebb-12','ebb-24','peak']
def archive(z,k,src,d):
 sets=[]
 d.mkdir(exist_ok=True,parents=True)
 for phase in PHASES:
  checkpoint=d/(phase+'.json')
  if not checkpoint.exists():
   if shutil.disk_usage(d).free<1500*1024**2:raise RuntimeError('Insufficient staging space')
   with tempfile.TemporaryDirectory(dir=d) as tmp:
    env={**os.environ,'PHASE':phase}
    env.pop('BUNNY_STORAGE_PASSWORD',None);env.pop('TEST_FRAME_LIMIT',None)
    subprocess.run(['node',str(src/'build_raster_catalog.cjs'),tmp],check=True,env=env)
    p=stage(z,Path(tmp),'past',k,workers=5)
    if set(p['frames'])!={phase+'/'+str(i) for i in range(-50,201)}:raise ValueError('Incomplete family')
    checkpoint.write_text(json.dumps(p,separators=(',',':')))
  sets.append(json.loads(checkpoint.read_text()))
 out=sets[0]
 for p in sets[1:]:
  if any(p[key]!=out[key] for key in ['groupId','gridId','groundId','town','width','height','queryWidth','queryHeight','folder']):raise ValueError('Grid mismatch')
  out['frames'].update(p['frames'])
 assert len(out['frames'])==1757
 raw=json.dumps(out,separators=(',',':')).encode()
 z.store(out['folder']+'catalog.json',raw);z.verify(out['folder']+'catalog.json',raw)
 (d/'catalog.json').write_bytes(raw)
 print('Completed archive',k,len(out['frames']),flush=True)
if __name__=='__main__':
 k=sys.argv[1];archive(Zone(k,os.environ['BUNNY_STORAGE_PASSWORD']),k,Path(__file__).resolve().parent,Path(sys.argv[2]))
