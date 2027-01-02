// Offline reader regression. Only network and image decoding are simulated.
// The real reader still checks manifest fields, digests and cache keys.
const assert = require("node:assert/strict");
const { createHash, webcrypto } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "reader.js"), "utf8");
const hash = bytes => createHash("sha256").update(bytes).digest("hex").slice(0, 24);
const start = (Math.floor(Date.now()/21600000)*6+1)*3600000;
const stamp = n => new Date(start + n * 900000).toISOString();
const labels = ["mean", "lowEnd", "highEnd"];
const group = 2051;
const depth = (cycle, scenario, n, g) => n === 0 ? 0 : cycle * 5000 + labels.indexOf(scenario) * 1000 + n + g;
const point = (g = group) => ({group: g, cache: new Map()});
const terrain = { groups: [0, 8, 3], ground: [128, 24, 0] };

const planeHash = {};
for (const [name, rgb] of Object.entries(terrain)) {
  const plane = Buffer.alloc(2186 * 2824 * 3);
  plane.set(rgb);
  planeHash[name] = hash(plane);
}

function fixture(fault, water, tiles) {
  const counts = {index: 0, blocks: 0, queries: 0};
  const files = new Map();
  let current;
  let corrupt = fault;
  function image(tag) {
    const bytes = JSON.stringify(tag);
    // Match the catalog builder. Terrain IDs hash decoded RGB bytes.
    const id = planeHash[tag.kind] ?? hash(bytes);
    files.set(id + ".png", bytes);
    return id;
  }
  async function fetch(url) {
    const name = new URL(url).pathname.split("/").pop();
    if (name === "current.json") return Response.json(current);
    if (name === "points-v1.json") {
      counts.index++;
      if (fault === "missing") return new Response(null, {status: 404});
      return Response.json(files.get(new URL(url).pathname.split("/").at(-2)));
    }
    const body = files.get(name);
    if (!body) throw Error("Unexpected request " + url);
    const tag = JSON.parse(body);
    if (tag.kind === "block") {
      counts.blocks++;
      // A valid, decodable block with the wrong bytes must still be rejected.
      if (fault === "corrupt") return new Response(JSON.stringify({...tag, cycle: 9}));
    }
    if (tag.kind === "query") counts.queries++;
    if (corrupt === tag.kind) {
      corrupt = null; // Only the first response is bad, so the next can recover.
      return Response.json({...tag, cycle: 9, altered: true});
    }
    return new Response(body);
  }
  async function createImageBitmap(blob) {
    const tag = JSON.parse(await blob.text());
    const block = tag.kind === "block", query = tag.kind === "query";
    const width = block ? 2048 : query ? 768 : 2186;
    const height = block ? 573 : query ? 3 : 2824;
    const data = new Uint8ClampedArray(width * height * 4);
    if (terrain[tag.kind]) data.set([...terrain[tag.kind], 255]);
    if (tag.altered) data[1]++;
    for (const g of [3, group, group + 1]) {
      if (!query && !(block && tag.block === Math.floor(g / 2048))) continue;
      for (let y = 0; y < (block ? 573 : 1); y++) {
        const v = depth(tag.cycle, tag.scenario, block ? y : tag.n, g);
        data.set([v >> 8, v & 255, 0, 255], 4 * (block ? y * width + g % width : g));
      }
    }
    return {width, height, data, close() {}};
  }
  const app = {
    fetch, createImageBitmap, crypto: webcrypto, Blob, AbortSignal, URL, Response, DecompressionStream,
    northWildwoodPointTiles:tiles,
    FLOOD_COMPOSITE_CACHE_COMPACT: Boolean(water),
    northWildwoodWater: water, setTimeout,
    console: fault ? {warn() {}} : console,
    document: {createElement: () => ({getContext: () => ({
      drawImage(bitmap, x, y) { this.bitmap = bitmap; this.start = y * bitmap.width * 4; },
      getImageData(x, y, w, h) { return {data: this.bitmap.data.subarray(this.start, this.start + w * h * 4)}; }
    })})},
    applyTownConfig() {}, fetchJson() {}, FORECAST_URL: "forecast.json",
    getHydraulicOverlayRecord() {}, getOverlayStage() {}, sampleDepthModel() {},
    getDepthQueryGrid() {}, getDepthQueryDisplayDepth() {}, getPointDepthForHydraulicEntry() {},
    prepareStreetRetentionSample() {}, updatePersistentDepthQueryPopup() {},
    getStageValue: e => e?.navd88StageFt, entryTimeMs: e => Date.parse(e.timeUtc),
    latLngToDepthQueryPixel: () => ({x: 0, y: 0}), currentFloodLayer: {}
  };
  const listeners = {};
  app.document.addEventListener = app.addEventListener = (name, fn) => { listeners[name] = fn; };
  app.setInterval = () => {};
  app.window = app;
  vm.runInNewContext(source, app);
  app.applyTownConfig({});
  const reader = app.coastalRasterMap;
  async function load(cycle, alter) {
    const run = hash("run" + cycle);
    const groupId = image({kind: "groups"}), groundId = image({kind: "ground"});
    const forecast = {usgsGaugeId: "01411360", stationId: "8535581", navd88OffsetFromMllwFt: -2.75,
      sourceCycleUtc:stamp(-4),issuedUtc:stamp(-4),sourceType:"SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS",
      weatherPaths:103,sourceCsvSha256:"a".repeat(64),sourceDatum:"MLLW",mapDatum:"NAVD88",
      forecastStartUtc: stamp(0), forecastEndUtc: stamp(572), scenarioForecasts: {}};
    const index = {version: 1, run, gridId: reader.gridId, groupId, forecastStartUtc: stamp(0),
      blockSize: 2048, steps: 573, scenarios: {}};
    const frames = {};
    for (const scenario of labels) {
      const hours = [];
      for (let n = 0; n < 573; n++) {
        if (n % 4 === 0) hours.push({timeUtc: stamp(n), navd88StageFt: 3.5, mllwStageFt:6.25});
        const query = image({kind: "query", cycle, scenario, n});
        frames[scenario + "/" + (start / 1000 + n * 900)] = {depth: query, dynamic: query, query};
      }
      forecast.scenarioForecasts[scenario] = {hours};
      index.scenarios[scenario] = [0, 1].map(block => image({kind: "block", cycle, scenario, block}));
    }
    if (fault === "wrong-run") index.run = hash("other");
    if (fault === "wrong-scenario") index.scenarios.lowEnd = index.scenarios.mean;
    if (fault === "shared-block") index.scenarios.lowEnd[0] = index.scenarios.mean[0];
    if (fault === "shared-scenario") {
      index.scenarios.lowEnd = index.scenarios.mean;
      for (const key of Object.keys(frames)) {
        if (key.startsWith("lowEnd/")) frames[key] = frames[key.replace("lowEnd/", "mean/")];
      }
    }
    files.set(run, index);
    current = {version: 1, run, gridId: reader.gridId, groupId, groundId, forecast, frames,
      folder: "cycles/" + run + "/", town: "north", width: 2186, height: 2824, queryWidth: 768, queryHeight: 3};
    forecast.hours = forecast.scenarioForecasts.mean.hours.map(point => ({...point}));
    if (alter) alter(current);
    const loaded = await reader.forecast();
    return scenario => Array.from({length: 573}, (_, n) => ({
      ...loaded.scenarioForecasts[scenario].hours[Math.floor(n / 4)], timeUtc: stamp(n)
    }));
  }
  return {app, reader, counts, load, listeners};
}

async function test() {
  // Exercise the production tile layout, in-flight sharing and verified
  // fallback. A valid gzip with altered terrain must not change a reading.
  for (const fault of ["valid","missing","corrupt","stale","empty"]) {
    const area=128*128, data=Buffer.alloc(5*area);
    data[area]=8; data[2*area]=3; data[3*area]=128; data[4*area]=24;
    const name=hash(data);
    const tiles={width:2186,height:2824,side:128,groupId:planeHash.groups,
      groundId:planeHash.ground,names:[fault==="empty"?"":name]};
    const f=fixture(null,null,tiles);
    tiles.gridId=fault==="stale"?hash("older"):f.reader.gridId;
    const rows=(await f.load(1))("mean");
    f.app.currentFloodLayer._floodmapperFrame={entry:rows[27],phase:"slack",stage:3.5};
    const fetch=f.app.fetch;
    let tilesRead=0, rastersRead=0;
    f.app.fetch=async url=>{
      if(url==="./assets/point-depth/"+name+".bin"){
        tilesRead++;
        if(fault==="missing")return new Response(null,{status:404});
        if(fault==="corrupt")data[4*area]++;
        return new Response(gzipSync(data));
      }
      if(Object.values(planeHash).some(id=>url.endsWith(id+".png")))rastersRead++;
      return fetch(url);
    };
    const sample=()=>f.reader.sample(39,-74);
    for(const cell of [...await Promise.all([sample(),sample()]),await sample()]){
      if(fault==="empty")assert.equal(cell,null);
      else {
        assert.equal(cell.group,group);
        assert.equal(cell.elevation,2.4);
        assert.equal(f.reader.shown(cell),depth(1,"mean",27,group)/1000);
      }
    }
    assert.equal(tilesRead,["empty","stale"].includes(fault)?0:1,fault);
    assert.equal(rastersRead,["empty","valid"].includes(fault)?0:2,fault);
  }
  {
    const {app, listeners} = fixture();
    let refreshes = 0;
    app.clearTimeout = () => {};
    app.setTimeout = () => { refreshes++; };
    listeners.pageshow({persisted: false});
    assert.equal(refreshes, 0, "Startup already requested the forecast");
    listeners.pageshow({persisted: true});
    assert.equal(refreshes, 1, "Restoring a cached map checks for a new cycle");
    listeners.visibilitychange();
    assert.equal(refreshes, 2, "Foregrounding the tab still checks the forecast");
  }
  // Hold the real reader's first encoder open while a rapid selection
  // supersedes it. The unfinished image must never replace the new hour.
  {
    const painted = [];
    let release, started;
    const busy = new Promise(resolve => { started = resolve; });
    const firstPaint = new Promise(resolve => { release = resolve; });
    const setup = fixture(null, {
      compatible: () => true,
      cachedOverlay: () => null,
      async overlay(image, url) {
        painted.push(url);
        if (painted.length === 1) {
          started();
          await firstPaint;
        }
        if (painted.length === 3) throw Error("Encoder failure");
        return {url};
      }
    });
    setup.app.getDrainageRasterImage = async () => ({naturalWidth: 2186, naturalHeight: 2824});
    const hours = (await setup.load(1))("mean");
    let selected = 0;
    const render = index => setup.reader.overlay("depth", 3.5, "filling", hours[index], hours, () => selected === index);
    const previous = render(0);
    await busy;
    const changes = Array.from({length: 27}, (_, i) => render(selected = i + 1));
    const last = changes.pop();
    assert.ok((await Promise.all(changes)).every(result => result === null));
    assert.equal(painted.length, 1);
    release();
    assert.equal(await previous, null);
    assert.equal((await last).url, painted[1]);
    assert.equal(setup.counts.queries, 2, "Only the first and last selection fetch depth tables");
    await assert.rejects(render(++selected), /Encoder failure/);
    assert.equal((await render(++selected)).url, painted[3], "An encoder failure must leave the next hour usable");

    // Two slow downloads, then several selections spaced far enough apart to
    // escape a debounce. Only the newest one should start when a slot opens.
    const downloads = [];
    let resume;
    const held = new Promise(resolve => { resume = resolve; });
    setup.app.setTimeout = callback => queueMicrotask(callback);
    setup.app.getDrainageRasterImage = async url => {
      downloads.push(url);
      await held;
      return {naturalWidth: 2186, naturalHeight: 2824};
    };
    const slow = [];
    for (let step = 0; step < 7; step++) {
      slow.push(render(++selected));
      await new Promise(setImmediate);
    }
    assert.equal(downloads.length, 2, "limit live frames waiting for files");
    resume();
    const final = slow.pop();
    assert.ok((await Promise.all(slow)).every(frame => frame === null));
    assert.equal((await final).url, downloads[2]);
    assert.equal(downloads.length, 3, "skip superseded downloads");
  }
  for (const alter of [m=>m.forecast.variant="geps20", m=>m.forecast.replay=true,
      m=>m.issued_crest_hold={}, m=>m.forecast.physical_paths=124,
      m=>m.forecast.petssCycleUtc=stamp(24),
      m=>m.forecast.family_weights={ifs:.25,eps:.25,aifs:.25,geps:.25},
      m=>m.forecast.hours.pop(),m=>m.forecast.hours[72].navd88StageFt+=1]) {
    await assert.rejects(fixture().load(1, alter),/Wrong forecast station|V41 mean series differs/);
  }
  const {app, reader, counts, load} = fixture();
  const first = await load(1), mean = first("mean");
  assert.equal((await reader.forecast()).petssCycleUtc, stamp(-4), "Freshness uses the verified issue");
  for (const value of [-50, 50, 999]) {
    await assert.rejects(fixture().load(1, m => {
      const row = m.forecast.scenarioForecasts[value > 0 ? "highEnd" : "lowEnd"].hours[1];
      row.navd88StageFt = value;
      row.mllwStageFt = value + 2.75;
    }), /Invalid forecast hour/);
  }
  for (const invalid of [1.5, "3", 513]) {
    await assert.rejects(fixture().load(1, m => { m.queryHeight = invalid; }), /Incompatible flood grid/);
  }
  {
    const f = fixture();
    let past;
    await f.load(1, m => {
      const frames = {};
      const frame = Object.values(m.frames)[0];
      for (const name of ["rising", "crest", "ebb-2", "ebb-6", "ebb-12", "ebb-24", "peak"]) {
        for (let n = -50; n <= 200; n++) frames[name + "/" + n] = frame;
      }
      past = {...m, frames, folder: "past/" + m.gridId + "/"};
    });
    const incomplete = structuredClone(past);
    incomplete.frames["other/35"] = incomplete.frames["crest/35"];
    delete incomplete.frames["crest/35"];
    let attempts = 0;
    f.app.fetch = async () => Response.json(++attempts === 1 ? incomplete : past);
    await assert.rejects(f.reader.past(), /Missing historical frame/);
    assert.equal((await f.reader.lookup({navd88StageFt: 3.5}, "slack", 3.5)).key, "crest/35");
    assert.equal(attempts, 2, "A malformed catalog must not poison future lookups");
  }
  for (const fault of ["groups", "ground", "query"]) {
    const f = fixture(fault);
    const rows = (await f.load(1))("mean");
    f.app.currentFloodLayer._floodmapperFrame = {entry: rows[27], phase: "slack", stage: 3.5};
    await assert.rejects(f.reader.sample(39, -74), /checksum mismatch/);
    const sampled = await f.reader.sample(39, -74);
    assert.equal(sampled.elevation, 2.4);
    assert.equal(f.reader.shown(sampled), depth(1, "mean", 27, group) / 1000);
  }
  app.currentFloodLayer._floodmapperFrame = {entry: mean[27], phase: "slack", stage: 3.5};
  const popup = await reader.sample(39, -74);
  assert.equal(popup.group, group);
  assert.equal(reader.shown(popup), depth(1, "mean", 27, group) / 1000);
  assert.ok(counts.queries <= 1, "A popup must not fetch the full timeline");
  const before = counts.queries;
  await reader.prepare(popup, null, mean);
  assert.equal(counts.queries, before, "Chart must not request per-frame tables");
  assert.equal(counts.blocks, 1, "All 573 samples share one block");
  mean.forEach((e, n) => assert.equal(app.getPointDepthForHydraulicEntry(popup, e), depth(1, "mean", n, group) / 1000));
  const neighbor = point(group + 1);
  await reader.prepare(neighbor, null, [mean[572], {...mean[7], isMissingTimelineFrame: true}, mean[27]]);
  assert.equal(neighbor.cache.size, 2, "Sparse timelines keep their gaps");
  assert.equal(app.getPointDepthForHydraulicEntry(neighbor, mean[27]), depth(1, "mean", 27, group + 1) / 1000);
  assert.equal(counts.blocks, 1, "A neighboring group can use the same decoded block");
  assert.equal(counts.index, 1);
  const high = first("highEnd");
  await Promise.all([reader.prepare(popup, null, high), reader.prepare(neighbor, null, high)]);
  assert.equal(counts.blocks, 2, "Concurrent charts share a single in-flight request");
  const second = (await load(2))("highEnd");
  await reader.prepare(popup, null, second);
  for (const [rows, cycle, scenario] of [[mean, 1, "mean"], [high, 1, "highEnd"], [second, 2, "highEnd"]]) {
    assert.equal(app.getPointDepthForHydraulicEntry(popup, rows[572]), depth(cycle, scenario, 572, group) / 1000);
  }
  assert.equal(counts.queries, before);
  const mixed = point();
  await reader.prepare(mixed, null, [mean[1], high[1], second[1]]);
  for (const [rows, cycle, scenario] of [[mean, 1, "mean"], [high, 1, "highEnd"], [second, 2, "highEnd"]]) {
    assert.equal(app.getPointDepthForHydraulicEntry(mixed, rows[1]), depth(cycle, scenario, 1, group) / 1000);
  }
  for (const fault of ["missing", "wrong-run", "corrupt", "wrong-scenario"]) {
    const f = fixture(fault);
    const rows = (await f.load(1))("lowEnd");
    f.app.currentFloodLayer._floodmapperFrame = {entry: rows[127], phase: "slack", stage: 3.5};
    const p = await f.reader.sample(39, -74);
    assert.equal(f.counts.blocks, 0, "A popup uses the original frame without requiring the chart block");
    await f.reader.prepare(p, null, [rows[0], {...rows[1], isMissingTimelineFrame: true}, rows[127], rows[572]]);
    assert.equal(f.counts.blocks, fault === "corrupt" ? 1 : 0);
    assert.equal(f.counts.queries, 3, fault + " must fall back to original tables and skip missing times");
    for (const n of [0, 127, 572]) {
      assert.equal(f.app.getPointDepthForHydraulicEntry(p, rows[n]), depth(1, "lowEnd", n, group) / 1000);
    }
  }
  for (const fault of ["wrong-scenario", "shared-block", "shared-scenario"]) {
    const f = fixture(fault);
    const rows = (await f.load(1))("lowEnd");
    f.app.currentFloodLayer._floodmapperFrame = {entry: rows[0], phase: "slack", stage: 3.5};
    const sampled = await f.reader.sample(39, -74);
    assert.equal(f.reader.shown(sampled), 0, "A dry slot alone cannot distinguish two scenarios");
    await f.reader.prepare(sampled, null, [rows[0], rows[27]]);
    const expected = fault === "shared-scenario" ? "mean" : "lowEnd";
    assert.equal(f.app.getPointDepthForHydraulicEntry(sampled, rows[27]), depth(1, expected, 27, group) / 1000);
    assert.equal(f.counts.blocks, fault === "wrong-scenario" ? 0 : 1);
    assert.equal(f.counts.queries, fault === "wrong-scenario" ? 2 : 1);
  }
  console.log("Point forecast series, block reuse, scenario/run isolation, popup and fallback checks passed");
}

test().catch(error => { console.error(error); process.exitCode = 1; });
