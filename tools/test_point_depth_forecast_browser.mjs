import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true, args: ["--mute-audio","--disable-audio-output"], executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  await page.route("**/*", route => route.abort());
  await page.clock.setFixedTime(new Date("2026-12-03T11:00:00Z"));
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(5000);
  await page.setContent(`<main id="app">
    <button type="button" data-location="0">First property</button>
    <button type="button" data-location="1">Second property</button>
    <div class="leaflet-popup"><a class="leaflet-popup-close-button" aria-label="Close map popup">×</a><section class="building-info-card" data-roof-model-id="sample"><h3>10 Example St</h3>
      <button class="point-forecast-action">Visualize flood</button></section></div></main>`);
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/modal-focus.js",import.meta.url))});
  for (const sheet of ["style-053.css", "style-070.css"]) {
    await page.addStyleTag({path:fileURLToPath(new URL("./app/styles/" + sheet,import.meta.url))});
  }
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new Error("Media disabled in this test"));
    window.AudioContext = window.webkitAudioContext = undefined;
    window.escapeTownAddressHtml = value => value;
    // A popup from an older cached build may still carry a roof identifier.
    window.exteriorRequests = 0;
    window.TOWN_CONFIG = {structures:{get roofSurfaces(){ window.exteriorRequests++; return null; }}};
    window.NORTH_WILDWOOD_3D = {loadBuildingData(){ window.exteriorRequests++; }};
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
      formatFixedESTFromUtc:(t,year)=>(year ? "Dec 3, 2026, " : "Dec 3, ")+"7:" + new Date(t).getUTCMinutes().toString().padStart(2,"0") + " AM EST",
      buildForecastCanonicalSeries:()=>forecastEntries,
      entryTimeMs:entry=>entry.time,
      prepared:[],sampleCount:0,
      formatDepthQueryValue:v=>v>0 && v<=.1 ? "0–1.2 in" : v.toFixed(2)+" ft",
      sampleDepthModel:(lat,lng,exact)=>{window.sampleCount++;if(lat!==property.lat || lng!==property.lng || exact!==true) throw Error("Wrong sampling location");return {};},
      prepareStreetRetentionSample:async (sample,point,entries)=>{window.prepared.push(entries.map(e=>e.time));}, getPointDepthForHydraulicEntry:(_sample,entry)=>entry.value
    });
  });
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/point-depth-forecast.js",import.meta.url))});
  const open = () => page.locator("#app").getByRole("button",{name:"Visualize flood"}).click();
  const close = () => page.getByRole("dialog").getByRole("button",{name:/close (visualization|chart)/i}).click();
  await open();
  const dialog = page.getByRole("dialog",{name:"Visualize flood"});
  await dialog.locator(".point-scene").waitFor();
  const street = dialog.locator(".point-street");
  assert.equal(await street.textContent(), "Example St");
  assert.equal(await dialog.getAttribute("aria-describedby"), await street.getAttribute("id"));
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
  async function verifyScene(depth, expectedTime = "2026-12-03T12:15:00.000Z") {
    await scene.waitFor();
    await verifySideView(depth);
    assert.equal(await dialog.getByRole("img").count(), 1);
    assert.equal(await dialog.getByRole("button").count(), 1, "Only the close button belongs in the scene");
    assert.equal(await dialog.locator("input,select,svg text,.point-forecast-plot,.point-peak,.point-durations,.point-stage,[data-view]").count(), 0);
    assert.equal(await scene.locator("canvas, .point-orbit-hint, [data-angle], [tabindex]").count(), 0);
    assert.equal(await scene.getAttribute("tabindex"), null);
    assert.equal(await page.evaluate(() => exteriorRequests), 0, "Visualize flood never requests a house");
    assert.equal(await dialog.locator("[data-roof-model-id],.point-house,svg image,svg use:not([href^='#point-'])").count(), 0);
    assert.doesNotMatch(await scene.getAttribute("aria-label"), /house|building|exterior/i);
    assert.ok(await scene.locator("svg.point-elevation").isVisible());
    assert.equal(await scene.locator(".point-car").count(),1);
    assert.equal(await scene.locator(".point-person").count(),1);
    assert.equal(await stamp.getAttribute("datetime"),expectedTime);
    const sizes = await scene.locator(".point-elevation").evaluate(svg => {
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
  // Measure the rendering, including the group translations and the SVG scale.
  async function verifySideView(depth) {
    const metrics = await scene.evaluate(element => {
      const box = selector => element.querySelector(selector).getBoundingClientRect();
      const car = box(".point-car"), person = box(".point-person"), water = box(".point-waterline");
      return {
        gap: person.left - car.right, ground: car.bottom - person.bottom,
        height: car.height / person.height, aspect: car.width / car.height,
        depth: 6 * (person.bottom - water.top) / person.height,
        static: !element.getAnimations({subtree:true}).length && getComputedStyle(element).cursor !== "grab"
      };
    });
    assert.ok(metrics.static && metrics.gap > 0 && Math.abs(metrics.ground) < .1);
    assert.ok(Math.abs(metrics.height - 57.1/72) < .001 && Math.abs(metrics.aspect - 195.7/57.1) < .001);
    assert.ok(Math.abs(metrics.depth - depth) < .002, "The waterline uses the full precision of the map reading");
  }
  await verifyScene(1);
  assert.equal(await reading.textContent(),"1.00 ft");
  assert.deepEqual(await page.evaluate(()=>window.prepared),[[Date.UTC(2026,11,3,12,15)]],
    "A building samples only the displayed time");
  assert.ok(await dialog.getByRole("button",{name:"Close visualization"}).evaluate(el=>el===document.activeElement));
  const fixedScene = await scene.innerHTML();
  const area = await scene.boundingBox();
  await page.mouse.move(area.x + area.width * .75, area.y + area.height * .5);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * .3, area.y + area.height * .3, {steps:4});
  await page.mouse.up();
  assert.equal(await scene.innerHTML(), fixedScene, "A drag cannot rotate or move the comparison");
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert.ok(await forecastAction.evaluate(el=>document.activeElement===el));

  // Existing point readings must still work in restricted browser modes.
  await page.evaluate(() => {
    window.originalCanvas = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await open();
  await verifyScene(1);
  assert.ok(await scene.locator(".point-elevation").isVisible());
  assert.ok(await scene.locator("canvas").isHidden());
  assert.equal(await scene.getAttribute("tabindex"), null);
  await close();
  await page.evaluate(() => { HTMLCanvasElement.prototype.getContext = window.originalCanvas; });

  // A touch activation in WebKit can leave a button unfocused.
  await page.getByRole("button",{name:"First property"}).focus();
  await forecastAction.evaluate(el => el.click());
  await close();
  await dialog.waitFor({state:"hidden"});
  assert.ok(await forecastAction.evaluate(el => document.activeElement === el));
  await page.getByRole("button",{name:"Second property"}).click();
  // A mirrored 3D popup uses the same selected address, even on a corner lot.
  await page.evaluate(()=>{
    const popup=document.querySelector(".leaflet-popup");
    popup.className="maplibregl-popup";
    popup._shorelyForecastPopup=persistentFloodPopup;
    popup.querySelector("h3").textContent="328 E 24TH AVE #112";
  });
  await open();
  await verifyScene(1);
  assert.equal(await street.textContent(),"East 24th Avenue");
  await close();
  for(const [address,expected] of [
    ["121-123-125 W 25TH AVE","West 25th Avenue"],
    ["315.5 E 19TH AVE","East 19th Avenue"],
    ["CENTRAL AVE","Central Avenue"]
  ]){
    await page.locator("#app section h3").evaluate((h,value)=>h.textContent=value,address);
    await open();
    await verifyScene(1);
    assert.equal(await street.textContent(),expected);
    await close();
  }
  await page.evaluate(()=>{
    const popup=document.querySelector(".maplibregl-popup");
    popup.className="leaflet-popup";
    popup.querySelector("h3").textContent="Selected building";
    window.selectedLocation=persistentFloodPopup.getLatLng;
    window.beforeGeographicSample=sampleDepthModel;
    window.sampleDepthModel=()=>({});
  });
  for(const [lat,lng,expected] of [
    [39.002992169,-74.799699446,"10th and New Jersey"],
    [39.001194358,-74.796597668,/^Near /],
    [39,-74.78,null]
  ]){
    await page.evaluate(point=>{persistentFloodPopup.getLatLng=()=>point;},{lat,lng});
    await open();
    await verifyScene(1);
    if(expected===null)assert.equal(await street.count(),0,"Never invent an offshore address");
    else if(typeof expected==="string")assert.equal(await street.textContent(),expected);
    else assert.match(await street.textContent(),expected);
    await close();
  }
  await page.evaluate(()=>{
    persistentFloodPopup.getLatLng=window.selectedLocation;
    window.sampleDepthModel=window.beforeGeographicSample;
    document.querySelector("section h3").textContent=window.selectedLocation().address;
  });

  // The popup owns an unrounded snapshot, even when the label uses inches.
  await forecastAction.evaluate(el=>{
    el.insertAdjacentHTML("afterbegin",'<span class="point-depth-inline" data-depth-frame="3" data-depth-ft="1.862"></span>');
    el.closest("section").classList.add("depth-query-popup");
    el.insertAdjacentHTML("beforebegin",buildPointDepthStreetHtml({lat:39.003097126,lng:-74.799842336}));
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
    assert.equal(await dialog.locator(".point-street").textContent(), "10th Avenue");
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
  await forecastAction.evaluate(el=>{
    el.querySelector(".point-depth-inline").remove();
    const card=el.closest("section");
    card.classList.remove("depth-query-popup");
    card.querySelector(".point-street").remove();
  });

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
  assert.equal(await street.textContent(),"St Demetrios Ave","Show the street while loading");
  await page.locator("#app section h3").evaluate(h=>h.textContent="999 Different Ave");
  assert.equal(await street.textContent(),"St Demetrios Ave","Keep the clicked selection");
  await close();
  await page.evaluate(()=>{
    window.sampleDepthModel=window.originalSample;
    window.getPointDepthForHydraulicEntry=()=>.5;
  });
  await open();
  await verifyScene(.5);
  await page.evaluate(()=>window.finishSample({}));
  await verifyScene(.5);
  assert.equal(await street.textContent(),"Different Ave");
  await close();
  await page.locator("#app section h3").evaluate(h=>h.textContent="312 St Demetrios Ave");

  await page.setViewportSize({width:320,height:568});
  // The same fixed comparison is available with reduced motion in Past.
  await page.emulateMedia({reducedMotion:"reduce"});
  // A selected daily high can be absent from the raw series. An archive
  // lookup would be both slow and liable to substitute a different reading.
  await page.evaluate(() => {
    const start = Date.UTC(2026,11,3,12), day = "2026-12-03";
    const readings = [0.7,1.2,null,0.4].map((value,index) => ({
      value, time:start + index*15*60000, observedDate:day, timelineIntervalMinutes:15,
      isMissingTimelineFrame:value === null
    }));
    window.archiveDates = [];
    window.ensureObservedArchiveForDate = async date => {window.archiveDates.push(date);};
    window.prepared = [];
    window.sampleCount = 0;
    window.getPointDepthForHydraulicEntry = (_sample,entry) => entry.value;
    window.currentFloodLayer._floodmapperFrame = {dataMode:"observed",entry:readings[1],series:readings};
  });
  const popupAction = page.locator(".leaflet-popup:not(.retired) .point-forecast-action");
  assert.equal(await page.evaluate(()=>getPointDepthChartTitle()), "Visualize flood");
  await popupAction.click();
  await verifyScene(1.2);
  assert.equal(await street.textContent(),"St Demetrios Ave");
  assert.equal(await reading.textContent(),"1.20 ft");
  assert.equal(await stamp.textContent(),"Dec 3, 2026, 7:15 AM EST");
  const [stampBox, closeBox] = await Promise.all([stamp.boundingBox(),dialog.getByRole("button").boundingBox()]);
  assert.ok(stampBox.y >= closeBox.y + closeBox.height + 4, "Leave room for the close button on small screens");
  assert.deepEqual(await page.evaluate(()=>window.prepared), [[Date.UTC(2026,11,3,12,15)]],
    "Only one selected frame is needed from a property popup");
  await close();

  await popupAction.evaluate(el=>{
    el.insertAdjacentHTML("afterbegin",'<span class="point-depth-inline" data-depth-frame="4" data-depth-ft="0.074"></span>');
    const f=currentFloodLayer._floodmapperFrame;
    f.entry={...f.entry,time:Date.UTC(2026,11,3,12,18),isDailyMaximum:true,observationInterval:"daily"};
    f.series=[f.series[0]];
    window.sampleCount=0;
    window.prepared=[];
  });
  await popupAction.click();
  await verifyScene(.074,"2026-12-03T12:18:00.000Z");
  assert.equal(await reading.textContent(),"0–1.2 in");
  assert.equal(await stamp.textContent(),"Dec 3, 2026, 7:18 AM EST");
  await close();
  await popupAction.evaluate(el=>{
    el.querySelector(".point-depth-inline").dataset.depthFt="0";
    currentFloodLayer._floodmapperFrame.entry.topTideHourIndex=12;
  });
  await popupAction.click();
  await verifyScene(0,"2026-12-03T12:18:00.000Z");
  await close();
  for (const flag of ["isMissingTimelineFrame","isMissingObservedHour","coastalRun"]) {
    await page.evaluate(k=>currentFloodLayer._floodmapperFrame.entry[k]=true,flag);
    await expectUnavailable(/reanalysis time is unavailable/i);
    await page.evaluate(k=>delete currentFloodLayer._floodmapperFrame.entry[k],flag);
  }
  await page.evaluate(()=>window.lastRenderToken++);
  await expectUnavailable(/reanalysis time is unavailable/i);
  await popupAction.evaluate(el=>{
    const snapshot = el.querySelector(".point-depth-inline");
    snapshot.dataset.depthFrame=String(lastRenderToken);
    delete snapshot.dataset.depthFt;
  });
  await expectUnavailable(/depth at this point is unavailable/i);
  assert.deepEqual(await page.evaluate(()=>[window.archiveDates,window.sampleCount,window.prepared]), [[],0,[]],
    "An existing reading must open without fetching, sampling, or processing any other hour");

  // Never display an archive's placeholder noon as an actual crest time.
  await popupAction.evaluate(el=>{
    const peak={observedDate:"1962-03-06",time:Date.UTC(1962,2,6,17),value:2.3,
      isDailyPeakOnly:true,peakTimeKnown:false,observationInterval:"crest"};
    window.currentFloodLayer._floodmapperFrame={dataMode:"observed",entry:peak,series:[peak]};
    el.querySelector(".point-depth-inline").dataset.depthFt="2.3";
  });
  await popupAction.click();
  await verifyScene(2.3,"1962-03-06");
  assert.equal(await reading.textContent(),"2.30 ft");
  assert.match(await stamp.textContent(),/time unknown/i);
  assert.doesNotMatch(await stamp.textContent(),/\d:\d\d/);
  await close();
  await page.evaluate(()=>{
    const crest={observedDate:"2026-12-03",time:Date.UTC(2026,11,3,12,23),value:2.3,
      observationInterval:"crest",crestTimeKnown:true,topTideDateOnly:true};
    window.currentFloodLayer._floodmapperFrame={dataMode:"observed",entry:crest,series:[crest]};
  });
  await popupAction.click();
  await verifyScene(2.3,"2026-12-03T12:23:00.000Z");
  assert.equal(await stamp.textContent(),"Dec 3, 2026, 7:23 AM EST");
  await close();
  await popupAction.locator(".point-depth-inline").evaluate(el=>el.remove());

  // If playback advances during a property sample, do not show the newer
  // depth next to the earlier historical timestamp.
  await page.evaluate(()=>{
    window.finishSample=null;
    window.sampleDepthModel=()=>new Promise(resolve=>{window.finishSample=resolve;});
  });
  await popupAction.click();
  await page.waitForFunction(()=>!!window.finishSample);
  await page.evaluate(()=>{
    const frame=currentFloodLayer._floodmapperFrame;
    currentFloodLayer._floodmapperFrame={...frame,entry:{...frame.entry,time:frame.entry.time+900000}};
    window.sampleDepthModel=window.originalSample;
    window.finishSample({});
  });
  await dialog.getByText(/map time changed/i).waitFor();
  assert.equal(await scene.count(),0);
  await close();
  await page.setViewportSize({width:1280,height:540});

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
  console.log("Forecast and reanalysis scenes, archived readings, date-only crests, storm depths, street and cross street, fixed side view, depth scale, keyboard, mobile layout and popup ownership passed.");
} finally { await browser.close(); }
