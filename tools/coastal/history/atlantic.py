"""Run in an empty cache directory to reconstruct the supplemental NOAA inputs."""
import datetime as dt, json, gzip, time, urllib.request as u
from pathlib import Path
from zoneinfo import ZoneInfo
url='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=hourly_height&application=NorthWildwoodFloodMapper&datum=NAVD&station=8534720&time_zone=gmt&units=english&format=json'
out=Path(__file__).resolve().parent
lw=json.load(open(out.parents[2]/'lewes_hourly.json'))
has={r['d']for r in lw['days']if any(v!=None for v in r['v'])}
missing=set()
t=dt.date(1920,1,1)
while t<dt.date(2007,10,1):
 if t.isoformat() not in has:missing.add(t.isoformat())
 t+=dt.timedelta(days=1)
print('missing days',len(missing),flush=True)
ac={};zone=ZoneInfo('America/New_York')
for year in range(1920,2008):
 dates=sorted(k for k in missing if k.startswith(str(year)))
 if not dates and f'{year-1}-12-31' not in missing:continue
 start=dates[0].replace('-','') if f'{year-1}-12-31' not in missing else f'{year}0101'
 end=min(dt.date.fromisoformat(dates[-1])+dt.timedelta(days=1),dt.date(year,12,31)).strftime('%Y%m%d') if dates else start
 path=Path(f'ac{year}.gz')
 if not path.exists():
  for i in range(4):
   try:
    time.sleep(0.4)
    raw=u.urlopen(url+f'&begin_date={start}&end_date={end}',timeout=22).read()
    d=json.loads(raw)
    if 'data' in d or 'No data' in str(d.get('error')):path.write_bytes(gzip.compress(raw));break
    print(str(d)[:110],flush=True)
   except Exception as e:print(e,flush=True);time.sleep(i+1)
  else:raise RuntimeError(f"Could not download {year}")
 data=json.loads(gzip.decompress(path.read_bytes())).get('data',[])
 for item in data:
  if not item['v']:continue
  t=dt.datetime.fromisoformat(item['t']).replace(tzinfo=dt.timezone.utc).astimezone(zone)
  key=t.date().isoformat()
  if key not in missing:continue
  if key not in ac:
   midnight=t.replace(hour=0,minute=0,fold=0)
   ac[key]=dict(d=key,u=int(midnight.timestamp()),v=[None]*int(((midnight+dt.timedelta(days=1)).timestamp()-midnight.timestamp())/3600))
  r=ac[key];r['v'][int((t.timestamp()-r['u'])/3600)]=round(float(item['v'])*100)
 print(year,len(data),len(ac),flush=True)
print('unfilled',len(missing-ac.keys()),flush=True)
(out/'atlantic.json.gz').write_bytes(gzip.compress(json.dumps(list(ac.values()),separators=(',',':')).encode(),mtime=0))
