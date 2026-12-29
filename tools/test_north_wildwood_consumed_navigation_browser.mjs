// Real compass and timeline key events against the complete shipped mapper.
import assert from 'node:assert/strict';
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
const out=process.env.NWW_AUDIT_OUTPUT||fs.mkdtempSync(path.join(os.tmpdir(),'nww-consumed-navigation-'));
fs.mkdirSync(out,{recursive:true});
const result={browser:name,version:browser.version(),checks:[],states:[],errors:[]};
const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'America/New_York'});
page.on('pageerror',error=>result.errors.push(error.message));
const snapshot=()=>page.evaluate(()=>{
 const visible=element=>{if(!element?.isConnected)return false;const rect=element.getBoundingClientRect();
  if(!(rect.width>0&&rect.height>0))return false;
  for(let node=element;node;node=node.parentElement){const style=getComputedStyle(node);
   if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)return false;}
  return true;};
 const image=currentFloodLayer?.getElement?.();
 return{mode:currentDataMode,overlay:currentOverlayMode,index:currentHourIndex,
  time:currentSeriesHours[currentHourIndex]?.timeUtc,stage:getStageValue(currentSeriesHours[currentHourIndex]),
  frame:floodFrameState,focusIsCompass:document.activeElement?.classList.contains('nw-direction-wheel'),
  camera:window.NORTH_WILDWOOD_3D.state(),graphics:document.body.dataset.map3d,view:document.body.dataset.mapViewMode,
  viewBusy:document.querySelector('.nw-simple-view')?.getAttribute('aria-busy')==='true',
  leafletRetained:!!currentFloodLayer&&map.hasLayer(currentFloodLayer),leafletVisible:visible(document.getElementById('map')),
  floodImageVisible:visible(image)&&image.complete&&image.naturalWidth>0};
});
async function ready(mode){
 await page.waitForFunction(mode=>document.body.classList.contains('nw-app-ready')&&currentDataMode===mode&&
  currentSeriesHours.length>3&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection&&
  currentFloodLayer?._floodmapperFrame?.dataMode===mode,mode,{timeout:120000});
}
const archiveDay='2026-08-31';
try{
 await page.goto(url,{waitUntil:'domcontentloaded'});await ready('forecast');
 // Quiet loading hides the overlay visually before controls are released.
 await page.waitForFunction(()=>document.getElementById('nwSiteLoader')?.hidden === true &&
  document.getElementById('app')?.inert === false);
 await page.locator('#nwSiteLoader').waitFor({state:'hidden'});
 for(const[mode,button]of[['observed','#observedDataBtn'],['forecast','#forecastDataBtn'],['return-interval','#returnIntervalDataBtn']]){
  await page.locator(button).click();await ready(mode);
  if(mode==='observed'){
   // The initial current-day replay can move to a new gauge peak without any key event.
   // Choose a recorded hour with neighboring frames for both arrow directions.
   await page.evaluate(date=>loadObservedDay(date,8),archiveDay);
   await ready(mode);
   assert.ok(await page.evaluate(date=>selectedObservedDate===date&&currentHourIndex===8&&currentSeriesHours.length>9&&
    currentSeriesHours.slice(7,10).every(entry=>Number.isFinite(getStageValue(entry))),archiveDay));
  }
  for(const[overlay,control]of[['depth','#depthModeBtn'],['dynamic','#dynamicModeBtn']]){
   await page.locator(control).click();await ready(mode);
   assert.equal((await snapshot()).overlay,overlay);
   for(const[key,bearing]of[['ArrowRight',270],['ArrowLeft',90],['ArrowUp',180],['ArrowDown',0]]){
    await page.locator('.nw-direction-wheel').focus();const before=await snapshot();
    assert.equal(before.focusIsCompass,true,'The actual compass must own the native arrow key');
    result.lastNativeAttempt={mode,overlay,key,before};
    await page.keyboard.press(key);
    await page.waitForFunction(bearing=>{const state=window.NORTH_WILDWOOD_3D.state();return(state.ready&&
     Math.abs(((state.bearing%360)+360)%360-bearing)<.01)||(document.body.dataset.map3d==='fallback'&&
      document.querySelector('.nw-simple-view')?.getAttribute('aria-busy')!=='true');},bearing,{timeout:30000});
    await ready(mode);const after=await snapshot();
    assert.equal(after.time,before.time,`${mode}/${overlay}/${key}: compass must retain flood time`);
    assert.equal(after.index,before.index);assert.equal(after.stage,before.stage);assert.equal(after.focusIsCompass,true);
    if(after.camera.ready){
     assert.ok(Math.abs(((after.camera.bearing%360)+360)%360-bearing)<.01,'A healthy 3D renderer must apply the exact compass bearing');
    }else{
     // Windows headless Firefox can expose WebGL2 while rejecting MapLibre's
     // context. Exercise every key against its real, working 2D fallback too.
     assert.equal(after.graphics,'fallback');assert.equal(after.view,'2d');assert.equal(after.viewBusy,false);
     assert.equal(after.leafletRetained,true);assert.equal(after.leafletVisible,true);assert.equal(after.floodImageVisible,true);
    }
    result.states.push({mode,overlay,key,before,after});
   }
  }
 }
 assert.equal(result.states.length,24,'Every compass key/mode/overlay combination must run');
 result.checks.push('All four compass arrow keys preserve flood time/stage in Forecast, Past and Modeled Floods with both overlays');
 await page.locator('#observedDataBtn').click();await ready('observed');
 // Use real archived readings. The wall-clock day can still be missing the next hour.
 await page.evaluate(date=>loadObservedDay(date),archiveDay);
 await ready('observed');
 assert.equal(await page.evaluate(()=>selectedObservedDate),archiveDay);
 assert.ok(await page.evaluate(()=>currentSeriesHours.slice(0,3).every(entry=>Number.isFinite(getStageValue(entry)))),
  'The three observed frames used for the keyboard checks must contain actual water levels');
 const slider=page.locator('#hourSlider');await slider.focus();await page.keyboard.press('Home');
 await page.waitForFunction(()=>currentHourIndex===0&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,{},{timeout:60000});
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>currentHourIndex===1&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,{},{timeout:60000});
 result.checks.push('The actual timeline slider still handles ArrowRight exactly once');
 // Exercise a native <dialog> without an explicit role. Opening a point
 // reading must isolate the map shortcuts until the dialog closes.
 await page.evaluate(()=>{
  const popup=openPersistentFloodPopup(map.getCenter(),buildDepthQueryPopupHtml(1.25),300);
  popup.getElement().querySelector('.point-forecast-action').click();
 });
 const scene=page.getByRole('dialog',{name:'Visualize this flood'});
 await scene.locator('.point-scene').waitFor();
 assert.ok(await scene.getByRole('button',{name:'Close visualization'}).evaluate(b=>b===document.activeElement));
 const timeBefore=await page.evaluate(()=>[lastRenderToken,currentHourIndex,currentFloodLayer._floodmapperFrame.entry.timeUtc]);
 for(const key of ['ArrowLeft','ArrowRight']){
  await page.keyboard.press(key);
  await ready('observed');
  assert.deepEqual(await page.evaluate(()=>[lastRenderToken,currentHourIndex,currentFloodLayer._floodmapperFrame.entry.timeUtc]),
   timeBefore,'Arrow keys in the depth visualization must leave the Past map alone');
 }
 await page.keyboard.press('Escape');
 await scene.waitFor({state:'hidden'});
 await page.evaluate(()=>{persistentFloodPopup?.remove();});
 result.checks.push('Reanalysis keeps its selected time through both arrow keys and closes with Escape');
 await page.evaluate(()=>document.activeElement.blur());
 assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>currentHourIndex===2&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,{},{timeout:60000});
 await page.keyboard.press('ArrowLeft');
 await page.waitForFunction(()=>currentHourIndex===1&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,{},{timeout:60000});
 result.checks.push('Unhandled document ArrowRight/ArrowLeft retain ordinary Past timeline navigation');
 const wheelReceived=await page.evaluate(()=>{
  const dock=document.getElementById('timelineDock');
  const wheel=options=>dock.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,...options}));
  return {horizontal:wheel({deltaX:100,deltaY:1}), zoom:wheel({deltaY:100,ctrlKey:true}), vertical:wheel({deltaY:100})};
 });
 assert.deepEqual(wheelReceived,{horizontal:true,zoom:true,vertical:false});
 await page.waitForFunction(()=>currentHourIndex===2&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,{},{timeout:60000});
 result.checks.push('Horizontal scrolling and trackpad zoom pass through the Past timeline while a vertical wheel advances one frame');
 result.rendererCoverage={threeDimensionalCases:result.states.filter(row=>row.after.camera.ready).length,
  twoDimensionalFallbackCases:result.states.filter(row=>row.after.graphics==='fallback').length};
 result.cameraAssertionScope='Exact bearing is required for every healthy 3D case; fallback cases require a visible retained 2D flood map and nonbusy view control.';
 delete result.lastNativeAttempt;
 assert.deepEqual(result.errors,[]);
 await page.screenshot({path:path.join(out,`${name}-consumed-navigation.png`)});
 console.log(JSON.stringify({browser:name,version:result.version,checks:result.checks,compassCases:result.states.length,rendererCoverage:result.rendererCoverage,errors:result.errors},null,2));
}catch(error){result.failure=error.stack;result.failureState=await snapshot().catch(()=>null);throw error;}
finally{await browser.close();fs.writeFileSync(path.join(out,`${name}-consumed-navigation.json`),JSON.stringify(result,null,2)+'\n');}
