import assert from "node:assert/strict";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.NWW_BROWSER || "chromium";
const browser = await playwright[engine].launch({
  headless: true,
  ...(engine === "chromium" && process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {})
});

try {
  const page = await browser.newPage({viewport: {width: 1100, height: 760}, reducedMotion: "reduce"});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(process.env.NWW_TEST_URL || "http://127.0.0.1:8765/index.html", {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => document.body.classList.contains("nw-app-ready") &&
    document.querySelector("#nwSiteLoader").hidden, null, {timeout: 90000});
  await page.locator("#openDownloadModalBtn").click();
  const popup = page.locator("#nwwExportDateTimePicker");

  for (const control of ["CalendarBtn", "TimeButton"]) {
    await page.setViewportSize({width: 1100, height: 760});
    await page.locator("#downloadStart" + control).press("Enter");
    await popup.locator(".nww-picker-key").waitFor();
    for (const width of [390, 320, 280, 240, 200]) {
      await page.setViewportSize({width, height: 650});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const measurements = await popup.evaluate(panel => {
        const bounds = element => {
          const rect = element.getBoundingClientRect();
          return [rect.left, rect.right];
        };
        return {
          horizontalOverflow: panel.scrollWidth - panel.clientWidth,
          boxes: [panel, ...panel.querySelectorAll(".calendar-key-item,.nww-picker-navigation > *,[data-date],.nww-picker-head button")].map(bounds)
        };
      });
      assert.ok(measurements.horizontalOverflow <= 1, control + " scrolls horizontally at " + width);
      for (const [left, right] of measurements.boxes) {
        assert.ok(left >= 0 && right <= width + 1, control + " extends past the viewport at " + width);
      }
    }
    await page.keyboard.press("Escape");
  }

  await page.setViewportSize({width: 1100, height: 760});
  await page.locator("#downloadStartCalendarBtn").press("Enter");
  await popup.locator(".nww-picker-navigation").waitFor();
  const cost = await page.evaluate(async () => {
    await ensureExportArchiveAvailability();
    const original = getExportDayKeyFromDate;
    let calls = 0;
    getExportDayKeyFromDate = (...args) => { calls++; return original(...args); };
    try {
      document.querySelector('#nwwExportDateTimePicker [aria-label="Previous month"]').click();
      return {
        calls, hours: getForecastExportEntriesLimited().length,
        available: document.querySelectorAll("#nwwExportDateTimePicker button[data-date]:not(:disabled)").length
      };
    } finally {
      getExportDayKeyFromDate = original;
    }
  });
  assert.ok(cost.available > 0, "An archived month must be available");
  assert.ok(cost.calls <= cost.hours + 65, "Each forecast time is converted once for the month");
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    exportRangeNeedsObservedArchive = () => true;
    ensureObservedArchiveRange = () => new Promise(resolve => { window.finishPickerArchiveRead = resolve; });
  });
  await page.locator("#downloadStartTimeButton").press("Enter");
  await popup.locator('[role="option"]:not(:disabled)').first().waitFor();
  await page.keyboard.press("Shift+Tab");
  const close = popup.getByRole("button", {name: "Close date and time picker"});
  assert.ok(await close.evaluate(element => document.activeElement === element));
  // Let the picker refresh the actual list after its archive promise resolves.
  const retiredChoice = await popup.locator('[role="option"]').first().elementHandle();
  await page.evaluate(() => window.finishPickerArchiveRead());
  await retiredChoice.waitForElementState("hidden");
  assert.ok(await close.evaluate(element => document.activeElement === element),
    "Archive completion must preserve focus on Close");
  assert.equal(await popup.locator('[role="option"][tabindex="0"]').count(), 1);
  await close.press("Enter");
  assert.equal(await popup.count(), 0);
  assert.deepEqual(errors, []);
  console.log(engine, "passed Export date/time geometry, archive focus, and per-month conversion checks.", cost);
} finally {
  await browser.close();
}
