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
      currentForecastScenario:"mean", forecastData:{},
      getForecastFreshness:()=>({state:null}), getForecastScenarioHours:()=>[{},{}],
      isV41Forecast:()=>true, formatWaterDepth: v=>v.toFixed(2)+" ft",
      formatSelectedObservedDate:date=>date,
      formatFixedESTFromUtc:t=>"Dec 3, 7:" + new Date(t).getUTCMinutes().toString().padStart(2,"0") + " AM EST",
      buildForecastCanonicalSeries:()=>forecastEntries,
      entryTimeMs:entry=>entry.time,
      prepared:[],sampleCount:0,
      formatDepthQueryValue:v=>v>0 && v<=.1 ? "0–1.2 in" : v.toFixed(2)+" ft",
      sampleDepthModel:(lat,lng,exact)=>{window.sampleCount++;if(lat!==property.lat || lng!==property.lng || exact!==true) throw Error("Wrong sampling location");return {};},
      prepareStreetRetentionSample:async (sample,point,entries)=>{window.prepared.push(entries.map(e=>e.time));}, getPointDepthForHydraulicEntry:(_sample,entry)=>entry.value
    });
  });
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/point-depth-forecast.js",import.meta.url))});
  const open = () => page.locator("#app").getByRole("button",{name:"Visualize this flood"}).click();
  const close = () => page.getByRole("dialog").getByRole("button",{name:/close (visualization|chart)/i}).click();
  await open();
  const dialog = page.getByRole("dialog",{name:"Visualize this flood"});
  await dialog.locator(".point-scene").waitFor();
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
  const reading = dialog.locator("header strong");
  const stamp = dialog.locator("header time");
  const scene = dialog.locator(".point-scene");
  const line = scene.locator(".point-waterline");
  const forecastAction = page.locator("#app button.point-forecast-action");
  async function verifyScene(depth) {
    await scene.waitFor();
    assert.equal(await dialog.getByRole("img").count(), 1);
    assert.equal(await dialog.getByRole("button").count(), 1, "Only the close button belongs in the scene");
    assert.equal(await dialog.locator("input,select,canvas,svg text,.point-forecast-plot,.point-peak,.point-durations,.point-stage,[data-view]").count(), 0);
    assert.equal(await scene.locator(".point-car").count(),1);
    assert.equal(await scene.locator(".point-person").count(),1);
    assert.equal(await stamp.getAttribute("datetime"),"2026-12-03T12:15:00.000Z");
    const sizes = await scene.evaluate(svg => {
      const box = selector => svg.querySelector(selector).getBBox();
      const car = box(".point-car"), person = box(".point-person");
      return [car.y,car.height,person.y,person.height,svg.viewBox.baseVal.y];
    });
    for (const [i, target] of [44.7,171.3,0,216].entries()) {
      assert.ok(Math.abs(sizes[i]-target)<.01,"The sedan and six-foot person share the same ground and scale");
    }
    const top = 216 - 36 * depth;
    assert.ok(sizes[4] < top, "The waterline fits even above head height");
    assert.equal(Number(await line.getAttribute("y1")),top);
    assert.equal(Number(await line.getAttribute("y2")),top);
    assert.equal(Number(await scene.locator(".point-water").getAttribute("height")),36*depth);
    assert.equal(await line.getAttribute("opacity"),depth > 0 ? "1" : "0");
    assert.ok(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth+1 && el.scrollHeight <= el.clientHeight+1));
  }
  await verifyScene(1);
  assert.equal(await reading.textContent(),"1.00 ft");
  assert.deepEqual(await page.evaluate(()=>window.prepared),[[Date.UTC(2026,11,3,12,15)]],
    "A building samples only the displayed time");
  assert.ok(await dialog.getByRole("button",{name:"Close visualization"}).evaluate(el=>el===document.activeElement));
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert.ok(await forecastAction.evaluate(el=>document.activeElement===el));

  // A touch activation in WebKit can leave a button unfocused.
  await page.getByRole("button",{name:"First property"}).focus();
  await forecastAction.evaluate(el => el.click());
  await close();
  await dialog.waitFor({state:"hidden"});
  assert.ok(await forecastAction.evaluate(el => document.activeElement === el));
  await page.getByRole("button",{name:"Second property"}).click();

  // The popup owns an unrounded snapshot, even when the label uses inches.
  await forecastAction.evaluate(el=>{
    el.insertAdjacentHTML("afterbegin",'<span class="point-depth-inline" data-depth-frame="3" data-depth-ft="1.862"></span>');
    window.lastRenderToken=3;
    window.prepared=[];
    window.sampleCount=0;
  });
  for (const [width,height,depth] of [[320,568,1.862],[390,844,0],[568,320,.001],[1440,900,7.5],[1280,540,.75]]) {
    await page.setViewportSize({width,height});
    await forecastAction.locator(".point-depth-inline").evaluate((el,depth)=>{el.dataset.depthFt=depth;},depth);
    await forecastAction.focus();
    await forecastAction.press("Enter");
    await verifyScene(depth);
    const box=await dialog.boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width && box.y>=0 && box.y+box.height<=height);
    assert.equal(await reading.textContent(),depth>0 && depth<=.1 ? "0–1.2 in" : depth.toFixed(2)+" ft");
    await close();
  }
  assert.deepEqual(await page.evaluate(()=>[window.sampleCount,window.prepared]),[0,[]],
    "A tap on a depth reading must not re-query the point or fetch a full forecast");

  async function expectUnavailable(pattern) {
    await open();
    await dialog.getByText(pattern).waitFor();
    assert.equal(await scene.count(),0,"Missing data must not look like dry ground");
    await close();
  }
  await forecastAction.locator(".point-depth-inline").evaluate(el=>delete el.dataset.depthFt);
  await expectUnavailable(/depth at this point is unavailable/i);
  await page.evaluate(()=>window.lastRenderToken++);
  await expectUnavailable(/forecast time is unavailable/i);
  await forecastAction.locator(".point-depth-inline").evaluate(el=>el.remove());

  await page.evaluate(()=>{
    window.originalSample=window.sampleDepthModel;
    window.sampleDepthModel=()=>null;
  });
  await expectUnavailable(/outside modeled coverage/i);
  await page.evaluate(()=>{
    window.sampleDepthModel=window.originalSample;
    window.getPointDepthForHydraulicEntry=()=>null;
  });
  await expectUnavailable(/depth at this point is unavailable/i);

  // Ignore fading popups, and never replace the selected time, scenario or run.
  await page.evaluate(()=>{
    const obsolete=document.querySelector(".leaflet-popup").cloneNode(true);
    obsolete.classList.add("retired");
    document.body.append(obsolete);
    obsolete.querySelector("button").click();
  });
  assert.equal(await page.getByRole("dialog").count(),0);
  for (const mismatch of ["time","coastalRun","coastalScenario","isMissingTimelineFrame"]) {
    await page.evaluate(key=>{
      const f=currentFloodLayer._floodmapperFrame;
      f.entry={...f.series[1],coastalRun:"current",coastalScenario:"mean"};
      if(key==="time")f.entry.time+=60000;
      else f.series[1][key]=key==="isMissingTimelineFrame" ? true : "different";
    },mismatch);
    await expectUnavailable(/forecast time is unavailable/i);
    await page.evaluate(key=>{
      const f=currentFloodLayer._floodmapperFrame;
      if(key!=="time")delete f.series[1][key];
      f.entry=f.series[1];
    },mismatch);
  }

  // Closing a slow property lookup cannot replace a newer scene.
  await page.evaluate(()=>{
    window.sampleDepthModel=()=>new Promise(resolve=>{window.finishSample=resolve;});
  });
  await open();
  await page.waitForFunction(()=>!!window.finishSample);
  await close();
  await page.evaluate(()=>{
    window.sampleDepthModel=window.originalSample;
    window.getPointDepthForHydraulicEntry=()=>.5;
  });
  await open();
  await verifyScene(.5);
  await page.evaluate(()=>window.finishSample({}));
  await verifyScene(.5);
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
  console.log("Selected forecast scene, archived readings, date-only crests, storm depths, keyboard, mobile layout and popup ownership passed.");
} finally { await browser.close(); }
