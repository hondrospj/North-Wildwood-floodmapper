// Exercise the standalone camera and flood-frame contract without WebGL or network access.
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const source = readFileSync(join(__dirname, "export-scene.js"), "utf8");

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
      sources: { "nw-flood-drape-source": {} },
      layers: [{ id: "nw-flood-drape", source: "nw-flood-drape-source" },
        { id: "nw-3d-buildings" }, { id: "nw-2d-buildings" }]
    }) } : null,
    maplibregl: { Map: ExportMap }, loadMapLibreRuntime: async () => {},
    load3dStyle: async () => state.pendingStyle || ({ sources: {}, layers: [] }),
    loadBuildingData: async () => ({ features: [] }), boundaryGeoJson: () => null,
    buildingVisibilityPreference: preference, layerVisible: id => id === "buildingsToggle" && preference === true,
    visibility: show => show ? "visible" : "none", overlayOpacity: 0.8, activeFloodCoordinates: () => [[0,1],[1,1],[1,0],[0,0]],
    TERRAIN_EXAGGERATION: 4, THREE_D_PITCH: 60, MAP_MAX_ZOOM: 22, FLOOD_DEPTH_DETAIL_MIN_ZOOM: 15.25,
    TERRAIN_TILEJSON_URL: "terrain.json", makeExportCancelledError: () => new DOMException("Cancelled", "AbortError"),
    createFlatFloodPlane: options => ({
      ...options, textureReady: true, committedUrl: options.url, whenReady: async () => true,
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
