import { openLayerGroup } from './browser_layers.mjs';
import { findWetDepthFrame } from './browser_map_view.mjs';
// Actual application UI and original assets in a fresh isolated headless browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const name=process.env.NWW_BROWSER||'chromium',engine=playwright[name==='edge'?'chromium':name];
const browser=await engine.launch({headless:true,...(name==='edge'?{channel:'msedge'}:{}),...(name==='chromium'&&!process.env.CHROME_PATH&&process.env.NWW_CHROMIUM_CHANNEL?{channel:process.env.NWW_CHROMIUM_CHANNEL}:{}),...(name==='chromium'&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),...(['chromium','edge'].includes(name)?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
const base=process.env.NWW_TEST_URL||'http://127.0.0.1:9041/index.html';
const output=process.env.NWW_AUDIT_OUTPUT||fs.mkdtempSync(path.join(os.tmpdir(),'nww-followup-3d-'));fs.mkdirSync(output,{recursive:true});
const result={browser:name,version:browser.version(),checks:[],errors:[],areas:[],states:[]};
const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'America/New_York'});page.setDefaultTimeout(30000);page.on('pageerror',e=>result.errors.push(e.message));
const stylePattern='**/OpenStreetMap_v2/VectorTileServer/resources/styles/root.json';let styles=[];const holdStyle=route=>{styles.push(route);};
function track3dStartupTiming(button){
 const timing={trustedClick:false,startedAt:null,busyAt:null,finishedAt:null};
 window.__nww3dStartupTiming=timing;
 const observer=new MutationObserver(()=>{
  if(!timing.trustedClick)return;
  const busy=button.getAttribute('aria-busy');
  if(busy==='true'&&timing.busyAt===null)timing.busyAt=performance.now();
  if(busy==='false'&&timing.busyAt!==null&&timing.finishedAt===null){
   timing.finishedAt=performance.now();observer.disconnect();
  }
 });
 button.addEventListener('click',event=>{
  if(!event.isTrusted)return;
  timing.trustedClick=true;timing.startedAt=performance.now();
 },{capture:true,once:true});
 observer.observe(button,{attributes:true,attributeFilter:['aria-busy']});
}
function snapshot(){return page.evaluate(()=>{const gl=window.NORTH_WILDWOOD_3D.getMap(),source=gl?.getSource(window.NORTH_WILDWOOD_3D.state().floodDrapeSourceId);return{index:currentHourIndex,time:currentSeriesHours[currentHourIndex]?.timeUtc,url:currentFloodLayer?._url,sourceUrl:source?.url,sourceLoaded:source?.loaded(),frame:floodFrameState,mode:mapClickMode,state:window.NORTH_WILDWOOD_3D.state(),busy:document.querySelector('.nw-simple-view').getAttribute('aria-busy')};});}
try{
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>document.body.classList.contains('nw-app-ready')&&floodFrameState==='ready',{},{timeout:90000});
 await page.locator('#openDownloadModalBtn').click();
 await page.getByRole('button',{name:'More options',exact:true}).click();
 assert.equal(await page.locator('#downloadModal').getAttribute('data-export-step'),'review','More options opens the export review');
 await page.locator('#exportExtentCustomBtn').click();
 await page.locator('#exportAreaModal').waitFor({state:'visible'});
 for(const[width,height]of[[844,390],[667,375],[568,320],[320,568]]){
  await page.setViewportSize({width,height});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  for(const id of ['exportAreaApplyBtn','exportAreaCancelBtn']){await page.locator('#'+id).scrollIntoViewIfNeeded();const bounds=await page.locator('#'+id).boundingBox();assert.ok(bounds.y>=0&&bounds.y+bounds.height<=height+1,`${id} reachable at ${width}x${height}`);await page.locator('#'+id).click({trial:true});}
  result.areas.push({width,height,actionsReachable:true});
 }
 await page.locator('#exportAreaApplyBtn').click();await page.locator('#downloadModalCloseBtn').click();await page.setViewportSize({width:1440,height:1000});result.checks.push('Custom-area Apply/Cancel are reachable through real hit testing at four phone portrait/landscape sizes');
 // Keep the deliberate 3D outage separate from the export area interaction.
 const buildingPattern='**/NorthWildwoodBuildings3D.geojson*',buildingRoutes=[];
 const holdBuildings=route=>{buildingRoutes.push(route);};
 await page.route(buildingPattern,holdBuildings);
 await page.route(stylePattern,holdStyle);
 await page.locator('.nw-simple-view').evaluate(track3dStartupTiming);
 const started=Date.now();await page.locator('.nw-simple-view').click();await page.waitForFunction(()=>Number.isFinite(window.__nww3dStartupTiming?.finishedAt),{},{timeout:23000});
 const fallback=await snapshot(),timing=await page.evaluate(()=>window.__nww3dStartupTiming),elapsedMs=timing.finishedAt-timing.startedAt;
 result.states.push({label:'style-stall-fallback',elapsedMs,driverElapsedMs:Date.now()-started,heldStyleRequests:styles.length,timing,...fallback});assert.ok(styles.length>=1,'The real configured style request is held during startup');assert.equal(timing.trustedClick,true);assert.ok(Number.isFinite(timing.startedAt)&&timing.startedAt<=timing.busyAt&&timing.busyAt<=timing.finishedAt);assert.equal(fallback.state.ready,false);assert.equal(fallback.busy,'false');assert.equal(await page.evaluate(()=>document.body.dataset.map3d),'fallback');assert.ok(elapsedMs<23000);
 const zoom=await page.evaluate(()=>map.getZoom());await page.locator('.nw-simple-zoom-in').click();await page.waitForFunction(expected=>map.getZoom()===expected,zoom+1,{timeout:3000});assert.equal(await page.evaluate(()=>map.getZoom()),zoom+1);result.checks.push('A stalled style request falls back within the complete 20-second startup budget and restores 2D zoom');
 assert.equal(buildingRoutes.length,0,'Failed style startup must leave native buildings unloaded for retry');
 await page.unroute(stylePattern,holdStyle);for(const route of styles)await route.abort().catch(()=>{});
 await openLayerGroup(page, 'Buildings & Property');
 await page.locator('#parcelsToggle').click();await page.locator('#mapClickDepthBtn').waitFor({state:'visible'});
 await page.locator('#buildingsToggle').click();
 await page.waitForFunction(()=>buildingsLayer&&map.hasLayer(buildingsLayer),{},{timeout:10000});
 assert.equal(await page.evaluate(()=>window.NORTH_WILDWOOD_3D.getMap()),null);
 assert.equal(buildingRoutes.length,0,'Buildings in Leaflet must not request native building assets');
 await page.locator('.nw-simple-view').click();
 // WebGL fallback can finish without ever reaching the building request.
 for(let i=0;i<230&&!buildingRoutes.length;i++){
  if(await page.locator('.nw-simple-view').getAttribute('aria-busy')==='false')break;
  await page.waitForTimeout(100);
 }
 if(!buildingRoutes.length){
  await page.waitForFunction(()=>!window.NORTH_WILDWOOD_3D.getMap()&&document.body.dataset.map3d==='fallback',{},{timeout:5000});
  assert.equal(await page.locator('#buildingsToggle').getAttribute('aria-checked'),'true');
  assert.equal(await page.evaluate(()=>map.hasLayer(buildingsLayer)),true);
  result.webgl='unavailable or startup timed out: 2D retained';result.checks.push('Unavailable WebGL preserves the 2D Buildings layer');
 }else{
  await page.locator('#mapClickDepthBtn').click();assert.equal(await page.evaluate(()=>mapClickMode),'depth');
  for(const route of buildingRoutes){const response=await route.fetch({timeout:15000});await route.fulfill({response});}
  await page.unroute(buildingPattern,holdBuildings);
  await page.waitForFunction(()=>window.NORTH_WILDWOOD_3D.state().ready&&window.NORTH_WILDWOOD_3D.state().pitch===60&&document.querySelector('.nw-simple-view').getAttribute('aria-busy')==='false',{},{timeout:20000});
  assert.equal(await page.evaluate(()=>mapClickMode),'depth');
  assert.equal(await page.locator('#mapClickDepthBtn').getAttribute('aria-pressed'),'true');
  result.checks.push('Manual 3D entry preserves an explicit Flood Depth choice while loading building assets');
  await page.locator('.nw-simple-view').click();await page.waitForFunction(()=>window.NORTH_WILDWOOD_3D.state().pitch===0,{},{timeout:10000});
  await page.locator('#observedDataBtn').click();await page.waitForFunction(()=>currentDataMode==='observed'&&floodFrameState==='ready',{},{timeout:60000});await page.evaluate(()=>loadObservedDay('2026-09-26'));
  await page.waitForFunction(()=>{const s=window.NORTH_WILDWOOD_3D.getMap().getSource(window.NORTH_WILDWOOD_3D.state().floodDrapeSourceId);return s?.loaded()&&s.image&&s.url===currentFloodLayer?._url;},{},{timeout:20000});
  // On the original historical storm, prove a developed cell stays wet in the
  // native drape after the simultaneous connected-only atlas has dried there.
  const retained = await page.evaluate(async () => {
    const index = currentSeriesHours.findIndex(entry => entryTimeMs(entry) === Date.parse('2026-09-26T04:00:00Z'));
    if (index < 0) return null;
    await renderHour(index);
    const entry = currentSeriesHours[index], stage = getOverlayStage(getStageValue(entry));
    const phase = getHydraulicPhaseForEntry(entry, index, currentSeriesHours);
    const record = await getHydraulicOverlayRecord('depth', stage, phase, entry, currentRawSeriesHours);
    if (!record?.isStreetRetentionComposite || record.url !== currentFloodLayer?._url) return null;
    const base = await getConnectedHydraulicOverlayRecord('depth', stage, phase, entry, currentRawSeriesHours);
    const images = await Promise.all([getDrainageRasterImage(record.url), getDrainageRasterImage(base.url)]);
    if (images.some(image => !image) || images[0].naturalWidth !== images[1].naturalWidth ||
        images[0].naturalHeight !== images[1].naturalHeight) return null;
    const rasters = images.map(image => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', {willReadFrequently:true});
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    });
    for (let offset = 0; offset < rasters[0].length; offset += 4) {
      if (isWetRasterPixel(rasters[0], offset) && !isWetRasterPixel(rasters[1], offset)) {
        return {index, url:record.url, x:(offset / 4) % images[0].naturalWidth,
          y:Math.floor(offset / 4 / images[0].naturalWidth), stage:getStageValue(entry)};
      }
    }
    return null;
  });
  assert.ok(retained, 'The historical composite contains real residual water beyond the connected footprint');
  await page.waitForFunction(({index,url}) => {
    const api = window.NORTH_WILDWOOD_3D;
    const source = api.getMap().getSource(api.state().floodDrapeSourceId);
    return currentHourIndex === index && source?.loaded() && source.image && source.url === url;
  }, retained, {timeout:20000});
  result.states.push({label:'retained-water-native', ...retained});
  await page.evaluate(() => loadObservedDay('2026-09-21'));
  await page.waitForFunction(() => {
    const api = window.NORTH_WILDWOOD_3D;
    const source = api.getMap().getSource(api.state().floodDrapeSourceId);
    return source?.loaded() && source.image && source.url === currentFloodLayer?._url;
  }, {}, {timeout:20000});
  const before=await snapshot();result.states.push({label:'storm-before',...before});
  const target = await findWetDepthFrame(page);
  assert.ok(target?.wetPixel, 'The native fault probe must use a decoded wet depth raster');
  result.target = target;
  // MapLibre fetches both network-backed and locally generated images. Intercept
  // only the native fetch, leaving the separately decoded Leaflet/GPU image intact.
  await page.evaluate(url => {
    const requestImage = window.fetch;
    const transport = window.__followupNativeTransport = { failures: 0, fail: true, hold: null };
    window.fetch = async function(input, init) {
      const image = typeof input === 'string' ? input : input?.url || String(input);
      if (image === url && transport.fail) {
        transport.failures++;
        throw new TypeError('Native flood image unavailable');
      }
      if (transport.hold && image === transport.hold) {
        await new Promise(resolve => { transport.release = resolve; });
      }
      return requestImage.call(this, input, init);
    };
    transport.restore = () => { window.fetch = requestImage; };
  }, target.url);
  await page.evaluate(index => renderHour(index), target.index);
  const failed = await snapshot();
  result.states.push({label:'native-image-failed', ...failed});
  assert.ok(await page.evaluate(() => window.__followupNativeTransport.failures >= 2),
    'The real renderer must retry the failed native image');
  assert.equal(failed.index, before.index, 'A failed native image cannot advance the selected time');
  assert.equal(failed.url, before.url);
  assert.equal(failed.sourceUrl, before.url, 'The native image source rolls back to the committed frame');
  await page.evaluate(() => { window.__followupNativeTransport.fail = false; });
  await page.evaluate(index => renderHour(index), target.index);
  const recovered = await snapshot();
  result.states.push({label:'native-image-recovered', ...recovered});
  assert.equal(recovered.index, target.index);
  assert.equal(recovered.url, target.url);
  assert.equal(recovered.sourceUrl, target.url);
  assert.equal(recovered.sourceLoaded, true);
  result.checks.push('A failed native top-down image retains the committed storm time and retries successfully without reload');
  await page.evaluate(index => renderHour(index), before.index);
  // Use a fresh object URL for the same raster bytes to exercise an uncached
  // native transport while retaining the app's actual frame URL and identity.
  await page.evaluate(async original => {
    const transport = window.__followupNativeTransport;
    const raster = await fetch(original);
    if (!raster.ok) throw new Error('Could not open the wet flood image');
    transport.hold = URL.createObjectURL(await raster.blob());
    NORTH_WILDWOOD_3D.getMap().setTransformRequest((url, type) => ({
      url: type === 'Image' && url === original ? transport.hold : url
    }));
  }, target.url);
  await page.evaluate(index => { window.__pendingNativeSelection = renderHour(index); }, target.index);
  await page.waitForFunction(() => typeof window.__followupNativeTransport.release === 'function', null, {timeout:20000});
  const during = await snapshot();
  assert.equal(during.frame, 'loading');
  assert.equal(during.index, before.index);
  assert.equal(during.url, before.url);
  assert.equal(during.sourceUrl, before.url);
  const latestIndex=(target.index+1)%await page.evaluate(()=>currentSeriesHours.length);await page.evaluate(i=>renderHour(i),latestIndex);const latest=await snapshot();
  await page.evaluate(async () => {
    const transport = window.__followupNativeTransport;
    transport.release();
    await window.__pendingNativeSelection;
    transport.restore();
    NORTH_WILDWOOD_3D.getMap().setTransformRequest(url => ({url}));
    URL.revokeObjectURL(transport.hold);
  });
  await page.waitForTimeout(300);
  const afterLate=await snapshot();result.states.push({label:'late-obsolete-native-image',...afterLate});assert.equal(afterLate.index,latest.index);assert.equal(afterLate.url,latest.url);assert.equal(afterLate.sourceUrl,latest.url);assert.equal(afterLate.sourceLoaded,true);result.checks.push('A late obsolete native image cannot overwrite a newer time selection');result.webgl='3D and native top-down cases exercised';
 }
 assert.deepEqual(result.errors,[]);await page.screenshot({path:path.join(output,`${name}-followup-3d.png`)});
}catch(e){result.failure=e.stack;result.states.push(await snapshot().catch(()=>({label:'unavailable'})));throw e;}
finally{await browser.close();fs.writeFileSync(path.join(output,`${name}-followup-3d.json`),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));}
