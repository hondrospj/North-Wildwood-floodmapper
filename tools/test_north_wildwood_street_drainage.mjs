import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = new URL("./app/", import.meta.url);
const config = JSON.parse(readFileSync(new URL("town-profile.json", app))).config;
const c = vm.createContext({
  isCompactFloodmapperLayout: () => false, navigator: {},
  TOWN_CONFIG: config, MINOR_FLOOD_FT: 3.25, MODERATE_FLOOD_FT: 4.25, MAJOR_FLOOD_FT: 5.25,
  MINOR_VERTICAL_PENALTY_FT: .75, MODERATE_VERTICAL_PENALTY_FT: .25, MAJOR_VERTICAL_PENALTY_FT: 0,
  MIN_DEPTH_STAGE: 0, MAX_STAGE: 20, STAGE_STEP: .1, currentSeriesHours: [], currentRawSeriesHours: [],
  getStageValue: entry => entry?.stageFt ?? null,
  normalizeStageValue: value => value == null ? null : value,
  entryTimeMs: entry => Date.parse(entry?.timeUtc),
});
for (const part of ["06-inundation-catalog", "07-image-loading", "08-filling-and-drainage", "26-depth-queries"]) {
  vm.runInContext(readFileSync(new URL("runtime/" + part + ".js", app), "utf8"), c);
}

assert.equal(c.canPrefetchMapData(), true);
for (const state of [{deviceMemory: 4}, {connection: {saveData: true}}, {connection: {effectiveType: 'slow-2g'}}]) {
  c.navigator = state;
  assert.equal(c.canPrefetchMapData(), false);
}
c.navigator = {};
c.isCompactFloodmapperLayout = () => true;
assert.equal(c.canPrefetchMapData(), false);
c.isCompactFloodmapperLayout = () => false;
const rows = [4.0, 5.2, 6.2, 5.7, 4.5, 3.1, 1.5, .3, -.6, .1, 1.8, 3.5, 4.0, 3.8];
const time = h => new Date(Date.UTC(2026,10,26,3) + h * 3600000).toISOString();
const raw = rows.map((stageFt, h) => ({ stageFt, timeUtc: time(h) }));
const series = c.annotateHydraulicSeries(raw);
assert.deepEqual(series.map(row => row.stageFt), rows);
assert.equal(series[2].streetRetention.length, 0, "a future decline cannot create antecedent flooding");
assert.equal(series[3].streetRetention[0].fraction, 1, "a full hour of post-crest storage");
assert.equal(series[7].streetRetention[0].fraction, .5, "one hold hour and four decay hours");
assert.equal(series[13].streetRetention.length, 2, "the smaller next crest cannot erase the previous event");

const known = {elevation: 4.2, developedFlag: true, connectionStage: 4.8};
const mask = new Map(series[13].streetRetention.map(peak => [peak.key, true]));
const street = {...known, streetCrestMasks: mask};
const dry = {...known, streetCrestMasks: new Map([[series[8].streetRetention[0].key, false]])};
const water = {...known, developedFlag: false};
for (const h of [3, 5, 8, 9, 10, 13]) {
  assert.ok(c.getPointDepthForHydraulicEntry(street, series[h]) > .05);
  assert.equal(c.getRetainedStreetDepthFt(dry, series[h]), 0);
  assert.equal(c.getRetainedStreetDepthFt(water, series[h]), 0);
}
assert.equal(c.getPointDepthForHydraulicEntry(street, series[3]), 2);
assert.ok(c.getPointDepthForHydraulicEntry(street, series[9]) < c.getPointDepthForHydraulicEntry(street, series[8]));
assert.equal(c.getPointDepthForHydraulicEntry(known, series[8]), null, "failed crest evidence must stay unknown");
assert.equal(c.getPointDepthForHydraulicEntry(street, series[8], {flooded:false}), 0);
const seeded = c.annotateHydraulicSeries([{...raw[8], hydraulicAntecedents: raw.slice(0,8)}, ...raw.slice(9)]);
assert.equal(c.getPointDepthForHydraulicEntry(street, seeded[0]), c.getPointDepthForHydraulicEntry(street, series[8]));
const gap = c.annotateHydraulicSeries([...raw.slice(0,5), raw[8], raw[9]]);
assert.equal(gap.at(-1).streetRetention.length, 0);
const missing = c.annotateHydraulicSeries([...raw.slice(0,5), {...raw[5],stageFt:null},raw[6]]);
assert.equal(missing.at(-1).streetRetention.length, 0);
assert.equal(c.getPointDepthForHydraulicEntry(street, missing.at(-2)), null);
const minor = c.annotateHydraulicSeries(raw.map((row,i) => ({...row,stageFt:i === 2 ? 3.25 : i>2 ? 2-(i-2)*.1 : 2+i*.2})));
assert.equal(minor[3].streetRetention[0].halfLifeHours, 1.5);
assert.ok(minor[7].streetRetention[0].fraction < series[7].streetRetention[0].fraction);
const fine = [];
for (let h=0;h<rows.length-1;h++) {
  for(let q=0;q<4;q++) fine.push({ stageFt: rows[h] + q/4*(rows[h+1]-rows[h]), timeUtc:time(h+q/4) });
}
assert.equal(c.getPointDepthForHydraulicEntry(street,c.annotateHydraulicSeries(fine)[8*4]),
  c.getPointDepthForHydraulicEntry(street,series[8]), "elapsed time must not depend on cadence");

const pixel = values => new Uint8ClampedArray(values);
const terrain = pixel([128,42,98,255]);
const developed = pixel([0,50,200,255]);
const blue = pixel([27,183,245,225]);
const green = pixel([99,212,113,225]);
const crest = series[8].streetRetention[0];
const untouched = pixel([0,0,0,0]);
assert.equal(c.applyStreetCrestPixels(untouched,green,terrain,developed,crest),0);
assert.equal(c.applyStreetCrestPixels(untouched,blue,terrain,pixel([0,0,0,255]),crest),0);
assert.equal(c.applyStreetCrestPixels(untouched,blue,pixel([0,0,255,255]),developed,crest),0);
assert.equal(c.applyStreetCrestPixels(untouched,blue,terrain,developed,crest),1);
const outputColor = [...c.getDrainageDepthColor(c.getPointDepthForHydraulicEntry(street,series[8]))];
assert.deepEqual([...untouched].slice(0,3),outputColor);
const wetter = pixel([5,14,51,225]);
assert.equal(c.applyStreetCrestPixels(wetter,blue,terrain,developed,{...crest,sameEbb:false}),0);
// A translucent canvas can shift the palette by a channel value on readback.
// A prior crest with 0.11 ft remaining must not overwrite a deeper new tide.
const roundTrip = depth => pixel([...c.getDrainageDepthColor(depth).map(channel =>
  Math.round(Math.round(channel * 225 / 255) * 255 / 225)), 225]);
const oldPool = {surfaceFt:4.75, fraction:0.2, sameEbb:false};
for (const depth of [0.24, 0.4, 0.74, 1.23, 1.75, 2.1, 2.7, 3.4, 4.4, 6.8]) {
  const current = roundTrip(depth);
  assert.equal(c.applyStreetCrestPixels(current,blue,terrain,developed,oldPool),0, `Keep ${depth} ft`);
  assert.deepEqual(current,roundTrip(depth));
}
const capped = roundTrip(1.23);
assert.equal(c.applyStreetCrestPixels(capped,blue,terrain,developed,{...oldPool,sameEbb:true}),1);
assert.deepEqual(capped,blue,'The same ebb is capped at the admitted crest, not its decayed depth');
const smallFlood = c.annotateHydraulicSeries([2.8,3.5,3.48,3.43].map((stageFt,i) =>
  ({stageFt,timeUtc:time(i/4)})));
const minorStreet = {elevation:2.5,developedFlag:true,connectionStage:2.6,
  streetCrestMasks:new Map([[smallFlood[2].streetRetention[0].key,true]])};
assert.equal(c.getPointDepthForHydraulicEntry(minorStreet,smallFlood[1]),
  c.getPointDepthForHydraulicEntry(minorStreet,smallFlood[2]),
  "the admission penalty releasing on a minor ebb must not deepen a street");
console.log("Street drainage verified through low tide, a second rise, dry and unknown cells, and raster/point agreement.");
