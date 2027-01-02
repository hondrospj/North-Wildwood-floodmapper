import { openLayerGroup } from './browser_layers.mjs';
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
    assert.deepEqual(dimensions.button, onDesktop ? [28, 28] : [44, 44]);
    assert.ok(dimensions.mask);
    assert.deepEqual(dimensions.vector, [8.5, 13]);
    assert.equal(dimensions.mask, report.help[0]?.mask ?? dimensions.mask);
  }
  report.help.push({ ...profile, ...dimensions });
  return page.locator(id);
}

async function testTinyCalendar(page, modal, help) {
  const viewport = page.viewportSize();
  const results = [];
  try {
    for (const width of [200, 240]) {
      await page.setViewportSize({ width, height: 550 });
      await help.press("Enter");
      const geometry = await modal.locator(".nww-calendar-dialog").evaluate(card => {
        const dialog = card.getBoundingClientRect();
        const text = element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return range.getBoundingClientRect();
        };
        const keys = [...card.querySelectorAll(".calendar-key-item")].map(key => ({
          label: key.textContent.trim(), left: text(key).left, right: text(key).right
        }));
        const weekdays = [...card.querySelectorAll(".calendar-head div")].map(text);
        const month = document.createRange();
        month.selectNodeContents(card.querySelector("#monthLabel"));
        const controls = [...card.querySelectorAll(".nww-calendar-heading-actions button")]
          .map(button => ({ left: button.getBoundingClientRect().left, right: button.getBoundingClientRect().right }));
        return {
          left: dialog.left, right: dialog.right, overflow: card.scrollWidth - card.clientWidth,
          labels: keys.map(key => key.label), controlsFit: [...keys, ...controls]
            .every(box => box.left >= dialog.left - 1 && box.right <= dialog.right + 1),
          weekdaysOverlap: weekdays.some((day, i) => i > 0 && weekdays[i - 1].right > day.left + 0.5),
          monthLines: month.getClientRects().length
        };
      });
      assert.equal(geometry.overflow, 0, JSON.stringify(geometry));
      assert.equal(geometry.controlsFit, true);
      assert.equal(geometry.weekdaysOverlap, false);
      assert.equal(geometry.monthLines, 1);
      assert.deepEqual(geometry.labels, ["Minor", "Moderate", "Major"]);
      const key = modal.locator(".calendar-key");
      await key.scrollIntoViewIfNeeded();
      assert.equal(await key.evaluate(element => {
        const keyBounds = element.getBoundingClientRect();
        const card = element.closest(".nww-calendar-dialog").getBoundingClientRect();
        return keyBounds.top >= card.top && keyBounds.bottom <= card.bottom;
      }), true);
      results.push({ width, ...geometry });
      await help.press("Enter");
    }
  } finally {
    await page.setViewportSize(viewport);
  }
  return results;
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
    assert.equal(title, baseline ? "Choose a past date" : "Choose A Past Date");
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
      if (profile.width === 390) report.tinyCalendar = await testTinyCalendar(page, modal, help);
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

async function testLateGaugeReplay() {
  const archive = JSON.parse(await readFile(new URL("../observed_archive_index.json", import.meta.url)));
  const published = archive.days.findLast(day => Number.isFinite(day.p)).d;
  report.liveReplay = [];

  for (const scenario of ["new day", "updated day", "explicit date"]) {
    const date = new Date(published + "T20:00:00Z");
    if (scenario !== "updated day") date.setUTCDate(date.getUTCDate() + 1);
    const today = date.toISOString().slice(0, 10);
    const newReading = today + "T19:00:00.000Z";
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/New_York" });
    const page = await context.newPage();
    await page.clock.setFixedTime(date);
    let release, responses = 0;
    const hold = new Promise(resolve => { release = resolve; });
    await page.route("https://waterservices.usgs.gov/nwis/iv/**", async route => {
      await hold;
      const params = new URL(route.request().url()).searchParams;
      await route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: { value: { timeSeries: [{
          sourceInfo: { siteCode: [{ value: params.get("sites") }] },
          variable: { variableCode: [{ value: params.get("parameterCd") }] },
          values: [{ value: [{ dateTime: newReading, value: "3.12" }] }]
        }] } }
      }).catch(() => {});
      responses++;
    });
    try {
      await waitForMap(page);
      await page.locator("#observedDataBtn").click();
      await page.waitForFunction(day => selectedObservedDate === day && floodFrameState === "ready" &&
        !loadObservedDay.pendingSelection && currentSeriesHours.some(entry => Number.isFinite(getStageValue(entry))),
      published, { timeout: 30_000 });
      let selected = published;
      if (scenario === "explicit date") {
        await page.locator("#observedCalendarOpenBtn").click();
        await page.locator("#prevMonthBtn").click();
        const choice = page.locator("#calendarGrid button:not(:disabled)").nth(6);
        selected = await choice.getAttribute("data-observed-date");
        await choice.click();
        await page.waitForFunction(day => selectedObservedDate === day && floodFrameState === "ready" &&
          !loadObservedDay.pendingSelection, selected, { timeout: 30_000 });
      }
      assert.equal(responses, 0, "The archive frame or explicit date must display before live data arrives");
      release();
      await page.waitForFunction(day => getObservedDayRecord(day)?.liveBackfilled, today, { timeout: 30_000 });
      if (scenario === "explicit date") {
        await page.evaluate(async () => { await backgroundDataPromise; });
        assert.equal(await page.evaluate(() => selectedObservedDate), selected);
      } else {
        await page.waitForFunction(({ today, newReading }) =>
          selectedObservedDate === today && floodFrameState === "ready" && !loadObservedDay.pendingSelection &&
          currentRawSeriesHours.some(entry => entryTimeMs(entry) === Date.parse(newReading) && getStageValue(entry) === 3.12),
        { today, newReading }, { timeout: 30_000 });
      }
      report.liveReplay.push({ scenario, published, today, selected: await page.evaluate(() => selectedObservedDate), responses });
    } finally {
      release();
      await context.close();
    }
  }
}

async function testStructureOnDemand() {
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
    assert.equal(await page.evaluate(() => structureRequests), 0);
    await openLayerGroup(page, 'Buildings & Property');
    const toggle = page.locator("#nsiStructuresToggle");
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
    assert.equal(await page.evaluate(() => nsiStructuresLayer), null);
    assert.equal(await page.evaluate(() => nsiStructureLoadPromise), null);
    await toggle.click();
    await page.waitForFunction(() => structureRequests === 1, null, { timeout: 15_000 });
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

// Exercise the same shared icon styles with the public profile loaded first.
async function testPublishedHelp() {
  const page = await browser.newPage();
  try {
    const read = name => readFile(new URL(name, import.meta.url), 'utf8');
    const profile = await read('./coastal/history/profile.css');
    const controls = await read('./app/styles/style-053.css');
    await page.setContent(`<!doctype html><style>${profile}</style><style>${controls}</style>
      <button class="help-btn"><span class="help-glyph" aria-hidden="true"></span></button>
      <details class="property-help"><summary><span class="help-glyph"></span></summary></details>`);
    for (const platform of ['os-mac','os-windows']) {
      await page.evaluate(name => document.documentElement.className = name, platform);
      for (const target of ['.help-btn','.property-help > summary']) {
        const button = await page.locator(target).boundingBox();
        const mark = await page.locator(target + ' .help-glyph').boundingBox();
        assert.deepEqual([button.width,button.height,mark.width,mark.height], [28,28,8.5,13]);
        assert.ok(Math.abs(mark.x + mark.width/2 - button.x - button.width/2) <= 0.5);
        assert.ok(Math.abs(mark.y + mark.height/2 - button.y - button.height/2) <= 0.5);
      }
    }
    report.publishedHelp = 'Shared on both desktop platforms';
  } finally {
    await page.close();
  }
}

try {
  if (!baseline) await testPublishedHelp();
  const profiles = [
    { name: "desktop-1366", width: 1366, height: 768, dpr: 1 },
    { name: "desktop-1920", width: 1920, height: 1080, dpr: 1.25 },
    { name: "phone-390", width: 390, height: 844, dpr: 2 }
  ];
  for (const profile of profiles) {
    if (!baseline || profile.width > 900) await testCalendar(profile);
  }
  if (!baseline) {
    await testStructureOnDemand();
    await testLateGaugeReplay();
  }
} finally {
  await browser.close();
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "help-and-loading.json"), JSON.stringify(report, null, 2) + "\n");
  }
  console.log(JSON.stringify(report, null, 2));
}
