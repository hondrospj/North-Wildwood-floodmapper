"""Combine the pinned and tested base map with the reviewed coastal reader."""
from pathlib import Path
import hashlib,json,re,sys
def digest(b):return hashlib.sha256(b).hexdigest()
def compose(base):
 here=Path(__file__).resolve().parent
 ids=json.loads((here/'reader.json').read_bytes())
 if digest(base) not in ids:raise ValueError('Map shell changed. Review the reader against the new application before release.')
 text=base.decode()
 text,count=re.subn(r'        <section class="rail-card layers-card nww-layers-card">.*?</section>',
                    (here/'layers.html').read_text().rstrip(),text,flags=re.S)
 if count!=1:raise ValueError('Expected one Layers card')
 reader=(here/'reader.js').read_text()
 text=re.sub('<script id="floodmapper-early-forecast">.*?</script>','',text,count=1,flags=re.S)
 anchor='<script data-nww-script="script-007"'
 if text.count(anchor)!=1 or 'coastal-raster-reader' in text:raise ValueError('Unrecognized runtime order')
 controls=(here/'layer-controls.html').read_text()
 result=text.replace(anchor,controls+'<script id="coastal-raster-reader">\n'+reader+'</script>\n'+anchor).encode()
 if digest(result)!=ids[digest(base)]:raise ValueError('Composed map failed its review digest')
 return result
if __name__=='__main__':
 p=Path(sys.argv[1])
 p.write_bytes(compose(p.read_bytes()))
