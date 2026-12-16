"""Crosswalk superseded lot IDs using NJOGIS address points inside their polygons.
Pass the MOD-IV file and ArcGIS JSON result pages. Never match on proximity alone.
"""
import json,sys,re
from collections import defaultdict
from osgeo import ogr
from buildings import here, read_roll, features, cells

replace=dict(EAST='E',WEST='W',NORTH='N',SOUTH='S',AVENUE='AVE',STREET='ST',
             ROAD='RD',DRIVE='DR',BOULEVARD='BLVD',LANE='LN',PLACE='PL',COURT='CT')
def normalize(label):
    words=(label or '').upper().replace('.','').split()
    return ' '.join(replace.get(w,w) for w in words)

def build(path,pages):
    ogr.UseExceptions()
    roll=read_roll(path)
    byaddr=defaultdict(set)
    for k,rows in roll.items():
        for unit,y,addr,cls in rows:
            if unit:
                addr=re.sub(r'\s+(#|UNIT |APT |C-?\d|U-?\d).*$', '',addr)
            if re.match(r'^\d+\s',addr) and y and cls!='1':
                byaddr[normalize(addr)].add((k,y))
    projected=defaultdict(list)
    for page in pages:
        for f in json.loads(page.read_bytes())['features']:
            attr=f['attributes']
            if attr['INC_MUNI']!='885328' or attr['STATUS']!='A':continue
            point=ogr.Geometry(ogr.wkbPoint)
            point.AddPoint_2D(f['geometry']['x'],f['geometry']['y'])
            projected[next(cells(point))].append((point,normalize(attr['FULLADDR'])))
    links={}
    for f in features('parcel-history-v2'):
        k=f['properties']['parcelId']
        base='_'.join(k.split('_')[:3])
        if base in roll:continue
        g=ogr.CreateGeometryFromJson(json.dumps(f['geometry']))
        if not g.IsValid():g=g.MakeValid()
        labels={label for c in cells(g) for p,label in projected[c] if g.Contains(p)}
        if not labels or not all(byaddr.get(label) for label in labels):continue
        matches=set.union(*(byaddr[label]for label in labels))
        if len(matches)!=1:continue
        target,year=matches.pop()
        if target.split('_')[1].split('.')[0]!=k.split('_')[1].split('.')[0]:continue
        if {r[1]for r in roll[target] if r[1]}=={year}:
            links[k]=target
    return links

if __name__=='__main__':
    links=build(sys.argv[1],list(map(type(here),sys.argv[2:])))
    print(len(links),'crosswalk entries')
    (here/'address-links.json').write_text(json.dumps(links,sort_keys=True,indent=1)+'\n')
