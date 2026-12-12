// Actual WebGL loss/restoration, real storm images, and native view-button retry.
import assert from 'node:assert/strict';
import { findWetDepthFrame, supportsNativeRenderer } from './browser_map_view.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const name=process.env.NWW_BROWSER||'chromium',engine=playwright[name==='edge'?'chromium':name];
const browser=await engine.launch({headless:true,...(name==='edge'?{channel:'msedge'}:{}),
 ...(name==='chromium'&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),
 ...(name==='chromium'&&!process.env.CHROME_PATH&&process.env.NWW_CHROMIUM_CHANNEL?{channel:process.env.NWW_CHROMIUM_CHANNEL}:{}),
 ...(['chromium','edge'].includes(name)?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{}),
});
const url=process.env.NWW_TEST_URL||'http://127.0.0.1:9043/index.html';
const out=process.env.NWW_AUDIT_OUTPUT||fs.mkdtempSync(path.join(os.tmpdir(),'nww-native-recovery-'));fs.mkdirSync(out,{recursive:true});
const result={browser:name,version:browser.version(),cases:[],errors:[]};
async function snapshot(page){return page.evaluate(()=>{const renderer=window.NORTH_WILDWOOD_3D.getMap(),source=renderer?.getSource(window.NORTH_WILDWOOD_3D.state().floodDrapeSourceId);return{
 state:document.body.dataset.map3d,plane:document.body.dataset.map3dFloodTexture,nativeLoaded:source?.loaded(),nativeImage:!!source?.image,
 nativeUrl:source?.url,pitch:renderer?.getPitch(),bearing:renderer?.getBearing(),zoom:renderer?.getZoom(),center:renderer?.getCenter(),
 index:currentHourIndex,time:currentSeriesHours[currentHourIndex]?.timeUtc,url:currentFloodLayer?._url,
 status:document.getElementById('map3dStatus').textContent};});}
function sameSelectionAndView(actual,expected){
 for(const key of ['index','time','url','pitch','bearing'])assert.equal(actual[key],expected[key],`${key} survives graphics recovery`);
 assert.ok(Math.abs(actual.zoom-expected.zoom)<.02,'Recovery retains camera zoom');
 assert.ok(Math.abs(actual.center.lng-expected.center.lng)<1e-6&&Math.abs(actual.center.lat-expected.center.lat)<1e-6,'Recovery retains map center');
}
try{
 for(const pitch of [0,60])for(const failNative of [false,true]){
  if(process.env.NWW_RECOVERY_CASE&&process.env.NWW_RECOVERY_CASE!==`${pitch}-${failNative?'failure':'healthy'}`)continue;
  const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'America/New_York'});
  page.on('pageerror',error=>result.errors.push(error.message));
  const row={pitch,failNative,requests:[]};result.cases.push(row);
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.body.classList.contains('nw-app-ready')&&floodFrameState==='ready',{},{timeout:120000});
   row.initialControlReadiness=await page.evaluate(()=>({appInert:document.getElementById('app').inert,loaderHidden:document.getElementById('nwSiteLoader').hidden,loaderClass:document.getElementById('nwSiteLoader').className}));
   // Quiet loading hides the overlay visually before controls are released.
   await page.waitForFunction(()=>document.getElementById('nwSiteLoader')?.hidden === true &&
    document.getElementById('app')?.inert === false);
   await page.locator('#nwSiteLoader').waitFor({state:'hidden'});
   await page.locator('.nw-direction-wheel').focus();
   assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('nw-direction-wheel')),true,'Send the native key only after the actual compass accepts focus');
   await page.keyboard.press('ArrowUp');
   await page.waitForFunction(()=>window.NORTH_WILDWOOD_3D.state().ready||document.body.dataset.map3d==='fallback',{},{timeout:25000});
   if(!await page.evaluate(()=>window.NORTH_WILDWOOD_3D.state().ready)){
    const retained=await page.evaluate(()=>!!currentFloodLayer && map.hasLayer(currentFloodLayer) && floodFrameState==='ready');
    assert.ok(retained,'Fallback must retain a usable 2D flood frame');
    assert.equal(await supportsNativeRenderer(page,name),false,
      'MapLibre failed to initialize in a WebGL2-capable recovery profile');
    row.skipped='This browser profile cannot initialize the native renderer; its retained 2D flood frame was verified.';break;
   }
   if(pitch===60){await page.locator('.nw-simple-view').click();await page.waitForFunction(()=>window.NORTH_WILDWOOD_3D.state().pitch===60&&document.querySelector('.nw-simple-view').getAttribute('aria-busy')==='false');}
   await page.locator('#observedDataBtn').click();await page.waitForFunction(()=>currentDataMode==='observed'&&floodFrameState==='ready',{},{timeout:90000});
   await page.evaluate(()=>loadObservedDay('2026-09-21'));
   row.target = await findWetDepthFrame(page);
   assert.ok(row.target?.wetPixel, 'Use a real flood frame with positive modeled depth');
   await page.evaluate(index => renderHour(index), row.target.index);
   await page.waitForFunction(()=>{const source=window.NORTH_WILDWOOD_3D.getMap().getSource(window.NORTH_WILDWOOD_3D.state().floodDrapeSourceId);return source?.loaded()&&source.image;},{},{timeout:30000});
   row.before=await snapshot(page);
   // The native MapLibre drape uses fetch for HTTP images and locally
   // computed blob images. The independent GPU plane decodes an image element.
   await page.evaluate(({url, failNative}) => {
     const originalFetch = window.fetch;
     window.__nativeRecoveryRequests = [];
     window.__nativeRecoveryFault = failNative;
     window.fetch = function(input, init) {
       const target = typeof input === 'string' ? input : input?.url || String(input);
       if (target === url) {
         window.__nativeRecoveryRequests.push({kind:'fetch', url:target});
         if (window.__nativeRecoveryFault) return Promise.reject(new TypeError('Native image transport unavailable'));
       }
       return originalFetch.call(this, input, init);
     };
   }, {url:row.target.url, failNative});
   const extension=await page.evaluate(()=>{const gl=window.NORTH_WILDWOOD_3D.getMap().getCanvas().getContext('webgl2');window.__nwwRecoveryTestExtension=gl?.getExtension('WEBGL_lose_context');return!!window.__nwwRecoveryTestExtension;});
   if(!extension){row.skipped='WEBGL_lose_context is unavailable in this native profile; no restoration claim.';continue;}
   await page.evaluate(()=>window.__nwwRecoveryTestExtension.loseContext());
   await page.waitForFunction(()=>document.body.dataset.map3d==='recovering',{},{timeout:5000});
   await page.waitForTimeout(100);await page.evaluate(()=>window.__nwwRecoveryTestExtension.restoreContext());
   await page.waitForFunction(()=>['ready','unavailable'].includes(document.body.dataset.map3d),{},{timeout:25000});
   row.requests = await page.evaluate(() => window.__nativeRecoveryRequests);
   row.restored=await snapshot(page);sameSelectionAndView(row.restored,row.before);
   if(failNative){
    assert.ok(row.requests.some(request=>request.kind==='fetch'),'The actual native image transport failed');
    // The plane can decode a cached image without a network request. Recovery
    // clears the old texture, so ready here requires a successful new upload.
    assert.equal(row.restored.plane,'ready','The independent GPU plane uploaded its image during recovery');
    assert.equal(row.restored.nativeLoaded,true);assert.equal(row.restored.nativeImage,false);
    assert.equal(row.restored.state,'unavailable','A healthy hidden plane cannot certify a missing native image');
    assert.match(row.restored.status,/could not recover/i);await page.evaluate(() => {window.__nativeRecoveryFault=false;});
    await page.locator('.nw-simple-view').click();
    await page.waitForFunction(()=>document.body.dataset.map3d==='ready'&&document.querySelector('.nw-simple-view').getAttribute('aria-busy')==='false',{},{timeout:25000});
    row.retried=await snapshot(page);assert.equal(row.retried.nativeImage,true);assert.equal(row.retried.nativeUrl,row.before.url);sameSelectionAndView(row.retried,row.before);
   }else{
    assert.equal(row.restored.state,'ready');assert.equal(row.restored.nativeImage,true);assert.equal(row.restored.nativeUrl,row.before.url);
   }
   await page.screenshot({path:path.join(out,`${name}-native-recovery-${pitch}-${failNative?'retry':'healthy'}.png`)});
  }catch(error){row.failure=error.stack;row.failedState=await snapshot(page).catch(()=>null);throw error;}
  finally{await page.close();}
 }
 assert.ok(result.cases.length,'NWW_RECOVERY_CASE must select a configured pitch and recovery case');
 assert.deepEqual(result.errors,[]);console.log(JSON.stringify({browser:name,version:result.version,cases:result.cases.map(row=>({pitch:row.pitch,failNative:row.failNative,skipped:row.skipped,restored:row.restored?.state,retried:row.retried?.state})),errors:result.errors},null,2));
}catch(error){result.failure=error.stack;throw error;}
finally{await browser.close();fs.writeFileSync(path.join(out,`${name}-native-recovery.json`),JSON.stringify(result,null,2)+'\n');}
