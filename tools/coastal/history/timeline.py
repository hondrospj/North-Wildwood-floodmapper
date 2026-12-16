"""Build the public tide index from the actual Pages snapshot, including new observations."""
import calendar
import gzip
import json
from pathlib import Path
from datetime import date
from collections import defaultdict

here = Path(__file__).resolve().parent

def peaks(samples, step):
    """Local maxima of complete contiguous segments. 6 h spacing and 0.20 ft prominence.
    Input heights are in hundredths, with a constant calibration applied after detection.
    """
    n = len(samples)
    i, indices = 1, []
    while i < n - 1:
        if samples[i][0] > samples[i-1][0]:
            j = i
            while j+1 < n and samples[j+1][0] == samples[i][0]:
                j += 1
            if j+1 < n and samples[j+1][0] < samples[i][0]:
                indices.append((i+j)//2)
            i = j
        i += 1
    occupied, selected = set(), []
    distance = 21600 // step
    for i in sorted(indices, key=lambda i:(samples[i][0],i), reverse=True):
        if i in occupied:
            continue
        occupied.update(range(i-distance+1, i+distance))
        h = samples[i][0]
        def falls(direction):
            pos = i + direction
            while 0 <= pos < n and samples[pos][0] <= h:
                if samples[pos][0] <= h-20:
                    return True
                pos += direction
            return False
        if falls(-1) and falls(1):
            selected.append(samples[i])
    return selected

def build(base):
    def read(filename):
        return json.loads((base/filename).read_bytes())
    canon = read('canonical_daily_v2.json')
    tides = read('toptides.json')
    modern = read('observed15min.json')
    lewes = read('lewes_hourly.json')
    assert all(x['datum']=='NAVD88' for x in (canon,tides,modern,lewes))
    assert modern['intervalMinutes']==15 and lewes['intervalMinutes']==60
    offset = round(1000 * canon['provenance']['noaaBiasCorrectionFt'])
    ac = json.loads(gzip.decompress((here/'atlantic.json.gz').read_bytes()))
    last = modern['days'][-1]['d']
    years = {y:{'hours':{},'events':[]} for y in range(1920,int(last[:4])+1)}
    by_day = defaultdict(list)
    def series(days, step, provider, correction=0):
        batch = []
        previous = None
        def flush():
            for h, day, src in peaks(batch,step):
                by_day[day].append([10*h+correction,src])
            batch.clear()
        for d in days:
            day = d['d']
            if day < '1920-01-01' or (provider and day>='2007-10-01'):
                continue
            counts = years[int(day[:4])]['hours']
            for i,h in enumerate(d['v']):
                if h is None:
                    continue
                t = d['u'] + step*i
                if previous is not None and t!=previous+step:
                    flush()
                previous=t
                station = provider or d['s'][i]
                src = station if provider else station+d['q'][i]
                counts[station]=counts.get(station,0)+step/3600
                batch.append((h,day,src))
        flush()
    series(lewes['days'],3600,'D',offset)
    present = {d['d'] for d in lewes['days'] if any(h is not None for h in d['v'])}
    series([d for d in ac if d['d'] not in present],3600,'A')
    series(modern['days'],900,None)
    # Published crests replace a daily maximum, never add another copy of that peak.
    crests = {d:h*10 for d,h,src in canon['days'] if src=='C' and h is not None}
    for r in tides['toptides']:
        if r['datum']=='NAVD88':
            crests[r['date']]=round(r['height_ft']*1000)
    for day,h in crests.items():
        if '1920-01-01'<=day<=last:
            day_peaks=by_day[day]
            if day_peaks:
                p=max(day_peaks)
                if day>='2007-10-01' and p[1].startswith('N'):
                    continue
                day_peaks.remove(p)
            day_peaks.append([h,'C'])
    for day,events in by_day.items():
        when=date.fromisoformat(day)
        y=years[when.year]
        y['events'].extend([h,100*when.month+when.day,src] for h,src in events)
    for year,row in years.items():
        row['events'].sort(reverse=True)
        assert sum(row['hours'].values())<=24*(365+calendar.isleap(year))+1
    return dict(end=last,years=years,lewesOffset=offset/1000)

def stage(base,out):
    payload=json.loads((here/'construction.json').read_bytes())
    payload.update(build(base))
    payload['bands']=json.loads((here/'bands.json').read_bytes())
    from hashlib import sha256
    if sha256((base/'assets/parcel-history-v2/NorthWildwoodHouseAlertCDF.json').read_bytes()).hexdigest()!=payload['bands']['sha256']:
        raise ValueError('Rebuild annual bands for the updated projection model')
    if len(payload['structures'])!=3843 or len(payload['roofs'])!=969:
        raise ValueError('Incomplete North Wildwood construction index')
    if any(not v['events'] for y,v in payload['years'].items() if y<2026):
        raise ValueError('Missing historical year')
    (out/'building-history-v1.json').write_text(json.dumps(payload,separators=(',',':'))+'\n')

if __name__=='__main__':
    import sys
    stage(Path(sys.argv[1]),Path(sys.argv[1]))
