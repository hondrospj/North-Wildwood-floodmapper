// Exercise authoring sources directly so these regressions cannot pass against
// stale generated assets. The one shipped archive day is a small local fixture.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => fs.readFileSync(new URL(`app/runtime/${name}.js`, import.meta.url), 'utf8');
const source = ['03-time-series', '04-observation-archives', '09-raster-lifecycle', '11-export-selection', '12-export-date-editors',
  '13-export-range', '14-export-calendars', '16-export-map', '17-export-encoding'].map(read).join('\n');
const extract = name => {
  const match = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n    }`));
  assert.ok(match, `Missing ${name}`);
  return match[0];
};
const noop = () => {};
function context(names, mocks = {}) {
  const ctx = vm.createContext({ console, Date, Intl, Map, Set, setTimeout, clearTimeout,window:{setInterval,clearInterval},
    NY_PARTS_FORMATTER: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit',
      hour12: true, timeZoneName: 'short' }),
    pad2: value => String(value).padStart(2, '0'), ...mocks });
  names.forEach(name => vm.runInContext(extract(name), ctx));
  return ctx;
}
const timeFunctions = ['getNyParts', 'formatNyLocalIso', 'getLocalNyDateCandidates', 'parseStoredLocalNyToDate'];

// The mask keeps a ten-character value even when a digit is deleted. A native
// maxlength would make WebKit truncate an insertion before our beforeinput
// handler receives the digit. The mask itself owns its length limit.
{
  const template = fs.readFileSync(new URL('app/index.template.html', import.meta.url), 'utf8');
  for (const id of ['downloadStartDateText', 'downloadEndDateText']) {
    const tag = template.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
    assert.ok(tag, `Missing ${id}`);
    assert.doesNotMatch(tag, /\bmaxlength\s*=/i, `${id} must leave insertion data available to the mask`);
  }
}

// New York's missing and repeated hours are distinguished without depending on
// the browser's own timezone. Invalid calendar rollover is rejected as well.
{
  const ctx = context(timeFunctions);
  assert.equal(ctx.parseStoredLocalNyToDate('2026-03-08T02:30'), null);
  assert.equal(ctx.parseStoredLocalNyToDate('2026-02-30T12:00'), null);
  assert.equal(ctx.parseStoredLocalNyToDate('2026-01-01T24:00'), null);
  assert.equal(ctx.parseStoredLocalNyToDate('2026-07-01T12:00').toISOString(), '2026-07-01T16:00:00.000Z');
  assert.equal(ctx.parseStoredLocalNyToDate('2026-01-01T12:00').toISOString(), '2026-01-01T17:00:00.000Z');
  assert.deepEqual(Array.from(ctx.getLocalNyDateCandidates('2025-11-02T01:30'), date => date.toISOString()),
    ['2025-11-02T05:30:00.000Z', '2025-11-02T06:30:00.000Z']);
  assert.equal(ctx.parseStoredLocalNyToDate('2025-11-02T01:30').toISOString(), '2025-11-02T05:30:00.000Z',
    'Legacy wall-only records keep the earlier instant');
}

// Test every digit position, both deletion directions and multiple successive
// edits. A replacement must never move an untouched month/day/year digit.
{
  const positions = [0, 1, 3, 4, 6, 7, 8, 9];
  const animationFrames = [];
  const ctx = context(['exportDateMaskPlaceholderAt', 'formatExportDateMask', 'normalizeExportDateMask',
    'getNextExportDateMaskPosition', 'setExportDateMaskCaret', 'clearExportDateMaskRange',
    'insertExportDateMaskDigits', 'deleteExportDateMaskDigits'], {
    EXPORT_DATE_MASK: 'MM/DD/YYYY', EXPORT_DATE_MASK_POSITIONS: positions,
    requestAnimationFrame: fn => animationFrames.push(fn),
  });
  const inputAt = position => ({ value: '10/26/2026', selectionStart: position, selectionEnd: position,
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; } });
  for (const position of positions) {
    for (const backward of [true, false]) {
      const input = inputAt(backward ? position + 1 : position);
      ctx.deleteExportDateMaskDigits(input, backward);
      ctx.insertExportDateMaskDigits(input, '10/26/2026'[position]);
      assert.equal(input.value, '10/26/2026', `Roundtrip position ${position}, backward=${backward}`);
    }
  }
  const start = inputAt(0);
  ctx.deleteExportDateMaskDigits(start, true);
  assert.equal(start.value, '10/26/2026', 'Backspace at the start does nothing');
  const range = inputAt(3); range.selectionEnd = 5;
  ctx.deleteExportDateMaskDigits(range, false);
  ctx.insertExportDateMaskDigits(range, '25');
  assert.equal(range.value, '10/25/2026');
  range.selectionStart = range.selectionEnd = 8;
  ctx.deleteExportDateMaskDigits(range, true);
  ctx.deleteExportDateMaskDigits(range, true);
  ctx.insertExportDateMaskDigits(range, '20');
  assert.equal(range.value, '10/25/2026');
  const rapid = inputAt(8);
  ctx.deleteExportDateMaskDigits(rapid, true);
  ctx.insertExportDateMaskDigits(rapid, '0');
  assert.equal(rapid.value, '10/26/2026', 'A following key works before any animation frame');
  ctx.setExportDateMaskCaret(rapid, 10);
  rapid.selectionStart = rapid.selectionEnd = 8; // Native ArrowLeft twice.
  animationFrames.splice(0).forEach(callback => callback());
  assert.equal(rapid.selectionStart, 8, 'A queued caret write cannot overwrite later arrow movement');
  const overflow = inputAt(0);
  ctx.insertExportDateMaskDigits(overflow, '12345678901234567890');
  assert.equal(overflow.value, '12/34/5678', 'The mask enforces eight digits without native maxlength');
}

// A small DOM surface exercises real editor population and commits, including
// re-rendering a seeded second occurrence of the repeated hour.
function editorContext() {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) {
      const element = { id, value: '', dataset: {}, options: [], style: {},
        classList: { add: noop, remove: noop, toggle: noop },
        setAttribute: noop, removeAttribute: noop };
      Object.defineProperty(element, 'innerHTML', { set(markup) {
        element.options = Array.from(markup.matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)<\/option>/g),
          match => ({ value: match[1], disabled: match[2].includes('disabled'), textContent: match[3] }));
      }});
      nodes.set(id, element);
    }
    return nodes.get(id);
  };
  const errors = [];
  const ctx = context([...timeFunctions, 'parseExportDateText', 'formatExportTimeLabel', 'getExportTimeSelection',
    'populateExportTimeSelect', 'getExportDateEditorElements', 'getExportEditorPrefixFromCanonicalId',
    'syncExportDateTimeEditorFromCanonical', 'commitExportDateTimeEditor', 'getRangeInputDate', 'setRangeInputDate'], {
    document: { getElementById: node }, currentDataMode: 'observed', exportInProgress: false,
    EXPORT_DATE_MASK: 'MM/DD/YYYY', MODELED_EXPORT_DATE_PLACEHOLDER: 'xx/xx/xxxx',
    setDownloadStatus: message => errors.push(message),
  });
  return { ctx, node, errors };
}
{
  const { ctx, node } = editorContext();
  for (const [utc, zone] of [['2025-11-02T05:30:00Z', 'EDT (first)'], ['2025-11-02T06:30:00Z', 'EST (second)']]) {
    ctx.setRangeInputDate('downloadStartInput', new Date(utc));
    const selected = node('downloadStartTimeSelect').options.find(option => option.value === node('downloadStartTimeSelect').value);
    assert.ok(selected.textContent.endsWith(zone));
    assert.equal(ctx.getRangeInputDate('downloadStartInput').getTime(), Date.parse(utc));
    assert.equal(ctx.commitExportDateTimeEditor('start'), true);
    ctx.syncExportDateTimeEditorFromCanonical('start');
    assert.equal(ctx.getRangeInputDate('downloadStartInput').getTime(), Date.parse(utc));
  }
  const choices = node('downloadStartTimeSelect').options.filter(option => option.value.startsWith('01:30|'));
  assert.equal(choices.length, 2);
  node('downloadStartTimeSelect').value = choices[0].value;
  ctx.commitExportDateTimeEditor('start');
  assert.equal(ctx.getRangeInputDate('downloadStartInput').toISOString(), '2025-11-02T05:30:00.000Z');
  node('downloadStartTimeSelect').value = choices[1].value;
  ctx.commitExportDateTimeEditor('start');
  assert.equal(ctx.getRangeInputDate('downloadStartInput').toISOString(), '2025-11-02T06:30:00.000Z');
}
{
  const { ctx, node } = editorContext();
  const first = '2026-06-15T13:45:00.000Z', last = '2026-06-16T13:45:00.000Z';
  ctx.currentDataMode = 'return-interval';
  ctx.getReturnIntervalExportEntries = () => [{timeUtc:first,offsetHours:-12},{timeUtc:last,offsetHours:12}];
  ctx.getEntryESTDate = entry => new Date(entry.timeUtc);
  ctx.formatReturnStormOffset = entry => String(entry.offsetHours);
  ctx.setRangeInputDate('downloadEndInput', new Date(first));
  const choices = node('downloadEndTimeSelect').options;
  assert.deepEqual(choices.map(choice=>choice.value), [
    `09:45|${Date.parse(first)}`, `09:45|${Date.parse(last)}`,
  ]);
  node('downloadEndTimeSelect').value = choices[1].value;
  assert.equal(ctx.commitExportDateTimeEditor('end'),true);
  assert.equal(ctx.getRangeInputDate('downloadEndInput').toISOString(),last);
}
{
  const { ctx, node, errors } = editorContext();
  ctx.setRangeInputDate('downloadStartInput', new Date('2026-03-07T07:30:00Z'));
  node('downloadStartDateText').value = '03/08/2026';
  assert.equal(ctx.commitExportDateTimeEditor('start', { showError: true }), false);
  assert.match(errors.at(-1), /does not occur/);
  assert.equal(ctx.getRangeInputDate('downloadStartInput'), null);
  assert.equal(node('downloadStartInput').value, '', 'A missing hour cannot retain the previous wall time');
  assert.equal(node('downloadStartInput').dataset.timeUtc, undefined);
  assert.equal(node('downloadStartInput').dataset.invalidDate, '1', 'Passive range seeding must preserve this draft');
  assert.equal(node('downloadStartInput').dataset.invalidLocalTime, '1');
  ctx.syncExportDateTimeEditorFromCanonical('start');
  assert.equal(node('downloadStartDateText').value, '03/08/2026', 'An invalid time must not silently revert to the previous day');
  assert.equal(ctx.getRangeInputDate('downloadStartInput'), null);
  const select = node('downloadStartTimeSelect');
  assert.equal(select.options.find(option => option.value === '02:30').disabled, true);
  assert.ok(!select.options.some(option => option.value === '02:00'));
  select.value = '03:30';
  assert.equal(ctx.commitExportDateTimeEditor('start'), true);
  assert.equal(ctx.getRangeInputDate('downloadStartInput').toISOString(), '2026-03-08T07:30:00.000Z');
  assert.equal(node('downloadStartInput').dataset.invalidDate, undefined);
  assert.equal(node('downloadStartInput').dataset.invalidLocalTime, undefined);
}
{
  const { ctx, node, errors } = editorContext();
  ctx.setRangeInputDate('downloadStartInput', new Date('2026-11-06T23:00:00Z'));
  const input = node('downloadStartDateText');
  for (const draft of ['02/30/2026', '11/0D/2026']) {
    input.value = draft;
    assert.equal(ctx.commitExportDateTimeEditor('start', { showError: true }), false);
    assert.match(errors.at(-1), /valid date/);
    ctx.syncExportDateTimeEditorFromCanonical('start');
    assert.equal(input.value, draft, 'An invalid edit must survive a canonical sync');
    assert.equal(ctx.getRangeInputDate('downloadStartInput'), null, 'The old valid date cannot be exported');
    assert.equal(node('downloadStartInput').value, '');
    assert.equal(node('downloadStartInput').dataset.timeUtc, undefined);
  }
  input.value = '11/07/2026';
  assert.equal(ctx.commitExportDateTimeEditor('start'), true);
  assert.equal(ctx.getRangeInputDate('downloadStartInput').toISOString(), '2026-11-07T23:00:00.000Z');
  input.value = '02/30/2026';
  ctx.commitExportDateTimeEditor('start');
  ctx.setRangeInputDate('downloadStartInput', new Date('2026-11-06T23:00:00Z'));
  assert.equal(input.value, '11/06/2026', 'An explicit reset discards the invalid draft');
}

// Keep all 100 real source instants on the shipped fall-back day. Resolve
// overlap at the same UTC instant according to the selected source mode.
{
  const fixture = JSON.parse(fs.readFileSync(new URL('fixtures/north-wildwood-export-dst.json', import.meta.url), 'utf8'));
  const archive = new URL(`../${fixture.source}`, import.meta.url);
  if (fs.existsSync(archive)) {
    const shipped = JSON.parse(fs.readFileSync(archive, 'utf8')).days.find(day => day.d === fixture.day.d);
    assert.deepEqual(fixture.day, shipped, 'The compact fixture must match its shipped archive source');
  }
  const day = { date: fixture.day.d, hours: [] };
  let forecast = [];
  let range;
  let interval = 'hourly';
  let format = 'gif';
  const ctx = context([...timeFunctions, 'setTimelineSlotFields', 'detectSeriesResolutionMinutes',
    'buildQuarterHourTimelineSeries', 'buildObservedCanonicalSeries', 'decodeObserved15MinuteDay', 'getObservedRangeExportEntries',
    'makeMissingTimelineEntry', 'makeInterpolatedTimelineEntry',
    'getDownloadSourceEntries', 'findClosestExportEntryForSlot', 'buildHourlyRangeFrameItems',
    'getQuarterHourExportEntries', 'buildQuarterHourRangeFrameItems', 'buildDailyMaximumSeries', 'buildDailyMaximumRangeFrameItems',
    'buildExportRangeFrameItems', 'getDownloadFrameItems'], {
    currentDataMode: 'observed', currentSeriesHours: [], getObservedDays: () => [day],
    getObservedSourceHoursForDay: () => day.hours, getForecastExportEntries: () => forecast,
    getObservedDayRecord: date => date === day.date ? day : null, annotateHydraulicSeries: entries => entries,
    addDaysToDateKey: (date, offset) => new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10),
    observed15MinuteData: {}, TOWN_CONFIG: { observed: { usgsGaugeId: '01411360' } },
    entryTimeMs: entry => Date.parse(entry.timeUtc), getEntryESTDate: entry => new Date(entry.timeUtc),
    getStageValue: entry => entry.navd88StageFt,
    findClosestEntryIndex: () => 0,
    getDownloadFrameItemFromEntry: entry => ({ entry }),
    getDownloadCurrentEntry: () => null, getDownloadScopeValue: () => 'range',
    getDownloadRangeRequest: () => range, getDownloadIntervalValue: () => interval,
    getDownloadFormatValue: () => format, getDownloadFrameLimit: () => 337,
  });
  const selectRange = (startDate, endDate) => {
    range = { startDate, endDate, startMs: startDate.getTime(), endMs: endDate.getTime() };
  };
  const build = () => ctx.getDownloadFrameItems();
  day.hours = ctx.decodeObserved15MinuteDay(fixture.day);
  const start = ctx.parseStoredLocalNyToDate(`${day.date}T00:00`);
  const end = ctx.parseStoredLocalNyToDate(`${day.date}T23:45`);
  const actual = ctx.getDownloadSourceEntries(true, start, end);
  assert.equal(actual.length, 100);
  assert.deepEqual(Array.from(actual, entry => [entry.timeUtc, entry.navd88StageFt]),
    Array.from(day.hours, entry => [entry.timeUtc, entry.navd88StageFt]));
  selectRange(start, end);
  const hourly = build();
  assert.equal(hourly.length, 25);
  assert.equal(hourly[1].entry.timeUtc, '2025-11-02T05:00:00.000Z');
  assert.equal(hourly[2].entry.timeUtc, '2025-11-02T06:00:00.000Z');
  interval = '15min';
  const quarterHourly = build();
  assert.equal(quarterHourly.length, 100);
  assert.deepEqual(Array.from(quarterHourly, item => [item.entry.timeUtc, item.entry.navd88StageFt]),
    Array.from(day.hours, entry => [entry.timeUtc, entry.navd88StageFt]));
  const observed = day.hours[8];
  forecast = [{ ...observed, navd88StageFt: 99, exportSourceMode: 'forecast' }];
  for (const mode of ['observed', 'forecast']) {
    ctx.currentDataMode = mode;
    selectRange(start, end);
    const merged = ctx.getDownloadSourceEntries(true, start, end);
    assert.equal(merged.length, 100);
    assert.equal(merged[4].navd88StageFt, day.hours[4].navd88StageFt);
    const expectedLevel = mode === 'observed' ? observed.navd88StageFt : 99;
    assert.equal(merged[8].navd88StageFt, expectedLevel);
    for (const cadence of ['hourly', '15min']) {
      interval = cadence;
      const frame = build().find(item => item.entry.timeUtc === observed.timeUtc);
      assert.equal(frame.entry.navd88StageFt, expectedLevel);
      assert.equal(frame.entry.exportSourceMode, mode);
      if (mode === 'observed') assert.equal(frame.entry.sourceStationId, observed.sourceStationId);
    }
    format = 'png';
    selectRange(new Date(observed.timeUtc), new Date(observed.timeUtc));
    const [snapshot] = build();
    assert.equal(snapshot.entry.navd88StageFt, expectedLevel);
    assert.equal(snapshot.entry.exportSourceMode, mode);
    format = 'gif';
    interval = 'daily';
    const [daily] = build();
    assert.equal(daily.entry.navd88StageFt, expectedLevel);
    assert.equal(daily.entry.exportSourceMode, mode);
  }
  ctx.currentDataMode = 'observed';
  interval = '15min';
  format = 'png';
  day.hours = [{ ...observed, navd88StageFt: 0 }];
  assert.equal(build()[0].entry.navd88StageFt, 0, 'A valid zero observation still wins');
  day.hours = [{ ...observed, navd88StageFt: null }];
  assert.equal(build()[0].entry.exportSourceMode, 'forecast', 'Missing observations fall back to an exact forecast');
  format = 'gif';

  // The same 75-minute separation is an observed outage and a permissible
  // forecast interval. Never blend the last observed and first forecast slot.
  const before = actual[8], after = actual[13];
  const target = new Date(Date.parse(before.timeUtc) + 15 * 60000);
  selectRange(target, target);
  day.hours = [before, after];
  forecast = [];
  assert.equal(build().length, 0, 'A primary gauge outage must not produce an export frame');
  day.hours = [before];
  forecast = [{ ...after, exportSourceMode: 'forecast' }];
  assert.equal(build().length, 0, 'Observed and projected readings must not bridge each other');
  forecast = [before, after].map(entry => ({ ...entry, exportSourceMode: 'forecast' }));
  assert.equal(build()[0].entry.exportSourceMode, 'forecast');
  assert.equal(build()[0].entry.timeUtc, target.toISOString());
  assert.equal(build()[0].entry.isInterpolatedTimelineFrame, true);

  day.hours = [before, actual[12]];
  day.isLewesSurrogate = true;
  forecast = [];
  const surrogate = build();
  assert.equal(surrogate.length, 1, 'Adjacent surrogate hours remain replayable in export');
  assert.equal(surrogate[0].entry.timeUtc, target.toISOString());
  assert.equal(surrogate[0].entry.isInterpolatedTimelineFrame, true);
}

// Cancellation while the archive promise is pending must stop before creating
// frame items, encoding or downloads; failure and retry share the same cleanup.
for (const outcome of ['cancel-resolve', 'cancel-reject', 'archive-error', 'success']) {
  let release, reject, downloads = 0, frameBuilds = 0, libraries = 0;
  const archive = new Promise((resolve, fail) => { release = resolve; reject = fail; });
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { id, textContent: '', classList: { toggle: noop }, dataset: {}, setAttribute: noop });
    return nodes.get(id);
  };
  let modalOpen = true, progress = '', cancelled = 0, failed = 0;
  const ctx = context(['setDownloadBusy', 'makeExportCancelledError', 'throwIfExportCancelled', 'awaitRasterRequest',
    'cancelCurrentExport', 'isExportCancelledError', 'downloadCurrentSelection'], {
    document: { getElementById: node, querySelectorAll: () => [] },
    exportInProgress: false, exportCancelRequested: false, activeGifExport: null, exportViewportBounds: null, cancelGifWorkerLoad: noop,
    currentDataMode: 'observed', getActiveMapBounds: () => ({}), floodFrameState: 'ready',
    setExportProgressVisible: noop, setExportProgress: message => { progress = message; },
    setDownloadStatus: message => { node('downloadStatus').textContent = message; },
    stopPlayback: noop, syncDownloadRangeInputs: noop, getDownloadScopeValue: () => 'range',
    getDownloadFormatValue: () => 'png', getDownloadAspectValue: () => 'viewport',
    validateDownloadRangeForExport: () => ({ ok: true, range: { startDate: new Date(), endDate: new Date() } }),
    ensureExportArchiveAvailability: async () => {},
    exportRangeNeedsObservedArchive: () => true,
    ensureObservedArchiveRange: () => archive, getDownloadFrameItems: () => { frameBuilds++; return [{ entry: {} }]; },
    setDownloadModalOpen: open => { modalOpen = open; }, EXPORT_PNG_SELECTION_LIMIT: 337,
    ensureExportLibraries: async () => { libraries++; }, exportPng: async () => { downloads++; },
    getFriendlyExportError: error => error.message, toast: noop, updateDownloadSummary: noop,
    finishCancelledExportProgress: () => { cancelled++; }, finishExportProgress: (_message, isError) => { if (isError) failed++; },
    console: { error: noop },
  });
  const job = ctx.downloadCurrentSelection();
  assert.equal(ctx.exportInProgress, true);
  assert.equal(modalOpen, false, 'Settings isolation must release the visible progress Cancel button');
  assert.equal(progress, "Preparing export...");
  // Availability initialization now precedes the selected-year request.
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  if (outcome.startsWith('cancel')) {
    ctx.cancelCurrentExport();
    ctx.setDownloadBusy(true);
    assert.equal(ctx.exportCancelRequested, true, 'A continuing busy phase cannot erase cancellation');
  }
  if (outcome.endsWith('reject') || outcome === 'archive-error') reject(new Error('offline'));
  else release();
  await job;
  assert.equal(ctx.exportInProgress, false);
  assert.equal(node('downloadBtn').disabled, false);
  assert.equal(ctx.exportCancelRequested, false);
  assert.equal(downloads, outcome === 'success' ? 1 : 0);
  assert.equal(libraries, outcome === 'success' ? 1 : 0);
  assert.equal(frameBuilds, outcome === 'success' ? 1 : 0);
  assert.equal(cancelled, outcome.startsWith('cancel') ? 1 : 0);
  assert.equal(failed, outcome === 'archive-error' ? 1 : 0);
  if (outcome !== 'success') {
    ctx.ensureObservedArchiveRange = async () => {};
    await ctx.downloadCurrentSelection();
    assert.equal(downloads, 1, 'A later attempt succeeds after cancellation or archive failure');
    assert.equal(ctx.exportInProgress, false);
  }
}

console.log('PASS export dates: positional mask edits, spring rejection, explicit EDT/EST choices, 100 fall-back readings, archive cancellation/error cleanup.');
