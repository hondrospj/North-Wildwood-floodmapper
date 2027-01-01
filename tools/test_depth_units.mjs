import { buildStreetData, withStreetData } from './build_north_wildwood_depth_streets.mjs';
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
load('compactDepthPopupPadding');
context.window = {innerHeight:568};
context.map = {attributionControl: {getContainer: () => ({
  getBoundingClientRect: () => ({bottom:362, height:38})
})}};
const [topPadding, bottomPadding] = context.compactDepthPopupPadding(168);
assert.ok(topPadding >= 70 && 568 - topPadding - bottomPadding >= 240,
  'Allow room for the street name, reading and action on a short phone');
assert.ok(568 - bottomPadding < 324, 'Bottom-edge taps must clear the map credits');
context.window.innerHeight = 844;
context.map = {};
assert.deepEqual([...context.compactDepthPopupPadding(168)], [126,168]);
delete context.window;
delete context.map;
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
context.getPointDepthChartTitle = () => 'Visualize flood';
context.lastRenderToken = 12;
context.getPointDepthScaleHtml = () => { throw Error("No graphic belongs in the initial popup"); };
// A depth tap resolves the street from the same point, without requesting map
// tiles or an external geocoder. Rebuilding the index must be reproducible.
const pointSource = fs.readFileSync(path.join(root, 'assets/point-depth-forecast.js'), 'utf8');
assert.equal(withStreetData(pointSource), pointSource, 'Regenerate the street index from the municipal road layer');
const point = {document: {addEventListener() {}}, escapeTownAddressHtml: value => value};
point.window = point;
vm.runInNewContext(pointSource, point);
context.buildPointDepthStreetHtml = point.buildPointDepthStreetHtml;
for (const [lat, lng, label] of [
  [39.000914996, -74.796554270, 'Atlantic Avenue'],
  [39.000660636, -74.796528219, '10th Avenue'],
  [39.002992169, -74.799699446, '10th and New Jersey'],
  [39.002881036, -74.799548152, '10th Avenue'],
  [39.003097126, -74.799842336, '10th Avenue'],
  [39.001194358, -74.796597668, ''],
  [39.003431084, -74.799168619, 'New Jersey Avenue'],
  [39.002118314, -74.798022133, 'Central Avenue'],
  [39.002263496, -74.797647297, 'Central Avenue'],
  [39.004937445, -74.802343499, '10th Avenue'],
  [39.020353652, -74.795059679, 'Seabreeze Court'],
  [39.001888863, -74.798198233, '10th and Central'],
  [39.002786821, -74.805941299, 'Hoffman Canal Avenue'],
  [39.004300291, -74.801479246, '10th Avenue'],
  [39.004237911, -74.800950121, 'New York Avenue'],
  [39.003011926, -74.799726343, '10th and New Jersey'],
  [39.000566909, -74.797132360, ''],
  [39.020970702, -74.799549664, 'Beach Creek Bridge'],
  [39.018666139, -74.794938054, 'Seaspray Court'],
  [38.993657567, -74.809163358, '26th Avenue'],
  [39.009541217, -74.791790305, 'Olde New Jersey and Spruce'],
  [38.999314446, -74.794763902, '10th Avenue'],
  [38.996154117, -74.801483975, '18th Avenue'],
  [38.995599726, -74.800725973, '18th Avenue'],
  [39.006483419, -74.804594506, ''],
  [39.000000000, -74.780000000, ''],
  [38.993084235, -74.798004006, 'Boardwalk'],
  [38.999065582, -74.790187559, 'Boardwalk'],
  [39.001928533, -74.798252338, '10th and Central'],
  [39.001850167, -74.798144984, '10th and Central'],
  [39.001966366, -74.798206164, '10th and Central'],
  [38.999312718, -74.795383816, 'Surf Avenue'],
  [38.999581145, -74.795059448, '10th and Surf'],
]) {
  const popup = context.buildDepthQueryPopupHtml(0.5, {lat, lng});
  const street = popup.match(/<div class="point-street">(.+?)<\/div>/)?.[1] || '';
  assert.equal(street.replace(/<[^>]+>/g, ''), label, `${lat}, ${lng}`);
  assert.equal(displayedDepth(popup), '6 in');
  assert.equal(popup.includes('point-street'), Boolean(label));
}
for (const invalid of [null, {}, {lat:39, lng:NaN}, {lat:Infinity, lng:-74.8}]) {
  assert.equal(point.buildPointDepthStreetHtml(invalid), '');
}
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/road-labels.js'), 'utf8'), point);
const junction = {lat:39.00299217, lng:-74.79969945};
point.map = {getZoom: () => 17};
assert.match(point.buildPointDepthStreetHtml(junction), /--street-label-size:18px/);
point.document.body = {classList:{contains: cls => cls === "map-3d-ready"}};
point.NORTH_WILDWOOD_3D = {getMap: () => ({getZoom: () => 19})};
assert.match(point.buildPointDepthStreetHtml(junction), /--street-label-size:20px/);
// Overlapping lines on a map need a real, shared junction to be cross streets.
const road = (name, coordinates) => ({properties:{name}, geometry:{type:'LineString',coordinates}});
const {blocks} = buildStreetData({features:[
  road('Bridge', [[-74.80,39],[-74.80,39.002]]),
  road('Underpass', [[-74.801,39.001],[-74.799,39.001]])
]});
assert.equal(blocks.length, 2);
assert.ok(blocks.every(([,from,to])=>!from && !to));

const action = context.buildDepthQueryPopupHtml(0.5);
assert.match(action, /<h3>Forecast Water Depth<\/h3>/);
assert.doesNotMatch(action, /<svg|point-person|point-car|point-depth-scale/i);
assert.match(action, /data-depth-ft="0.5" data-depth-frame="12"/);
assert.match(context.buildDepthQueryPopupHtml(0), /data-depth-ft="0"/);
assert.match(context.buildDepthQueryPopupHtml(0.001), /data-depth-ft="0.001"/);
assert.doesNotMatch(context.buildDepthQueryPopupHtml(null), /data-depth-ft/);
assert.equal(displayedDepth(action), '6 in');
assert.equal(action.match(/<button/g)?.length, 1, 'The depth and action share one focus stop');
assert.match(action, /<button class="point-forecast-action point-visualize-entry"[^>]+aria-haspopup="dialog"[^>]*>[^]*depth-query-number[^]*Visualize flood[^]*→[^]*<\/button>/);
context.currentFloodLayer = {_floodmapperFrame:{dataMode:'observed'}};
const past = context.buildDepthQueryPopupHtml(0.5);
const corner = context.buildDepthQueryPopupHtml(0.5, {lat:39.00299217, lng:-74.79969945});
assert.match(corner, /<h3 class="depth-reanalysis">Depth Reanalysis<\/h3>/);
assert.match(corner, /<b>10th and New Jersey<\/b>/);
assert.equal(displayedDepth(corner), '6 in');
assert.equal(past, action.replace("<h3>Forecast Water Depth", '<h3 class="depth-reanalysis">Depth Reanalysis'),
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
