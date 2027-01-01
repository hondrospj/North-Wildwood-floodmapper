    let startupOverlayCandidate = null;

    async function testImageUrl(url) {
      if (!url) return { ok: false };
      if (exportCancelRequested) return { ok: false, cancelled: true };
      const cache = imageExistsCache;
      if (cache.has(url)) return cache.get(url);
      const request = new Promise(resolve => {
        const img = new Image();
        let settled = false;
        let cancelTimer = null;
        let timeoutTimer = null;
        const done = value => {
          if (settled) return;
          settled = true;
          if (cancelTimer) window.clearInterval(cancelTimer);
          if (timeoutTimer) window.clearTimeout(timeoutTimer);
          img.onload = null;
          img.onerror = null;
          if (!value.ok) img.removeAttribute?.("src");
          resolve(value);
        };
        const cancelIfRequested = () => {
          if (!exportCancelRequested) return false;
          done({ ok: false, cancelled: true });
          return true;
        };
        if (cancelIfRequested()) return;
        if (exportInProgress) cancelTimer = window.setInterval(cancelIfRequested, 80);
        img.crossOrigin = "anonymous";
        img.fetchPriority = "high";
        img.onload = () => {
          if (!settled && imageExistsCache === cache && !exportInProgress &&
              document.body.dataset.initialFloodFrame === "loading") {
            img.alt = "";
            startupOverlayCandidate = { url, image: img };
          }
          done({ ok: true });
        };
        img.onerror = () => done({ ok: false });
        timeoutTimer = window.setTimeout(() => done({ ok: false }), 20000);
        img.src = url;
      });
      cache.set(url, request);
      const result = await request;
      if (cache.get(url) === request) {
        if (!result.ok) cache.delete(url);
        else cache.set(url, result);
      }
      return result;
    }

    function preloadImage(url, priority = "low") {
      if (!url) return Promise.resolve(null);
      if (preloadPromiseCache.has(url)) return preloadPromiseCache.get(url);

      const releaseRaster = retainRasterObjectUrl(url);
      const promise = new Promise(resolve => {
        const img = new Image();
        let settled = false;
        let cancelTimer = null;
        let timeoutTimer = null;
        const done = value => {
          if (settled) return;
          settled = true;
          releaseRaster();
          if (cancelTimer) window.clearInterval(cancelTimer);
          if (timeoutTimer) window.clearTimeout(timeoutTimer);
          img.onload = null;
          img.onerror = null;
          if (!value) img.removeAttribute?.("src");
          resolve(value);
        };
        const cancelIfRequested = () => {
          if (!exportCancelRequested) return false;
          done(null);
          return true;
        };
        if (cancelIfRequested()) return;
        if (exportInProgress) cancelTimer = window.setInterval(cancelIfRequested, 80);
        img.crossOrigin = "anonymous";
        img.decoding = "async";
        img.fetchPriority = priority === "high" ? "high" : "low";
        img.onload = async () => done(await decodeFloodFrameImage(img) ? url : null);
        img.onerror = () => done(null);
        timeoutTimer = window.setTimeout(() => done(null), 20000);
        img.src = url;
      });

      preloadPromiseCache.set(url, promise);
      promise.then(result => {
        if (!result && preloadPromiseCache.get(url) === promise) preloadPromiseCache.delete(url);
      });
      return promise;
    }

    // Keep optional history and adjacent frames off constrained devices.
    function canPrefetchMapData() {
      const { connection, deviceMemory } = navigator;
      return !isCompactFloodmapperLayout() && !connection?.saveData &&
        !/[23]g/.test(connection?.effectiveType || "") && !(deviceMemory <= 4);
    }

    // Retain encoded composites for replay; decoded raster caches stay small.
    const FLOOD_COMPOSITE_CACHE_COMPACT = !canPrefetchMapData();
    const FLOOD_COMPOSITE_CACHE_ENTRY_LIMIT = FLOOD_COMPOSITE_CACHE_COMPACT ? 16 : 48;
    const FLOOD_COMPOSITE_CACHE_BYTE_LIMIT = (FLOOD_COMPOSITE_CACHE_COMPACT ? 24 : 128) * 1024 * 1024;
    const floodCompositeBlobSizes = new Map();

    const RASTER_IMAGE_CACHE_LIMIT = FLOOD_COMPOSITE_CACHE_COMPACT ? 1 : 2;
    function getExportImageElement(url) {
      if (!url) return Promise.resolve(null);
      if (exportCancelRequested) return Promise.resolve(null);
      if (exportImageElementCache.has(url)) {
        const cached = exportImageElementCache.get(url);
        exportImageElementCache.delete(url);
        exportImageElementCache.set(url, cached);
        return cached;
      }
      const releaseRaster = retainRasterObjectUrl(url);
      const promise = new Promise(resolve => {
        const img = new Image();
        let settled = false;
        let cancelTimer = null;
        let timeoutTimer = null;
        const done = value => {
          if (settled) return;
          settled = true;
          releaseRaster();
          if (cancelTimer) window.clearInterval(cancelTimer);
          if (timeoutTimer) window.clearTimeout(timeoutTimer);
          img.onload = img.onerror = null;
          if (!value) img.removeAttribute?.("src");
          resolve(value);
        };
        const cancelIfRequested = () => {
          if (!exportCancelRequested) return false;
          done(null);
          return true;
        };
        if (cancelIfRequested()) return;
        cancelTimer = window.setInterval(cancelIfRequested, 80);
        img.decoding = "async";
        img.loading = "eager";
        img.fetchPriority = "high";
        img.crossOrigin = "anonymous";
        img.onload = () => done(img);
        img.onerror = () => done(null);
        timeoutTimer = window.setTimeout(() => done(null), 20000);
        img.src = url;
      });
      exportImageElementCache.set(url, promise);
      while (exportImageElementCache.size > RASTER_IMAGE_CACHE_LIMIT) {
        exportImageElementCache.delete(exportImageElementCache.keys().next().value);
      }
      promise.then(result => {
        if (!result && exportImageElementCache.get(url) === promise) exportImageElementCache.delete(url);
      });
      return promise;
    }

    async function findWorkingOverlay(mode, stageValue, family = "crest") {
      const candidates = getOverlayCandidates(mode, stageValue, family);
      for (const url of candidates) {
        throwIfExportCancelled();
        const exists = await testImageUrl(url);
        throwIfExportCancelled();
        if (exists.ok) {
          return { url, filename: url.split('/').pop() || getOverlayFilename(mode, stageValue) };
        }
      }
      throwIfExportCancelled();
      return null;
    }

    const halfFootDepthRecordCache = new Map();

    function paintHalfFootDepth(terrain, landUse, catalog, output, stage, phase) {
      const adjustedStage = getPenalizedConnectedDepth(stage, stage - 30, true, phase).adjustedStage;
      const releasing = normalizeHydraulicPhase(phase).startsWith("draining");
      const green = [99, 212, 113];
      for (let i = 0; i < terrain.length; i += 4) {
        const encoded = terrain[i] * 256 + terrain[i + 1];
        if (!encoded) continue;
        const ground = (encoded - 32768) / 10;
        const rawDepth = stage - ground;
        if (rawDepth <= 0.005) continue;
        const sillCode = terrain[i + 2];
        const connected = sillCode !== 255 && (sillCode - 50) / 10 <= stage + 1e-8;
        const developed = landUse[i + 2] >= 128;
        const admittedDepth = (developed ? adjustedStage : stage) - ground;
        // Preserve the established narrow public-road feeder exceptions only
        // on their mapped corridor and only after the native path overtops.
        const feeder = developed && (landUse[i + 2] & 64) && isWetRasterPixel(catalog, i);
        const wet = connected && (admittedDepth > 0.005 || feeder);
        const color = wet ? getDrainageDepthColor(releasing || (feeder && admittedDepth <= 0.005) ? rawDepth : admittedDepth) : green;
        output[i] = color[0];
        output[i + 1] = color[1];
        output[i + 2] = color[2];
        output[i + 3] = wet ? 225 : 205;
      }
    }

    async function getHalfFootDepthRecord(stageValue, phase) {
      const key = "half-foot:" + phase + ":" + stageToCode(stageValue);
      return getCachedRasterComposite(halfFootDepthRecordCache, key, DRAINAGE_COMPOSITE_CACHE_LIMIT, null, async () => {
        const [terrain, landUse, catalog] = await Promise.all([
          getDepthQueryGrid(), getDevelopedQueryGrid(), findWorkingOverlay("depth", stageValue, phase)
        ]);
        if (!terrain || !landUse || !catalog?.url || terrain.width !== landUse.width || terrain.height !== landUse.height) {
          throw new Error("North Wildwood terrain and road inputs are unavailable.");
        }
        const image = await getDrainageRasterImage(catalog.url);
        if (!image || image.naturalWidth !== terrain.width || image.naturalHeight !== terrain.height) {
          throw new Error("The North Wildwood public-road routing grid does not match the terrain.");
        }
        const canvas = document.createElement("canvas");
        canvas.width = terrain.width;
        canvas.height = terrain.height;
        const ctx = canvas.getContext("2d", {willReadFrequently: true});
        ctx.drawImage(image, 0, 0);
        const input = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const output = ctx.createImageData(canvas.width, canvas.height);
        paintHalfFootDepth(terrain.values, landUse.values, input.data, output.data, stageValue, phase);
        ctx.putImageData(output, 0, 0);
        return {...catalog, url: await canvasToDrainageObjectUrl(canvas), halfFootConnectivity: true};
      }, "North Wildwood half-foot flood frame unavailable.");
    }

    async function getOverlayRecord(mode, stageValue, phase = "slack") {
      if (mode === "depth" && typeof TOWN_CONFIG !== "undefined" && TOWN_CONFIG.overlays?.halfFootHydraulics) {
        return getHalfFootDepthRecord(stageValue, normalizeHydraulicPhase(phase));
      }
      const normalizedPhase = normalizeHydraulicPhase(phase);
      const key = `${mode}:${normalizedPhase}:${stageToCode(stageValue)}`;
      if (exportCancelRequested) throwIfExportCancelled();
      if (overlayRecordCache.has(key)) return overlayRecordCache.get(key);
      const request = findWorkingOverlay(mode, stageValue, normalizedPhase);
      overlayRecordCache.set(key, request);
      try {
        const match = await request;
        throwIfExportCancelled();
        if (overlayRecordCache.get(key) === request) {
          if (match) overlayRecordCache.set(key, match);
          else overlayRecordCache.delete(key);
        }
        return match;
      } catch (error) {
        if (overlayRecordCache.get(key) === request) overlayRecordCache.delete(key);
        throw error;
      }
    }

    const DRAINAGE_DEPTH_BREAKS_FT = [0.10, 0.25, 0.50, 1.00, 1.50, 2.00, 2.50, 3.00, 4.00, 5.00];
    const DRAINAGE_DEPTH_COLORS = [
      [125, 249, 255], [93, 231, 255], [56, 211, 255], [27, 183, 245],
      [22, 140, 235], [21, 107, 224], [24, 83, 198], [23, 62, 168],
      [19, 47, 132], [11, 30, 91], [5, 14, 51]
    ];
    const DRAINAGE_STAGE_COLORS = [
      [244, 167, 66], [231, 76, 60], [125, 60, 152]
    ];
    const DRAINAGE_RASTER_IMAGE_CACHE_LIMIT = RASTER_IMAGE_CACHE_LIMIT;
    const FILLING_COMPOSITE_CACHE_LIMIT = FLOOD_COMPOSITE_CACHE_ENTRY_LIMIT;
    const DRAINAGE_COMPOSITE_CACHE_LIMIT = FLOOD_COMPOSITE_CACHE_ENTRY_LIMIT;

