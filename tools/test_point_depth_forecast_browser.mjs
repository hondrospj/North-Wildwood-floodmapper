import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(5000);
  await page.setContent(`<main id="app">
    <button type="button" data-location="0">First property</button>
    <button type="button" data-location="1">Second property</button>
    <div class="leaflet-popup"><a class="leaflet-popup-close-button" aria-label="Close map popup">×</a><section class="building-info-card"><h3>10 Example St</h3>
      <button class="point-forecast-action">Depth forecast</button></section></div></main>`);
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
    Object.assign(window, {
      persistentFloodPopup:{ getLatLng:()=>property, getElement:()=>document.querySelector(".leaflet-popup") },
      currentFloodLayer:{_floodmapperFrame:{dataMode:"forecast",entry:{time:start+15*60000}}},
      currentForecastScenario:"mean", forecastData:{},
      getForecastFreshness:()=>({state:null}), getForecastScenarioHours:()=>[{},{}],
      isV41Forecast:()=>true, formatWaterDepth: v=>v.toFixed(2)+" ft",
      formatFixedESTFromUtc:t=>"Dec 3, 7:" + new Date(t).getUTCMinutes().toString().padStart(2,"0") + " AM EST",
      buildForecastCanonicalSeries:()=>[0,15,30,45,75,90].map((v,i)=>({time:start+v*60000,value:[0,1,0.8,null,0.5,0][i]})),
      entryTimeMs:entry=>entry.time,
      sampleDepthModel:(lat,lng,exact)=>{if(lat!==property.lat || lng!==property.lng || exact!==true) throw Error("Wrong sampling location");return {};},
      prepareStreetRetentionSample:async()=>{}, getPointDepthForHydraulicEntry:(_sample,entry)=>entry.value
    });
  });
  await page.addScriptTag({path:fileURLToPath(new URL("../assets/point-depth-forecast.js",import.meta.url))});
  const open = () => page.getByRole("button",{name:"Depth forecast"}).click();
  const close = () => page.getByRole("button",{name:"Close forecast"}).click();
  await open();
  const dialog = page.getByRole("dialog",{name:"Depth Forecast"});
  await dialog.locator("svg").waitFor();
  assert.doesNotMatch(await dialog.textContent(), /10 Example St|39\.001|-74\.801|Mean|Likely|Peak/i);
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
  assert.equal(await dialog.locator("header time span").evaluate(el=>getComputedStyle(el).display), "block");
  assert.ok(await dialog.locator("header time").evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=20));
  assert.match(await dialog.locator("path").getAttribute("d"), /C/, "Smooth contiguous depth without joining across missing observations");
  assert.equal((await dialog.locator("path").getAttribute("d")).match(/M/g).length, 2, "Do not draw across missing samples");
  const slider = dialog.getByRole("slider");
  assert.match(await slider.getAttribute("aria-valuetext"), /1.00 ft/);
  assert.equal(await dialog.locator("header time").getAttribute("datetime"), "2026-12-03T12:15:00.000Z",
    "Open on the forecast time actually displayed on the map");
  const plotBox = await dialog.locator("svg").boundingBox();
  await page.mouse.click(plotBox.x + plotBox.width - 11, plotBox.y + 80);
  assert.match(await slider.getAttribute("aria-valuetext"), /0.00 ft/);
  const stableBox = await dialog.boundingBox();
  await slider.focus();
  await slider.press("Home");
  await slider.press("ArrowRight");
  assert.match(await slider.getAttribute("aria-valuetext"), /1.00 ft/);
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  assert.match(await slider.getAttribute("aria-valuetext"), /Unavailable/);
  assert.deepEqual(await dialog.boundingBox(), stableBox, "Scrubbing keeps the dialog still");
  const box=await dialog.boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=320 && box.y>=0 && box.y+box.height<=568);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator("button.point-forecast-action").evaluate(el=>document.activeElement===el),true);

  const selectWithPointer = async name => {
    assert.equal(await page.locator("#app").evaluate(el=>el.inert),false,"Closing the chart must release the map");
    await page.getByRole("button",{name}).click();
    await open();
  };
  await page.evaluate(()=>{window.getPointDepthForHydraulicEntry=()=>0;});
  await page.setViewportSize({width:1280,height:800});
  await selectWithPointer("Second property");
  assert.equal(await dialog.locator("strong").textContent(),"0.00 ft");
  assert.ok(await dialog.locator("header time").evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=24));
  const desktopBox = await dialog.boundingBox();
  const desktopPlot = await dialog.locator("svg").boundingBox();
  assert.ok(desktopBox.width >= 1000 && desktopPlot.width >= 900, "Make room for a substantially wider chart on desktop");
  await expectSharedCloseStyle();
  const desktopTime = await dialog.locator("header time").getAttribute("datetime");
  await slider.focus();
  await page.setViewportSize({width:568,height:320});
  await page.waitForFunction(() => document.querySelector(".point-forecast-dialog svg").viewBox.baseVal.height < 146);
  assert.equal(await dialog.locator("header time").getAttribute("datetime"), desktopTime);
  assert.ok(await slider.evaluate(el=>el===document.activeElement));
  assert.ok((await dialog.locator("svg").boundingBox()).width >= 500, "Use the room available across landscape screens");
  const landscapeBox = await dialog.boundingBox();
  assert.ok(landscapeBox.x >= 0 && landscapeBox.x + landscapeBox.width <= 568 &&
    landscapeBox.y >= 0 && landscapeBox.y + landscapeBox.height <= 320);
  assert.ok(await dialog.getByRole("slider").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await close();
  await page.evaluate(()=>{window.sampleDepthModel=async()=>null;});
  await selectWithPointer("First property");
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
  assert.equal(await dialog.locator("strong").textContent(),"0.00 ft");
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
