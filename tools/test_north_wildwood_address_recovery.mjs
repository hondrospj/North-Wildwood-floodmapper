// Exercise real provider fetches, deadlines and cancellation through address search.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('app/runtime/27-mobile-and-address.js', import.meta.url), 'utf8');
const parcelSource = fs.readFileSync(new URL('app/runtime/25-structures-and-parcels.js', import.meta.url), 'utf8');
const config = JSON.parse(fs.readFileSync(new URL("./app/town-profile.json", import.meta.url), "utf8")).config;
const flush = async () => { for (let n = 0; n < 20; n++) await Promise.resolve(); };

function setup(fetchResult) {
  const timers = new Map();
  const requests = [];
  const events = {};
  const button = { disabled: false };
  const input = { value: '100 New Jersey Ave', focus() {}, addEventListener: (name, fn) => { events[name] = fn; } };
  const form = { dataset: {}, addEventListener: (name, fn) => { events[name] = fn; } };
  const status = { textContent: '', classList: { toggle() {} } };
  const markers = new Set();
  let marker3d = null;
  const popups = [];
  let activePopup = null;
  const context = vm.createContext({
    console, Promise, URLSearchParams, AbortController,
    TOWN_CONFIG: config, townAddressSearchGeneration: 0, townAddressMarker: null, municipalBoundaryFeature: null, mapQueryGeneration: 0,
    setTimeout: (fn, ms) => { const id = {}; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
    fetch: (url, options) => { requests.push({ url, ...options }); return fetchResult(url, options, requests.length); },
    document: { getElementById: id => ({ townAddressForm: form, townAddressSearchBtn: button, townAddressInput: input, townAddressStatus: status }[id]), body: { classList: { contains: () => false } } },
    map: { hasLayer: marker => markers.has(marker), removeLayer: marker => markers.delete(marker), setView() {}, getZoom: () => 10 },
    window: { NORTH_WILDWOOD_3D: { setAddressMarker: point => { marker3d = point; } } },
    L: { latLng: (lat, lng) => ({ lat, lng }), divIcon: () => ({}), marker: () => ({
      addTo() { markers.add(this); return this; }
    }) },
    findParcelFeatureForLocation: async () => null,
    openPersistentFloodPopup(_point, html) {
      activePopup?.remove();
      let onRemove;
      const popup = { html, removed: false, once(_event, callback) { onRemove = callback; },
        remove() { this.removed = true; onRemove?.(); if (activePopup === this) activePopup = null; } };
      popups.push(popup);
      activePopup = popup;
      return popup;
    }
  });
  vm.runInContext(source, context);
  return { context, timers, requests, button, input, status, popups, events, markers, get marker3d() { return marker3d; } };
}
const valid = { ok: true, json: async () => ({ candidates: [{
  location: { x: -74.8, y: 39.005 }, address: '100 New Jersey Ave, North Wildwood',
  attributes: { Addr_type: 'PointAddress' }, score: 100
}] }) };
const never = () => new Promise(() => {});

// Never leave an address pan pending behind the 3D building dialog.
for (const [mode, reducedMotion, expected] of [
  ['3d', false, false], ['3d', true, false], ['2d', true, false], ['2d', false, true]
]) {
  const t = setup(url => url.includes('arcgis') ? Promise.resolve(valid) : Promise.resolve({ ok: false }));
  t.context.document.body.dataset = { mapViewMode: mode };
  t.context.window.matchMedia = query => ({ matches: reducedMotion && query === '(prefers-reduced-motion: reduce)' });
  const moves = [];
  t.context.map.setView = (point, zoom, options) => {
    moves.push([point.lat, point.lng, zoom, options.animate, t.popups.length]);
  };
  await t.context.searchTownAddress(t.input.value);
  assert.deepEqual(moves, [[39.005, -74.8, 17, expected, 0]]);
  assert.equal(t.popups.length, 1);
}

// A response or body that never settles cannot withhold a successful peer forever.
for (const stallBody of [false, true]) {
  for (const decisive of [false, true]) {
    const usable = decisive ? valid : { ...valid, json: async () => {
      const result = await valid.json();
      result.candidates[0].score = 72;
      return result;
    } };
    const t = setup(url => url.includes('arcgis') ? Promise.resolve(usable) : stallBody ? Promise.resolve({ ok: true, json: never }) : never());
    let completed = false;
    const job = t.context.searchTownAddress(t.input.value).then(() => { completed = true; });
    await flush();
    assert.equal(completed, decisive, 'Only a decisive exact result may finish without waiting for the peer deadline');
    assert.equal(t.timers.size, decisive ? 0 : 1);
    for (const { fn, ms } of [...t.timers.values()]) { assert.equal(ms, 8000); fn(); }
    await job;
    assert.equal(t.requests.find(r => r.url.includes('nominatim')).signal.aborted, true);
    assert.equal(t.requests.find(r => r.url.includes('arcgis')).signal.aborted, false);
    assert.equal(t.button.disabled, false);
    assert.match(t.status.textContent, /Closest match/);
    assert.equal(t.popups.length, 1);
    assert.equal(t.timers.size, 0);
    if (decisive) {
      await t.context.searchTownAddress(t.input.value);
      assert.equal(t.requests.length, 4);
      assert.equal(t.requests[2].signal.aborted, false, 'A later ArcGIS request has its own abort state');
      assert.equal(t.requests[3].signal.aborted, true);
      assert.equal(t.popups.length, 2);
    }
  }
}

// Both unavailable providers recover the UI, without placing a fake result.
{
  const t = setup(never);
  const job = t.context.searchTownAddress(t.input.value);
  await flush();
  for (const { fn } of [...t.timers.values()]) fn();
  await job;
  assert.equal(t.button.disabled, false);
  assert.match(t.status.textContent, /No close/);
  assert.equal(t.popups.length, 0);
  assert.equal(t.timers.size, 0);
}

// Clear and a replacement search abort both old providers and discard late results.
{
  const t = setup((url, options, count) => count > 2 ? Promise.resolve(url.includes('arcgis') ? valid : { ok: true, json: async () => [] }) : never());
  const first = t.context.searchTownAddress(t.input.value);
  await flush();
  const second = t.context.searchTownAddress(t.input.value);
  await Promise.all([first, second]);
  assert.ok(t.requests.slice(0, 2).every(r => r.signal.aborted));
  assert.equal(t.popups.length, 1);
  assert.equal(t.button.disabled, false);
  assert.equal(t.timers.size, 0);
}
{
  const t = setup(never);
  const job = t.context.searchTownAddress(t.input.value);
  await flush();
  t.context.clearTownAddressLookup();
  await job;
  assert.ok(t.requests.every(r => r.signal.aborted));
  assert.equal(t.button.disabled, false);
  assert.equal(t.status.textContent, '');
  assert.equal(t.input.value, '');
  assert.equal(t.popups.length, 0);
  assert.equal(t.timers.size, 0);
}
// Clear only owns the address result. A later ordinary map popup stays open.
for (const replacePopup of [false, true]) {
  const t = setup(url => Promise.resolve(url.includes('arcgis') ? valid : { ok: true, json: async () => [] }));
  await t.context.searchTownAddress(t.input.value);
  assert.equal(t.popups[0].removed, false);
  if (replacePopup) t.context.openPersistentFloodPopup(null, 'Independent map query');
  t.context.clearTownAddressLookup();
  assert.equal(t.popups[0].removed, true);
  if (replacePopup) assert.equal(t.popups[1].removed, false);
}
// A failed replacement clears the previous pin and flood profile and allows another lookup.
{
  let match = true;
  const empty = { ok: true, json: async () => [] };
  const t = setup(url => Promise.resolve(match && url.includes('arcgis') ? valid : empty));
  await t.context.searchTownAddress(t.input.value);
  assert.equal(t.markers.size, 1);
  assert.ok(t.marker3d);

  match = false;
  t.input.value = '901 Nowhere Banana Avenue';
  const missing = t.context.searchTownAddress(t.input.value);
  assert.equal(t.markers.size, 0);
  assert.equal(t.marker3d, null);
  assert.equal(t.popups[0].removed, true);
  await missing;
  assert.match(t.status.textContent, /No close/);
  assert.equal(t.input.value, '901 Nowhere Banana Avenue');
  assert.equal(t.button.disabled, false);

  match = true;
  await t.context.searchTownAddress('100 New Jersey Ave');
  assert.equal(t.markers.size, 1);
  assert.ok(t.marker3d);
  assert.equal(t.popups[1].removed, false);
}
// An exact street wins even when another provider rates a different street
// higher. Include shared coordinates, directional prefixes and adjacent blocks.
for (const [query, road, other, score, longitude] of [
  ['100 New Jersey Ave', 'New Jersey Ave', 'Ocean Ave', 72, -74.8],
  ['100 New Jersey Avenue', 'New Jersey Ave', 'Ocean Ave', 90, -74.79744],
  ['100 E 10th Ave', 'East 10th Avenue', 'W 10th Ave', 100, -74.79744],
  ['100 E 10th Ave, North Wildwood, NJ', 'E 10th Ave', 'E 11th Ave', 95, -74.79744]
]) {
  const approximate = { ok: true, json: async () => ({ candidates: [{
    location: { x: -74.8, y: 39.005 }, address: '100 ' + other + ', North Wildwood',
    attributes: { Addr_type: 'PointAddress' }, score
  }] }) };
  const exact = { ok: true, json: async () => [{
    lat: '39.005', lon: String(longitude),
    address: { house_number: '100', road, village: 'North Wildwood' }
  }] };
  const t = setup(url => Promise.resolve(url.includes('arcgis') ? approximate : exact));
  await t.context.searchTownAddress(query);
  assert.ok(t.status.textContent.includes('100 ' + road), t.status.textContent);
  assert.ok(t.popups[0].html.includes('100 ' + road));
  assert.equal(t.marker3d.lng, longitude);
}

// Within one provider, prefer the best exact match, then fall back to the
// highest score if none is exact (e.g. a typo in the user's street name).
{
  const candidate = (road, score, x) => ({
    address: '100 ' + road + ', North Wildwood', attributes: { Addr_type: 'PointAddress' },
    score, location: { x, y: 39.005 }
  });
  const candidates = [
    candidate('W 10th Ave', 100, -74.80),
    candidate('E 10th Ave', 71, -74.79),
    candidate('E 10th Ave', 77, -74.785)
  ];
  const t = setup(async url => ({ ok: true, json: async () => url.includes('arcgis') ? { candidates } : [] }));
  await t.context.searchTownAddress('100 East 10th Avenue');
  assert.equal(t.marker3d.lng, candidates[2].location.x);
  await t.context.searchTownAddress('100 W 10th Aveneu');
  assert.equal(t.marker3d.lng, candidates[0].location.x);
}

// Both providers must return address-level precision for a numbered lookup.
{
  const {context} = setup(never);
  const arcgis = (type, label, x = -74.79744, y = 38.99498) => ({
    attributes: { Addr_type: type, Match_addr: label }, location: { x, y }, score: 100
  });
  const street = arcgis('StreetName', 'Ocean Ave, Wildwood, New Jersey, 08260');
  const locality = arcgis('Locality', 'North Wildwood, New Jersey');
  assert.equal(context.normalizeArcgisTownCandidate(street, '9999 Ocean Avenue'), null);
  assert.equal(context.normalizeArcgisTownCandidate(locality, 'Totally Invalid Road'), null);
  assert.ok(context.normalizeArcgisTownCandidate(street, 'Ocean Avenue'));
  const exact = arcgis('PointAddress', '1601 Ocean Ave, Wildwood, New Jersey, 08260');
  assert.equal(context.normalizeArcgisTownCandidate(exact, '160 Ocean Avenue'), null);
  assert.equal(context.normalizeArcgisTownCandidate(exact, '1601 Oceen Avenue').streetAddress, '1601 ocean ave');
  const nominatim = { lat: '38.99498', lon: '-74.79744', address: { road: 'Ocean Avenue', village: 'North Wildwood' } };
  assert.equal(context.normalizeNominatimTownCandidate(nominatim, '1601 Ocean Avenue'), null);
  nominatim.address.house_number = '1601';
  assert.equal(context.normalizeNominatimTownCandidate(nominatim, '1601 Ocean Avenue').streetAddress, '1601 ocean ave');

  for (const name of ['pointInRing', 'pointInParcelFeature']) {
    const definition = parcelSource.match(new RegExp(`^    function ${name}\\([^\\n]*\\) \\{\\n.*?^    \\}`, 'ms'));
    assert.ok(definition, name);
    vm.runInContext(definition[0], context);
  }
  context.municipalBoundaryFeature = { geometry: { type: 'Polygon', coordinates: [
    [[-74.8, 38.99], [-74.79, 38.99], [-74.79, 39.01], [-74.8, 39.01], [-74.8, 38.99]]
  ] } };
  assert.ok(context.normalizeArcgisTownCandidate(exact, '1601 Ocean Avenue'));
  assert.equal(context.normalizeArcgisTownCandidate(
    arcgis('PointAddress', '3101 Pacific Ave, Wildwood, New Jersey, 08260', -74.81157, 38.99118),
    '3101 Pacific Avenue'), null);
}

// Native form wiring unlocks the second submission as soon as the user edits.
{
  const t = setup((url, options, count) => count <= 2 ? never() :
    Promise.resolve(url.includes('arcgis') ? valid : { ok: true, json: async () => [] }));
  t.context.wireTownAddressLookup();
  t.input.value = '200 Ocean Avenue';
  t.events.submit({ preventDefault() {} });
  assert.equal(t.button.disabled, true);
  t.input.value = '100 New Jersey Ave';
  t.events.input();
  assert.equal(t.button.disabled, false);
  assert.ok(t.requests.every(request => request.signal.aborted));
  t.events.submit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(t.requests.length, 4);
  assert.match(t.status.textContent, /100 New Jersey Ave/);
  assert.equal(t.popups.length, 1);
}

console.log('Address recovery passed: provider precision, boundary, body deadlines, partial success, popup ownership, clear and form replacement cancellation.');
