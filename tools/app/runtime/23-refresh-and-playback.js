    let observedArchivePromise = null;
    let observedCalendarPreviewDays = null;

    function showObservedCalendarPreview() {
      if (currentDataMode !== "observed" || !observedCalendarPreviewDays?.length) return;
      observedMonthKeys = buildObservedMonthKeysFromDays(observedCalendarPreviewDays);
      if (!observedMonthKeys.includes(currentMonthKey)) currentMonthKey = observedMonthKeys.at(-1);
      const status = document.getElementById("observedCalendarFreshness");
      if (status) {
        status.textContent = "Loading the full tide archive…";
        status.hidden = false;
      }
      renderCalendar().catch(error => console.warn("The archive calendar could not be displayed.", error));
    }

    function warmRankedFloodArchive() {
      if (observedData) return Promise.resolve(observedData);
      // Keep the full calendar loading while the compact daily maxima unlock ranked replays.
      const fullArchive = warmObservedArchive();
      return Promise.any([ensureObserved15MinuteArchive(), fullArchive]);
    }

    function warmObservedArchive() {
      // Ranked replay can seed observedData from one index while both indexes are loading.
      if (observedArchivePromise) return observedArchivePromise;
      if (observedData) return Promise.resolve(observedData);
      const generation = archiveGeneration;
      const loadIndex = (load, buildIndex) => load().catch(() => null).then(archive => {
        if (!archive || generation !== archiveGeneration) return null;
        const index = buildIndex(archive);
        if (index.days.length && !observedCalendarPreviewDays) {
          observedCalendarPreviewDays = index.days;
          showObservedCalendarPreview();
        }
        return { archive, index };
      });
      const request = (async () => {
        const [compact, canonical] = await Promise.all([
          loadIndex(ensureObserved15MinuteArchive, buildObservedIndexFrom15MinuteArchive),
          loadIndex(ensureCanonicalDailyArchive, buildObservedIndexFromCanonical)
        ]);
        if (generation !== archiveGeneration) return null;
        observed15MinuteData = compact?.archive || null;
        observedData = canonical?.index || compact?.index || null;
        if (compact && canonical) mergeObservedArchiveIndex(compact.archive, "stone-harbor");
        if (observedData && lewesArchiveIndexData) mergeObservedArchiveIndex(lewesArchiveIndexData, "lewes");
        observedDaysCache = null;
        return observedData;
      })().finally(() => {
        if (observedArchivePromise !== request) return;
        observedArchivePromise = null;
        observedCalendarPreviewDays = null;
      });
      observedArchivePromise = request;
      return request;
    }

    async function warmBackgroundData({ waitForRefresh = true } = {}) {
      // Ranking may have loaded calendar dates before the user entered Past.
      showObservedCalendarPreview();
      if (backgroundDataPromise) {
        return waitForRefresh ? backgroundDataPromise : warmObservedArchive();
      }
      const generation = archiveGeneration;
      const archiveReady = warmObservedArchive();
      const request = (async () => {
        await archiveReady;
        if (generation !== archiveGeneration) return null;
        // Keep the rendered flood ranking selectable while the archive loads.
        if (observedData) {
          await loadObserved();
          if (generation !== archiveGeneration) return null;
        } else {
          topTideEvents = buildTopTideEvents();
          renderTopTides();
        }
        return observedData;
      })().then(result => {
        // Both optional source failures are converted to null above. Do not
        // retain that resolved-null request as a permanent successful warmup.
        if (!result && backgroundDataPromise === request) backgroundDataPromise = null;
        return result;
      }).catch(error => {
        if (backgroundDataPromise === request) backgroundDataPromise = null;
        console.warn("Background flood history loading will retry when requested.", error);
        return null;
      });
      backgroundDataPromise = request;
      return waitForRefresh ? request : archiveReady;
    }

    function scheduleTopTidesListWarmup() {
      const generation = archiveGeneration;
      scheduleTopTidesListWarmup.indexUnavailable = false;
      let paintedArchive;
      let painted = false;
      const rank = () => {
        if (generation !== archiveGeneration) return;
        const archive = observedData || observed15MinuteData;
        if (painted && archive === paintedArchive) return;
        painted = true;
        paintedArchive = archive;
        topTideEvents = buildTopTideEvents();
        renderTopTides();
      };
      const crests = loadHistoricalTopTides().then(rank).catch(error =>
        console.warn("Historical crest list will retry when selected.", error));
      // A closed phone drawer has no visible ranking. Show the small crest
      // list immediately, but only read both calendar archives on demand.
      function loadRankings() {
        if (generation !== archiveGeneration) return;
        scheduleTopTidesListWarmup.onReveal = null;
        Promise.all([crests, warmRankedFloodArchive()]).then(() => {
          if (generation !== archiveGeneration) return;
          rank();
          if (topTideEvents.length && canPrefetchMapData()) prefetchRankedFlood(topTideEvents[0]);
        }).catch(error => console.warn("Flood archive will retry when selected.", error));
        Promise.all([crests, warmObservedArchive()]).then(([, archive]) => {
          if (generation !== archiveGeneration) return;
          if (archive) rank();
          else {
            scheduleTopTidesListWarmup.indexUnavailable = true;
            renderTopTidesModal();
          }
        }).catch(error => console.warn("Full flood rankings will retry when selected.", error));
      }
      if (isCompactFloodmapperLayout() && !document.body.classList.contains("mobile-controls-open")) {
        scheduleTopTidesListWarmup.onReveal = loadRankings;
      } else loadRankings();
    }

    function prefetchRankedFlood(event) {
      if (!event?.dateKey) return;
      const generation = archiveGeneration;
      const interval = getTimelineIntervalMinutes();
      const mode = currentOverlayMode;
      const key = [generation, event.dateKey, event.peakStage, mode, interval].join("|");
      if (prefetchRankedFlood.key === key) return;
      prefetchRankedFlood.key = key;
      warmRankedFloodArchive().then(async () => {
        if (generation !== archiveGeneration) return;
        await ensureObservedArchiveForDate(event.dateKey);
        if (generation !== archiveGeneration || prefetchRankedFlood.key !== key || mode !== currentOverlayMode) return;
        // Use the same dated tide history and renderer as the selected event.
        // A rounded, slack-stage preview would build a different raster.
        const detailed = buildTopTideEvents(event.dateKey).find(item => item.dateKey === event.dateKey);
        if (!detailed) return;
        const canonical = detailed.canonicalSeries?.length ? detailed.canonicalSeries : [detailed.entry];
        const ranked = buildRankedFloodTimeline(detailed, canonical, interval);
        const displayed = ranked.series, index = ranked.peakIndex, entry = displayed[index];
        const stage = getOverlayStage(getStageValue(entry));
        if (stage == null) return;
        const phase = getHydraulicPhaseForEntry(entry, index, displayed);
        const record = await getHydraulicOverlayRecord(mode, stage, phase, entry, canonical);
        if (record?.url) await preloadImage(record.url, "low");
      }).catch(() => {
        if (prefetchRankedFlood.key === key) prefetchRankedFlood.key = null;
      });
    }

    function scheduleBackgroundDataWarmup() {
      if (scheduleTopTidesListWarmup.onReveal) {
        document.body.dataset.backgroundDataWarmup = "on-demand";
        return;
      }
      // Share the original index request, including a retry after a failed
      // ranking load. Selecting Past also requests it directly.
      document.body.dataset.backgroundDataWarmup = "index-download-only";
      preloadObservedArchiveIndexText().catch(() => null);
    }

    function waitForInitialFramePaint() {
      return new Promise(resolve => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        window.setTimeout(finish, 160);
        window.requestAnimationFrame(() => window.requestAnimationFrame(finish));
      });
    }

    function scheduleForecastCatalogWarmup() {
      const generation = archiveGeneration;
      const start = async () => {
        if (generation !== archiveGeneration) return;
        if (document.body.dataset.initialFloodFrame !== "ready") return;
        document.body.dataset.forecastCatalog = "loading";
        try {
          await loadPhysicsForecast(false);
          if (generation !== archiveGeneration) return;
          document.body.dataset.forecastCatalog = "ready";
        } catch (error) {
          if (generation !== archiveGeneration) return;
          document.body.dataset.forecastCatalog = "unavailable";
          console.warn("Forecast catalog will load when it is next requested.", error);
        }
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(start, { timeout: 1200 });
      } else {
        window.setTimeout(start, 220);
      }
    }

    async function reloadAll() {
      const generation = ++selectionGeneration;
      checkNwsAlerts().catch(error => console.warn("Flood alert refresh failed.", error));
      ++archiveGeneration;
      const calendarStatus = document.getElementById("observedCalendarFreshness");
      if (calendarStatus) calendarStatus.hidden = true;
      stopPlayback();
      const floodSelectionToken = cancelPendingFloodFrame();
      toast("");
      imageExistsCache = new Map();
      overlayRecordCache = new Map();
      preloadPromiseCache = new Map();
      exportImageElementCache = new Map();
      houseAlertCdfData = null;
      houseAlertCdfPromise = null;
      physicsForecastManifests = {};
      physicsQueryImageCache = new Map();
      bathtubStageOverlayCache.forEach(record => {
        retireRasterObjectUrl(record?.url);
      });
      bathtubStageOverlayCache = new Map();
      forecastData = null;
      returnIntervalData = null;
      observed15MinuteData = null;
      observed15MinuteArchivePromise = null;
      observedArchiveIndexTextPromise = null;
      observed15MinuteDaysByDate = new Map();
      lewesHourlyDaysByDate = new Map();
      observedArchiveUnavailableYears = new Set();
      canonicalDailyData = null;
      lewesHourlyData = null;
      lewesArchiveIndexData = null;
      lewesArchiveIndexPromise = null;
      lewesArchiveIndexWarmupScheduled = false;
      observedArchiveYearPromises = new Map();
      observedArchiveLoadedYears = new Set();
      observedData = null;
      observedArchivePromise = null;
      observedCalendarPreviewDays = null;
      historicTopTideEntries = [];
      historicalTopTidesPromise = null;
      backgroundDataPromise = null;
      observedDaysCache = null;
      clearExportAvailabilityCache();
      observedMonthKeys = [];
      topTideEvents = [];
      currentDataMode = "forecast";
      currentViewType = "forecast";
      updateDataModeButtons();
      renderTopTides();
      scheduleTopTidesListWarmup();
      await loadForecast(null, { selectCurrent: true, forceRefresh: true, deferPhysicsCatalog: true, generation });
      if (floodSelectionToken !== lastRenderToken) return false;
      if (generation !== selectionGeneration) return;
      try {
        await renderHour(currentHourIndex);
      } finally {
        if (document.body.dataset.initialFloodFrame === "loading") markInitialFloodFrameFailed();
        await waitForInitialFramePaint();
        activateDeferredMapLayers();
      }
      scheduleForecastCatalogWarmup();
      scheduleBackgroundDataWarmup();
    }

    function updatePlayPauseButton() {
      const playBtn = document.getElementById("playBtn");
      if (!playBtn) return;
      const isPlaying = Boolean(playTimer);


      playBtn.innerHTML = isPlaying
        ? '<span class="playIcon pauseIcon" aria-hidden="true"></span>'
        : '<span class="playIcon playTriangle" aria-hidden="true"></span>';
      playBtn.classList.toggle("is-playing", isPlaying);
      playBtn.setAttribute("aria-label", isPlaying ? "Pause animation" : "Play animation");
      playBtn.removeAttribute("title");
    }

    function setPlaybackStillThereOpen(isOpen) {
      const modal = document.getElementById("playbackStillThereModal");
      if (!modal) return;
      modal.hidden = !isOpen;
      modal.classList.toggle("open", !!isOpen);
      modal.setAttribute("aria-hidden", isOpen ? "false" : "true");
      if (isOpen) document.getElementById("playbackStillThereContinueBtn")?.focus();
    }

    let playbackGeneration = 0;
    let playbackSpeedMultiplier = 1;
    let reschedulePlaybackFrame = null;
    let pendingPlaybackStep = null;

    function togglePlaybackSpeed(event) {
      playbackSpeedMultiplier = playbackSpeedMultiplier === 1 ? 2 : 1;
      const button = event.currentTarget;
      button.textContent = `${playbackSpeedMultiplier}×`;
      button.setAttribute("aria-description", `Current playback speed: ${playbackSpeedMultiplier}×`);
      button.setAttribute("aria-pressed", String(playbackSpeedMultiplier === 2));
      reschedulePlaybackFrame?.();
    }

    function clearPlaybackTimer() {
      ++playbackGeneration;
      reschedulePlaybackFrame = null;
      if (playTimer) {
        clearTimeout(playTimer);
        clearInterval(playTimer);
        playTimer = null;
      }
      const step = pendingPlaybackStep;
      pendingPlaybackStep = null;
      if (step?.renderToken != null && step.renderToken === lastRenderToken) {
        if (step.observedGeneration != null && step.observedGeneration === selectionGeneration) {
          ++selectionGeneration;
          loadObservedDay.pendingSelection = null;
        }
        cancelPendingFloodFrame();
        step.restoreDisplay();
      }
      updatePlayPauseButton();
    }

    function stopPlayback(options = {}) {
      clearPlaybackTimer();
      if (options.resetDayGuard !== false) playbackObservedDaysAdvanced = 0;
      playbackPausedForConfirmation = false;
      if (options.closePrompt !== false) setPlaybackStillThereOpen(false);
    }

    function pausePlaybackForDayConfirmation() {
      clearPlaybackTimer();
      playbackPausedForConfirmation = true;
      setPlaybackStillThereOpen(true);
    }

    function continuePlaybackAfterDayConfirmation() {
      setPlaybackStillThereOpen(false);
      playbackPausedForConfirmation = false;
      playbackObservedDaysAdvanced = 0;
      startPlayback();
    }

    function togglePlayback(event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (playTimer) {
        stopPlayback();
      } else {
        playbackObservedDaysAdvanced = 0;
        playbackPausedForConfirmation = false;
        startPlayback();
      }
    }

    async function stepSeriesBy(delta, playback = null) {
      if (!currentSeriesHours.length) return;

      const navigationIndex = playback ? currentHourIndex : getTimelineNavigationIndex();
      const nextIndex = navigationIndex + delta;
      if (nextIndex >= 0 && nextIndex < currentSeriesHours.length) {
        return renderHour(nextIndex, { playback });
      }

      if (currentViewType === "observed-day" && selectedObservedDate) {
        const dailyMaximum = getTimelineIntervalMinutes() === 1440;
        const displayedDate = dailyMaximum
          ? currentSeriesHours[navigationIndex]?.observedDate || selectedObservedDate
          : selectedObservedDate;
        const neighborDate = getNeighborObservedDate(displayedDate, delta > 0 ? 1 : -1);
        if (neighborDate) {
          const load = loadObservedDay(neighborDate, null, null, { playback, dayStep: delta });
          const generation = selectionGeneration;
          const loaded = await load;
          return loaded !== false && generation === selectionGeneration && currentViewType === "observed-day" &&
            selectedObservedDate === neighborDate;
        }
      }

      return renderHour(delta > 0 ? 0 : currentSeriesHours.length - 1, { playback });
    }

    async function stepPlaybackForward() {
      const generation = playbackGeneration;
      const previousDate = currentViewType === "observed-day"
        ? currentSeriesHours[currentHourIndex]?.observedDate || selectedObservedDate : null;
      const step = playTimer ? {} : null;
      if (step) pendingPlaybackStep = step;
      let advanced;
      try {
        advanced = await stepSeriesBy(1, step);
      } finally {
        if (pendingPlaybackStep === step) pendingPlaybackStep = null;
      }
      if (!playTimer || generation !== playbackGeneration) return;
      if (!currentSeriesHours.length) {
        stopPlayback();
        return;
      }
      if (advanced === false) return false;
      if (!previousDate || currentViewType !== "observed-day") return;
      const nextDate = currentSeriesHours[currentHourIndex]?.observedDate || selectedObservedDate;
      if (nextDate && nextDate > previousDate) {
        playbackObservedDaysAdvanced += 1;
        if (playbackObservedDaysAdvanced >= PLAYBACK_DAY_CONFIRMATION_INTERVAL) pausePlaybackForDayConfirmation();
      }
    }

    function getPlaybackFrameDurationMs() {
      return PLAYBACK_FRAME_DURATION_MS;
    }

    function startPlayback() {
      stopPlayback({ resetDayGuard: false, closePrompt: true });
      if (!currentSeriesHours.length) {
        toast("No timeline frames are available to play for this selection.");
        updatePlayPauseButton();
        return;
      }

      playTimer = setTimeout(() => {}, 0);
      updatePlayPauseButton();
      const generation = playbackGeneration;
      let scheduleNext = null;

      reschedulePlaybackFrame = () => scheduleNext?.();
      const loop = async () => {
        if (!playTimer || generation !== playbackGeneration) return;
        scheduleNext = null;
        // Let a manual scrub commit before playback owns a frame. Otherwise
        // Pause can restore a loading state whose request was superseded.
        if (pendingTimelineSelection || requestedTimelineSelection) {
          playTimer = setTimeout(loop, 50);
          return;
        }
        try {
          await stepPlaybackForward();
        } catch (err) {
          if (generation !== playbackGeneration) return;
          toast(err?.message || String(err));
          stopPlayback();
          return;
        }
        if (!playTimer || generation !== playbackGeneration) return;
        const frameDisplayedAt = performance.now();
        let scheduledFrameTimer;
        // Start the interval after the swap. Slow loads cannot trigger a burst
        // of frames, and a speed change only reschedules the next frame.
        scheduleNext = () => {
          clearTimeout(scheduledFrameTimer);
          const frameDurationMs = getPlaybackFrameDurationMs() / playbackSpeedMultiplier;
          const elapsedMs = performance.now() - frameDisplayedAt;
          const nextFrameDelayMs = Math.max(0, Math.ceil(frameDurationMs - elapsedMs));
          scheduledFrameTimer = playTimer = setTimeout(loop, nextFrameDelayMs);
        };
        scheduleNext();
        updatePlayPauseButton();
      };

      loop();
    }

    async function goToCalendarSelection() {
      const year = document.getElementById("yearSelect").value;
      const month = pad2(document.getElementById("monthSelect").value);
      const key = `${year}-${month}`;
      const status = document.getElementById("calendarMonthMessage");
      if (!observedMonthKeys.includes(key)) {
        status.textContent = "No archive dates are available for that month.";
        status.hidden = false;
        return;
      }
      currentMonthKey = key;
      setCalendarPopoverOpen(false);
      await renderCalendar();
    }

