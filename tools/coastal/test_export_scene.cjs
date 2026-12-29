// Exercise the standalone camera and flood-frame contract without WebGL or network access.
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const source = readFileSync(join(__dirname, "export-scene.js"), "utf8");

function testPreviewControls() {
  const controls = readFileSync(join(__dirname, "export-pan.js"), "utf8");
  const canMove = new Function("displayedView", "getDownloadExtentValue", controls + "\nreturn canMovePreview;");
  const tilted = { move() {} };
  const perspective = () => "perspective";
  const flat = () => "viewport";
  assert.equal(canMove(null, perspective)("loading"), false, "Wait for the first view");
  assert.equal(canMove(tilted, perspective)("loading"), true, "Accept fast consecutive button taps");
  assert.equal(canMove(tilted, perspective)("error"), false);
  assert.equal(canMove(tilted, flat)("loading"), false, "Ignore the old view while switching to 2D");
  assert.equal(canMove({}, perspective)("loading"), false, "Ignore the old view while switching to 3D");
  assert.equal(canMove({}, flat)("loading"), false);
  assert.equal(canMove({}, flat)("ready"), true);
}

function testPreviewPan() {
  const controller = readFileSync(join(__dirname, "export-3d.js"), "utf8");
  // Use projected world pixels as test coordinates so displacement can be
  // checked independently of map latitude and the Mercator implementation.
  const world = 512 * 2 ** 14;
  const maplibregl = { MercatorCoordinate: { fromLngLat: ([x, y]) => ({
    x: x / world, y: y / world,
    toLngLat() { return { wrap: () => ({ toArray: () => [this.x * world, this.y * world] }) }; }
  }) } };
  const fragment = controller.slice(0, controller.indexOf("function installPerspectiveExport"));
  const pan = new Function("maplibregl", "MAP_MAX_ZOOM", "MAPLIBRE_TILE_SIZE",
    fragment + "\nreturn panExportCamera;")(maplibregl, 22, 512);
  const camera = { width: 800, height: 600, center: [1000, 1000], zoom: 14, pitch: 60, bearing: 0 };
  const square = { width: 300, height: 300 };
  assert.deepEqual(pan(camera, square, 0.1, 0), [940, 1000], "Drag relative to the cropped map width");
  assert.deepEqual(pan({ ...camera, bearing: 90 }, square, 0.1, 0), [1000, 940]);
  assert.deepEqual(pan({ ...camera, zoom: 15 }, square, 0.1, 0), [970, 1000]);
  assert.deepEqual(pan(camera, { width: 1600, height: 1200 }, 0.1, 0), [920, 1000]);
  const far = pan(camera, square, 0.1, 0, [0.5, 0.25]);
  const near = pan(camera, square, 0.1, 0, [0.5, 0.75]);
  assert.ok(far[0] < 940 && near[0] > 940, "Distant streets move farther than foreground streets");
  assert.ok(pan(camera, square, 0, 0.1)[1] < 900, "A downward drag reveals more of the north");
  assert.ok(pan({ ...camera, pitch: 85 }, square, 0, -0.5).every(Number.isFinite));
  assert.deepEqual(camera.center, [1000, 1000], "The original viewpoint is reusable after reset");
}

function testLivePreview(camera) {
  const controller = readFileSync(join(__dirname, "export-3d.js"), "utf8");
  const match = /  function matchesLiveView\([\s\S]+?(?=  function previewLiveView\()/.exec(controller);
  assert.ok(match, "Use the live preview decision from the export controller");
  const alerts = new Map();
  const glMap = {
    isMoving: () => false, loaded: () => true, areTilesLoaded: () => true, getTerrain: () => ({}),
    getCenter: () => ({ lng: camera.center[0], lat: camera.center[1] }),
    getCanvas: () => ({ clientWidth: camera.width, clientHeight: camera.height }),
    getPitch: () => camera.pitch, getBearing: () => camera.bearing, getZoom: () => camera.zoom,
    getLayer: id => alerts.has(id), getLayoutProperty: id => alerts.get(id)
  };
  const image = { src: "high" }, stage = 4;
  const env = { glMap, glStyleReady: true, camera, overlayOpacity: 0.8, TERRAIN_EXAGGERATION: 4,
    floodPlaneLayer: { visible: true, textureReady: true, committedUrl: image.src,
      altitudeMeters: stage * 0.3048 * 4, opacity: 0.8 } };
  const matches = new Function(...Object.keys(env), match[0] + "return matchesLiveView;")(...Object.values(env));
  assert.equal(matches(image, stage), true);
  alerts.set("nw-road-impacts", "visible");
  assert.equal(matches(image, stage), false, "Do not copy live road flooding into the preview");
  alerts.set("nw-road-impacts", "none");
  alerts.set("nw-road-impacts-halo", undefined);
  assert.equal(matches(image, stage), false, "An unhidden road halo also appears in live pixels");
  alerts.set("nw-road-impacts-halo", "none");
  assert.equal(matches(image, stage), true, "Hidden road alerts still allow the live preview");
}

function harness(live, preference = null) {
  const state = { containers: new Set(), maps: [], removed: 0, uploads: 0, geometryUpdates: 0 };
  class ExportMap extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      state.maps.push(this);
      setImmediate(() => this.emit("load"));
    }
    getStyle() { return this.options.style; }
    setPixelRatio(value) { this.options.pixelRatio = value; }
    getTerrain() { return this.getStyle().terrain; }
    getLayer(id) { return this.getStyle().layers.find(layer => layer.id === id); }
    addLayer(plane, before) { this.plane = plane; this.before = before; state.uploads++; }
    jumpTo(pose) { this.pose = pose; }
    moveLayer(id, before) { assert.equal(id, this.plane.id); this.before = before; }
    loaded() { return true; }
    areTilesLoaded() { return true; }
    triggerRepaint() {
      setImmediate(() => {
        this.rendering = true;
        this.emit("render");
        this.rendering = false;
        this.emit("idle");
      });
    }
    getCanvas() { return { width: 800, height: 600 }; }
    remove() { this.removeAllListeners(); state.removed++; }
  }
  const env = {
    document: {
      body: { classList: { contains: id => live && id === "map-3d-ready" }, appendChild: el => state.containers.add(el) },
      createElement: tag => tag === "canvas" ? { getContext: () => ({ drawImage() {
        assert.ok(state.maps[0].rendering, "Cache the raw map before its WebGL buffer is cleared");
      } }) } : { style: {}, setAttribute() {}, remove() { state.containers.delete(this); } }
    },
    glStyleReady: live, glMap: live ? { getPitch: () => 62, getStyle: () => ({
      sources: { "nw-flood-drape-source": {}, "nw-road-impacts-source": { type: "geojson" }, esri: {} },
      layers: [{ id: "nw-flood-drape", source: "nw-flood-drape-source" },
        { id: "nw-road-impacts-halo", type: "line", source: "nw-road-impacts-source" },
        { id: "nw-road-impacts", type: "line", source: "nw-road-impacts-source" },
        { id: "streets", type: "line", source: "esri" },
        { id: "road-names", type: "symbol", source: "esri", "source-layer": "Road / Local" },
        { id: "nw-3d-buildings" }, { id: "nw-2d-buildings" }]
    }) } : null,
    maplibregl: { Map: ExportMap }, loadMapLibreRuntime: async () => {},
    load3dStyle: async () => state.pendingStyle || ({ sources: {}, layers: [] }),
    loadBuildingData: async () => ({ features: [] }), boundaryGeoJson: () => null,
    buildingVisibilityPreference: preference, layerVisible: (id, fallback) => id === "buildingsToggle" ? preference === true : fallback,
    visibility: show => show ? "visible" : "none", overlayOpacity: 0.8, activeFloodCoordinates: () => [[0,1],[1,1],[1,0],[0,0]],
    TERRAIN_EXAGGERATION: 4, THREE_D_PITCH: 60, MAP_MAX_ZOOM: 22, FLOOD_DEPTH_DETAIL_MIN_ZOOM: 15.25,
    TERRAIN_TILEJSON_URL: "terrain.json", makeExportCancelledError: () => new DOMException("Cancelled", "AbortError"),
    createFlatFloodPlane: options => ({
      ...options, textureReady: true, committedUrl: options.url, whenReady: async () => true,
      setDepthTest(value) { this.useDepthTest = value; },
      loadTexture(url) {
        state.uploads++;
        this.committedUrl = url;
        this.altitudeMeters = this.pendingFrame.altitudeMeters;
      },
      updateGeometry() { state.geometryUpdates++; }
    })
  };
  state.create = new Function(...Object.keys(env), source + "\nreturn createExportScene;")(...Object.values(env));
  return state;
}

async function testExportScene() {
  testPreviewControls();
  testPreviewPan();
  const camera = { center: [-74.8, 39], bearing: 43, zoom: 16, pitch: 62, width: 800, height: 600 };
  const rect = { x: 0, y: 0, width: 600, height: 600 };
  const state = harness(true, true);
  const control = new AbortController();
  const scene = await state.create(camera, control.signal);
  const [map] = state.maps;
  assert.equal(map.options.bearing, 43);
  assert.equal(map.options.pitch, 62);
  assert.equal(map.getTerrain().exaggeration, 4);
  assert.equal(map.getLayer("nw-3d-buildings").layout.visibility, "visible");
  assert.equal(map.getLayer("nw-2d-buildings").layout.visibility, "none");
  assert.ok(!map.getLayer("nw-flood-drape") && !map.getStyle().sources["nw-flood-drape-source"]);
  assert.ok(!map.getStyle().sources["nw-road-impacts-source"], "Drop the interactive road snapshot");
  assert.ok(!map.getLayer("nw-road-impacts") && !map.getLayer("nw-road-impacts-halo"));
  assert.ok(map.getLayer("streets") && map.getStyle().sources.esri);
  assert.equal(map.getLayer("road-names").layout.visibility, "visible");
  testLivePreview(camera);
  const frames = [];
  const ctx = { drawImage(canvas, ...crop) {
    assert.ok(map.rendering, "Copy pixels before the WebGL buffer is cleared");
    assert.deepEqual(crop, [100, 0, 600, 600, 0, 0, 600, 600]);
    frames.push([map.plane.committedUrl, map.plane.altitudeMeters]);
  } };
  await scene.draw({ src: "low" }, 1, ctx, rect);
  await scene.draw({ src: "high" }, 4, ctx, rect);
  assert.deepEqual(frames, [["low", 0.3048 * 4], ["high", 4 * 0.3048 * 4]]);
  assert.equal(state.maps.length, 1);
  assert.equal(map.plane.useDepthTest, true);
  const pending = scene.draw({ src: "cancel" }, 2, ctx, rect);
  await Promise.resolve();
  control.abort();
  await assert.rejects(pending, { name: "AbortError" });
  scene.dispose();
  assert.equal(frames.length, 2);
  assert.equal(state.removed, 1);
  assert.equal(state.containers.size, 0);

  // Same first frame, three consumers. Keep the underlying map at native
  // resolution even when the preview is substantially smaller than the GIF.
  const repeat = harness(true, true);
  const reused = await repeat.create(camera);
  const image = { src: "flood-a" };
  const copies = [];
  const capture = { drawImage: (canvas, ...crop) => copies.push({ canvas, crop }) };
  await reused.draw(image, 4, capture, { ...rect, width: 160, height: 120 }, true);
  await reused.draw(image, 4, capture, rect, true);
  assert.equal(copies[0].canvas, copies[1].canvas);
  assert.deepEqual(copies[0].crop, [0, 0, 800, 600, 0, 0, 160, 120]);
  assert.deepEqual(copies[1].crop, [100, 0, 600, 600, 0, 0, 600, 600]);
  await reused.draw(image, 4, capture, rect);
  assert.equal(repeat.uploads, 1);
  assert.equal(copies[0].canvas.width, 1, "Release the cache as bulk rendering begins");
  await reused.draw(image, 5, capture, rect);
  assert.equal(repeat.uploads, 1);
  assert.equal(repeat.geometryUpdates, 1);
  assert.equal(repeat.maps[0].plane.altitudeMeters, 5 * 0.3048 * 4);
  await reused.draw({ src: "flood-b" }, 5, capture, rect, true);
  assert.equal(repeat.uploads, 2, "Different raster at the same stage requires an upload");
  reused.dispose();
  assert.equal(copies.at(-1).canvas.height, 1);

  // Moving the camera must invalidate the bitmap even when the selected
  // hour, flood texture and elevation remain identical.
  const nav = harness(true, true);
  const moving = await nav.create(camera);
  const renderer = nav.maps[0];
  await moving.draw(image, 4, capture, rect, true, true);
  const first = copies.at(-1).canvas;
  const overview = { ...camera, center: [-74.79, 39.01], zoom: 14, pitch: 52, bearing: -15 };
  await moving.draw(image, 4, capture, rect, true, true, overview);
  const changed = copies.at(-1).canvas;
  assert.notEqual(first, changed);
  assert.equal(first.width, 1);
  assert.deepEqual(renderer.pose, { center: overview.center, zoom: 14, pitch: 52, bearing: -15 });
  assert.equal(renderer.plane.useDepthTest, false);
  assert.equal(renderer.before, "nw-3d-buildings");
  await moving.draw(image, 4, capture, rect, true, false, overview);
  assert.equal(copies.at(-1).canvas, changed, "The file uses the selected camera");
  await moving.draw(image, 4, capture, rect, true, true, camera);
  assert.equal(renderer.plane.useDepthTest, true);
  assert.equal(renderer.before, "nw-2d-buildings");
  assert.equal(nav.uploads, 1, "Changing the viewpoint reuses the flood texture");
  assert.equal(nav.maps.length, 1);
  moving.dispose();
  assert.equal(nav.containers.size, 0);

  const small = harness(false);
  const scalable = await small.create({ ...camera, pixelRatio: 2 }, null, true);
  assert.equal(small.maps[0].options.pixelRatio, 1.5);
  await scalable.draw(image, 4, capture, rect, true, true);
  const thumbnail = copies.at(-1).canvas;
  await scalable.draw(image, 4, capture, rect, true);
  assert.equal(small.maps[0].options.pixelRatio, 2);
  assert.notEqual(thumbnail, copies.at(-1).canvas, "Never promote a preview bitmap into the final image");
  assert.equal(thumbnail.width, 1);
  scalable.dispose();

  const delayed = harness(false);
  delayed.pendingStyle = new Promise(() => {});
  const abort = new AbortController();
  const loading = delayed.create(camera, abort.signal);
  abort.abort();
  await assert.rejects(loading, { name: "AbortError" });
  assert.equal(delayed.maps.length, 0);

  const flat = harness(false);
  const from2D = await flat.create({ ...camera, pitch: 0 });
  assert.equal(flat.maps[0].options.pitch, 60);
  assert.equal(flat.maps[0].options.pixelRatio, 1);
  assert.equal(flat.maps[0].getLayer("nw-3d-buildings").layout.visibility, "visible");
  from2D.dispose();
  assert.equal(flat.containers.size, 0);
  const off = harness(true, false);
  const hidden = await off.create(camera);
  assert.equal(off.maps[0].getLayer("nw-3d-buildings").layout.visibility, "none");
  hidden.dispose();
  console.log("3D export camera, frame changes, cancellation and cleanup checks passed");
}
testExportScene().catch(error => { console.error(error); process.exitCode = 1; });
