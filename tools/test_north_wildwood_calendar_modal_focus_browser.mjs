import assert from "node:assert/strict";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.NWW_BROWSER || "chromium";
const browser = await playwright[engine].launch({ headless: true,
  ...(engine === "chromium" && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const url = process.env.NWW_TEST_URL || "http://127.0.0.1:8765/index.html";
const results = [];

async function testDelayedObservations(scenario, viewport) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce", timezoneId: "America/New_York" });
  const result = { engine, scenario, viewport, pageErrors: [] };
  page.on("pageerror", error => result.pageErrors.push(error.message));
  let releaseGauge;
  const holdGauge = new Promise(resolve => { releaseGauge = resolve; });
  let gaugeResponses = 0;
  await page.route("https://waterservices.usgs.gov/nwis/iv/**", async route => {
    await holdGauge;
    await route.fulfill({
      json: { value: { timeSeries: [] } },
      headers: { "access-control-allow-origin": "*" },
    });
    gaugeResponses++;
  });

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => document.body.classList.contains("nw-app-ready"), null, { timeout: 90000 });
    const controls = page.locator("#mobileControlsToggle");
    if (await controls.isVisible()) await controls.click();
    await page.locator("#observedDataBtn").click();
    await page.locator("#observedCalendarOpenBtn").click();
    const calendar = page.locator("#observedCalendarModal");
    const freshness = page.locator("#observedCalendarFreshness");
    await calendar.waitFor({ state: "visible" });
    await freshness.waitFor({ state: "visible" });

    async function finishRefresh() {
      assert.equal(gaugeResponses, 0, "The browser has not received the late live response yet");
      releaseGauge();
      await page.evaluate(() => backgroundDataPromise);
      await freshness.waitFor({ state: "hidden" });
      assert.ok(gaugeResponses > 0, "The held live response completed");
    }

    if (scenario === "month picker") {
      await page.locator("#calendarTitleBtn").click();
      const picker = page.locator("#calendarPopover");
      const month = page.locator("#monthSelect");
      const year = page.locator("#yearSelect");
      const currentYear = await year.inputValue();
      const targetYear = await year.locator("option").evaluateAll((options, currentYear) =>
        options.map(option => option.value).findLast(value => value !== currentYear), currentYear);
      assert.ok(targetYear, "The published archive includes multiple years");
      await month.selectOption("10");
      await year.selectOption(targetYear);
      await year.focus();
      await finishRefresh();
      assert.equal(await picker.isVisible(), true, "The month picker stays open through the refresh");
      assert.equal(await month.inputValue(), "10", "The uncommitted month is retained");
      assert.equal(await year.inputValue(), targetYear, "The uncommitted year is retained");
      assert.equal(await page.evaluate(() => document.activeElement.id), "yearSelect");
      await page.locator("#calendarGoBtn").click();
      await picker.waitFor({ state: "hidden" });
      await page.waitForFunction(expected => currentMonthKey === expected, targetYear + "-10");
      assert.equal(await calendar.isVisible(), true, "Go commits the month within the still-open calendar");
    } else {
      const previousMonth = page.locator("#prevMonthBtn");
      await previousMonth.click();
      const day = page.locator("#calendarGrid button:not(:disabled)").nth(8);
      const label = (await day.getAttribute("title")).split(" • ")[0];
      const expectDate = () => page.waitForFunction(label => selectedObservedDate &&
        formatSelectedObservedDate(selectedObservedDate) === label && floodFrameState === "ready",
      label, { timeout: 15000 });

      if (scenario === "focused day") {
        await day.focus();
        const selectedDay = await day.elementHandle();
        try {
          await finishRefresh();
          assert.equal(await selectedDay.evaluate(button => button.isConnected && document.activeElement === button),
            true, "A usable day remains the same focused DOM node when observations arrive");
          await page.keyboard.press("Enter");
          await expectDate();
        } finally {
          await selectedDay.dispose();
        }
      } else {
        await day.click();
        await expectDate();
        const play = page.locator("#playBtn");
        await play.click();
        const playback = () => page.evaluate(() => ({
          date: selectedObservedDate,
          generation: playbackGeneration,
          index: currentHourIndex,
          playing: document.getElementById("playBtn").getAttribute("aria-label")?.startsWith("Pause"),
          stages: currentSeriesHours.map(entry => getStageValue(entry)),
        }));
        const before = await playback();
        assert.equal(before.playing, true);
        assert.ok(before.stages.some(Number.isFinite), "The selected historic date has observed readings");
        await finishRefresh();
        const refreshed = await playback();
        assert.equal(refreshed.generation, before.generation);
        await page.waitForFunction(index => currentHourIndex !== index, refreshed.index);
        const after = await playback();
        assert.equal(after.playing, true);
        assert.equal(after.date, before.date);
        assert.deepEqual(after.stages, before.stages);
        await play.click();
      }
    }
    assert.deepEqual(result.pageErrors, []);
    result.passed = true;
  } catch (error) {
    result.failure = error.stack;
  } finally {
    releaseGauge();
    await page.close();
  }
  return result;
}

async function testColdArchiveCalendar() {
  const viewport = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  const result = { engine, scenario: "calendar before the canonical archive", viewport, pageErrors: [] };
  page.on("pageerror", error => result.pageErrors.push(error.message));
  let releaseArchive;
  const held = new Promise(resolve => { releaseArchive = resolve; });
  let archivePending = false;
  let indexRequests = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/observed_archive_index.json")) indexRequests++;
  });
  await page.route("**/canonical_daily_v2.json*", async route => {
    archivePending = true;
    await held;
    await route.continue();
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => document.body.classList.contains("nw-app-ready"), null, { timeout: 90000 });
    // Hidden phone controls should not fetch either archive. Opening the
    // drawer starts the rankings while Forecast still owns the map.
    await page.waitForFunction(() => document.body.dataset.backgroundDataWarmup === "on-demand");
    assert.equal(indexRequests, 0);
    assert.equal(archivePending, false);
    await page.locator("#mobileControlsToggle").click();
    await page.waitForFunction(() => currentDataMode === "forecast" && observedCalendarPreviewDays?.length > 0);
    assert.equal(indexRequests, 1, "The rank list and Past share the compact archive");
    // Load the March 1962 crest data while the primary calendar is still pending.
    await page.evaluate(() => ensureObservedArchiveForDate("1962-03-07"));
    assert.ok(await page.evaluate(() => {
      const replay = buildTopTideEvents("1962-03-07").find(event => event.dateKey === "1962-03-07")?.canonicalSeries;
      return replay?.length > 1 && replay[0].hydraulicAntecedents?.length > 0 &&
        Number.isFinite(getStageValue(replay.at(-1)));
    }), "The 1962 crest retains its measured replay and the same-gauge samples across midnight");
    await page.locator("#observedDataBtn").click();
    await page.locator("#observedCalendarOpenBtn").click();
    const days = page.locator("#calendarGrid button:not(:disabled)");
    await days.first().waitFor({ timeout: 10000 });
    assert.equal(archivePending, true, "The second archive request is held");
    assert.equal(await page.evaluate(() => currentMonthKey === observed15MinuteData.archiveEndDate.slice(0, 7)), true,
      "Past opens in the latest primary gauge month even when earlier surrogate data is ready");
    assert.match(await page.locator("#observedCalendarFreshness").textContent(), /full tide archive/);

    await page.locator("#calendarTitleBtn").click();
    const missing = await page.evaluate(() => {
      for (const year of document.getElementById("yearSelect").options) {
        for (let month = 1; month <= 12; month++) {
          if (!observedMonthKeys.includes(`${year.value}-${String(month).padStart(2, "0")}`)) {
            return { year: year.value, month: String(month) };
          }
        }
      }
    });
    assert.ok(missing, "The compact archive has a boundary year with unavailable months");
    await page.locator("#yearSelect").selectOption(missing.year);
    await page.locator("#monthSelect").selectOption(missing.month);
    await page.locator("#calendarGoBtn").click();
    await page.locator("#calendarMonthMessage").waitFor({ state: "visible" });
    assert.equal(await page.locator("#calendarPopover").isVisible(), true);
    await page.keyboard.press("Escape");

    await page.locator("#prevMonthBtn").click();
    const previousMonth = await page.locator("#monthLabel").textContent();
    const button = await days.nth(8).elementHandle();
    try {
      await button.focus();
      releaseArchive();
      await page.evaluate(() => backgroundDataPromise);
      await page.waitForFunction(() => selectedObservedDate && !loadObservedDay.pendingSelection, null, { timeout: 30000 });
      assert.equal(await page.locator("#monthLabel").textContent(), previousMonth);
      assert.equal(await button.evaluate(el => el.isConnected && document.activeElement === el), true,
        "The automatic initial replay keeps the visible month and its focused date");
    } finally {
      await button.dispose();
    }
    assert.deepEqual(result.pageErrors, []);
    result.passed = true;
  } catch (error) {
    result.failure = error.stack;
  } finally {
    releaseArchive();
    await page.close();
  }
  return result;
}

try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    const result = { engine, viewport, checks: [], pageErrors: [] };
    results.push(result);
    page.on("pageerror", error => result.pageErrors.push(error.message));
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
      await page.waitForFunction(() => document.body.classList.contains("nw-app-ready") &&
        document.getElementById("nwSiteLoader").hidden, null, { timeout: 90000 });
      const controls = page.locator("#mobileControlsToggle");
      if (await controls.isVisible()) await controls.click();
      await page.locator("#observedDataBtn").click();
      await page.locator("#observedCalendarOpenBtn").click();
      const calendar = page.locator("#observedCalendarModal");
      const month = page.locator("#calendarPopover");
      const opener = page.locator("#calendarTitleBtn");
      await page.locator("#observedCalendarCloseBtn:focus").waitFor({ state: "visible" });
      for (const activation of ["pointer", "keyboard"]) {
        if (activation === "pointer") await opener.click();
        else await opener.press("Enter");
        await page.locator("#calendarPopoverCloseBtn:focus").waitFor({ state: "visible" });
        assert.equal(await calendar.evaluate(el => el.inert), true, "The month picker owns modal focus");
        await page.keyboard.press("Escape");
        await month.waitFor({ state: "hidden" });
        assert.equal(await calendar.isVisible(), true, "Escape keeps the Past date calendar open");
        assert.equal(await calendar.evaluate(el => el.inert), false);
        const focus = await page.evaluate(() => document.activeElement.id);
        result.checks.push({ activation, focus });
        assert.equal(focus, "calendarTitleBtn", `${activation} Escape restores the month opener`);
      }
      assert.deepEqual(result.pageErrors, []);
      result.passed = true;
    } catch (error) { result.failure = error.stack; }
    finally { await page.close(); }
  }
  for (const [scenario, viewport] of [
    ["focused day", { width: 1280, height: 850 }],
    ["month picker", { width: 390, height: 844 }],
    ["active playback", { width: 1280, height: 850 }],
  ]) {
    results.push(await testDelayedObservations(scenario, viewport));
  }
  results.push(await testColdArchiveCalendar());
} finally { await browser.close(); }
console.log(JSON.stringify(results, null, 2));
if (results.some(result => !result.passed)) process.exitCode = 1;
