// A forecast for one ground cell, independent of the frame being viewed.
(() => {
  "use strict";
  const tickDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const tickTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

  function writeReading(host, row) {
    const depth = Number.isFinite(row.depth) ? formatWaterDepth(row.depth) : "Unavailable";
    host.querySelector("strong").textContent = depth;
    const stamp = host.closest("dialog").querySelector("header time");
    stamp.dateTime = new Date(row.time).toISOString();
    const label = formatFixedESTFromUtc(stamp.dateTime);
    const [date, clock] = label.split(/ (?=\d{1,2}:)/);
    stamp.textContent = date;
    if (clock) {
      const timeOfDay = document.createElement("span");
      timeOfDay.textContent = clock;
      stamp.append(" ", timeOfDay);
    }
    return label + ", " + depth;
  }

  // Shape-preserving cubic Hermite interpolation (PCHIP) on one uninterrupted run.
  function depthCurvePath(run, x, y) {
    const point = row => `${x(row.time)} ${y(row.depth)}`;
    const commands = ["M" + point(run[0])];
    if (run.length === 1) return commands[0];
    if (run.length === 2) return commands[0] + " L" + point(run[1]);

    const spans = [], slopes = [], tangents = [];
    for (let i = 1; i < run.length; i++) {
      const span = run[i].time - run[i - 1].time;
      spans.push(span);
      slopes.push((run[i].depth - run[i - 1].depth) / span);
    }
    function endTangent(span, nextSpan, slope, nextSlope) {
      const tangent = ((2 * span + nextSpan) * slope - span * nextSlope) / (span + nextSpan);
      if (Math.sign(tangent) !== Math.sign(slope)) return 0;
      if (Math.sign(slope) !== Math.sign(nextSlope) && Math.abs(tangent) > 3 * Math.abs(slope)) return 3 * slope;
      return tangent;
    }
    const last = slopes.length - 1;
    tangents.push(endTangent(spans[0], spans[1], slopes[0], slopes[1]));
    for (let i = 1; i <= last; i++) {
      const before = slopes[i - 1], after = slopes[i];
      // Horizontal tangents keep crests, troughs and flat dry intervals at the sampled depth.
      if (before === 0 || after === 0 || Math.sign(before) !== Math.sign(after)) {
        tangents.push(0);
      } else {
        const w1 = 2 * spans[i] + spans[i - 1], w2 = spans[i] + 2 * spans[i - 1];
        tangents.push((w1 + w2) / (w1 / before + w2 / after));
      }
    }
    tangents.push(endTangent(spans[last], spans[last - 1], slopes[last], slopes[last - 1]));
    for (let i = 0; i <= last; i++) {
      const a = run[i], b = run[i + 1], third = spans[i] / 3;
      const x1 = x(a.time) + (x(b.time) - x(a.time)) / 3;
      const x2 = x(b.time) - (x(b.time) - x(a.time)) / 3;
      commands.push(`C${x1} ${y(a.depth + third * tangents[i])} ${x2} ${y(b.depth - third * tangents[i + 1])} ${point(b)}`);
    }
    return commands.join(" ");
  }

  function plotPointDepths(host, rows, selectedTime) {
    const valid = rows.filter(row => Number.isFinite(row.depth));
    if (!valid.length) {
      host.textContent = "No depth estimate at this point.";
      return;
    }
    const reading = '<div class="point-forecast-reading"><strong></strong></div>';
    if (valid.length === 1) {
      host.innerHTML = reading;
      writeReading(host, valid[0]);
      return;
    }
    const width = Math.max(240, Math.min(620, Math.round(host.clientWidth) || 430));
    const shortLandscape = window.matchMedia("(max-height: 460px) and (orientation: landscape)").matches;
    const height = shortLandscape
      ? Math.max(86, Math.min(146, Math.round(window.innerHeight * .36)))
      : width < 400 ? 178 : 198;
    const left = 50, right = width - 10, bottom = height - 29;
    const top = Math.max(0.5, Math.ceil(Math.max(...valid.map(row => row.depth)) * 2) / 2);
    const start = rows[0].time, end = rows[rows.length - 1].time;
    const x = time => left + (time - start) / Math.max(1, end - start) * (right - left);
    const y = depth => bottom - (bottom - 12) * depth / top;
    const runs = [];
    let run = [];
    for (const row of rows) {
      if (!Number.isFinite(row.depth)) {
        run = [];
        continue;
      }
      const previous = run[run.length - 1];
      if (!previous || row.time <= previous.time || row.time - previous.time > 15 * 60000) {
        run = [];
        runs.push(run);
      }
      run.push(row);
    }
    const path = runs.map(segment => depthCurvePath(segment, x, y)).join(" ");
    const singletons = runs.filter(segment => segment.length === 1).map(segment => segment[0]);
    const tick = time => (end - start < 86400000 ? tickTime : tickDate).format(time);
    host.innerHTML = `${reading}
      <div class="point-forecast-plot" style="--plot-left:${100*left/width}%;--plot-width:${100*(right-left)/width}%">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Estimated street-level water depth in feet over time, Eastern time">
        ${[0,top/2,top].map(depth => `<line x1="${left}" x2="${right}" y1="${y(depth)}" y2="${y(depth)}" class="point-forecast-grid"/><text x="${left-5}" y="${y(depth)+4}" text-anchor="end">${Number(depth.toFixed(2))}${depth === top ? " ft" : ""}</text>`).join("")}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(row.depth)}" r="2"/>`).join("")}
        <line class="point-forecast-guide" y1="12" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        <text x="${left}" y="${height-6}">${tick(start)}</text><text x="${right}" y="${height-6}" text-anchor="end">${tick(end)}</text>
      </svg><input type="range" min="0" max="${rows.length-1}" step="any" aria-label="Forecast time"></div>`;
    const slider = host.querySelector("input");
    const marker = host.querySelector(".point-forecast-marker");
    const guide = host.querySelector(".point-forecast-guide");
    let selectedIndex = -1;
    function select(index) {
      const row = rows[index];
      slider.value = end > start ? (rows.length - 1) * (row.time - start) / (end - start) : index;
      if (index === selectedIndex) return;
      selectedIndex = index;
      slider.setAttribute("aria-valuetext", writeReading(host, row));
      guide.setAttribute("x1", x(row.time));
      guide.setAttribute("x2", x(row.time));
      marker.style.display = Number.isFinite(row.depth) ? "" : "none";
      if (Number.isFinite(row.depth)) {
        marker.setAttribute("cx", x(row.time));
        marker.setAttribute("cy", y(row.depth));
      }
    }
    const nearest = time => rows.reduce((best, row, index) =>
      Math.abs(row.time - time) < Math.abs(rows[best].time - time) ? index : best, 0);
    slider.addEventListener("input", () => select(end > start
      ? nearest(start + (end - start) * slider.valueAsNumber / (rows.length - 1))
      : Math.round(slider.valueAsNumber)));
    slider.addEventListener("keydown", event => {
      const offsets = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
      const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : selectedIndex + offsets[event.key];
      if (!Number.isFinite(next)) return;
      event.preventDefault();
      select(Math.max(0, Math.min(rows.length - 1, next)));
    });
    const svg = host.querySelector("svg");
    function selectAt(event) {
      const transform = svg.getScreenCTM();
      if (!transform) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      const position = Math.max(0, Math.min(1, (point.x - left) / (right - left)));
      select(nearest(start + position * (end - start)));
    }
    svg.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      svg.setPointerCapture(event.pointerId);
      selectAt(event);
    });
    svg.addEventListener("pointermove", event => { if (svg.hasPointerCapture(event.pointerId)) selectAt(event); });
    select(nearest(selectedTime));
  }

  async function openPointForecast(trigger) {
    const popup = persistentFloodPopup;
    const element = trigger.closest(".leaflet-popup,.maplibregl-popup");
    if (!popup || !element || (element.classList.contains("leaflet-popup")
      ? element !== popup.getElement() : element._shorelyForecastPopup !== popup)) return;
    const location = popup.getLatLng();
    const frame = currentFloodLayer?._floodmapperFrame;
    const frameTime = frame?.dataMode === "forecast" && frame.entry ? entryTimeMs(frame.entry) : NaN;
    const selectedTime = Number.isFinite(frameTime) ? frameTime : Date.now();
    const previous = document.querySelector("dialog.point-forecast-dialog");
    previous?.close();
    const dialog = document.createElement("dialog");
    dialog.className = "point-forecast-dialog";
    // Native dialog focus management also restores interaction when the chart closes.
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "point-forecast-title");
    dialog.innerHTML = '<header><h2 id="point-forecast-title">Depth Forecast</h2><time></time><button class="centered-close-control" type="button" autofocus aria-label="Close forecast">×</button></header><div class="point-forecast-body" role="status">Loading forecast…</div>';
    const scenario = currentForecastScenario;
    const host = dialog.querySelector(".point-forecast-body");
    (document.fullscreenElement || document.body).appendChild(dialog);
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.showModal();
    const open = () => dialog.open && dialog.isConnected;
    try {
      let data = forecastData;
      if (!data || getForecastFreshness(data).state || !getForecastScenarioHours(data, scenario).length) {
        const source = globalThis.floodmapperStartupForecast;
        data = source?.url === FORECAST_URL && typeof source.load === "function" ? await source.load() : await fetchJson(FORECAST_URL, {cache:"no-cache"});
      }
      if (!open()) return;
      if (!data || getForecastFreshness(data).state) {
        host.textContent = "Current forecast unavailable.";
        return;
      }
      if (!isV41Forecast(data) && physicsForecastManifests[scenario]?.petssSource?.cycleUtc &&
          Date.parse(physicsForecastManifests[scenario].petssSource.cycleUtc) === Date.parse(data.petssCycleUtc)) {
        host.textContent = "Point forecast unavailable for this physics cycle.";
        return;
      }
      const entries = buildForecastCanonicalSeries(getForecastScenarioHours(data, scenario));
      if (!entries.length) {
        host.textContent = "No forecast for this scenario.";
        return;
      }
      const sample = await sampleDepthModel(location.lat, location.lng, true);
      if (!open()) return;
      if (!sample) {
        host.textContent = "Outside modeled coverage.";
        return;
      }
      await prepareStreetRetentionSample(sample, location, entries);
      if (!open()) return;
      const rows = entries.map(entry => ({ time: entryTimeMs(entry), depth: getPointDepthForHydraulicEntry(sample, entry) }));
      const usable = rows.filter(row => Number.isFinite(row.time));
      if (!usable.length) {
        host.textContent = "Forecast unavailable.";
        return;
      }
      host.removeAttribute("role");
      plotPointDepths(host, usable, selectedTime);
      if (!host.querySelector("svg")) return;
      let resizeFrame;
      const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
          if (!open()) return;
          const sliderFocused = document.activeElement === host.querySelector("input");
          const time = Date.parse(dialog.querySelector("time").dateTime);
          plotPointDepths(host, usable, time);
          if (sliderFocused) host.querySelector("input").focus({ preventScroll: true });
        });
      };
      window.addEventListener("resize", onResize);
      dialog.addEventListener("close", () => {
        window.removeEventListener("resize", onResize);
        cancelAnimationFrame(resizeFrame);
      }, { once: true });
    } catch (error) {
      if (open()) host.textContent = "Forecast unavailable. Close and try again.";
      console.warn("Point forecast could not be loaded.", error);
    }
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest?.("button.point-forecast-action");
    if (!trigger || !trigger.closest(".leaflet-popup,.maplibregl-popup")) return;
    event.stopPropagation();
    openPointForecast(trigger);
  }, true);
})();
