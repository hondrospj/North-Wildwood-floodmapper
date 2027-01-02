#!/usr/bin/env node
import { readAppSource } from './app_source.mjs';
// Static and executable checks for the browser's 0.1-ft connected-depth contract.

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import path from "node:path";


const HERE = path.dirname(fileURLToPath(import.meta.url));
const townProfile = JSON.parse(fs.readFileSync(new URL("./app/town-profile.json", import.meta.url), "utf8")).config;
const SOURCE = readAppSource(path.join(HERE, "..", "index.html"));
const THREE_D_SOURCE = fs.readFileSync(path.join(HERE, "..", "assets", "3d", "north-wildwood-3d.js"), "utf8");
const THREE_D_BUILDINGS = JSON.parse(fs.readFileSync(
  path.join(HERE, "..", "assets", "3d", "NorthWildwoodBuildings3D.geojson"),
  "utf8"
));
const OBSERVED_15MIN = JSON.parse(fs.readFileSync(path.join(HERE, "..", "observed15min.json"), "utf8"));
const OBSERVED_INDEX = JSON.parse(fs.readFileSync(path.join(HERE, "..", "observed_archive_index.json"), "utf8"));
const LEWES_INDEX = JSON.parse(fs.readFileSync(path.join(HERE, "..", "lewes_archive_index.json"), "utf8"));
const TOP_TIDES = JSON.parse(fs.readFileSync(path.join(HERE, "..", "toptides.json"), "utf8"));
const BUNDLED_HYDRAULIC_ROOT = path.join(HERE, "..", "assets", "hydraulic-v29");
const HYDRAULIC_ASSET_MANIFEST = JSON.parse(fs.readFileSync(
  path.join(BUNDLED_HYDRAULIC_ROOT, "NorthWildwoodHydraulicAssetManifest.json"),
  "utf8"
));

assert.equal(
  THREE_D_BUILDINGS.features.length,
  THREE_D_BUILDINGS.metadata.sourceVectorFootprintCount,
  "The bundled 3D asset should include every source vector footprint"
);
assert.ok(
  THREE_D_BUILDINGS.features.length >= 4600,
  "The bundled North Wildwood asset must include the complete municipal building scan"
);
assert.match(THREE_D_BUILDINGS.metadata.municipalityFilter, /official North Wildwood boundary/);
assert.match(THREE_D_BUILDINGS.metadata.geometrySources, /OSM major/);
assert.equal(townProfile.compatibility.buildingsCoverage, "north-wildwood-only");
assert.match(THREE_D_SOURCE, /buildings3dCoverage = TOWN_CONFIG\.compatibility\.buildingsCoverage/);
assert.match(THREE_D_SOURCE, /buildings3dClippedToMunicipality = "true"/);
assert.match(THREE_D_SOURCE, /MUNICIPAL_BOUNDARY_3D_URL = TOWN_CONFIG\?\.boundary\?\.boundaryUrl \? new URL\(TOWN_CONFIG\.boundary\.boundaryUrl, APP_BASE\)\.href : ""/);
assert.match(SOURCE, /"boundaryUrl"\s*:\s*"(?:\.\/)?Boundaries\/North Wildwood\.geojson"/);
assert.match(THREE_D_SOURCE, /function buildingInsideMunicipality\(feature, boundaryFeature\)/);
assert.match(THREE_D_SOURCE, /sourceFeatures\.filter\(function \(feature\) \{[\s\S]+buildingInsideMunicipality\(feature, boundaryFeature\)/);
assert.match(THREE_D_SOURCE, /buildings3dExcludedOutsideMunicipality/);
assert.doesNotMatch(
  THREE_D_SOURCE,
  /nw-context-building-extrusion-/,
  "Buildings mode must never extrude basemap context outside North Wildwood"
);
assert.doesNotMatch(
  THREE_D_SOURCE,
  /nw-basemap-building-extrusion/,
  "A second extrusion of the same live basemap footprints causes depth-buffer flicker"
);
assert.match(THREE_D_SOURCE, /renderingMode: "3d"/);
assert.match(THREE_D_SOURCE, /map3dFloodCompositing = detailedDepth/);
assert.match(SOURCE, /north-wildwood-3d\.js\?v=[a-f0-9]{16}/);
assert.match(SOURCE, /anchor: "viewport",[\s\S]+color: "#ffffff",[\s\S]+intensity: 0\.18/);
assert.match(
  SOURCE,
  /paint\["fill-outline-color"\] = "#d8d2c6"/,
  "Basemap building fill edges must match the roof color at overview scale"
);
{
  const style = { sprite: "symbols", layers: [
    { id:"building/outline", type:"line" },
    { id:"building/edge", type:"line", paint:{"line-pattern":"stroke"} },
    { id:"building/roof", type:"fill", paint:{"fill-pattern":"tile"} },
    { id:"road/shield", type:"symbol" },
    { id:"wetland/marsh", type:"fill", paint:{"fill-pattern":"reed"} }
  ] };
  const base = vm.createContext({ style });
  for (const fn of ["cloneStyleObject", "styleEsriBuildingBasemap", "styleEsriBuildingForeground"]) {
    vm.runInContext(extractFunction(fn), base);
  }
  const overview = base.styleEsriBuildingBasemap(style, false);
  assert.deepEqual(Array.from(overview.layers, layer => layer.id), ["building/roof", "wetland/marsh"],
    "The overview keeps the fills without drawing building edges or a second symbol layer");
  assert.equal(overview.layers[0].paint["fill-outline-color"], "#d8d2c6");
  const foreground = base.styleEsriBuildingForeground(style);
  assert.deepEqual(Array.from(foreground.layers, layer => layer.id), ["building/outline", "building/edge", "building/roof"]);
  for (const result of [overview, foreground]) {
    assert.equal(result.sprite, undefined);
    assert.ok(result.layers.every(layer => !layer.paint?.[layer.type + "-pattern"]));
  }
  const perspective = base.styleEsriBuildingBasemap(style);
  assert.equal(perspective.sprite, "symbols");
  assert.equal(perspective.layers.find(layer => layer.type === "symbol").id, "road/shield");
  assert.equal(style.layers[2].paint["fill-pattern"], "tile", "Rendering must not edit the shared source style");
}
assert.match(
  THREE_D_SOURCE,
  /"line-width": \["interpolate", \["linear"\], \["zoom"\], 11, 0\.45, 13, 0\.7, 15, 0\.95, 17, 1\.25, 19, 1\.6\]/
);
assert.match(THREE_D_SOURCE, /map3dFloodPrecision = "camera-stable-local-origin"/);
assert.match(THREE_D_SOURCE, /map3dFloodDepthFunction = this\.useDepthTest/);
assert.match(THREE_D_SOURCE, /map3dFloodGlIsolation = "maplibre-guarded-no-readback"/);
assert.match(THREE_D_SOURCE, /map3dBuildingWaterline = "single-extrusion-depth-composite"/);
assert.match(
  THREE_D_SOURCE,
  /"fill-extrusion-height": \["\*", \["to-number", \["get", "renderHeightM"\], 3\], TERRAIN_EXAGGERATION\]/,
  "Building walls must use the same vertical exaggeration as terrain and the flat flood surface"
);
assert.match(THREE_D_SOURCE, /buildings3dVerticalScale = String\(TERRAIN_EXAGGERATION\)/);
assert.match(THREE_D_SOURCE, /map3dFloodBuildingOcclusion = "single-extrusion-water-composite"/);
assert.match(THREE_D_SOURCE, /FLOOD_DEPTH_DETAIL_MIN_ZOOM = 15\.25/);
assert.match(THREE_D_SOURCE, /function cameraAltitudeAboveTerrainMeters\(\)/);
assert.match(THREE_D_SOURCE, /altitudeCoordinate\.toAltitude\(\)/);
assert.match(THREE_D_SOURCE, /new window\.maplibregl\.MercatorCoordinate\(position\.x, position\.y, position\.z\)/);
assert.match(THREE_D_SOURCE, /getVerticalFieldOfView\(\)/);
assert.match(THREE_D_SOURCE, /cameraToCenterPixels \* metersPerPixel \* Math\.cos\(pitchRadians\)/);
assert.match(THREE_D_SOURCE, /function buildingsShouldRenderForCamera\(\)/);
const buildingVisibilityPredicate = THREE_D_SOURCE.match(/  function buildingsShouldRenderForCamera\(\) \{[\s\S]*?\n  \}/)?.[0];
assert.match(buildingVisibilityPredicate, /layerVisible\("buildingsToggle", false\)[\s\S]+glMap\.getPitch\(\) > 10/);
assert.doesNotMatch(buildingVisibilityPredicate, /cameraIsWithinBuildingRange|cameraAltitudeAboveTerrainMeters/,
  "Camera movement must not abruptly discard enabled building geometry at an altitude threshold");
assert.match(THREE_D_SOURCE, /id: "nw-2d-buildings",\s*type: "fill",\s*source: "nw-buildings-source"/);
assert.doesNotMatch(THREE_D_SOURCE, /over-1000m-flat/);
assert.match(THREE_D_SOURCE, /if \(desired3dMode\) enableDefaultBuildings3d\(\)/);
assert.match(THREE_D_SOURCE, /syncFloodPresentationMode\(\) \{[\s\S]+syncBuildingVisibilityForCamera\(\)/);
assert.match(THREE_D_SOURCE, /function placeFloodForScaleDepthPass\(\)/);
assert.match(THREE_D_SOURCE, /map3dFloodBuildingOcclusion = "overview-buildings-after-water"/);
assert.match(THREE_D_SOURCE, /map3dFloodDepthFunction = this\.useDepthTest[\s\S]+overview-no-terrain-tile-depth/);
assert.match(THREE_D_SOURCE, /map3dFloodCompositing = detailedDepth[\s\S]+overview-prebuilding-no-terrain-depth/);
assert.doesNotMatch(
  THREE_D_SOURCE,
  /nw-3d-buildings-wet/,
  "A second wet extrusion overlaps the building mesh and produces striped flood walls"
);
assert.match(THREE_D_SOURCE, /gl\.pixelStorei\(gl\.UNPACK_FLIP_Y_WEBGL, priorFlipY\)/);
assert.match(THREE_D_SOURCE, /gl\.bindTexture\(gl\.TEXTURE_2D, priorTexture0\)/);
const flatFloodRender = THREE_D_SOURCE.match(/render: function \(gl, args\) \{([\s\S]*?)\n      \},\n\n      onRemove:/)?.[1] || "";
assert.ok(flatFloodRender, "Missing the flat-water custom render callback");
assert.doesNotMatch(
  flatFloodRender,
  /gl\.getParameter\(/,
  "Camera frames must not block on synchronous WebGL state readbacks"
);
assert.match(flatFloodRender, /gl\.depthFunc\(gl\.LESS\)/);
assert.match(flatFloodRender, /gl\.disable\(gl\.DEPTH_TEST\)/);
assert.match(THREE_D_SOURCE, /control\.dataset\.wheelCameraUpdates = "raf-latest-plus-final-commit"/);
assert.match(THREE_D_SOURCE, /map3dCameraPreload = "current-view-only"/);
assert.doesNotMatch(THREE_D_SOURCE, /warm3dCamera|warmCameras|originalCamera/);
assert.match(THREE_D_SOURCE, /maxTileCacheSize: mobileRenderer \? 64 : 384/);
assert.match(THREE_D_SOURCE, /minzoom: 11/);
assert.doesNotMatch(
  THREE_D_SOURCE,
  /nw-building-outlines/,
  "A second custom outline pass produces dark seams across dense building runs"
);
assert.match(THREE_D_SOURCE, /"fill-extrusion-vertical-gradient": false/);
assert.match(THREE_D_SOURCE, /pixelRatio: 1/);
assert.doesNotMatch(THREE_D_SOURCE, /installMapCreditsInLayers/);

const unifiedBlueStyle = SOURCE.match(/<style id="north-wildwood-unified-ui-blue-v49">([\s\S]*?)<\/style>/)?.[1] || "";
assert.ok(unifiedBlueStyle, "Missing the unified North Wildwood UI-blue stylesheet");
assert.match(unifiedBlueStyle, /--nw-ui-blue:#60a5fa/);
assert.match(unifiedBlueStyle, /--accent:var\(--nw-ui-blue\)/);
assert.match(unifiedBlueStyle, /\.toggle\.on,[\s\S]*background:var\(--nw-ui-blue\) !important/);
assert.match(unifiedBlueStyle, /#timelineDock \.playFab,[\s\S]*background:var\(--nw-ui-blue\) !important/);
assert.match(unifiedBlueStyle, /\.nw-direction-wheel[\s\S]*border-color:var\(--nw-ui-blue\) !important/);
assert.match(unifiedBlueStyle, /#hourSlider[\s\S]*var\(--nw-ui-blue\) 0%,var\(--nw-ui-blue\) var\(--timeline-progress\)/);

function extractFunction(name) {
  const start = SOURCE.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing browser function ${name}`);
  let parameterDepth = 0, parameterEnd = start;
  for (let index = SOURCE.indexOf("(", start); index < SOURCE.length; index += 1) {
    if (SOURCE[index] === "(") parameterDepth += 1;
    if (SOURCE[index] === ")" && --parameterDepth === 0) { parameterEnd = index; break; }
  }
  const bodyStart = SOURCE.indexOf("{", parameterEnd + 1);
  let depth = 0;
  for (let index = bodyStart; index < SOURCE.length; index += 1) {
    if (SOURCE[index] === "{") depth += 1;
    if (SOURCE[index] === "}") depth -= 1;
    if (depth === 0) return SOURCE.slice(start, index + 1);
  }
  throw new Error(`Unterminated browser function ${name}`);
}

const context = vm.createContext({
  Math,
  Number,
  MIN_STAGE: -4,
  MIN_DEPTH_STAGE: 0,
  MAX_STAGE: 20,
  STAGE_STEP: 0.1,
  MINOR_FLOOD_FT: 3.25,
  MODERATE_FLOOD_FT: 4.25,
  MAJOR_FLOOD_FT: 5.25,
  MINOR_VERTICAL_PENALTY_FT: 0.75,
  MODERATE_VERTICAL_PENALTY_FT: 0.25,
  MAJOR_VERTICAL_PENALTY_FT: 0,
  TOWN_CONFIG: { overlays: { stageCodeScale: 100, stageCodeWidth: 4 } },
});
for (const name of (
  [
    "normalizeStageValue",
    "roundToCatalogPrecision",
    "floorToCatalogStep",
    "getOverlayStage",
    "normalizeHydraulicPhase",
    "getVerticalBathtubPenalty",
    "getPenaltyRemainingFraction",
    "getPenalizedConnectedDepth",
    "getDepthQueryDisplayDepth",
    "formatWaterDepth",
    "formatDepthQueryValue",
    "stageToCode",
  ]
)) {
  vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, context);
}

vm.runInContext(
  `${extractFunction("stripExportTimeZoneLabel")}; globalThis.stripExportTimeZoneLabel = stripExportTimeZoneLabel;`,
  context
);

assert.equal(context.stripExportTimeZoneLabel("Jul 29, 2026 · 9:00 PM GMT-4"), "Jul 29, 2026 · 9:00 PM");
assert.equal(context.stripExportTimeZoneLabel("Jul 29, 2026 · 9:00 PM EDT"), "Jul 29, 2026 · 9:00 PM");
assert.equal(context.stripExportTimeZoneLabel("Jul 29, 2026 · 9:00 PM ET"), "Jul 29, 2026 · 9:00 PM");

assert.equal(context.getOverlayStage(3.94), 3.9);
assert.equal(context.getOverlayStage(3.95), 3.9);
assert.equal(context.getOverlayStage(3.999), 3.9);
assert.equal(context.stageToCode(context.getOverlayStage(3.94)), "p0390");
assert.equal(context.stageToCode(context.getOverlayStage(3.95)), "p0390");
assert.match(SOURCE, /const STAGE_STEP = 0\.1;/);
assert.equal(context.getVerticalBathtubPenalty(3.25), 0.75);
assert.equal(context.getVerticalBathtubPenalty(3.24), 0);
assert.equal(context.getVerticalBathtubPenalty(4.25), 0.25);
assert.equal(context.getVerticalBathtubPenalty(5.25), 0);
assert.equal(context.getPenaltyRemainingFraction(3.75, "draining-release-15"), 2 / 3);
assert.equal(context.getPenaltyRemainingFraction(3.75, "draining-release-30"), 1 / 3);
assert.equal(context.getPenaltyRemainingFraction(4.75, "draining-release-15"), 1 / 2);
assert.equal(context.getPenaltyRemainingFraction(4.75, "draining-release-30"), 0);
assert.equal(context.formatDepthQueryValue(0.1), "0–1.2 in");
assert.equal(context.formatDepthQueryValue(0.10001), "1.2 in");

const fillingContext = vm.createContext({
  Math,
  Number,
  Boolean,
  Infinity,
  Uint8ClampedArray,
  Uint32Array,
  STAGE_STEP: 0.1,
  MINOR_FLOOD_FT: 3.25,
  MODERATE_FLOOD_FT: 4.25,
  MAJOR_FLOOD_FT: 5.25,
  MINOR_VERTICAL_PENALTY_FT: 0.75,
  MODERATE_VERTICAL_PENALTY_FT: 0.25,
  MAJOR_VERTICAL_PENALTY_FT: 0,
  TOWN_CONFIG: { overlays: {} },
  DRAINAGE_DEPTH_BREAKS_FT: [0.10, 0.25, 0.50, 1.00, 1.50, 2.00, 2.50, 3.00, 4.00, 5.00],
  DRAINAGE_DEPTH_COLORS: [
    [125, 249, 255], [93, 231, 255], [56, 211, 255], [27, 183, 245],
    [22, 140, 235], [21, 107, 224], [24, 83, 198], [23, 62, 168],
    [19, 47, 132], [11, 30, 91], [5, 14, 51]
  ],
  DRAINAGE_STAGE_COLORS: [[244, 167, 66], [231, 76, 60], [125, 60, 152]],
});
for (const name of [
  "normalizeHydraulicPhase",
  "getVerticalBathtubPenalty",
  "getPenaltyRemainingFraction",
  "getPenalizedConnectedDepth",
  "isDisconnectedRasterPixel",
  "isWetRasterPixel",
  "getDrainageDepthColor",
  "getDrainageStageColor",
  "getFillingStageFraction",
  "getFillingTransitionBlend",
  "isDevelopedRasterPixel",
  "isFillingTransitionCandidate",
  "getFillingTransitionPixelDepth",
  "applyFillingTransitionPixels",
]) {
  vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, fillingContext);
}
assert.ok(Math.abs(fillingContext.getFillingStageFraction(3.74, 3.7) - 0.4) < 1e-9);
assert.equal(fillingContext.getFillingStageFraction(3.69, 3.7), 0);
assert.equal(fillingContext.getFillingStageFraction(3.81, 3.7), 1);
assert.ok(Math.abs(fillingContext.getFillingTransitionBlend(0.4) - 0.896) < 1e-12);
assert.equal(fillingContext.getFillingTransitionBlend(0.5), 1);

const greenPixel = [99, 212, 113, 205];
const shallowPixel = [125, 249, 255, 225];
const mediumPixel = [27, 183, 245, 225];
const packedQueryPixel = (groundFt, connectionStageFt) => {
  const encodedGround = Math.round(groundFt * 10) + 32768;
  return [
    Math.floor(encodedGround / 256),
    encodedGround % 256,
    Math.round(connectionStageFt * 10) + 50,
    255,
  ];
};
const lowerTransitionPixels = new Uint8ClampedArray([
  ...shallowPixel,
  ...greenPixel,
  0, 0, 0, 0,
  ...greenPixel,
  ...greenPixel,
  ...greenPixel,
]);
const upperTransitionPixels = new Uint8ClampedArray([
  ...shallowPixel,
  ...mediumPixel,
  ...mediumPixel,
  ...mediumPixel,
  ...shallowPixel,
  ...shallowPixel,
]);
const developedTransitionPixels = new Uint8ClampedArray([
  0, 5, 0, 255,
  0, 10, 255, 255,
  0, 20, 255, 255,
  0, 30, 255, 255,
  0, 40, 255, 255,
  0, 50, 0, 255,
]);
const queryTransitionPixels = new Uint8ClampedArray([
  ...packedQueryPixel(3.0, 3.0),
  ...packedQueryPixel(3.1, 3.7),
  ...packedQueryPixel(3.2, 3.7),
  ...packedQueryPixel(3.3, 3.7),
  ...packedQueryPixel(3.0, 3.7),
  ...packedQueryPixel(3.0, 3.7),
]);
assert.equal(fillingContext.applyFillingTransitionPixels(
  lowerTransitionPixels,
  upperTransitionPixels,
  developedTransitionPixels,
  6,
  1,
  3.74,
  3.7,
  "depth",
  queryTransitionPixels
), 3, "Every physically ready developed pixel should advance together");
assert.deepEqual(Array.from(lowerTransitionPixels.slice(0, 4)), shallowPixel);
const blendedTransitionPixel = [94, 229, 240, 223];
const blendedTransparentPixel = [125, 249, 255, 202];
assert.deepEqual(Array.from(lowerTransitionPixels.slice(4, 8)), blendedTransitionPixel);
assert.deepEqual(Array.from(lowerTransitionPixels.slice(8, 12)), blendedTransparentPixel,
  "A ready transparent developed cell should fade in without dark RGB contamination");
assert.deepEqual(Array.from(lowerTransitionPixels.slice(12, 16)), greenPixel);
assert.deepEqual(Array.from(lowerTransitionPixels.slice(16, 20)), [60, 211, 240, 223],
  "A shallow routed feeder must blend with the surface instead of drawing separately");
assert.deepEqual(Array.from(lowerTransitionPixels.slice(20, 24)), greenPixel,
  "Undeveloped disconnected cells must never be admitted by the developed-road transition");

// Shallow routed paths and their surrounding surface must use one temporal
// blend instead of a spatial wipe that exposes an isolated one-pixel line.
const feederWidth = 7;
const feederHeight = 5;
const feederPixelCount = feederWidth * feederHeight;
const feederLowerPixels = new Uint8ClampedArray(feederPixelCount * 4);
const feederUpperPixels = new Uint8ClampedArray(feederPixelCount * 4);
const feederDevelopedPixels = new Uint8ClampedArray(feederPixelCount * 4);
const feederQueryPixels = new Uint8ClampedArray(feederPixelCount * 4);
for (let pixel = 0; pixel < feederPixelCount; pixel += 1) {
  feederLowerPixels.set(pixel < feederWidth ? shallowPixel : greenPixel, pixel * 4);
  feederUpperPixels.set(greenPixel, pixel * 4);
  feederDevelopedPixels.set([0, 0, 255, 255], pixel * 4);
  feederQueryPixels.set(packedQueryPixel(3.0, 3.7), pixel * 4);
}
for (let x = 0; x < feederWidth; x += 1) {
  feederUpperPixels.set(shallowPixel, (feederWidth + x) * 4);
}
for (let y = 2; y < feederHeight; y += 1) {
  feederUpperPixels.set(shallowPixel, (y * feederWidth + 3) * 4);
}
assert.equal(fillingContext.applyFillingTransitionPixels(
  feederLowerPixels,
  feederUpperPixels,
  feederDevelopedPixels,
  feederWidth,
  feederHeight,
  3.74,
  3.7,
  "depth",
  feederQueryPixels
), 10, "The full eligible feeder component and basin edge should advance together");
for (let y = 1; y < feederHeight; y += 1) {
  const offset = (y * feederWidth + 3) * 4;
  assert.deepEqual(Array.from(feederLowerPixels.slice(offset, offset + 4)), [60, 211, 240, 223],
    "Every feeder pixel should use the same temporal blend");
}

let playbackIntervalMinutes = 15;
const playbackContext = vm.createContext({
  getTimelineIntervalMinutes: () => playbackIntervalMinutes,
  PLAYBACK_FRAME_DURATION_MS: 500,
});
vm.runInContext(
  `${extractFunction("getPlaybackFrameDurationMs")}; globalThis.getPlaybackFrameDurationMs = getPlaybackFrameDurationMs;`,
  playbackContext
);
assert.equal(playbackContext.getPlaybackFrameDurationMs(), 500);
playbackIntervalMinutes = 60;
assert.equal(playbackContext.getPlaybackFrameDurationMs(), 500);
playbackIntervalMinutes = 1440;
assert.equal(playbackContext.getPlaybackFrameDurationMs(), 500);
const prefetch=extractFunction("preloadAroundHour");
if(/getOverlayRecord\(/.test(prefetch))assert.match(prefetch,/currentOverlayMode/);
else assert.doesNotMatch(prefetch,/fetch\(|preloadImage\(/,"On-demand rendering must not preload full-resolution composites");
assert.doesNotMatch(extractFunction("preloadAroundHour"), /\["depth", "dynamic"\]/);
if(/getOverlayRecord\(/.test(prefetch))assert.match(prefetch,/requestIdleCallback/);
if(/getOverlayRecord\(/.test(prefetch))assert.match(prefetch,/distance <= 12/);
assert.doesNotMatch(extractFunction("setTimelineIntervalMinutes"), /clearFloodLayer\(\)/);
assert.match(extractFunction("testImageUrl"), /const cache = imageExistsCache;[\s\S]+cache\.set\(url, request\)[\s\S]+await request/);
assert.match(extractFunction("getOverlayRecord"), /overlayRecordCache\.set\(key, request\)[\s\S]+await request/);
assert.match(extractFunction("setFloodLayer"), /const commit = async \(\) => \{[\s\S]+markInitialFloodFrameReady\(\)[\s\S]+await waitForRecoveryFloodLayer\(nextLayer, token, commit\)/);
assert.match(extractFunction("setPhysicsFloodLayer"), /(?:await new Promise|await waitForRecoveryFloodLayer)[\s\S]+markInitialFloodFrameReady\(\)/);
assert.match(
  extractFunction("reloadAll"),
  /await renderHour\(currentHourIndex\)[\s\S]+activateDeferredMapLayers\(\)[\s\S]+scheduleBackgroundDataWarmup\(\)/
);
const deferredLayers = extractFunction("activateDeferredMapLayers");
assert.match(deferredLayers, /roadsLayer\.addTo\(map\)/, "Road names still activate after the first flood frame");
assert.doesNotMatch(deferredLayers, /basemapColorLayer\.addTo\(map\)/, "The first flood frame cannot gate the color basemap");
const ensureMap = extractFunction("ensureMap");
assert.match(ensureMap, /(?:fitInitialFloodView|map\.fitBounds)\([\s\S]+basemapColorLayer\.addTo\(map\);\s+document\.body\.dataset\.mapInitialized/,
  "Mount the color basemap after setting the startup camera and before marking the map initialized");
assert.match(ensureMap, /getMaplibreMap\(\)\?\.once\("idle", retireStartupPreview\)/);
assert.match(ensureMap, /initialBasemap\.once\("load", retireStartupPreview\)/);
assert.match(ensureMap, /map\.once\("movestart", retireStartupPreview\)/);
assert.doesNotMatch(
  ensureMap,
  /className: "roads-layer",[\s\S]{0,120}\}\)\.addTo\(map\)/
);
assert.match(extractFunction("fitMapTitleBadgeToViewport"), /leftPanel[\s\S]+rightRail[\s\S]+availableWidth/);
assert.match(extractFunction("fitMapTitleBadgeToViewport"), /dataset\.viewportContained/);
assert.match(SOURCE, /id="north-wildwood-title-viewport-containment"/);
assert.match(SOURCE, /font-size:var\(--nww-title-font-size/);

const changingDepthSample = { elevation: 2, connectionStage: 1, developedFlag: true };
const lowWaterDepth = context.getDepthQueryDisplayDepth(changingDepthSample, 3.25);
const highWaterDepth = context.getDepthQueryDisplayDepth(changingDepthSample, 5.25);
assert.ok(
  highWaterDepth > lowWaterDepth,
  "An open depth popup must calculate a larger depth when the selected water level rises"
);
assert.equal(
  context.getDepthQueryDisplayDepth(changingDepthSample, 5.25, { flooded: false }),
  0,
  "The rendered overlay can still mark a modeled location as disconnected"
);
assert.equal(
  context.getDepthQueryDisplayDepth(
    { elevation: 4.1, connectionStage: 4.1, developedFlag: false },
    4.1,
    { flooded: true, depthBandFt: [0, 0.1] }
  ),
  0.05,
  "A visible zero-depth crest feeder must report the shallow-water range"
);
assert.equal(
  context.getPenalizedConnectedDepth(4.25, 4.0, true, "filling").depth,
  0,
  "The rising penalty must suppress only the local developed depth band"
);
assert.equal(
  context.getPenalizedConnectedDepth(4.25, 4.0, true, "slack").depth,
  0,
  "The penalty must remain in force at slack/high tide"
);
assert.equal(
  context.getPenalizedConnectedDepth(4.25, 4.0, true, "draining-release-15").depth,
  0.25,
  "Admitted post-crest water must equal the outside/source stage"
);
assert.equal(
  context.getPenaltyRemainingFraction(4.25, "draining-release-15"),
  0.5,
  "Moderate flooding must retain half its admission penalty after 15 minutes"
);
assert.equal(
  context.getPenaltyRemainingFraction(4.25, "draining-release-30"),
  0,
  "Moderate flooding must fill normally after 30 minutes"
);
assert.equal(
  context.getPenalizedConnectedDepth(4.25, 4.0, true, "draining").depth,
  0.25,
  "Normal drainage must use the outside/source water stage"
);
assert.equal(
  context.getPenalizedConnectedDepth(4.25, 4.0, true, "filling", 0).depth,
  0,
  "The site-specific filling penalty must not vary with source distance"
);
assert.equal(
  context.getPenalizedConnectedDepth(5.25, 5.0, true, "filling").depth,
  0.25,
  "Normal filling must resume at major stage"
);

const phaseTransitionRows = [
  { stage: 3.65, timeUtc: "2024-09-19T13:30:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.74, timeUtc: "2024-09-19T13:45:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.83, timeUtc: "2024-09-19T14:00:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.89, timeUtc: "2024-09-19T14:15:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.90, timeUtc: "2024-09-19T14:30:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.88, timeUtc: "2024-09-19T14:45:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.77, timeUtc: "2024-09-19T15:00:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.65, timeUtc: "2024-09-19T15:15:00Z", timelineIntervalMinutes: 15 },
];
const phaseContext = vm.createContext({
  Number,
  Math,
  Date,
  MINOR_FLOOD_FT: 3.25,
  MODERATE_FLOOD_FT: 4.25,
  MAJOR_FLOOD_FT: 5.25,
  currentSeriesHours: phaseTransitionRows,
  normalizeHydraulicPhase: context.normalizeHydraulicPhase,
  getStageValue: entry => entry?.stage,
  findClosestEntryIndex: () => -1,
  entryTimeMs: entry => Date.parse(entry?.timeUtc || entry?.hydraulicCrestTimeUtc || ""),
  getEntryESTDate: entry => new Date(entry.timeUtc),
  getNyParts: date => ({ minute: String(date.getUTCMinutes()) }),
  getTimelineIntervalMinutes: () => 15,
});
for (const name of [
  "getHydraulicFrameMinutes",
  "findHydraulicCrestIndex",
  "getHydraulicElapsedMinutes",
  "inferHydraulicPhaseForIndex",
  "buildStreetRetentionHistory",
  "annotateHydraulicSeries",
  "getHydraulicPhaseForEntry",
  "sampleCanonicalHydraulicSeries",
]) {
  vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, phaseContext);
}
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[0], 0, phaseTransitionRows),
  "filling",
  "The filling penalty must remain full before the crest"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[1], 1, phaseTransitionRows),
  "filling"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[2], 2, phaseTransitionRows),
  "filling"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[3], 3, phaseTransitionRows),
  "slack"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[4], 4, phaseTransitionRows),
  "slack",
  "The crest must remain slack"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[5], 5, phaseTransitionRows),
  "draining-release-15",
  "A minor crest must retain two-thirds of its penalty after 15 minutes"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[6], 6, phaseTransitionRows),
  "draining-release-30",
  "A minor crest must retain one-third of its penalty after 30 minutes"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(phaseTransitionRows[7], 7, phaseTransitionRows),
  "draining",
  "A minor crest must fill normally after 45 minutes"
);

const hourlyPhaseRows = [
  { stage: 3.65, timelineIntervalMinutes: 60 },
  { stage: 3.90, timelineIntervalMinutes: 60 },
  { stage: 3.77, timelineIntervalMinutes: 60 },
];
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(hourlyPhaseRows[0], 0, hourlyPhaseRows),
  "filling",
  "Hourly and quarter-hour views must both retain the full penalty one hour before crest"
);
assert.equal(
  phaseContext.getHydraulicPhaseForEntry(hourlyPhaseRows[1], 1, hourlyPhaseRows),
  "slack",
  "Hourly and quarter-hour views must both use slack at crest"
);

const canonicalPhaseRows = phaseContext.annotateHydraulicSeries(phaseTransitionRows);
const canonicalHourlyRows = phaseContext.sampleCanonicalHydraulicSeries(canonicalPhaseRows, 60);
assert.equal(canonicalHourlyRows.length, 2, "Hourly view must sample the canonical quarter-hour timeline");
assert.equal(canonicalHourlyRows[0].stage, 3.83);
assert.equal(canonicalHourlyRows[0].hydraulicPhase, "filling");
assert.equal(canonicalHourlyRows[1].stage, 3.77);
assert.equal(
  canonicalHourlyRows[1].hydraulicPhase,
  "draining-release-30",
  "The 11:00 hourly frame must retain the 10:30 quarter-hour crest and its 30-minute drainage state"
);
assert.equal(canonicalHourlyRows[1].hydraulicCrestTimeUtc, "2024-09-19T14:30:00.000Z");

const longRecessionRows = [
  { stage: 4.2, timeUtc: "2024-09-19T12:00:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.0, timeUtc: "2024-09-19T13:00:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.5, timeUtc: "2024-09-19T14:00:00Z", timelineIntervalMinutes: 15 },
  { stage: 3.9, timeUtc: "2024-09-19T14:30:00Z", timelineIntervalMinutes: 15 },
  { stage: 2.8, timeUtc: "2024-09-19T17:00:00Z", timelineIntervalMinutes: 15 },
];
assert.equal(
  phaseContext.findHydraulicCrestIndex(longRecessionRows, 4),
  3,
  "A long recession must keep its own local crest without borrowing a higher prior tide"
);

const drainagePixelContext = vm.createContext({
  Math,
  Number,
  Uint8Array,
  MINOR_FLOOD_FT: 3.25,
  MODERATE_FLOOD_FT: 4.25,
  MAJOR_FLOOD_FT: 5.25,
  DRAINAGE_DEPTH_BREAKS_FT: [0.10, 0.25, 0.50, 1.00, 1.50, 2.00, 2.50, 3.00, 4.00, 5.00],
  DRAINAGE_DEPTH_COLORS: [
    [125, 249, 255], [93, 231, 255], [56, 211, 255], [27, 183, 245],
    [22, 140, 235], [21, 107, 224], [24, 83, 198], [23, 62, 168],
    [19, 47, 132], [11, 30, 91], [5, 14, 51]
  ],
  DRAINAGE_STAGE_COLORS: [[244, 167, 66], [231, 76, 60], [125, 60, 152]],
});
for (const name of [
  "isDisconnectedRasterPixel",
  "isWetRasterPixel",
  "getDrainageDepthColor",
  "getDrainageStageColor",
  "applyDrainageRetentionPixels",
]) {
  vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, drainagePixelContext);
}
const currentPixels = new Uint8Array([99, 212, 113, 225, 99, 212, 113, 225]);
const historicalPixels = new Uint8Array([125, 249, 255, 225, 125, 249, 255, 225]);
const queryPixels = new Uint8Array([128, 30, 0, 255, 128, 40, 0, 255]);
assert.equal(
  drainagePixelContext.applyDrainageRetentionPixels(currentPixels, [historicalPixels], queryPixels, 3.7, "depth"),
  1,
  "Only previously wetted cells still below the outside water surface may be retained"
);
assert.deepEqual(Array.from(currentPixels.slice(0, 4)), [27, 183, 245, 225]);
assert.deepEqual(Array.from(currentPixels.slice(4, 8)), [99, 212, 113, 225]);

const postCrestPixels = new Uint8Array([
  27, 183, 245, 225,
  27, 183, 245, 225,
]);
const crestFootprintPixels = new Uint8Array([
  125, 249, 255, 225,
  99, 212, 113, 205,
]);
assert.equal(
  drainagePixelContext.applyDrainageRetentionPixels(
    postCrestPixels,
    [crestFootprintPixels],
    queryPixels,
    3.7,
    "depth"
  ),
  0,
  "The full crest hydraulic footprint includes both confirmed and uncertainty pixels"
);
assert.deepEqual(
  Array.from(postCrestPixels.slice(4, 8)),
  [27, 183, 245, 225],
  "A draining confirmed pixel must never downgrade to green uncertainty"
);

const outsideCrestPixels = new Uint8Array([27, 183, 245, 225]);
const emptyCrestPixels = new Uint8Array([0, 0, 0, 0]);
assert.equal(
  drainagePixelContext.applyDrainageRetentionPixels(
    outsideCrestPixels,
    [emptyCrestPixels],
    queryPixels.slice(0, 4),
    3.7,
    "depth"
  ),
  1,
  "A falling limb must reject confirmed water outside the entire crest footprint"
);
assert.deepEqual(Array.from(outsideCrestPixels), [0, 0, 0, 0]);

let previousPenalty = Infinity;
for (let stage = 3.25; stage <= 5.25 + 1e-9; stage += 0.1) {
  const penalty = context.getVerticalBathtubPenalty(stage);
  assert.ok(penalty <= previousPenalty + 1e-12, "Penalty must decrease monotonically");
  previousPenalty = penalty;
}

assert.match(SOURCE, /candidateElevation > -100 && candidateElevation < 100/);
assert.match(SOURCE, /elevation >= 1000/);
assert.doesNotMatch(SOURCE, /<dt>Ground<\/dt>/);
assert.doesNotMatch(SOURCE, /<dt>Maximum depth penalty<\/dt>/);
assert.match(SOURCE, /<div class="depth-query-value">/);
assert.match(extractFunction("getDepthQueryPopupHeading"), /displayedMode === "forecast"[\s\S]+return "Forecast Water Depth"/);
assert.match(extractFunction("getDepthQueryPopupHeading"), /displayedMode === "observed"[\s\S]+return "Depth Reanalysis"/);
assert.match(extractFunction("getDepthQueryPopupHeading"), /return "Modeled Water Depth"/);
assert.match(extractFunction("buildDepthQueryPopupHtml"), /getDepthQueryPopupHeading\(\)/);
assert.match(SOURCE, /let persistentDepthQueryContext = null/);
assert.match(SOURCE, /function updatePersistentDepthQueryPopup\(/);
assert.match(
  extractFunction("renderHour"),
  /updatePersistentDepthQueryPopup\(\{ useRenderedFlood: false \}\)/
);
assert.match(
  extractFunction("setFloodLayer"),
  /currentFloodLayer = nextLayer;[\s\S]+updatePersistentDepthQueryPopup\(\)/
);
assert.match(SOURCE, /id="satelliteToggle"/);
assert.match(SOURCE, /World_Imagery\/MapServer\/tile/);
assert.match(SOURCE, /depthQueryPngPath/);
assert.match(SOURCE, /developedQueryPngPath/);
assert.match(SOURCE, /sourceDistanceFt/);
assert.doesNotMatch(SOURCE, /depthZoneQueryPngPath/);
assert.match(SOURCE, /function loadDepthQueryPng\(/);
assert.match(SOURCE, /async function samplePackedDepthGrid\(/);
assert.match(SOURCE, /encodedElevation - 32768/);
assert.match(SOURCE, /connectionCode - 50/);
assert.match(SOURCE, /\/assets\/hydraulic-v29\//);
// Exercise the browser's real delivery candidates, not a particular implementation.
for (const host of [
  "https://hondrospj.github.io/North-Wildwood-floodmapper/",
  "https://cupajoe.live/north-wildwood/floodmapper/",
]) {
  for (const mode of ["depth", "dynamic"]) {
    for (const phase of ["slack", "filling", "draining", "draining-release-15", "draining-release-30"]) {
      const family = mode === "depth" ? "DepthPNGs" : "StagePNGs";
      const prefix = mode === "depth" ? "NorthWildwoodDepth" : "NorthWildwoodStage";
      const suffix = phase === "slack" ? "" : `${phase}/`;
      const atlas = `assets/hydraulic-v29/${family}/North%20Wildwood/${suffix}`;
      const localRoot = new URL(atlas, host).href;
      const directRoot = new URL(atlas, "https://hondrospj.github.io/North-Wildwood-floodmapper/").href;
      const legacyRoot = `https://floodmapperv1.b-cdn.net/${family}/North%20Wildwood/v37/${suffix}`;
      const deliveryContext = vm.createContext({
        TOWN_CONFIG: townProfile,
        URL,
        APP_BASE: new URL(host),
        SITE_CONFIG: { depthPngPrefix: "NorthWildwoodDepth", stagePngPrefix: "NorthWildwoodStage" },
        OVERLAY_PHASE_ROOTS: { [mode]: { [phase]: [localRoot, legacyRoot] } },
        OVERLAY_ROOTS: { [mode]: [localRoot, legacyRoot] },
        OVERLAY_CACHE_VERSIONS: { hydraulic: "contract-current-v40" },
      });
      for (const name of ["stageToCode", "normalizeHydraulicPhase", "getOverlayFilename", "getOverlayFilenameCandidates", "getOverlayCandidates"]) {
        vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, deliveryContext);
      }
      const filenames = [`${prefix}p0400.webp`, `${prefix}p0400.png`];
      const expected = filenames.flatMap(filename => {
        const currentLocal = `${localRoot}${filename}?v=contract-current-v40`;
        return host.startsWith("https://cupajoe.live/")
          ? [`${directRoot}${filename}?v=contract-current-v40`, currentLocal]
          : [currentLocal];
      });
      const actual = Array.from(deliveryContext.getOverlayCandidates(mode, 4, phase));
      assert.deepEqual(actual, expected, `${host} ${mode} ${phase}: current atlas, filename, version and delivery order`);
      assert.ok(actual.every(url => !url.startsWith(legacyRoot)), "The mismatched Bunny v37 atlas must not replace the current frame");
    }
  }
}
assert.match(SOURCE, /20260822-mask-stabilizer-v40/);
assert.match(SOURCE, /sampledFromCanonical15MinuteHistory/);
assert.match(SOURCE, /isHistoryAwareDrainageComposite/);
assert.match(extractFunction("getExportFrameImage"), /getHydraulicOverlayRecord/);
assert.match(extractFunction("addFastCompositeGifFrames"), /await getExportFrameImage\(item\)/);
assert.match(extractFunction("addFastCompositeGifFrames"), /await gif\.addFrame\(/);
assert.equal(HYDRAULIC_ASSET_MANIFEST.packedQuery.schema, "north-wildwood-packed-depth-query-v3");
assert.equal(
  HYDRAULIC_ASSET_MANIFEST.packedQuery.bytes,
  fs.statSync(path.join(BUNDLED_HYDRAULIC_ROOT, "COGs", "North Wildwood", "NorthWildwoodHydraulicQuery5ft.png")).size
);
assert.match(HYDRAULIC_ASSET_MANIFEST.eventHistoryDrainage.timelineBasis, /canonical 15-minute history/);
assert.equal(townProfile.overlays.modelKind, "phase-aware developed-land conditional connectivity");
assert.equal(townProfile.overlays.phaseInvariant, false);
assert.match(SOURCE, /\/v37\//);
assert.match(extractFunction("getDepthQueryDisplayDepth"), /connectionStageLimit/);
const historicalWarmup=extractFunction("scheduleHistoricalTopTideWarmup");
if(/ensureObservedArchiveForDate/.test(historicalWarmup)) {
  assert.match(historicalWarmup,/TOP_TIDE_DISPLAY_COUNT/);
  assert.match(historicalWarmup,/preloadImage/);
} else assert.doesNotMatch(historicalWarmup,/fetch\(|preloadImage\(/,'Historical rasters load only on selection');
assert.match(extractFunction("loadTopTideEvent"), /ensureObservedArchiveForDate\(requestedDate\)/);
assert.match(extractFunction("prefetchRankedFlood"), /buildRankedFloodTimeline[\s\S]+getHydraulicOverlayRecord/);
assert.match(
  extractFunction("loadTopTideEvent"),
  /preferredEntry[\s\S]+findClosestMeasuredEntryIndex\(currentSeriesHours, preferredEntry\)/,
);
assert.doesNotMatch(SOURCE, /historic_1962_five_tides/);
if(/id="boundaryToggle"/.test(SOURCE)) {
  assert.match(SOURCE,/id="boundaryToggle"[^>]+role="switch"[^>]+aria-checked="true"/);
} else assert.match(extractFunction("isTownBoundaryEnabled"),/return true/,'The municipality boundary remains visible');
assert.match(SOURCE, /id="roadsToggle"[^>]+role="switch"[^>]+aria-checked="true"/);
assert.match(extractFunction("wireLayerToggles"), /const enabled = roadsToggle\.classList\.toggle\("on"\);\s*roadsToggle\.setAttribute\("aria-checked", String\(enabled\)\)/);
assert.doesNotMatch(
  SOURCE,
  /html body:not\(\.mobile-optimized\) #rightRail \.layers-card \.layer-list\{[^}]*grid-template-columns:repeat\(2/
);
assert.doesNotMatch(
  SOURCE,
  /html body:not\(\.mobile-optimized\) #rightRail > #downloadCard \.download-launch-meta\{[^}]*display:none/
);
assert.match(SOURCE, /:has\(#mapClickModeControl:not\(\[hidden\]\)\) #mapWrap > #legendDock\{[\s\S]+top:126px !important/);
assert.match(SOURCE, /depthQueryGridPromise = null/);
assert.match(
  SOURCE,
  /GeoTIFF\.fromUrl\(DEPTH_QUERY_COG_URL, \{\}, signal\)[\s\S]+if \(depthQueryImagePromise === request\) depthQueryImagePromise = null/
);
assert.match(
  SOURCE,
  /Packed routed-depth query failed; retrying through the COG/
);
assert.match(SOURCE, /id="downloadIntervalControl"/);
assert.match(SOURCE, /data-export-interval="hourly"/);
assert.match(SOURCE, /data-export-interval="15min"/);
assert.match(SOURCE, /data-export-interval="daily"/);
assert.match(SOURCE, /function buildExportRangeFrameItems\(/);
assert.match(SOURCE, /function buildQuarterHourRangeFrameItems\(/);
assert.match(SOURCE, /function buildDailyMaximumRangeFrameItems\(/);
assert.match(SOURCE, /function getReturnIntervalExportEntries\(/);
assert.match(SOURCE, /exportSourceMode: "return-interval"/);
assert.match(SOURCE, /mode: sourceMode/);
assert.match(SOURCE, /const needsArchive = getDownloadScopeValue\(\) !== "current" && exportRangeNeedsObservedArchive\(validation.range\)/);
assert.match(extractFunction("exportRangeNeedsObservedArchive"), /currentDataMode === "return-interval"[\s\S]+return false/);
assert.match(SOURCE, /Create a shareable animation of the full \$\{modeledHours\}-hour modeled storm/);
assert.match(SOURCE, /getExportBaseName\(items\)/);
assert.match(SOURCE, /function getCurrentSelectionExportRange\(/);
assert.match(SOURCE, /const currentDate = getEntryESTDate\(getDownloadCurrentEntry\(\)\)/);
assert.match(SOURCE, /seedDownloadRangeToCurrentSelection\(force\)/);
assert.doesNotMatch(SOURCE, /seedDownloadRangeToCurrentForecast/);
assert.doesNotMatch(SOURCE, /\bstageColor\b/);
assert.match(SOURCE, /function getExportFrameDateTimeText\(/);
assert.doesNotMatch(extractFunction("getExportFrameTimestampText"), /15-Minute|Hourly|Daily maximum|Water level/);
assert.match(SOURCE, /const MODELED_EXPORT_DATE_PLACEHOLDER = "xx\/xx\/xxxx"/);
assert.match(extractFunction("syncExportDateTimeEditorFromCanonical"), /modeledDateLocked[\s\S]+MODELED_EXPORT_DATE_PLACEHOLDER/);
assert.match(extractFunction("commitExportDateTimeEditor"),
  /currentDataMode === "return-interval"[\s\S]+getExportTimeSelection\(elements\.timeSelect\.value\)\?\.instantMs[\s\S]+setRangeInputDate/);
assert.match(extractFunction("getReturnIntervalStormLabel"), /`\$\{value\.toLocaleString\("en-US"\)\}-Year Storm`/);
assert.doesNotMatch(extractFunction("getExportFrameTimestampText"), /if \(entry\?\.returnIntervalYears\)/);
assert.doesNotMatch(extractFunction("getExportFrameTimestampText"), /formatReturnStormOffset/);
assert.match(SOURCE, /data-export-legend-mode="depth"/);
assert.match(SOURCE, /class="export-depth-key-gradient"/);
assert.match(SOURCE, /<strong>Flood Depth<\/strong>/);
assert.match(SOURCE, /linear-gradient\(90deg,#63d471 0%,#63d471 18%,#18c8ff 18%/);
assert.doesNotMatch(SOURCE, /Green\s*=\s*uncertainty/i);
assert.match(SOURCE, /<span>Uncertain<\/span>/);
assert.doesNotMatch(SOURCE, /Not Yet Connected/i);
assert.doesNotMatch(SOURCE, /penalty-held/i);
assert.match(extractFunction("fitExportMapToSelectedExtent"), /getActiveMapBounds\(\)/);
assert.match(extractFunction("getActiveMapBounds"), /activeMap\.getBounds\(\)/);
assert.match(extractFunction("fitExportMapToSelectedExtent"), /mode === "town"[\s\S]+getBoundaryDrivenOverlayBounds\(\)/);
assert.match(extractFunction("fitExportMapToSelectedExtent"), /paddingTopLeft/);
assert.doesNotMatch(SOURCE, /data-aspect="4:5"|Social 4:5/);
assert.match(SOURCE, /data-extent="town"[^>]+>Fill North Wildwood</);
assert.match(SOURCE, /"9:16": \{ value: "9:16", width: 1350, height: 2400, pngWidth: 2160, pngHeight: 3840/);
assert.match(extractFunction("getExportAspectConfig"), /getDownloadFormatValue\(\) !== "png"/);
assert.match(extractFunction("getExportAspectConfig"), /resolutionLabel/);
assert.match(extractFunction("renderLegend"), /physics-daily-maximum-active/);
assert.match(extractFunction("renderLegend"), /Daily Max/);
assert.match(extractFunction("renderLegend"), /Physics daily max/);
assert.match(extractFunction("updateExportLegend"), /entry = null/);
assert.match(extractFunction("updateExportLegend"), /isPhysicsDailyMaximum/);
assert.match(
  SOURCE,
  /async function prepareExportFrame\(item, options = \{\}\)[\s\S]+updateExportLegend\(item\.entry\)/
);
assert.match(extractFunction("captureFastGifBaseCanvas"), /updateExportLegend\(firstItem\?\.entry\)/);
assert.match(extractFunction("renderHour"), /physics-daily-maximum-active/);
assert.doesNotMatch(SOURCE, /Green represents uncertainty/i);
assert.doesNotMatch(SOURCE, /Feet above ground/);
assert.doesNotMatch(SOURCE, /class="export-depth-key-disconnected"/);
assert.doesNotMatch(extractFunction("updateExportLegend"), /class="[^"]*\blegend-row-boundary\b/);
assert.match(SOURCE, /--boundary-color:#000000/);
assert.match(SOURCE, /NorthWildwoodParcelBoundaries\.png\?v=20260802-red-parcels-v1/);
assert.match(SOURCE, /opacity: 0\.78/);
assert.match(SOURCE, /exportMap\.createPane\("parcelsPane"\)/);
assert.match(SOURCE, /async function updateExportParcelsLayer\(/);
assert.match(SOURCE, /async function prepareExportFrame\([\s\S]+await updateExportParcelsLayer\(\)/);
assert.match(SOURCE, /async function captureFastGifBaseCanvas\([\s\S]+await updateExportParcelsLayer\(\)/);
assert.match(SOURCE, /async function buildStableExportGifPalette\(/);
assert.match(extractFunction("buildStableExportGifPalette"), /globalPalette: true/);
assert.match(extractFunction("exportGif"), /globalPalette: stableGlobalPalette/);
assert.doesNotMatch(SOURCE, /globalPalette: false/);
assert.doesNotMatch(SOURCE, /seedGifLegendPalette/);
assert.match(SOURCE, /#exportFooter[^{}]*\{[^}]*background:#0b1424/);
assert.match(extractFunction("drawExportTimestampOnCanvas"), /getExportFooterLayout[\s\S]+getExportTimestampRows/,
  "GIF labels must share the responsive footer geometry used by PNG captures");
assert.match(extractFunction("updateExportTimestampLabel"), /getExportFooterLayout[\s\S]+getExportTimestampRows/,
  "PNG labels must use the same responsive footer typography");

const modeledStormLabelContext = vm.createContext({ Number });
vm.runInContext(
  `${extractFunction("getReturnIntervalStormLabel")}; globalThis.getReturnIntervalStormLabel = getReturnIntervalStormLabel;`,
  modeledStormLabelContext
);
for (const years of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
  assert.equal(
    modeledStormLabelContext.getReturnIntervalStormLabel(years),
    `${years.toLocaleString("en-US")}-Year Storm`,
    `Modeled GIF title is wrong for the ${years}-year interval`
  );
}

const modeledTimestampContext = vm.createContext({
  TOWN_CONFIG: { site: { name: "North Wildwood" } },
  decodeHtmlText: String,
  getExportFrameDateTimeText: entry => `${Number(entry.returnIntervalYears).toLocaleString("en-US")}-Year Storm`,
  getExportFrameWaterLevelText: entry => `${Number(entry.stage).toFixed(2)} ft NAVD88`
});
vm.runInContext(
  `${extractFunction("getExportFrameTimestampText")}; globalThis.getExportFrameTimestampText = getExportFrameTimestampText;`,
  modeledTimestampContext
);
assert.equal(
  modeledTimestampContext.getExportFrameTimestampText({ returnIntervalYears: 20, stage: 4.37 }),
  "North Wildwood\n20-Year Storm\n4.37 ft NAVD88",
  "Modeled GIF title cards must preserve town, storm title, tide height and datum"
);
assert.match(SOURCE, /function captureExportRoadLabelsCanvas\(/);
assert.doesNotMatch(SOURCE, /function normalizeExportRoadLabelCanvas\(/);
assert.match(
  extractFunction("captureExportRoadLabelsCanvas"),
  /return captureExportLayerCanvas\(\{/
);
assert.match(SOURCE, /ctx\.drawImage\(roadLabelsCanvas[\s\S]+ctx\.drawImage\(chromeCanvas[\s\S]+drawExportTimestampOnCanvas/);
assert.match(SOURCE, /getPane\("roadsPane"\)\.style\.zIndex = 710/);
assert.match(SOURCE, /\.export-stage \.leaflet-pane\.roads-dark img,[\s\S]+filter:none !important/);
const exportFooterStyle = SOURCE.match(/<style id="north-wildwood-export-footer-\d+">([\s\S]*?)<\/style>/)?.[1];
assert.ok(exportFooterStyle, "Export branding, key and timestamps need a separate footer");
assert.match(exportFooterStyle, /#exportFooter :is\(#exportTimestampLabel,#exportLegendDock,#exportLogoStrip\)[^{]*\{[^}]*right:auto !important[^}]*background:transparent !important/,
  "Footer chrome must use its reserved layout rather than float over the map");
assert.match(extractFunction("applyExportStageAspect"), /getExportFooterLayout[\s\S]+mapElement\.style\.setProperty\("height", `\$\{layout\.map\.height\}px`, "important"\)/,
  "Reserve the footer height before sizing the exported map");
const exportDateTimeContext = vm.createContext({ Date, Intl });
for (const declaration of [
  SOURCE.match(/const MONTH_NAMES = \[[^\n]+\];/)?.[0],
  SOURCE.match(/const NEW_YORK_TIME_ZONE = "[^"]+";/)?.[0],
  SOURCE.match(/const NY_PARTS_FORMATTER = new Intl\.DateTimeFormat\("en-US", \{[\s\S]*?\n    \}\);/)?.[0],
]) {
  assert.ok(declaration, "Missing the app's New York date-formatting configuration");
  vm.runInContext(declaration, exportDateTimeContext);
}
for (const name of ["pad2", "getNyParts", "formatNyLocalIso", "getLocalNyDateCandidates",
  "parseStoredLocalNyToDate", "parseStoredESTToDate", "getEntryESTDate", "getExportFrameDateTimeText"]) {
  vm.runInContext(extractFunction(name), exportDateTimeContext);
}
for (const [timeUtc, expected] of [
  ["2026-07-29T13:00:00Z", "Jul 29, 2026 · 9 AM"],
  ["2026-07-29T13:15:00Z", "Jul 29, 2026 · 9:15 AM"],
  ["2026-01-29T14:00:00Z", "Jan 29, 2026 · 9 AM"],
  ["2025-11-02T05:30:00Z", "Nov 2, 2025 · 1:30 AM EDT"],
  ["2025-11-02T06:30:00Z", "Nov 2, 2025 · 1:30 AM EST"],
]) {
  assert.equal(exportDateTimeContext.getExportFrameDateTimeText({ timeUtc }), expected,
    "Ordinary export times keep their existing label; repeated hours identify the selected instant");
}
assert.match(SOURCE, /id="buildingsToggle"/);
assert.match(SOURCE, /function styleEsriBuildingForeground\(/);
assert.match(SOURCE, /makeEsriBuildingForegroundLayer\("buildingsPane"\)/);
assert.doesNotMatch(SOURCE, /Buildings are above the water/);
assert.doesNotMatch(SOURCE, /recorded high-tide floods?/);
assert.match(SOURCE, /Structural Impacts/);
assert.match(SOURCE, /id="nsiStructuresToggle"/);
assert.match(SOURCE, /nsi-2026-first-floor-v1\$/);
assert.match(SOURCE, /function getNsiStructureImpactStyle\(/);
assert.match(SOURCE, /function buildNsiStructurePopup\(/);
assert.match(SOURCE, /function findNsiStructureFeatureForLocation\(/);
assert.match(SOURCE, /getPane\("structuresPane"\)\.style\.zIndex = 625/);
assert.match(SOURCE, /L\.canvas\(\{ pane: "structuresPane"/);
assert.match(extractFunction("findProjectionElevationIndex"), /nsi2026ModelElevationIndex/);
assert.match(extractFunction("renderHour"), /updateNsiStructureImpactLayer\(\)/);
assert.match(extractFunction("openPersistentFloodPopup"), /desktopRightRailWidth \+ 30/);
assert.match(SOURCE, /getPane\("buildingsPane"\)\.style\.zIndex = 620/);
assert.match(SOURCE, /getPane\("popupPane"\)\.style\.zIndex = 800/);
assert.match(SOURCE, /autoClose: false/);
assert.match(SOURCE, /closeOnClick: false/);
assert.doesNotMatch(extractFunction("renderHour"), /closePopup/);
assert.match(SOURCE, /See Flood History &amp; Projections/);
assert.match(SOURCE, /Past Floods Above Floor/);
assert.match(SOURCE, /Future Floods Above Floor/);
assert.doesNotMatch(SOURCE, /Estimated first occupied floor = local 2019 bare-earth LiDAR ground/);
assert.match(SOURCE, /id="floodHistoryPane"/);
assert.match(SOURCE, /\.flood-history-backdrop\{[^}]*place-items:center/);
assert.match(SOURCE, /id="floodProjectionScenarioSelect"/);
assert.doesNotMatch(SOURCE, /<summary>Method<\/summary>/);
assert.doesNotMatch(SOURCE, /flood-history-method/);
assert.doesNotMatch(SOURCE, /parcel elevation/);
assert.doesNotMatch(SOURCE, /class="house-sub"/);
assert.doesNotMatch(SOURCE, /house-alert-depth-cta/);
assert.doesNotMatch(SOURCE, /class="flood-milestones"/);
assert.doesNotMatch(SOURCE, /class="flood-scenario-chips"/);
assert.doesNotMatch(SOURCE, /independent high-tide exceedances/);
assert.match(SOURCE, /flood-history-projections-v4\$/);
assert.match(SOURCE, /id="mapClickModeControl"/);
assert.match(SOURCE, /data-map-click-mode="building"/);
assert.match(SOURCE, /data-map-click-mode="parcel"/);
assert.match(SOURCE, /data-map-click-mode="depth"/);
assert.match(SOURCE, /id="mapClickBuildingBtn"[^>]+aria-label="Building Info"/);
assert.match(SOURCE, /id="mapClickDepthBtn"[^>]+aria-label="Flood Depth"/);
assert.match(SOURCE, /queryMode === "building" && parcelInfoInteractionEnabled\(\)/);
assert.match(SOURCE, /north-wildwood-physics-forecast-v2/);
assert.equal(townProfile.overlays.physicsForecastPointerPath, null);
assert.equal(townProfile.overlays.physicsForecastCyclePointerTemplatePath, null);
assert.match(extractFunction("physicsPointerUrl"), /forecastData\?\.petssCycleUtc/);
assert.match(extractFunction("physicsPointerUrl"), /replaceAll\("\{cycleId\}", cycleId\)/);
assert.match(SOURCE, /function getPhysicsForecastDisplaySeries\(/);
assert.match(SOURCE, /function physicsManifestMatchesForecastCycle\(/);
assert.match(SOURCE, /physicsCycle === dashboardCycle/);
assert.match(SOURCE, /function setPhysicsFloodLayer\(/);
assert.match(SOURCE, /function samplePhysicsDepth\(/);
assert.match(extractFunction("renderHour"), /physicsAsset[\s\S]+setPhysicsFloodLayer/);
assert.match(SOURCE, /getActivePhysicsManifest\(\)\.frames\.map\(physicsFrameToForecastEntry\)/);
assert.match(extractFunction("setExportFloodLayer"), /getPhysicsAssetForEntry\(entry\)/);
assert.doesNotMatch(SOURCE, /Switch map taps to water depth/);
assert.doesNotMatch(SOURCE, /recorded high-tide floods/);
assert.match(SOURCE, /\.house-alert-cta\{[^}]*background:rgba\(125,249,255,\.09\)/);
assert.match(SOURCE, /id="north-wildwood-mobile-qa-20260726"/);
assert.match(SOURCE, /data-floodmapper-unified/);
assert.match(SOURCE, /--cm-top/);
assert.match(SOURCE, /maxWidth: viewportPopupWidth/);
assert.match(SOURCE, /window\.innerWidth - 28/);
assert.match(SOURCE, /let topPadding = mobilePopup \? 126 : 16/);
assert.match(SOURCE, /autoPanPaddingTopLeft: L\.point\(mobilePopup \? 10 : 16, topPadding\)/);
assert.match(SOURCE, /document\.body\.classList\.add\("persistent-flood-popup-open"\)/);
assert.match(SOURCE, /document\.body\.classList\.remove\("persistent-flood-popup-open"\)/);
assert.match(SOURCE, /\.flood-history-close\{[\s\S]+width:44px !important/);
assert.match(SOURCE, /id="north-wildwood-centered-close-controls"/);
assert.match(SOURCE, /transform:translate\(-50%,-50%\) rotate\(45deg\) !important/);
assert.match(SOURCE, /transform:translate\(-50%,-50%\) rotate\(-45deg\) !important/);
assert.match(SOURCE, /\.flood-year-control input\[type="range"\]\{[\s\S]+min-height:30px !important/);
assert.match(SOURCE, /grid-template-columns:120px minmax\(0, 1fr\) !important/);
assert.match(SOURCE, /persistent-flood-popup-open #timelineBubble/);
assert.match(SOURCE, /\{ allowNearest: false \}/);
assert.match(extractFunction("handleDepthQueryClick"), /sampleDepthModel\(event\.latlng\.lat, event\.latlng\.lng, true\)/);
assert.match(SOURCE, /requestIdleCallback/);
assert.match(SOURCE, /loadForecast\(null, \{ selectCurrent: true, forceRefresh: true, deferPhysicsCatalog: true, generation \}\)/);
assert.match(extractFunction("scheduleForecastCatalogWarmup"), /initialFloodFrame !== "ready"/);
assert.match(extractFunction("scheduleForecastCatalogWarmup"), /loadPhysicsForecast\(false\)/);
assert.match(SOURCE, /observedArchiveIndexPath/);
assert.match(SOURCE, /lewesArchiveIndexPath/);
assert.match(SOURCE, /function ensureObservedArchiveYear\(/);
assert.match(SOURCE, /function ensureObservedArchiveRange\(/);
assert.match(SOURCE, /await ensureObservedArchiveForDate\(dateStr, \{ refreshRecent: !options\.initialSelection \}\)/);
assert.match(SOURCE, /Preparing export/);
assert.doesNotMatch(SOURCE, /Loading the selected tide-archive year/);
assert.doesNotMatch(extractFunction("warmBackgroundData"), /LEWES_HOURLY_URL/);
assert.doesNotMatch(extractFunction("warmBackgroundData"), /OBSERVED_15MIN_URL/);
assert.match(SOURCE, /data-return-years="10000"/);
assert.match(
  SOURCE,
  /const RETURN_INTERVAL_OPTIONS = \[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000\]/
);
assert.match(
  SOURCE,
  /\.leaflet-image-layer\.return-interval-depth-overlay,[\s\S]+filter:contrast\(\.68\) brightness\(1\.25\) saturate\(1\.25\)/
);
assert.match(
  extractFunction("setFloodLayer"),
  /const className = currentDataMode === "return-interval" && mode === "depth"[\s\S]+return-interval-depth-overlay/
);
assert.match(
  extractFunction("setExportFloodLayer"),
  /const className = currentDataMode === "return-interval" && mode === "depth"\s*\? "return-interval-depth-overlay" : ""/
);
assert.match(extractFunction("setExportFloodLayer"), /L\.imageOverlay\(overlayUrl, floodLatLngBounds, \{[^}]+\bclassName\s*\}/);
assert.match(extractFunction("setExportFloodLayer"), /createHydraulicImageOverlay\(overlayUrl, \{[^}]+\bclassName\s*\}/);
assert.match(SOURCE, /record\.targetNavd88Ft \?\? record\.weightedNavd88Ft \?\? record\.naccsNavd88Ft/);
assert.match(extractFunction("switchReturnInterval"), /await loadReturnInterval\(null, \{ generation \}\)/);
assert.doesNotMatch(extractFunction("switchReturnInterval"), /previousEntry/);
assert.match(SOURCE, /<h2>Flood Data<\/h2>/);
assert.match(SOURCE, />Modeled Floods<\/button>/);
assert.match(SOURCE, /<h2>How Often\?<\/h2>/);
assert.match(SOURCE, /Every 10 Years/);
assert.match(SOURCE, /return-interval-mode #leftPanel > #timelineIntervalCard\{order:1 !important\}/);
assert.match(SOURCE, /#rightRail > #mapperTutorialBtn#mapperTutorialBtn\{order:0 !important\}/);
assert.match(SOURCE, /#mapperTutorialBtn\.mapper-tutorial-launch\{[\s\S]+bottom:0 !important/);
assert.match(SOURCE, /body\.observed-mode #leftPanel \.data-source-options,[\s\S]+grid-template-columns:repeat\(3,minmax\(0,1fr\)\) !important/);
assert.match(SOURCE, /function loadObservedDay\([\s\S]+findClosestMeasuredEntryIndex\(currentSeriesHours, preferredEntry\)/);
assert.match(extractFunction("getLatestObservedDate"), /peakNAVD88 != null/);
assert.match(extractFunction("getLatestObservedDate"), /hasMeasuredHour/);
assert.match(extractFunction("renderTimelineDays"), /hasDisplayedLongGaugeOutage\(currentSeriesHours, group\.start, group\.end\)/);
assert.match(extractFunction("renderHour"), /hasDisplayedLongGaugeOutage\(currentSeriesHours\)/);
const helpCopyStart = SOURCE.indexOf("const HELP_COPY =");
const helpCopyEnd = SOURCE.indexOf("function setInfoModalOpen", helpCopyStart);
assert.ok(helpCopyStart >= 0 && helpCopyEnd > helpCopyStart);
assert.doesNotMatch(SOURCE.slice(helpCopyStart, helpCopyEnd), /—/);
if(SOURCE.includes("function sliderHelpBody("))assert.doesNotMatch(extractFunction("sliderHelpBody"), /—/);

const nearestObservedContext = vm.createContext({
  Number,
  entryTimeMs: entry => Date.parse(entry.timeUtc),
  getStageValue: entry => entry.navd88StageFt,
  findClosestEntryIndex: () => 0,
});
vm.runInContext(
  `${extractFunction("findClosestMeasuredEntryIndex")}; globalThis.findClosestMeasuredEntryIndex = findClosestMeasuredEntryIndex;`,
  nearestObservedContext
);
const fallbackSeries = Array.from({ length: 24 }, (_, index) => ({
  timeUtc: new Date(Date.UTC(2026, 6, 30, index)).toISOString(),
  navd88StageFt: index === 9 ? 2.13 : null,
  isMissingObservedHour: index !== 9,
}));
assert.equal(
  nearestObservedContext.findClosestMeasuredEntryIndex(
    fallbackSeries,
    { timeUtc: new Date(Date.UTC(2026, 6, 30, 12)).toISOString() }
  ),
  9,
  "Observed mode must choose the nearest real measurement instead of a closer missing slot"
);
assert.equal(
  nearestObservedContext.findClosestMeasuredEntryIndex(
    [
      { timeUtc: new Date(Date.UTC(2026, 6, 30, 9)).toISOString(), navd88StageFt: 2.1 },
      { timeUtc: new Date(Date.UTC(2026, 6, 30, 11)).toISOString(), navd88StageFt: 2.2 },
    ],
    { timeUtc: new Date(Date.UTC(2026, 6, 30, 10)).toISOString() }
  ),
  1,
  "An equal-distance observed fallback should prefer the newer measurement"
);

const gaugeOutageContext = vm.createContext({
  Number,
  getStageValue: entry => entry.navd88StageFt,
  getTimelineFrameHours: () => 1,
});
vm.runInContext(
  `${extractFunction("getLongestGaugeOutageHours")}; globalThis.getLongestGaugeOutageHours = getLongestGaugeOutageHours;`,
  gaugeOutageContext
);
const partialLatestDay = Array.from({ length: 24 }, (_, index) => ({
  navd88StageFt: index === 9 ? 2.13 : null,
  isMissingObservedHour: index !== 9,
}));
assert.equal(gaugeOutageContext.getLongestGaugeOutageHours(partialLatestDay), 14);
assert.equal(
  gaugeOutageContext.getLongestGaugeOutageHours(partialLatestDay, 0, null, { ignoreTrailingGap: true }),
  9,
  "Future or not-yet-published slots after the latest real reading must not mark the latest observed day inoperable"
);
const interruptedDay = partialLatestDay.map((entry, index) => (
  index === 23 ? { navd88StageFt: 2.2, isMissingObservedHour: false } : entry
));
assert.equal(
  gaugeOutageContext.getLongestGaugeOutageHours(interruptedDay, 0, null, { ignoreTrailingGap: true }),
  13,
  "A completed gap between two real readings must still be treated as a gauge outage"
);
assert.doesNotMatch(SOURCE, /id="returnIntervalMethodNote"/);
assert.doesNotMatch(SOURCE, /no USGS averaging/);
assert.doesNotMatch(SOURCE, /depth map capped at/);
assert.match(SOURCE, /id="floodmapper-unified-controller-20261017"/);
assert.equal(OBSERVED_INDEX.source, "stone-harbor");
assert.equal(LEWES_INDEX.source, "lewes");
assert.equal(OBSERVED_INDEX.days.length, OBSERVED_15MIN.days.length);
assert.ok(LEWES_INDEX.days.length > 23000);

if (process.env.FLOODMAPPER_SKIP_CATALOG_FILES === "1") {
  console.warn("Catalog file-presence checks explicitly skipped; run without FLOODMAPPER_SKIP_CATALOG_FILES before deployment.");
} else for (const family of ["DepthPNGs", "StagePNGs"]) {
  for (const phase of ["", "filling", "draining"]) {
    const directory = path.join(
      BUNDLED_HYDRAULIC_ROOT,
      family,
      "North Wildwood",
      phase
    );
    const files = fs.readdirSync(directory).filter(name => name.endsWith(".png")).sort();
    assert.equal(files.length, 201, `${family}/${phase || "slack"} must contain the complete 0.0–20.0 ft catalog`);
    assert.match(files[0], /p0000\.png$/);
    assert.match(files.at(-1), /p2000\.png$/);
  }
}
assert.ok(fs.statSync(path.join(
  BUNDLED_HYDRAULIC_ROOT,
  "COGs",
  "North Wildwood",
  "NorthWildwoodHydraulicQuery5ft.png"
)).size > 1_000_000);
assert.ok(fs.statSync(path.join(
  BUNDLED_HYDRAULIC_ROOT,
  "COGs",
  "North Wildwood",
  "NorthWildwoodDevelopedMask5ft.png"
)).size > 1_000);

const selectedRangeContext = vm.createContext({
  Date,
  Math,
  Number,
  EXPORT_RANGE_MAX_MS: 84 * 60 * 60 * 1000,
  currentDataMode: "forecast",
  currentSeriesHours: [],
  currentEntry: null,
  fallbackRange: null,
});
selectedRangeContext.getDownloadCurrentEntry = () => selectedRangeContext.currentEntry;
selectedRangeContext.getEntryESTDate = entry => entry?.date || null;
selectedRangeContext.getCurrentForecastExportRange = () => selectedRangeContext.fallbackRange;
vm.runInContext(
  `${extractFunction("getCurrentSelectionExportRange")}; globalThis.getCurrentSelectionExportRange = getCurrentSelectionExportRange;`,
  selectedRangeContext
);

const sandyPeak = new Date("2012-10-30T00:45:00.000Z");
selectedRangeContext.currentEntry = { date: sandyPeak };
selectedRangeContext.currentSeriesHours = [
  { date: new Date("2012-10-29T04:00:00.000Z") },
  { date: sandyPeak },
  { date: new Date("2012-10-30T03:45:00.000Z") },
];
let selectedRange = selectedRangeContext.getCurrentSelectionExportRange();
assert.equal(selectedRange.firstDate.getTime(), sandyPeak.getTime(), "Export must start at the selected Sandy frame");
assert.equal(
  selectedRange.lastDate.getTime(),
  new Date("2012-10-30T03:45:00.000Z").getTime(),
  "Export must retain the remaining frames in the selected series"
);

const laterForecastFrame = new Date("2026-07-27T18:00:00.000Z");
selectedRangeContext.currentEntry = { date: laterForecastFrame };
selectedRangeContext.currentSeriesHours = [
  { date: new Date("2026-07-27T12:00:00.000Z") },
  { date: laterForecastFrame },
  { date: new Date("2026-07-28T00:00:00.000Z") },
  { date: new Date("2026-08-01T18:00:00.000Z") },
];
selectedRange = selectedRangeContext.getCurrentSelectionExportRange();
assert.equal(
  selectedRange.firstDate.getTime(),
  laterForecastFrame.getTime(),
  "Export must start at the selected forecast frame, not the first forecast frame"
);
assert.equal(
  selectedRange.lastDate.getTime(),
  new Date("2026-07-28T00:00:00.000Z").getTime(),
  "Export end must remain within the 84-hour limit"
);

const modeledFrames = [
  { date: new Date("2026-06-15T13:45:00.000Z"), navd88StageFt: 2.1 },
  { date: new Date("2026-06-16T01:45:00.000Z"), navd88StageFt: 6.2 },
  { date: new Date("2026-06-16T13:45:00.000Z"), navd88StageFt: 2.0 },
];
selectedRangeContext.currentDataMode = "return-interval";
selectedRangeContext.currentEntry = modeledFrames[1];
selectedRangeContext.getReturnIntervalExportEntries = () => modeledFrames;
selectedRangeContext.entryTimeMs = entry => entry.date.getTime();
selectedRange = selectedRangeContext.getCurrentSelectionExportRange();
assert.equal(
  selectedRange.firstDate.getTime(),
  modeledFrames[0].date.getTime(),
  "Modeled export must default to the beginning of the synthetic storm"
);
assert.equal(
  selectedRange.lastDate.getTime(),
  modeledFrames.at(-1).date.getTime(),
  "Modeled export must default to the end of the synthetic storm"
);

const modeledExportContext = vm.createContext({
  Array,
  Number,
  currentDataMode: "return-interval",
  currentRawSeriesHours: modeledFrames,
  currentSeriesHours: modeledFrames,
  selectedObservedDate: "",
  entryTimeMs: entry => entry.date.getTime(),
  annotateHydraulicSeries: rows => rows.map(row => ({ ...row })),
  findClosestEntryIndex: (rows, entry) => rows.findIndex(row => row.date.getTime() === entry.date.getTime()),
  getStageValue: entry => entry.stage ?? 0,
});
for (const name of [
  "getReturnIntervalExportEntries",
  "getCurrentExportSourceMode",
  "getDownloadSourceEntries",
  "getDownloadFrameItemFromEntry",
]) {
  vm.runInContext(`${extractFunction(name)}; globalThis.${name} = ${name};`, modeledExportContext);
}
const modeledSources = modeledExportContext.getDownloadSourceEntries();
assert.equal(modeledSources.length, modeledFrames.length);
assert.deepEqual(
  Array.from(modeledSources, entry => entry.exportSourceMode),
  ["return-interval", "return-interval", "return-interval"],
  "Modeled export frames must not be relabeled as forecast frames"
);
const modeledFrameItem = modeledExportContext.getDownloadFrameItemFromEntry(modeledSources[1]);
assert.equal(modeledFrameItem.mode, "return-interval");
assert.equal(modeledFrameItem.series.length, modeledFrames.length);

for (const [date, targetHundredths, eventName, peakHour] of [
  ["2012-10-29", 673, "Hurricane Sandy", "20:45"],
  ["2016-01-23", 669, "Winter Storm Jonas", "09:00"]
]) {
  const day = OBSERVED_15MIN.days.find(item => item.d === date);
  assert.ok(day, `Missing ${eventName} quarter-hour archive`);
  assert.equal(day.v.length, 96, `${eventName} must contain 96 quarter-hour frames`);
  assert.equal(day.v.filter(Number.isFinite).length, 96, `${eventName} must not contain missing quarter-hour frames`);
  assert.equal(Math.max(...day.v), targetHundredths, `${eventName} peak calibration is wrong`);
  assert.equal(day.q, "C".repeat(96), `${eventName} replay must not masquerade as measured observations`);
  assert.equal(day.s, (date === "2012-10-29" ? "L" : "S").repeat(96));
  const decodeContext = vm.createContext({
    observed15MinuteData: {},
    setTimelineSlotFields: row => row,
    surrogateStationId: () => "8557380",
    TOWN_CONFIG: { observed: { usgsGaugeId: "01411360" }, site: { usgsGaugeId: "01411360" } },
  });
  vm.runInContext(`${extractFunction("decodeObserved15MinuteDay")}; globalThis.decode = decodeObserved15MinuteDay;`, decodeContext);
  assert.equal(decodeContext.decode(day)[0].sourceStationId, date === "2012-10-29" ? "8557380" : "01411360");
  const peakIndex = day.v.indexOf(targetHundredths);
  const archivePeakTime = `${String(Math.floor(peakIndex / 4)).padStart(2, "0")}:${String((peakIndex % 4) * 15).padStart(2, "0")}`;
  assert.equal(archivePeakTime, peakHour);
  const event = TOP_TIDES.toptides.find(item => item.date === date);
  if (date === "2012-10-29") {
    assert.ok(event, `Missing ${eventName} official top-tide crest`);
    assert.equal(Math.round(Number(event.height_ft) * 100), targetHundredths);
  }
}

console.log("North Wildwood browser depth and export contract checks passed");

