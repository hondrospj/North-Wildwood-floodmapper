import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = name => fs.readFileSync(new URL(name, root), "utf8");
const json = name => JSON.parse(read(name));
const config = JSON.parse(fs.readFileSync(new URL("./app/town-profile.json", import.meta.url), "utf8")).config;
const index = json("observed_archive_index.json");
const canonical = json("canonical_daily_v2.json");
const top = json("toptides.json");
const shard = json("observed_archive/stone-harbor/2026.json");
// The archive grows independently of this replay test. Compare rankings using
// the same historical window before and after loading the detailed series.
const archiveCutoff = "2026-10-31";
index.days = index.days.filter(day => day.d <= archiveCutoff);
canonical.days = canonical.days.filter(([date]) => date <= archiveCutoff);
top.toptides = top.toptides.filter(entry => entry.date <= archiveCutoff);
shard.days = shard.days.filter(day => day.d <= archiveCutoff);
const slider = { value: "0" };
const context = vm.createContext({
  URL, Date, Intl, Map, Set, Number, Math, Promise, console,
  window: { location: { href: "https://cupajoe.live/shorelysafe/floodmapper/north-wildwood/" } },
  document: { body: { dataset: {} }, getElementById: () => slider },
  config, index, canonical, top, shard,
  isCompactFloodmapperLayout: () => false,
  clearExportAvailabilityCache() {}
});
for (const part of ["00-configuration", "01-physics-manifests", "02-data-and-datums", "03-time-series", "04-observation-archives",
  "06-inundation-catalog", "18-flood-frame-rendering", "19-observed-history", "20-timeline-rendering", "21-forecast-and-observed-loading",
  "22-calendar-and-modes", "23-refresh-and-playback"]) {
  vm.runInContext(read(`tools/app/runtime/${part}.js`), context, { filename: part });
}
const run = source => vm.runInContext(source, context);
const ensureObservedArchiveForDate = context.ensureObservedArchiveForDate;
run(`
  TOWN_CONFIG = config;
  MINOR_FLOOD_FT = config.thresholds.navd88.minor;
  MODERATE_FLOOD_FT = config.thresholds.navd88.moderate;
  MAJOR_FLOOD_FT = config.thresholds.navd88.major;
  DATUM_OFFSETS = config.datums.offsets;
  observed15MinuteData = index;
  historicTopTideEntries = top.toptides.map(normalizeTopTidesJsonEntry).filter(Boolean);
`);

const ranking = () => JSON.parse(run("JSON.stringify(buildTopTideEvents().map(event => [event.dateKey, event.peakStage]))"));
const freshRanking = ranking();
const replayDate = "2026-09-26";
const replayRank = freshRanking.findIndex(([date]) => date === replayDate);
assert.equal(freshRanking.length, 10);
assert.deepEqual(freshRanking[replayRank], [replayDate, 5.77], "The indexed September crest must be listed before Past is opened");
assert.equal(run("observedData"), null, "Ranking must not require constructing the full history");
assert.equal(run("observed15MinuteDaysByDate.size"), 0, "Ranking must not download a replay year");
run("currentTimelineIntervalMinutes = 1440");
assert.deepEqual(ranking(), freshRanking, "Daily Max must preserve the unloaded index ranking");
run("currentTimelineIntervalMinutes = 60");

// Exercise the actual click loader from an index-only Top 10. All historical
// data is local; count detailed archive requests separately from index loading.
const replayRequests = [];
const renderedStages = [];
context.replayRequests = replayRequests;
context.renderedStages = renderedStages;
run(`
  stopPlayback = () => {};
  cancelPendingFloodFrame = () => ++lastRenderToken;
  updateDataModeButtons = () => {};
  setFloodFrameStatus = () => {};
  getOverlayRecord = async () => null;
  syncSliderBounds = () => {};
  populateCalendarSelectors = () => {};
  renderCalendar = async () => {};
  renderTopTides = () => {};
  scheduleHistoricalTopTideWarmup = () => {};
  renderHour = async index => { renderedStages.push(getStageValue(currentSeriesHours[index])); };
  warmRankedFloodArchive = async () => {
    observedData = buildObservedIndexFromCanonical(canonical);
    mergeObservedArchiveIndex(index, "stone-harbor");
    mergeHistoricalCrestsIntoObservedIndex();
    topTideEvents = buildTopTideEvents();
  };
  ensureObservedArchiveForDate = async date => {
    replayRequests.push(date);
    addArchiveShardDays(shard, "stone-harbor");
  };
  topTideEvents = buildTopTideEvents();
`);
await run(`loadTopTideEvent(${replayRank})`);
assert.deepEqual(replayRequests, [replayDate], "Selecting the indexed crest must load its replay on demand");
assert(run("currentRawSeriesHours.length") > 1, "The selected crest must become a detailed replay");
assert.equal(run("selectedObservedDate"), replayDate);
assert.equal(run("currentViewType"), "top-tide");
assert(renderedStages.length > 0);
assert.deepEqual(ranking(), freshRanking, "Loading the selected replay must not alter Top 10 dates or heights");
for (const interval of [15, 60, 1440]) {
  run(`currentTimelineIntervalMinutes = ${interval}`);
  assert.deepEqual(ranking(), freshRanking, `Rankings must remain stable at interval ${interval}`);
}

// These actual annual gauge-height peak instants were cross-checked against
// the USGS /peaks UTC fields. The legacy time_est field uses standard time.
for (const [date, utc] of [
  ["2009-11-13", "2009-11-13T10:24:00.000Z"],
  ["2011-08-27", "2011-08-28T00:36:00.000Z"],
  ["2011-10-29", "2011-10-29T15:42:00.000Z"],
  ["2012-10-29", "2012-10-30T01:36:00.000Z"],
  ["2014-04-29", "2014-04-30T02:06:00.000Z"],
  ["2014-12-09", "2014-12-09T15:18:00.000Z"],
]) {
  assert.equal(run(`getEntryESTDate(historicTopTideEntries.find(entry => entry.observedDate === "${date}")).toISOString()`), utc);
}
assert.equal(run('historicTopTideEntries.find(entry => entry.observedDate === "1962-03-07").timeUtc'), undefined);
context.sandyShard = json("observed_archive/stone-harbor/2012.json");
context.sandy = context.sandyShard.days.find(day => day.d === "2012-10-29");
run(`
  {
    const source = decodeObserved15MinuteDay(sandy);
    const crest = historicTopTideEntries.find(entry => entry.observedDate === sandy.d);
    const fitted = injectOfficialStoneHarborCrest(source, crest);
    if (JSON.stringify(fitted) !== JSON.stringify(source)) throw Error("Sandy's explicitly calibrated shape must remain intact");
    const missing = { timeUtc: "2011-08-28T00:30:00.000Z", navd88StageFt: null,
      isMissingObservedHour: true, isMissingTimelineFrame: true };
    const recorded = historicTopTideEntries.find(entry => entry.observedDate === "2011-08-27");
    const [restored] = injectOfficialStoneHarborCrest([missing], recorded);
    if (getStageValue(restored) !== 5.3 || restored.observationQuality !== "C" ||
        restored.isMissingObservedHour || restored.isMissingTimelineFrame || restored.isMeasuredQuarterHourArchive) {
      throw Error("A known official crest replacing a missing slot must carry crest provenance and a valid stage");
    }
  }
`);

run(`
  currentTimelineIntervalMinutes = 60;
  ensureObservedArchiveForDate = async () => addArchiveShardDays(sandyShard, "stone-harbor");
  topTideEvents = buildTopTideEvents();
`);
await run('loadTopTideEvent(topTideEvents.findIndex(event => event.dateKey === "2012-10-29"))');
assert.equal(run("currentSeriesHours.length"), 25, "Hourly replay should retain the 24 hourly samples and the off-hour crest");
assert.equal(run("currentSeriesHours[currentHourIndex].timeUtc"), "2012-10-30T01:36:00.000Z");
assert.equal(renderedStages.at(-1), 6.73, "Hourly replay should open at the listed Sandy crest");
assert.equal(run("currentSeriesHours[currentHourIndex - 1].timeUtc"), "2012-10-30T01:00:00.000Z");
assert.equal(run("currentSeriesHours[currentHourIndex + 1].timeUtc"), "2012-10-30T02:00:00.000Z");

// A detailed archive failure retains the indexed peak without claiming that
// the date-only value is an official, timed storm-tide crest.
run(`
  currentTimelineIntervalMinutes = 60;
  observed15MinuteDaysByDate = new Map();
  observedDaysCache = null;
  topTideEvents = buildTopTideEvents();
`);
const failedArchiveRequests = [];
context.ensureObservedArchiveForDate = ensureObservedArchiveForDate;
context.fetchJson = async url => {
  failedArchiveRequests.push(url);
  throw new Error("Archive is offline");
};
context.console = { ...console, warn() {} };
await run(`loadTopTideEvent(${replayRank})`);
assert.equal(failedArchiveRequests.length, 2, "Both the year shard and compact fallback must fail in this regression");
assert.equal(run("currentSeriesHours.length"), 1);
assert.equal(run("currentSeriesHours[0].isDailyPeakOnly"), true);
assert.deepEqual(ranking(), freshRanking, "Unavailable replay must retain indexed ranking");
const timelineElements = new Map();
context.document.getElementById = id => {
  if (!timelineElements.has(id)) timelineElements.set(id, { classList: { toggle() {}, remove() {} }, setAttribute() {} });
  return timelineElements.get(id);
};
run(`
  updateTimelineAccessibility = () => {};
  renderTimelineDays = () => {};
  updateDownloadSummary = () => {};
`);
context.requestAnimationFrame = () => {};
run("renderTimelineMeta(currentSeriesHours[0])");
assert.match(timelineElements.get("timelineMeta").textContent, /Only the daily peak water level/);
assert.doesNotMatch(timelineElements.get("timelineMeta").textContent, /storm-tide crest/);

run(`
  currentTimelineIntervalMinutes = 1440;
  ensureObservedArchiveForDate = async () => addArchiveShardDays(sandyShard, "stone-harbor");
  topTideEvents = buildTopTideEvents();
`);
await run('loadTopTideEvent(topTideEvents.findIndex(event => event.dateKey === "2012-10-29"))');
assert.equal(run("currentSeriesHours.length"), 1);
assert.equal(run("currentSeriesHours[0].isDailyMaximum"), true);
assert.ok(run("currentRawSeriesHours.length") > 1, "The daily maximum still has a detailed underlying replay");
run("renderTimelineMeta(currentSeriesHours[0])");
assert.doesNotMatch(timelineElements.get("timelineMeta").textContent, /Only the.*crest is available/);
assert.match(run("getSnapshotSubLabel(currentSeriesHours[0])"), /Daily Max.*record/i);

// A successful gauge response can contain numeric no-data sentinels. They are
// missing readings, while a real zero and a below-zero tide remain valid.
context.usgsPayload = { value: { timeSeries: [
  { variable: { noDataValue: -999999 }, values: [{ value: [
    { value: "-999999", dateTime: "2026-10-26T10:00:00-04:00" },
    { value: "0", dateTime: "2026-10-26T11:00:00-04:00" },
    { value: "-1.25", dateTime: "2026-10-26T12:00:00-04:00" },
    { value: null, dateTime: "2026-10-26T13:00:00-04:00" },
    { value: "", dateTime: "2026-10-26T14:00:00-04:00" },
    { value: " ", dateTime: "2026-10-26T15:00:00-04:00" }
  ] }] },
  { variable: { noDataValue: "-12345" }, values: [{ value: [
    { value: "-12345", dateTime: "2026-10-26T16:00:00-04:00" },
    { value: "1.5", dateTime: "2026-10-26T17:00:00-04:00" }
  ] }] },
  { variable: {}, values: [{ value: [
    { value: "0", dateTime: "2026-10-27T01:00:00-04:00" }
  ] }] }
] } };
const liveDays = JSON.parse(run("JSON.stringify(normalizeUsgsIvObservedDays(usgsPayload))"));
assert.deepEqual(liveDays[0].hours.map(hour => hour.navd88StageFt), [0, -1.25, 1.5]);
assert.equal(liveDays[0].peakNAVD88, 1.5);
assert.equal(liveDays[1].hours[0].navd88StageFt, 0, "An absent noDataValue must not reject valid zero");
const missingSlots = run("buildQuarterHourTimelineSeries(normalizeUsgsIvObservedDays(usgsPayload)[0].hours, { kind: 'observed', startMs: Date.parse('2026-10-26T14:00Z'), endMs: Date.parse('2026-10-26T17:00Z'), maxGapMinutes: 30 })");
assert.equal(missingSlots[0].isMissingTimelineFrame, true, "The sentinel hour must remain a missing frame");
assert.equal(missingSlots[0].navd88StageFt, null);
assert.equal(missingSlots[4].navd88StageFt, 0, "The valid zero hour must remain a measured frame");

// Paint the list from available crests, then warm only the top-ranked replay.
const refreshSource = read("tools/app/runtime/23-refresh-and-playback.js");
const rankedReadySource = refreshSource.slice(refreshSource.indexOf("    function warmRankedFloodArchive()"),
  refreshSource.indexOf("    function warmObservedArchive()"));
let finishFullArchive;
const heldFullArchive = new Promise(resolve => { finishFullArchive = resolve; });
const readiness = vm.createContext({Promise, observedData: null, warmObservedArchive: () => heldFullArchive,
  ensureObserved15MinuteArchive: () => Promise.resolve(index)});
vm.runInContext(rankedReadySource, readiness);
assert.equal(await readiness.warmRankedFloodArchive(), index, "The compact daily maxima unlock ranks and selection while the complete archive stays pending");
readiness.ensureObserved15MinuteArchive = () => Promise.reject(new Error("Compact index offline"));
const fallback = readiness.warmRankedFloodArchive();
finishFullArchive(canonical);
assert.equal(await fallback, canonical, "A complete archive remains available when the compact source is offline");

const warmupSource = refreshSource.slice(refreshSource.indexOf("    function scheduleTopTidesListWarmup()"),
  refreshSource.indexOf("    function prefetchRankedFlood("));
const calls = [];
const firstPreload = "prefetch " + freshRanking[0][0];
let releaseIndex;
const heldIndex = new Promise(resolve => { releaseIndex = resolve; });
let releaseFullRanking;
const fullRanking = new Promise(resolve => { releaseFullRanking = resolve; });
const warmup = vm.createContext({
  console, Promise, archiveGeneration: 0, observedData: null, observed15MinuteData: null, topTideEvents: [],
  loadHistoricalTopTides: async () => { calls.push("crests"); },
  isCompactFloodmapperLayout: () => false,
  document: { body: { classList: { contains: () => false } } },
  canPrefetchMapData: () => true,
  prefetchRankedFlood: event => calls.push("prefetch " + event[0]),
  warmObservedArchive: () => fullRanking,
  warmRankedFloodArchive: async () => {
    calls.push("index");
    await heldIndex;
    warmup.observed15MinuteData = index;
    return index;
  },
  ensureObservedArchiveYear: async () => { throw new Error("Replay must stay on demand"); },
  buildTopTideEvents: () => { calls.push(warmup.observed15MinuteData ? "rank with index" : "rank crests"); return freshRanking; },
  renderTopTides: () => calls.push("render")
});
vm.runInContext(warmupSource, warmup);
warmup.scheduleTopTidesListWarmup();
assert.deepEqual(calls, ["crests", "index"]);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "index", "rank crests", "render"], "The list must paint while the replay index is still pending");
releaseIndex();
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "index", "rank crests", "render", "rank with index", "render", firstPreload]);
calls.length = 0;
warmup.scheduleTopTidesListWarmup();
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "index", "rank with index", "render", firstPreload], "An already-loaded index must only paint once");
calls.length = 0;
warmup.canPrefetchMapData = () => false;
warmup.scheduleTopTidesListWarmup();
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "index", "rank with index", "render"], "Constrained devices list past crests without loading the first replay");
calls.length = 0;
warmup.isCompactFloodmapperLayout = () => true;
warmup.observed15MinuteData = null;
warmup.scheduleTopTidesListWarmup();
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "rank crests", "render"], "A closed drawer needs only the official crest list");
calls.length = 0;
warmup.scheduleTopTidesListWarmup.onReveal();
assert.equal(warmup.scheduleTopTidesListWarmup.onReveal, null);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["index", "rank with index", "render"], "Revealing the rankings loads the full archive and updates once");
calls.length = 0;
warmup.isCompactFloodmapperLayout = () => false;
warmup.observed15MinuteData = null;
warmup.warmRankedFloodArchive = async () => { throw new Error("Offline index"); };
warmup.scheduleTopTidesListWarmup();
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(calls, ["crests", "rank crests", "render"], "The existing crest list must survive index failure");
calls.length = 0;
warmup.observedData = canonical;
releaseFullRanking(canonical);
await new Promise(resolve => setImmediate(resolve));
assert.ok(calls.includes("render"), "A complete archive arriving later can update the displayed rankings");

console.log("North Wildwood stable Top 10, on-demand replay, and USGS missing-value regressions passed");
