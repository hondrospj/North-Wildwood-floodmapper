import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  await page.clock.setFixedTime(new Date("2026-12-03T11:00:00Z"));
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(5000);
  await page.setContent(`<main id="app">
    <button type="button" data-location="0">First property</button>
    <button type="button" data-location="1">Second property</button>
    <div class="leaflet-popup"><a class="leaflet-popup-close-button" aria-label="Close map popup">×</a><section class="building-info-card"><h3>10 Example St</h3>
      <button class="point-forecast-action">Visualize this flood</button></section></div></main>`);
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/modal-focus.js",import.meta.url))});
  for (const sheet of ["style-053.css", "style-070.css"]) {
    await page.addStyleTag({path:fileURLToPath(new URL("./app/styles/" + sheet,import.meta.url))});
  }
  await page.evaluate(() => {
    document.body.setAttribute("data-shorelysafe-ui", "north-wildwood");
    const start = Date.UTC(2026,11,3,12);
    const properties = [
      {address:"10 Example St",lat:39.001,lng:-74.801},
      {address:"312 St Demetrios Ave",lat:39.002,lng:-74.802}
    ];
    let property = properties[0];
    for (const button of document.querySelectorAll("button[data-location]")) {
      button.addEventListener("click", () => {
        property = properties[Number(button.dataset.location)];
        document.querySelector(".building-info-card h3").textContent = property.address;
      });
    }
    const forecastEntries = [0,15,30,45,75,90].map((v,i)=>({
      time:start+v*60000, value:[0,1,0.8,null,0.5,0][i], navd88StageFt:[2.25,4.25,5.25,null,3.25,3.25][i], timelineIntervalMinutes:15
    }));
    Object.assign(window, {
      persistentFloodPopup:{ getLatLng:()=>property, getElement:()=>document.querySelector(".leaflet-popup") },
      currentFloodLayer:{_floodmapperFrame:{dataMode:"forecast",entry:forecastEntries[1],series:forecastEntries}},
      currentDataMode:"forecast",currentHourIndex:1,currentSeriesHours:forecastEntries,currentRawSeriesHours:forecastEntries,
      selectedObservedDate:"2026-11-01",surrogateStationId:()=>"8557380",getStageValue:entry=>entry.navd88StageFt ?? entry.value,
      getDatumLabel:()=>"MLLW", convertStageForDisplay:v=>v+2.75,
      getCurrentFloodThresholdsForDatum:()=>({minor:6,moderate:7,major:8}),
      classifyFloodStageForDisplay:v=>v>=5.25?"major":v>=4.25?"moderate":v>=3.25?"minor":"none",
      currentForecastScenario:"mean", forecastData:{},
      getForecastFreshness:()=>({state:null}), getForecastScenarioHours:()=>[{},{}],
      isV41Forecast:()=>true, formatWaterDepth: v=>v.toFixed(2)+" ft",
      formatSelectedObservedDate:date=>date,
      formatFixedESTFromUtc:t=>"Dec 3, 7:" + new Date(t).getUTCMinutes().toString().padStart(2,"0") + " AM EST",
      buildForecastCanonicalSeries:()=>forecastEntries,
      entryTimeMs:entry=>entry.time,
      sampleDepthModel:(lat,lng,exact)=>{if(lat!==property.lat || lng!==property.lng || exact!==true) throw Error("Wrong sampling location");return {};},
      prepareStreetRetentionSample:async()=>{}, getPointDepthForHydraulicEntry:(_sample,entry)=>entry.value
    });
  });
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/point-depth-forecast.js",import.meta.url))});
  const open = () => page.locator("#app").getByRole("button",{name:"Visualize this flood"}).click();
  const close = () => page.getByRole("dialog").getByRole("button",{name:/close (forecast|chart)/i}).click();
  await open();
  const dialog = page.getByRole("dialog",{name:"Visualize this flood"});
  await dialog.locator(".point-forecast-plot svg").waitFor();
  assert.doesNotMatch(await dialog.textContent(), /10 Example St|39\.001|-74\.801|Mean|Likely/i);
  assert.equal(await dialog.locator("small").count(), 0);
  const closeStyle = selector => page.locator(selector).evaluate(button => {
    const frame = getComputedStyle(button);
    const stroke = getComputedStyle(button, "::before");
    return [frame.width, frame.height, frame.borderRadius, frame.backgroundColor,
      stroke.width, stroke.height, stroke.backgroundColor, stroke.transform];
  });
  async function expectSharedCloseStyle() {
    assert.deepEqual(await closeStyle(".point-forecast-dialog .centered-close-control"),
      await closeStyle(".leaflet-popup-close-button"), "Use the same X, shell and sizing as the map popup");
  }
  await expectSharedCloseStyle();
  assert.equal(await dialog.locator("header time span").textContent(), "7:15 AM EST");
  assert.equal(await dialog.locator("header time span").evaluate(el=>getComputedStyle(el).display), "inline", "Keep the short forecast timestamp on one line at phone width");
  assert.ok(await dialog.locator("header time").evaluate(el=>el.clientWidth>=el.scrollWidth && el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight)+1));
  assert.ok(await dialog.locator("header time").evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=20));
  const stageChart = dialog.getByRole("button",{name:"Town stage"});
  const depthChart = dialog.getByRole("button",{name:"Local depth"});
  const peakControl = dialog.getByRole("button",{name:"Show peak"});
  const townPeak = dialog.getByRole("button",{name:"Town peak"});
  const slider = dialog.getByRole("slider");
  const peakTime = dialog.locator(".point-peak-time");
  const peakDepth = dialog.locator(".point-peak-depth");
  const peakNote = dialog.locator(".point-peak-note");
  const band = dialog.locator(".point-band");
  const line = dialog.locator(".point-waterline");
  const durations = () => dialog.locator(".point-duration b").allTextContents();
  const heading = dialog.locator(".point-duration-heading");
  assert.equal(await dialog.locator(".point-scene .point-car").isVisible(),true);
  assert.equal(await dialog.locator(".point-scene .point-person").isVisible(),true);
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T12:15:00.000Z");
  assert.equal(await peakDepth.textContent(),"1.00 ft");
  assert.equal(await peakNote.textContent(),"Gaps in forecast");
  assert.equal(await depthChart.getAttribute("aria-pressed"),"true","Open on this location");
  assert.equal(await stageChart.getAttribute("aria-pressed"),"false");
  assert.match(await heading.textContent(), /Time wet here by town stage/);
  assert.deepEqual(await durations(),["0.3 h","0.3 h","0 h"],
    "Intersect stage crossings with wet half-intervals at the clicked location");
  assert.equal(await dialog.locator(".point-wet-strip").count(),3);
  assert.equal(await dialog.locator("header time").getAttribute("datetime"),"2026-12-03T12:15:00.000Z");
  await stageChart.click();
  assert.equal(await stageChart.getAttribute("aria-pressed"),"true");
  assert.equal(await band.textContent(),"Moderate");
  assert.equal(await dialog.locator(".point-level").textContent(),"7.00 ft MLLW");
  assert.equal(await line.getAttribute("y1"),"100","One foot is one sixth of the figure");
  assert.deepEqual(await dialog.locator(".point-duration b").allTextContents(),["0.4 h","0.3 h","0 h"],
    "Split at actual threshold crossings, omitting gaps and isolated instants");
  assert.match(await dialog.locator(".point-duration-heading").textContent(), /Gaps excluded/);
  await townPeak.click();
  assert.equal(await band.textContent(),"Major");
  assert.equal(await dialog.locator("strong").textContent(),"0.80 ft");
  await depthChart.click();
  assert.equal(await band.textContent(),"Major","Switching charts retains the time");
  assert.deepEqual(await durations(),["0.3 h","0.3 h","0 h"],"Switching back restores point totals");
  assert.equal(await depthChart.getAttribute("aria-pressed"),"true");
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T12:30:00.000Z",
    "A later selection excludes the earlier, higher reading at this point");
  assert.equal(await peakDepth.textContent(),"0.80 ft");
  assert.equal(await dialog.locator(".point-peak").isDisabled(),true);
  await slider.press("Home");
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T12:15:00.000Z");
  await peakControl.click();
  assert.equal(await band.textContent(),"Moderate","Local depth peaks at a different time");
  assert.equal(await line.getAttribute("y1"),"100");
  await dialog.getByRole("button",{name:"Go back"}).click();
  assert.equal(await dialog.locator("header time").getAttribute("datetime"),"2026-12-03T12:00:00.000Z");
  await peakControl.click();
  assert.match(await dialog.locator(".point-forecast-line").getAttribute("d"), /C/, "Smooth contiguous depth without joining across missing observations");
  assert.equal((await dialog.locator(".point-forecast-line").getAttribute("d")).match(/M/g).length, 2, "Do not draw across missing samples");
  assert.match(await slider.getAttribute("aria-valuetext"), /1.00 ft/);
  assert.equal(await dialog.locator("header time").getAttribute("datetime"), "2026-12-03T12:15:00.000Z",
    "Open on the forecast time actually displayed on the map");
  const plotBox = await dialog.locator(".point-forecast-plot svg").boundingBox();
  await page.mouse.click(plotBox.x + plotBox.width - 11, plotBox.y + 80);
  assert.match(await slider.getAttribute("aria-valuetext"), /0.00 ft/);
  const stableBox = await dialog.boundingBox();
  await slider.focus();
  await slider.press("Home");
  assert.equal(await band.textContent(),"Below minor");
  assert.deepEqual(await dialog.boundingBox(), stableBox, "The longest stage label must not shift the chart");
  await slider.press("ArrowRight");
  assert.match(await slider.getAttribute("aria-valuetext"), /1.00 ft/);
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  assert.match(await slider.getAttribute("aria-valuetext"), /Unavailable/);
  assert.equal(await band.textContent(),"Unavailable");
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T13:15:00.000Z");
  assert.equal(await peakNote.textContent(),"Gaps in forecast");
  assert.equal(await dialog.locator(".point-depth-scale").isVisible(),false,"Missing is not zero");
  assert.equal(await dialog.locator(".point-forecast-marker").isVisible(),false);
  assert.deepEqual(await dialog.boundingBox(), stableBox, "Scrubbing keeps the dialog still");
  const box=await dialog.boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=320 && box.y>=0 && box.y+box.height<=568);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator("button.point-forecast-action").evaluate(el=>document.activeElement===el),true);

  // A tap in WebKit can activate a button without giving it focus.
  const forecastAction = page.locator("button.point-forecast-action");
  await page.getByRole("button",{name:"First property"}).focus();
  await forecastAction.evaluate(el => el.click());
  await close();
  await dialog.waitFor({state:"hidden"});
  assert.ok(await forecastAction.evaluate(el => document.activeElement === el),
    "Return focus to the forecast button even after an unfocused activation");

  const selectWithPointer = async name => {
    assert.equal(await page.locator("#app").evaluate(el=>el.inert),false,"Closing the chart must release the map");
    await page.getByRole("button",{name}).click();
    await open();
  };
  await page.evaluate(()=>{window.getPointDepthForHydraulicEntry=()=>0;});
  await page.setViewportSize({width:1280,height:800});
  await selectWithPointer("Second property");
  assert.equal(await dialog.locator("strong").textContent(),"0.00 ft");
  assert.equal(await line.getAttribute("opacity"),"0","Dry selected property");
  assert.equal(await band.textContent(),"Moderate","A dry property can coincide with moderate town flooding");
  assert.deepEqual(await durations(),["0 h","0 h","0 h"],"Do not copy the town durations to a dry property");
  assert.equal(await dialog.locator(".point-wet-strip").count(),0);
  await stageChart.click();
  assert.deepEqual(await durations(),["0.4 h","0.3 h","0 h"]);
  await depthChart.click();
  assert.ok(await dialog.locator("header time").evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=24));
  const desktopBox = await dialog.boundingBox();
  const desktopPlot = await dialog.locator(".point-forecast-plot svg").boundingBox();
  assert.ok(desktopBox.width >= 1000 && desktopPlot.width >= 900, "Make room for a substantially wider chart on desktop");
  await expectSharedCloseStyle();
  const desktopTime = await dialog.locator("header time").getAttribute("datetime");
  await slider.focus();
  await page.setViewportSize({width:568,height:320});
  await page.waitForFunction(() => document.querySelector(".point-forecast-plot svg").viewBox.baseVal.height < 146);
  assert.equal(await dialog.locator("header time").getAttribute("datetime"), desktopTime);
  assert.ok(await slider.evaluate(el=>el===document.activeElement));
  assert.ok((await dialog.locator(".point-forecast-plot svg").boundingBox()).width >= 500, "Use the room available across landscape screens");
  const landscapeBox = await dialog.boundingBox();
  assert.ok(landscapeBox.x >= 0 && landscapeBox.x + landscapeBox.width <= 568 &&
    landscapeBox.y >= 0 && landscapeBox.y + landscapeBox.height <= 320);
  assert.ok(await dialog.getByRole("slider").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=async()=>null;});
  await selectWithPointer("First property");
  assert.match(await dialog.textContent(), /outside modeled coverage/i);
  assert.deepEqual(await durations(),["—","—","—"],"No point coverage is not dry");
  assert.equal(await dialog.locator(".point-forecast-plot svg").count(),0,"No automatic fallback to the town graph");
  await stageChart.click();
  assert.equal(await dialog.locator(".point-forecast-plot svg").count(),1,"Keep the town outlook when local coverage ends");
  assert.equal(await depthChart.isDisabled(),true);
  assert.equal(await band.textContent(),"Moderate");
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=()=>new Promise(resolve=>{window.finishOldPoint=resolve;});});
  await open();
  assert.deepEqual(await durations(),["—","—","—"],"No false zeroes while depth loads");
  assert.equal(await dialog.locator(".point-forecast-plot svg").count(),0);
  await stageChart.click();
  await townPeak.click();
  assert.equal(await band.textContent(),"Major","Read the town outlook before the point data arrive");
  assert.equal(await depthChart.isDisabled(),true);
  await page.evaluate(()=>window.finishOldPoint({}));
  await page.waitForFunction(()=>document.querySelector('[data-view="depth"]')?.disabled===false);
  assert.equal(await band.textContent(),"Major","Depth response preserves scrubbed time");
  assert.equal(await stageChart.getAttribute("aria-pressed"),"true","Honor the view chosen while loading");
  assert.ok(await slider.evaluate(el=>el===document.activeElement));
  await close();
  await page.evaluate(()=>{delete window.finishOldPoint;});
  await open();
  await page.waitForFunction(()=>typeof window.finishOldPoint==="function");
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=()=>({});});
  await open();
  await page.waitForFunction(()=>document.querySelector('[data-view="depth"]')?.disabled===false);
  await page.evaluate(()=>window.finishOldPoint(null));
  assert.equal(await dialog.locator("strong").textContent(),"0.00 ft");
  await close();
  await page.evaluate(() => {
    const obsolete = document.querySelector(".leaflet-popup").cloneNode(true);
    obsolete.classList.add("retired");
    document.body.append(obsolete);
    obsolete.querySelector("button").click();
  });
  assert.equal(await page.getByRole("dialog").count(),0,"Ignore clicks on the previous property while its popup fades");

  // For depths over the reference height, scale the whole view, not the value.
  await page.evaluate(()=>{window.getPointDepthForHydraulicEntry=()=>7.5;});
  await open();
  await page.waitForFunction(()=>document.querySelector('[data-view="depth"]')?.disabled===false);
  assert.equal(await line.getAttribute("y1"),"-30");
  assert.equal(await dialog.locator("strong").textContent(),"7.50 ft");
  assert.ok(await dialog.locator(".point-depth-scale").evaluate(s=>s.viewBox.baseVal.y < -30));
  await close();
  // Only time from now counts. The former major peak and the first 5 min
  // of the last minor segment are already past. Unknown intervals stay unknown.
  await page.clock.setFixedTime(new Date("2026-12-03T13:20:00Z"));
  await page.evaluate(()=>{window.getPointDepthForHydraulicEntry=(_sample,entry)=>entry.value;});
  await open();
  assert.deepEqual(await durations(),["<0.1 h","0 h","0 h"],"Only 2.5 wet minutes remain after the cutoff");
  await stageChart.click();
  assert.deepEqual(await durations(),["0.2 h","0 h","0 h"]);
  await townPeak.click();
  assert.equal(await dialog.locator("header time").getAttribute("datetime"),"2026-12-03T13:30:00.000Z");
  assert.equal(await band.textContent(),"Minor");
  await depthChart.click();
  assert.equal(await dialog.locator(".point-peak").isDisabled(),true,"Do not jump back to an earlier flood after the water is gone");
  await close();

  // Crossing all thresholds on the rise and fall. The point turns wet
  // halfway through the rise, then stays wet below minor on the ebb.
  await page.clock.setFixedTime(new Date("2026-12-03T11:00:00Z"));
  await page.evaluate(()=>{
    const rows=[5,9,5,5].map((level,i)=>({
      time:Date.UTC(2026,11,3,12+i),value:i ? .001 : 0,navd88StageFt:level-2.75,timelineIntervalMinutes:60
    }));
    window.currentFloodLayer._floodmapperFrame={dataMode:"forecast",entry:rows[1],series:rows};
  });
  await open();
  assert.equal(await dialog.locator("strong").textContent(),"<0.1 in","Trace water remains distinguishable from dry");
  assert.deepEqual(await durations(),["0.3 h","0.5 h","0.5 h"]);
  assert.match(await heading.textContent(),/1.3 h wet below minor/);
  await stageChart.click();
  assert.deepEqual(await durations(),["0.5 h","0.5 h","0.5 h"]);
  await close();

  await page.evaluate(()=>{
    const rows=window.currentFloodLayer._floodmapperFrame.series;
    rows.forEach((row,i)=>{row.navd88StageFt=5.25;row.value=i%2 ? null : 0;});
  });
  await open();
  assert.deepEqual(await durations(),["—","—","—"],"Isolated readings give no duration");
  assert.match(await heading.textContent(),/Gaps excluded/);
  await stageChart.click();
  assert.deepEqual(await durations(),["0 h","0 h","3.0 h"],"Town coverage is independent of missing local depth");
  await close();
  await page.evaluate(()=>window.currentFloodLayer._floodmapperFrame.series.forEach(row=>{row.value=0;}));
  await open();
  assert.deepEqual(await durations(),["0 h","0 h","0 h"]);
  assert.equal(await dialog.locator(".point-peak").textContent(),"Dry here");
  assert.equal(await peakTime.getAttribute("datetime"),null);
  assert.equal(await peakDepth.textContent(),"Dry");
  await close();

  // The local peak follows the selected time, including the first tied maximum.
  await page.evaluate(()=>{
    const frame=window.currentFloodLayer._floodmapperFrame;
    frame.series.forEach((r,i)=>{ r.value=[5,.1,.75,.75][i]; });
  });
  await open();
  assert.equal(await peakDepth.textContent(),"0.75 ft");
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T14:00:00.000Z");
  assert.equal(await peakNote.textContent(),"1 h later");
  await peakControl.click();
  assert.equal(await peakNote.textContent(),"At peak");
  assert.equal(await line.getAttribute("y1"),"105");
  await slider.press("End");
  assert.equal(await peakTime.getAttribute("datetime"),"2026-12-03T15:00:00.000Z");
  assert.equal(await peakNote.textContent(),"At peak");
  await close();
  await page.evaluate(()=>{
    const frame=window.currentFloodLayer._floodmapperFrame;
    frame.entry={...frame.entry,time:frame.entry.time+60000};
  });
  await open();
  assert.match(await dialog.textContent(), /forecast time is unavailable/i);
  assert.equal(await dialog.locator(".point-scene").count(),0,"Never silently show another timestamp");
  await close();

  // Selecting a monthly high can leave the calendar on a different date. The
  // chart must use the committed frame's day and retain its observation gaps.
  await page.evaluate(() => {
    const start = Date.UTC(2026,11,3,12), day = "2026-12-03";
    const readings = [0.7,1.2,null,0.4].map((value,index) => ({
      value, time:start + index*15*60000, observedDate:day, timelineIntervalMinutes:15,
      isMissingTimelineFrame:value === null
    }));
    window.archiveDates = [];
    window.ensureObservedArchiveForDate = async date => {window.archiveDates.push(date);};
    window.getObservedDayRecord = date => date === day ? {readings} : null;
    window.buildObservedCanonicalSeries = record => record.readings;
    window.getPointDepthForHydraulicEntry = (_sample,entry) => entry.value;
    window.currentFloodLayer._floodmapperFrame = {dataMode:"observed",entry:readings[1],series:[readings[1]]};
  });
  const popupAction = page.locator(".leaflet-popup:not(.retired) .point-forecast-action");
  await popupAction.click();
  const observed = page.getByRole("dialog",{name:"Depth Reanalysis"});
  await observed.locator("svg").waitFor();
  assert.deepEqual(await page.evaluate(()=>window.archiveDates),["2026-12-03"]);
  assert.equal(await observed.locator("strong").textContent(),"1.20 ft");
  assert.equal((await observed.locator("path").getAttribute("d")).match(/M/g).length,2);
  await observed.getByRole("slider").press("ArrowRight");
  assert.equal(await observed.locator("strong").textContent(),"Unavailable");
  assert.equal(await observed.locator(".point-forecast-marker").isVisible(),false);
  await close();

  await page.evaluate(() => {
    const peak = {observedDate:"1962-03-06", time:Date.UTC(1962,2,6,17), value:2.3,
      isDailyPeakOnly:true, peakTimeKnown:false, observationInterval:"crest"};
    window.currentFloodLayer._floodmapperFrame = {dataMode:"observed",entry:peak,series:[peak]};
  });
  await popupAction.click();
  await observed.locator("strong").waitFor();
  assert.equal(await observed.locator("strong").textContent(),"2.30 ft");
  assert.equal(await observed.locator("header time").getAttribute("datetime"),"1962-03-06");
  assert.match(await observed.innerText(),/time unknown|time unavailable|unknown time/i);
  assert.equal(await observed.locator("svg,input").count(),0,"No intraday chart for a date-only crest");
  await close();

  // A MapLibre popup delegates to the same chart only while its paired
  // Leaflet popup owns the clicked location.
  await page.evaluate(() => {
    const entries = [-1,0,1].map((offsetHours,index)=>({
      value:[0,1.75,0.9][index],offsetHours,timelineIntervalMinutes:60
    }));
    window.currentFloodLayer._floodmapperFrame = {dataMode:"return-interval",entry:entries[1],series:entries};
    const gl = document.createElement("div");
    gl.className = "maplibregl-popup";
    gl.append(document.querySelector("button.point-forecast-action").cloneNode(true));
    document.body.append(gl);
  });
  const glAction = page.locator(".maplibregl-popup .point-forecast-action");
  await glAction.click();
  assert.equal(await page.getByRole("dialog").count(),0,"Ignore MapLibre popup with no live owner");
  await glAction.evaluate(el=>{el.closest(".maplibregl-popup")._shorelyForecastPopup=window.persistentFloodPopup;});
  await glAction.click();
  const storm = page.getByRole("dialog",{name:"Modeled Depth"});
  await storm.locator("svg").waitFor();
  assert.equal(await storm.locator("strong").textContent(),"1.75 ft");
  assert.match(await storm.locator("header time").textContent(),/peak/i);
  assert.equal(await storm.locator("header time").getAttribute("datetime"),null);
  await storm.getByRole("slider").press("End");
  assert.equal(await storm.locator("strong").textContent(),"0.90 ft");
  assert.match(await storm.locator("header time").textContent(),/after/i);
  await close();
  assert.deepEqual(errors,[]);
  console.log("Point charts passed for forecast, archived readings, date-only crests, storm depths, keyboard, mobile layout, and stale popup ownership.");
} finally { await browser.close(); }
