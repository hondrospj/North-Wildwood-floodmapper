// A forecast for one ground cell, independent of the frame being viewed.
(() => {
  "use strict";
  const tickDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const tickTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

  function plotPointDepths(host, rows, selectedTime) {
    const valid = rows.filter(row => Number.isFinite(row.depth));
    if (!valid.length) {
      host.textContent = "No depth estimate at this point.";
      return;
    }
    const peak = valid.reduce((best, row) => row.depth > best.depth ? row : best);
    const top = Math.max(0.5, Math.ceil(peak.depth * 2) / 2);
    const left = 39, right = 421, bottom = 131, height = 117;
    const contiguous = valid.length === rows.length && rows.every((row, index) =>
      !index || row.time - rows[index - 1].time <= 15 * 60000);
    const start = rows[0].time, end = rows[rows.length - 1].time;
    const x = time => left + (time - start) / Math.max(1, end - start) * (right - left);
    const y = depth => bottom - height * depth / top;
    let path = "", previous = null;
    const singletons = [];
    let segmentCount = 0;
    for (const row of rows) {
      const connected = previous && Number.isFinite(previous.depth) && row.time - previous.time <= 15 * 60000;
      if (!Number.isFinite(row.depth) || !connected) {
        if (segmentCount === 1) singletons.push(previous);
        segmentCount = 0;
      }
      if (Number.isFinite(row.depth)) {
        path += (connected ? "L" : "M") + x(row.time).toFixed(2) + " " + y(row.depth).toFixed(2) + " ";
        segmentCount += 1;
      }
      previous = row;
    }
    if (segmentCount === 1) singletons.push(previous);
    const tick = time => (end - start < 86400000 ? tickTime : tickDate).format(time);
    host.innerHTML = `<div class="point-forecast-reading"><strong></strong><time></time></div>
      <svg viewBox="0 0 430 160" role="img" aria-label="Estimated street-level water depth in feet over time, Eastern time">
        ${[0,top/2,top].map(depth => `<line x1="${left}" x2="${right}" y1="${y(depth)}" y2="${y(depth)}" class="point-forecast-grid"/><text x="${left-5}" y="${y(depth)+4}" text-anchor="end">${Number(depth.toFixed(2))}${depth === top ? " ft" : ""}</text>`).join("")}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(row.depth)}" r="2"/>`).join("")}
        <line class="point-forecast-guide" y1="12" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        <text x="${left}" y="153">${tick(start)}</text><text x="${right}" y="153" text-anchor="end">${tick(end)}</text>
      </svg><input type="range" min="0" max="${rows.length-1}" step="1" aria-label="Forecast time">
      <small>${peak.depth === 0 ? (contiguous ? "Dry throughout" : "Dry at available times") : (contiguous ? "Peak " : "Highest available ") + formatWaterDepth(peak.depth) + " · " + formatFixedESTFromUtc(new Date(peak.time).toISOString())}</small>`;
    const slider = host.querySelector("input");
    const marker = host.querySelector(".point-forecast-marker");
    const guide = host.querySelector(".point-forecast-guide");
    function select(index) {
      const row = rows[index];
      slider.value = index;
      const value = Number.isFinite(row.depth) ? formatWaterDepth(row.depth) : "Unavailable";
      const stamp = new Date(row.time).toISOString();
      host.querySelector("strong").textContent = value;
      const label = host.querySelector("time");
      label.dateTime = stamp;
      label.textContent = formatFixedESTFromUtc(stamp);
      slider.setAttribute("aria-valuetext", label.textContent + ", " + value);
      guide.setAttribute("x1", x(row.time));
      guide.setAttribute("x2", x(row.time));
      marker.style.display = Number.isFinite(row.depth) ? "" : "none";
      if (Number.isFinite(row.depth)) {
        marker.setAttribute("cx", x(row.time));
        marker.setAttribute("cy", y(row.depth));
      }
    }
    slider.addEventListener("input", () => select(Number(slider.value)));
    const svg = host.querySelector("svg");
    function selectAt(event) {
      const transform = svg.getScreenCTM();
      if (!transform) return;
      const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      const time = start + Math.max(0,Math.min(1,(point.x-left)/(right-left))) * (end-start);
      const nearest = rows.reduce((best, row, i) => Math.abs(row.time-time) < Math.abs(rows[best].time-time) ? i : best, 0);
      select(nearest);
    }
    svg.addEventListener("pointerdown", selectAt);
    svg.addEventListener("pointermove", event => { if (event.buttons === 1) selectAt(event); });
    const initialIndex = rows.reduce((best, row, index) =>
      Math.abs(row.time - selectedTime) < Math.abs(rows[best].time - selectedTime) ? index : best, 0);
    select(initialIndex);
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
    dialog.innerHTML = '<header><div><h2 id="point-forecast-title">Ground depth forecast</h2><p></p></div><button type="button" autofocus aria-label="Close forecast">×</button></header><div class="point-forecast-body" role="status">Loading forecast…</div>';
    // Never interpret a property address as markup.
    const card = trigger.closest(".building-info-card,.nsi-structure-popup");
    const pointLabel = card?.querySelector("h3")?.textContent.trim() || `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
    const scenario = currentForecastScenario;
    dialog.querySelector("p").textContent = pointLabel + " · " + getForecastScenarioLabel(scenario);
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
