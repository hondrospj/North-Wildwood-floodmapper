import { readAppSource } from './app_source.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readAppSource(path.join(root, 'index.html'));
let compiled = 0;
for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (/\bsrc\s*=|application\/ld\+json/.test(match[1])) continue;
  new vm.Script(match[2], { filename: `index.html:inline-${++compiled}` });
}
assert.ok(compiled > 0);

function extract(name, source = html) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing function ${name}`);
  // These functions have balanced braces, including their template expressions.
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

const context = vm.createContext({
  currentDataMode: 'forecast', currentFloodLayer: null,
  getSelectedStageNavd88: () => 0.5,
  TOWN_CONFIG: {site: {name: 'North Wildwood'}},
  escapeTownAddressHtml: value => value,
});
const load = (name, source = html) => vm.runInContext(extract(name, source), context);
load('formatWaterDepth');
for (const [value, expected] of [
  [0, '0 in'], [0.05, '0.6 in'], [0.1, '1.2 in'], [0.25, '3 in'],
  [0.5, '6 in'], [0.75, '9 in'], [0.99, '11.9 in'], [1, '1.00 ft'],
  [1.01, '1.01 ft'], [1.5, '1.50 ft'], [2, '2.00 ft'],
  [null, 'N/A'], [undefined, 'N/A'], [NaN, 'N/A'], [Infinity, 'N/A'],
]) assert.equal(context.formatWaterDepth(value), expected, `Depth ${value}`);
assert.equal(context.formatWaterDepth(1.5, 1), '1.5 ft');
assert.equal(context.formatWaterDepth(0.999999), '12 in');

const legend = html.match(/const DEPTH_LEGEND = (\[[\s\S]*?\]);/);
assert.ok(legend);
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext(legend[1], context))).slice(0, 5).map(row => row.label),
  ['< 1.2 in', '1.2–3 in', '3–6 in', '6–12 in', '1.00–1.50 ft']);

for (const name of ['formatDepthQueryValue', 'getDepthQueryPopupHeading', 'buildDepthQueryValueHtml', 'buildPointDepthChartActionHtml', 'buildDepthQueryPopupHtml']) load(name);

function displayedDepth(markup) {
  const match = markup.match(/<(span|div) class="depth-query-value">(<span class="depth-query-number">[^<]+<\/span>(?: <span class="depth-query-unit">(?:in|ft)<\/span>)?)<\/\1>/);
  assert.ok(match, 'The popup must contain a depth reading');
  return match[2].replace(/<[^>]+>/g, '');
}

for (const [depth, text] of [[0, '0 in'], [0.5, '6 in'], [1, '1.00 ft'], [null, 'N/A']]) {
  assert.equal(displayedDepth(context.buildDepthQueryPopupHtml(depth)), text);
}
context.getPointDepthChartTitle = () => 'Visualize this flood';
context.lastRenderToken = 12;
context.getPointDepthScaleHtml = () => { throw Error("No graphic belongs in the initial popup"); };
const action = context.buildDepthQueryPopupHtml(0.5);
assert.match(action, /<h3>Forecast Water Depth<\/h3>/);
assert.doesNotMatch(action, /<svg|point-person|point-car|point-depth-scale/i);
assert.match(action, /data-depth-ft="0.5" data-depth-frame="12"/);
assert.match(context.buildDepthQueryPopupHtml(0), /data-depth-ft="0"/);
assert.match(context.buildDepthQueryPopupHtml(0.001), /data-depth-ft="0.001"/);
assert.doesNotMatch(context.buildDepthQueryPopupHtml(null), /data-depth-ft/);
assert.equal(displayedDepth(action), '6 in');
assert.equal(action.match(/<button/g)?.length, 1, 'The depth and action share one focus stop');
assert.match(action, /<button class="point-forecast-action point-visualize-entry"[^>]+aria-haspopup="dialog"[^>]*>[^]*depth-query-number[^]*Visualize this flood[^]*→[^]*<\/button>/);
context.currentFloodLayer = {_floodmapperFrame:{dataMode:'observed'}};
const past = context.buildDepthQueryPopupHtml(0.5);
assert.equal(past, action.replace("Forecast Water Depth", "Depth Reanalysis"),
  "Past and Forecast have the same numeric button, timestamp ownership and visualization");
assert.match(context.buildDepthQueryPopupHtml(0), /data-depth-ft="0" data-depth-frame="12"/);
assert.match(context.buildDepthQueryPopupHtml(0.001), /data-depth-ft="0.001"/);
assert.doesNotMatch(context.buildDepthQueryPopupHtml(null), /data-depth-ft/);
context.currentFloodLayer._floodmapperFrame.dataMode = "return-interval";
context.getPointDepthChartTitle = () => "Modeled Depth";
const synthetic = context.buildDepthQueryPopupHtml(0.5);
assert.match(synthetic, /Modeled Depth/);
assert.doesNotMatch(synthetic, /point-visualize-entry|data-depth-ft/);
context.currentFloodLayer = null;
delete context.getPointDepthChartTitle;
assert.equal(context.formatDepthQueryValue(0.1), '0–1.2 in');
assert.equal(context.formatDepthQueryValue(0.10001), '1.2 in');
load('finiteStructureNumber');
load('getNsiFirstOccupiedFloorNavd88');
load('getNsiWaterAboveFloor');
load('getNsiStructureImpactStyle');
load('formatNsiImpactStatus');
// Decimal stages must agree between the marker and popup at the inclusive edges.
for (const [ground, rise, stage, color, status] of [
  [3.8, 2, 5.9, '#fbbf24', 'at'],
  [5.2, 0.5, 5.8, '#fbbf24', 'at'],
  [3.8, 2, 5.90001, '#fb7185', 'above'],
  [3.9, 2, 5.8, '#fbbf24', 'at'],
  [3.9, 2, 5.79999, '#fbbf24', 'below'],
  [3.9, 2, 5.4, '#fbbf24', 'below'],
  [3.9, 2, 5.39999, '#22d3ee', 'below'],
]) {
  const p = {localGroundNavd88Ft: ground, foundationHeightFt: rise};
  assert.equal(context.getNsiStructureImpactStyle(p, stage).fillColor, color);
  assert.ok(context.formatNsiImpactStatus(p, stage).includes(status + ' the occupied first floor.'));
}
for (const [stage, text] of [[0.5, '6 in above'], [-0.5, '6 in below'], [1, '1.0 ft above']]) {
  assert.ok(context.formatNsiImpactStatus({modeledFirstFloorNavd88Ft: 0}, stage).includes(text));
}
load('buildNsiStructurePopup');
const structure = context.buildNsiStructurePopup({properties: {localGroundNavd88Ft: -0.5, foundationHeightFt: 0.5}});
assert.match(structure, /6 in above the occupied first floor/);
assert.match(structure, /<strong>0.0 ft NAVD88<\/strong>/);
const missingFloor = context.buildNsiStructurePopup({properties: {address: 'Example structure', foundationHeightFt: 0.5}});
assert.match(missingFloor, /Choose a water level to compare/);
assert.match(missingFloor, /<strong>—<\/strong>/);

load('buildHouseAlertPopup');
const parcel = context.buildHouseAlertPopup({properties: {address: 'Example parcel', parcelId: 123}});
assert.match(parcel, /<h3>Example parcel<\/h3>/);
assert.match(parcel, /data-focus-restore-key="parcel-profile:123"/);
assert.match(parcel, /See Flood History &amp; Projections/);

// Execute the physics map-click path, including conversion from meters.
let popup;
Object.assign(context, {
  mapClickMode: 'depth', currentSeriesHours: [{}], currentHourIndex: 0,
  lastRenderToken: 0, floodFrameState: 'ready', mapQueryGeneration: 0, persistentDepthQueryContext: null,
  cancelPendingTownAddressLookup: () => false,
  getPhysicsAssetForEntry: () => ({}),
  samplePhysicsDepth: async () => ({depthM: 0.1524, wet: true}),
  getActivePhysicsManifest: () => ({cycleId: 'test'}),
  openPersistentFloodPopup: (_latlng, html) => { popup = html; },
  toast: message => { throw new Error(message); }, console,
});
vm.runInContext(extract('beginMapQuery') + '\nasync ' + extract('handleDepthQueryClick'), context);
await context.handleDepthQueryClick({latlng: {lat: 1, lng: 1}});
assert.equal(displayedDepth(popup), '6 in');
context.samplePhysicsDepth = async () => ({depthM: 0.3048, wet: true});
await context.handleDepthQueryClick({latlng: {lat: 1, lng: 1}});
assert.equal(displayedDepth(popup), '1.00 ft');
context.samplePhysicsDepth = async () => ({depthM: 0.6096, wet: true});
await context.handleDepthQueryClick({latlng: {lat: 1, lng: 1}});
assert.equal(displayedDepth(popup), '2.00 ft');

const renderer = fs.readFileSync(path.join(root, 'assets/3d/north-wildwood-3d.js'), 'utf8');
new vm.Script(renderer, {filename: 'north-wildwood-3d.js'});
load('buildBuildingPopupHtml', renderer);
assert.match(context.buildBuildingPopupHtml({address: 'Example building'}), /<h3>Example building<\/h3>/);
assert.match(context.buildBuildingPopupHtml({}), /North Wildwood building/);
console.log(`Depth units passed; ${compiled} inline scripts compiled.`);
