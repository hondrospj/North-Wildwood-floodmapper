// Exercise the standalone camera and flood-frame contract without WebGL or network access.
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const source = readFileSync(join(__dirname, "export-scene.js"), "utf8");

function harness(live, preference = null) {
  const state = { containers: new Set(), maps: [], removed: 0 };
  class ExportMap extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      state.maps.push(this);
      setImmediate(() => this.emit("load"));
    }
    getStyle() { return this.options.style; }
    getTerrain() { return this.getStyle().terrain; }
    getLayer(id) { return this.getStyle().layers.find(layer => layer.id === id); }
    addLayer(plane, before) { this.plane = plane; this.before = before; }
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
      createElement: () => ({ style: {}, setAttribute() {}, remove() { state.containers.delete(this); } })
    },
    glStyleReady: live, glMap: live ? { getPitch: () => 62, getStyle: () => ({
      sources: { "nw-flood-drape-source": {} },
      layers: [{ id: "nw-flood-drape", source: "nw-flood-drape-source" },
        { id: "nw-3d-buildings" }, { id: "nw-2d-buildings" }]
    }) } : null,
    maplibregl: { Map: ExportMap }, loadMapLibreRuntime: async () => {},
    load3dStyle: async () => ({ sources: {}, layers: [] }), cloneJson: structuredClone,
    loadBuildingData: async () => ({ features: [] }), boundaryGeoJson: () => null,
    buildingVisibilityPreference: preference, layerVisible: id => id === "buildingsToggle" && preference === true,
    visibility: show => show ? "visible" : "none", overlayOpacity: 0.8, activeFloodCoordinates: () => [[0,1],[1,1],[1,0],[0,0]],
    TERRAIN_EXAGGERATION: 4, THREE_D_PITCH: 60, MAP_MAX_ZOOM: 22, FLOOD_DEPTH_DETAIL_MIN_ZOOM: 15.25,
    TERRAIN_TILEJSON_URL: "terrain.json", makeExportCancelledError: () => new DOMException("Cancelled", "AbortError"),
    createFlatFloodPlane: options => ({
      ...options, textureReady: true, committedUrl: options.url, whenReady: async () => true,
      loadTexture(url) { this.committedUrl = url; this.altitudeMeters = this.pendingFrame.altitudeMeters; }
    })
  };
  state.create = new Function(...Object.keys(env), source + "\nreturn createExportScene;")(...Object.values(env));
  return state;
}

async function testExportScene() {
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
