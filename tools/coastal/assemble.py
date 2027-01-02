"""Combine the pinned and tested base map with the reviewed coastal reader."""
from pathlib import Path
import base64,gzip,hashlib,json,re,subprocess,sys
def digest(b):return hashlib.sha256(b).hexdigest()

def export_dialog(text, here):
 # The shared preview is a reviewed, immutable asset. Extend only its
 # North Wildwood instance, retaining deferred execution and the same API.
 code=(here.parents[1]/'assets/export-preview.js').read_text()
 if digest(code.encode())!='375e73e5091c3716ce0f9cf1625e8928f031ffdc6a96ffd3f84c97a65e101178':
  raise ValueError('Review the shared export preview before extending it')
 def change(src, old, new):
  if src.count(old)!=1: raise ValueError('Unexpected export hook: '+old[:60])
  return src.replace(old,new)
 # A preview can serve GIF and PNG when the crop is the same. The shared
 # restore path still checks pixel sufficiency against the requested size.
 code=change(code,'dimensions: [config.width, config.height], extent,',
  'dimensions: [getDownloadAspectValue(), Math.round(100 * config.width / config.height)], extent,\n'
  '        camera: extent === "perspective" ? node("exportViewControl").dataset.pose : null,')
 code=change(code,'function bindPreviewMap() {',(here/'export-pan.js').read_text()+'\n  function bindPreviewMap() {\n    bindCameraControls();')
 code=change(code,'function movePreview(delta, offsetX = 0, offsetY = 0) {\n'
  '    if (!available() || node("exportPreview")?.dataset.state !== "ready" || !displayedView) return;',
  'function movePreview(delta, offsetX = 0, offsetY = 0, gesture = {}) {\n'
  '    if (!available() || !canMovePreview(node("exportPreview")?.dataset.state)) return;\n'
  '    if (displayedView.move) return displayedView.move(delta, offsetX, offsetY, gesture);')
 code=change(code,'const usable = state === "ready" && Boolean(displayedView);',
  'const usable = canMovePreview(state);\n    updateCameraControls(usable);')
 code=change(code,'mount.setPointerCapture(event.pointerId);','mount.setPointerCapture(event.pointerId);\n      beginFeedback(mount, canvas, left, top, width, height);')
 code=change(code,'const { x, y, width, height } = panGesture;',
  'const { x, y, width, height, origin } = panGesture;')
 code=change(code,'if (Math.hypot(dx, dy) >= 5) movePreview(0, dx / width, dy / height);',
  'if (Math.hypot(dx, dy) >= 5) movePreview(0, dx / width, dy / height, { origin });\n'
  '      if (node("exportPreview").dataset.state !== "loading") endFeedback();')
 code=change(code,'preview.dataset.state = state;',
  'if (state !== "loading" && !(state === "ready" && panGesture)) endFeedback();\n    preview.dataset.state = state;')
 code=change(code,'function invalidate() {','function invalidate() {\n    endFeedback();')
 text=change(text,'<h3 id="downloadModalTitle">Export map</h3>','<h3 id="downloadModalTitle">Export Map</h3>')
 code=change(code,'settingsReviewed ? `Export ${getDownloadFormatValue().toUpperCase()}` : "Export"','"Export Map"')
 code=change(code,'"Edit area"','"Edit Area"')
 code=change(code,'settingsReviewed ? "Download" : "More options"',
  'settingsReviewed ? "Download " + getDownloadFormatValue().toUpperCase() : "Continue To Layout"')
 code=change(code,'const view = capturePreviewView(renderConfig, config);',
  'const view = getDownloadExtentValue() === "perspective"\n'
  '      ? window.FLOODMAPPER_EXPORT_PREVIEW.perspectiveView(renderConfig) : capturePreviewView(renderConfig, config);')
 tag='<script defer src="assets/export-preview.js?v=375e73e5091c3716" id="floodmapper-export-preview"></script>'
 text=change(text,tag,'<script type="module" id="floodmapper-export-preview">\n'+code+'\n</script>')
 # Keep the severity text identical in the field, picker and accessible names.
 picker=(here.parents[1]/'assets/export-date-time-picker.js').read_text()
 if digest(picker.encode())!='32e78a8caeb337a7324c4eaf8ab416d80b2f147cc67ee4fdff6a45314cb83e16':
  raise ValueError('Review the shared export date picker before extending it')
 picker=change(picker,'"Below minor"','"Below Minor"')
 picker=change(picker,'kind === "date" ? "date" : "time"','kind === "date" ? "Date" : "Time"')
 tag='<script defer src="assets/export-date-time-picker.js?v=32e78a8caeb337a7" id="floodmapper-export-date-time-picker"></script>'
 text=change(text,tag,'<script type="module" id="floodmapper-export-date-time-picker">\n'+picker+'\n</script>')
 css=(here/'export-panel.css').read_text()
 text=change(text,'<head>','<head>\n<style id="nw-export-panel">'+css+'</style>')
 scripts=''.join('<script id="nw-'+name+'">\n'+(here/(name+'.js')).read_text()+'\n</script>\n'
                 for name in ('export-render','export-footer','export-panel'))
 return change(text,'</body>',scripts+'</body>')

def extend_buildings():
 src=Path(__file__).resolve().parents[2]/'assets/3d/north-wildwood-3d.js'
 raw=src.read_bytes()
 if digest(raw)!='03277826dc9324cb38d7fcd0437dbb5f4849643cad44fdeac92a84f7e6ec86ee':
  raise ValueError('Review the new 3D popup routing')
 anchor=b'var popup = openPersistentFloodPopup(latlng, buildBuildingPopupHtml(properties), 380);'
 if raw.count(anchor)!=1:raise ValueError('Unexpected building popup')
 raw=raw.replace(anchor,b'var popup = window.openRoofHistoryPrompt(latlng, properties);')
 # Keep the export renderer inside the existing 3D closure so that both
 # cameras use exactly the same flood shader and elevation conversion.
 here=Path(__file__).resolve().parent
 anchor=b'  window.NORTH_WILDWOOD_3D = {'
 if raw.count(anchor)!=1:raise ValueError('Unexpected 3D module')
 for name in ('Precision','GlIsolation','DepthFunction'):
  diagnostic=('document.body.dataset.map3dFlood'+name+' =').encode()
  if raw.count(diagnostic)!=1:raise ValueError('Unexpected 3D diagnostic')
  raw=raw.replace(diagnostic,b'if (!initial.exportOnly) '+diagnostic)
 return raw.replace(anchor,(here/'export-scene.js').read_bytes()+b'\n'+(here/'export-3d.js').read_bytes()+b'\n'+anchor)

def compose(base, site=None):
 here=Path(__file__).resolve().parent
 ids=json.loads((here/'reader.json').read_bytes())
 if digest(base) not in ids:raise ValueError('Map shell changed. Review the reader against the new application before release.')
 text=base.decode()
 text,count=re.subn(r'        <section class="rail-card layers-card nww-layers-card">.*?</section>',
                    (here/'layers.html').read_text().rstrip(),text,flags=re.S)
 if count!=1:raise ValueError('Expected one Layers card')
 bed=(here/'grid/open-water.gz').read_bytes()
 if digest(gzip.decompress(bed))!='b3203c2ea23f08956a0fb6a8ae723148a2e96550ca5cbc4122779a236ef50f55':
  raise ValueError('Unexpected open-water depth grid')
 loader=(here/'open_water.js').read_text()
 if loader.count('__OPEN_WATER_GZIP__')!=1:raise ValueError('Missing open-water asset slot')
 # The reviewed HTML pins the grid IDs and every decoded point tile digest.
 command=['node',here/'point_tiles.cjs']
 if site is not None:command.append(site/'assets/point-depth')
 tiles=subprocess.check_output(command,text=True)
 reader=(loader.replace('__OPEN_WATER_GZIP__',base64.b64encode(bed).decode('ascii'))+
         'const northWildwoodPointTiles='+tiles+';\n'+(here/'reader.js').read_text())
 text=re.sub('<script id="floodmapper-early-forecast">.*?</script>','',text,count=1,flags=re.S)
 anchor='<script data-nww-script="script-007"'
 if text.count(anchor)!=1 or 'coastal-raster-reader' in text:raise ValueError('Unrecognized runtime order')
 controls=(here/'layer-controls.html').read_text()
 css=(here/'history/profile.css').read_text()
 feature=(here/'history/profile.js').read_text()
 module='./assets/3d/north-wildwood-3d.js?v=03277826dc9324cb'
 if text.count(module)!=1 or text.count('<head>')!=1:raise ValueError('Unexpected 3D entry point')
 text=text.replace(module,'./assets/3d/north-wildwood-profile-3d.js?v='+digest(extend_buildings())[:16])
 text=text.replace('<head>','<head>\n<style id="nw-profile">'+css+'</style>')
 controls+='<script id="nw-building-history">\n'+feature+'</script>\n'
 text=export_dialog(text,here)
 result=text.replace(anchor,controls+'<script id="coastal-raster-reader">\n'+reader+'</script>\n'+anchor).encode()
 if digest(result)!=ids[digest(base)]:raise ValueError('Composed map failed its review digest: '+digest(result))
 return result
if __name__=='__main__':
 p=Path(sys.argv[1])
 from history.timeline import stage
 result=compose(p.read_bytes(),p.parent)
 # The reliability suite assembles a standalone HTML copy in a temporary directory.
 # Pages and production assemble beside the selected observation snapshot.
 source=p.parent if p.name=='index.html' else Path(__file__).resolve().parents[2]
 stage(source,p.parent)
 (p.parent/'assets/3d').mkdir(exist_ok=True,parents=True)
 (p.parent/'assets/3d/north-wildwood-profile-3d.js').write_bytes(extend_buildings())
 p.write_bytes(result)
