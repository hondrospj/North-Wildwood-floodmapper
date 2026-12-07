const TILE_SIZE = 512;
const MINOR_NAVD88 = 3.25;
const DISPLAY_NATIVE_ZOOM = 20;
const MAX_CACHED_TILES = 24;
const TERRAIN_VALUE_OFFSET = 301;
const DEPTH_BREAKS = [0.10, 0.25, 0.50, 1.00, 1.50, 2, 2.5, 3, 4, 5];
const PALETTE = [
  [125, 249, 255], [93, 231, 255], [56, 211, 255], [24, 206, 235],
  [17, 107, 229], [21, 107, 224], [26, 76, 214], [26, 48, 163],
  [13, 27, 101], [11, 30, 91], [5, 14, 51]
];
const UNCERTAIN = [99, 212, 113];
const status = document.getElementById("status");
const slider = document.getElementById("stage");
const stageValue = document.getElementById("stageValue");
const nativeZoom = document.getElementById("nativeZoom");

const map = L.map("map", { zoomControl: false, maxZoom: 23 }).setView([39.006, -74.798], 15);
L.control.zoom({ position: "topright" }).addTo(map);
const floodPane = map.createPane("halfFootFlood");
floodPane.style.zIndex = "410";
floodPane.style.opacity = "0.83";
floodPane.style.pointerEvents = "none";
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
  maxNativeZoom: 19,
  maxZoom: 23,
  attribution: "Basemap © Esri, TomTom, Garmin, FAO, NOAA, USGS, OpenStreetMap contributors"
}).addTo(map);

const statePlane = proj4("EPSG:4326",
  "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.5 +k=0.9999 +x_0=150000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=us-ft +no_defs");
const sourceCache = new Map();
let activeFrame = { layers: null, urls: [], stage: null };
let manifest;
let generation = 0;
let clickGeneration = 0;
let animationFrame = 0;

const webpWorker = new Worker(new URL("./encode-webp.js", import.meta.url), { type: "module" });
const encodingJobs = new Map();
let encodingId = 0;
let encodingFailure = null;

webpWorker.addEventListener("message", ({ data: { id, blob, error } }) => {
  const job = encodingJobs.get(id);
  encodingJobs.delete(id);
  if (!job) return;
  if (error) job.reject(Error(error));
  else job.resolve(blob);
});
webpWorker.addEventListener("error", () => {
  encodingFailure = Error("The WebP encoder could not load.");
  for (const job of encodingJobs.values()) job.reject(encodingFailure);
  encodingJobs.clear();
});

function encodeWebP({ width, height, data }) {
  if (encodingFailure) return Promise.reject(encodingFailure);
  const id = ++encodingId;
  return new Promise((resolve, reject) => {
    encodingJobs.set(id, { resolve, reject });
    webpWorker.postMessage({ id, width, height, data: data.buffer }, [data.buffer]);
  });
}

const AlignedImage = L.ImageOverlay.extend({
  initialize(url, corners) {
    this.tileCorners = corners;
    L.ImageOverlay.prototype.initialize.call(this, url, L.latLngBounds(corners), {
      className: "half-foot-tile", interactive: false, pane: "halfFootFlood"
    });
  },

  _reset() {
    const origin = this._map.getPixelOrigin();
    this.positionImage(this.tileCorners.map(point => this._map.project(point).subtract(origin)));
  },

  _animateZoom(event) {
    this.positionImage(this.tileCorners.map(point => this._map._latLngToNewLayerPoint(point, event.zoom, event.center)));
  },

  positionImage([topLeft, topRight, , bottomLeft]) {
    const image = this._image;
    image.width = TILE_SIZE;
    image.height = TILE_SIZE;
    image.style.transformOrigin = "0 0";
    // Cover fractional screen-pixel seams without applying opacity twice where tiles meet.
    const x = topRight.subtract(topLeft);
    const y = bottomLeft.subtract(topLeft);
    const across = x.multiplyBy((1 + 0.5 / Math.hypot(x.x, x.y)) / TILE_SIZE);
    const down = y.multiplyBy((1 + 0.5 / Math.hypot(y.x, y.y)) / TILE_SIZE);
    image.style.transform = `matrix(${[across.x, across.y, down.x, down.y, topLeft.x, topLeft.y].join(",")})`;
  }
});

function mapCoordinates(x, y) {
  const [east, north] = manifest.origin;
  const [lon, lat] = statePlane.inverse([east + x * manifest.cellSizeFt, north - y * manifest.cellSizeFt]);
  return L.latLng(lat, lon);
}

function gridCoordinates({ lat, lng }) {
  const [x, y] = statePlane.forward([lng, lat]);
  const [east, north] = manifest.origin;
  return [(x - east) / manifest.cellSizeFt, (north - y) / manifest.cellSizeFt];
}

function visibleTiles(scale) {
  const bounds = map.getBounds();
  const grid = [bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthEast(), bounds.getSouthWest()]
    .map(gridCoordinates);
  const step = TILE_SIZE * scale;
  const level = manifest.levels[scale];
  const xs = grid.map(point => point[0]);
  const ys = grid.map(point => point[1]);
  const startX = Math.max(0, Math.floor(Math.min(...xs) / step));
  const startY = Math.max(0, Math.floor(Math.min(...ys) / step));
  const endX = Math.min(level.columns - 1, Math.floor(Math.max(...xs) / step));
  const endY = Math.min(level.rows - 1, Math.floor(Math.max(...ys) / step));
  const tiles = [];
  for (let row = startY; row <= endY; row++) {
    for (let col = startX; col <= endX; col++) {
      const name = level.tiles[row * level.columns + col];
      if (!name) continue;
      const x = col * step;
      const y = row * step;
      tiles.push({ name, corners: [mapCoordinates(x, y), mapCoordinates(x + step, y),
        mapCoordinates(x + step, y + step), mapCoordinates(x, y + step)] });
    }
  }
  return tiles;
}

function levelForZoom(zoom) {
  return Math.min(16, 2 ** Math.max(0, DISPLAY_NATIVE_ZOOM - zoom));
}

function readTile(name) {
  if (sourceCache.has(name)) {
    const stored = sourceCache.get(name);
    sourceCache.delete(name);
    sourceCache.set(name, stored);
    return stored;
  }
  const task = (async () => {
    const response = await fetch(`./data/tiles/${name}.webp`);
    if (!response.ok) throw Error("A terrain tile could not load.");
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
    try {
      if (bitmap.width !== TILE_SIZE || bitmap.height !== TILE_SIZE) throw Error("Invalid terrain tile size.");
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = TILE_SIZE;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
      return pixels;
    } finally {
      bitmap.close();
    }
  })().catch(error => {
    if (sourceCache.get(name) === task) sourceCache.delete(name);
    throw error;
  });
  sourceCache.set(name, task);
  if (sourceCache.size > MAX_CACHED_TILES) sourceCache.delete(sourceCache.keys().next().value);
  return task;
}

function modelCell(pixels, offset) {
  const word = pixels[offset] | (pixels[offset + 1] << 8) | (pixels[offset + 2] << 16);
  const groundCode = word & 1023;
  if (!groundCode) return null;
  const connection = (word >> 10) & 1023;
  return {
    ground: (groundCode - TERRAIN_VALUE_OFFSET) / 10,
    activation: connection ? (connection - TERRAIN_VALUE_OFFSET) / 10 : Infinity
  };
}

async function displayTile({ name, corners }, stage, owner) {
  const terrain = await readTile(name);
  if (owner !== generation) return null;
  const image = new ImageData(TILE_SIZE, TILE_SIZE);
  let active = false;
  for (let offset = 0; offset < terrain.length; offset += 4) {
    const word = terrain[offset] | (terrain[offset + 1] << 8) | (terrain[offset + 2] << 16);
    const groundCode = word & 1023;
    if (!groundCode) continue;
    const connection = (word >> 10) & 1023;
    const ground = (groundCode - TERRAIN_VALUE_OFFSET) / 10;
    const depth = stage - ground;
    const wet = connection && connection <= Math.round(stage * 10) + TERRAIN_VALUE_OFFSET && depth > 0;
    let color;
    if (wet) {
      let band = 0;
      while (band < DEPTH_BREAKS.length && depth >= DEPTH_BREAKS[band]) band++;
      color = PALETTE[band];
    } else if (depth >= 0.005 && stage >= MINOR_NAVD88) color = UNCERTAIN;
    else continue;
    active = true;
    image.data.set(color, offset);
    image.data[offset + 3] = 255;
  }
  if (!active) return null;
  const blob = await encodeWebP(image);
  if (owner !== generation) return null;
  if (blob?.type !== "image/webp") throw Error("WebP output is unavailable in this browser.");
  const url = URL.createObjectURL(blob);
  const element = new Image();
  element.src = url;
  try {
    await element.decode();
    if (owner === generation) return { url, element, corners };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  URL.revokeObjectURL(url);
  return null;
}

function releaseFrame(frame) {
  if (frame.layers) frame.layers.remove();
  frame.urls.forEach(url => URL.revokeObjectURL(url));
}

async function paint(owner) {
  const stage = slider.valueAsNumber;
  const scale = levelForZoom(map.getZoom());
  nativeZoom.hidden = scale === 1;
  const tilesInView = visibleTiles(scale);
  const frameKey = JSON.stringify([stage, scale, ...tilesInView.map(tile => [tile.name, tile.corners[0]])]);
  const readyMessage = scale === 1 ? "Native 0.5-ft cells · WebP"
    : `${scale / 2}-ft overview · Zoom in for 0.5-ft cells`;
  if (frameKey === activeFrame.key) {
    status.textContent = readyMessage;
    return;
  }
  status.textContent = "Rendering WebP flood tiles…";
  const results = await Promise.allSettled(tilesInView.map(tile => displayTile(tile, stage, owner)));
  const tiles = results.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []);
  const urls = tiles.map(tile => tile.url);
  const failure = results.find(result => result.status === "rejected");
  if (owner !== generation || failure) {
    urls.forEach(url => URL.revokeObjectURL(url));
    if (owner === generation && failure) status.textContent = failure.reason.message;
    return;
  }
  const layers = L.layerGroup(tiles.map(({ element, corners }) => new AlignedImage(element, corners)));
  layers.addTo(map);
  releaseFrame(activeFrame);
  activeFrame = { layers, urls, stage, key: frameKey };
  document.getElementById("map").dataset.cellSizeFt = String(scale / 2);
  document.getElementById("map").dataset.stage = String(stage);
  status.textContent = readyMessage;
}

function refresh() {
  generation++;
  if (animationFrame) return;
  animationFrame = requestAnimationFrame(() => {
    animationFrame = 0;
    paint(generation).catch(error => { status.textContent = error.message; });
  });
}

async function showDepth(event) {
  const owner = ++clickGeneration;
  const stage = activeFrame.stage;
  if (stage === null) return;
  const [x, y] = gridCoordinates(event.latlng).map(Math.floor);
  if (x < 0 || y < 0 || x >= manifest.size[0] || y >= manifest.size[1]) return;
  const level = manifest.levels[1];
  const name = level.tiles[Math.floor(y / TILE_SIZE) * level.columns + Math.floor(x / TILE_SIZE)];
  const popup = L.popup().setLatLng(event.latlng).setContent("Checking the half-foot cell…").openOn(map);
  try {
    const pixels = name ? await readTile(name) : null;
    if (owner !== clickGeneration) return;
    const offset = 4 * ((y % TILE_SIZE) * TILE_SIZE + x % TILE_SIZE);
    const cell = pixels ? modelCell(pixels, offset) : null;
    if (!cell) {
      popup.setContent("Terrain is unavailable here.");
      return;
    }
    const depth = Math.max(0, stage - cell.ground);
    const message = stage >= cell.activation && depth > 0
      ? `Connected water · ${depth.toFixed(1)} ft modeled depth`
      : depth > 0 ? "Low ground without a modeled source connection" : "Dry at this tide level";
    const content = document.createElement("div");
    const reading = document.createElement("strong");
    reading.textContent = message;
    content.append(reading, document.createElement("br"),
      `Ground elevation ${cell.ground.toFixed(1)} ft NAVD88 · 0.5-ft cell`);
    popup.setContent(content);
  } catch {
    if (owner === clickGeneration) popup.setContent("The elevation tile could not load.");
  }
}

async function open() {
  const response = await fetch("./data/manifest.json");
  if (!response.ok) throw Error("The half-foot terrain dataset is unavailable.");
  manifest = await response.json();
  if (manifest.schema !== "north-wildwood-half-foot-webp-v1" ||
      manifest.tileSize !== TILE_SIZE || manifest.cellSizeFt !== 0.5) throw Error("Invalid half-foot terrain dataset.");
  if (manifest.origin?.length !== 2 || !manifest.origin.every(Number.isFinite)) {
    throw Error("Invalid half-foot terrain origin.");
  }
  map.setMaxBounds(L.latLngBounds(manifest.corners).pad(1));
  refresh();
  slider.addEventListener("input", () => {
    stageValue.textContent = `${slider.valueAsNumber.toFixed(2)} ft NAVD88`;
    clickGeneration++;
    map.closePopup();
    refresh();
  });
  nativeZoom.addEventListener("click", () => map.setZoom(DISPLAY_NATIVE_ZOOM));
  map.on("moveend zoomend resize", refresh);
  map.on("click", showDepth);
}

open().catch(error => { status.textContent = error.message; });
