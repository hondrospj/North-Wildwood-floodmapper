// Ground-level water depth at the clicked point for the series displayed on the map.
(() => {
  "use strict";
  const tickDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const tickTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const hour = 3600000;

  function displayedMode() {
    return currentFloodLayer?._floodmapperFrame?.dataMode || currentDataMode;
  }

  window.getPointDepthChartTitle = function (mode = displayedMode()) {
    if (mode === "observed") return "Depth Reanalysis";
    if (mode === "return-interval") return "Modeled Depth";
    return "Depth Forecast";
  };

  function isCrestOnly(entry) {
    return entry?.isDailyPeakOnly || entry?.observationInterval === "crest" || entry?.topTideDateOnly;
  }

  function chartTime(entry, mode) {
    if (!entry) return null;
    if (mode === "return-interval") return Number.isFinite(entry.offsetHours) ? entry.offsetHours * hour : null;
    if (mode === "observed" && isCrestOnly(entry) && !entry.peakTimeKnown && !entry.crestTimeKnown) return null;
    return entryTimeMs(entry);
  }

  function stormTime(time) {
    if (time === 0) return "At storm peak";
    return Math.abs(time / hour) + " h " + (time < 0 ? "before" : "after") + " peak";
  }

  async function observedEntries(entries, entry, date) {
    // A ranked storm can carry a calibrated replay or a documented crest.
    // Keep that event's recorded stages, including any gaps.
    if (entries.some(row => row.topTideHourIndex != null)) return entries;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return [];
    const sameDay = entries.filter(row => row.observedDate === date);
    if (sameDay.length > 1 || (sameDay.length === 1 && isCrestOnly(sameDay[0]))) return sameDay;
    await ensureObservedArchiveForDate(date, { refreshRecent: false }).catch(() => false);
    const day = getObservedDayRecord(date);
    if (day) {
      const detailed = buildObservedCanonicalSeries(day, date);
      if (detailed.some(row => Number.isFinite(getStageValue(row)))) return detailed;
    }
    if (sameDay.length) return sameDay;
    return isCrestOnly(entry) && entry.observedDate === date ? [entry] : [];
  }

  async function forecastEntries(entries, scenario) {
    let data = forecastData;
    if (entries.length && data && !getForecastFreshness(data).state) return entries;
    if (!data || getForecastFreshness(data).state || !getForecastScenarioHours(data, scenario).length) {
      const source = globalThis.floodmapperStartupForecast;
      data = source?.url === FORECAST_URL && typeof source.load === "function"
        ? await source.load() : await fetchJson(FORECAST_URL, {cache:"no-cache"});
    }
    if (!data || getForecastFreshness(data).state) return [];
    return buildForecastCanonicalSeries(getForecastScenarioHours(data, scenario));
  }

  function writeReading(host, row, mode) {
    const depth = Number.isFinite(row.depth) ? formatWaterDepth(row.depth) : "Unavailable";
    host.querySelector("strong").textContent = depth;
    const stamp = host.closest("dialog").querySelector("header time");
    if (mode === "return-interval") {
      stamp.removeAttribute("datetime");
      stamp.textContent = stormTime(row.time);
      return stamp.textContent + ", " + depth;
    }
    if (!Number.isFinite(row.time)) {
      stamp.dateTime = row.date;
      stamp.textContent = formatSelectedObservedDate(row.date);
      return stamp.textContent + ", " + depth;
    }
    stamp.dateTime = new Date(row.time).toISOString();
    const label = formatFixedESTFromUtc(stamp.dateTime, mode === "observed");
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

  function plotPointDepths(host, rows, selectedTime, mode) {
    const valid = rows.filter(row => Number.isFinite(row.depth));
    if (!valid.length) {
      host.textContent = "No depth estimate at this point.";
      return;
    }
    const reading = '<div class="point-forecast-reading"><strong></strong></div>';
    if (valid.length === 1) {
      host.innerHTML = reading;
      const row = valid[0];
      writeReading(host, row, mode);
      if (row.peak) {
        const note = document.createElement("small");
        note.textContent = (row.dailyPeak ? "Daily maximum only" : "Crest only") +
          (Number.isFinite(row.time) ? "" : " · time unknown");
        host.append(note);
      }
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
      if (!previous || row.peak || previous.peak || row.time <= previous.time ||
          row.time - previous.time > Math.min(row.interval, previous.interval) * 60000) {
        run = [];
        runs.push(run);
      }
      run.push(row);
    }
    const path = runs.map(segment => depthCurvePath(segment, x, y)).join(" ");
    const singletons = runs.filter(segment => segment.length === 1).map(segment => segment[0]);
    const tick = time => {
      if (mode === "return-interval") return time === 0 ? "Peak" : stormTime(time).replace(" peak", "");
      return (end - start < 86400000 ? tickTime : tickDate).format(time);
    };
    const sliderLabel = mode === "observed" ? "Reanalysis time" : mode === "return-interval" ? "Storm time" : "Forecast time";
    host.innerHTML = `${reading}
      <div class="point-forecast-plot" style="--plot-left:${100*left/width}%;--plot-width:${100*(right-left)/width}%">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Estimated ground-level water depth in feet over time">
        ${[0,top/2,top].map(depth => `<line x1="${left}" x2="${right}" y1="${y(depth)}" y2="${y(depth)}" class="point-forecast-grid"/><text x="${left-5}" y="${y(depth)+4}" text-anchor="end">${Number(depth.toFixed(2))}${depth === top ? " ft" : ""}</text>`).join("")}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(row.depth)}" r="2"/>`).join("")}
        <line class="point-forecast-guide" y1="12" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        <text x="${left}" y="${height-6}">${tick(start)}</text><text x="${right}" y="${height-6}" text-anchor="end">${tick(end)}</text>
      </svg><input type="range" min="0" max="${rows.length-1}" step="any" aria-label="${sliderLabel}"></div>`;
    const slider = host.querySelector("input");
    const marker = host.querySelector(".point-forecast-marker");
    const guide = host.querySelector(".point-forecast-guide");
    let selectedIndex = -1;
    function select(index) {
      const row = rows[index];
      slider.value = end > start ? (rows.length - 1) * (row.time - start) / (end - start) : index;
      if (index === selectedIndex) return;
      selectedIndex = index;
      slider.setAttribute("aria-valuetext", writeReading(host, row, mode));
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
    select(Number.isFinite(selectedTime) ? nearest(selectedTime) : 0);
    return () => rows[selectedIndex].time;
  }

  async function openPointChart(trigger) {
    const popup = persistentFloodPopup;
    const element = trigger.closest(".leaflet-popup,.maplibregl-popup");
    if (!popup || !element || (element.classList.contains("leaflet-popup")
      ? element !== popup.getElement() : element._shorelyForecastPopup !== popup)) return;
    const location = popup.getLatLng();
    const frame = currentFloodLayer?._floodmapperFrame;
    const mode = displayedMode();
    const entry = frame?.entry || currentSeriesHours[currentHourIndex];
    const selectedTime = chartTime(entry, mode);
    const rawSeries = frame?.series || (mode === currentDataMode ? currentRawSeriesHours : []);
    const date = entry?.observedDate || selectedObservedDate;
    const previous = document.querySelector("dialog.point-forecast-dialog");
    previous?.close();
    const dialog = document.createElement("dialog");
    dialog.className = "point-forecast-dialog";
    // Native dialog focus management also restores interaction when the chart closes.
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "point-forecast-title");
    dialog.innerHTML = '<header><h2 id="point-forecast-title"></h2><time></time><button class="centered-close-control" type="button" autofocus aria-label="Close chart">×</button></header><div class="point-forecast-body" role="status">Loading depth…</div>';
    dialog.querySelector("h2").textContent = window.getPointDepthChartTitle(mode);
    const scenario = currentForecastScenario;
    const host = dialog.querySelector(".point-forecast-body");
    (document.fullscreenElement || document.body).appendChild(dialog);
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.showModal();
    const open = () => dialog.open && dialog.isConnected;
    try {
      if (mode === "forecast" && (entry?.isPhysicsForecast || entry?.physicsFrame || entry?.physicsDailyMaximum)) {
        host.textContent = "Point forecast unavailable for this physics cycle.";
        return;
      }
      let entries;
      if (mode === "observed") entries = await observedEntries(rawSeries, entry, date);
      else if (mode === "return-interval") entries = rawSeries.filter(row => Number.isFinite(row.offsetHours));
      else entries = await forecastEntries(rawSeries, scenario);
      if (!open()) return;
      if (!entries.length) {
        host.textContent = "No depth data for this selection.";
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
      const rows = entries.map(row => ({
        time: chartTime(row, mode), date: row.observedDate || date,
        peak: mode === "observed" && isCrestOnly(row),
        dailyPeak: row.observationInterval === "daily",
        interval: row.timelineIntervalMinutes === 60 || row.observationInterval === "1hour" ? 60 : 15,
        depth: row.isMissingTimelineFrame || row.isMissingObservedHour ? null : getPointDepthForHydraulicEntry(sample, row)
      }));
      let usable = rows.filter(row => Number.isFinite(row.time));
      if (!usable.length) usable = rows.filter(row => row.peak && row.date && Number.isFinite(row.depth)).slice(0, 1);
      host.removeAttribute("role");
      let readSelectedTime = plotPointDepths(host, usable, selectedTime, mode);
      if (!readSelectedTime) return;
      let resizeFrame;
      const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
          if (!open()) return;
          const sliderFocused = document.activeElement === host.querySelector("input");
          readSelectedTime = plotPointDepths(host, usable, readSelectedTime(), mode);
          if (sliderFocused) host.querySelector("input").focus({ preventScroll: true });
        });
      };
      window.addEventListener("resize", onResize);
      dialog.addEventListener("close", () => {
        window.removeEventListener("resize", onResize);
        cancelAnimationFrame(resizeFrame);
      }, { once: true });
    } catch (error) {
      if (open()) host.textContent = "Depth unavailable. Close and try again.";
      console.warn("Point-depth chart could not be loaded.", error);
    }
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest?.("button.point-forecast-action");
    if (!trigger || !trigger.closest(".leaflet-popup,.maplibregl-popup")) return;
    event.stopPropagation();
    openPointChart(trigger);
  }, true);
})();
