// Offline reader regression. Only network and image decoding are simulated.
// The real reader still checks manifest fields, digests and cache keys.
const assert = require("node:assert/strict");
const { createHash, webcrypto } = require("node:crypto");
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

function fixture(fault) {
  const counts = {index: 0, blocks: 0, queries: 0};
  const files = new Map();
  let current;
  function image(tag) {
    const bytes = JSON.stringify(tag);
    const id = hash(bytes);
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
    return new Response(body);
  }
  async function createImageBitmap(blob) {
    const tag = JSON.parse(await blob.text());
    const block = tag.kind === "block", query = tag.kind === "query";
    const width = block ? 2048 : query ? 768 : 2186;
    const height = block ? 573 : query ? 3 : 2824;
    // Only pixel (0, 0) is requested from either terrain image.
    const data = new Uint8ClampedArray(block || query ? width * height * 4 : 4);
    if (tag.kind === "groups") data.set([0, 8, 3, 255]);
    if (tag.kind === "ground") data.set([128, 24, 0, 255]);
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
    fetch, createImageBitmap, crypto: webcrypto, Blob, AbortSignal, URL,
    console: fault ? {warn() {}} : console,
    document: {createElement: () => ({getContext: () => ({
      drawImage(bitmap) { this.bitmap = bitmap; },
      getImageData() { return this.bitmap; }
    })})},
    applyTownConfig() {}, fetchJson() {}, FORECAST_URL: "forecast.json",
    getHydraulicOverlayRecord() {}, getOverlayStage() {}, sampleDepthModel() {},
    getDepthQueryGrid() {}, getDepthQueryDisplayDepth() {}, getPointDepthForHydraulicEntry() {},
    prepareStreetRetentionSample() {}, updatePersistentDepthQueryPopup() {},
    getStageValue: e => e?.navd88StageFt, entryTimeMs: e => Date.parse(e.timeUtc),
    latLngToDepthQueryPixel: () => ({x: 0, y: 0}), currentFloodLayer: {}
  };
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
  return {app, reader, counts, load};
}

async function test() {
  for (const alter of [m=>m.forecast.variant="geps20", m=>m.forecast.replay=true,
      m=>m.issued_crest_hold={}, m=>m.forecast.physical_paths=124,
      m=>m.forecast.family_weights={ifs:.25,eps:.25,aifs:.25,geps:.25},
      m=>m.forecast.hours.pop(),m=>m.forecast.hours[72].navd88StageFt+=1]) {
    await assert.rejects(fixture().load(1, alter),/Wrong forecast station|V41 mean series differs/);
  }
  const {app, reader, counts, load} = fixture();
  const first = await load(1), mean = first("mean");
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
    assert.equal(f.counts.blocks, ["corrupt", "wrong-scenario"].includes(fault) ? 1 : 0);
    assert.equal(f.counts.queries, 3, fault + " must fall back to original tables and skip missing times");
    for (const n of [0, 127, 572]) {
      assert.equal(f.app.getPointDepthForHydraulicEntry(p, rows[n]), depth(1, "lowEnd", n, group) / 1000);
    }
  }
  console.log("Point forecast series, block reuse, scenario/run isolation, popup and fallback checks passed");
}

test().catch(error => { console.error(error); process.exitCode = 1; });
