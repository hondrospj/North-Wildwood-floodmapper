// The North Wildwood offscreen Leaflet map is already a stack of canvases
// and images. Copy those pixels, including the flood image's world-file
// transform, without cloning the page, decoding its tiles or re-laying it out.
(() => {
  "use strict";
  const fallback = captureExportCanvas;
  const originalEncoder = createStreamingGifEncoder;

  function paintPane(ctx, pane, origin) {
    for (const el of pane.querySelectorAll("canvas, img, svg, video")) {
      let opacity = 1;
      for (let p = el; p && p !== pane.parentElement; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.display === "none" || s.visibility !== "visible") { opacity = 0; break; }
        if (s.filter !== "none" || s.mixBlendMode !== "normal" || s.clipPath !== "none") return false;
        opacity *= Number(s.opacity);
      }
      if (!opacity) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom < origin.top || rect.top > origin.bottom ||
          rect.right < origin.left || rect.left > origin.right) continue;
      if (!(el instanceof HTMLCanvasElement || el instanceof HTMLImageElement && el.complete && el.naturalWidth)) return false;
      const css = getComputedStyle(el);
      const m = css.transform === "none" ? null : new DOMMatrixReadOnly(css.transform);
      if (m && !m.is2D) return false;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.imageSmoothingEnabled = css.imageRendering !== "pixelated";
      const x = rect.left - origin.left, y = rect.top - origin.top;
      if (m && (m.b || m.c || m.a < 0 || m.d < 0)) {
        // The bounding rectangle includes the transform origin and any pan
        // offsets on ancestors. Recover the transformed top-left corner.
        const w = parseFloat(css.width), h = parseFloat(css.height);
        if (Math.abs(Math.abs(m.a*w) + Math.abs(m.c*h) - rect.width) > 0.1 ||
            Math.abs(Math.abs(m.b*w) + Math.abs(m.d*h) - rect.height) > 0.1) return false;
        ctx.transform(m.a, m.b, m.c, m.d,
          x - Math.min(0,m.a*w) - Math.min(0,m.c*h),
          y - Math.min(0,m.b*w) - Math.min(0,m.d*h));
        ctx.drawImage(el, 0, 0, w, h);
      } else {
        ctx.drawImage(el, x, y, rect.width, rect.height);
      }
      ctx.restore();
    }
    return true;
  }

  function copyLeaflet(options) {
    const mapEl = exportMap.getContainer();
    const stage = document.getElementById("exportStageFrame");
    const mapRect = mapEl.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const panes = Array.from(exportMap.getPane("mapPane").children)
      .filter(pane => pane.children.length && !options.ignoreElements?.(pane))
      .sort((a, b) => Number(getComputedStyle(a).zIndex) - Number(getComputedStyle(b).zIndex));
    // The raster fallback and satellite layers use nested tile zoom levels
    // with their own stacking and clipping. Let the DOM path handle those.
    if (!mapRect.width || !mapRect.height || !panes.includes(exportMap.getPane("basemapColorPane")) ||
        !mapEl.querySelector(".leaflet-basemapColor-pane canvas") ||
        mapEl.querySelector(".leaflet-tile, .leaflet-marker-icon, svg, .leaflet-tooltip")) return null;
    const canvas = document.createElement("canvas");
    const scale = options.scale || 1;
    canvas.width = Math.round(frame.width * scale);
    canvas.height = Math.round(frame.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let ok = false;
    try {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.translate(mapRect.left - frame.left, mapRect.top - frame.top);
      ctx.beginPath();
      ctx.rect(0, 0, mapRect.width, mapRect.height);
      ctx.clip();
      ctx.fillStyle = getComputedStyle(mapEl).backgroundColor;
      ctx.fillRect(0, 0, mapRect.width, mapRect.height);
      for (const pane of panes) {
        if (!paintPane(ctx, pane, mapRect)) return null;
      }
      ctx.restore();
      ok = true;
      return canvas;
    } finally {
      if (!ok) canvas.width = canvas.height = 1;
    }
  }

  captureExportCanvas = async function (options = {}) {
    if (!exportMap || typeof DOMMatrixReadOnly !== "function") return fallback(options);
    if (!options.preparedRoadLabels) await waitForExportRoadLabelsReady();
    await waitForExportChromeReady();
    throwIfExportCancelled();
    try {
      const canvas = copyLeaflet({
        scale: Math.min(options.scale || 1, getExportCaptureScale()),
        ignoreElements: pane => options.omitRoadLabels && pane === exportMap.getPane("roadsPane")
      });
      if (canvas) return canvas;
    } catch (error) {
      if (isExportCancelledError(error)) throw error;
      console.warn("Using the standard map capture for this layout.", error);
    }
    return fallback({...options, preparedRoadLabels: true});
  };

  // Only the discarded color-training pass is sampled. All encoded frames
  // keep their original resolution, worker, delay and shared color table.
  createStreamingGifEncoder = function (options, count) {
    const ratio = 640 / Math.max(options.width, options.height);
    if (options.globalPalette !== true || count !== 1 || ratio >= 1) return originalEncoder(options, count);
    const width = Math.round(options.width * ratio), height = Math.round(options.height * ratio);
    const encoder = originalEncoder({...options, width, height}, count);
    const train = encoder.addFrame;
    encoder.addFrame = async (canvas, settings) => {
      const sample = document.createElement("canvas");
      sample.width = width;
      sample.height = height;
      try {
        const ctx = sample.getContext("2d", {willReadFrequently:true});
        // Sample actual pixels to keep thin lines and the exact key colors.
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(canvas, 0, 0, width, height);
        return await train(sample, settings);
      } finally { sample.width = sample.height = 1; }
    };
    return encoder;
  };
})();
