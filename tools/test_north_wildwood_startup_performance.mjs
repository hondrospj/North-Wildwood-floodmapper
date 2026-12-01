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
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://unpkg.com/esri-leaflet@3.0.19/dist/esri-leaflet.js",
  "https://unpkg.com/esri-leaflet-vector@4.3.2/dist/esri-leaflet-vector.js",
  `assets/road-labels.js?v=${roadVersion}`,
  `./assets/app/raster-readers.js?v=${contentVersion(readAsset("assets/app/raster-readers.js"))}`,
  `./assets/3d/north-wildwood-3d.js?v=${rendererVersion}`,
  `./assets/road-impacts.js?v=${roadImpactsVersion}`,
  `assets/avalon-mobile.js?v=${contentVersion(readAsset("assets/avalon-mobile.js"))}`,
  `assets/export-area.js?v=${areaVersion}`,
]);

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
assert.match(observedSwitch, /await warmBackgroundData\(\);[\s\S]+await renderCalendar\(\)/);
assert.doesNotMatch(observedSwitch, /await warmBackgroundData\(\);\s*await loadObserved\(\)/);

const topTideLoader = extractFunction("loadTopTideEvent");
assert.match(topTideLoader, /if \(!observedData\) await warmBackgroundData\(\)/);
assert.match(topTideLoader, /archiveSource === "lewes"\) await ensureLewesArchiveIndex\(\)/);
assert.match(topTideLoader, /ensureLewesArchiveIndex\(\);[\s\S]+ensureObservedArchiveForDate\(requestedDate\)/);
assert.match(topTideLoader, /await renderCalendar\(\);[\s\S]+scheduleHistoricalTopTideWarmup\(\)/);

// Ranking and on-demand replay are exercised against the source modules in
// test_north_wildwood_top_tides_and_live_observations.mjs.

const historicalTideLoader = extractFunction("loadHistoricalTopTides");
assert.match(historicalTideLoader, /fetchJson\(TOP_TIDES_URL, \{ cache: "default" \}\)/);
assert.doesNotMatch(historicalTideLoader, /withFreshJsonUrl/);

const topTidesWarmup = extractFunction("scheduleTopTidesListWarmup");
assert.match(topTidesWarmup, /start\(\)/);
assert.doesNotMatch(topTidesWarmup, /setTimeout|requestIdleCallback/);

const reloadAll = extractFunction("reloadAll");
assert.match(reloadAll, /waitForInitialFramePaint\(\)[\s\S]+scheduleTopTidesListWarmup\(\)[\s\S]+scheduleBackgroundDataWarmup\(\)/);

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
