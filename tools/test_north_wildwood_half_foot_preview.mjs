import assert from "node:assert/strict";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const name = process.env.NWW_BROWSER || "chromium";
const browser = await playwright[name === "edge" ? "chromium" : name].launch({
  headless: true, ...(name === "edge" ? { channel: "msedge" } : {})
});
const target = new URL("./assets/half-foot/index.html", process.env.NWW_TEST_URL || "http://127.0.0.1:8765/index.html");
try {
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 500, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(target.href, { waitUntil: "domcontentloaded" });
      await page.locator('[data-stage="3.5"]').waitFor({ timeout: 30_000 });
      assert.ok(await page.locator(".half-foot-tile").count() > 0);
      await page.getByRole("button", { name: "Zoom to half-foot detail" }).click();
      await page.locator('[data-cell-size-ft="0.5"]').waitFor({ timeout: 30_000 });
      const images = await page.locator(".half-foot-tile").evaluateAll(async nodes => Promise.all(nodes.map(async image => {
        const response = await fetch(image.src);
        const header = new Uint8Array((await response.arrayBuffer()).slice(8, 16));
        return [image.naturalWidth, image.naturalHeight, response.headers.get("content-type"),
          String.fromCharCode(...header).startsWith("WEBPVP8L")];
      })));
      assert.ok(images.length > 0);
      for (const image of images) assert.deepEqual(image, [512, 512, "image/webp", true]);
      await page.locator("#stage").press("ArrowRight");
      await page.locator('[data-stage="3.6"]').waitFor({ timeout: 30_000 });
      await page.locator("#map").click({ position: { x: Math.round(viewport.width * 0.52),
        y: Math.round(viewport.height * 0.4) } });
      const reading = page.locator(".leaflet-popup-content");
      await reading.getByText(/0.5-ft cell/).waitFor({ timeout: 30_000 });
      assert.deepEqual(errors, []);
      console.log(`${name} ${viewport.width}×${viewport.height}: ${images.length} native lossless WebP tiles and half-foot point query`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
