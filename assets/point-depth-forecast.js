// Show one selected forecast depth. Historical and modeled views retain their time series.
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

  // Front elevation. One inch is three SVG units. Ground is y=216, so a
  // six-foot person's head is y=0 and each foot of water is 36 units high.
  // Representative midsize sedan, using the Honda Accord's body dimensions
  // (73.3 x 57.1 in), 63 in front track and 5.3 in unladen ground clearance.
  // https://automobiles.honda.com/accord-sedan/specs-features-trim-comparison
  function floodScene(depth) {
    const height = 36 * depth;
    const surface = 216 - height;
    const top = Math.min(0, surface) - 12;
    return `<svg class="point-scene" viewBox="0 ${top} 384 ${225 - top}" role="img"
        aria-label="Water depth beside a sedan 4 feet 9 inches tall and a six-foot person" focusable="false">
      <defs>
        <linearGradient id="point-body" x2="0" y2="1">
          <stop stop-color="#e9f3ff"/><stop offset=".32" stop-color="#8aa4c3"/>
          <stop offset=".58" stop-color="#d5e4f6"/><stop offset="1" stop-color="#7088a6"/>
        </linearGradient>
        <linearGradient id="point-glass" x1=".25" y1="0" x2=".6" y2="1">
          <stop stop-color="#617e9f"/><stop offset=".55" stop-color="#2c465f"/><stop offset="1" stop-color="#12233b"/>
        </linearGradient>
        <linearGradient id="point-hood" x2="0" y2="1">
          <stop stop-color="#9bb6d4"/><stop offset=".58" stop-color="#e6f1fc"/><stop offset="1" stop-color="#c1d6ef"/>
        </linearGradient>
        <linearGradient id="point-bumper" x2="0" y2="1">
          <stop stop-color="#9eb8d7"/><stop offset=".35" stop-color="#edf7ff"/><stop offset=".9" stop-color="#a3b9d4"/><stop offset="1" stop-color="#667f9e"/>
        </linearGradient>
        <linearGradient id="point-water-fill" x2="0" y2="1">
          <stop stop-color="#29d8fc" stop-opacity=".53"/><stop offset="1" stop-color="#0586e9" stop-opacity=".72"/>
        </linearGradient>
      </defs>
      <path d="M0 216H384" stroke="#7992ad" stroke-opacity=".55"/>
      <g class="point-car" transform="translate(141 0)">
        <g id="point-tire">
          <rect x="-108" y="148" width="27" height="68" rx="4" fill="#59708a"/>
          <rect x="-107" y="149" width="25" height="66" rx="3" fill="#070e19"/>
        </g>
        <use href="#point-tire" transform="scale(-1 1)"/>
        <path d="M-103 196V213M-98 196V213M-91 196V213M91 196V213M98 196V213M103 196V213" stroke="#263448" stroke-width="1.5"/>
        <path fill="#081424" d="M-105 130H105V196L78 200.1H-78L-105 196Z"/>
        <g id="point-mirror">
          <path fill="#405674" d="M-83 109L-118 101Q-128 99-127 90Q-114 87-106 96L-88 100Z"/>
          <path fill="url(#point-body)" d="M-106 96L-127 93Q-129 88-125 86Q-116 83-108 84Q-104 85-106 96Z"/>
          <path fill="#ffe5ac" d="M-127 93L-107 95V97L-126 95Z"/>
        </g>
        <use href="#point-mirror" transform="scale(-1 1)"/>
        <path fill="url(#point-body)" d="M-100 120L-79 65Q-75 53-64 50Q-46 44.7 0 44.7T64 50Q75 53 79 65L100 120Z"/>
        <path fill="#0c1b2d" d="M-94 105L-74 63Q-71 56-62 55Q0 46 62 55Q71 56 74 63L94 105Z"/>
        <path fill="url(#point-glass)" d="M-89 102L-70 65Q-67 59-61 58Q0 51 61 58Q67 59 70 65L89 102Z"/>
        <path fill="#0b1b2f" opacity=".76" d="M-59 102V84Q-59 78-53 78H-38Q-33 78-33 84V102ZM33 102V84Q33 78 38 78H53Q59 78 59 84V102Z"/>
        <path d="M29 103A16 16 0 0 1 61 103" fill="none" stroke="#0a192b" stroke-width="4"/>
        <path fill="#d6eeff" opacity=".14" d="M-50 57L-25 55L-64 102H-85ZM-18 55H-11L-49 102H-56ZM56 58L66 60L29 102H19Z"/>
        <path d="M0 54V64" stroke="#091828" stroke-width="4"/>
        <rect x="-12" y="62" width="24" height="6" rx="2" fill="#0a1729"/>
        <path fill="url(#point-bumper)" d="M-109.95 155L-108 126Q-106 111-90 102Q0 95 90 102Q106 111 108 126L109.95 155L108 185Q107 194 100 195L76 197H-76L-100 195Q-107 194-108 185Z"/>
        <path fill="url(#point-hood)" d="M-96 108L-89 102Q0 97 89 102L96 108L64 127Q0 134-64 127Z"/>
        <path fill="#819ab8" d="M-85 103L-75 102L-54 127ZM85 103L75 102L54 127Z"/>
        <path d="M-60 128Q0 134 60 128L48 151Q0 155-48 151Z" fill="#0d1b2b"/>
        <path d="M-55 135H55M-52 141H52M-49 147H49" stroke="#354a63" stroke-width="2"/>
        <path d="M-50 160H50L66 190H-66Z" fill="#0c1b30"/>
        <path d="M-51 169H51M-55 176H55M-59 183H59" stroke="#30435c" stroke-width="2"/>
        <rect x="-18" y="159" width="36" height="17" fill="#e2eaf6" stroke="#506580" stroke-width="1.5" rx="2"/>
        <g id="point-lamp">
          <path fill="#263e59" d="M-106 119L-58 128L-48 148L-98 141Q-105 138-106 119Z"/>
          <path fill="#effbff" d="M-102 124L-62 131L-57 139L-95 134Z"/>
          <path d="M-102 131L-97 138L-54 144" stroke="#c3ebff" stroke-width="2.4" fill="none"/>
          <path fill="#ffb755" d="M-105 124L-101 125L-97 134L-102 133Z"/>
          <path fill="#1b2e44" d="M-103 155L-77 159L-69 188L-101 184Z"/>
          <path d="M-96 162L-82 164L-77 181" stroke="#8caac5" stroke-width="3" fill="none"/>
          <path d="M-105 188L-68 193H0" stroke="#dae8f9" stroke-width="2" fill="none"/>
        </g>
        <use href="#point-lamp" transform="scale(-1 1)"/>
      </g>
      <g class="point-person" transform="translate(320 0)">
        <path fill="#e9f1fb" d="M-19 201H-7L-6 213Q-6 216-9 216H-28Q-30 212-26 210L-20 206ZM7 201H19L20 206L26 210Q30 212 28 216H9Q6 216 6 213Z"/>
        <path fill="#91a7c5" d="M-28 214H-6V216H-28ZM6 214H28V216H6Z"/>
        <path fill="#6d86aa" d="M-21 98H21L22 123L20 158L20 181L19 205H6L4 163L0 125L-4 163L-6 205H-19L-20 181L-20 158L-22 123Z"/>
        <path fill="#435c80" d="M-21 98H21V113L5 112L13 160L10 205H6L4 163L0 125L-4 163L-6 205H-12L-10 163L-14 156L-10 156L-6 119L-21 112Z"/>
        <path fill="#ecb08a" d="M-33 102H-24L-23 110L-21 116Q-21 120-24 118L-26 115L-26 126Q-31 128-33 120L-34 114ZM33 102H24L23 110L21 116Q21 120 24 118L26 115V126Q31 128 33 120L34 114Z"/>
        <path fill="#db8e62" d="M-7 21H7L8 34L0 42L-8 34Z"/>
        <path fill="#efb48e" d="M-10 11Q-11 3 0 3T10 11V15Q14 13 11 20L9 21Q6 29 0 29T-9 21L-11 20Q-14 13-10 15Z"/>
        <path fill="#422f32" d="M-10 16L-12 9Q-13 0 0 0Q12 0 11 10L10 16L7 9Q1 12-7 9Z"/>
        <path d="M-5.5 15H-4M4 15H5.5M-2 23Q0 24 2 23" stroke="#633c35" stroke-width="1.3" stroke-linecap="round" fill="none"/>
        <path fill="#ffc166" d="M-8 31Q0 38 8 31L23 37Q28 39 29 47L33 76L34 106H24L21 81L18 62L19 84L22 106Q0 110-22 106L-19 84L-18 62L-21 81L-24 106H-34L-33 76L-29 47Q-28 39-23 37Z"/>
        <path fill="#d77936" d="M-18 54L-12 82L-16 100Q0 102 21 97L22 106Q0 110-22 106L-19 84ZM20 49L23 81L28 102L34 101V106H24L21 81L18 62Z"/>
        <path d="M-9 32Q0 42 9 32M0 38V106M-9 78L-16 86M9 78L16 86" stroke="#a65b30" stroke-width="1.8" fill="none"/>
        <path d="M-34 104H-24M24 104H34" stroke="#f29b4d" stroke-width="4"/>
      </g>
      <rect class="point-water" fill="url(#point-water-fill)" x="0" y="${surface}" width="384" height="${height}"/>
      <line class="point-waterline" x1="0" x2="384" y1="${surface}" y2="${surface}" stroke="#7af6ff" stroke-width="2" opacity="${height > 0 ? 1 : 0}"/>
    </svg>`;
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

  function continuous(a, b) {
    const gap = b.time - a.time;
    return !a.peak && !b.peak && gap > 0 && gap <= Math.min(a.interval, b.interval) * 60000;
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
    const label = writeTimestamp(stamp, row.time, mode === "observed");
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

  // The timeline below is only for reanalysis and modeled storms.
  function plotPointDepths(host, rows, state, mode) {
    const valid = rows.filter(row => Number.isFinite(row.depth));
    if (!valid.length) {
      host.textContent = "No depth estimate at this point.";
      return;
    }
    const reading = '<div class="point-forecast-reading"><strong></strong></div>';
    if (valid.length === 1) {
      host.innerHTML = reading;
      const row = valid[0];
      state.time = row.time;
      writeReading(host, row, mode);
      if (row.peak) {
        const note = document.createElement("small");
        note.textContent = (row.dailyPeak ? "Daily maximum only" : "Crest only") +
          (Number.isFinite(row.time) ? "" : " · time unknown");
        host.append(note);
      }
      return;
    }
    const width = Math.max(230, Math.min(620, Math.round(host.clientWidth) || 430));
    const shortLandscape = window.matchMedia("(max-height: 460px) and (orientation: landscape)").matches;
    const height = shortLandscape ? Math.max(80, Math.min(146, Math.round(window.innerHeight * .36)))
      : width < 400 ? 178 : 198;
    const left = 50, right = width - 10, bottom = height - (shortLandscape ? 21 : 28);
    const max = Math.max(...valid.map(row => row.depth));
    const top = Math.max(.5, Math.ceil(max * 2) / 2);
    const start = rows[0].time, end = rows[rows.length - 1].time;
    const x = time => left + (time - start) / Math.max(1, end - start) * (right - left);
    const y = level => bottom - (bottom - 10) * level / top;
    const runs = [];
    let run = [];
    for (const row of rows) {
      if (!Number.isFinite(row.depth)) {
        run = [];
        continue;
      }
      if (!run.length || !continuous(run.at(-1), row)) {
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
    const grid = [0, top / 2, top].map(level =>
      `<line x1="${left}" x2="${right}" y1="${y(level)}" y2="${y(level)}" class="point-forecast-grid"/>
       <text x="${left-6}" y="${y(level)+4}" text-anchor="end">${Number(level.toFixed(2))}${level === top ? " ft" : ""}</text>`).join("");
    const sliderLabel = mode === "observed" ? "Reanalysis time" : "Storm time";
    const description = "Estimated ground-level water depth in feet over time";
    host.innerHTML = `${reading}
      <div class="point-forecast-plot" style="--plot-left:${100*left/width}%;--plot-width:${100*(right-left)/width}%">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${description}">
        ${grid}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(row.depth)}" r="2"/>`).join("")}
        <line class="point-forecast-guide" y1="10" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        ${[start, end].map(t => `<text x="${x(t)}" y="${height - 5}" text-anchor="${t===start ? "start" : t===end ? "end" : "middle"}">${tick(t)}</text>`).join("")}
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
      state.time = row.time;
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
    select(Number.isFinite(state.time) ? nearest(state.time) : 0);
  }

  // A depth popup already owns the reading. A building popup has only a
  // location, so sample just the selected frame, without downloading a series.
  async function showSelectedDepth(host, trigger, location, entry, time, entries, scenario) {
    const reading = trigger.querySelector(".point-depth-inline");
    if (!Number.isFinite(time) || !entries.some(row => chartTime(row, "forecast") === time &&
        !row.isMissingTimelineFrame && Number.isFinite(getStageValue(row))) ||
        entries.some(row => (entry.coastalRun && row.coastalRun && row.coastalRun !== entry.coastalRun) ||
          (row.coastalScenario && row.coastalScenario !== scenario)) ||
        (reading?.hasAttribute("data-depth-frame") && Number(reading.dataset.depthFrame) !== lastRenderToken)) {
      host.textContent = "This forecast time is unavailable. Choose another time on the map.";
      return;
    }
    const header = host.closest("dialog").querySelector("header");
    writeTimestamp(header.querySelector("time"), time);
    let depth;
    if (reading) {
      depth = Number(reading.dataset.depthFt);
    } else {
      const sample = await sampleDepthModel(location.lat, location.lng, true);
      if (!host.isConnected) return;
      if (!sample) {
        host.textContent = "This point is outside modeled coverage.";
        return;
      }
      await prepareStreetRetentionSample(sample, location, [entry]);
      if (!host.isConnected) return;
      depth = getPointDepthForHydraulicEntry(sample, entry);
    }
    if (!Number.isFinite(depth) || depth < 0) {
      host.textContent = "Depth at this point is unavailable.";
      return;
    }
    header.querySelector("strong").textContent = formatDepthQueryValue(depth);
    host.innerHTML = floodScene(depth);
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
    previous?.remove();
    const dialog = document.createElement("dialog");
    dialog.className = "point-forecast-dialog";
    const forecast = mode === "forecast";
    // Native dialog focus management restores the popup control on close.
    dialog.setAttribute("aria-modal", "true");
    const title = window.getPointDepthChartTitle(mode);
    const hostLabel = forecast ? "Close visualization" : "Close chart";
    dialog.innerHTML = `<header>${forecast ? "<strong></strong>" : '<h2 id="point-forecast-title"></h2>'}<time></time>
      <button class="centered-close-control" type="button" autofocus aria-label="${hostLabel}">×</button></header>
      <div class="point-forecast-body" role="status">Loading depth…</div>`;
    if (forecast) {
      dialog.classList.add("point-outlook");
      dialog.setAttribute("aria-label", title);
    } else {
      dialog.setAttribute("aria-labelledby", "point-forecast-title");
      dialog.querySelector("h2").textContent = title;
    }
    const scenario = entry?.coastalScenario || currentForecastScenario;
    const host = dialog.querySelector(".point-forecast-body");
    (document.fullscreenElement || document.body).appendChild(dialog);
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    // WebKit can leave a tapped button unfocused. Give the native dialog
    // the correct popup control to restore when it closes.
    trigger.focus({preventScroll:true});
    dialog.showModal();
    const open = () => dialog.open && dialog.isConnected;
    try {
      if (forecast && (entry?.isPhysicsForecast || entry?.physicsFrame || entry?.physicsDailyMaximum)) {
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
      if (forecast) {
        await showSelectedDepth(host, trigger, location, entry, selectedTime, entries, scenario);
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
      const rows = entries.map(entry => {
        const depth = entry.isMissingTimelineFrame || entry.isMissingObservedHour ? null
          : getPointDepthForHydraulicEntry(sample, entry);
        return {
          time: chartTime(entry, mode), date: entry.observedDate || date,
          peak: mode === "observed" && isCrestOnly(entry),
          dailyPeak: entry.observationInterval === "daily",
          interval: entry.timelineIntervalMinutes === 60 || entry.observationInterval === "1hour" ? 60 : 15,
          depth: Number.isFinite(depth) && depth >= 0 ? depth : null
        };
      });
      let usable = rows.filter(row => Number.isFinite(row.time));
      if (!usable.length) usable = rows.filter(row => row.peak && row.date && Number.isFinite(row.depth)).slice(0, 1);
      const state = { time: selectedTime };
      function render() {
        if (!open()) return;
        const restoreSlider = document.activeElement === host.querySelector("input");
        host.removeAttribute("role");
        plotPointDepths(host, usable, state, mode);
        if (restoreSlider) host.querySelector("input")?.focus({preventScroll:true});
      }
      render();
      let resizeFrame;
      const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(render);
      };
      window.addEventListener("resize", onResize);
      dialog.addEventListener("close", () => {
        window.removeEventListener("resize", onResize);
        cancelAnimationFrame(resizeFrame);
      }, { once: true });
    } catch (error) {
      if (open()) host.textContent = mode === "forecast" ? "Forecast unavailable. Close and try again."
        : "Depth unavailable. Close and try again.";
      console.warn("Point depth could not be loaded.", error);
    }
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest?.("button.point-forecast-action");
    if (!trigger || !trigger.closest(".leaflet-popup,.maplibregl-popup")) return;
    event.stopPropagation();
    openPointChart(trigger);
  }, true);
})();
