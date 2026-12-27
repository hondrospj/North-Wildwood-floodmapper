// Run with Playwright installed. The test uses this checkout's actual
// Leaflet and mapper gesture code and makes no network requests.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || process.env.MAPPER_PLAYWRIGHT_MODULE || 'playwright');
const engine = process.env.UI_BROWSER || 'chromium';
const root = new URL('../assets/', import.meta.url);
const fleet = existsSync(new URL('fleet/runtime.js', root));
const asset = name => fileURLToPath(new URL((fleet ? 'fleet/' : '') + name, root));
const read = name => readFileSync(asset(name), 'utf8');
const source = read(fleet ? 'runtime.js' : 'app/runtime.js');
const gestures = source.match(/    const FLOOD_PINCH_RATE = [\s\S]+?(?=    function ensureMap\(\))/);
assert(gestures && source.includes('installFloodMapZoom(map);'));
assert(read('export-area.js').includes('installFloodMapZoom(pickerMap);'));
assert(read(fleet ? 'mapper-export-3d.js' : '3d/north-wildwood-3d.js').includes('installFloodGlZoom(glMap);'));

const browser = await pw[engine].launch({
  headless:true,
  executablePath:process.env.UI_EXECUTABLE || (engine === 'chromium' ? process.env.CHROME_PATH || process.env.MAPPER_BROWSER_EXECUTABLE : undefined)
});
try {
  for (const [width, height, scale] of [[1440,900,1],[390,844,3]]) {
    const page = await browser.newPage({
      viewport:{width,height}, deviceScaleFactor:scale, hasTouch:true,
      isMobile:engine !== 'firefox' && width < 600, offline:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<style>body{margin:0}#map{position:absolute;inset:20px 12px}</style><div id="map"></div>');
    const dist = 'vendor/leaflet@1.9.4/dist/leaflet.';
    await page.addStyleTag({path:asset(dist+'css')});
    await page.addScriptTag({path:asset(dist+'js')});
    await page.addScriptTag({content:gestures[0]});
    const result = await page.evaluate(async () => {
      const map = L.map('map', {minZoom:10,maxZoom:22,zoomControl:false,attributionControl:false});
      installFloodMapZoom(map);
      const home = [39.08,-74.73];
      const reset = (z=15) => map.setView(home,z,{animate:false});
      reset();
      const node = map.getContainer(), box = node.getBoundingClientRect();
      const center = L.point(Math.round(box.width*.62),Math.round(box.height*.39));
      const x = center.x + box.left, y = center.y + box.top;
      const tick = () => new Promise(requestAnimationFrame);
      const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
      let checks=0, starts=0, ends=0;
      const check = (ok,label) => { if (!ok) throw new Error(label); checks++; };
      const near = (actual,want,label) => check(Math.abs(actual-want)<1e-6,label+' '+actual+' vs '+want);
      map.on('zoomstart', () => starts++);
      map.on('zoomend', () => ends++);
      const wheel = (dy,ctrlKey=false,deltaMode=0) => !node.dispatchEvent(new WheelEvent('wheel',{
        clientX:x,clientY:y,deltaY:dy,ctrlKey,deltaMode,cancelable:true,bubbles:true
      }));
      const send = (name,props) => {
        const event=new Event(name,{bubbles:true,cancelable:true});
        for (const [key,value] of Object.entries(props)) Object.defineProperty(event,key,{value});
        return !node.dispatchEvent(event);
      };
      const touch = (name,r,dx=0) => {
        const touches=r==null?[]:[-1,1].map((dir,i)=>({target:node,identifier:i+1,clientX:x+dx+r*dir,clientY:y}));
        return send('touch'+name,{touches,targetTouches:touches,changedTouches:touches});
      };
      const safari = (name,scale) => send('gesture'+name,{scale,clientX:x,clientY:y});
      const pinch = (from,to) => {touch('start',from);touch('move',to);touch('end');};
      const anchor = map.containerPointToLatLng(center);
      const drift = (dx=0) => map.latLngToContainerPoint(anchor).distanceTo(center.add([dx,0]));
      const viewport = visualViewport.scale;
      for (let i=0;i<10;i++) check(wheel(-6),'scroll default prevented');
      await tick();
      near(map.getZoom(),15.6,'scroll includes all samples by the next frame');
      check(drift()<=1.5,'wheel anchor');
      for(let i=0;i<10;i++) wheel(6);
      await tick();await sleep(140);
      near(map.getZoom(),15,'reversed wheel');
      check(starts===1 && ends===1,'one continuous scroll sequence');
      for(let i=0;i<10;i++) wheel(-4,true);
      await tick();
      check(map.getZoom()>16 && map.getZoom()<16.3,'trackpad pinch');
      for(let i=0;i<10;i++) wheel(4,true);
      await tick();await sleep(140);
      near(map.getZoom(),15,'reversed trackpad pinch');
      wheel(-3,false,1);await tick();near(map.getZoom(),16,'line mode');
      wheel(1,false,2);await tick();near(map.getZoom(),15,'page mode');
      await sleep(140);
      reset();
      check(safari('start',1),'WebKit start');
      safari('change',1.5);safari('change',1.5);safari('end',1.5);
      near(map.getZoom(),15+2*Math.log2(1.5),'WebKit scale stays absolute');
      check(drift()<=1.5,'WebKit anchor');
      reset();
      touch('start',45);touch('move',60);await tick();
      check(map.getZoom()>15.8 && map.getZoom()<15.9,'mid-pinch feedback');
      safari('start',1);safari('change',2);safari('end',2);
      wheel(-60,true);
      touch('move',90);touch('end');
      near(map.getZoom(),17,'touch and WebKit gesture counted once');
      check(drift()<=1.5,'touch anchor');
      pinch(45,90);near(map.getZoom(),19,'immediate second pinch');
      pinch(90,45);near(map.getZoom(),17,'pinch out');
      pinch(90,45);near(map.getZoom(),15,'reverse another pinch');
      reset();
      touch('start',50);touch('move',50,25);touch('end');
      near(map.getZoom(),15,'two finger translation preserves scale');
      check(drift(25)<=1.5,'midpoint follows the fingers');
      reset();
      touch('start',50);touch('cancel');touch('move',100);
      touch('start',0);touch('move',100);touch('end');
      await tick();near(map.getZoom(),15,'cancellation and coincident fingers');
      reset(21);pinch(10,90);near(map.getZoom(),22,'upper bound');
      reset(11);pinch(90,10);near(map.getZoom(),10,'lower bound');
      reset();
      // The export-area drawing tool disables and restores these handlers.
      for(let i=0;i<3;i++){
        map.scrollWheelZoom.disable();map.touchZoom.disable();
        wheel(-60);pinch(45,90);safari('start',1);safari('change',2);safari('end',2);
        await tick();near(map.getZoom(),15,'selection lock');
        map.scrollWheelZoom.enable();map.touchZoom.enable();
      }
      wheel(-100);await tick();near(map.getZoom(),16,'single wheel notch');
      await sleep(140);map.zoomOut(1,{animate:false});near(map.getZoom(),15,'zoom button');
      check(starts===ends,'balanced zoom events');
      check(visualViewport.scale===viewport,'unchanged page scale');
      map.remove();
      // Use the native camera's public interface so this also runs offline
      // on devices where the GPU driver does not provide WebGL.
      const canvas = document.createElement('canvas');
      canvas.width = 200; canvas.height = 200; node.appendChild(canvas);
      const gl = {active:false,enabled:true,count:0,zoom:15,cleanup:null};
      const scene = {
        touchZoomRotate:{
          setZoomRate:r=>gl.touch=r, setZoomThreshold:r=>gl.threshold=r,
          isActive:()=>gl.active
        },
        scrollZoom:{
          setZoomRate:r=>gl.scroll=r, setWheelZoomRate:r=>gl.wheel=r,
          isEnabled:()=>true
        },
        doubleClickZoom:{
          isEnabled:()=>gl.enabled, disable:()=>{gl.enabled=false;gl.count++},
          enable:()=>{gl.enabled=true}
        },
        on:(type,f)=>{if(type==='wheel')gl.onWheel=f},
        once:(type,f)=>{if(type==='remove')gl.cleanup=f},
        getCanvas:()=>canvas, getZoom:()=>gl.zoom,
        getPitch:()=>60, getTerrain:()=>({}),
        unproject:p=>p, project:p=>({x:p[0]+3,y:p[1]-5}),
        panBy:offset=>gl.offset=offset, zoomTo:z=>gl.zoom=z
      };
      installFloodGlZoom(scene);
      check(gl.touch===2 && gl.threshold>0 && gl.threshold<.05,'native touch response');
      check(gl.scroll===gl.wheel && gl.scroll>.01,'native wheel response');
      const standard=gl.scroll;
      gl.onWheel({originalEvent:{ctrlKey:true}});
      check(gl.scroll===gl.wheel && gl.scroll>standard,'native trackpad pinch response');
      gl.onWheel({originalEvent:{ctrlKey:false}});
      near(gl.scroll,standard,'ordinary wheel rate restored');
      const tap=()=>{const e=new Event('touchend');Object.defineProperty(e,'touches',{value:[]});canvas.dispatchEvent(e)};
      tap();check(gl.count===0,'allow a genuine two-finger tap');
      gl.active=true;tap();check(gl.count===1 && gl.enabled,'prevent a quick pinch from also zooming out');
      gl.enabled=false;tap();check(gl.count===1 && !gl.enabled,'retain disabled tap setting');
      gl.enabled=true;
      const nativePinch=()=>{
        for(const [type,scale] of [['start',1],['change',1.5],['change',1.5],['end',1.5]]){
          const e=new Event('gesture'+type,{cancelable:true});
          Object.defineProperties(e,{clientX:{value:x},clientY:{value:y},scale:{value:scale}});
          canvas.dispatchEvent(e);
        }
      };
      nativePinch();
      near(gl.zoom,15+2*Math.log2(1.5),'native WebKit pinch');
      check(gl.offset[0]===3&&gl.offset[1]===-5,'anchored terrain pinch');
      gl.cleanup();tap();nativePinch();
      check(gl.count===1 && gl.zoom===15+2*Math.log2(1.5),'released native handlers');
      return {checks,starts,ends};
    });
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,width,result.checks,'checks',result.ends,'gestures');
    await page.close();
  }
} finally { await browser.close(); }
