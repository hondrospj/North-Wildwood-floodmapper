// Forecast depth and wet time at the exact selected point, with town stages for context.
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
    return "Visualize this flood";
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


  const bandNames = { none: "Below minor", minor: "Minor", moderate: "Moderate", major: "Major" };
  const bands = ["minor", "moderate", "major"];

  // The silhouette runs from y=0 to y=120. Both the ruler and the waterline
  // use 20 units per foot. Extend the view above the head for deeper water.
  function depthScale(depth, ceiling = 6) {
    const extra = Math.max(0, ceiling - 6) * 20;
    const level = Number.isFinite(depth) ? Math.max(0, depth) * 20 : 0;
    return `<svg class="point-depth-scale" viewBox="0 ${-extra - 6} 92 ${extra + 132}" aria-hidden="true" focusable="false">
      <path class="point-depth-rule" d="M37 0V120 M29 0H40 M32 20H37 M32 40H37 M29 60H37 M32 80H37 M32 100H37 M29 120H90"/>
      <text x="24" y="5" text-anchor="end">6 ft</text>
      <g class="point-person">
        <circle cx="63" cy="8" r="8"/>
        <path d="M59 16.5Q63 18 67 16.5L78 20Q82 21 83 27L87 58Q87 63 83 63Q80 63 79 59L74 32L74 61L73 113L78 116Q80 120 76 120H66L64 67H62L60 120H50Q46 120 48 116L53 113L52 61V32L47 59Q46 63 43 63Q39 63 39 58L43 27Q44 21 48 20Z"/>
      </g>
      <rect class="point-water" x="37" y="${120-level}" width="53" height="${level}"/>
      <line class="point-waterline" x1="32" x2="90" y1="${120-level}" y2="${120-level}" opacity="${level ? 1 : 0}"/>
    </svg>`;
  }

  window.getPointDepthScaleHtml = function (depth) {
    if (displayedMode() !== "forecast" || !Number.isFinite(depth)) return "";
    return depthScale(depth, depth);
  };

  // The car, person and water all share one linear scale. Ground is y=120.
  // One foot is 20 SVG units. Extend above head height for deeper forecasts.
  function floodScene(ceiling) {
    const extra = Math.max(0, ceiling - 6) * 20;
    const wheel = x => `<g transform="translate(${x} 99)">
      <circle r="21" fill="#081221"/><circle r="15" fill="#9db1c9"/>
      <circle r="12.5" fill="#293e59"/>
      <path d="M0-12V12M-12 0H12M-8.5-8.5L8.5 8.5M8.5-8.5L-8.5 8.5" stroke="#bdcbde" stroke-width="3"/>
      <circle r="4.5" fill="#637995" stroke="#e3eefb" stroke-width="1.5"/>
    </g>`;
    return `<svg class="point-depth-scale point-scene" viewBox="0 ${-extra - 7} 478 ${extra + 159}"
        role="img" aria-label="Depth compared with a 4.8 foot sedan and a six-foot person" focusable="false">
      <defs>
        <linearGradient id="point-paint" x2="0" y2="1">
          <stop stop-color="#f5f9ff"/><stop offset=".55" stop-color="#cbdcec"/>
          <stop offset=".61" stop-color="#ecf5ff"/><stop offset="1" stop-color="#7994b2"/>
        </linearGradient>
        <linearGradient id="point-glass" x2=".15" y2="1">
          <stop stop-color="#59728d"/><stop offset=".72" stop-color="#263d57"/><stop offset="1" stop-color="#112237"/>
        </linearGradient>
        <linearGradient id="point-water-fill" x2="0" y2="1">
          <stop stop-color="#12c9f5" stop-opacity=".68"/><stop offset="1" stop-color="#057bd4" stop-opacity=".88"/>
        </linearGradient>
      </defs>
      <path class="point-depth-rule" d="M47 ${-extra}V120M40 0H47M43 20H47M43 40H47M40 60H47M43 80H47M43 100H47M40 120H472"/>
      <g text-anchor="end"><text x="36" y="6">6 ft</text><text x="36" y="66">3 ft</text><text x="36" y="126">0</text></g>
      <path class="point-level-guide" d="M51 0H474 M51 60H474"/>
      <g class="point-car">
        <path fill="#0a1425" d="M73 73H349V103H73Z"/>
        <path fill="url(#point-paint)" d="M64 79L67 56Q68 52 82 52L110 49L151 29Q160 24 185 24H219Q246 24 268 39L295 56Q327 59 350 68L359 78L360 95Q357 101 338 102H329A25 25 0 0 0 279 102H151A25 25 0 0 0 101 102L72 97Q62 95 62 88Z"/>
        <path fill="url(#point-glass)" stroke="#465d78" stroke-width="2.5" d="M111 54L156 33Q165 29 185 29H220Q244 29 262 41L286 56L160 56Z"/>
        <path fill="#182b43" d="M186 29H195L199 56H183ZM143 39L149 36L158 56H150Z"/>
        <path fill="#aecde9" opacity=".34" d="M161 33L179 30L163 55H155L151 39ZM202 30H233L215 55H194Z"/>
        <path d="M124 58L134 66L157 91H264L272 67L267 58M191 58L193 91" fill="none" stroke="#829ab4" stroke-width="1.5"/>
        <path d="M162 66H176M213 66H227M158 97H271" stroke="#58708b" stroke-width="3" stroke-linecap="round"/>
        <path fill="#263e58" d="M257 57L254 50Q254 46 263 47Q271 47 270 53L266 58ZM338 89H360V97H342Z"/>
        <path fill="#ff756a" d="M66 60L99 61L91 70H65Z"/>
        <path fill="#fff5bf" d="M320 66L350 70L357 78L334 76Z"/>
        ${wheel(126)}${wheel(304)}
      </g>
      <g class="point-person" transform="translate(416 0)">
        <path fill="#e6b999" d="M-7 8Q-7 0 0 0T7 8L6 13L4 16V21H-4V16L-6 13Z"/>
        <path fill="#4e392e" d="M-7 10Q-10 0 0 0T7 10L5 6L-4 5Z"/>
        <path fill="#a9bdd9" d="M-13 57H13L11 83L9 114H2L0 71L-2 114H-10L-12 83Z"/>
        <path fill="#f7fafc" d="M-10 113H-2V120H-17Q-18 116-10 113M2 113H10Q18 116 17 120H2Z"/>
        <path fill="#e6b999" d="M-21 53H-16L-15 67Q-20 68-21 62ZM21 53H16L15 67Q20 68 21 62Z"/>
        <path fill="#f0f6ff" d="M-5 18L0 22L5 18L14 21Q18 22 19 29L22 58H15L12 36L13 61H-13L-12 36L-15 58H-22L-19 29Q-18 22-14 21Z"/>
        <path fill="#b7ccdf" d="M-12 34L-6 57L12 56V61H-13Z"/>
      </g>
      <rect class="point-water" x="47" y="120" width="426" height="0"/>
      <line class="point-waterline" x1="40" x2="473" y1="120" y2="120" opacity="0"/>
      <g text-anchor="middle"><text x="210" y="145">4.8 ft sedan</text><text x="416" y="145">6 ft person</text></g>
    </svg>`;
  }

  // One maximum per suffix of the local time series. Later selections never
  // pick an earlier crest. Ties retain the first matching timestamp.
  function indexPointPeaks(rows) {
    let peak = null, gap = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (!Number.isFinite(row.depth) || (i + 1 < rows.length && !continuous(row, rows[i + 1]))) gap = true;
      if (row.depth > 0 && (!peak || row.depth >= peak.depth)) peak = row;
      row.high = peak;
      row.gap = gap;
    }
  }

  function depthText(depth) {
    return depth > 0 && depth * 12 < .05 ? "<0.1 in" : formatWaterDepth(depth);
  }

  function writeTimestamp(stamp, time, includeYear = false) {
    stamp.dateTime = new Date(time).toISOString();
    const label = formatFixedESTFromUtc(stamp.dateTime, includeYear);
    const [date, clock] = label.split(/ (?=\d{1,2}:)/);
    stamp.textContent = date;
    if (clock) {
      const timeOfDay = document.createElement("span");
      timeOfDay.textContent = clock;
      stamp.append(" ", timeOfDay);
    }
    return label;
  }

  function timeToPeak(ms) {
    if (!ms) return "At peak";
    const minutes = Math.round(ms / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    const rest = minutes % 60;
    return [days ? days + " d" : "", hours ? hours + " h" : "", rest ? rest + " min" : "", "later"].filter(Boolean).join(" ");
  }

  function writePeak(host, row, state) {
    const peak = row.high;
    const when = host.querySelector(".point-peak-time");
    const height = host.querySelector(".point-peak-depth");
    const caption = host.querySelector(".point-peak-label");
    const note = host.querySelector(".point-peak-note");
    const waiting = state.depthNote === "Loading…";
    const unknown = !state.hasDepth || row.gap;
    caption.textContent = peak && row.gap ? "Highest known" : "Peak depth here";
    height.textContent = peak ? depthText(peak.depth) : waiting ? "Loading…" : unknown ? "Unknown" : "Dry";
    height.classList.toggle("no-peak", !peak);
    if (peak) {
      writeTimestamp(when, peak.time);
      note.textContent = row.gap ? "Gaps in forecast" : timeToPeak(peak.time - row.time);
    } else {
      when.removeAttribute("datetime");
      when.textContent = waiting ? "" : !state.hasDepth ? "No local estimate" :
        row.gap ? "Gaps in forecast" : "No flooding here";
      note.textContent = unknown ? "" : "From selected time";
    }
    return [caption.textContent, height.textContent, when.textContent, note.textContent].filter(Boolean).join(", ");
  }

  function continuous(a, b) {
    const gap = b.time - a.time;
    return !a.peak && !b.peak && gap > 0 && gap <= Math.min(a.interval, b.interval) * 60000;
  }

  function duration(ms) {
    if (ms <= 0) return "0 h";
    return ms < .05 * hour ? "&lt;0.1 h" : `${(ms / hour).toFixed(1)} h`;
  }

  // Town stage changes at each linear water-level crossing. Wet/dry is a
  // sampled property of the selected cell. A change takes effect halfway
  // between readings, matching the nearest reading shown by the slider.
  function floodOutlook(rows, from, limits, local) {
    const totals = [0, 0, 0, 0]; // Below minor, minor, moderate, major.
    const windows = [];
    let covered = 0;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i-1], b = rows[i];
      if (b.time <= from || !continuous(a, b) ||
          !Number.isFinite(a.stage) || !Number.isFinite(b.stage)) continue;
      if (local && (!Number.isFinite(a.depth) || !Number.isFinite(b.depth))) continue;

      let start = Math.max(a.time, from), end = b.time;
      covered += end - start;
      const span = b.time - a.time;
      if (local) {
        if (a.depth === 0 && b.depth === 0) continue;
        const halfway = a.time + span / 2;
        if (a.depth === 0) start = Math.max(start, halfway);
        if (b.depth === 0) end = halfway;
        if (end <= start) continue;
      }

      const cuts = [start, end];
      if (a.stage !== b.stage) {
        for (const level of limits) {
          const at = a.time + span * (level - a.stage) / (b.stage - a.stage);
          if (at > start && at < end) cuts.push(at);
        }
        if (cuts.length > 2) cuts.sort((x, y) => x - y);
      }
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j-1], hi = cuts[j];
        const mid = a.stage + (b.stage - a.stage) * ((lo + hi) / 2 - a.time) / span;
        const band = mid < limits[0] ? 0 : mid < limits[1] ? 1 : mid < limits[2] ? 2 : 3;
        totals[band] += hi - lo;
        if (!local || !band) continue;
        const prior = windows.at(-1);
        if (prior?.end === lo && prior.band === band) prior.end = hi;
        else windows.push({start:lo, end:hi, band});
      }
    }
    return {
      hours: totals.slice(1).map(ms => covered ? duration(ms) : "—"),
      below: local && totals[0] > 0 ? duration(totals[0]) : "",
      partial: covered < rows.at(-1).time - from,
      dry: local && covered > 0 && covered === rows.at(-1).time - from && totals.every(ms => ms === 0),
      windows
    };
  }

  function outlookMarkup(state) {
    const local = state.field === "depth";
    const {limits,datum} = state;
    const summary = local ? state.local : state.town;
    const hours = summary?.hours || ["—","—","—"];
    const note = [
      summary?.below ? `${summary.below} wet below minor` : "",
      summary?.partial && (!local || state.hasDepth) ? "Gaps excluded" : ""
    ].filter(Boolean).join(" · ");
    const heading = local ? "Time wet here by town stage" : "Time left at each town stage";
    return `<div class="point-summary" data-viewing="${state.field}">
      <div class="point-stage">
        <span class="point-caption">Town stage</span>
        <b class="point-band"></b>
        <span class="point-level"></span>
      </div>
      <div class="point-forecast-reading">
        <span class="point-caption">Depth here</span>
        <strong></strong><span class="point-ground">Above ground</span>
      </div>
      <div class="point-local-peak" role="group" aria-label="Highest depth here from the selected time through the end of the forecast">
        <span class="point-caption point-peak-label">Peak depth here</span>
        <b class="point-peak-depth"></b>
        <time class="point-peak-time"></time>
        <span class="point-peak-note"></span>
      </div>
      ${floodScene(state.ceiling)}
    </div>
    <div class="point-durations" role="group" aria-label="${local ? "Time this point is forecast to be wet during each town flood stage" : "Time remaining at each town flood stage"}">
      <div class="point-duration-heading">${heading}${note ? ` <span>${note}</span>` : ""}</div>
      ${bands.map((key,i) => `<div class="point-duration" data-band="${key}">
        <span class="point-band-label">${bandNames[key]}</span>
        <b>${hours[i]}</b>
        <span class="point-limit">${Number(limits[i].toFixed(2))} ft ${datum}</span>
      </div>`).join("")}
    </div>
    <div class="point-views">
      <div role="group" aria-label="Chart view">
        <button type="button" data-view="depth" aria-pressed="${local}" ${state.hasDepth ? "" : "disabled"}>Local depth</button>
        <button type="button" data-view="stage" aria-pressed="${!local}">Town stage</button>
      </div>
      <button type="button" class="point-peak">Show peak</button>
    </div>`;
  }

  function writeOutlook(host, row, state) {
    const band = host.querySelector(".point-band");
    const known = Number.isFinite(row.stage);
    band.dataset.band = known ? row.band : "";
    band.textContent = known ? bandNames[row.band] : "Unavailable";
    const rounded = known && row.stage.toFixed(2);
    // Avoid rounding an almost-at-threshold level into the next category.
    const edge = known && state.limits.some(limit => row.stage < limit && Number(rounded) >= limit);
    const level = known ? `${edge ? "<" : ""}${rounded} ft ${state.datum}` : "";
    host.querySelector(".point-level").textContent = level;
    const hasDepth = Number.isFinite(row.depth);
    const scale = host.querySelector(".point-depth-scale");
    scale.style.visibility = hasDepth ? "" : "hidden";
    const height = hasDepth ? 20 * row.depth : 0;
    const water = scale.querySelector(".point-water");
    water.setAttribute("y", 120 - height);
    water.setAttribute("height", height);
    const line = scale.querySelector(".point-waterline");
    line.setAttribute("y1", 120 - height);
    line.setAttribute("y2", 120 - height);
    line.setAttribute("opacity", height > 0 ? 1 : 0);
    host.querySelector(".point-ground").textContent = hasDepth ? "Above ground"
      : state.depthNote === "Loading…" ? "At this point"
      : state.depthNote === "Outside modeled coverage" ? "Off grid" : state.depthNote;
    host.querySelector(".point-forecast-reading").classList.toggle("missing", !hasDepth);
    const summary = writePeak(host, row, state);
    return "Town flood stage " + band.textContent + (level ? ", " + level : "") + ", " + summary;
  }

  function writeReading(host, row, mode, state) {
    const depth = Number.isFinite(row.depth) ? (mode === "forecast" ? depthText(row.depth) : formatWaterDepth(row.depth))
      : state.depthNote === "Loading…" ? "Loading…" : "Unavailable";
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
    const label = writeTimestamp(stamp, row.time, mode === "observed");
    if (mode === "forecast") {
      const stage = writeOutlook(host, row, state);
      return state.field === "depth" ? label + ", depth here " + depth + ", " + stage
        : label + ", " + stage + ", local depth " + depth;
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

  function plotPointDepths(host, rows, state, mode, fittedHeight) {
    const forecast = mode === "forecast";
    const stage = state.field === "stage";
    const value = row => row[state.field];
    const valid = rows.filter(row => Number.isFinite(value(row)));
    const selectView = () => {
      for (const button of host.querySelectorAll("[data-view]")) {
        button.addEventListener("click", () => {
          if (button.dataset.view === state.field) return;
          state.field = button.dataset.view;
          plotPointDepths(host, rows, state, mode);
          host.querySelector('button[data-view][aria-pressed="true"]')?.focus({preventScroll:true});
        });
      }
    };
    if (forecast && !stage && !valid.length) {
      // Never silently substitute a town forecast for a missing point.
      host.innerHTML = outlookMarkup(state) + '<div class="point-local-message" role="status"></div>';
      host.querySelector(".point-local-message").textContent = state.depthNote === "Loading…"
        ? "Loading depth at this point…" : state.depthNote === "Outside modeled coverage"
          ? "This point is outside modeled coverage." : "Depth at this point is unavailable.";
      host.querySelector(".point-peak").disabled = true;
      selectView();
      writeReading(host, rows.find(row => row.time === state.time) || rows[0], mode, state);
      return;
    }
    if (!valid.length) {
      host.textContent = forecast ? "No forecast for this selection." : "No depth estimate at this point.";
      return;
    }
    const reading = forecast ? outlookMarkup(state)
      : '<div class="point-forecast-reading"><strong></strong></div>';
    if (rows.length === 1 || (!forecast && valid.length === 1)) {
      host.innerHTML = reading;
      host.querySelector(".point-views")?.remove();
      host.querySelector(".point-durations")?.remove();
      const row = valid[0];
      state.time = row.time;
      writeReading(host, row, mode, state);
      if (row.peak) {
        const note = document.createElement("small");
        note.textContent = (row.dailyPeak ? "Daily maximum only" : "Crest only") +
          (Number.isFinite(row.time) ? "" : " · time unknown");
        host.append(note);
      }
      return;
    }
    const width = Math.max(230, Math.min(forecast ? 1040 : 620, Math.round(host.clientWidth) || 430));
    const shortLandscape = window.matchMedia(forecast ? "(max-height: 540px) and (orientation: landscape)"
      : "(max-height: 460px) and (orientation: landscape)").matches;
    const height = fittedHeight ?? (shortLandscape
      ? Math.max(80, Math.min(146, Math.round(window.innerHeight * (forecast ? .29 : .36))))
      : forecast ? (width < 400 ? (window.innerHeight < 610 ? 146 : 168) : 210) : width < 400 ? 178 : 198);
    const left = stage ? 37 : 50, right = width - 10, bottom = height - (shortLandscape ? 21 : 28);
    const limits = state.limits;
    const max = Math.max(...valid.map(value));
    const top = stage ? Math.max(limits[2] + .7, max + .35) : Math.max(.5, Math.ceil(max * 2) / 2);
    const base = stage ? Math.floor(Math.min(0, ...valid.map(value))) : 0;
    const start = rows[0].time, end = rows[rows.length - 1].time;
    const x = time => left + (time - start) / Math.max(1, end - start) * (right - left);
    const y = level => bottom - (bottom - 10) * (level - base) / (top - base);
    const runs = [];
    let run = [];
    for (const row of rows) {
      if (!Number.isFinite(value(row))) {
        run = [];
        continue;
      }
      if (!run.length || !continuous(run.at(-1), row)) {
        run = [];
        runs.push(run);
      }
      run.push(row);
    }
    // Linear water levels match the threshold crossings used in the hour totals.
    const path = runs.map(segment => stage
      ? "M" + segment.map(row => `${x(row.time).toFixed(2)} ${y(row.stage).toFixed(2)}`).join(" L")
      : depthCurvePath(segment, x, y)).join(" ");
    const singletons = runs.filter(segment => segment.length === 1).map(segment => segment[0]);
    const tick = time => {
      if (mode === "return-interval") return time === 0 ? "Peak" : stormTime(time).replace(" peak", "");
      return (end - start < 86400000 ? tickTime : tickDate).format(time);
    };
    const gridLine = (level, label, kind = "") =>
      `<g data-band="${kind}"><line x1="${left}" x2="${right}" y1="${y(level)}" y2="${y(level)}" class="point-forecast-grid"/>${label === "" ? "" : `<text x="${left-6}" y="${y(level)+4}" text-anchor="end">${label}</text>`}</g>`;
    let grid;
    if (stage) {
      const spacing = y(limits[0]) - y(limits[1]);
      const ticks = [base, (base + limits[0])/2];
      grid = ticks.map(v => gridLine(v, Number(v.toFixed(1)))).join("");
      grid += limits.map((level, i) => {
        const nextY = y(limits[i+1] ?? top);
        const label = spacing >= 10 || i === 0 || (i === 2 && spacing >= 6) ? level : "";
        return `<rect data-band="${bands[i]}" class="point-shade" x="${left}" y="${nextY}" width="${right-left}" height="${y(level)-nextY}"/>` +
          gridLine(level, label, bands[i]);
      }).join("");
    } else {
      grid = [0,top/2,top].map(v => gridLine(v, Number(v.toFixed(2)) + (v === top ? " ft" : ""))).join("");
    }
    if (forecast && !stage) {
      // Shade precisely the wet intervals counted by the three cards.
      grid += state.local.windows.map(window => {
        const x0 = x(window.start), span = x(window.end) - x0;
        return `<g data-band="${bands[window.band-1]}" aria-hidden="true">
          <rect class="point-shade" x="${x0}" y="10" width="${span}" height="${bottom-10}"/>
          <rect class="point-wet-strip" x="${x0}" y="10" width="${span}" height="3"/>
        </g>`;
      }).join("");
    }
    const ticks = [start];
    if (forecast && end - start >= 2 * 86400000) {
      const day = 86400000;
      const days = Math.round((end - start) / day);
      const step = Math.ceil(days / Math.max(1, Math.floor((right - left) / 83)));
      for (let i = step; i < days; i += step) {
        if (right - x(start + i * day) >= 70) ticks.push(start + i * day);
      }
    }
    ticks.push(end);
    const elapsed = forecast && state.from > start ? x(Math.min(end, state.from)) - left : 0;
    const sliderLabel = mode === "observed" ? "Reanalysis time" : mode === "return-interval" ? "Storm time" : "Forecast time";
    const description = stage ? `Forecast town water level in feet ${state.datum}` : "Estimated ground-level water depth in feet over time";
    host.innerHTML = `${reading}
      <div class="point-forecast-plot" style="--plot-left:${100*left/width}%;--plot-width:${100*(right-left)/width}%">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${description}">
        ${grid}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(value(row))}" r="2"/>`).join("")}
        ${elapsed > 0 ? `<rect class="point-elapsed" x="${left}" y="10" width="${elapsed}" height="${bottom-10}"><title>Earlier forecast hours</title></rect>` : ""}
        <line class="point-forecast-guide" y1="10" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        ${ticks.map(t => `<text x="${x(t)}" y="${height - 5}" text-anchor="${t===start ? "start" : t===end ? "end" : "middle"}">${tick(t)}</text>`).join("")}
      </svg><input type="range" min="0" max="${rows.length-1}" step="any" aria-label="${sliderLabel}"></div>`;
    const slider = host.querySelector("input");
    const marker = host.querySelector(".point-forecast-marker");
    const guide = host.querySelector(".point-forecast-guide");
    const shortcut = host.querySelector(".point-peak");
    const townPeak = stage && valid.reduce((best, row) => {
      if (row.time < state.from) return best;
      return !best || row.stage > best.stage ? row : best;
    }, null);
    let selectedIndex = -1;
    function select(index, keepReturn = false) {
      const row = rows[index];
      slider.value = end > start ? (rows.length - 1) * (row.time - start) / (end - start) : index;
      if (index === selectedIndex) return;
      if (!keepReturn) delete state.beforePeak;
      selectedIndex = index;
      state.time = row.time;
      slider.setAttribute("aria-valuetext", writeReading(host, row, mode, state));
      if (shortcut) {
        const target = stage ? townPeak : row.high;
        const restore = !stage && state.beforePeak !== undefined && row.time !== state.beforePeak;
        const same = target === row && !stage;
        shortcut.disabled = !restore && (!target || same);
        shortcut.textContent = restore ? "Go back" : same ? (row.gap ? "Highest" : "At peak") :
          target ? (stage ? "Town peak" : "Show peak") : !stage && !row.gap ? "Dry here" : "No peak";
        shortcut.title = restore ? "Return to the previous time" : stage ? "Highest remaining town water level" :
          target ? "Highest available depth here from the selected time" : "No local peak available";
      }
      guide.setAttribute("x1", x(row.time));
      guide.setAttribute("x2", x(row.time));
      marker.style.display = Number.isFinite(value(row)) ? "" : "none";
      if (Number.isFinite(value(row))) {
        marker.setAttribute("cx", x(row.time));
        marker.setAttribute("cy", y(value(row)));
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
    const svg = host.querySelector(".point-forecast-plot svg");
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
    select(Number.isFinite(state.time) ? nearest(state.time) : 0, true);
    if (forecast) {
      // A note about wet time below minor or a wrapped date can use another
      // line. Fit the chart once, leaving the slider and tap targets intact.
      const minHeight = shortLandscape || window.innerHeight < 610 ? 76 : 88;
      if (fittedHeight === undefined && height > minHeight) {
        const dialog = host.closest("dialog");
        const overflow = dialog.scrollHeight - dialog.clientHeight;
        if (overflow > 0) {
          return plotPointDepths(host, rows, state, mode, Math.max(minHeight, height - overflow - 2));
        }
      }
      selectView();
      shortcut.addEventListener("click", () => {
        const row = rows[selectedIndex];
        if (!stage && state.beforePeak !== undefined) {
          select(nearest(state.beforePeak));
        } else {
          const peak = stage ? townPeak : row.high;
          if (!peak) return;
          if (!stage) state.beforePeak = row.time;
          select(rows.indexOf(peak), !stage);
        }
        slider.focus({preventScroll:true});
      });
    }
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
    const scenario = entry?.coastalScenario || currentForecastScenario;
    if (mode === "forecast") dialog.classList.add("point-outlook");
    const host = dialog.querySelector(".point-forecast-body");
    if (mode === "forecast") host.textContent = "Loading depth at this point…";
    (document.fullscreenElement || document.body).appendChild(dialog);
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    // WebKit can leave a tapped button unfocused. Give the native dialog
    // the correct popup control to restore when it closes.
    trigger.focus({preventScroll:true});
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
        host.textContent = mode === "forecast" ? "No forecast for this selection." : "No depth data for this selection.";
        return;
      }
      const forecast = mode === "forecast";
      if (forecast && (!Number.isFinite(selectedTime) || !entries.some(row => chartTime(row, mode) === selectedTime) ||
          entries.some(row => (entry?.coastalRun && row.coastalRun && row.coastalRun !== entry.coastalRun) ||
            (row.coastalScenario && row.coastalScenario !== scenario)))) {
        host.textContent = "This forecast time is unavailable. Choose another time on the map.";
        return;
      }
      const rows = entries.map(entry => {
        const missing = entry.isMissingTimelineFrame || entry.isMissingObservedHour;
        const stage = forecast && !missing ? getStageValue(entry) : null;
        return {
          time: chartTime(entry, mode), date: entry.observedDate || date,
          peak: mode === "observed" && isCrestOnly(entry),
          dailyPeak: entry.observationInterval === "daily",
          interval: entry.timelineIntervalMinutes === 60 || entry.observationInterval === "1hour" ? 60 : 15,
          stage: Number.isFinite(stage) ? convertStageForDisplay(stage) : null,
          band: Number.isFinite(stage) ? classifyFloodStageForDisplay(stage) : null,
          depth: null, missing
        };
      });
      let usable = rows.filter(row => Number.isFinite(row.time));
      if (forecast && !usable.some(row => Number.isFinite(row.stage))) {
        host.textContent = "No forecast for this selection.";
        return;
      }
      const state = {time: selectedTime, field: "depth", ceiling: 6, depthNote: "Loading…"};
      function render() {
        if (!open()) return;
        const active = document.activeElement;
        const focus = !host.contains(active) ? null : active.matches("input") ? "input"
          : active.dataset.view ? `[data-view="${active.dataset.view}"]` : ".point-peak";
        host.removeAttribute("role");
        plotPointDepths(host, usable, state, mode);
        if (focus) host.querySelector(focus)?.focus({preventScroll:true});
      }
      let resizeFrame;
      const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(render);
      };
      function watchSize() {
        window.addEventListener("resize", onResize);
        dialog.addEventListener("close", () => {
          window.removeEventListener("resize", onResize);
          cancelAnimationFrame(resizeFrame);
        }, { once: true });
      }

      // The town forecast does not depend on the selected cell's depth table.
      // Keep it usable even when that table is slow, missing or outside the grid.
      if (forecast) {
        state.from = Math.max(Date.now(), usable[0].time);
        state.datum = getDatumLabel();
        const thresholds = getCurrentFloodThresholdsForDatum();
        state.limits = bands.map(key => Number(thresholds[key]));
        if (state.limits.some((v,i) => !Number.isFinite(v) || (i && v <= state.limits[i-1]))) {
          throw new Error("Invalid town flood stages");
        }
        state.town = floodOutlook(usable, state.from, state.limits, false);
        render();
        watchSize();
      }
      try {
        const sample = await sampleDepthModel(location.lat, location.lng, true);
        if (!open()) return;
        if (!sample) {
          if (!forecast) {
            host.textContent = "Outside modeled coverage.";
            return;
          }
          state.depthNote = "Outside modeled coverage";
        } else {
          await prepareStreetRetentionSample(sample, location, entries);
          if (!open()) return;
          rows.forEach((row, i) => {
            if (row.missing || (forecast && !Number.isFinite(row.stage))) return;
            const depth = getPointDepthForHydraulicEntry(sample, entries[i]);
            if (Number.isFinite(depth) && depth >= 0) row.depth = depth;
          });
          state.depthNote = "No estimate";
        }
      } catch (error) {
        if (!forecast) throw error;
        state.depthNote = "Depth unavailable";
        console.warn("Local forecast depth could not be loaded.", error);
      }
      if (!open()) return;
      if (!usable.length) usable = rows.filter(row => row.peak && row.date && Number.isFinite(row.depth)).slice(0, 1);
      state.hasDepth = usable.some(row => Number.isFinite(row.depth));
      state.ceiling = Math.max(6, ...usable.map(row => row.depth ?? 0));
      if (forecast) {
        indexPointPeaks(usable);
        state.local = floodOutlook(usable, state.from, state.limits, true);
        if (state.field === "depth") {
          render();
          return;
        }
        // Keep the user's time, focus and slider if they opened Town stage
        // while the local point table was loading.
        const toggle = host.querySelector('[data-view="depth"]');
        if (toggle) toggle.disabled = !state.hasDepth;
        if (state.ceiling > 6) host.querySelector(".point-depth-scale").outerHTML = floodScene(state.ceiling);
        const row = usable.find(item => item.time === state.time) || usable[0];
        const value = writeReading(host, row, mode, state);
        host.querySelector("input")?.setAttribute("aria-valuetext", value);
      } else {
        render();
        watchSize();
      }
    } catch (error) {
      if (open()) host.textContent = mode === "forecast" ? "Forecast unavailable. Close and try again."
        : "Depth unavailable. Close and try again.";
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
