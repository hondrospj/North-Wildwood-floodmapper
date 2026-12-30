// Installed in the production 3D module after the export area and preview
// controllers. Only the export preview moves. Once submitted, the palette
// and every downloaded frame use the same camera.
const exportCameraLimits = { minZoom: 11, maxZoom: MAP_MAX_ZOOM, minPitch: 15, maxPitch: 85 };

// Invert the centered crop used by copyExportMap, then intersect both pointer
// positions with the camera's ground plane. At a tilt, the same drag covers
// more ground near the top of the frame. The footer is outside this rectangle.
function panExportCamera(camera, rect, dx, dy, origin = [0.5, 0.5]) {
  const { width, height, zoom, pitch, bearing } = camera;
  const scale = Math.max(rect.width / width, rect.height / height);
  const angle = pitch * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const ground = (x, y) => {
    const u = (x - 0.5) * rect.width / scale;
    const v = (y - 0.5) * rect.height / scale;
    // MapLibre's default camera distance is 1.5 viewport heights. Limit
    // motion at the horizon where a ray can be parallel to the ground.
    const divisor = Math.max(0.2, cos + v * sin / (1.5 * height));
    return [u * cos / divisor, v / divisor];
  };
  const from = ground(...origin);
  const to = ground(origin[0] + dx, origin[1] + dy);
  const x = from[0] - to[0], y = from[1] - to[1];
  const heading = bearing * Math.PI / 180;
  const world = MAPLIBRE_TILE_SIZE * 2 ** zoom;
  const center = maplibregl.MercatorCoordinate.fromLngLat(camera.center);
  center.x += (x * Math.cos(heading) - y * Math.sin(heading)) / world;
  center.y += (x * Math.sin(heading) + y * Math.cos(heading)) / world;
  center.y = Math.max(0, Math.min(1, center.y));
  return center.toLngLat().wrap().toArray();
}

function installPerspectiveExport() {
  const byId = id => document.getElementById(id);
  const basic = byId("exportBasicFields");
  const modal = byId("downloadModal");
  if (!basic || !modal || byId("exportViewControl")) return;

  const group = document.createElement("div");
  group.id = "exportViewControl";
  group.className = "export-segmented";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Map perspective");
  group.innerHTML = '<button id="exportView2dBtn" type="button">2D Map</button>' +
    '<button id="exportView3dBtn" type="button">3D View</button>';
  basic.prepend(group);
  const style = document.createElement("style");
  style.textContent = `
    #downloadModal #exportViewControl {width:100%;grid-template-columns:1fr 1fr}
  `;
  document.head.appendChild(style);

  let camera = null;
  let initialCamera = null;
  let savedCamera = null;
  let scene = null;
  let frame = null;
  let chrome = null;
  const flat = {
    open: setDownloadModalOpen, busy: setDownloadBusy, extent: getDownloadExtentValue,
    aspect: getExportAspectConfig, name: getExportBaseName, prepare: prepareExportFrame,
    capture: captureExportCanvas, encode: addFastCompositeGifFrames
  };

  function releaseScene() {
    const active = scene;
    scene = frame = null;
    if (active) {
      clearTimeout(active.warmup);
      active.control.abort();
    }
    if (chrome) chrome.bitmap.width = chrome.bitmap.height = 1;
    chrome = null;
  }

  function ensureScene(active, preview = false) {
    if (active !== scene) throw makeExportCancelledError();
    if (!active.ready) active.ready = createExportScene(camera, active.control.signal, preview);
    return active.ready;
  }

  // Only a preview can use the already displayed pixels. Recheck after the
  // repaint because an animation, map resize or timeline change can race it.
  function matchesLiveView(image, stage) {
    if (typeof illustrateWindows !== "undefined" && illustrateWindows) return false;
    if (!glMap || !glStyleReady || !camera || !floodPlaneLayer?.visible ||
        !floodPlaneLayer.textureReady || glMap.isMoving() || !glMap.loaded() ||
        !glMap.areTilesLoaded() || !glMap.getTerrain() || floodPlaneLayer.gl?.isContextLost()) return false;
    // The offscreen export omits road highlights tied to the interactive frame.
    if (["nw-road-impacts", "nw-road-impacts-halo"].some(id =>
      glMap.getLayer(id) && glMap.getLayoutProperty(id, "visibility") !== "none")) return false;
    const center = glMap.getCenter(), canvas = glMap.getCanvas();
    return glMap.getPitch() === camera.pitch && glMap.getBearing() === camera.bearing &&
      glMap.getZoom() === camera.zoom && center.lng === camera.center[0] && center.lat === camera.center[1] &&
      canvas.clientWidth === camera.width && canvas.clientHeight === camera.height &&
      floodPlaneLayer.committedUrl === (image.currentSrc || image.src) &&
      floodPlaneLayer.altitudeMeters === stage * 0.3048 * TERRAIN_EXAGGERATION &&
      floodPlaneLayer.opacity === overlayOpacity;
  }

  function previewLiveView(active, image, stage, ctx, rect) {
    if (active !== scene || !matchesLiveView(image, stage)) return false;
    const live = glMap, signal = active.control.signal;
    return new Promise(resolve => {
      const timer = setTimeout(skip, 1200);
      function finish(success) {
        clearTimeout(timer);
        live.off("render", painted);
        signal.removeEventListener("abort", skip);
        resolve(success);
      }
      function skip() { finish(false); }
      function painted() {
        if (active !== scene || live !== glMap || !matchesLiveView(image, stage)) return skip();
        try { copyExportMap(live.getCanvas(), ctx, rect); }
        catch (_) { return skip(); }
        finish(true);
      }
      signal.addEventListener("abort", skip, { once: true });
      live.on("render", painted);
      live.triggerRepaint();
    });
  }

  function readCamera() {
    const live = glStyleReady && document.body.classList.contains("map-3d-ready") ? glMap : null;
    const center = (live || map).getCenter();
    const rect = (live ? live.getCanvas() : map.getContainer()).getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    return {
      center: [center.lng, center.lat], zoom: (live || map).getZoom(),
      pitch: live?.getPitch() > 10 ? live.getPitch() : THREE_D_PITCH,
      bearing: live?.getBearing() || 0, width, height,
      pixelRatio: Math.min(2, Math.max(1, 2160 / Math.max(width, height)))
    };
  }

  function setCamera(next) {
    camera = next;
    if (camera) savedCamera = camera;
    group.dataset.pose = camera ? JSON.stringify(camera) : "";
  }

  function chooseView(tilted) {
    releaseScene();
    if (tilted && !initialCamera) initialCamera = readCamera();
    setCamera(tilted ? savedCamera || initialCamera : null);
    modal.dataset.view = camera ? "3d" : "2d";
    for (const button of group.children) {
      const active = (button.id === "exportView3dBtn") === tilted;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    byId("exportPreviewCanvas").setAttribute("aria-label", tilted
      ? "3D export preview. Drag or use arrow keys to pan, plus and minus to zoom, Shift and arrows to rotate or tilt, Home to reset."
      : "Pan the export area with the arrow keys");
  }

  // A cached preview can outlive its WebGL scene. Keep only numeric camera
  // state in the preview and apply changes to the renderer on its next draw.
  window.FLOODMAPPER_EXPORT_PREVIEW.perspectiveView = config => {
    const rect = getExportFooterLayout(config.width, config.height).map;
    const { minZoom, maxZoom, minPitch, maxPitch } = exportCameraLimits;
    return { config, mapHeight: rect.height,
      get zoom() { return camera?.zoom; },
      get pitch() { return camera?.pitch; },
      ...exportCameraLimits,
      move(delta, dx, dy, { action, origin }) {
        if (!camera || exportInProgress || !isDownloadModalOpen()) return;
        const next = { ...camera };
        if (delta) next.zoom = Math.max(minZoom, Math.min(maxZoom, camera.zoom + delta));
        if (dx || dy) next.center = panExportCamera(camera, rect, dx, dy, origin);
        if (action === "left" || action === "right") {
          next.bearing = normalizeBearing(camera.bearing + (action === "left" ? -15 : 15) + 180) - 180;
        }
        if (action === "up" || action === "down") {
          next.pitch = Math.max(minPitch, Math.min(maxPitch, camera.pitch + (action === "up" ? 10 : -10)));
        }
        const target = action === "reset" ? initialCamera : next;
        if (JSON.stringify(target) === group.dataset.pose) return;
        setCamera(target);
        updateDownloadSummary();
      }
    };
  };

  byId("downloadResetBtn").addEventListener("click", () => {
    if (exportInProgress) return;
    savedCamera = initialCamera;
    if (camera) setCamera(initialCamera);
  }, true);

  group.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || exportInProgress || button.classList.contains("active")) return;
    chooseView(button.id === "exportView3dBtn");
    updateExportSegmentedUI();
    updateDownloadSummary();
  });
  chooseView(false);

  setDownloadModalOpen = function (open, options) {
    if (open && !isDownloadModalOpen() && !options?.preserveRange) {
      initialCamera = savedCamera = null;
      chooseView(Boolean(glMap && glStyleReady && glMap.getPitch() > 10));
    }
    const result = flat.open(open, options);
    // Download closes the dialog immediately before taking the busy lock.
    if (!open) queueMicrotask(() => {
      if (!exportInProgress && !isDownloadModalOpen()) releaseScene();
    });
    return result;
  };
  setDownloadBusy = function (busy, ...args) {
    try { return flat.busy(busy, ...args); }
    finally { if (!busy) releaseScene(); }
  };

  // The assembled preview cache includes the entire camera pose.
  getDownloadExtentValue = () => camera ? "perspective" : flat.extent();
  getExportBaseName = items => flat.name(items) + (camera ? "-3d" : "");
  getExportAspectConfig = function (aspect) {
    if (camera && (aspect || getDownloadAspectValue()) === "viewport") {
      return getExportViewportConfigForRatio(camera.width / camera.height, getExportViewportLongEdge());
    }
    return flat.aspect(aspect);
  };

  prepareExportFrame = async function (item, options = {}) {
    frame = null;
    if (!camera) return flat.prepare(item, options);
    const preview = Boolean(options.renderConfig);
    const config = options.renderConfig || getExportAspectConfig();
    const active = scene ||= { control: new AbortController() };
    const stage = getStageValue(item.entry);
    try {
      const canUseLive = preview && !active.ready && glMap && glStyleReady && glMap.getPitch() > 10;
      const [image] = await awaitRasterRequest(Promise.all([
        getExportFrameImage(item), canUseLive ? null : ensureScene(active, preview)
      ]));
      if (scene !== active) throw makeExportCancelledError();
      throwIfExportCancelled();
      // Only the palette pass or a preview needs to keep its uncropped map.
      const remember = preview || (options.isFirstFrame && getDownloadFormatValue() === "gif" && !active.palette);
      if (!preview) active.palette = true;
      frame = { image, stage, entry: item.entry, config, active, canUseLive, remember, preview };
    } catch (error) {
      if (scene === active) releaseScene();
      throw error;
    }
  };

  captureExportCanvas = async function (options) {
    if (!camera) return flat.capture(options);
    if (!frame) throw new Error("The 3D frame is not ready. Please try again.");
    const { image, stage, entry, config, active, canUseLive, remember, preview } = frame;
    frame = null;
    const { width, height } = config;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    try {
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Cannot create a 3D export image on this device.");
      const key = [width, height, currentOverlayMode, Boolean(entry.isDailyMaximum)].join("/");
      if (chrome?.key !== key) {
        if (chrome) chrome.bitmap.width = chrome.bitmap.height = 1;
        applyExportStageAspect(config.value, config);
        updateExportLegend(entry);
        const overlay = await captureExportChromeCanvas({ footerOnly: true });
        if (!overlay) throw new Error("Could not load the export legend.");
        if (active !== scene) {
          overlay.width = overlay.height = 1;
          throw makeExportCancelledError();
        }
        chrome = { key, bitmap: overlay };
      }
      throwIfExportCancelled();
      const rect = getExportFooterLayout(width, height).map;
      if (canUseLive && await previewLiveView(active, image, stage, ctx, rect)) {
        // Let the first preview paint before starting higher-resolution work.
        active.warmup = setTimeout(() => {
          if (scene !== active || active.ready) return;
          ensureScene(active).catch(() => { active.ready = null; });
        }, 100);
      } else {
        const view = await awaitRasterRequest(ensureScene(active, preview));
        await awaitRasterRequest(view.draw(image, stage, ctx, rect, remember, preview, camera));
      }
      if (active !== scene) throw makeExportCancelledError();
      throwIfExportCancelled();
      ctx.drawImage(chrome.bitmap, 0, height - chrome.bitmap.height);
      drawExportTimestampOnCanvas(ctx, canvas, entry);
      return canvas;
    } catch (error) {
      canvas.width = canvas.height = 1;
      if (active === scene) releaseScene();
      throw error;
    }
  };

  // A rectangular flood image cannot be pasted onto a tilted basemap.
  // Render the water at its own elevation for every GIF frame, as for PNG.
  addFastCompositeGifFrames = function (gif, items, start, end) {
    if (!camera) return flat.encode(gif, items, start, end);
    return withExportFrames(items, ({ canvas }) =>
      gif.addFrame(canvas, { delay: getGifFrameDelayMs() }), start, end);
  };
}

document.addEventListener("DOMContentLoaded", installPerspectiveExport, { once: true });
