"""Join NJ Division of Taxation MOD-IV (district 0507) to North Wildwood map IDs.
Run with the extracted Cape May county files for the 2026 and 2025 rolls.
Only the time, linkage, and elevation needed for public charting are exported.
"""
import sys, json, gzip, re, math
from pathlib import Path
from collections import defaultdict,Counter
from osgeo import ogr, gdal
import numpy as np

here = Path(__file__).resolve().parent
root = here.parents[2]
def features(folder):
    path = next((root/'assets'/folder).glob('*.geojson'))
    return json.loads(path.read_bytes())['features']

def number(s):
    return str(int(s[:5])) + ('.'+s[5:].strip() if s[5:].strip() else '')

def read_roll(path):
    rows=defaultdict(list)
    with open(path,encoding='latin1') as f:
        for t in f:
            if t[:4]!='0507' or t[33:35] not in ('20','21','22'): continue
            block,lot,unit=number(t[4:13]),number(t[13:22]),t[22:33].strip()
            value=t[415:419].strip()
            year=int(value) if value.isdigit() and 1800<=int(value)<=2026 else 0
            rows[f'0507_{block}_{lot}'].append((unit,year,t[58:83].strip(),t[55:58].strip()))
    return rows

def year_for(rows,key,address):
    if not rows:return 0,None
    qual=key.split('_',3)[3] if key.count('_')>2 else ''
    if qual:
        chosen=[r for r in rows if r[0]==qual]
        if chosen: rows=chosen
    if address:
        same=[r for r in rows if r[2]==address.strip().upper()]
        if same:rows=same
    yrs={r[1] for r in rows if r[1]}
    if len(yrs)>1:return 0,'conflict'
    if len(yrs)==1:return yrs.pop(),('units' if len(rows)>1 else 'tax')
    return 0,None

def keyblock(k):
    return '_'.join(k.split('_')[:3])
def cells(g):
    l,r,b,t=g.GetEnvelope()
    for i in range(math.floor(l*2000),math.floor(r*2000)+1):
        for j in range(math.floor(b*2000),math.floor(t*2000)+1):
            yield i,j

def main(current,previous):
    ogr.UseExceptions()
    roll,old=map(read_roll,(current,previous))
    assert sum(map(len,roll.values()))==8502 and len(old)>3500
    parcels={f['properties']['parcelId']:f for f in features('parcel-history-v2')}
    structures={f['properties']['footprintId']:f for f in features('nsi-2026')}
    shapes=features('3d')
    fields=defaultdict(set)
    for k,rows in roll.items():
        if '.' in k.split('_')[2]:fields[k.rsplit('.',1)[0]].add(k)
    links=json.loads((here/'address-links.json').read_bytes())
    def record(k):
        p=parcels[k]['properties']
        base=keyblock(k)
        y,code=year_for(roll.get(base),k,p.get('address'))
        if code:return y,code
        if base not in roll and k in links:
            y,_=year_for(roll[links[k]], links[k], None)
            if y:return y,'address'
        if base not in roll and len(fields[base])>=2:
            years=[year_for(roll[q],q,None)[0] for q in fields[base]]
            if years[0] and len(set(years))==1:return years[0],'split'
        prev=old.get(base,[])
        if prev and roll.get(base) and any(q[3] not in ('1','6A') and q[2:] == v[2:] and q[0]==v[0] for q in prev for v in roll[base]):
            year,label=year_for(prev,k,p.get('address'))
            if year:return year,'prior'
        return 0,'unknown'
    records={k:record(k) for k in parcels}
    geos={};idx=defaultdict(list)
    for k,f in parcels.items():
        g=ogr.CreateGeometryFromJson(json.dumps(f['geometry']))
        if not g.IsValid():g=g.MakeValid()
        geos[k]=g
        for cell in cells(g):idx[cell].append(k)
    def containing(point):
        return [k for k in idx[next(cells(point))] if geos[k].Contains(point)]
    def match(k,point):
        if k and records[k][1]!='unknown':return records[k]
        same=[records[v][0] for v in containing(point) if records[v][0] and (not k or k.split('_')[1].split('.')[0]==v.split('_')[1].split('.')[0])]
        return (same[0],'overlap') if same and len(set(same))==1 else (0,'conflict' if same else 'unknown')
    ns={}
    for fid,f in structures.items():
        p=f['properties'];k=p.get('parcelId')
        loc=ogr.CreateGeometryFromJson(json.dumps(f['geometry']))
        y,tag=match(k,loc)
        ns[fid]=[k,y,tag,p['localGroundNavd88Ft'],p['modeledFirstFloorNavd88Ft']]
    for k,f in parcels.items():
        if records[k][1]!='unknown':continue
        p=f['properties'];point=ogr.Geometry(ogr.wkbPoint);point.AddPoint_2D(p['centroidLon'],p['centroidLat'])
        records[k]=match(k,point)
    cfg=json.loads((root/'tools/app/town-profile.json').read_bytes())['config']['overlays']
    c=cfg['worldFileCornersWgs84']
    nw,ne,se,sw=[np.array(c[k][::-1])for k in ('northWest','northEast','southEast','southWest')]
    a=np.linalg.inv(np.column_stack((ne-nw,sw-nw)))
    routes=np.frombuffer(gzip.decompress((here.parent/'grid/routes.gz').read_bytes()),dtype='<i2').reshape(2824,2186,4)
    dem=routes[:,:,0]
    # Keep parcel-area selections tied to this release's ground and admission grid.
    # Pixel centres are transformed via the same four WGS84 corners as the reader.
    def gridpoint(x,y):
        delta=np.array([x,y])-nw
        u,v=a@delta
        for _ in range(3):
            u,v=a@(delta-u*v*(se+nw-ne-sw))
        return u*2186,v*2824
    def transform(g):
        if g.GetPointCount():
            for i in range(g.GetPointCount()):
                g.SetPoint_2D(i,*gridpoint(*g.GetPoint(i)[:2]))
        else:
            for i in range(g.GetGeometryCount()):transform(g.GetGeometryRef(i))
    def stages(g):
        poly=g.Clone()
        transform(poly)
        left,right,top,bottom=poly.GetEnvelope()
        x,y=max(0,math.floor(left)),max(0,math.floor(top))
        w,h=min(2186,math.ceil(right))-x,min(2824,math.ceil(bottom))-y
        if w<=0 or h<=0:return []
        buf=gdal.GetDriverByName("MEM").Create('',w,h,1,gdal.GDT_Byte)
        buf.SetGeoTransform([x,1,0,y,0,1])
        obj=ogr.GetDriverByName('Memory').CreateDataSource('')
        layer=obj.CreateLayer('lot',geom_type=poly.GetGeometryType())
        row=ogr.Feature(layer.GetLayerDefn())
        row.SetGeometry(poly)
        layer.CreateFeature(row)
        gdal.RasterizeLayer(buf,[1],layer,burn_values=[1])
        z=routes[y:y+h,x:x+w]
        mask=buf.ReadAsArray().astype(bool)
        if not np.any(mask) or np.any(z[:,:,0][mask]==-32768):return []
        values=np.sort(np.maximum(z[:,:,0][mask]+1,z[:,:,1][mask]))
        return [int(i) if i<32767 else None for i in values[[0]+[math.ceil(p*len(values)/4)-1 for p in range(1,5)]]]
    gdal.UseExceptions()
    gdal.PushErrorHandler('CPLQuietErrorHandler')
    try:
        shares={k:stages(g) for k,g in geos.items()}
    finally:gdal.PopErrorHandler()
    print('mapped parcel shares',sum(bool(q) for q in shares.values()))
    def terrain(g):
        point=g.PointOnSurface()
        delta=np.array([point.GetX(),point.GetY()])-nw
        u,v=a@delta
        u,v=a@(delta-u*v*(se+nw-ne-sw))
        x,y=int(u*2186),int(v*2824)
        if not (0<=y<2824 and 0<=x<2186):return None
        z=dem[max(0,y-1):y+2,max(0,x-1):x+2]
        return round(float(np.median(z[z!=-32768]))/10,1) if np.any(z!=-32768) else None
    roofs={}
    for f in shapes:
        p=f['properties'];fid=p['footprintId']
        if fid:
            assert fid in ns
            continue
        g=ogr.CreateGeometryFromJson(json.dumps(f['geometry']))
        if not g.IsValid():g=g.MakeValid()
        point=g.PointOnSurface()
        # Only assign a site if a single parcel contains almost all of this roof.
        cand=[k for k in containing(point) if g.Intersection(geos[k]).GetArea()>=.95*g.GetArea()]
        k=cand[0] if len(cand)==1 else None
        roofs[str(p['sourceFootprintIndex'])]=[k,terrain(g)]
    assert len(ns)==3843 and len(roofs)==969
    print('all parcels',Counter(q[1]for q in records.values()),'NSI',Counter(q[2]for q in ns.values()))
    print('vector-only',len(roofs),'within parcel',sum(bool(x[0])for x in roofs.values()),'terrain',sum(x[1] is not None for x in roofs.values()))
    payload=dict(schema=1,roll=2026,parcels=records,structures=ns,roofs=roofs,shares=shares)
    (here/'construction.json').write_text(json.dumps(payload,separators=(',',':'),sort_keys=True)+'\n')
if __name__=='__main__':main(*sys.argv[1:])
