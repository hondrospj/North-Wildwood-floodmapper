import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.NWW_BROWSER || "chromium";
const type = engine === "edge" ? "chromium" : engine;
const launch = engine === "edge" ? { channel: "msedge" } :
  type === "chromium" && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const browser = await playwright[type].launch({ headless: true, ...launch });
const url = process.env.NWW_TEST_URL || "http://127.0.0.1:8765/index.html";
const baseline = process.argv.includes("--measure-baseline");
const report = { os: process.platform, arch: process.arch, engine, version: browser.version(), help: [], loading: [] };
const output = process.env.NWW_AUDIT_OUTPUT;

async function selectPast(page) {
  const drawer = page.locator("#mobileControlsToggle");
  const past = page.locator("#observedDataBtn");
  if (!await past.isVisible() && await drawer.isVisible()) await drawer.click();
  await past.click();
  await page.locator("#observedCalendarOpenBtn").click();
}

async function waitForMap(page) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForFunction(() => document.body.classList.contains("nw-app-ready") &&
    floodFrameState === "ready", null, { timeout: 90_000 });
}

async function measureHelp(page, profile) {
  const id = "#observedCalendarHelpBtn";
  const visual = baseline ? page.locator("#datumHelpBtn") : page.locator("#dataSourceHelpBtn");
  await visual.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const dimensions = await visual.evaluate(button => {
    const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
    const glyph = button.querySelector(".help-glyph");
    const ink = glyph?.getBoundingClientRect();
    const canvas = document.createElement("canvas").getContext("2d");
    canvas.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
    const fallback = canvas.measureText("?");
    return {
      button: [rect.width, rect.height], fontSize: style.fontSize, dpr: devicePixelRatio,
      vector: ink ? [ink.width, ink.height] : null, mask: glyph ? getComputedStyle(glyph).maskImage : "",
      oldFontInk: [fallback.actualBoundingBoxRight + fallback.actualBoundingBoxLeft, fallback.actualBoundingBoxAscent + fallback.actualBoundingBoxDescent]
    };
  });
  const crop = await visual.screenshot({ animations: "disabled" });
  const actualMask = dimensions.mask;
  dimensions.mask = actualMask.startsWith("url(") ? createHash("sha256").update(actualMask).digest("hex") : null;
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "help-" + profile.name + ".png"), crop);
  }
  const onDesktop = profile.width > 900;
  if (!baseline) {
    const expected = onDesktop ? profile.height <= 800 ? [20, 11] : [28, 14] : [44, 16];
    assert.deepEqual(dimensions.button, [expected[0], expected[0]]);
    assert.ok(dimensions.mask && dimensions.vector);
    for (const [index, fraction] of [0.486, 0.747].entries()) {
      assert.ok(Math.abs(dimensions.vector[index] - expected[1] * fraction) < 0.07, JSON.stringify(dimensions));
    }
  }
  report.help.push({ ...profile, ...dimensions });
  return page.locator(id);
}

async function testCalendar(profile) {
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: profile.dpr,
    hasTouch: profile.width < 900, timezoneId: "America/New_York", reducedMotion: "reduce"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let releaseGauge, sawGauge = false, gaugeReleased = false;
  const hold = new Promise(resolve => { releaseGauge = resolve; });
  await page.route("https://waterservices.usgs.gov/nwis/iv/**", async route => {
    sawGauge = true;
    if (baseline) await new Promise(resolve => setTimeout(resolve, 4500));
    else await hold;
    await route.fulfill({ json: { value: { timeSeries: [] } }, headers: { "access-control-allow-origin": "*" } }).catch(() => {});
  });
  try {
    await waitForMap(page);
    const drawer = page.locator("#mobileControlsToggle");
    if (await drawer.isVisible()) await drawer.click();
    const help = await measureHelp(page, profile);
    const start = Date.now();
    await selectPast(page);
    const modal = page.locator("#observedCalendarModal");
    const title = await page.locator("#observedCalendarTitle").innerText();
    assert.equal(title, baseline ? "Choose a past date" : "Choose a Past Date");
    const day = modal.locator('#calendarGrid button[class*=" day-"]:not(:disabled)').first();
    await day.waitFor({ timeout: 30_000 });
    const selectableMs = Date.now() - start;
    if (!baseline) {
      const close = page.locator("#observedCalendarCloseBtn");
      await page.locator("#observedCalendarCloseBtn:focus").waitFor();
      const buttons = await modal.locator(".nww-calendar-heading-actions").getByRole("button").evaluateAll(items =>
        items.map(item => [item.id, item.getBoundingClientRect().left, item.getBoundingClientRect().right]));
      assert.deepEqual(buttons.map(item => item[0]), ["observedCalendarHelpBtn", "observedCalendarCloseBtn"]);
      assert.ok(buttons[0][2] <= buttons[1][1], JSON.stringify(buttons));
      await help.press("Enter");
      assert.equal(await help.getAttribute("aria-expanded"), "true");
      const guidance = modal.locator("#observedCalendarHelp");
      assert.match(await guidance.innerText(), /highest flood stage/);
      await page.keyboard.press("Escape");
      assert.equal(await help.getAttribute("aria-expanded"), "false");
      assert.equal(await guidance.isVisible(), false);
      assert.equal(await modal.isVisible(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), "observedCalendarHelpBtn");
      await close.click();
    } else await page.locator("#observedCalendarCloseBtn").click();
    const shown = await page.waitForFunction(() => currentViewType === "observed-day" && floodFrameState === "ready" &&
      currentFloodLayer && currentSeriesHours.some(entry => Number.isFinite(getStageValue(entry))) &&
      ({ date: selectedObservedDate, count: currentSeriesHours.length }), null, { timeout: 30_000 });
    try {
      const record = await shown.jsonValue();
      assert.ok(sawGauge && !gaugeReleased);
      report.loading.push({ profile: profile.name, selectableMs, firstFrameMs: Date.now() - start, gaugeStillHeld: !baseline, ...record });
    } finally {
      await shown.dispose();
    }
    releaseGauge();
    gaugeReleased = true;
    if (!baseline) {
      await page.evaluate(() => backgroundDataPromise);
      assert.equal(await page.locator("#observedCalendarFreshness").isVisible(), false);
    }
    assert.deepEqual(errors, []);
  } finally {
    releaseGauge();
    await context.close();
  }
}

async function testStructureWarmup() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/New_York" });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { saveData: false, effectiveType: "4g" } });
    window.structureRequests = 0;
  });
  const page = await context.newPage();
  let releaseStructures;
  const hold = new Promise(resolve => { releaseStructures = resolve; });
  await page.route("**/NorthWildwoodNSI2026Structures.geojson?*", async route => {
    await page.evaluate(() => { window.structureRequests++; });
    await hold;
    await route.continue().catch(() => {});
  });
  try {
    await waitForMap(page);
    await page.waitForFunction(() => structureRequests === 1, null, { timeout: 15_000 });
    const toggle = page.locator("#nsiStructuresToggle");
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
    assert.equal(await page.evaluate(() => nsiStructuresLayer), null);
    await toggle.click();
    await toggle.click();
    releaseStructures();
    await page.evaluate(async () => { await nsiStructureLoadPromise; });
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
    assert.equal(await page.locator("#structuralImpactsKey").isVisible(), false);
    const start = Date.now();
    await toggle.click();
    await page.waitForFunction(() => nsiStructuresLayer && map.hasLayer(nsiStructuresLayer));
    const result = await page.evaluate(() => ({ requests: structureRequests, points: nsiStructuresLayer.getLayers().length }));
    assert.equal(result.requests, 1);
    assert.ok(result.points > 3000);
    assert.equal(await page.locator("#structuralImpactsKey").isVisible(), true);
    report.structure = { ...result, cachedEnableMs: Date.now() - start, cancellationKeptLayerOff: true };
  } finally {
    releaseStructures();
    await context.close();
  }
}

try {
  const profiles = [
    { name: "desktop-1366", width: 1366, height: 768, dpr: 1 },
    { name: "desktop-1920", width: 1920, height: 1080, dpr: 1.25 },
    { name: "phone-390", width: 390, height: 844, dpr: 2 }
  ];
  for (const profile of profiles) {
    if (!baseline || profile.width > 900) await testCalendar(profile);
  }
  if (!baseline) await testStructureWarmup();
} finally {
  await browser.close();
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "help-and-loading.json"), JSON.stringify(report, null, 2) + "\n");
  }
  console.log(JSON.stringify(report, null, 2));
}
