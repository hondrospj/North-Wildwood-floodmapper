#!/usr/bin/env node
import { readAppSource } from './app_source.mjs';

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readAppSource(path.join(here, "..", "index.html"));
const readAsset = relative => fs.readFileSync(path.join(here, "..", relative), "utf8");
const contentVersion = content => createHash("sha256").update(content).digest("hex").slice(0, 16);
const rendererSource = readAsset("assets/3d/north-wildwood-3d.js");
const rendererVersion = contentVersion(rendererSource);
const loaderVersion = contentVersion(readAsset("assets/north-wildwood-loading.js"));
const areaVersion = contentVersion(readAsset("assets/export-area.js"));
const roadVersion = contentVersion(readAsset("assets/road-labels.js"));
const roadImpactsVersion = contentVersion(readAsset("assets/road-impacts.js"));

function extractFunction(name, sourceText = source) {
  const source = sourceText;
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing browser function ${name}`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Unterminated browser function ${name}`);
}

const parserBlockingScripts = [...source.matchAll(/<script\s+src="([^"]+)"(?![^>]*\bdefer\b)/g)].map(match => match[1].replace(/&(?:county|stability)=[^&]+/g, ''));
assert.deepEqual(parserBlockingScripts, [
  `assets/north-wildwood-loading.js?v=${loaderVersion}`,
  "assets/vendor/leaflet@1.9.4/dist/leaflet.js",
  "https://unpkg.com/esri-leaflet@3.0.19/dist/esri-leaflet.js",
  "https://unpkg.com/esri-leaflet-vector@4.3.2/dist/esri-leaflet-vector.js",
  `assets/road-labels.js?v=${roadVersion}`,
  `./assets/app/raster-readers.js?v=${contentVersion(readAsset("assets/app/raster-readers.js"))}`,
  `./assets/3d/north-wildwood-3d.js?v=${rendererVersion}`,
  `./assets/road-impacts.js?v=${roadImpactsVersion}`,
  `assets/avalon-mobile.js?v=${contentVersion(readAsset("assets/avalon-mobile.js"))}`,
  `assets/export-area.js?v=${areaVersion}`,
]);

// The runtime files and images are exact npm leaflet@1.9.4 release bytes. The
// optional debugger map includes the matching 78 original module sources.
const leafletRoot = path.join(here, "../assets/vendor/leaflet@1.9.4");
const leafletReleaseFiles = {
  "LICENSE": "53e8dc25862014e4324741ca18fbe3611e11d42ef69f59f86ea8c5389647d4cb",
  "dist/leaflet.css": "a7837102824184820dfa198d1ebcd109ff6d0ff9a2672a074b9a1b4d147d04c6",
  "dist/leaflet.js": "db49d009c841f5ca34a888c96511ae936fd9f5533e90d8b2c4d57596f4e5641a",
  "dist/images/layers-2x.png": "066daca850d8ffbef007af00b06eac0015728dee279c51f3cb6c716df7c42edf",
  "dist/images/layers.png": "1dbbe9d028e292f36fcba8f8b3a28d5e8932754fc2215b9ac69e4cdecf5107c6",
  "dist/images/marker-icon-2x.png": "00179c4c1ee830d3a108412ae0d294f55776cfeb085c60129a39aa6fc4ae2528",
  "dist/images/marker-icon.png": "574c3a5cca85f4114085b6841596d62f00d7c892c7b03f28cbfa301deb1dc437",
  "dist/images/marker-shadow.png": "264f5c640339f042dd729062cfc04c17f8ea0f29882b538e3848ed8f10edb4da",
  "dist/leaflet.js.map": "ef98786893e3e385526d75cdc65637ab8cab4ba5c5ce1961cecd39c9a5f07b7b"
};
for (const [relative, digest] of Object.entries(leafletReleaseFiles)) {
  const bytes = fs.readFileSync(path.join(leafletRoot, relative));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, relative);
}

const html = readAsset("index.html");
assert.doesNotMatch(html, /\b(?:src|href)="[^"]*\/(?:hydraulic-catalog|proj4|elevation-contours|alert-interaction|county-buildings)\.js\b/);
assert.match(html, /<div id="topBanner" hidden aria-hidden="true">/);
assert.match(html, /<div class="layer-item" title="Show buildings in the current map view\.">\s*<div id="buildingsToggle"[^>]*aria-label="Show buildings" title="Show buildings in the current map view\.">/);
assert.match(html, /<template id="elevationContoursTemplate">/);

assert.match(source, /const OPTIONAL_SCRIPT_URLS = \{[\s\S]+html2canvas[\s\S]+jszip[\s\S]+geotiff/);
assert.match(source, /html2canvas: new URL\("vendor\/html2canvas-1\.4\.1\.min\.js", UI_ASSET_BASE\)\.href/);
assert.match(extractFunction("downloadCurrentSelection"), /await awaitRasterRequest\(ensureExportLibraries\(format, frameItems\.length\)\)/);
assert.match(extractFunction("getDepthQueryImage"), /await ensureDepthQueryLibrary\(\)/);

const backgroundWarmup = extractFunction("scheduleBackgroundDataWarmup");
assert.match(backgroundWarmup, /backgroundDataWarmup = "index-download-only"/);
assert.match(backgroundWarmup, /preloadObservedArchiveIndexText\(\)/);
assert.doesNotMatch(backgroundWarmup, /warmBackgroundData\(\)/);
assert.doesNotMatch(extractFunction("warmBackgroundData"), /TOP_TIDES_URL/);

const observedIndexPreload = extractFunction("preloadObservedArchiveIndexText");
assert.match(observedIndexPreload, /cache: "default"/);
assert.match(observedIndexPreload, /response\.text\(\)/);
assert.doesNotMatch(observedIndexPreload, /response\.json\(\)|JSON\.parse/);

for (const archiveLoader of [
  "ensureObserved15MinuteArchive",
  "ensureLewesHourlyArchive",
  "ensureLewesArchiveIndex",
  "ensureObservedArchiveYear",
]) {
  const loader = extractFunction(archiveLoader);
  assert.match(loader, /cache: "default"/, `${archiveLoader} must reuse the historical browser cache`);
  assert.doesNotMatch(loader, /withFreshJsonUrl/, `${archiveLoader} must not bypass the historical browser cache`);
}

const observedSwitch = extractFunction("switchDataMode");
assert.match(observedSwitch, /await warmBackgroundData\(\{ waitForRefresh: false \}\);[\s\S]+await renderCalendar\(\)/);
assert.doesNotMatch(observedSwitch, /await warmBackgroundData\([^)]*\);\s*await loadObserved\(\)/);

const topTideLoader = extractFunction("loadTopTideEvent");
assert.match(topTideLoader, /if \(!observedData\) await warmRankedFloodArchive\(\)/);
assert.match(topTideLoader, /archiveSource === "lewes"\) await ensureLewesArchiveIndex\(\)/);
assert.match(topTideLoader, /ensureLewesArchiveIndex\(\);[\s\S]+ensureObservedArchiveForDate\(requestedDate\)/);
assert.match(topTideLoader, /await renderCalendar\(\);[\s\S]+scheduleHistoricalTopTideWarmup\(\)/);

// Ranking and on-demand replay are exercised against the source modules in
// test_north_wildwood_top_tides_and_live_observations.mjs.

const historicalTideLoader = extractFunction("loadHistoricalTopTides");
assert.match(historicalTideLoader, /fetchJson\(TOP_TIDES_URL, \{ cache: "default" \}\)/);
assert.doesNotMatch(historicalTideLoader, /withFreshJsonUrl/);

const topTidesWarmup = extractFunction("scheduleTopTidesListWarmup");
assert.match(topTidesWarmup, /loadHistoricalTopTides\(\)\.then\(rank\)/);
assert.doesNotMatch(topTidesWarmup, /setTimeout|requestIdleCallback/);

const reloadAll = extractFunction("reloadAll");
assert.match(reloadAll, /scheduleTopTidesListWarmup\(\);[\s\S]+await loadForecast\([\s\S]+waitForInitialFramePaint\(\)[\s\S]+scheduleBackgroundDataWarmup\(\)/);

const startupPreload = extractFunction("preloadNorthWildwoodExperience");
assert.doesNotMatch(startupPreload, /warmCamera/);
assert.match(startupPreload, /initial-flood-renderer-3d-on-demand/);
assert.doesNotMatch(startupPreload, /OBSERVED_URL/);
assert.doesNotMatch(startupPreload, /ensureParcelAssets\(\)/);
assert.doesNotMatch(startupPreload, /ensureNsiStructureAssets\(\)/);
assert.doesNotMatch(startupPreload, /loadOptionalScript\(/);
assert.doesNotMatch(startupPreload, /scheduleNorthWildwood3dWarmup\(\)/);
assert.match(startupPreload, /map3dDeferredWarmup = "on-demand-no-background-camera-traversal"/);

const preloadRenderer = extractFunction("preload3dAssets", rendererSource);
assert.doesNotMatch(rendererSource, /warm3dCamera|warmCameras/);
for (const warmCamera of [undefined, false, "core", "deferred"]) {
  const cameraCalls = [];
  const camera = { bearing: 0, pitch: 0, zoom: 14 };
  const mapInstance = { jumpTo: value => cameraCalls.push(value) };
  const context = {
    document: { body: { dataset: {} } },
    glMap: mapInstance,
    glStyleReady: true,
    preload3dGeneration: 0,
    buildingData: { features: [] },
    TERRAIN_EXAGGERATION: 4,
    loadMapLibreRuntime: async () => {}, load3dStyle: async () => {}, loadBuildingData: async () => {},
    ensure3dMap: async () => mapInstance,
    floodPlaneLayer: { whenReady: async () => true },
    // Simulate a real user choosing a view while initialization is finishing.
    waitFor3dMapIdle: async () => { Object.assign(camera, { bearing: 73, pitch: 60, zoom: 15 }); },
    warm3dCamera: async () => { cameraCalls.push("automatic traversal"); },
  };
  vm.createContext(context);
  vm.runInContext(`async ${preloadRenderer}`, context);
  await context.preload3dAssets({ initialize: true, warmCamera });
  assert.deepEqual(cameraCalls, [], "Preloading must not traverse or restore camera positions");
  assert.deepEqual(camera, { bearing: 73, pitch: 60, zoom: 15 }, "Keep the user's view during loading");
  assert.equal(context.document.body.dataset.map3dFullyPreloaded, "interactive");
}

console.log("North Wildwood startup performance checks passed");

const gifWorkerVersion = contentVersion(readAsset("assets/vendor/gif.worker.js"));
assert.ok(source.includes(`GIF_WORKER_URL = new URL("vendor/gif.worker.js?v=${gifWorkerVersion}", UI_ASSET_BASE).href`));
assert.match(source, /function createStreamingGifEncoder\(/);
assert.doesNotMatch(source, /loadOptionalScript\("gif"/);
