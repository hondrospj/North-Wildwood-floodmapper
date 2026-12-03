import { ensureMultiHourTimeline } from './helpers/north_wildwood_timeline_browser.mjs';
// Full-app tests for the eight September 21 audit findings. No flood-data mocks.
// Run with the same NWW_TEST_URL / PLAYWRIGHT_MODULE / CHROME_PATH as the layout suite.
import assert from 'node:assert/strict';
import { changeMapView } from './browser_map_view.mjs';
import fs from 'node:fs';
import { revealExportControl } from './browser_export_review.mjs';
import { launchAuditBrowser } from './browser_engine.mjs';
const browser = await launchAuditBrowser();
const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true,acceptDownloads:true});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('crash',()=>console.error('Browser page crashed'));
const parcel=JSON.parse(fs.readFileSync(new URL('../assets/parcel-history-v2/NorthWildwoodParcels.geojson',import.meta.url))).features[0];
let checks=0;
function check(value,message){assert.ok(value,message);checks++;}
async function reachable(selector){return page.locator(selector).evaluate(element=>{const rect=element.getBoundingClientRect();const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);return hit===element||element.contains(hit);});}
async function checkReachable(selector,message){
  const accessible=await reachable(selector);
  if(!accessible) console.error('Hit-test diagnostics',JSON.stringify(await page.locator(selector).evaluate(element=>{
    const rect=node=>node?Object.fromEntries(['x','y','width','height','top','right','bottom','left'].map(key=>[key,node.getBoundingClientRect()[key]])):null;
    const name=node=>node?`${node.tagName}#${node.id}.${String(node.className)}`:null;
    const box=element.getBoundingClientRect(),popup=element.closest('.nw-mobile-popup'),content=popup?.querySelector('.maplibregl-popup-content');
    return{button:rect(element),popup:rect(popup),content:rect(content),scrollTop:content?.scrollTop,activeElement:name(document.activeElement),hits:document.elementsFromPoint(box.x+box.width/2,box.y+box.height/2).map(name),viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},body:document.body.className,currentHourIndex,floodFrameState,pendingTimelineSelection,requestedTimelineSelection};
  })));
  check(accessible,message);
}
try{
  await page.goto(process.env.NWW_TEST_URL||'http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.body.classList.contains('nw-app-ready'),{},{timeout:120000});
  await page.evaluate(()=>warmBackgroundData());
  const data=await page.evaluate(async()=>{
    async function inspect(date){
      await ensureObservedArchiveForDate(date);
      const day=getObservedDayRecord(date),series=buildObservedCanonicalSeries(day,date);
      const source=getObservedSourceHoursForDay(day),finite=series.filter(entry=>Number.isFinite(getStageValue(entry)));
      const peak=source.filter(entry=>Number.isFinite(getStageValue(entry))).sort((a,b)=>getStageValue(b)-getStageValue(a))[0];
      const daily=buildObservedDailyMaximumSeries(date.slice(0,7)).find(entry=>entry.observedDate===date);
      return{date,classification:day.classification,calendar:day.peakNAVD88,source:day.pipelineSource,peak:Math.max(...finite.map(getStageValue)),rawPeak:peak&&getStageValue(peak),rawTime:peak?.displayTimeEST,dailyPeak:daily&&getStageValue(daily),dailyTime:daily?.displayTimeEST,slots:series.map(entry=>[entryTimeMs(entry),getStageValue(entry)])};
    }
    const first=await inspect('2026-08-31');
    const august10=await inspect('2026-08-10');
    const august13=await inspect('2026-08-13');
    const second=await inspect('2026-08-31');
    const historic=await inspect('1962-03-06');
    const crest=await inspect('1998-02-05');
    const third=await inspect('2026-08-31');
    let badCadenceRejected=false;
    try{addArchiveShardDays({source:'lewes',intervalMinutes:15,days:[]},'lewes');}catch{badCadenceRejected=true;}
    const missingDay={date:'2008-01-01',peakNAVD88:4.1,pipelineSource:'N',isLewesSurrogate:true};
    const missing=buildObservedCanonicalSeries(missingDay,missingDay.date);
    const sampled=sampleCanonicalHydraulicSeries(missing,60);
    return{first,august10,august13,second,third,historic,crest,badCadenceRejected,missing,sampled,missingLabel:formatSnapshotTime(sampled[0]),missingExport:getExportFrameDateTimeText(sampled[0]),nullSurrogate:decodeSurrogateHundredths(null),cacheIsolated:lewesHourlyDaysByDate.has('1962-03-06')&&!observed15MinuteDaysByDate.has('1962-03-06')};
  });
  check(JSON.stringify(data.first.slots)===JSON.stringify(data.second.slots)&&JSON.stringify(data.second.slots)===JSON.stringify(data.third.slots),'Date navigation changes playback');
  check(data.august10.classification==='minor'&&data.august10.calendar===3.37,'August 10 calendar is not reconciled with primary USGS');
  for(const item of [data.first,data.august10,data.august13]){
    check(item.source==='U',`${item.date}: primary USGS is not selected`);
    check(Math.abs(item.calendar-item.peak)<0.011,`${item.date}: calendar/replay peak mismatch`);
    check(item.dailyPeak===item.peak,`${item.date}: daily/replay peak mismatch`);
  }
  check(Math.abs(data.historic.rawPeak-data.historic.dailyPeak)<1e-9,'Hourly bias correction differs in Daily Max');
  check(data.historic.rawTime===data.historic.dailyTime,'Hourly peak time differs in Daily Max');
  check(data.historic.dailyTime==='1962-03-06T21:00','Historical peak has the wrong time');
  check(data.crest.slots.length>1&&Math.abs(data.crest.peak-data.crest.calendar)<0.011&&data.crest.peak===data.crest.dailyPeak,'Official pre-2007 crest lost its replay or disagrees across entry points');
  check(data.badCadenceRejected&&data.cacheIsolated,'Sources/cadences can contaminate each other');
  check(data.missing.length===1&&data.sampled.length===1&&data.sampled[0].isDailyPeakOnly,'Missing hourly data is presented as a full replay');
  check(!data.sampled[0].displayTimeEST&&data.sampled[0].observationInterval==='daily','Daily-only peak has an invented observation time');
  check(/unknown/i.test(data.missingLabel)&&/unknown/i.test(data.missingExport),'Daily-only labels hide unknown peak time');
  check(data.nullSurrogate===null,'Missing NOAA level became a real water level');
  console.log('Historical source, cadence, daily peak, and navigation-order checks passed');

  await changeMapView(page);
  await page.waitForFunction(()=>document.body.classList.contains('map-3d-ready'),{},{timeout:90000});
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(1000);
  const slider=await ensureMultiHourTimeline(page,day=>day.tap());
  await page.evaluate(feature=>{openParcelFloodPrompt(feature,map.getCenter());},parcel);
  await checkReachable('.nw-mobile-popup .maplibregl-popup-close-button','Popup close inaccessible when opened');
  const { beforeIndex, targetIndex, key } = await slider.evaluate(range => {
    const beforeIndex = range.valueAsNumber;
    const toStart = beforeIndex === Number(range.max);
    return { beforeIndex, targetIndex: Number(toStart ? range.min : range.max), key: toStart ? 'Home' : 'End' };
  });
  check(targetIndex !== beforeIndex, 'The popup refresh must move to a different timeline reading');
  await slider.focus();await page.keyboard.press(key);
  await page.waitForFunction(target=>currentHourIndex===target&&floodFrameState==='ready'&&!pendingTimelineSelection&&!requestedTimelineSelection,targetIndex,{timeout:90000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const popup=await page.evaluate(feature=>({actual:document.querySelector('.nw-mobile-popup .house-alert-popup').textContent,expected:new DOMParser().parseFromString(buildHouseAlertPopup(feature),'text/html').querySelector('.house-alert-popup').textContent}),parcel);
  check(popup.actual===popup.expected,'Building reading did not refresh with the timeline');
  await checkReachable('.nw-mobile-popup .maplibregl-popup-close-button','Popup close inaccessible after timeline change');
  await page.locator('.nw-mobile-popup .maplibregl-popup-close-button').tap();
  check(await page.locator('.nw-mobile-popup').count()===0,'Popup close does not dismiss the popup');

  await page.locator('#mobileControlsToggle').tap();
  await page.locator('#dataSourceHelpBtn').tap();
  for(const key of ['Tab','Tab','Shift+Tab']){
    await page.keyboard.press(key);
    check(await page.evaluate(()=>!!document.activeElement.closest('#infoModal')),'Focus escaped help dialog');
  }
  check(await page.evaluate(()=>document.getElementById('hourSlider').closest('[inert]')!==null),'Modal background remains keyboard-active');
  await page.locator('#infoModalCloseBtn').tap();
  await page.waitForTimeout(100);
  check(await page.evaluate(()=>document.activeElement.id==='dataSourceHelpBtn'),'Help focus not restored to opener');
  check(await page.evaluate(()=>!!document.getElementById('hourSlider').closest('[inert]')),'Open drawer left the map keyboard-active');
  await page.getByRole('tab',{name:'Tools',exact:true}).click();

  // Deterministic provider fixtures; real form, normalization, parcel matching,
  // marker renderer, drawer and popup paths are exercised without rate limits.
  const lat=Number(parcel.properties.centroidLat||parcel.properties.analysisLat),lon=Number(parcel.properties.centroidLon||parcel.properties.analysisLon);
  await page.route('https://geocode.arcgis.com/**',route=>route.fulfill({json:{candidates:[{address:'1601 Ocean Avenue, North Wildwood, NJ',score:100,location:{x:lon,y:lat},attributes:{Match_addr:'1601 Ocean Avenue, North Wildwood, NJ',Addr_type:'PointAddress'}}]}}));
  await page.route('https://nominatim.openstreetmap.org/**',route=>route.fulfill({json:[]}));
  await page.locator('#townAddressInput').fill('1601 Ocean Avenue');
  await page.locator('#townAddressSearchBtn').tap();
  const addressStatus=page.locator('#townAddressStatus:is(.success,.error)');
  await addressStatus.waitFor({state:'attached',timeout:30000});
  check((await addressStatus.textContent()).startsWith('Building flood profile found:'),'Address fixture did not match its parcel');
  check(!await page.locator('body').evaluate(element=>element.classList.contains('mobile-controls-open')),'Address result leaves drawer open');
  check(await page.locator('#map3d .nw-address-marker').count()===1,'Address marker missing on visible renderer');
  await page.locator('.nw-mobile-popup .maplibregl-popup-close-button').tap();
  await page.evaluate(()=>clearTownAddressLookup());
  check(await page.locator('.nw-address-marker').count()===0,'Clear leaves visible address marker behind');

  await page.setViewportSize({width:1024,height:768});
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(900);
  // Set the known town-wide camera after the resize and address-search motion
  // settle, so a delayed view synchronization cannot restore the prior zoom.
  await page.evaluate(() => {
    map.stop();
    const active = window.NORTH_WILDWOOD_3D.getMap();
    active.stop();
    active.jumpTo({ center: [-74.7999, 39.0069], zoom: 13, bearing: 0, pitch: 0 });
  });
  const bounds=await page.evaluate(()=>({active:getActiveMapBounds().toBBoxString(),visible:window.NORTH_WILDWOOD_3D.getMap().getBounds().toArray(),zoom:window.NORTH_WILDWOOD_3D.getMap().getZoom(),legacy:map.getSize()}));
  console.log('Current View input bounds',JSON.stringify(bounds));
  check(Math.abs(bounds.zoom-13)<1e-9,'Export test camera was changed by a preceding interaction');
  const actualBounds=bounds.active.split(',').map(Number),expectedBounds=bounds.visible.flat();
  check(actualBounds.every((value,index)=>Number.isFinite(value)&&Math.abs(value-expectedBounds[index])<1e-9),'Active bounds differ from the visible renderer');
  await page.locator('#mobileControlsToggle').tap();
  await page.getByRole('tab',{name:'Tools',exact:true}).click();
  await page.locator('#openDownloadModalBtn').tap();
  await page.locator('#exportFormatPngBtn').tap();
  await revealExportControl(page, '#exportExtentCurrentBtn', { touch: true });
  await page.locator('#exportExtentCurrentBtn').tap();
  check(await page.locator('#downloadAspectSelect').inputValue()==='viewport','Current View test must retain the Map view aspect');
  const requestedExportBounds=await page.evaluate(()=>getActiveMapBounds().toBBoxString());
  const downloadPromise=page.waitForEvent('download',{timeout:120000});
  await page.locator('#downloadBtn').tap();
  const download=await downloadPromise;
  check(await download.failure()===null,'PNG export failed');
  const legend=await page.locator('.export-depth-key-ends').evaluate(element=>{
    const boxes=[...element.children].map(child=>{const r=child.getBoundingClientRect();return{left:r.left,right:r.right};});
    return{labels:[...element.children].map(child=>child.textContent),overlap:boxes.some((box,index)=>index>0&&box.left<boxes[index-1].right+1)};
  });
  check(!legend.overlap,'Downloaded depth-key labels overlap: '+JSON.stringify(legend));
  const framing=await page.evaluate(requested=>{
    const [west,south,east,north]=requested.split(',').map(Number);
    const origin=exportMap.getPixelOrigin();
    return{requested,visible:getActiveMapBounds().toBBoxString(),exported:exportMap.getBounds().toBBoxString(),zoom:exportMap.getZoom(),size:exportMap.getSize(),aspect:getExportAspectConfig(),corners:{northWest:exportMap.project([north,west]).subtract(origin),southEast:exportMap.project([south,east]).subtract(origin)}};
  },requestedExportBounds);
  console.log('Current View output bounds',JSON.stringify(framing));
  // Map view fills the map rectangle. Its integer dimensions and Leaflet's
  // rounded pixel origin can shift an edge by up to 1.5 output pixels. Check
  // every edge in output pixels, bounding both cropping AND extra margin.
  const edges=[framing.corners.northWest.x,framing.corners.northWest.y,framing.corners.southEast.x-framing.size.x,framing.corners.southEast.y-framing.size.y];
  check(edges.every(value=>Number.isFinite(value)&&Math.abs(value)<=1.5),'Export differs from the requested geographic bounds by more than pixel rounding: '+JSON.stringify(framing));
  check(framing.zoom<19,'Current View export zoomed into a zero-area hidden map: '+JSON.stringify(framing));
  if(process.env.NWW_SCREENSHOT_DIR){fs.mkdirSync(process.env.NWW_SCREENSHOT_DIR,{recursive:true});await download.saveAs(`${process.env.NWW_SCREENSHOT_DIR}/fixed-current-view.png`);await page.screenshot({path:`${process.env.NWW_SCREENSHOT_DIR}/fixed-mobile.png`});}
  // Exercise the real export CSS cascade, including !important cascade layers.
  // Geometry-only unit checks cannot detect live-pane rules shrinking this key.
  const stageKey=await page.evaluate(()=>{
    const dock=document.getElementById('exportLegendDock');
    const original={mode:currentOverlayMode,aspect:getDownloadAspectValue(),html:dock.innerHTML,legendMode:dock.dataset.exportLegendMode};
    const rect=element=>{const box=element.getBoundingClientRect();return{left:box.left,right:box.right,top:box.top,bottom:box.bottom,height:box.height};};
    try{
      currentOverlayMode='dynamic';
      applyExportStageAspect('9:16');
      updateExportLegend();
      const scale=dock.querySelector('.stage-legend-scale');
      const green=dock.querySelector('.stage-legend-green'),bands=dock.querySelector('.stage-legend-gradient');
      const vars=getComputedStyle(document.getElementById('exportStageFrame'));
      const expected=document.createElement('div');
      expected.style.backgroundImage='linear-gradient(90deg,#f4a742 0%,#f4a742 33.333333%,#e74c3c 33.333333%,#e74c3c 66.666667%,#7d3c98 66.666667%,#7d3c98 100%)';
      const text=[...dock.querySelectorAll('strong,.stage-legend-uncertainty>span,.stage-legend-labels>span')].map(element=>{
        const range=document.createRange();range.selectNodeContents(element);
        return{label:element.textContent,box:rect(range)};
      });
      return{box:rect(dock),scale:rect(scale),text,font:parseFloat(getComputedStyle(scale).fontSize),
        labelSize:parseFloat(vars.getPropertyValue('--export-key-label')),barSize:parseFloat(vars.getPropertyValue('--export-key-bar')),
        bars:[rect(green).height,rect(bands).height],green:getComputedStyle(green).backgroundColor,
        gradient:getComputedStyle(bands).backgroundImage,expectedGradient:expected.style.backgroundImage};
    }finally{
      currentOverlayMode=original.mode;
      applyExportStageAspect(original.aspect);
      dock.innerHTML=original.html;
      dock.dataset.exportLegendMode=original.legendMode;
    }
  });
  check(stageKey.font===stageKey.labelSize,'Flood Stages export font is overridden by live-pane CSS: '+JSON.stringify(stageKey));
  check(stageKey.bars.every(height=>Math.abs(height-stageKey.barSize)<0.1),'Flood Stages export bars ignore the export sizing: '+JSON.stringify(stageKey));
  const insideKey=box=>box.left>=stageKey.box.left-0.5&&box.right<=stageKey.box.right+0.5&&box.top>=stageKey.box.top-0.5&&box.bottom<=stageKey.box.bottom+0.5;
  check(insideKey(stageKey.scale)&&stageKey.text.every(item=>insideKey(item.box)),'Flood Stages export scale or text is clipped by the key box: '+JSON.stringify(stageKey));
  // WebKit serializes percentage stops through float32. Compare that tiny
  // rounding difference while requiring exact colors and duplicate hard stops.
  const gradientStops=gradient=>[...gradient.matchAll(/([\d.]+)%/g)].map(match=>Number(match[1]));
  const stops=gradientStops(stageKey.gradient),expectedStops=gradientStops(stageKey.expectedGradient);
  const sameColors=stageKey.gradient.replace(/[\d.]+%/g,'%')===stageKey.expectedGradient.replace(/[\d.]+%/g,'%');
  const sameStops=stops.length===6&&stops.length===expectedStops.length&&stops.every((stop,index)=>Math.abs(stop-expectedStops[index])<0.00001);
  check(stageKey.green==='rgb(99, 212, 113)'&&sameColors&&sameStops&&stops[1]===stops[2]&&stops[3]===stops[4],'Flood Stages export lost its uncertainty color or hard stage bands: '+JSON.stringify(stageKey));
  await page.evaluate(()=>setDownloadModalOpen(false));
  await page.evaluate(()=>loadObservedDay('2008-02-12'));
  const dailyOnly=await page.evaluate(()=>{
    const range={startMs:entryTimeMs(currentSeriesHours[0]),endMs:entryTimeMs(currentSeriesHours[0])};
    return{count:currentSeriesHours.length,entry:currentSeriesHours[0],label:document.getElementById('timeText').textContent,bubble:document.getElementById('timelineBubble').textContent,exportFrames:buildExportRangeFrameItems(currentSeriesHours,range,'15min').map(item=>item.entry),loaded:observedArchiveLoadedYears.has('lewes:2008')};
  });
  check(dailyOnly.count===1&&dailyOnly.entry.isDailyPeakOnly,'Actual uncovered date does not remain daily-only');
  check(/unknown/i.test(dailyOnly.label)&&/daily peak only/i.test(dailyOnly.bubble),'Actual uncovered date hides its missing peak time');
  check(!dailyOnly.loaded,'Uncovered NOAA year was marked loaded');
  check(dailyOnly.exportFrames.length===1&&dailyOnly.exportFrames[0].observationInterval==='daily','Quarter-hour export relabeled a daily-only peak');
  check(!errors.length,'Uncaught browser errors: '+errors.join('; '));
  console.log(JSON.stringify({checks,historical:{...data.historic,slots:undefined},export:framing,errors},null,2));
}finally{await browser.close();}
