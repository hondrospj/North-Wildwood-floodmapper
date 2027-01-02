    const MAX_FORECAST_SOURCE_AGE_MS = 72 * 60 * 60 * 1000;
    let forecastFreshnessTimer = null;

    function getForecastFreshness(data, now = Date.now()) {
      const end = Date.parse(data?.forecastEndUtc || "");
      const cycle = Date.parse(data?.petssCycleUtc || "");
      if (end <= now) return { state: "expired", timestamp: data.forecastEndUtc };
      const staleAt = cycle + MAX_FORECAST_SOURCE_AGE_MS + 1;
      if (staleAt <= now) return { state: "stale", timestamp: data.petssCycleUtc, nextCheck: end };
      return { state: null, nextCheck: Math.min(
        Number.isFinite(end) ? end : Infinity,
        Number.isFinite(staleAt) ? staleAt : Infinity
      ) };
    }

    function getForecastSourceForNotice() {
      return currentFloodLayer?._floodmapperFrame?.forecastSource || forecastData;
    }

    function scheduleForecastFreshnessNotice() {
      if (forecastFreshnessTimer !== null) window.clearTimeout(forecastFreshnessTimer);
      forecastFreshnessTimer = null;
      updateFloodFrameStatus();
      if (currentDataMode !== "forecast") return;
      const now = Date.now();
      const { nextCheck } = getForecastFreshness(getForecastSourceForNotice(), now);
      if (Number.isFinite(nextCheck) && nextCheck > now) {
        forecastFreshnessTimer = window.setTimeout(scheduleForecastFreshnessNotice, Math.min(nextCheck - now, 0x7fffffff));
      }
    }

    async function loadForecast(preferredEntry = null, options = {}) {
      const floodSelectionToken = lastRenderToken;
      const generation = options.generation ?? ++selectionGeneration;
      if (generation !== selectionGeneration) return false;
      loadForecast.pendingSelectionGeneration = generation;
      const previousForecastData = forecastData;
      let keptCachedReplay = false;
      let expiredAt = null;
      try {
      const hasUsableScenario = (data, scenario) => {
        const hours = getForecastScenarioHours(data, scenario);
        if (!hours.length) return false;
        const times = hours.map(entryTimeMs);
        // Published scenarios are hourly. Older bare hours arrays used by
        // the calendar can have irregular spacing and no declared horizon.
        const hourly = data.scenarioForecasts || data.forecasts ||
          data.forecastStartUtc != null || data.forecastEndUtc != null;
        return (data.forecastStartUtc == null || times[0] === Date.parse(data.forecastStartUtc)) &&
          (data.forecastEndUtc == null || times.at(-1) === Date.parse(data.forecastEndUtc)) &&
          hours.every((entry, index) => {
            const stage = getStageValue(entry);
            return Number.isFinite(stage) && Math.abs(stage) < 50 && Number.isFinite(times[index]) &&
              (index === 0 || (hourly ? times[index] - times[index - 1] === 3600000 : times[index] > times[index - 1]));
          });
      };
      if (!forecastData || options.forceRefresh ||
          (!physicsForecastApplies() && !hasUsableScenario(forecastData, currentForecastScenario))) {
        if (currentViewType !== "forecast") {
          // Retain the previous image while data loads, but its timeline must
          // not be rendered under the Forecast selection.
          currentViewType = "forecast";
          currentRawSeriesHours = [];
          currentSeriesHours = [];
          currentHourIndex = 0;
          currentSelectedLabel = getForecastScenarioLabel();
          currentSelectedSubLabel = "";
          syncSliderBounds();
          renderSelectionMeta(null, null, null);
          document.getElementById("stageSubText").textContent = "";
          renderTimelineMeta();
          renderTimelineDays();
        }
        try {
          const source = globalThis.floodmapperStartupForecast;
          let payload;
          if (source?.url === FORECAST_URL && source.request) {
            const pending = source.request;
            source.request = null;
            const { data, error } = await pending;
            if (error) throw error;
            payload = data;
          } else if (source?.url === FORECAST_URL && typeof source.load === "function") {
            payload = await source.load();
          } else {
            payload = await fetchJson(FORECAST_URL, { cache: "no-cache" });
          }
          if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return false;
          const scenarios = Object.keys(FORECAST_SCENARIOS);
          const usable = new Set(scenarios.filter(scenario => hasUsableScenario(payload, scenario)));
          if (!usable.size || scenarios.some(scenario => !usable.has(scenario) && hasUsableScenario(previousForecastData, scenario))) {
            throw new Error("The forecast response is missing usable scenario data.");
          }
          // On first load, keep the valid curves but hide malformed ones from
          // both playback and export, including the legacy mean fallback.
          if (usable.size !== scenarios.length) {
            const scenarioForecasts = { ...payload.scenarioForecasts };
            for (const scenario of scenarios) {
              if (!usable.has(scenario)) scenarioForecasts[scenario] = { hours: [] };
            }
            payload = { ...payload, scenarioForecasts };
          }
          // Do not open the last hour of expired guidance as a current forecast.
          // The same guard covers a first load, cached startup request and retry.
          if (Date.parse(payload.forecastEndUtc || "") <= Date.now()) {
            expiredAt = payload.forecastEndUtc;
            throw new Error("Forecast coverage has ended.");
          }
          if (options.retryStale) {
            const cycle = Date.parse(payload.petssCycleUtc || "");
            const issued = Date.parse(payload.issuedUtc || "");
            const end = Date.parse(payload.forecastEndUtc || "");
            if (![cycle, issued, end].every(Number.isFinite) || cycle > issued || end <= issued ||
                issued - Date.now() > 60 * 60 * 1000 || cycle < Date.parse(previousForecastData?.petssCycleUtc || "") ||
                getForecastFreshness(payload).state) {
              throw new Error("The updated forecast guidance has no usable current coverage.");
            }
            // A publisher may still be rendering the next cycle. Keep the
            // user's selected time if the server returns the same guidance.
            keptCachedReplay = cycle === Date.parse(previousForecastData?.petssCycleUtc || "") &&
              issued === Date.parse(previousForecastData?.issuedUtc || "");
          }
          forecastData = payload;
          scheduleForecastFreshnessNotice();
        } catch (error) {
          if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return false;
          if (!options.retryStale || !hasUsableScenario(previousForecastData, currentForecastScenario)) throw error;
          if (Date.parse(previousForecastData.forecastEndUtc || "") <= Date.now()) {
            expiredAt = previousForecastData.forecastEndUtc;
            throw error;
          }
          keptCachedReplay = true;
        }
      }
      if (!options.deferPhysicsCatalog && (!Object.keys(physicsForecastManifests).length || options.forceRefresh)) {
        await loadPhysicsForecast(Boolean(options.forceRefresh)).catch(error => {
          if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return;
          console.warn("Physics forecast is not published yet; using the phase-aware atlas.", error);
          physicsForecastManifests = {};
        });
      }
      if (generation !== selectionGeneration) return;
      if (floodSelectionToken !== lastRenderToken) return false;
      clearExportAvailabilityCache();
      const physicsSeries = getPhysicsForecastDisplaySeries();
      if (physicsSeries) {
        currentRawSeriesHours = annotateHydraulicSeries(
          getActivePhysicsManifest().frames.map(physicsFrameToForecastEntry)
        );
        currentSeriesHours = physicsSeries;
      } else {
        currentRawSeriesHours = buildForecastCanonicalSeries(getActiveForecastHours());
        currentSeriesHours = buildForecastDisplaySeries(currentRawSeriesHours);
      }
      currentViewType = "forecast";
      currentSelectedLabel = getForecastScenarioLabel();
      currentSelectedSubLabel = getForecastScenarioPercentileLabel();

      syncSliderBounds();
      if (!currentSeriesHours.length) {
        // Do not leave another scenario's flood image under this selection's label.
        currentHourIndex = 0;
        document.getElementById("hourSlider").value = "0";
        clearFloodLayer();
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = "No forecast available for this selection";
        renderTimelineMeta();
        toast(`${getForecastScenarioLabel()} forecast unavailable.`);
        return false;
      }
      const currentTimeEntry = options.selectCurrent ? { timeUtc: new Date().toISOString() } : null;
      const selectionEntry = options.retryStale && !keptCachedReplay ? currentTimeEntry : preferredEntry || currentTimeEntry;
      // An adjacent day's peak can be closer to the selected hour. Match the
      // New York date first, including when switching scenario or cadence.
      const selectedDay = selectionEntry && currentSeriesHours[0]?.dailyMaximumKind === "forecast"
        ? selectionEntry.observedDate || formatNyLocalIso(getEntryESTDate(selectionEntry)).slice(0, 10)
        : null;
      const sameDay = selectedDay ? currentSeriesHours.findIndex(entry => entry.observedDate === selectedDay) : -1;
      currentHourIndex = sameDay >= 0 ? sameDay
        : selectionEntry ? findClosestEntryIndex(currentSeriesHours, selectionEntry) : getPeakHourIndex(currentSeriesHours);
      document.getElementById("hourSlider").value = String(currentHourIndex);
      } catch (error) {
        if (floodSelectionToken !== lastRenderToken) return false;
        if (generation !== selectionGeneration) return false;
        forecastData = expiredAt ? null : previousForecastData;
        currentRawSeriesHours = [];
        currentSeriesHours = [];
        currentHourIndex = 0;
        currentViewType = "forecast";
        currentSelectedLabel = getForecastScenarioLabel();
        currentSelectedSubLabel = getForecastScenarioPercentileLabel();
        syncSliderBounds();
        document.getElementById("hourSlider").value = "0";
        clearFloodLayer();
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = "Forecast could not load";
        renderTimelineMeta();
        if (typeof reportFloodFrameFailure === "function") reportFloodFrameFailure();
        const message = expiredAt
          ? `Forecast expired ${formatFixedESTFromUtc(expiredAt, true)}. Select Forecast to refresh.`
          : "Forecast could not load. Try another selection or reload.";
        if (typeof setFloodFrameStatus === "function") setFloodFrameStatus(message, "error");
        if (!expiredAt) toast(message);
        return false;
      } finally {
        if (loadForecast.pendingSelectionGeneration === generation) loadForecast.pendingSelectionGeneration = null;
      }
    }


    function dateKeyToUtcMs(dateKey) {
      const match = String(dateKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return NaN;
      return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }

    function addDaysToDateKey(dateKey, days) {
      const ms = dateKeyToUtcMs(dateKey);
      if (!Number.isFinite(ms)) return null;
      const d = new Date(ms + Number(days || 0) * 86400000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }

    function compareDateKeys(a, b) {
      const ams = dateKeyToUtcMs(a);
      const bms = dateKeyToUtcMs(b);
      if (!Number.isFinite(ams) || !Number.isFinite(bms)) return String(a || "").localeCompare(String(b || ""));
      return ams - bms;
    }

    function getTodayNyDateKey() {
      const parts = getNyParts(new Date());
      if (!parts) return new Date().toISOString().slice(0, 10);
      return `${parts.year}-${parts.month}-${parts.day}`;
    }

    function getObservedArchiveLatestDateKey() {
      const archiveEnd = String(observedData?.archiveEndDate || observedData?.endDate || "").slice(0, 10);
      let latest = /^\d{4}-\d{2}-\d{2}$/.test(archiveEnd) ? archiveEnd : null;
      const days = Array.isArray(observedData?.days) ? observedData.days : [];
      for (const day of days) {
        const date = String(day?.date || "").slice(0, 10);
        if ((!latest || date > latest) && /^\d{4}-\d{2}-\d{2}$/.test(date)) latest = date;
      }
      return latest;
    }

    function makeObservedPlaceholderDay(dateKey) {
      return {
        date: dateKey,
        classification: "none",
        peakNAVD88: null,
        generatedPlaceholderDay: true,
        source: "frontend-calendar-fill",
        hours: []
      };
    }

    function addOrMergeObservedDayRecord(dayRecord) {
      if (!dayRecord || !/^\d{4}-\d{2}-\d{2}$/.test(String(dayRecord.date || ""))) return;
      if (!observedData || typeof observedData !== "object") observedData = {};
      if (!Array.isArray(observedData.days)) observedData.days = [];

      const nextHours = Array.isArray(dayRecord.hours) ? dayRecord.hours : [];
      const existingIndex = observedData.days.findIndex(day => String(day?.date || "") === dayRecord.date);
      if (existingIndex < 0) {
        observedData.days.push(dayRecord);
        return;
      }

      const existing = observedData.days[existingIndex] || {};
      const existingHours = Array.isArray(existing.hours) ? existing.hours : [];
      if (dayRecord.liveBackfilled) {
        // Repeated IV responses may correct an existing reading or contain
        // fewer readings. Reconcile by instant, retaining earlier valid data.
        const byTime = new Map();
        [...existingHours, ...nextHours].forEach(hour => {
          const time = entryTimeMs(hour);
          if (Number.isFinite(time) && Number.isFinite(getStageValue(hour))) byTime.set(time, hour);
        });
        const hours = Array.from(byTime.entries()).sort((a, b) => a[0] - b[0]).map(([, hour]) => hour);
        const indexedPeak = existing.liveBackfilled ? existing.liveBackfillIndexedPeakNAVD88 : existing.peakNAVD88;
        const next = { ...existing, ...dayRecord, hours, timelineRawHours: hours,
          liveBackfillIndexedPeakNAVD88: indexedPeak, generatedPlaceholderDay: false };
        const stages = [...hours, ...getObservedSourceHoursForDay(next)].map(getStageValue).filter(Number.isFinite);
        // The detailed shard may still be loading. A partial IV response
        // cannot erase the published daily peak while only the index is loaded.
        if (!observed15MinuteDaysByDate.has(dayRecord.date) && Number.isFinite(indexedPeak)) stages.push(indexedPeak);
        next.peakNAVD88 = stages.length ? Math.max(...stages) : existing.peakNAVD88;
        next.classification = classifyFloodStage(next.peakNAVD88);
        observedData.days[existingIndex] = next;
        return;
      }
      const existingValid = existingHours.filter(hour => Number.isFinite(getStageValue(hour))).length;
      const nextValid = nextHours.filter(hour => Number.isFinite(getStageValue(hour))).length;

      if (existing.generatedPlaceholderDay || nextValid > existingValid) {
        observedData.days[existingIndex] = { ...existing, ...dayRecord };
      }
    }

    function getUsgsObservedParameterCd() {
      return TOWN_CONFIG?.observed?.usgsParameterCd || TOWN_CONFIG?.site?.usgsParameterCd || "";
    }

    function getUsgsObservedSiteId() {
      return TOWN_CONFIG?.observed?.usgsGaugeId || TOWN_CONFIG?.site?.usgsGaugeId || SITE_CONFIG?.usgsGaugeId || "";
    }

    function normalizeUsgsIvObservedDays(data, startMs = -Infinity, endMs = Infinity) {
      const rows = new Map();
      const stationId = String(getUsgsObservedSiteId());
      const parameterCd = String(getUsgsObservedParameterCd());
      const seriesList = Array.isArray(data?.value?.timeSeries) ? data.value.timeSeries : [];
      seriesList.forEach(series => {
        const sites = series?.sourceInfo?.siteCode;
        const parameters = series?.variable?.variableCode;
        if (Array.isArray(sites) && sites.length && stationId && !sites.some(code => String(code?.value) === stationId)) return;
        if (Array.isArray(parameters) && parameters.length && parameterCd &&
            !parameters.some(code => String(code?.value) === parameterCd)) return;
        const unit = series?.variable?.unit?.unitCode;
        if (unit != null && unit !== "ft") return;
        const noDataValue = normalizeStageValue(series?.variable?.noDataValue);
        const valueGroups = Array.isArray(series?.values) ? series.values : [];
        valueGroups.forEach(group => {
          const values = Array.isArray(group?.value) ? group.value : [];
          values.forEach(item => {
            const n = normalizeStageValue(item?.value);
            const dtRaw = item?.dateTime;
            if (!Number.isFinite(n) || Math.abs(n) >= 100 || n === noDataValue || typeof dtRaw !== "string" ||
                !/(?:Z|[+-]\d{2}:\d{2})$/i.test(dtRaw)) return;
            const dt = new Date(dtRaw);
            if (!Number.isFinite(dt.getTime()) || dt.getTime() < startMs || dt.getTime() > endMs) return;
            const localIso = formatNyLocalIso(dt);
            const timeUtc = dt.toISOString();
            const dateKey = localIso.slice(0, 10);
            const hourIndex = Number(localIso.slice(11, 13));
            const minuteIndex = Number(localIso.slice(14, 16));
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isInteger(hourIndex) || !Number.isInteger(minuteIndex)) return;
            rows.set(timeUtc, {
              displayTimeEST: localIso,
              displayTimeUtc: timeUtc,
              timeUtc,
              observedDate: dateKey,
              hourIndex,
              minuteIndex,
              navd88StageFt: n,
              stageFt: n,
              value: n,
              observationInterval: "instantaneous",
              source: "usgs-iv-live",
              sourceStationId: stationId,
              sourceResolutionMinutes: 6,
              observationQuality: "M",
              isMeasuredQuarterHourArchive: minuteIndex % 15 === 0 && dt.getUTCSeconds() === 0 && dt.getUTCMilliseconds() === 0,
              isInterpolatedTimelineFrame: false,
              isLiveObservedBackfill: true,
              isMissingObservedHour: false
            });
          });
        });
      });

      const byDate = new Map();
      [...rows.values()]
        .sort((a, b) => a.timeUtc.localeCompare(b.timeUtc))
        .forEach(row => {
          if (!byDate.has(row.observedDate)) byDate.set(row.observedDate, []);
          byDate.get(row.observedDate).push(row);
        });

      return Array.from(byDate.entries()).map(([date, hours]) => {
        const stages = hours.map(getStageValue).filter(Number.isFinite);
        const peak = stages.length ? Math.max(...stages) : null;
        return {
          date,
          classification: classifyFloodEntries(hours),
          peakNAVD88: peak,
          source: "usgs-iv-live",
          liveBackfilled: true,
          hours
        };
      });
    }

    async function fetchRecentUsgsObservedDays(startDate, endDate) {
      const site = getUsgsObservedSiteId();
      if (!site || !startDate || !endDate || compareDateKeys(startDate, endDate) > 0) return [];
      const url = new URL("https://waterservices.usgs.gov/nwis/iv/");
      const startInstant = parseStoredLocalNyToDate(startDate + "T00:00");
      const endOfDayInstant = parseStoredLocalNyToDate(endDate + "T23:59");
      const endInstant = endOfDayInstant && endOfDayInstant.getTime() < Date.now() ? endOfDayInstant : new Date();
      url.searchParams.set("format", "json");
      url.searchParams.set("sites", site);
      url.searchParams.set("parameterCd", getUsgsObservedParameterCd());
      const usgsIso = value => value.toISOString().replace(/\.\d{3}Z$/, "Z");
      url.searchParams.set("startDT", startInstant ? usgsIso(startInstant) : startDate);
      url.searchParams.set("endDT", usgsIso(endInstant));
      url.searchParams.set("siteStatus", "all");
      const data = await fetchJson(url.href, { timeoutMs: 15000 });
      return normalizeUsgsIvObservedDays(data, startInstant?.getTime(), endInstant.getTime());
    }

    function ensureObservedDatePlaceholders(startDate, endDate) {
      if (!startDate || !endDate || compareDateKeys(startDate, endDate) > 0) return;
      if (!Array.isArray(observedData.days)) observedData.days = [];
      const existing = new Map(observedData.days.map(day => [day?.date, day]));
      let firstGap = null;
      let cursor = startDate;
      while (cursor && compareDateKeys(cursor, endDate) <= 0) {
        const day = existing.get(cursor);
        if (!day) observedData.days.push(makeObservedPlaceholderDay(cursor));
        if (!firstGap && (!day || day.generatedPlaceholderDay)) firstGap = cursor;
        cursor = addDaysToDateKey(cursor, 1);
      }
      return firstGap;
    }

    async function extendObservedArchiveThroughToday() {
      if (!observedData || typeof observedData !== "object") return;
      const generation = archiveGeneration;
      const today = getTodayNyDateKey();
      const latest = getObservedArchiveLatestDateKey();
      if (!today || (latest && compareDateKeys(latest, today) > 0)) return;

      // The last published day may end partway through the day. Keep its date
      // separate from the calendar end, which advances even on a failed fetch.
      const archive = observedData;
      let refresh = archive.liveObservedRefresh;
      if (!refresh || refresh.generation !== generation) {
        refresh = archive.liveObservedRefresh = {
          generation, date: today, publishedEndDate: observed15MinuteData?.archiveEndDate || latest || today,
          nextRefreshAt: 0, promise: null
        };
      }
      if (refresh.promise) return refresh.promise;
      if (refresh.date === today && Date.now() < refresh.nextRefreshAt) return;
      const publishedEndDate = refresh.publishedEndDate;
      let startDate = today;
      if (publishedEndDate && compareDateKeys(publishedEndDate, today) < 0) {
        // Include the published tail on first load. Later refreshes only need
        // a one-day overlap to pick up late readings across local midnight.
        startDate = refresh.nextRefreshAt ? addDaysToDateKey(today, -1) : publishedEndDate;
        if (refresh.date < startDate) startDate = refresh.date;
      }
      if (refresh.retryStartDate && compareDateKeys(refresh.retryStartDate, startDate) < 0) startDate = refresh.retryStartDate;
      refresh.date = today;

      const request = (async () => {
        let succeeded = false;
        let hasReadings = false;
        try {
          const liveDays = await fetchRecentUsgsObservedDays(startDate, today);
          if (generation !== archiveGeneration || archive !== observedData) return false;
          liveDays.forEach(addOrMergeObservedDayRecord);
          hasReadings = liveDays.length > 0;
          succeeded = true;
        } catch (err) {
          if (generation !== archiveGeneration || archive !== observedData) return false;
          console.warn("Observed live USGS backfill failed; filling calendar placeholders through today.", err);
        }

        const firstGap = ensureObservedDatePlaceholders(startDate, today);
        archive.archiveEndDate = today;
        archive.endDate = today;
        observedDaysCache = null;
        clearExportAvailabilityCache();
        // A successful response may cover only part of the requested range.
        // Resume at the first unresolved day until those readings arrive.
        refresh.retryStartDate = hasReadings ? firstGap : startDate;
        refresh.nextRefreshAt = Date.now() + (succeeded ? 15 * 60000 : 60000);
        return true;
      })().finally(() => {
        if (refresh.promise === request) refresh.promise = null;
      });
      refresh.promise = request;
      return request;
    }

    async function loadObserved() {
      const generation = archiveGeneration;
      if (!observedData) {
        const compactArchive = await ensureObserved15MinuteArchive();
        if (generation !== archiveGeneration) return false;
        observedData = buildObservedIndexFrom15MinuteArchive(compactArchive);
        observedDaysCache = null;
        clearExportAvailabilityCache();
      }

      const liveUpdate = extendObservedArchiveThroughToday();
      const historicalUpdate = historicTopTideEntries.length ? null : loadHistoricalTopTides().catch(error => {
        console.warn("Historical high tides are unavailable; keeping the published calendar dates.", error);
      });
      const status = document.getElementById("observedCalendarFreshness");
      try {
        if (currentDataMode === "observed" && observedData.days?.length) {
          observedMonthKeys = buildObservedMonthKeysFromDays(observedData.days);
          if (!observedMonthKeys.includes(currentMonthKey)) currentMonthKey = observedMonthKeys.at(-1);
          if (currentMonthKey) {
            if (status) {
              status.textContent = "Checking for newer tide readings…";
              status.hidden = false;
            }
            await renderCalendar();
          }
        }
        await Promise.all([liveUpdate, historicalUpdate]);
      } finally {
        if (generation === archiveGeneration && status) status.hidden = true;
      }
      if (generation !== archiveGeneration) return false;
      mergeHistoricalCrestsIntoObservedIndex();

      const days = getObservedDays();
      observedMonthKeys = buildObservedMonthKeysFromDays(days);
      topTideEvents = buildTopTideEvents();
      renderTopTides();

      if (!currentMonthKey) {
        currentMonthKey =
          observedData.archiveEndDate?.slice(0, 7) ||
          (days.length ? days[days.length - 1].date.slice(0, 7) : null) ||
          (observedMonthKeys.length ? observedMonthKeys[observedMonthKeys.length - 1] : null);
      }

      if (currentDataMode === "observed") await renderCalendar();
      else populateCalendarSelectors();
      scheduleLewesArchiveIndexWarmup();
    }


