// A real browser verifies the shared pill theme without changing the slider's size.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const name = process.env.NWW_BROWSER || "chromium";
const engine = playwright[name === "edge" ? "chromium" : name];
const browser = await engine.launch({
  headless: true,
  ...(name === "edge" ? { channel: "msedge" } : {}),
  ...(name === "chromium" && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  ...(name === "chromium" && process.env.NWW_CHROMIUM_CHANNEL ? { channel: process.env.NWW_CHROMIUM_CHANNEL } : {}),
  ...(["chromium", "edge"].includes(name) ? { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } : {})
});
const url = process.env.NWW_TEST_URL || "http://127.0.0.1:8792/index.html";
const evidence = [];
const output = process.env.NWW_AUDIT_OUTPUT;
const profiles = [
  { name: "desktop", width: 1512, height: 945, touch: false },
  { name: "laptop", width: 1366, height: 768, touch: false },
  { name: "short laptop", width: 1280, height: 720, touch: false },
  { name: "tablet portrait", width: 820, height: 1180, touch: true },
  { name: "tablet landscape", width: 1180, height: 820, touch: true },
  { name: "compact phone", width: 360, height: 780, touch: true }
];

try {
  for (const profile of profiles) {
    const context = await browser.newContext({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      ...(name === "firefox" ? {} : { isMobile: profile.touch })
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => document.body.classList.contains("nw-app-ready")
      && !document.body.classList.contains("nw-app-loading")
      && document.querySelectorAll("#topTideList .top-tide-item").length === 3, {}, { timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    const state = await page.evaluate(() => {
      const show = selector => [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length);
      const css = selector => getComputedStyle(document.querySelector(selector));
      const dock = document.getElementById("timelineDock");
      const slider = document.getElementById("hourSlider");
      const keys = show("#timelineFloodKey .timeline-key-label");
      const keyRects = keys.flatMap(el => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return Array.from(text.getClientRects());
      });
      const dockRect = dock.getBoundingClientRect();
      return {
        dockHeight: dockRect.height,
        singleReading: slider.min === slider.max,
        compactSingleReading: dock.dataset.singleTimelineTime === "true",
        box: { x: dockRect.x, y: dockRect.y, right: dockRect.right, bottom: dockRect.bottom },
        viewport: [innerWidth, innerHeight],
        wideEnough: keyRects.every(rect => rect.left >= dockRect.left && rect.right <= dockRect.right &&
          rect.top >= dockRect.top && rect.bottom <= dockRect.bottom),
        overlap: keyRects.some((rect, i) => keyRects.slice(0, i).some(other =>
          rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)),
        labels: keys.map(el => [el.textContent, getComputedStyle(el).fontSize, getComputedStyle(el).fontFamily]),
        swatch: css("#timelineFloodKey .timeline-key-swatch").width,
        dockTheme: [css("#timelineDock").backgroundColor, css("#timelineDock").borderTopColor],
        inter: [...document.fonts].some(font => font.family === "Inter" && font.status === "loaded"),
        labelsOrder: [...document.querySelectorAll(".layers-card .layer-name")].map(el => el.textContent),
        activeRailTides: show("#topTideList .top-tide-item").length,
        hasRootScroll: document.documentElement.scrollWidth > innerWidth + 1
      };
    });
    assert.deepEqual(state.dockTheme, ["rgb(17, 24, 38)", "rgba(191, 219, 254, 0.22)"]);
    assert.equal(state.compactSingleReading, state.singleReading);
    const touchDockHeight = state.singleReading ? 130 : 154;
    assert.equal(state.dockHeight, profile.touch ? touchDockHeight : 112);
    assert.equal(state.swatch, profile.touch ? "10px" : "12px");
    assert.ok(state.inter && state.wideEnough && !state.overlap && !state.hasRootScroll, JSON.stringify(state));
    assert.ok(state.box.x >= 0 && state.box.y >= 0 && state.box.right <= state.viewport[0] && state.box.bottom <= state.viewport[1]);
    assert.deepEqual(state.labels.map(row => row[0]), ["No Flooding", "Minor", "Moderate", "Major"]);
    assert.ok(state.labels.every(row => parseFloat(row[1]) >= (profile.touch ? 9 : 11) && row[2].includes("Inter")),
      `Keep the loaded Inter font and readable severity text at ${profile.width}×${profile.height}`);
    assert.deepEqual(state.labelsOrder, ["Structural Impacts", "Buildings", "Parcel Boundaries", "Flooded Roads", "Road Names", "Cameras"]);
    if (profile.touch) {
      await page.locator("#mobileControlsToggle").click();
      await page.getByRole("tab", { name: "Flood data" }).click();
      await page.locator("#observedDataBtn").click();
    }
    const list = page.locator(profile.touch ? "#topTideListMobile" : "#topTideList");
    const more = list.getByRole("button", { name: "Show more", exact: true });
    await more.waitFor({ state: "visible", timeout: 15000 });
    assert.deepEqual(await list.locator(".top-tide-item:visible .top-tide-rank").allTextContents(), ["#1", "#2", "#3"]);
    assert.equal(await more.locator(".unified-more-plus").textContent(), "+");
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    const listFits = await list.evaluate(list => {
      const bounds = list.getBoundingClientRect();
      const card = list.closest("section").getBoundingClientRect();
      return list.scrollHeight <= list.clientHeight + 1
        && bounds.bottom <= card.bottom + 1
        && [...list.querySelectorAll("button")].every(item => item.getBoundingClientRect().bottom <= bounds.bottom + 1);
    });
    assert.ok(listFits, "The three rows and plus button fit inside the preview");
    if (profile.touch) await more.tap();
    else {
      await more.focus();
      await page.keyboard.press("Enter");
    }
    const tidesDialog = page.locator("#topTidesModal");
    await tidesDialog.waitFor({ state: "visible" });
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await tidesDialog.locator(".top-tide-rank").allTextContents(),
      Array.from({ length: 10 }, (_, index) => `#${index + 1}`));
    const closeTides = tidesDialog.getByRole("button", { name: "Close top floods popup" });
    assert.equal(await closeTides.evaluate(button => document.activeElement === button), true);
    const tideClose = await closeTides.evaluate(button => {
      const stroke = getComputedStyle(button, "::before");
      return [stroke.width, stroke.height, button.offsetWidth, button.offsetHeight];
    });
    const target = profile.touch ? 44 : 36;
    assert.deepEqual(tideClose, ["16px", "2px", target, target]);
    if (profile.touch) await closeTides.tap();
    else await page.keyboard.press("Escape");
    await tidesDialog.waitFor({ state: "hidden" });
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    await page.waitForFunction(selector => document.activeElement === document.querySelector(selector),
      (profile.touch ? "#topTideListMobile" : "#topTideList") + " .top-tide-more-btn");
    if (profile.touch) await page.getByRole("tab", { name: "Tools" }).click();
    await page.locator("#openDownloadModalBtn").click();
    const controls = await page.evaluate(() => {
      const card = document.querySelector(".download-modal-card");
      const close = document.getElementById("downloadModalCloseBtn");
      const closeStyle = getComputedStyle(close, "::before");
      const rect = card.getBoundingClientRect();
      const hit = close.getBoundingClientRect();
      return {
        visible: rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
        closeWidth: closeStyle.width, closeStroke: closeStyle.height,
        target: [close.offsetWidth, close.offsetHeight],
        reachable: close.contains(document.elementFromPoint(hit.x + hit.width/2, hit.y + hit.height/2)),
        theme: [getComputedStyle(card).backgroundColor, getComputedStyle(card).borderTopColor]
      };
    });
    assert.ok(controls.visible && controls.reachable, JSON.stringify(controls));
    assert.deepEqual([controls.closeWidth, controls.closeStroke, ...controls.target], tideClose);
    assert.deepEqual(controls.theme, state.dockTheme);
    await page.locator("#downloadModalCloseBtn").click();
    evidence.push({ profile: profile.name, ...state, export: controls });
    await context.close();
  }
} finally {
  await browser.close();
  if (output) {
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, `overnight-pills-${name}.json`), JSON.stringify(evidence, null, 2));
  }
}
console.log(`Checked the shared pill theme, fixed dock size, three-flood preview, full ranking, and export at ${evidence.length} ${name} viewports.`);
