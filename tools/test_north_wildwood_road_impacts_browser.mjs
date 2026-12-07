import { openLayerGroup } from './browser_layers.mjs';
import assert from "node:assert/strict";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.NWW_BROWSER || "chromium";
const browser = await playwright[engine].launch({ headless: true,
  ...(engine === "chromium" && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const url = process.env.NWW_TEST_URL || "http://127.0.0.1:8765/index.html";
const viewports = [
  { width: 1366, height: 768, touch: false },
  { width: 280, height: 653, touch: true },
  { width: 568, height: 320, touch: true }
];
const roadPath = "**/assets/roads/north-wildwood-road-centerlines.geojson";

try {
  for (const { width, height, touch } of viewports) {
    const page = await browser.newPage({ viewport: { width, height }, ...(engine === 'firefox' ? {} : { isMobile: touch }), hasTouch: touch, reducedMotion: "reduce" });
    let releaseOutage;
    try {
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      let requests = 0;
      let receiveOutage;
      const outage = new Promise(resolve => { releaseOutage = resolve; });
      const requested = new Promise(resolve => { receiveOutage = resolve; });
      await page.route(roadPath, async route => {
        if (++requests !== 1) return route.continue();
        receiveOutage();
        await outage;
        return route.fulfill({ status: 503, contentType: "text/plain", body: "Injected transient road data outage" });
      });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
      await page.waitForFunction(() => document.body.classList.contains("nw-app-ready") &&
        document.getElementById("nwSiteLoader").hidden && floodFrameState === "ready", null, { timeout: 90000 });

      const toggle = page.locator("#roadImpactsToggle");
      const key = page.locator("#roadImpactsKey");
      const status = page.locator("#roadImpactsStatus");
      const activate = () => touch ? toggle.tap() : toggle.press("Space");
      const openLayers = async () => {
        if (touch) {
          await page.locator("#mobileControlsToggle").tap();
          const tab = page.getByRole("tab", { name: "Map layers" });
          if (await tab.getAttribute("aria-selected") !== "true") await tab.tap();
        }
        await openLayerGroup(page, "Transportation");
      };
      const closeLayers = async () => {
        if (touch) await page.locator("#mobileControlsClose").tap();
      };
      const waitState = state => page.waitForFunction(value =>
        document.body.dataset.roadImpactsState === value, state, { timeout: 30000 });
      assert.equal(requests, 0, "road data remains lazy");
      assert.equal(await key.isVisible(), false);

      await openLayers();
      await activate();
      await waitState("loading");
      await requested;
      await closeLayers();
      assert.equal(await page.locator("body").getAttribute("data-road-impacts-state"), "loading",
        "The actual road request remains pending until the test releases it");
      assert.equal(await status.isVisible(), false, "Pending road loading text stays hidden");
      assert.equal(await key.locator(".road-impacts-swatch").isVisible(), false);
      releaseOutage();
      await waitState("failed");
      assert.equal(await toggle.getAttribute("aria-checked"), "true");
      assert.match(await status.textContent(), /Toggle off\/on to retry/);
      assert.equal(await status.evaluate(el => {
        const box = el.getBoundingClientRect();
        const dock = el.closest("#timelineDock").getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(el);
        const rows = Array.from(text.getClientRects());
        const tolerance = 1;
        // The mobile warning may wrap past its immediate inline key box.
        // Check the painted text against the viewport and real clipping boxes.
        return getComputedStyle(el).clip === "auto" && box.width > 1 && box.height > 1 && rows.length > 0 &&
          rows.every(row => {
            if (row.left < Math.max(dock.left, 0) - tolerance || row.right > Math.min(dock.right, innerWidth) + tolerance ||
                row.top < Math.max(dock.top, 0) - tolerance || row.bottom > Math.min(dock.bottom, innerHeight) + tolerance) return false;
            for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
              const style = getComputedStyle(ancestor);
              const bounds = ancestor.getBoundingClientRect();
              if (style.overflowX !== "visible" && (row.left < bounds.left - tolerance || row.right > bounds.right + tolerance)) return false;
              if (style.overflowY !== "visible" && (row.top < bounds.top - tolerance || row.bottom > bounds.bottom + tolerance)) return false;
            }
            return true;
          });
      }), true, "the full failure warning stays visible in the timeline dock");
      assert.equal(await key.locator(".road-impacts-swatch").isVisible(), false);
      assert.equal(await key.locator(".road-impacts-label").isVisible(), false);
      assert.equal(requests, 1);

      await openLayers();
      await activate();
      await activate();
      await waitState("ready");
      await closeLayers();
      assert.equal(requests, 2);
      assert.equal(await key.locator(".road-impacts-swatch").isVisible(), true);
      const label = key.locator(".road-impacts-label");
      assert.equal(await label.count(), 1);
      assert.equal(await label.isVisible(), true);
      assert.equal(await label.textContent(), "Roads With 6+ Inches of Water");
      assert.equal(await status.evaluate(el => el.getBoundingClientRect().width), 1);

      await openLayers();
      const overlayHelp = page.locator("#overlayHelpBtn");
      if (touch) await overlayHelp.tap();
      else await overlayHelp.press("Enter");
      const info = page.locator("#infoModal");
      await info.waitFor();
      assert.match(await info.locator("#infoModalBody").textContent(), /Flooded Roads.*modeled surface below the deck/s);
      await page.keyboard.press("Escape");
      await info.waitFor({ state: "hidden" });
      assert.deepEqual(errors, []);
      console.log(`${engine} ${width}×${height} shows the road failure and restores the ordinary key after retry.`);
    } finally {
      releaseOutage?.();
      await page.close();
    }
  }
} finally {
  await browser.close();
}
