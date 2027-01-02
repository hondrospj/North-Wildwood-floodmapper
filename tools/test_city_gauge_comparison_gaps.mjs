// Exercise the shipped chart functions and record both gauge canvas paths.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../city-gauge/index.html', import.meta.url), 'utf8');
const functions = ['lowerBound', 'comparisonSeries', 'axisLabel', 'chartSeries', 'draw'].map(name => {
  const start = source.indexOf(`    function ${name}(`);
  assert.ok(start >= 0, `Missing ${name}`);
  const next = source.indexOf('\n    function ', start + 1);
  return source.slice(start, next);
}).join('\n');
const quarterHour = 15 * 60 * 1000, gap = 145 * 60 * 60 * 1000;
const before = Array.from({length: 24}, (_, i) => ({time: i * quarterHour, stone: 2 + i / 100}));
const gapStart = before.at(-1).time, gapEnd = gapStart + gap;
const after = before.map((p, i) => ({time: gapEnd + i * quarterHour, stone: p.stone}));
const comparisonPoints = [...before, ...after], end = comparisonPoints.at(-1).time;
const paths = [];
const canvasContext = new Proxy({
  strokeStyle: '', beginPath() { this.path = []; },
  moveTo(x, y) { this.path.push({move: true, x, y}); },
  lineTo(x, y) { this.path.push({move: false, x, y}); },
  stroke() {
    if (['#7654a8', '#0d5b7b'].includes(this.strokeStyle)) {
      paths.push({color: this.strokeStyle, points: this.path});
    }
  },
}, {get(target, key) { return key in target ? target[key] : () => {}; }});
const canvas = {parentElement: {getBoundingClientRect: () => ({width: 1000, height: 430})},
  style: {}, getContext: () => canvasContext, setAttribute() {}};
const state = {comparisonPoints, chartPoints: comparisonPoints.map((p, seq) =>
  ({time: p.time, value: p.stone, valid: true, seq})), viewStart: 0, viewEnd: end};
const context = vm.createContext({state, GAP_MS: 30 * 60 * 1000, devicePixelRatio: 1,
  FLOOD: {minor: 3.25, moderate: 4.25, major: 5.25}, Intl, Date, $: () => canvas});
vm.runInContext(functions, context);
for (const width of [1000, 2]) {
  const series = context.comparisonSeries(0, end, width);
  let previous = null, separated = false;
  for (const point of series) {
    if (!point) { previous = null; separated = true; continue; }
    assert.ok(!previous || previous.time > gapStart || point.time < gapEnd,
      `Comparison series must separate a 145-hour outage at width ${width}`);
    previous = point;
  }
  assert.ok(separated, `Outage requires a path separator at width ${width}`);
}
function assertCanvasSegments(color, expected, message) {
  const path = paths.find(path => path.color === color)?.points;
  assert.ok(path?.some(point => !point.move), 'Expected a drawn line');
  assert.equal(path.filter(point => point.move).length, expected, message);
}

context.draw();
assertCanvasSegments('#7654a8', 2, 'Stone Harbor canvas path must restart after the outage');
assertCanvasSegments('#0d5b7b', 2, 'North Wildwood canvas path must restart after the outage');

const samplesPerSide = 900;
state.chartPoints = Array.from({length: samplesPerSide * 2}, (_, seq) => ({
  seq,
  time: seq * quarterHour + (seq < samplesPerSide ? 0 : gap),
  value: seq % 4,
  valid: seq !== 60,
}));
state.comparisonPoints = [];
state.viewEnd = state.chartPoints.at(-1).time;
for (const width of [1000, 120]) {
  canvas.parentElement.getBoundingClientRect = () => ({width, height: 430});
  paths.length = 0;
  context.draw();
  assertCanvasSegments('#0d5b7b', 3,
    `North Wildwood must break only at the outage and the flagged reading at width ${width}`);
}

console.log('Both gauge chart paths preserve real gaps through rendering and decimation');

// Execute the delivered city page as one script and drive its archive state.
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    hidden: false, value: '', textContent: '', innerHTML: '', style: {},
    addEventListener() {}, getBoundingClientRect() { return {left:0, top:0, width:700, height:360}; },
  });
  return elements.get(id);
}
const page = vm.createContext({
  Intl, Date, AbortController, setTimeout, clearTimeout,
  document: {getElementById: element, querySelectorAll: () => []}, addEventListener() {},
});
const evaluate = expression => vm.runInContext(expression, page);
evaluate(fs.readFileSync(new URL('../assets/municipal-time.js', import.meta.url), 'utf8'));
const inline = source.match(/<script>\s*("use strict";[\s\S]*?)<\/script>/)[1];
assert.match(inline, /;init\(\);\s*$/);
evaluate(inline.replace(/;init\(\);\s*$/, ';'));
let fetchCount = 0;
for (const [loader, member] of [['getShard', 'readings'], ['getComparisonShard', 'points']]) {
  let finish;
  const responseBody = new Promise(resolve => { finish = resolve; });
  page.fetch = async () => {
    fetchCount++;
    return {ok: true, json: () => responseBody};
  };
  const before = fetchCount;
  const both = evaluate(`Promise.allSettled([${loader}(2024), ${loader}(2024)])`);
  await Promise.resolve();
  assert.equal(fetchCount - before, 1, `${loader} shares a concurrent year download`);
  finish({});
  assert.ok((await both).every(result => result.status === 'rejected'), 'Invalid year data stays retryable');
  page.fetch = async () => ({ok: true, json: async () => ({year:2023, [member]: []})});
  await assert.rejects(evaluate(`${loader}(2024)`), /Invalid/, 'Wrong-year files stay retryable');
  page.fetch = async () => ({ok: true, json: async () => ({year:2024, [member]: []})});
  assert.ok(Array.isArray((await evaluate(`${loader}(2024)`))[member]));
}
evaluate(`const firstTime=epoch("2024-02-01 00:00:00"), lastTime=firstTime+7*86400000;
  state.chartPoints=[
    {time:firstTime,value:6,valid:true,timestamp:"2024-02-01 00:00:00"},
    {time:lastTime,value:3,valid:true,timestamp:"2024-02-08 00:00:00"}];
  state.plotArea={w:700,pw:600,m:{l:0,r:100},t0:firstTime,t1:lastTime};
  showChartTip({clientX:0,clientY:90});`);
assert.equal(element('chart-tip').hidden,false);
assert.match(element('chart-tip').innerHTML,/Major/);
evaluate('showChartTip({clientX:300,clientY:90})');
assert.equal(element('chart-tip').hidden,true,'A week-long gap cannot show flood severity');
evaluate('state.chartPoints[0].valid=false; showChartTip({clientX:0,clientY:90})');
assert.equal(element('chart-tip').hidden,true,'Flagged readings cannot show flood severity');
await evaluate(`draw=()=>{};state.comparisonIndex={years:[{year:2024}]};state.loadSequence=1;
  state.loadedRange={request:1};loadComparisons([2024],'2024-02-01','2024-02-02',1)`);
assert.equal(element('comparison-window-status').hidden,false,'An empty comparison year exposes its status');
evaluate(`state.comparisonIndex={years:[{year:2024,status:"review",stats:{pairCount:4,medianDifferenceFt:2,correlation:null},peaks:{},lag:{}},
    {year:2025,status:"insufficient",stats:{pairCount:1},peaks:{},lag:{}}],stats:{meanAbsoluteDifferenceFt:null},peaks:{}};
  renderComparison();`);
assert.equal(element('mean-abs-diff').textContent,'—');
assert.match(element('comparison-alert').textContent,/\+2\.00/);
assert.match(element('comparison-alert').textContent,/Insufficient.*2025/);
assert.match(element('comparison-body').innerHTML,/Insufficient paired data/);
console.log('City gauge download sharing, retry, tooltip, outage and comparison reporting passed');

// The 23:59 spike needs its next-day neighbor even on a one-day selection.
page.realYear = JSON.parse(fs.readFileSync(new URL('../city-gauge/data/2024.json', import.meta.url), 'utf8'));
evaluate('state.index={years:[{year:2024}]}');
for (const until of ['2024-08-12','2024-08-13']) {
  const points = await evaluate(`collectCityPoints([realYear],"2024-08-12","${until}",-2.75)`);
  const spike = points.find(point => point.timestamp === '2024-08-12 23:59:04');
  assert.ok(spike?.spike && !spike.valid);
  assert.equal(spike.sourceValue,14.03);
  assert.ok(points.every(point => point.timestamp.slice(0,10)<=until));
}
page.boundaryData = new Map([
  [2024,{year:2024,readings:[['2024-12-31 23:55:00',2]]}],
  [2025,{year:2025,readings:[['2025-01-01 00:00:00',9],['2025-01-01 00:05:00',2.1]]}],
]);
evaluate('state.index={years:[{year:2024},{year:2025}]};state.cache.clear()');
let adjacentRequests=0;
page.fetch=async () => { adjacentRequests++; return {ok:true,json:async()=>page.boundaryData.get(2024)}; };
const newYear=await evaluate('collectCityPoints([boundaryData.get(2025)],"2025-01-01","2025-01-01",-2.75)');
assert.equal(adjacentRequests,1);
assert.ok(newYear[0].spike&&!newYear[0].valid);
assert.ok(newYear[1].valid);
assert.deepEqual(Array.from(newYear,row=>row.timestamp.slice(0,10)),['2025-01-01','2025-01-01']);
assert.equal(evaluate('isIsolatedReading(["2025-01-01 00:00:00",25],8,epoch("2025-01-01 00:05:00"),["2025-01-01 00:10:00",24])'),false);
console.log('Single-day and year-boundary spike classification preserves the original record');
