import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 } });
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(5000);
  await page.setContent(`<main id="app">
    <button type="button" data-location="0">First property</button>
    <button type="button" data-location="1">Second property</button>
    <div class="leaflet-popup"><section class="building-info-card"><h3>10 Example St</h3>
      <button class="point-forecast-action">Depth forecast</button></section></div></main>`);
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/modal-focus.js",import.meta.url))});
  await page.addStyleTag({path:fileURLToPath(new URL("./app/styles/style-070.css",import.meta.url))});
  await page.evaluate(() => {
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
    Object.assign(window, {
      persistentFloodPopup:{ getLatLng:()=>property, getElement:()=>document.querySelector(".leaflet-popup") },
      currentFloodLayer:{_floodmapperFrame:{dataMode:"forecast",entry:{time:start+15*60000}}},
      currentForecastScenario:"mean", getForecastScenarioLabel:()=>"Mean", forecastData:{},
      getForecastFreshness:()=>({state:null}), getForecastScenarioHours:()=>[{},{}],
      isV41Forecast:()=>true, formatWaterDepth: v=>v.toFixed(2)+" ft", formatFixedESTFromUtc:t=>new Date(t).toISOString(),
      buildForecastCanonicalSeries:()=>[0,15,30,60,75].map((v,i)=>({time:start+v*60000,value:[0,1,null,0.5,0][i]})),
      entryTimeMs:entry=>entry.time,
      sampleDepthModel:(lat,lng,exact)=>{if(lat!==property.lat || lng!==property.lng || exact!==true) throw Error("Wrong sampling location");return {};},
      prepareStreetRetentionSample:async()=>{}, getPointDepthForHydraulicEntry:(_sample,entry)=>entry.value
    });
  });
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/point-depth-forecast.js",import.meta.url))});
  const open = () => page.getByRole("button",{name:"Depth forecast"}).click();
  const close = () => page.getByRole("button",{name:"Close forecast"}).click();
  await open();
  const dialog = page.getByRole("dialog",{name:"Ground depth forecast"});
  await dialog.locator("svg").waitFor();
  assert.match(await dialog.textContent(), /10 Example St · Mean/);
  assert.match(await dialog.locator("small").textContent(), /Highest available 1.00 ft/);
  assert.equal((await dialog.locator("path").getAttribute("d")).match(/M/g).length, 2, "Do not draw across missing samples");
  const slider = dialog.getByRole("slider");
  assert.match(await slider.getAttribute("aria-valuetext"), /1.00 ft/);
  assert.equal(await slider.inputValue(), "1", "Open on the forecast time actually displayed on the map");
  await slider.focus();
  await slider.press("ArrowRight");
  assert.match(await slider.getAttribute("aria-valuetext"), /Unavailable/);
  const box=await dialog.boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=375 && box.y>=0 && box.y+box.height<=667);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator("button.point-forecast-action").evaluate(el=>document.activeElement===el),true);

  const selectWithPointer = async name => {
    assert.equal(await page.locator("#app").evaluate(el=>el.inert),false,"Closing the chart must release the map");
    await page.getByRole("button",{name}).click();
    await open();
  };
  await page.evaluate(()=>{window.getPointDepthForHydraulicEntry=()=>0;});
  await selectWithPointer("Second property");
  assert.match(await dialog.textContent(), /312 St Demetrios Ave · Mean/);
  assert.equal(await dialog.locator("small").textContent(),"Dry at available times");
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=async()=>null;});
  await selectWithPointer("First property");
  assert.match(await dialog.textContent(), /10 Example St · Mean/);
  assert.match(await dialog.textContent(), /Outside modeled coverage/);
  assert.equal(await dialog.locator("svg").count(),0);
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=()=>new Promise(resolve=>{window.finishOldPoint=resolve;});});
  await open();
  await page.waitForFunction(()=>typeof window.finishOldPoint==="function");
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=()=>({});});
  await open();
  await dialog.locator("svg").waitFor();
  await page.evaluate(()=>window.finishOldPoint(null));
  assert.equal(await dialog.locator("small").textContent(),"Dry at available times");
  await close();
  await page.evaluate(() => {
    const obsolete = document.querySelector(".leaflet-popup").cloneNode(true);
    obsolete.classList.add("retired");
    document.body.append(obsolete);
    obsolete.querySelector("button").click();
  });
  assert.equal(await dialog.count(),0,"Ignore clicks on the previous property while its popup fades");
  assert.deepEqual(errors,[]);
  console.log("Point forecast popup, missing data, dry forecast, keyboard, mobile layout, and obsolete requests passed.");
} finally { await browser.close(); }
