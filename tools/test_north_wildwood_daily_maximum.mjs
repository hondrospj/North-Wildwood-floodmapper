// Daily Max keeps the selected local date even if tomorrow's peak is closer.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const slider = { setAttribute() {} }, play = {};
const context = vm.createContext({
  URL, Intl, Date, console,
  window: { location: { href: "https://example.test/" } },
  document: {
    body: { dataset: {} },
    getElementById: id => id === "hourSlider" ? slider : id === "playBtn" ? play : null
  },
  isCompactFloodmapperLayout: () => true,
  clearExportAvailabilityCache() {}, updateDataModeButtons() {}
});
const run = source => vm.runInContext(source, context);
for (const part of ["00-configuration", "01-physics-manifests", "02-data-and-datums", "03-time-series",
  "04-observation-archives", "06-inundation-catalog", "18-flood-frame-rendering", "19-observed-history",
  "20-timeline-rendering", "21-forecast-and-observed-loading", "22-calendar-and-modes"]) {
  vm.runInContext(fs.readFileSync(new URL(`./app/runtime/${part}.js`, import.meta.url), "utf8"), context, { filename: part });
}
context.storms = JSON.parse(fs.readFileSync(new URL("../return_intervals.json", import.meta.url)));
run(`
  TOWN_CONFIG = { overlays: {} };
  stopPlayback = () => {};
  cancelPendingFloodFrame = () => ++lastRenderToken;
  toast = () => {};
  syncSliderBounds = () => {};
  renderTopTides = () => {};
  renderCalendar = async () => {};
  renderHour = async () => {};
  const rows = [
    { timeUtc: "2026-12-19T21:00:00Z", navd88StageFt: 1.72 },
    { timeUtc: "2026-12-20T04:00:00Z", navd88StageFt: -1.15 },
    { timeUtc: "2026-12-20T05:00:00Z", navd88StageFt: -0.75 },
    { timeUtc: "2026-12-20T09:00:00Z", navd88StageFt: 2.97 }
  ];
  forecastData = { hours: rows };
  currentSeriesHours = rows;
  currentHourIndex = 1;
  currentDataMode = currentViewType = "forecast";
`);
const selected = () => run("currentSeriesHours[currentHourIndex]");
await context.setTimelineIntervalMinutes(1440);
assert.equal(selected().observedDate, "2026-12-19", "11 PM EST is still the 19th despite its UTC date");
assert.equal(selected().navd88StageFt, 1.72);
await context.setTimelineIntervalMinutes(15);
assert.equal(selected().hourIndex, 16, "Leaving Daily Max returns to the actual peak time");
run('currentHourIndex = currentSeriesHours.findIndex(e => e.timeUtc === "2026-12-20T04:45:00.000Z")');
assert.equal(selected().minuteIndex, 45);
await context.setTimelineIntervalMinutes(1440);
assert.equal(selected().observedDate, "2026-12-19", "11:45 PM EST stays on the selected date");

run(`
  currentTimelineIntervalMinutes = 60;
  currentDataMode = "observed";
  currentViewType = "observed-day";
  selectedObservedDate = "2026-12-19";
  currentSeriesHours = rows;
  currentHourIndex = 1;
  ensureObservedArchiveForDate = async () => {};
  getObservedDayRecord = date => ({ date, peakNAVD88: 1.72 });
  buildObservedCanonicalSeries = () => rows.slice(0, 2);
  buildObservedDailyMaximumSeries = () => buildDailyMaximumSeries(rows);
  buildTopTideEvents = () => [];
`);
await context.setTimelineIntervalMinutes(1440);
assert.equal(selected().observedDate, "2026-12-19", "Past uses the selected calendar day");
assert.equal(selected().navd88StageFt, 1.72);

run('returnIntervalData = storms; currentDataMode = "return-interval"');
for (const interval of [15, 60, 1440]) {
  run(`currentTimelineIntervalMinutes = ${interval};
    currentSeriesHours = buildReturnIntervalDisplaySeries(storms.intervals[3].series15min);
    currentHourIndex = currentSeriesHours.length - 1;
    updateTimelineAccessibility();`);
  const last = run("currentHourIndex");
  assert.equal(last, interval === 1440 ? 0 : 1440 / interval);
  assert.equal(run("getTimelineSliderBounds().start"), 0, "The phone slider reaches the entire storm");
  assert.equal(context.formatTimelineDayLabel(selected()), "Day 1");
  assert.equal(play.disabled, interval === 1440);
  assert.equal(selected().offsetHours, interval === 1440 ? 0 : 12);
}
run("returnIntervalData = {windowHours: 48}");
assert.deepEqual([-24, -0.25, 0, 24].map(context.getReturnIntervalStormDay), [1, 1, 2, 2]);
console.log("Passed forecast and observed Daily Max date retention, modeled endpoints and mobile day bounds.");
