import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cacheIdentity, comparisonStatus, existingPayload, municipalComparisonRows, parseStone } from './build_north_wildwood_stone_harbor_comparison.mjs';
const providerReadings = [
  {dateTime:'2026-11-08T05:00:00Z', value:null},
  {dateTime:'2026-11-08T05:06:00Z', value:''},
  {dateTime:'2026-11-08T05:12:00', value:'2.30'},
  {dateTime:'2026-11-08T05:18:00Z', value:'0.00'},
  {dateTime:'2026-11-08T00:24:00-05:00', value:'2.40'},
];
assert.deepEqual(parseStone({value:{timeSeries:[{values:[{value:providerReadings}]}]}}), [
  {time:Date.parse('2026-11-08T05:18:00Z'),value:0},
  {time:Date.parse('2026-11-08T05:24:00Z'),value:2.40},
]);
const north = municipalComparisonRows([
  ["2026-11-08 05:00:00", 2.75],
  ["2026-11-08 05:00:00", 99], // A flagged duplicate cannot shadow the valid reading.
  ["2026-11-08 05:15:00", 20],
  ["2026-11-08 05:30:00", -20],
  ["2026-11-08 05:45:00", 3.75],
]);
assert.deepEqual(north.rows.map(row => row.value), [0, 1]);
assert.equal(comparisonStatus({ pairCount: 1, correlation: null, medianDifferenceFt: 0 }), "insufficient");
assert.equal(comparisonStatus({ pairCount: 4, correlation: 0.92, medianDifferenceFt: 0.76 }), "review");
assert.equal(comparisonStatus({ pairCount: 4, correlation: 0.92, medianDifferenceFt: 0.4 }), "aligned");
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nww-comparison-cache-'));
try {
  const original = { recordCount: 2, readings: [['2020-01-01 00:00:00', 3], ['2020-01-01 00:15:00', 4]] };
  const corrected = structuredClone(original);
  corrected.readings[0][1] = 8;
  const identity = cacheIdentity(original);
  const payload = {schema:'north-wildwood-stone-harbor-comparison-year-v3',cacheIdentity:identity,sources:{northWildwood:{recordCount:2}},points:[[1,100,100]]};
  const target = path.join(directory,'2020.json');
  await fs.writeFile(target,JSON.stringify(payload));
  assert.deepEqual(await existingPayload(2020,identity,directory),payload);
  const retrievedAgain = { ...original, source: { retrievedAt: new Date().toISOString() } };
  assert.deepEqual(await existingPayload(2020, cacheIdentity(retrievedAgain), directory), payload,
    'a retrieval timestamp change keeps unchanged readings cached');
  assert.equal(await existingPayload(2020,cacheIdentity(corrected),directory),null,'same-count corrected levels invalidate comparison');
  assert.equal(await existingPayload(2020,{...identity,policySha256:'changed-policy'},directory),null,'policy changes invalidate comparison');
  const currentYear = new Date().getUTCFullYear();
  await fs.writeFile(path.join(directory,`${currentYear}.json`),JSON.stringify(payload));
  assert.equal(await existingPayload(currentYear,identity,directory),null,'current year always refreshes USGS data');
  delete payload.cacheIdentity;await fs.writeFile(target,JSON.stringify(payload));
  assert.equal(await existingPayload(2020,identity,directory),null,'legacy count-only caches rebuild');

  // The city can miss an entire year and restart between USGS quarter-hours.
  // Run the real comparison command without making any provider requests.
  const script = fileURLToPath(new URL('./build_north_wildwood_stone_harbor_comparison.mjs', import.meta.url));
  const data = path.join(directory, 'city-gauge/data');
  const comparison = path.join(directory, 'city-gauge/comparison');
  await fs.mkdir(data, {recursive:true});
  await fs.writeFile(path.join(data,'index.json'), JSON.stringify({years:[{year:2026},{year:2028}]}));
  const readingsFor = (year, times) => {
    const readings = times.map((time, i) => [year + '-01-01 00:' + time + ':00', 3+i]);
    return fs.writeFile(path.join(data, year + '.json'), JSON.stringify({year, recordCount:readings.length, readings}));
  };
  await readingsFor(2026, ['00','15','30']);
  await readingsFor(2028, ['03']);
  function compare(scheduled, limit=3) {
    const fixture = `
      const now = Date.parse('2028-01-02T12:00:00Z');
      globalThis.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : [now])); }
        static now() { return now; }
      };
      globalThis.fetch = async url => {
        const start = Date.parse(url.searchParams.get('startDT'));
        const end = Date.parse(url.searchParams.get('endDT'));
        const value = [2026, 2028].flatMap(year => ['00','15','30'].slice(0,year===2028?${limit}:3)
          .map((minute,i)=>({dateTime: year+'-01-01T05:'+minute+':00Z', value:String(i+0.25)})))
          .filter(p=>Date.parse(p.dateTime)>=start && Date.parse(p.dateTime)<=end);
        return Response.json({value:{timeSeries:[{values:[{value}]}]}});
      };
    `;
    return spawnSync(process.execPath, ['--import','data:text/javascript,'+encodeURIComponent(fixture),script,
      ...(scheduled?['--scheduled']:[])], {cwd:directory, encoding:'utf8', timeout:15000});
  }
  assert.equal(compare(false).status,1,'Manual rebuild fails without comparison pairs');
  const waiting = compare(true);
  assert.equal(waiting.status,0,waiting.stderr);
  assert.match(waiting.stderr,/Waiting for paired quarter-hours/);
  const index = async () => JSON.parse(await fs.readFile(path.join(comparison,'index.json')));
  assert.deepEqual((await index()).years.map(row=>row.year),[2026]);
  await readingsFor(2028, ['00','15','30']);
  const paired = compare(true);
  assert.equal(paired.status,0,paired.stderr);
  assert.deepEqual((await index()).years.map(row=>[row.year,row.stats.pairCount]),[[2026,3],[2028,3]]);
  const shard = path.join(comparison,'2028.json');
  const saved = await fs.readFile(shard);
  for (const limit of [0,1]) {
    assert.equal(compare(true,limit).status,1,'A partial response cannot discard verified pairs');
    assert.deepEqual(await fs.readFile(shard),saved);
  }
  console.log('Municipal comparison filtering, status and cache checks passed');
} finally {await fs.rm(directory,{recursive:true,force:true});}
