// Use the same native-canvas key for stills, the first palette sample, GIFs
// and previews. Keep all drawing below the map's original geographic bounds.
(() => {
  "use strict";
  const ink = "#101826", white = "#f5f9ff", muted = "#cedbed";
  let font;
  const byId = id => document.getElementById(id);
  const oldLabel = updateExportTimestampLabel;
  const flatCapture = captureExportCanvas;
  let flatEntry, wordmark;

  // The supplied mark has two inks on white. Recover coverage from
  // the flat background once, then reverse the lettering for the navy band.
  function logo() {
    if (wordmark) return wordmark;
    const img = byId("exportPartnerLogo");
    if (!img?.naturalWidth) return null;
    const mark = document.createElement("canvas");
    mark.width = img.naturalWidth;
    mark.height = img.naturalHeight;
    // Reading a GPU-backed canvas would stall behind the entire map draw.
    // Convert the logo on the CPU just once, even for a long animation.
    const ctx = mark.getContext("2d", {willReadFrequently: true});
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, mark.width, mark.height);
    const rgba = pixels.data;
    let x0 = mark.width, y0 = mark.height, x1 = 0, y1 = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i], g = rgba[i+1];
      const accent = g - r > 16;
      const a = rgba[i+3] / 255 * Math.max(0, Math.min(1, (247 - r) / (accent ? 173 : 200)));
      rgba[i] = accent ? 115 : 248;
      rgba[i+1] = accent ? 210 : 251;
      rgba[i+2] = 255;
      rgba[i+3] = Math.round(255 * a);
      if (a < 0.4) continue;
      const x = (i / 4) % mark.width, y = Math.floor(i / 4 / mark.width);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 <= x0 || y1 <= y0) return null;
    ctx.putImageData(pixels, 0, 0);
    wordmark = { mark, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    return wordmark;
  }

  // Measure in the selected face. Reduce font size uniformly for long
  // historical labels, never distort the glyphs with fillText's maxWidth.
  function text(ctx, value, x, y, max, size, weight, color, align = "left") {
    ctx.font = weight + " " + size + "px " + font;
    const width = ctx.measureText(value).width;
    if (width > max) ctx.font = weight + " " + (size * max / width) + "px " + font;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function timeLabel(entry) {
    if ((entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) || entry?.returnIntervalYears) {
      return getExportFrameDateTimeText(entry);
    }
    if (entry?.topTideDateOnly) return formatTopTideDateLabelFromEntry(entry);
    const parts = getNyParts(getEntryESTDate(entry));
    if (!parts) return getExportFrameDateTimeText(entry);
    const month = MONTH_NAMES[Number(parts.month) - 1].slice(0, 3);
    const date = month + " " + Number(parts.day) + ", " + parts.year;
    const time = parts.hour + ":" + parts.minute + " " + parts.dayPeriod + " " + (parts.timeZoneName || "ET");
    return date + "   ·   " + time + (entry.isDailyMaximum ? "   ·   Daily Max" : "");
  }

  function legend(ctx, x, y, w, h, inline) {
    const depth = currentOverlayMode === "depth";
    const uncertain = !depth || !physicsForecastApplies();
    const title = depth ? "Flood Depth" : "Flood Stage";
    const label = inline ? 15 : Math.min(14, h * 0.234);
    const heading = inline ? 17.5 : Math.min(15.5, h * 0.27);
    const band = inline ? 12 : Math.min(13, h * 0.20);
    const titleY = inline ? y : y - h * 0.282;
    text(ctx, title, x, titleY, inline ? 100 : w * 0.49, heading, 750, white);
    if (uncertain) {
      const start = inline ? x + 113 : x + w * 0.55;
      const side = label * 0.85;
      ctx.fillStyle = "#63d471";
      ctx.fillRect(start, titleY - side / 2, side, side);
      text(ctx, "Uncertain", start + side + 5, titleY, inline ? 76 : w * 0.45 - side - 5, label, 600, white);
    }
    if (inline) { x += 218; w -= 218; }
    const barY = inline ? y : y + h * 0.035;
    const labelsY = inline ? y : y + h * 0.305;
    if (depth) {
      text(ctx, "Shallow", x, labelsY, 66, label, 600, white);
      text(ctx, "Deep", x + w, labelsY, 55, label, 600, white, "right");
      if (inline) { x += 69; w -= 119; }
      // Only the continuous depth scale uses a gradient. Match the map key.
      const ramp = ctx.createLinearGradient(x, 0, x + w, 0);
      const stops = uncertain
        ? [[0,"#18c8ff"], [16/82,"#00a6f2"], [32/82,"#1479df"], [49/82,"#1852bd"], [65/82,"#132f7d"], [1,"#041536"]]
        : [[0,"#7df9ff"], [.22,"#38d3ff"], [.43,"#168ceb"], [.62,"#1853c6"], [.8,"#132f84"], [1,"#050e33"]];
      for (const [offset, color] of stops) ramp.addColorStop(offset, color);
      ctx.beginPath();
      ctx.roundRect(x, barY - band / 2, w, band, band / 2);
      ctx.fillStyle = ramp;
      ctx.fill();
      ctx.strokeStyle = "#8b9fb6";
      ctx.lineWidth = .8;
      ctx.stroke();
    } else {
      const names = ["Minor", "Moderate", "Major"];
      const colors = ["#f4a742", "#e74c3c", "#7d3c98"];
      for (let i = 0; i < 3; i++) {
        const start = x + w / 3 * i;
        ctx.fillStyle = colors[i];
        ctx.fillRect(start, barY - band / 2, inline ? band : w / 3 - 2, band);
        text(ctx, names[i], start + (inline ? band + 6 : w / 6 - 1), labelsY,
          w / 3 - (inline ? band + 10 : 0), label, 600, white, inline ? "left" : "center");
      }
    }
  }

  // Keep the reading in the same position as the animation advances.
  // Render the source value verbatim, including non-numeric and alternate datums.
  function reading(ctx, entry, pad, width, top, stack) {
    const town = decodeHtmlText(TOWN_CONFIG.site.name);
    const level = getExportFrameWaterLevelText(entry);
    const first = top * .325, second = top * .715;
    const badge = stack ? 150 : 114;
    const x = pad + width - badge;
    const height = Math.min(top * .42, stack ? 37 : 33);
    const size = Math.min(top * .34, stack ? 29 : 20);
    text(ctx, town, pad, first, width - badge - 10, size, 850, white);

    ctx.beginPath();
    ctx.roundRect(x, first - height / 2, badge, height, height / 2);
    ctx.fillStyle = "#233858";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#638bb6";
    ctx.stroke();
    const parts = /^([+−-]?\d+(?:\.\d+)?) (.+)$/.exec(level);
    const mid = x + badge / 2;
    if (parts) {
      const value = Math.min(height * .64, stack ? 24 : 19);
      const unit = Math.min(height * .47, stack ? 17 : 14);
      ctx.font = "800 " + value + "px " + font;
      const numberWidth = ctx.measureText(parts[1]).width;
      ctx.font = "650 " + unit + "px " + font;
      const unitsWidth = ctx.measureText(parts[2]).width;
      const fit = Math.min(1, (badge - 16) / (numberWidth + 5 + unitsWidth));
      const start = mid - (numberWidth + 5 + unitsWidth) * fit / 2;
      text(ctx, parts[1], start, first, numberWidth * fit, value, 800, white);
      text(ctx, parts[2], start + (numberWidth + 5) * fit, first + (value - unit) * .3,
        unitsWidth * fit, unit, 650, "#d1e6ff");
    } else {
      text(ctx, level, mid, first, badge - 16, height * .48, 700, white, "center");
    }
    text(ctx, timeLabel(entry), pad, second, width, Math.min(top * .255, stack ? 23 : 17.5), 600, muted);
  }

  function paint(ctx, width, height, entry, footerOnly, fixed) {
    // Resolve once on export, after the shared mapper theme has loaded.
    font ||= getComputedStyle(document.documentElement).getPropertyValue("--nww-ui-font-family").trim()
      || 'Inter, system-ui, "Segoe UI", sans-serif';
    const layout = getExportFooterLayout(width, height);
    // Work in a common 600-unit-wide space so thumbnail, PNG and GIF
    // framing agree even on screens with a different device pixel ratio.
    const scale = width / 600;
    const h = layout.footerHeight / scale;
    const stack = h > 113;
    const pad = stack ? 18 : 15;
    const top = stack ? h * .64 : h;
    ctx.save();
    try {
      // DOM capture can leave an offscreen page translation on the context.
      // Footer geometry is always expressed in the output bitmap's pixels.
      ctx.resetTransform();
      ctx.translate(0, footerOnly ? 0 : layout.map.height);
      ctx.scale(scale, scale);
      if (fixed) {
        ctx.fillStyle = ink;
        ctx.fillRect(0, 0, 600, h);
        const brand = logo();
        if (brand) {
          const w = Math.min(stack ? 100 : 74, top * 1.36);
          const logoHeight = w * brand.h / brand.w;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(brand.mark, brand.x0, brand.y0, brand.w, brand.h,
            600 - pad - w, (top - logoHeight) / 2, w, logoHeight);
        } else {
          text(ctx, "ShorelySafe", 600 - pad, top / 2, 78, 14, 750, white, "right");
        }
        if (stack) {
          ctx.fillStyle = "#3c4c62";
          ctx.fillRect(pad, top, 600 - 2 * pad, 1);
          legend(ctx, pad, top + (h - top) / 2, 600 - 2 * pad, h - top, true);
        } else {
          ctx.fillStyle = "#3c4c62";
          ctx.fillRect(302, top * .17, 1, top * .66);
          legend(ctx, 315, top / 2, 184, top * .86, false);
        }
      }
      if (entry) reading(ctx, entry, pad, stack ? 398 : 273, top, stack);
    } finally { ctx.restore(); }
  }

  // Paint after either 2D renderer. The fast GIF path intentionally
  // captures its base without a timestamp, then draws each one below.
  updateExportTimestampLabel = function (entry, ...args) {
    flatEntry = entry;
    return oldLabel(entry, ...args);
  };
  captureExportCanvas = async function (...args) {
    const entry = flatEntry;
    const canvas = await flatCapture(...args);
    if (byId("exportTimestampLabel").style.visibility !== "hidden") {
      paint(canvas.getContext("2d"), canvas.width, canvas.height, entry, false, true);
    }
    return canvas;
  };
  captureExportChromeCanvas = async function ({footerOnly = false} = {}) {
    await waitForExportChromeReady();
    throwIfExportCancelled();
    const stage = byId("exportStageFrame");
    const width = parseInt(stage.style.width, 10), height = parseInt(stage.style.height, 10);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = footerOnly ? getExportFooterLayout(width, height).footerHeight : height;
    paint(canvas.getContext("2d"), width, height, null, footerOnly, true);
    return canvas;
  };
  drawExportTimestampOnCanvas = function (ctx, canvas, entry) {
    paint(ctx, canvas.width, canvas.height, entry, false, false);
  };
})();
