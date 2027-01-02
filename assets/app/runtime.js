
    const APP_BASE = new URL(".", window.location.href);
    const UI_ASSET_BASE = new URL("../", document.currentScript?.src || new URL("assets/app/runtime.js", APP_BASE));
    let FORECAST_URL = "";
    let OBSERVED_URL = "";
    let CANONICAL_DAILY_URL = "";
    let OBSERVED_15MIN_URL = "";
    let OBSERVED_ARCHIVE_INDEX_URL = "";
    let LEWES_ARCHIVE_INDEX_URL = "";
    let LEWES_HOURLY_URL = "";
    let TOP_TIDES_URL = "";
    let RETURN_INTERVALS_URL = "";
    let DEPTH_QUERY_PNG_URL = "";
    let DEVELOPED_QUERY_PNG_URL = "";
    let DEPTH_QUERY_WEBP_URL = "";
    let DEVELOPED_QUERY_WEBP_URL = "";
    let DEPTH_QUERY_COG_URL = "";
    let PHYSICS_FORECAST_POINTER_URL = "";
    let PHYSICS_FORECAST_CYCLE_POINTER_TEMPLATE = "";
    let PARCELS_URL = "";
    let PARCEL_AREA_STAGES_URL = "";
    let HOUSE_ALERT_CDF_URL = "";
    let PARCEL_BOUNDARY_PNG_URL = "";
    let NSI_STRUCTURES_URL = "";

    function withFreshJsonUrl(url) {
      const fresh = new URL(url, window.location.href);
      fresh.searchParams.set("_ts", String(Date.now()));
      return fresh.href;
    }

    const OPTIONAL_SCRIPT_URLS = {
      html2canvas: new URL("vendor/html2canvas-1.4.1.min.js", UI_ASSET_BASE).href,
      jszip: "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
      geotiff: "https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js"
    };
    const optionalScriptPromises = new Map();
    const OPTIONAL_SCRIPT_TIMEOUT_MS = 12000;

    function loadOptionalScript(key, isReady) {
      if (isReady()) return Promise.resolve();
      if (optionalScriptPromises.has(key)) return optionalScriptPromises.get(key);
      const url = OPTIONAL_SCRIPT_URLS[key];
      const promise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        let settled = false;
        const finish = error => {
          if (settled) return;
          settled = true;
          window.clearTimeout(deadline);
          script.onload = script.onerror = null;
          if (error) {
            script.remove();
            reject(error);
          } else resolve();
        };
        const deadline = window.setTimeout(() => finish(new Error(`${key} took too long to load. Please try again.`)), OPTIONAL_SCRIPT_TIMEOUT_MS);
        script.src = url;
        script.async = true;
        script.dataset.optionalLibrary = key;
        script.onload = () => finish(isReady() ? null : new Error(`${key} loaded without exposing its browser API.`));
        script.onerror = () => finish(new Error(`${key} could not be loaded.`));
        document.head.appendChild(script);
      }).catch(error => {
        if (optionalScriptPromises.get(key) === promise) optionalScriptPromises.delete(key);
        throw error;
      });
      optionalScriptPromises.set(key, promise);
      return promise;
    }

    async function ensureExportLibraries(format, frameCount = 1) {
      document.body.dataset.exportLibraries = "loading";
      const loads = [loadOptionalScript("html2canvas", () => typeof window.html2canvas === "function")];
      if (format === "png" && frameCount > 1) loads.push(loadOptionalScript("jszip", () => typeof window.JSZip === "function"));
      try {
        await Promise.all(loads);
        document.body.dataset.exportLibraries = "ready";
      } catch (error) {
        document.body.dataset.exportLibraries = "unavailable";
        throw error;
      }
    }

    function warmExportLibraries() {
      const format = getDownloadFormatValue();
      const estimatedFrameCount = format === "png" ? Math.max(1, getDownloadFrameItems().length) : 1;
      ensureExportLibraries(format, estimatedFrameCount).catch(error => {
        console.warn("Export tools will retry when export begins.", error);
      });
    }

    async function ensureDepthQueryLibrary() {
      await loadOptionalScript("geotiff", () => Boolean(window.GeoTIFF?.fromUrl));
    }



    const MIN_STAGE = -4.0;
    const MIN_DEPTH_STAGE = 0.0;
    const MAX_STAGE = 20.0;
    const STAGE_STEP = 0.1;
    const DEFAULT_OVERLAY_MODE = "depth";
    const DEFAULT_DATA_MODE = "forecast";
    const DEFAULT_OPACITY = 0.75;
    const TOP_TIDE_DISPLAY_COUNT = 3;
    const TOP_TIDE_SELECT_COUNT = 10;
    const TOP_TIDE_WINDOW_HOURS = 12;
    const ROAD_LABEL_ZOOM = 10;
    const EXPORT_RANGE_MAX_HOURS = 84;
    const EXPORT_RANGE_MAX_MS = EXPORT_RANGE_MAX_HOURS * 60 * 60 * 1000;
    const EXPORT_INTERVALS = {
      hourly: { value: "hourly", label: "Hourly", minutes: 60, frameLimit: EXPORT_RANGE_MAX_HOURS + 1 },
      "15min": { value: "15min", label: "15-Minute", minutes: 15, frameLimit: (EXPORT_RANGE_MAX_HOURS * 4) + 1 },
      daily: { value: "daily", label: "Daily Maximum", minutes: 1440, frameLimit: 5 }
    };
    const PLAYBACK_DAY_CONFIRMATION_INTERVAL = 20;
    const PLAYBACK_FRAME_DURATION_MS = 500;
    const EXPORT_CAPTURE_DELAY_MS = 1;
    const EXPORT_GIF_SPEEDS = {
      slow: { value: "slow", label: "Slow", delayMs: 2000 },
      normal: { value: "normal", label: "Normal", delayMs: 1000 },
      fast: { value: "fast", label: "Fast", delayMs: 500 }
    };
    const EXPORT_GIF_QUALITY = 1;
    const EXPORT_CAPTURE_SCALE = 1;
    const EXPORT_GIF_DITHER = false;
    const EXPORT_PNG_SELECTION_LIMIT = EXPORT_INTERVALS["15min"].frameLimit;
    const GIF_WORKER_URL = new URL("vendor/gif.worker.js?v=ef4ff2db1b2c1116", UI_ASSET_BASE).href;
    const EXPORT_GIF_ASPECTS = {
      "16:9": { value: "16:9", width: 2400, height: 1350, pngWidth: 3840, pngHeight: 2160, label: "Wide 16:9" },
      "9:16": { value: "9:16", width: 1350, height: 2400, pngWidth: 2160, pngHeight: 3840, label: "Story 9:16" },
      "1:1": { value: "1:1", width: 1500, height: 1500, pngWidth: 2160, pngHeight: 2160, label: "Square 1:1" }
    };
    const EXPORT_PROGRESS_UPDATE_EVERY = 8;



    let TOWN_CONFIG = null;
    let OVERLAY_ROOTS = { depth: [], dynamic: [] };
    let OVERLAY_PHASE_ROOTS = { depth: {}, dynamic: {} };
    let OVERLAY_CACHE_VERSIONS = {};
    let NWS_POINT_URL = "";
    let SITE_CONFIG = {};
    let MUNICIPAL_BOUNDARY_QUERY_CANDIDATES = [];
    let MUNICIPAL_BOUNDARY_QUERY_URL = "";
    let MUNICIPAL_BOUNDARY_OUTFIELDS = "";
    let DATUM_OFFSETS = { navd88: 0, mllw: 0 };
    let FALLBACK_TOWN_MASK_RING = [];
    let FALLBACK_LATLNG_BOUNDS = null;
    let MUNICIPAL_BOUNDARY_BUNNY_URL = "";
    let MINOR_FLOOD_FT = 0;
    let MODERATE_FLOOD_FT = 0;
    let MAJOR_FLOOD_FT = 0;

    const MINOR_VERTICAL_PENALTY_FT = 0.75;
    const MODERATE_VERTICAL_PENALTY_FT = 0.25;
    const MAJOR_VERTICAL_PENALTY_FT = 0;

    function formatOffsetWithSign(value, digits = 2) {
      const n = Number(value) || 0;
      const sign = n >= 0 ? "+" : "";
      return `${sign}${n.toFixed(digits)}`;
    }

    function formatDatumToggleLabel() {
      return `MLLW (${formatOffsetWithSign(DATUM_OFFSETS.mllw, 2)} ft)`;
    }

    function buildOverlayRoots(rootList) {
      const list = Array.isArray(rootList) ? rootList : (rootList ? [rootList] : []);
      return list.map(path => new URL(path, APP_BASE).href);
    }

    function configuredSurrogate() {
      return TOWN_CONFIG?.observed?.surrogate || { enabled: false };
    }

    function surrogateEnabled() {
      return configuredSurrogate().enabled === true;
    }

    function surrogateStationId() {
      return String(configuredSurrogate().stationId || "");
    }

    function surrogateStationName() {
      return String(configuredSurrogate().stationName || "NOAA surrogate");
    }

    function surrogateStationShort() {
      return String(configuredSurrogate().stationShort || surrogateStationName());
    }

    function surrogateBiasCorrectionFt() {
      const value = Number(configuredSurrogate().biasCorrectionFt);
      return Number.isFinite(value) ? value : 0;
    }

    function decodeSurrogateHundredths(value) {
      if (value == null || value === "") return null;
      const raw = Number(value);
      return Number.isFinite(raw) ? raw / 100 + surrogateBiasCorrectionFt() : null;
    }

    function primaryArchiveStartDate() {
      return String(TOWN_CONFIG?.observed?.primaryArchiveStartDate || "2007-10-01");
    }

    function primaryGaugeName() {
      return String(TOWN_CONFIG?.site?.gaugeName || TOWN_CONFIG?.site?.name || "Primary gauge");
    }

    function optionalAppUrl(value) {
      return value ? new URL(value, APP_BASE).href : "";
    }


    function decodeHtmlText(value) {
      const el = document.createElement("textarea");
      el.innerHTML = String(value ?? "");
      return el.value;
    }

    let mapTitleFitRaf = 0;

    function fitMapTitleBadgeToViewport() {
      if(document.body.hasAttribute("data-county-viewport")) return;
      if (document.documentElement.classList.contains("avalon-mobile-ui") && isCompactFloodmapperLayout()) return;
      mapTitleFitRaf = 0;
      const badge = document.getElementById("mapTitleBadge");
      const text = document.getElementById("mapTitleText");
      if (!badge || !text) return;

      const viewportWidth = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
      const compact = isCompactFloodmapperLayout();
      let leftLimit = 12;
      let rightLimit = viewportWidth - 12;

      if (!compact) {
        const leftPanel = document.getElementById("leftPanel");
        const rightRail = document.getElementById("rightRail");
        const leftRect = leftPanel?.getBoundingClientRect();
        const rightRect = rightRail?.getBoundingClientRect();
        if (leftRect?.width && getComputedStyle(leftPanel).display !== "none") {
          leftLimit = Math.max(leftLimit, leftRect.right + 14);
        }
        if (rightRect?.width && getComputedStyle(rightRail).display !== "none") {
          rightLimit = Math.min(rightLimit, rightRect.left - 14);
        }
        const navigation = document.getElementById("nwDefaultNavControl");
        const navigationRect = navigation?.getBoundingClientRect();
        if (navigationRect?.width && navigationRect.top < badge.getBoundingClientRect().bottom + 8) {
          rightLimit = Math.min(rightLimit, navigationRect.left - 14);
        }
      }

      if (rightLimit - leftLimit < 180) {
        leftLimit = 12;
        rightLimit = viewportWidth - 12;
      }
      const availableWidth = Math.max(156, rightLimit - leftLimit);
      const center = leftLimit + (availableWidth / 2);
      badge.style.setProperty("left", `${center}px`, "important");
      badge.style.setProperty("max-width", `${availableWidth}px`, "important");
      badge.style.setProperty("width", compact ? `${availableWidth}px` : "auto", "important");

      const maximumFontSize = compact
        ? Math.min(25, Math.max(17, viewportWidth * 0.056))
        : viewportWidth <= 1080
          ? Math.min(32, Math.max(20, viewportWidth * 0.028))
          : viewportWidth <= 1280
            ? Math.min(36, Math.max(24, viewportWidth * 0.026))
            : Math.min(42, Math.max(28, viewportWidth * 0.024));
      const maximumLogoWidth = compact
        ? (viewportWidth <= 430 ? 0 : Math.min(68, availableWidth * 0.17))
        : viewportWidth <= 1080
          ? 0
          : Math.min(viewportWidth <= 1280 ? 122 : 150, availableWidth * 0.2);
      badge.style.setProperty("--nww-title-font-size", `${maximumFontSize}px`);
      text.style.setProperty("font-size", `${maximumFontSize}px`, "important");
      badge.style.setProperty("--nww-title-logo-max", `${maximumLogoWidth}px`);
      badge.querySelectorAll(".shorely-title-logo").forEach(logo => {
        logo.style.setProperty("max-width", `${maximumLogoWidth}px`, "important");
      });

      const badgeStyle = getComputedStyle(badge);
      const paddingWidth = (parseFloat(badgeStyle.paddingLeft) || 0) + (parseFloat(badgeStyle.paddingRight) || 0);
      const children = Array.from(badge.children).filter(child => {
        const rect = child.getBoundingClientRect();
        const style = getComputedStyle(child);
        return child !== text && rect.width > 0 && style.display !== "none" && style.visibility !== "hidden";
      });
      const gap = parseFloat(badgeStyle.columnGap || badgeStyle.gap) || 0;
      const fixedWidth = paddingWidth
        + children.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0)
        + gap * Math.max(0, children.length);
      const naturalTextWidth = Math.max(text.scrollWidth, text.getBoundingClientRect().width, 1);
      const availableTextWidth = Math.max(80, availableWidth - fixedWidth);
      const minimumFontSize = compact ? 12 : viewportWidth <= 1080 ? 11 : 16;
      const fittedFontSize = Math.max(
        minimumFontSize,
        Math.min(maximumFontSize, maximumFontSize * (availableTextWidth / naturalTextWidth))
      );
      let finalFontSize = fittedFontSize;
      for (let pass = 0; pass < 3; pass += 1) {
        badge.style.setProperty("--nww-title-font-size", `${finalFontSize.toFixed(2)}px`);
        text.style.setProperty("font-size", `${finalFontSize.toFixed(2)}px`, "important");
        if (text.scrollWidth <= text.clientWidth + 1 || !text.scrollWidth) break;
        const correction = Math.max(0.5, Math.min(0.99, text.clientWidth / text.scrollWidth));
        finalFontSize = Math.max(minimumFontSize, finalFontSize * correction * 0.985);
      }

      const rect = badge.getBoundingClientRect();
      badge.dataset.viewportContained = String(
        rect.left >= leftLimit - 1 && rect.right <= rightLimit + 1 && rect.left >= -1 && rect.right <= viewportWidth + 1
      );
      badge.dataset.textContained = String(text.scrollWidth <= text.clientWidth + 1);
    }

    function scheduleMapTitleFit() {
      // Wait for the navigation controls before measuring the title's lane.
      if (document.readyState === "loading") {
        if (mapTitleFitRaf) return;
        mapTitleFitRaf = -1;
        document.addEventListener("DOMContentLoaded", () => {
          mapTitleFitRaf = 0;
          scheduleMapTitleFit();
        }, { once:true });
        return;
      }
      if (mapTitleFitRaf > 0) cancelAnimationFrame(mapTitleFitRaf);
      mapTitleFitRaf = requestAnimationFrame(fitMapTitleBadgeToViewport);
    }

    function setExportLogoImage(id, src, alt = "") {
      const img = document.getElementById(id);
      if (!img) return;
      if (src) {
        img.src = src;
        img.alt = alt || "";
        img.classList.add("is-visible");
        img.style.display = "";
        img.onerror = function(){
          this.classList.remove("is-visible");
          this.style.display = "none";
        };
      } else {
        img.removeAttribute("src");
        img.alt = "";
        img.classList.remove("is-visible");
        img.style.display = "none";
      }
    }

    function syncExportBrandLogos(config) {
      const assets = config?.assets || {};
      setExportLogoImage("exportTownLogo", assets.titleLogoPath, assets.titleLogoAlt || config?.site?.name || "");
      const partner = document.getElementById("exportPartnerLogo");
      const logo = assets.partnerLogoPath || assets.rightRailLogoPath;
      setExportLogoImage("exportPartnerLogo", logo && (partner?.dataset.exportBrandSrc || logo),
        assets.partnerLogoAlt || assets.rightRailLogoAlt || "ShorelySafe");
    }

    function applyTownConfig(config) {
      if (!config) throw new Error("Missing TOWN_CONFIG at bottom of HTML.");
      TOWN_CONFIG = config;
      FORECAST_URL = new URL(config.data?.forecastPath || "./forecast.json", APP_BASE).href;
      OBSERVED_URL = new URL(config.data?.observedPath || "./observed.json", APP_BASE).href;
      CANONICAL_DAILY_URL = optionalAppUrl(config.data?.canonicalDailyPath);
      OBSERVED_15MIN_URL = new URL(config.data?.observed15MinPath || "./observed15min.json", APP_BASE).href;
      OBSERVED_ARCHIVE_INDEX_URL = new URL(config.data?.observedArchiveIndexPath || "./observed_archive_index.json", APP_BASE).href;
      LEWES_ARCHIVE_INDEX_URL = optionalAppUrl(config.data?.surrogateArchiveIndexPath || config.data?.lewesArchiveIndexPath);
      LEWES_HOURLY_URL = optionalAppUrl(config.data?.surrogateHourlyPath || config.data?.lewesHourlyPath);
      TOP_TIDES_URL = new URL(config.data?.topTidesPath || "./toptides.json", APP_BASE).href;
      RETURN_INTERVALS_URL = new URL(config.data?.returnIntervalsPath || "./return_intervals.json", APP_BASE).href;
      DEPTH_QUERY_PNG_URL = optionalAppUrl(config.overlays?.depthQueryPngPath);
      DEVELOPED_QUERY_PNG_URL = config.overlays?.developedQueryPngPath
        ? new URL(config.overlays.developedQueryPngPath, APP_BASE).href
        : "";
      DEPTH_QUERY_WEBP_URL = optionalAppUrl(config.overlays?.depthQueryWebpPath);
      DEVELOPED_QUERY_WEBP_URL = optionalAppUrl(config.overlays?.developedQueryWebpPath);
      DEPTH_QUERY_COG_URL = config.overlays?.depthQueryCogPath
        ? new URL(config.overlays.depthQueryCogPath, APP_BASE).href
        : "";
      PHYSICS_FORECAST_POINTER_URL = config.overlays?.physicsForecastPointerPath
        ? new URL(config.overlays.physicsForecastPointerPath, APP_BASE).href
        : "";
      PHYSICS_FORECAST_CYCLE_POINTER_TEMPLATE =
        config.overlays?.physicsForecastCyclePointerTemplatePath || "";
      PARCELS_URL = optionalAppUrl(config.parcels?.geojsonPath);
      PARCEL_AREA_STAGES_URL = optionalAppUrl(config.parcels?.areaStagesPath);
      HOUSE_ALERT_CDF_URL = optionalAppUrl(config.parcels?.houseAlertCdfPath);
      PARCEL_BOUNDARY_PNG_URL = optionalAppUrl(config.parcels?.boundaryPngPath);
      NSI_STRUCTURES_URL = config.structures?.nsi2026GeojsonPath
        ? new URL(config.structures.nsi2026GeojsonPath, APP_BASE).href
        : "";
      MUNICIPAL_BOUNDARY_QUERY_URL = config.boundary?.queryUrl || "";
      MUNICIPAL_BOUNDARY_OUTFIELDS = config.boundary?.outFields || "";

      document.title = config.pageTitle || `${config.site?.name || "Town"} Flood Map`;

      const siteTitleLine1 = document.getElementById("siteTitleLine1");
      const siteTitleLine2 = document.getElementById("siteTitleLine2");
      if (siteTitleLine1) siteTitleLine1.textContent = decodeHtmlText(config.brandTitleLine1 || config.site?.name || "Flood");
      if (siteTitleLine2) siteTitleLine2.textContent = decodeHtmlText(config.brandTitleLine2 || "Flood Map");

      const mapTitleText = document.getElementById("mapTitleText");
      if (mapTitleText) mapTitleText.textContent = decodeHtmlText(config.mapTitle || config.pageTitle || `${config.site?.name || "Town"} Flood Map`);

      const mapTitleLogo = document.getElementById("mapTitleLogo");
      if (mapTitleLogo) {
        if (config.assets?.titleLogoPath) {
          mapTitleLogo.src = config.assets.titleLogoPath;
          mapTitleLogo.alt = config.assets?.titleLogoAlt || "";
          mapTitleLogo.style.display = "";
          mapTitleLogo.onload = scheduleMapTitleFit;
          mapTitleLogo.onerror = function(){ this.style.display = "none"; scheduleMapTitleFit(); };
        } else {
          mapTitleLogo.remove();
        }
      }

      const mapTitlePartnerLogo = document.getElementById("mapTitlePartnerLogo");
      if (mapTitlePartnerLogo) {
        if (config.assets?.partnerLogoPath) {
          mapTitlePartnerLogo.src = floodmapperUiLogoUrl(config.assets.partnerLogoPath, config.assets?.partnerLogoPath || config.assets?.partnerLogoPath);
          mapTitlePartnerLogo.alt = config.assets?.partnerLogoAlt || "";
          mapTitlePartnerLogo.style.display = "";
          mapTitlePartnerLogo.onload = scheduleMapTitleFit;
          mapTitlePartnerLogo.onerror = function(){
            if (config.assets?.partnerLogoFallbackPath && !this.dataset.logoFallback) {
              this.dataset.logoFallback = "1";
              this.src = config.assets.partnerLogoFallbackPath;
            } else {
              this.style.display = "none";
              scheduleMapTitleFit();
            }
          };
        } else {
          mapTitlePartnerLogo.removeAttribute("src");
          mapTitlePartnerLogo.style.display = "none";
        }
      }
      scheduleMapTitleFit();

      const rightLogoLink = document.getElementById("rightLogoLink");
      if (rightLogoLink) {
        rightLogoLink.href = config.links?.partnerUrl || "#";
        rightLogoLink.setAttribute("aria-label", config.links?.partnerAriaLabel || "Visit partner site");
      }

      const rightRailLogo = document.getElementById("rightRailLogo");
      if (rightRailLogo) {
        if (config.assets?.rightRailLogoPath || config.assets?.partnerLogoPath) {
          rightRailLogo.src = floodmapperUiLogoUrl(config.assets?.rightRailLogoPath || config.assets.partnerLogoPath, config.assets?.rightRailLogoPath || config.assets?.partnerLogoPath);
          rightRailLogo.alt = config.assets?.rightRailLogoAlt || config.assets?.partnerLogoAlt || "";
          rightRailLogo.style.display = "";
          rightRailLogo.onerror = function(){
            if (config.assets?.partnerLogoFallbackPath && !this.dataset.logoFallback) {
              this.dataset.logoFallback = "1";
              this.src = config.assets.partnerLogoFallbackPath;
            } else {
              this.style.display = "none";
            }
          };
        } else {
          rightRailLogo.removeAttribute("src");
          rightRailLogo.style.display = "none";
        }
      }

      syncExportBrandLogos(config);

      const addressTitle = document.getElementById("townAddressTitle");
      if (addressTitle) addressTitle.textContent = decodeHtmlText(config.addressLookup?.title || `Find a ${config.site?.name || "Town"} Address`);
      const addressInput = document.getElementById("townAddressInput");
      if (addressInput) addressInput.placeholder = config.addressLookup?.placeholder || "Example: 3100 Main St";
      const addressSearchBtn = document.getElementById("townAddressSearchBtn");
      if (addressSearchBtn) addressSearchBtn.textContent = config.addressLookup?.buttonText || `Search ${config.site?.name || "Town"}`;

      const datumMllwOffsetLabel = document.getElementById("datumMllwOffsetLabel");
      if (datumMllwOffsetLabel) datumMllwOffsetLabel.textContent = `${formatOffsetWithSign(config.datums?.offsets?.mllw || 0, 2)} ft`;

      const datumHelpTownLine = document.getElementById("datumHelpTownLine");
      if (datumHelpTownLine) {
        datumHelpTownLine.textContent = config.datums?.helpText || "Changing the reference changes the number shown, not the mapped flood area.";
      }

      OVERLAY_ROOTS = {
        depth: buildOverlayRoots(config.overlays?.depthRoots),
        dynamic: buildOverlayRoots(config.overlays?.dynamicRoots)
      };
      const configuredFamilyRoots = config.overlays?.familyRoots || config.overlays?.phaseRoots || {};
      OVERLAY_PHASE_ROOTS = {
        depth: Object.fromEntries(Object.entries(configuredFamilyRoots.depth || {}).map(([family, roots]) => [family, buildOverlayRoots(roots)])),
        dynamic: Object.fromEntries(Object.entries(configuredFamilyRoots.dynamic || {}).map(([family, roots]) => [family, buildOverlayRoots(roots)]))
      };
      OVERLAY_CACHE_VERSIONS = config.overlays?.cacheVersions || {};

      SITE_CONFIG = {
        name: config.site?.name,
        municipalityName: config.site?.municipalityName,
        county: config.site?.county,
        usgsGaugeId: config.site?.usgsGaugeId,
        noaaGaugeId: config.site?.noaaGaugeId,
        petssGaugeId: config.site?.petssGaugeId,
        gaugeName: config.site?.gaugeName,
        navd88OffsetFromMllwFt: config.datums?.navd88OffsetFromMllwFt,
        floodThresholdsMllwFt: config.thresholds?.mllw,
        floodThresholdsNavd88Ft: config.thresholds?.navd88,
        depthPngPrefix: config.overlays?.depthPngPrefix,
        stagePngPrefix: config.overlays?.stagePngPrefix
      };

      const point = config.nwsPoint || config.map?.center;
      NWS_POINT_URL = point ? `https://api.weather.gov/points/${point.lat},${point.lon}` : "";

      MUNICIPAL_BOUNDARY_QUERY_CANDIDATES = config.boundary?.queryCandidates || [];
      DATUM_OFFSETS = config.datums?.offsets || { navd88: 0, mllw: 0 };
      MUNICIPAL_BOUNDARY_BUNNY_URL = config.boundary?.bunnyBoundaryPath || config.boundary?.boundaryUrl || "";
      FALLBACK_TOWN_MASK_RING = [];
      FALLBACK_LATLNG_BOUNDS = null;

      MINOR_FLOOD_FT = Number(config.thresholds?.navd88?.minor || 0);
      MODERATE_FLOOD_FT = Number(config.thresholds?.navd88?.moderate || 0);
      MAJOR_FLOOD_FT = Number(config.thresholds?.navd88?.major || 0);

      DYNAMIC_LEGEND = buildDynamicLegend();

      if (typeof municipalBoundaryRings !== "undefined") {
        municipalBoundaryFeature = null;
        municipalBoundaryRings = [];
        seedMunicipalBoundary(config.boundary?.startupFeature);
      }
    }

    function buildDynamicLegend() {
      const navd = SITE_CONFIG.floodThresholdsNavd88Ft || {};
      const mllw = SITE_CONFIG.floodThresholdsMllwFt || {};
      const minorHighNavd = (Number(navd.moderate) - 0.01).toFixed(2);
      const moderateHighNavd = (Number(navd.major) - 0.01).toFixed(2);
      const minorHighMllw = (Number(mllw.moderate) - 0.01).toFixed(2);
      const moderateHighMllw = (Number(mllw.major) - 0.01).toFixed(2);
      return [
        { label: `Minor (${Number(navd.minor).toFixed(2)}–${minorHighNavd} ft NAVD88 / ${Number(mllw.minor).toFixed(1)}–${minorHighMllw} ft MLLW)`, color: "var(--minor)" },
        { label: `Moderate (${Number(navd.moderate).toFixed(2)}–${moderateHighNavd} ft NAVD88 / ${Number(mllw.moderate).toFixed(1)}–${moderateHighMllw} ft MLLW)`, color: "var(--moderate)" },
        { label: `Major (${Number(navd.major).toFixed(2)}+ ft NAVD88 / ${Number(mllw.major).toFixed(1)}+ ft MLLW)`, color: "var(--major)" }
      ];
    }

    const ESRI_API_KEY = window.ESRI_API_KEY || "";
    const ESRI_OSM_VECTOR_TILE_URL = "https://basemaps.arcgis.com/arcgis/rest/services/OpenStreetMap_v2/VectorTileServer";
    const ESRI_WORLD_IMAGERY_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
    const FALLBACK_BASEMAP_URL = ESRI_WORLD_IMAGERY_URL;
    const ROAD_LABELS_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";

    const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const NEW_YORK_TIME_ZONE = "America/New_York";

    const NY_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
      timeZone: NEW_YORK_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short"
    });

    // Depths stay in feet internally; only their display units change.
    function formatWaterDepth(depth, feetDigits = 2) {
      if (!Number.isFinite(depth)) return "N/A";
      if (Math.abs(depth) < 1) return `${Number((depth * 12).toFixed(1))} in`;
      return `${depth.toFixed(feetDigits)} ft`;
    }

    const DEPTH_LEGEND = [
      { label: "< 1.2 in", color: "var(--depth-0)" },
      { label: "1.2–3 in", color: "var(--depth-1)" },
      { label: "3–6 in", color: "var(--depth-2)" },
      { label: "6–12 in", color: "var(--depth-3)" },
      { label: "1.00–1.50 ft", color: "var(--depth-4)" },
      { label: "1.50–2.00 ft", color: "var(--depth-5)" },
      { label: "2.00–2.50 ft", color: "var(--depth-6)" },
      { label: "2.50–3.00 ft", color: "var(--depth-7)" },
      { label: "3.00–4.00 ft", color: "var(--depth-8)" },
      { label: "4.00–5.00 ft", color: "var(--depth-9)" },
      { label: "5.00+ ft", color: "var(--depth-10)" }
    ];

    let DYNAMIC_LEGEND = [];


function cloneStyleObject(value) {
      return JSON.parse(JSON.stringify(value || {}));
    }

    function styleEsriBuildingBasemap(style, keepRoadSymbols = true) {
      const next = cloneStyleObject(style);
      if (!Array.isArray(next.layers)) return next;

      // The default MapLibre light intensity produces extreme contrast
      // between roof and wall faces. With thousands of aligned shore-town
      // footprints, those dark wall faces collapse into long horizontal
      // bands at overview scale. A soft viewport light preserves true 3D
      // geometry and the existing material color without the stripe effect.
      next.light = {
        ...(next.light || {}),
        anchor: "viewport",
        color: "#ffffff",
        intensity: 0.18
      };

      next.layers = next.layers.map(layer => {
        const id = String(layer?.id || "").toLowerCase();
        const sourceLayer = String(layer?.["source-layer"] || "").toLowerCase();
        const joined = `${id} ${sourceLayer}`;
        // 3D extracts labels and route shields from this style. In 2D the
        // separate roads overlay owns the symbols and their sprite sheet.
        if (layer?.type === "symbol") {
          return keepRoadSymbols ? { ...layer, layout: { ...layer.layout, visibility: "none" } } : null;
        }
        if (!layer || layer.layout?.visibility === "none" || /label|poi|place-name|road-name/.test(joined)) return null;

        if (/building|footprint|structure/.test(joined)) {
          if (layer.type === "line") return null;
          const paint = { ...(layer.paint || {}) };
          if (layer.type === "fill") {
            delete paint["fill-pattern"];
            paint["fill-color"] = "#d8d2c6";
            paint["fill-opacity"] = 0.98;
            // Esri publishes a fill edge and a separate outline for every
            // footprint. At overview scale the stacked edges collapse into
            // the dark dashes and bands visible in dense building blocks.
            // Preserve the established beige fill while neutralizing its edge.
            paint["fill-outline-color"] = "#d8d2c6";
          }
          return { ...layer, paint };
        }

        // Per-tile pattern atlases can exceed the flood grid itself. Keep
        // marsh, water and restricted-area geometry with flat map colors.
        // Decorative "/pattern" and foliage layers already have base fills.
        if (layer.paint?.["fill-pattern"]) {
          if (id.endsWith("/pattern") || id.startsWith("leaf type/")) return null;
          const paint = { ...layer.paint };
          delete paint["fill-pattern"];
          paint["fill-color"] = id.startsWith("wetland/") ? "#bed8c3"
            : id.startsWith("water") ? "#acd4df" : "#e4d1c5";
          return { ...layer, paint };
        }
        if (layer.paint?.["line-pattern"]) {
          const paint = { ...layer.paint };
          delete paint["line-pattern"];
          paint["line-color"] = "#a3988c";
          return { ...layer, paint };
        }

        return layer;
      }).filter(Boolean);
      if (!keepRoadSymbols) delete next.sprite;
      return next;
    }

    function styleEsriBuildingForeground(style) {
      const next = cloneStyleObject(style);
      if (!Array.isArray(next.layers)) return next;

      next.layers = next.layers.map(layer => {
        const id = String(layer?.id || "").toLowerCase();
        const sourceLayer = String(layer?.["source-layer"] || "").toLowerCase();
        const isBuildingLayer = /(building|footprint|structure)/.test(`${id} ${sourceLayer}`);
        const isBuildingGeometry = isBuildingLayer && (layer?.type === "fill" || layer?.type === "line");
        if (!isBuildingGeometry) return null;
        const paint = { ...(layer.paint || {}) };
        delete paint[layer.type + "-pattern"];
        if (layer.type === "fill") {
          paint["fill-color"] = "#ddd7cb";
          paint["fill-opacity"] = 0.98;
          paint["fill-outline-color"] = "#bcb2a2";
        } else {
          paint["line-color"] = "#b8ad9d";
          paint["line-opacity"] = 1;
          paint["line-width"] = 1.05;
        }
        return { ...layer, paint };
      }).filter(Boolean);
      delete next.sprite;
      return next;
    }

    function hasEsriVectorRenderer() {
      // The vector plugin can register its factory even if the base plugin failed to load.
      return typeof window.L?.esri?.request === "function" &&
        typeof window.L?.esri?.Vector?.vectorTileLayer === "function";
    }

    function makeEsriBuildingBasemapLayer(paneName = "basemapColorPane") {
      if (!hasEsriVectorRenderer()) return null;

      const options = {
        pane: paneName,
        preserveDrawingBuffer: true,
        style: style => styleEsriBuildingBasemap(style, false)
      };
      if (ESRI_API_KEY) options.apikey = ESRI_API_KEY;

      return makeEsriVectorLayerRemovable(L.esri.Vector.vectorTileLayer(ESRI_OSM_VECTOR_TILE_URL, options));
    }

    function makeEsriBuildingForegroundLayer(paneName = "buildingsPane") {
      if (!hasEsriVectorRenderer()) return null;
      const options = {
        pane: paneName,
        preserveDrawingBuffer: true,
        style: styleEsriBuildingForeground
      };
      if (ESRI_API_KEY) options.apikey = ESRI_API_KEY;
      return makeEsriVectorLayerRemovable(L.esri.Vector.vectorTileLayer(ESRI_OSM_VECTOR_TILE_URL, options));
    }

    // A failed Esri WebGL constructor leaves an empty layer listening to
    // every pinch. Detach it before the existing raster fallback takes over.
    function guardVectorZoom(layer) {
      const attach = layer._asyncAdd;
      if (typeof attach !== "function") return layer;
      layer._asyncAdd = function () {
        const target = this._map, renderer = this._maplibreGL;
        if (!target || !target.hasLayer(this)) return;
        try {
          // Configure the live renderer before its WebGL context is created.
          // Export maps own their separate high-resolution capture buffers.
          if (renderer?.options && target === map) {
            const compact = FLOOD_COMPOSITE_CACHE_COMPACT;
            Object.assign(renderer.options, {
              preserveDrawingBuffer: false,
              maxTileCacheSize: compact ? 12 : 48,
              padding: compact ? 0.05 : 0.1,
              pixelRatio: Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2)
            });
          }
          return attach.call(this);
        } catch (error) {
          if (renderer && target.hasLayer(renderer)) {
            const remove = renderer.onRemove;
            if (!renderer._glMap) {
              renderer.onRemove = function () {
                this._container?.remove();
                this._container = null;
              };
            }
            try { target.removeLayer(renderer); }
            finally { renderer.onRemove = remove; }
          }
          this.fire("load-error", {error});
        }
      };
      return layer;
    }

    function makeEsriVectorLayerRemovable(layer) {
      guardVectorZoom(layer);
      const { onAdd, onRemove } = layer;
      let pendingAdd;
      // Esri 4.3.2 cannot remove a vector layer until its metadata creates
      // the inner renderer. Cancel the deferred attachment on removal so
      // the same layer can be safely mounted again after a 3D handoff.
      layer.onAdd = function (targetMap) {
        if (this._ready) return onAdd.call(this, targetMap);
        pendingAdd = () => {
          pendingAdd = null;
          onAdd.call(this, targetMap);
        };
        this.once("ready", pendingAdd);
      };
      layer.onRemove = function (targetMap) {
        if (pendingAdd) {
          this.off("ready", pendingAdd);
          pendingAdd = null;
        } else if (this._ready) {
          onRemove.call(this, targetMap);
        }
      };
      return layer;
    }

    let map = null;
    let basemapGrayLayer = null;
    let basemapColorLayer = null;
    let satelliteLayer = null;
    let roadsLayer = null;
    let buildingsLayer = null;
    let parcelsLayer = null;
    let nsiStructuresLayer = null;
    let parcelFeatures = [];
    let nsiStructureFeatures = [];
    let houseAlertCdfData = null;
    let houseAlertCdfPromise = null;
    let parcelLoadPromise = null;
    let nsiStructureLoadPromise = null;
    let parcelLayerGeneration = 0;
    let nsiLayerGeneration = 0;
    let nsiStructureRenderer = null;
    let depthQueryGridPromise = null;
    let developedQueryGridPromise = null;
    let depthQueryImagePromise = null;
    let physicsForecastManifests = {};
    let physicsQueryImageCache = new Map();
    let renderedFloodPixelCache = null;
    let drainageRasterImageCache = new Map();
    let fillingCompositeCache = new Map();
    let drainageCompositeCache = new Map();
    let bathtubStageOverlayCache = new Map();
    let cityBoundaryOutline = null;
    let cityBoundaryMask = null;
    let cityBoundaryGuide = null;
    let townAddressMarker = null;
    let townAddressSearchGeneration = 0;
    let persistentFloodPopup = null;
    let persistentDepthQueryContext = null;
    let selectedParcelFeature = null;
    let mapClickMode = "building";
    let mapQueryGeneration = 0;

    let exportMap = null;
    let exportBasemapColorLayer = null;
    let exportSatelliteLayer = null;
    let exportRoadsLayer = null;
    let exportBuildingsLayer = null;
    let exportParcelsLayer = null;
    let exportBoundaryOutline = null;
    let exportBoundaryMask = null;
    let exportBoundaryGeometryRings = null;
    let exportBoundaryGeometryFeature = null;
    let exportFloodLayer = null;
    let municipalBoundaryLoadPromise = null;
    let municipalBoundaryFeature = null;
    let municipalBoundaryRings = [];
    let currentFloodLayer = null;
    let pendingFloodLayer = null;
    let floodLatLngBounds = null;
    let floodOverlayGeometryMode = "world-file";
    let mapHasFit = false;
    let deferredMapLayersStarted = false;

    let forecastData = null;
    let currentForecastScenario = "mean";
    const FORECAST_SCENARIOS = {
      lowEnd: { label: "Best Case", percentile: "", buttonId: "forecastLowBtn" },
      mean: { label: "Likely", percentile: "", buttonId: "forecastMeanBtn" },
      highEnd: { label: "Worst Case", percentile: "", buttonId: "forecastHighBtn" }
    };
    let returnIntervalData = null;
    let currentReturnIntervalYears = 10;
    const RETURN_INTERVAL_OPTIONS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
    let observedData = null;
    let canonicalDailyData = null;
    let observed15MinuteData = null;
    let observed15MinuteArchivePromise = null;
    let observedArchiveIndexTextPromise = null;
    let observed15MinuteDaysByDate = new Map();
    // Distinct caches: identical dates do not imply identical gauge or cadence.
    let lewesHourlyDaysByDate = new Map();
    let observedArchiveUnavailableYears = new Set();
    let lewesHourlyData = null;
    let lewesArchiveIndexData = null;
    let lewesArchiveIndexPromise = null;
    let lewesArchiveIndexWarmupScheduled = false;
    let observedArchiveYearPromises = new Map();
    let observedArchiveLoadedYears = new Set();
    let observedDaysCache = null;
    let observedMonthKeys = [];
    let topTideEvents = [];
    let historicTopTideEntries = [];
    let historicalTopTidesPromise = null;
    let backgroundDataPromise = null;
    let currentMonthKey = null;
    let selectedObservedDate = null;

    let currentDataMode = DEFAULT_DATA_MODE;
    let currentOverlayMode = DEFAULT_OVERLAY_MODE;
    let currentSeriesHours = [];
    let currentHourIndex = 0;
    let currentSelectedLabel = "Forecast";
    let currentSelectedSubLabel = "--";
    let currentViewType = "forecast";
    let currentDatum = "mllw";
    let currentTimelineIntervalMinutes = 60;
    let currentRawSeriesHours = [];

    function physicsCycleIdFromUtc(value) {
      // The producer names hourly cycles YYYYMMDDTHH00Z, without seconds.
      // Reject missing zones and normalized invalid dates before selecting a
      // cycle-specific pointer; Date.parse alone accepts dates such as Feb 30.
      const parts = typeof value === "string" && value.match(
        /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-](\d{2}):(\d{2}))$/
      );
      if (!parts || Number(parts[2]) > 23 || Number(parts[3]) > 59 ||
          Number(parts[4] || 0) > 59 || (parts[5] && !/^0+$/.test(parts[5])) ||
          Number(parts[7] || 0) > 23 || Number(parts[8] || 0) > 59) return "";
      const midnight = Date.parse(`${parts[1]}T00:00:00Z`);
      const timestamp = Date.parse(value);
      if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== parts[1] ||
          !Number.isFinite(timestamp)) return "";
      const cycle = new Date(timestamp);
      if (cycle.getUTCMinutes() || cycle.getUTCSeconds() || cycle.getUTCMilliseconds()) return "";
      const iso = cycle.toISOString();
      return /^\d{4}-/.test(iso) ? iso.slice(0, 16).replace(/[-:]/g, "") + "Z" : "";
    }

    function physicsPointerUrl() {
      const cycleId = physicsCycleIdFromUtc(forecastData?.petssCycleUtc);
      const cyclePointerPath = PHYSICS_FORECAST_CYCLE_POINTER_TEMPLATE && cycleId
        ? PHYSICS_FORECAST_CYCLE_POINTER_TEMPLATE.replaceAll("{cycleId}", cycleId)
        : "";
      const pointerPath = cyclePointerPath || PHYSICS_FORECAST_POINTER_URL;
      if (!pointerPath) return "";
      const url = new URL(pointerPath, window.location.href);
      url.searchParams.set("_cycle_check", String(Math.floor(Date.now() / 300000)));
      return url.href;
    }

    function resolvePhysicsFileRecord(record, manifestUrl) {
      if (!record?.path || !manifestUrl) return null;
      return { ...record, url: new URL(record.path, manifestUrl).href };
    }

    function hydratePhysicsManifest(manifest, manifestUrl) {
      const hydrate = record => ({
        ...record,
        visible: resolvePhysicsFileRecord(record.visible, manifestUrl),
        impact: resolvePhysicsFileRecord(record.impact, manifestUrl),
        query: resolvePhysicsFileRecord(record.query, manifestUrl)
      });
      return {
        ...manifest,
        frames: (Array.isArray(manifest?.frames) ? manifest.frames : []).map(hydrate),
        dailyMaximums: (Array.isArray(manifest?.dailyMaximums) ? manifest.dailyMaximums : []).map(hydrate)
      };
    }

    function getActivePhysicsManifest() {
      return physicsForecastManifests[currentForecastScenario] || null;
    }

    async function loadPhysicsForecast(force = false) {
      if (!PHYSICS_FORECAST_POINTER_URL && !PHYSICS_FORECAST_CYCLE_POINTER_TEMPLATE) return null;
      if (Object.keys(physicsForecastManifests).length && !force) {
        return getActivePhysicsManifest();
      }
      const generation = archiveGeneration;
      const pointerUrl = physicsPointerUrl();
      if (!pointerUrl) return null;
      const pointer = await fetchJson(pointerUrl);
      if (generation !== archiveGeneration) throw new Error("Physics request superseded by Reload");
      const manifestUrls = pointer?.manifestUrls && typeof pointer.manifestUrls === "object"
        ? pointer.manifestUrls
        : (pointer?.manifestUrl ? { [pointer.scenario || "mean"]: pointer.manifestUrl } : {});
      if (pointer?.status !== "complete" || !Object.keys(manifestUrls).length) {
        throw new Error("The physics forecast pointer is not complete.");
      }
      const hydrated = await Promise.all(Object.entries(manifestUrls).map(async ([scenario, rawUrl]) => {
        const manifestUrl = new URL(rawUrl, pointerUrl).href;
        const manifest = await fetchJson(manifestUrl);
        const recordsValid = records => Array.isArray(records) && records.length &&
          records.every(record => record?.visible?.path && record?.impact?.path && record?.query?.path);
        if (
          manifest?.status !== "complete" ||
          manifest?.schema !== "north-wildwood-physics-forecast-v2" ||
          manifest?.image?.crs !== "EPSG:3857" ||
          manifest?.image?.coordinateSystem !== "web-mercator" ||
          !Array.isArray(manifest?.boundsWgs84) ||
          !recordsValid(manifest?.frames) ||
          !recordsValid(manifest?.dailyMaximums)
        ) {
          throw new Error(`The ${scenario} physics forecast manifest is invalid.`);
        }
        if (pointer.cycleId && manifest.cycleId !== pointer.cycleId) {
          throw new Error("The physics pointer and manifest cycle do not match.");
        }
        if ((manifest.scenario || "mean") !== scenario) {
          throw new Error(`The ${scenario} physics manifest has the wrong scenario label.`);
        }
        return [scenario, hydratePhysicsManifest(manifest, manifestUrl)];
      }));
      if (generation !== archiveGeneration) throw new Error("Physics request superseded by Reload");
      physicsForecastManifests = Object.fromEntries(hydrated);
      physicsQueryImageCache = new Map();
      return getActivePhysicsManifest() || hydrated[0]?.[1] || null;
    }

    function physicsManifestMatchesForecastCycle(manifest = getActivePhysicsManifest()) {
      if (!manifest || !forecastData || isV41Forecast(forecastData)) return false;
      const physicsCycle = Date.parse(manifest?.petssSource?.cycleUtc || "");
      const dashboardCycle = Date.parse(forecastData?.petssCycleUtc || "");
      return Number.isFinite(physicsCycle) &&
        Number.isFinite(dashboardCycle) &&
        physicsCycle === dashboardCycle;
    }

    function physicsForecastApplies() {
      // A pre-rendered physics image from another terrain release cannot
      // represent crest overtopping or retained water on this surface.
      if (typeof TOWN_CONFIG !== "undefined" && TOWN_CONFIG.overlays?.halfFootHydraulics) return false;
      return Boolean(
        currentDataMode === "forecast" &&
        physicsManifestMatchesForecastCycle()
      );
    }

    function physicsFrameToForecastEntry(frame) {
      const stage = Number(frame?.boundaryStageNavd88Ft);
      return {
        timeUtc: frame.timeUtc,
        displayTimeUtc: frame.timeUtc,
        navd88StageFt: stage,
        stageFt: stage,
        value: stage,
        timelineIntervalMinutes: 15,
        observationInterval: "15min",
        physicsFrame: frame,
        physicsCycleId: getActivePhysicsManifest()?.cycleId || "",
        isPhysicsForecast: true
      };
    }

    function getPhysicsForecastDisplaySeries() {
      const manifest = getActivePhysicsManifest();
      if (!physicsForecastApplies() || !manifest) return null;
      const allFrames = annotateHydraulicSeries(manifest.frames.map(physicsFrameToForecastEntry));
      const interval = getTimelineIntervalMinutes();
      if (interval === 15) return allFrames;
      if (interval === 60) {
        return allFrames
          .filter(entry => entry.physicsFrame?.isHourlySourcePoint)
          .map(entry => ({ ...entry, timelineIntervalMinutes: 60, observationInterval: "1hour" }));
      }
      const entriesByLocalDate = new Map();
      allFrames.forEach(entry => {
        const parts = getNyParts(getEntryESTDate(entry));
        if (!parts) return;
        const key = `${parts.year}-${parts.month}-${parts.day}`;
        if (!entriesByLocalDate.has(key)) entriesByLocalDate.set(key, []);
        entriesByLocalDate.get(key).push(entry);
      });
      return manifest.dailyMaximums.map(daily => {
        const entries = entriesByLocalDate.get(daily.dateLocal) || [];
        const peak = entries.reduce((best, entry) => (
          !best || getStageValue(entry) > getStageValue(best) ? entry : best
        ), entries[0] || allFrames[0]);
        return {
          ...peak,
          observedDate: daily.dateLocal,
          observationInterval: "daily",
          timelineIntervalMinutes: 1440,
          isDailyMaximum: true,
          dailyMaximumKind: "forecast",
          physicsDailyMaximum: daily
        };
      });
    }

    function getPhysicsAssetForEntry(entry) {
      if (!physicsForecastApplies()) return null;
      return entry?.physicsDailyMaximum || entry?.physicsFrame || null;
    }

    function getPhysicsDisplayRecord(asset, mode = currentOverlayMode) {
      return mode === "dynamic" ? asset?.impact : asset?.visible;
    }

    let playTimer = null;
    let playbackObservedDaysAdvanced = 0;
    let playbackPausedForConfirmation = false;
    let overlayOpacity = DEFAULT_OPACITY;
    let lastRenderToken = 0;
    let selectionGeneration = 0;
    let archiveGeneration = 0;
    let floodFrameState = "unavailable";
    let currentSelectionQualityNote = "";
    let nwsAlertRefreshTimer = null;
    let nwsAlertPromise = null;
    let lastSuccessfulNwsAlerts = null;
    let imageExistsCache = new Map();
    let overlayRecordCache = new Map();
    let preloadPromiseCache = new Map();
    let exportInProgress = false;
    let exportCancelRequested = false;
    let activeGifExport = null;
    let gifWorkerUrlPromise = null;
    let exportImageElementCache = new Map();
    let exportAvailabilityDayMapCache = null;
    let exportAvailabilityMonthMapCache = null;
    let exportAvailabilityBoundsCache = null;
    let observedExportDayIndexCache = null;
    let exportTimePickerRenderRaf = null;

    function pad2(n) {
      return String(n).padStart(2, "0");
    }

    function toast(msg = "") {
      if (/^(?:failed to fetch\.?|load failed\.?|networkerror when attempting to fetch resource\.?)$/i.test(String(msg).trim())) return;
      const el = document.getElementById("toast");
      const textEl = document.getElementById("toastMessage");
      if (!el) return;
      if (!msg) {
        el.classList.remove("show");
        if (textEl) textEl.textContent = "";
        return;
      }
      if (textEl) textEl.textContent = msg;
      else el.textContent = msg;
      el.classList.add("show");
    }

    let floodBannerDismissed = false;

    function clearTopBanner() {
      floodBannerDismissed = true;
      const banner = document.getElementById("topBanner");
      if (banner) banner.classList.remove("alert");
    }

    function setBanner(active, title = "", meta = "", count = 0) {
      const banner = document.getElementById("topBanner");
      if (!banner) return;
      if (TOWN_CONFIG?.alerts?.enabled === false) {
        banner.classList.remove("alert");
        banner.hidden = true;
        banner.setAttribute("aria-hidden", "true");
        return;
      }
      if (!active) floodBannerDismissed = false;
      banner.classList.toggle("alert", Boolean(active) && !floodBannerDismissed);
      document.getElementById("bannerTitle").textContent = title || "No active flood alerts";
      document.getElementById("bannerMeta").textContent = meta || "";
      document.getElementById("bannerCount").textContent = `${count} active`;
    }

    async function fetchJson(url, options = {}) {
      const { timeoutMs = 30000, ...requestOptions } = options;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          cache: "no-store",
          headers: { "Accept": "application/geo+json, application/json" },
          signal: controller.signal,
          ...requestOptions
        });
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
        return await response.json();
      } finally {
        window.clearTimeout(timer);
      }
    }

    function setOpacityText() {
      const percent = Math.round(overlayOpacity * 100);
      const slider = document.getElementById("opacitySlider");
      document.getElementById("opacityText").textContent = `${percent}%`;
      slider.setAttribute("aria-valuetext", `${percent} percent`);
      slider.style.setProperty("--opacity-fill", `${percent}%`);
    }

    function getDatumLabel() {
      return currentDatum === "mllw" ? "MLLW" : "NAVD88";
    }

    function getDatumLongLabel() {
      return currentDatum === "mllw" ? formatDatumToggleLabel() : "NAVD88";
    }

    function normalizeStageValue(value) {
      if (value == null || typeof value === "boolean" ||
          (typeof value !== "number" && typeof value !== "string") ||
          (typeof value === "string" && !value.trim())) return null;
      const n = Number(value);
      if (!Number.isFinite(n)) return null;
      return n;
    }

    function convertStageForDisplay(value) {
      const n = normalizeStageValue(value);
      if (!Number.isFinite(n)) return null;
      return n + (DATUM_OFFSETS[currentDatum] || 0);
    }

    function formatStageForDisplay(value, digits = 2) {
      const converted = convertStageForDisplay(value);
      return Number.isFinite(converted) ? `${converted.toFixed(digits)} ft` : "--";
    }

    function updateDatumUI() {
      const pill = document.getElementById("datumPill");
      const navdBtn = document.getElementById("datumNavd88Btn");
      const mllwBtn = document.getElementById("datumMllwBtn");
      const stageSub = document.getElementById("stageSubText");
      if (pill) pill.textContent = getDatumLabel();
      if (navdBtn) {
        const isActive = currentDatum === "navd88";
        navdBtn.classList.toggle("active", isActive);
        navdBtn.setAttribute("aria-pressed", String(isActive));
      }
      if (mllwBtn) {
        const isActive = currentDatum === "mllw";
        mllwBtn.classList.toggle("active", isActive);
        mllwBtn.setAttribute("aria-pressed", String(isActive));
      }
      if (stageSub) stageSub.textContent = getDatumLongLabel();
    }

    function getTimelineIntervalMinutes() {
      return currentTimelineIntervalMinutes === 15 || currentTimelineIntervalMinutes === 1440
        ? currentTimelineIntervalMinutes
        : 60;
    }

    function getTimelineIntervalLabel(minutes = getTimelineIntervalMinutes()) {
      if (minutes === 15) return "15 min";
      if (minutes === 1440) return "daily maximum";
      return "1 hour";
    }

    function updateTimelineIntervalUI() {
      const minutes = getTimelineIntervalMinutes();

      const hourBtn = document.getElementById("intervalHourBtn");
      const quarterBtn = document.getElementById("intervalQuarterBtn");
      const dailyBtn = document.getElementById("intervalDailyBtn");
      if (hourBtn) {
        const active = minutes === 60;
        hourBtn.classList.toggle("active", active);
        hourBtn.setAttribute("aria-pressed", String(active));
      }
      if (quarterBtn) {
        const active = minutes === 15;
        quarterBtn.classList.toggle("active", active);
        quarterBtn.setAttribute("aria-pressed", String(active));
      }
      if (dailyBtn) {
        const active = minutes === 1440;
        dailyBtn.classList.toggle("active", active);
        dailyBtn.setAttribute("aria-pressed", String(active));
      }

      const dock = document.getElementById("timelineDock");
      if (dock) dock.dataset.timelineInterval = String(minutes);
    }

    function updateObservedResolutionUI() {
      updateTimelineIntervalUI();
    }

    function getForecastScenarioConfig(scenario = currentForecastScenario) {
      return FORECAST_SCENARIOS[scenario] || FORECAST_SCENARIOS.mean;
    }

    function getForecastScenarioLabel(scenario = currentForecastScenario) {
      return getForecastScenarioConfig(scenario).label;
    }

    function isV41Forecast(data) {
      return data?.experimental === true && data.sourceType === "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS";
    }

    function getForecastScenarioPercentileLabel(scenario = currentForecastScenario) {
      const label = getForecastScenarioConfig(scenario).percentile;
      return isV41Forecast(forecastData) ? ["ShorelySafe V41", label].filter(Boolean).join(" · ") : label;
    }

    function getForecastScenarioHours(data = forecastData, scenario = currentForecastScenario) {
      if (!data) return [];
      const record = data.scenarioForecasts?.[scenario] || data.forecasts?.[scenario];
      if (Array.isArray(record?.hours)) return record.hours;
      return scenario === "mean" && Array.isArray(data.hours) ? data.hours : [];
    }

    function getActiveForecastHours() {
      return getForecastScenarioHours(forecastData, currentForecastScenario);
    }

    function updateForecastScenarioButtons() {
      for (const [scenario, cfg] of Object.entries(FORECAST_SCENARIOS)) {
        const btn = document.getElementById(cfg.buttonId);
        if (!btn) continue;
        const isActive = scenario === currentForecastScenario;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
      }
      const pill = document.getElementById("forecastScenarioPill");
      if (pill) pill.textContent = getForecastScenarioLabel();
      if (currentDataMode === "forecast") {
        const dataPill = document.getElementById("dataModePill");
        if (dataPill) dataPill.textContent = getForecastScenarioLabel();
      }
    }

    async function switchForecastScenario(scenario) {
      if (!FORECAST_SCENARIOS[scenario]) return;
      if (scenario === currentForecastScenario && currentDataMode === "forecast"
          && ((currentSeriesHours.length && (typeof floodFrameState === "undefined" || floodFrameState !== "failed")) ||
              loadForecast.pendingSelectionGeneration === selectionGeneration)
          && loadTopTideEvent.pendingSelectionGeneration !== selectionGeneration) return;
      stopPlayback();
      const preferredEntry = currentDataMode === "forecast" ? currentSeriesHours[getTimelineNavigationIndex()] : null;
      const floodSelectionToken = cancelPendingFloodFrame();
      toast("");
      currentForecastScenario = scenario;
      currentDataMode = "forecast";
      updateForecastScenarioButtons();
      updateDataModeButtons();
      cancelPendingFloodFrame(false);
      await loadForecast(preferredEntry);
      if (floodSelectionToken !== lastRenderToken) return false;
      renderTopTides();
      await renderHour(currentHourIndex);
    }

    function getReturnIntervalRecord(years = currentReturnIntervalYears) {
      const requested = Number(years);
      return (returnIntervalData?.intervals || []).find(item => Number(item?.years) === requested) || null;
    }

    function getReturnIntervalLabel(years = currentReturnIntervalYears) {
      const value = Number(years);
      return value === 1 ? "Every Year" : `Every ${value.toLocaleString("en-US")} Years`;
    }

    function getReturnIntervalStormLabel(years = currentReturnIntervalYears) {
      const value = Number(years);
      return `${value.toLocaleString("en-US")}-Year Storm`;
    }

    function updateReturnIntervalButtons() {
      RETURN_INTERVAL_OPTIONS.forEach(years => {
        const btn = document.querySelector(`[data-return-years="${years}"]`);
        if (!btn) return;
        const active = years === currentReturnIntervalYears;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      const pill = document.getElementById("returnIntervalPill");
      if (pill) pill.textContent = getReturnIntervalLabel();
      if (currentDataMode === "return-interval") {
        const dataPill = document.getElementById("dataModePill");
        if (dataPill) dataPill.textContent = getReturnIntervalLabel();
      }
    }

    function getReturnIntervalStormDay(offsetHours) {
      const windowHours = Number(returnIntervalData?.windowHours) || 24;
      // Both ends are sampled. The terminal sample closes the last storm day
      // even when it falls exactly 24 (or 48, etc.) hours from the start.
      const day = Math.floor((offsetHours + windowHours / 2) / 24) + 1;
      return Math.max(1, Math.min(day, Math.ceil(windowHours / 24)));
    }

    function buildReturnIntervalDailyMaximumSeries(entries) {
      const source = Array.isArray(entries) ? entries : [];
      const bestByStormDay = new Map();
      source.forEach(entry => {
        const offset = Number(entry?.offsetHours);
        const stage = getStageValue(entry);
        if (!Number.isFinite(offset) || !Number.isFinite(stage)) return;
        const day = getReturnIntervalStormDay(offset);
        const existing = bestByStormDay.get(day);
        if (!existing || stage > getStageValue(existing)) bestByStormDay.set(day, entry);
      });
      return Array.from(bestByStormDay.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([day, entry]) => ({
          ...entry,
          syntheticStormDay: day,
          observationInterval: "daily",
          timelineIntervalMinutes: 1440,
          isDailyMaximum: true,
          dailyMaximumKind: "return-interval"
        }));
    }

    function buildReturnIntervalDisplaySeries(entries = currentRawSeriesHours) {
      const source = annotateHydraulicSeries(Array.isArray(entries) ? entries : []);
      if (getTimelineIntervalMinutes() === 1440) return buildReturnIntervalDailyMaximumSeries(source);
      if (getTimelineIntervalMinutes() === 15) {
        return source.map(entry => ({
          ...entry,
          timelineIntervalMinutes: 15,
          observationInterval: "15min"
        }));
      }
      return source
        .filter(entry => Math.abs(Number(entry?.offsetHours) - Math.round(Number(entry?.offsetHours))) < 1e-8)
        .map(entry => ({
          ...entry,
          timelineIntervalMinutes: 60,
          observationInterval: "1hour"
        }));
    }

    async function loadReturnInterval(preferredEntry = null, options = {}) {
      const generation = options.generation ?? ++selectionGeneration;
      if (generation !== selectionGeneration) return false;
      const request = { generation };
      loadReturnInterval.pendingSelection = request;
      try {
        // A modeled selection owns its data request. Overlay and cadence
        // changes may update that selection while its first response loads.
        currentDataMode = "return-interval";
        currentViewType = "return-interval";
        currentRawSeriesHours = [];
        currentSeriesHours = [];
        currentHourIndex = 0;
        currentSelectedLabel = `${getReturnIntervalLabel()} Flood`;
        currentSelectedSubLabel = "";
        syncSliderBounds();
        document.getElementById("hourSlider").value = "0";
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = "";
        renderTimelineMeta();
        renderTimelineDays();
        setFloodFrameStatus("", "info");

        if (!returnIntervalData || options.forceRefresh) {
          const payload = await fetchJson(withFreshJsonUrl(RETURN_INTERVALS_URL));
          if (generation !== selectionGeneration) return false;
          returnIntervalData = payload;
        }
        if (generation !== selectionGeneration) return false;
        const record = getReturnIntervalRecord();
        if (!record || !Array.isArray(record.series15min) || !record.series15min.length) {
          throw new Error(`${getReturnIntervalLabel()} synthetic storm is unavailable.`);
        }
        const targetNavd88Ft = Number(record.targetNavd88Ft ?? record.weightedNavd88Ft ?? record.naccsNavd88Ft);
        if (!Number.isFinite(targetNavd88Ft)) {
          throw new Error(`${getReturnIntervalLabel()} target water level is unavailable.`);
        }

        clearExportAvailabilityCache();
        currentRawSeriesHours = annotateHydraulicSeries(record.series15min);
        currentSeriesHours = buildReturnIntervalDisplaySeries(currentRawSeriesHours);
        currentSelectedSubLabel = `${targetNavd88Ft.toFixed(2)} ft NAVD88`;
        syncSliderBounds();
        currentHourIndex = preferredEntry
          ? findClosestEntryIndex(currentSeriesHours, preferredEntry)
          : getPeakHourIndex(currentSeriesHours);
        document.getElementById("hourSlider").value = String(currentHourIndex);
        updateReturnIntervalButtons();
        return true;
      } catch (error) {
        if (generation !== selectionGeneration || currentDataMode !== "return-interval") return false;
        returnIntervalData = null;
        currentRawSeriesHours = [];
        currentSeriesHours = [];
        currentHourIndex = 0;
        currentSelectedSubLabel = "";
        syncSliderBounds();
        document.getElementById("hourSlider").value = "0";
        clearFloodLayer();
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = "Modeled flood data could not load";
        renderTimelineMeta();
        renderTimelineDays();
        reportFloodFrameFailure();
        const message = "Modeled flood data could not load. Select a modeled flood to retry.";
        setFloodFrameStatus(message, "error");
        toast(message);
        return false;
      } finally {
        if (loadReturnInterval.pendingSelection === request) loadReturnInterval.pendingSelection = null;
      }
    }

    async function switchReturnInterval(years) {
      const requested = Number(years);
      if (!RETURN_INTERVAL_OPTIONS.includes(requested)) return;
      if (requested === currentReturnIntervalYears && currentDataMode === "return-interval" &&
          ((currentSeriesHours.length && (typeof floodFrameState === "undefined" || floodFrameState !== "failed")) ||
              loadReturnInterval.pendingSelection?.generation === selectionGeneration) &&
          loadTopTideEvent.pendingSelectionGeneration !== selectionGeneration) return;
      stopPlayback();
      const generation = ++selectionGeneration;
      cancelPendingFloodFrame();
      toast("");
      currentReturnIntervalYears = requested;
      currentDataMode = "return-interval";
      currentViewType = "return-interval";
      updateDataModeButtons();
      cancelPendingFloodFrame(false);
      const loaded = await loadReturnInterval(null, { generation });
      if (generation !== selectionGeneration || loaded === false) return false;
      await renderHour(currentHourIndex);
    }

    function getNyParts(date) {
      if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
      const parts = {};
      for (const part of NY_PARTS_FORMATTER.formatToParts(date)) {
        if (part.type !== "literal") parts[part.type] = part.value;
      }
      const hour12 = Number(parts.hour || 0) % 12;
      const dayPeriod = String(parts.dayPeriod || "").toUpperCase();
      parts.hour24 = String(dayPeriod === "PM" ? hour12 + 12 : hour12);
      return parts;
    }

    function getNyDateTimeLabel(date, options = {}) {
      const parts = getNyParts(date);
      if (!parts) return "--";
      const weekday = parts.weekday || "";
      const month = parts.month || "00";
      const day = parts.day || "00";
      const year = parts.year || "0000";
      const hour = parts.hour || "--";
      const minute = parts.minute || "00";
      const tz = parts.timeZoneName || "ET";
      const includeWeekday = options.includeWeekday !== false;
      const includeDate = options.includeDate !== false;
      const includeZone = options.includeZone !== false;
      const compact = options.compact === true;
      const dateText = includeDate ? `${month}/${day}/${year}` : "";
      const timeText = compact ? `${hour}:${minute} ${parts.dayPeriod || ""}`.trim() : `(${hour}:${minute} ${parts.dayPeriod || ""})`;
      return [
        includeWeekday ? weekday : "",
        dateText,
        timeText,
        includeZone ? tz : ""
      ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    }

    function formatNyLocalIso(date) {
      const parts = getNyParts(date);
      if (!parts) return "";
      return `${parts.year}-${parts.month}-${parts.day}T${pad2(Number(parts.hour24))}:${parts.minute}`;
    }

function detectSeriesResolutionMinutes(entries = []) {
      const times = entries
        .map(entryTimeMs)
        .filter(t => Number.isFinite(t))
        .sort((a, b) => a - b);

      const diffs = [];
      for (let i = 1; i < times.length; i++) {
        const diffMinutes = (times[i] - times[i - 1]) / 60000;
        if (diffMinutes > 0) diffs.push(diffMinutes);
      }
      if (!diffs.length) return null;
      diffs.sort((a, b) => a - b);
      return diffs[Math.floor(diffs.length / 2)];
    }

    function getLocalNyDateCandidates(timeEST) {
      const match = String(timeEST || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (!match) return [];
      const [, y, m, d, hh, mm] = match;
      const targetLocalMs = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm));
      // New York uses UTC-4/UTC-5 throughout the supported gauge archive.
      // Round-trip both offsets: spring-forward has no candidate and fall-back
      // has two distinct instants, in chronological order.
      return [4, 5].map(offset => new Date(targetLocalMs + offset * 60 * 60 * 1000)).filter(date => {
        const parts = getNyParts(date);
        return parts && parts.year === y && parts.month === m && parts.day === d &&
          Number(parts.hour24) === Number(hh) && parts.minute === mm;
      });
    }

function parseStoredLocalNyToDate(timeEST) {
      // Legacy wall-time records retain the earlier repeated hour. Interactive
      // export editors expose both candidates and keep their selected instant.
      return getLocalNyDateCandidates(timeEST)[0] || null;
    }


    function getStoredEntryHourIndex(entry) {
      const raw = String(entry?.displayTimeEST || entry?.timeEST || entry?.timeEst || "");
      const match = raw.match(/^\d{4}-\d{2}-\d{2}T(\d{2}):/);
      if (match) {
        const hour = Number(match[1]);
        if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
      }

      const d = getEntryESTDate(entry);
      const parts = d ? getNyParts(d) : null;
      const fallback = Number(parts?.hour24);
      if (Number.isInteger(fallback) && fallback >= 0 && fallback <= 23) return fallback;

      const direct = Number(entry?.hourIndex);
      return Number.isInteger(direct) && direct >= 0 && direct <= 23 ? direct : null;
    }

    const GAUGE_OUTAGE_THRESHOLD_HOURS = 12;

    function getTimelineFrameHours(entry) {
      const explicitMinutes = Number(entry?.timelineIntervalMinutes);
      if (Number.isFinite(explicitMinutes) && explicitMinutes > 0) return explicitMinutes / 60;
      if (entry?.observationInterval === "15min") return 0.25;
      if (entry?.observationInterval === "daily") return 24;
      return getTimelineIntervalMinutes() === 15 ? 0.25 : 1;
    }

    function getLongestGaugeOutageHours(series = [], startIndex = 0, endIndex = null, options = null) {
      if (!Array.isArray(series) || !series.length) return 0;
      options = options || {};
      const start = Math.max(0, Number(startIndex) || 0);
      let end = Math.min(series.length - 1, endIndex == null ? series.length - 1 : Number(endIndex));
      if (options.ignoreTrailingGap) {
        while (end >= start) {
          const entry = series[end];
          const missing = entry?.isMissingObservedHour || entry?.isMissingTimelineFrame || !Number.isFinite(getStageValue(entry));
          if (!missing) break;
          end -= 1;
        }
      }
      let longest = 0;
      let current = 0;
      for (let index = start; index <= end; index++) {
        const entry = series[index];
        const missing = entry?.isMissingObservedHour || entry?.isMissingTimelineFrame || !Number.isFinite(getStageValue(entry));
        if (missing) {
          current += getTimelineFrameHours(entry);
          longest = Math.max(longest, current);
        } else {
          current = 0;
        }
      }
      return Number(longest.toFixed(2));
    }

    function isLatestObservedSeriesSegment(series = [], startIndex = 0, endIndex = null) {
      if (!Array.isArray(series) || !series.length) return false;
      const latestDate = getLatestObservedDate();
      if (!latestDate) return false;
      const start = Math.max(0, Number(startIndex) || 0);
      const end = Math.min(series.length - 1, endIndex == null ? series.length - 1 : Number(endIndex));
      return series.slice(start, end + 1).some(entry =>
        entry?.observedDate === latestDate
        && !entry?.isMissingObservedHour
        && !entry?.isMissingTimelineFrame
        && Number.isFinite(getStageValue(entry))
      );
    }

    function getDisplayedGaugeOutageHours(series = [], startIndex = 0, endIndex = null) {
      return getLongestGaugeOutageHours(series, startIndex, endIndex, {
        ignoreTrailingGap: isLatestObservedSeriesSegment(series, startIndex, endIndex)
      });
    }

    function hasDisplayedLongGaugeOutage(series = [], startIndex = 0, endIndex = null) {
      return getDisplayedGaugeOutageHours(series, startIndex, endIndex) > GAUGE_OUTAGE_THRESHOLD_HOURS;
    }

    function findClosestEntryIndex(series, referenceEntry) {
      if (!Array.isArray(series) || !series.length || !referenceEntry) return 0;
      const target = entryTimeMs(referenceEntry);
      if (target == null) return 0;
      let bestIndex = 0;
      let bestDiff = Infinity;
      series.forEach((entry, idx) => {
        const t = entryTimeMs(entry);
        if (t == null) return;
        const diff = Math.abs(t - target);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIndex = idx;
        }
      });
      return bestIndex;
    }

    function findClosestMeasuredEntryIndex(series, referenceEntry) {
      if (!Array.isArray(series) || !series.length) return 0;
      const measured = series
        .map((entry, idx) => ({ entry, idx, time: entryTimeMs(entry) }))
        .filter(item =>
          Number.isFinite(item.time)
          && Number.isFinite(getStageValue(item.entry))
          && !item.entry?.isMissingObservedHour
          && !item.entry?.isMissingTimelineFrame
        );
      if (!measured.length) return findClosestEntryIndex(series, referenceEntry);

      const target = entryTimeMs(referenceEntry);
      if (!Number.isFinite(target)) return measured[measured.length - 1].idx;

      let best = measured[0];
      let bestDiff = Math.abs(best.time - target);
      measured.slice(1).forEach(item => {
        const diff = Math.abs(item.time - target);
        if (diff < bestDiff || (diff === bestDiff && item.time > best.time)) {
          best = item;
          bestDiff = diff;
        }
      });
      return best.idx;
    }

    function applyObservedCrestToSource(dayRecord, entries) {
      if (!dayRecord?.officialCrestEntry || entries.length <= 1) return entries;
      return dayRecord.isLewesSurrogate
        ? fitLewesSurrogateTideToCrest(entries, dayRecord.officialCrestEntry)
        : injectOfficialStoneHarborCrest(entries, dayRecord.officialCrestEntry);
    }

    function getObservedSourceHoursForDay(dayRecord, { includeNativeLive = false, includeIndexedPeak = false } = {}) {
      const dateStr = dayRecord?.date || dayRecord?.d;
      const dense = Array.isArray(dayRecord?.timelineRawHours) ? dayRecord.timelineRawHours : [];
      if (dayRecord?.isLewesSurrogate) {
        const compact = dayRecord?.lewesCompactDay || lewesHourlyDaysByDate.get(dateStr);
        if (compact) return applyObservedCrestToSource(dayRecord, decodeLewesHourlyDay({ ...dayRecord, lewesCompactDay: compact }));
      } else if (dateStr) {
        const quarterDay = observed15MinuteDaysByDate.get(dateStr);
        const live = (dense.length ? dense : (Array.isArray(dayRecord?.hours) ? dayRecord.hours : []))
          .filter(entry => entry?.isLiveObservedBackfill && Number.isFinite(getStageValue(entry)));
        if (live.length) {
          const byTime = new Map((quarterDay ? decodeObserved15MinuteDay(quarterDay) : [])
            .map(entry => [entryTimeMs(entry), entry]));
          // IV readings are six-minute measurements. Only exact quarter-hour
          // readings are measured anchors; interpolate the intervening slots
          // within the same thirty-minute gap limit as the primary archive.
          const fresh = buildQuarterHourTimelineSeries(live, {
            kind: "observed", observedDate: dateStr, fillMissingSlots: false,
            requireExactSamples: true, sourceResolutionMinutes: 6, maxGapMinutes: 30
          });
          fresh.forEach(entry => byTime.set(entryTimeMs(entry), entry.isInterpolatedTimelineFrame
            ? { ...entry, observationQuality: "I" } : entry));
          const source = applyObservedCrestToSource(dayRecord, Array.from(byTime.entries())
            .sort((a, b) => a[0] - b[0]).map(([, entry]) => entry));
          if (!includeNativeLive) return source;
          // A daily maximum can occur at a real IV instant between replay slots.
          // Add those readings without changing the quarter-hour replay or crest override.
          const readings = source.concat(live.filter(entry => !byTime.has(entryTimeMs(entry))))
            .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
          // A partial live response can cover only the tail of a published
          // day. Keep the indexed maximum until detail or a real peak arrives.
          const indexedPeak = dayRecord.liveBackfillIndexedPeakNAVD88;
          if (includeIndexedPeak && !quarterDay && Number.isFinite(indexedPeak) &&
              !readings.some(entry => getStageValue(entry) >= indexedPeak)) {
            readings.unshift({
              observedDate: dateStr, navd88StageFt: indexedPeak, stageFt: indexedPeak, value: indexedPeak,
              observationInterval: "daily", timelineIntervalMinutes: 1440,
              isDailyPeakOnly: true, peakTimeKnown: false, source: "canonical-daily-peak-fallback"
            });
          }
          return readings;
        }
        if (quarterDay?.v?.some(value => value != null)) return applyObservedCrestToSource(dayRecord, decodeObserved15MinuteDay(quarterDay));
      }
      if (dense.length) return dense;
      const official = dayRecord?.officialCrestEntry;
      const crestTime = official?.crestTimeKnown ? getEntryESTDate(official) : null;
      if (crestTime && Number.isFinite(getStageValue(official))) {
        return [{
          ...official,
          timeUtc: crestTime.toISOString(),
          sourceStationId: official.sourceSite,
          observationQuality: "C",
          observationInterval: "daily",
          timelineIntervalMinutes: 1440,
          topTideDateOnly: false,
          isDailyPeakOnly: true,
          peakTimeKnown: true
        }];
      }
      const fallbackPeak = normalizeStageValue(dayRecord?.peakNAVD88);
      if (Number.isFinite(fallbackPeak) && dayRecord?.date) {
        return [{
          observedDate: dayRecord.date,
          navd88StageFt: fallbackPeak, stageFt: fallbackPeak, value: fallbackPeak,
          observationInterval: "daily", timelineIntervalMinutes: 1440,
          isDailyPeakOnly: true, peakTimeKnown: false,
          source: "canonical-daily-peak-fallback", pipelineSource: dayRecord.pipelineSource || ""
        }];
      }
      return Array.isArray(dayRecord?.hours) ? dayRecord.hours : [];
    }

    function setTimelineSlotFields(entry, slotMs, intervalMinutes, options = {}) {
      const date = new Date(slotMs);
      const localIso = formatNyLocalIso(date);
      const dateKey = localIso ? localIso.slice(0, 10) : (options.observedDate || entry?.observedDate || "");
      const hourIndex = localIso ? Number(localIso.slice(11, 13)) : (entry?.hourIndex ?? null);
      const minuteIndex = localIso ? Number(localIso.slice(14, 16)) : (entry?.minuteIndex ?? null);
      return {
        ...entry,
        timeUtc: date.toISOString(),
        displayTimeUtc: date.toISOString(),
        displayTimeEST: localIso || entry?.displayTimeEST || entry?.timeEST || "",
        timeEST: localIso || entry?.timeEST || entry?.displayTimeEST || "",
        observedDate: dateKey,
        hourIndex,
        minuteIndex,
        timelineIntervalMinutes: intervalMinutes,
        observationInterval: intervalMinutes === 15 ? "15min" : "1hour"
      };
    }

    function makeMissingTimelineEntry(slotMs, intervalMinutes, options = {}) {
      const date = new Date(slotMs);
      const localIso = formatNyLocalIso(date);
      const dateKey = localIso ? localIso.slice(0, 10) : (options.observedDate || "");
      return {
        displayTimeEST: localIso,
        timeEST: localIso,
        displayTimeUtc: date.toISOString(),
        timeUtc: date.toISOString(),
        observedDate: dateKey,
        hourIndex: localIso ? Number(localIso.slice(11, 13)) : null,
        minuteIndex: localIso ? Number(localIso.slice(14, 16)) : null,
        navd88StageFt: null,
        stageFt: null,
        value: null,
        observationInterval: intervalMinutes === 15 ? "15min" : "1hour",
        timelineIntervalMinutes: intervalMinutes,
        sourceResolutionMinutes: options.sourceResolutionMinutes ?? null,
        isMissingObservedHour: options.kind !== "forecast",
        isMissingTimelineFrame: true
      };
    }

    function makeInterpolatedTimelineEntry(beforeItem, afterItem, slotMs, intervalMinutes, options = {}) {
      const beforeStage = getStageValue(beforeItem?.entry);
      const afterStage = getStageValue(afterItem?.entry);
      if (!Number.isFinite(beforeStage) || !Number.isFinite(afterStage) || afterItem.t <= beforeItem.t) {
        return makeMissingTimelineEntry(slotMs, intervalMinutes, options);
      }

      const ratio = (slotMs - beforeItem.t) / (afterItem.t - beforeItem.t);
      const stage = Number((beforeStage + ((afterStage - beforeStage) * ratio)).toFixed(4));
      return setTimelineSlotFields({
        ...beforeItem.entry,
        hydraulicPhase: null,
        navd88StageFt: stage,
        stageFt: stage,
        value: stage,
        sourceResolutionMinutes: options.sourceResolutionMinutes ?? detectSeriesResolutionMinutes(options.sourceEntries || []),
        isInterpolatedTimelineFrame: true,
        isMeasuredQuarterHourArchive: false,
        isMissingObservedHour: false,
        isMissingTimelineFrame: false,
        isFittedCrestFrame: false,
        isOfficialCrestFrame: false,
        observationQuality: "interpolated",
        interpolationSpanSeconds: (afterItem.t - beforeItem.t) / 1000,
        interpolationStartUtc: new Date(beforeItem.t).toISOString(),
        interpolationEndUtc: new Date(afterItem.t).toISOString()
      }, slotMs, intervalMinutes, options);
    }

    function buildQuarterHourTimelineSeries(entries = [], options = {}) {
      const intervalMinutes = 15;
      const stepMs = intervalMinutes * 60 * 1000;
      const valid = (Array.isArray(entries) ? entries : [])
        .map((entry, idx) => ({ entry, idx, t: entryTimeMs(entry) }))
        .filter(item => !item.entry?.isDailyPeakOnly && Number.isFinite(item.t) && Number.isFinite(getStageValue(item.entry)))
        .sort((a, b) => a.t - b.t || a.idx - b.idx);

      const sourceResolutionMinutes = options.sourceResolutionMinutes ?? detectSeriesResolutionMinutes(entries);
      const startMs = Number.isFinite(options.startMs)
        ? options.startMs
        : (valid.length ? Math.ceil(valid[0].t / stepMs) * stepMs : null);
      const endMs = Number.isFinite(options.endMs)
        ? options.endMs
        : (valid.length ? Math.floor(valid[valid.length - 1].t / stepMs) * stepMs : null);
      const maxGapMs = (Number(options.maxGapMinutes) || 75) * 60 * 1000;
      const fillMissingSlots = options.fillMissingSlots !== false;

      if (!valid.length) {
        if (!fillMissingSlots || !Number.isFinite(startMs) || !Number.isFinite(endMs)) return [];
        const missing = [];
        for (let slot = startMs; slot <= endMs; slot += stepMs) {
          missing.push(makeMissingTimelineEntry(slot, intervalMinutes, {
            ...options,
            sourceResolutionMinutes
          }));
        }
        return missing;
      }

      const exactBySlot = new Map();
      valid.forEach(item => {
        const slot = Math.round(item.t / stepMs) * stepMs;
        if (options.requireExactSamples && item.t !== slot) return;
        if (Math.abs(item.t - slot) > stepMs / 2) return;
        const existing = exactBySlot.get(slot);
        if (!existing || Math.abs(item.t - slot) < Math.abs(existing.t - slot)) exactBySlot.set(slot, item);
      });

      const out = [];
      let cursor = 0;
      for (let slot = startMs; slot <= endMs; slot += stepMs) {
        const exact = exactBySlot.get(slot);
        if (exact && Number.isFinite(getStageValue(exact.entry))) {
          out.push(setTimelineSlotFields({
            ...exact.entry,
            sourceResolutionMinutes: exact.entry.isLiveObservedBackfill
              ? exact.entry.sourceResolutionMinutes : sourceResolutionMinutes
          }, slot, intervalMinutes, options));
          continue;
        }

        while (cursor < valid.length - 1 && valid[cursor + 1].t < slot) cursor += 1;
        const before = valid[cursor];
        const after = valid[cursor + 1];
        if (before && after && before.t <= slot && after.t >= slot && after.t - before.t <= maxGapMs) {
          const frame = makeInterpolatedTimelineEntry(before, after, slot, intervalMinutes, {
            ...options,
            sourceResolutionMinutes,
            sourceEntries: entries
          });
          if (!frame.isMissingTimelineFrame || fillMissingSlots) out.push(frame);
        } else if (fillMissingSlots) {
          out.push(makeMissingTimelineEntry(slot, intervalMinutes, {
            ...options,
            sourceResolutionMinutes
          }));
        }
      }

      return out;
    }

    function buildForecastDisplaySeries(entries = currentRawSeriesHours) {
      const source = Array.isArray(entries) ? entries : [];
      if (getTimelineIntervalMinutes() === 1440) {
        return buildDailyMaximumSeries(buildForecastCanonicalSeries(source), { kind: "forecast" });
      }
      return sampleCanonicalHydraulicSeries(
        buildForecastCanonicalSeries(source),
        getTimelineIntervalMinutes()
      );
    }

    function buildForecastCanonicalSeries(entries = []) {
      return annotateHydraulicSeries(buildQuarterHourTimelineSeries(entries, {
        kind: "forecast",
        fillMissingSlots: false,
        maxGapMinutes: 75
      }));
    }

    function buildDailyMaximumSeries(entries = [], options = {}) {
      const bestByDate = new Map();
      (Array.isArray(entries) ? entries : []).forEach(entry => {
        const date = getEntryESTDate(entry);
        const parts = date ? getNyParts(date) : null;
        const key = parts ? `${parts.year}-${parts.month}-${parts.day}` : (entry?.observedDate || "");
        const stage = getStageValue(entry);
        if (!key || !Number.isFinite(stage)) return;
        const existing = bestByDate.get(key);
        if (!existing || stage > getStageValue(existing)) bestByDate.set(key, entry);
      });
      return Array.from(bestByDate.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([dateKey, entry]) => ({
        ...entry,
        observedDate: dateKey,
        observationInterval: "daily",
        timelineIntervalMinutes: 1440,
        isDailyMaximum: true,
        dailyMaximumKind: options.kind || "observed"
      }));
    }

    function buildObservedDailyMaximumSeries(monthKey) {
      const out = [];
      for (const day of getObservedDaysForMonth(monthKey)) {
        const dateKey = day?.date;
        if (!dateKey) continue;
        const entries = getObservedSourceHoursForDay(day, { includeNativeLive: true, includeIndexedPeak: true });
        const daily = buildDailyMaximumSeries(entries, { kind: "observed" })[0];
        if (daily?.isDailyPeakOnly && !daily.peakTimeKnown) {
          // The date's ordering anchor is not an instant in the tide history.
          out.push({ ...daily, peakNAVD88: getStageValue(daily) });
          continue;
        }
        if (daily) {
          const canonical = buildObservedCanonicalSeries(day, dateKey);
          const time = entryTimeMs(daily);
          let peak = canonical.find(entry => entryTimeMs(entry) === time && getStageValue(entry) === getStageValue(daily));
          if (!peak && Number.isFinite(time)) {
            // A six-minute measured peak may fall between timeline slots.
            // Keep its native instant and stage while resolving its tide phase.
            peak = annotateHydraulicSeries([
              ...canonical.filter(entry => entryTimeMs(entry) !== time), daily
            ].sort((a, b) => entryTimeMs(a) - entryTimeMs(b))).find(entry => entryTimeMs(entry) === time);
          }
          const resolved = { ...daily };
          for (const field of ["hydraulicPhase", "hydraulicPhaseCanonical", "hydraulicCrestIndex",
            "hydraulicCrestTimeUtc", "hydraulicCrestStageFt", "hydraulicElapsedMinutes", "hydraulicAntecedents", "streetRetention"]) {
            if (peak && field in peak) resolved[field] = peak[field];
          }
          out.push({ ...resolved, observedDate: dateKey, peakNAVD88: getStageValue(daily),
            observationInterval: "daily", timelineIntervalMinutes: 1440,
            isDailyMaximum: true, dailyMaximumKind: "observed" });
        } else if (Number.isFinite(normalizeStageValue(day.peakNAVD88))) {
          out.push({
            navd88StageFt: Number(day.peakNAVD88), stageFt: Number(day.peakNAVD88), value: Number(day.peakNAVD88),
            observedDate: dateKey, observationInterval: "daily", isDailyPeakOnly: true, peakTimeKnown: false,
            timelineIntervalMinutes: 1440, isDailyMaximum: true, peakNAVD88: Number(day.peakNAVD88)
          });
        }
      }
      return out.sort((a, b) => String(a.observedDate).localeCompare(String(b.observedDate)));
    }


    function buildObservedIndexFromCanonical(payload) {
      const rows = Array.isArray(payload?.days) ? payload.days : [];
      const days = rows.map(row => {
        const date = String(row?.[0] || "");
        const peak = normalizeStageValue(row?.[1]);
        const pipelineSource = String(row?.[2] || "");
        const peakNAVD88 = Number.isFinite(peak) ? peak / 100 : null;
        return {
          date,
          classification: Number.isFinite(peakNAVD88) ? classifyFloodStage(peakNAVD88) : "none",
          peakNAVD88,
          hours: [],
          pipelineSource,
          isCanonicalPipelineTruth: true,
          isLewesSurrogate: pipelineSource === "N" || (pipelineSource === "C" && surrogateEnabled() && date < primaryArchiveStartDate()),
          surrogateStationId: pipelineSource === "N" ? surrogateStationId() : null,
          surrogateStationName: pipelineSource === "N" ? surrogateStationName() : null
        };
      }).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date));
      return {
        archiveStartDate: payload?.archive?.startDate || days[0]?.date || null,
        archiveEndDate: payload?.archive?.endDate || days[days.length - 1]?.date || null,
        datum: payload?.datum || "NAVD88",
        gaugeName: primaryGaugeName(),
        sourceType: "usgs-first-bias-corrected-noaa-usgs-crest-override",
        lewesCutoffDate: primaryArchiveStartDate(),
        sourcePrecedence: payload?.provenance?.sourcePrecedence || TOWN_CONFIG?.observed?.sourcePrecedence || [],
        provenance: payload?.provenance || {},
        days
      };
    }

    async function ensureCanonicalDailyArchive() {
      if (!CANONICAL_DAILY_URL) return null;
      if (canonicalDailyData) return canonicalDailyData;
      const generation = archiveGeneration;
      const payload = await fetchJson(CANONICAL_DAILY_URL, { cache: "default" });
      if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
      canonicalDailyData = payload;
      return canonicalDailyData;
    }

    function buildLewesObservedIndexDays(archive) {
      const cutoff = primaryArchiveStartDate();
      return (Array.isArray(archive?.days) ? archive.days : [])
        .filter(day => day?.d && String(day.d) < cutoff)
        .map(day => ({
          date: day.d,
          classification: Number.isFinite(decodeSurrogateHundredths(day.p)) ? classifyFloodStage(decodeSurrogateHundredths(day.p)) : "none",
          peakNAVD88: day.p != null && Number.isFinite(Number(day.p)) ? decodeSurrogateHundredths(day.p) : null,
          hours: [],
          isLewesSurrogate: true,
          surrogateStationId: archive?.stationId || surrogateStationId(),
          surrogateStationName: archive?.stationName || surrogateStationName(),
          lewesCompactDay: Array.isArray(day?.v) ? day : null
        }));
    }

    function buildObservedIndexFrom15MinuteArchive(archive, lewesArchive = null) {
      const compactDays = Array.isArray(archive?.days) ? archive.days : [];
      const stoneHarborDays = compactDays.map(day => ({
        date: day.d,
        classification: day.c || "none",
        peakNAVD88: day.p != null && Number.isFinite(Number(day.p)) ? Number(day.p) / 100 : null,
        hours: []
      }));
      const lewesDays = buildLewesObservedIndexDays(lewesArchive);
      const allDays = [...lewesDays, ...stoneHarborDays].sort((a, b) => String(a.date).localeCompare(String(b.date)));
      return {
        archiveStartDate: allDays[0]?.date || archive?.archiveStartDate || compactDays[0]?.d || null,
        archiveEndDate: archive?.archiveEndDate || compactDays[compactDays.length - 1]?.d || null,
        datum: archive?.datum || "NAVD88",
        gaugeName: archive?.gaugeName || primaryGaugeName(),
        sourceType: lewesDays.length ? "lewes-hourly-plus-stone-harbor-15-minute-index" : "compact-15-minute-index",
        lewesCutoffDate: lewesArchive?.stoneHarborCutoffDate || "2007-10-01",
        days: allDays
      };
    }

    function mergeObservedArchiveIndex(index, source = "stone-harbor") {
      if (!index || !Array.isArray(index.days)) return;
      const incoming = source === "lewes"
        ? buildLewesObservedIndexDays(index)
        : index.days.map(day => ({
            date: day.d,
            classification: day.c || "none",
            peakNAVD88: day.p != null && Number.isFinite(Number(day.p)) ? Number(day.p) / 100 : null,
            hours: []
          }));

      // The canonical daily release can predate later USGS observations.
      // Reconcile the browser calendar with the primary replay index BEFORE
      // any year is loaded, so navigation order cannot change source policy.
      const primaryIndex = source === "stone-harbor" && String(index.stationId || index.site) === String(TOWN_CONFIG?.observed?.usgsGaugeId);

      if (!observedData) {
        observedData = buildObservedIndexFrom15MinuteArchive(
          source === "stone-harbor" ? index : { days: [] },
          source === "lewes" ? index : null
        );
      } else {
        const existing = new Map((observedData.days || []).map(day => [String(day?.date || ""), day]));
        incoming.forEach(day => {
          if (!day?.date) return;
          const current = existing.get(day.date);
          if (current) {
            // An explicit outage date confirms archive coverage, not an hourly replay.
            if (current.isHistoricalCrestOnly && !Number.isFinite(day.peakNAVD88)) return;
            current.isHistoricalCrestOnly = false;
            if (primaryIndex && Number.isFinite(normalizeStageValue(day.peakNAVD88))) {
              current.canonicalPeakNAVD88 ??= current.peakNAVD88;
              if (current.pipelineSource !== "C" && !current.officialCrestEntry) {
                current.peakNAVD88 = day.peakNAVD88;
                current.classification = classifyFloodStage(day.peakNAVD88);
                current.pipelineSource = "U";
              }
              current.isLewesSurrogate = false;
              current.surrogateStationId = null;
              current.surrogateStationName = null;
              return;
            }
            if (current.isCanonicalPipelineTruth) {
              return;
            }
            current.classification = day.classification || current.classification || "none";
            if (Number.isFinite(normalizeStageValue(day.peakNAVD88))) {
              current.peakNAVD88 = Number.isFinite(normalizeStageValue(current.peakNAVD88))
                ? Math.max(Number(current.peakNAVD88), Number(day.peakNAVD88))
                : Number(day.peakNAVD88);
            }
            if (source === "lewes") {
              current.isLewesSurrogate = true;
              current.surrogateStationId = current.surrogateStationId || surrogateStationId();
              current.surrogateStationName = current.surrogateStationName || surrogateStationName();
            }
            return;
          }
          observedData.days.push(day);
          existing.set(day.date, day);
        });
        observedData.days.sort((a, b) => String(a?.date || "").localeCompare(String(b?.date || "")));
        observedData.archiveStartDate = observedData.days[0]?.date || observedData.archiveStartDate;
        if (source === "stone-harbor") {
          observedData.archiveEndDate = index.archiveEndDate || observedData.archiveEndDate;
        }
        if (source === "lewes") {
          observedData.lewesCutoffDate = index.stoneHarborCutoffDate || observedData.lewesCutoffDate || "2007-10-01";
        }
      }
      observedDaysCache = null;
      observedMonthKeys = buildObservedMonthKeysFromDays(getObservedDays());
      clearExportAvailabilityCache();
    }

    function preloadObservedArchiveIndexText(timeoutMs = 15000) {
      if (observedArchiveIndexTextPromise) return observedArchiveIndexTextPromise;
      const controller = new AbortController();
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = window.setTimeout(() => {
          controller.abort();
          reject(new Error("The observed archive index timed out."));
        }, timeoutMs);
      });
      // Race the entire response body, not only the headers. A pending index
      // must yield to the compact fallback even if transport abort is delayed.
      const download = fetch(OBSERVED_ARCHIVE_INDEX_URL, {
        cache: "default",
        headers: { "Accept": "application/geo+json, application/json" },
        signal: controller.signal
      })
        .then(response => {
          if (!response.ok) throw new Error(`HTTP ${response.status} for ${OBSERVED_ARCHIVE_INDEX_URL}`);
          return response.text();
        });
      const request = Promise.race([download, deadline])
        .catch(error => {
          if (observedArchiveIndexTextPromise === request) observedArchiveIndexTextPromise = null;
          throw error;
        })
        .finally(() => window.clearTimeout(timer));
      observedArchiveIndexTextPromise = request;
      return request;
    }

    async function ensureObserved15MinuteArchive() {
      if (observed15MinuteData) return observed15MinuteData;
      if (observed15MinuteArchivePromise) return observed15MinuteArchivePromise;
      const generation = archiveGeneration;
      // Ranking and replay can both request the archive while the index is
      // pending. Share validation and the compact fallback as well as the index.
      const request = (async () => {
        const indexRequest = preloadObservedArchiveIndexText();
        let payload;
        try {
          payload = JSON.parse(await indexRequest);
          if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
          if (observed15MinuteData) return observed15MinuteData;
          addArchiveShardDays(payload, "stone-harbor", { summary: true });
        } catch (indexError) {
          if (generation !== archiveGeneration) throw indexError;
          if (observedArchiveIndexTextPromise === indexRequest) observedArchiveIndexTextPromise = null;
          console.warn("Optimized observed archive index unavailable; using the compact archive.", indexError);
          payload = await fetchJson(OBSERVED_15MIN_URL, { cache: "default" });
          if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
          if (observed15MinuteData) return observed15MinuteData;
          addArchiveShardDays(payload, "stone-harbor");
        }
        observed15MinuteData = payload;
        return observed15MinuteData;
      })().finally(() => {
        if (observed15MinuteArchivePromise === request) observed15MinuteArchivePromise = null;
      });
      observed15MinuteArchivePromise = request;
      return request;
    }

    async function ensureLewesHourlyArchive() {
      if (!surrogateEnabled() || !LEWES_HOURLY_URL) return null;
      if (lewesHourlyData && Array.isArray(lewesHourlyData.days)) return lewesHourlyData;
      const generation = archiveGeneration;
      const payload = await fetchJson(LEWES_HOURLY_URL, { cache: "default" });
      if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
      return payload;
    }

    function refreshObservedArchiveUi() {
      if (!observedData) return;
      observedDaysCache = null;
      observedMonthKeys = buildObservedMonthKeysFromDays(getObservedDays());
      topTideEvents = buildTopTideEvents();
      renderTopTides();
      populateCalendarSelectors();
      if (currentDataMode === "observed") {
        renderCalendar().catch(error => console.warn("Observed calendar refresh failed.", error));
      }
    }

    async function ensureLewesArchiveIndex() {
      if (!surrogateEnabled() || !LEWES_ARCHIVE_INDEX_URL) return null;
      if (lewesArchiveIndexData) return lewesArchiveIndexData;
      if (lewesArchiveIndexPromise) return lewesArchiveIndexPromise;
      const generation = archiveGeneration;
      lewesArchiveIndexPromise = fetchJson(LEWES_ARCHIVE_INDEX_URL, { cache: "default" })
        .then(index => {
          if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
          const cutoff = primaryArchiveStartDate();
          // Lewes has real date gaps. Require only days the canonical source
          // identifies as available from this gauge before the archive cutoff.
          const canonicalDays = Array.isArray(canonicalDailyData?.days) ? canonicalDailyData.days : [];
          const indexedDates = canonicalDays
            .filter(row => row?.[2] === "N" && Number.isFinite(row[1]) && row[0] < cutoff)
            .map(row => row[0]);
          validateArchiveDays(index, "lewes", { summary: true, indexedDates });
          lewesArchiveIndexData = index;
          lewesHourlyData = {
            stationId: index?.stationId || surrogateStationId(),
            stationName: index?.gaugeName || surrogateStationName(),
            stoneHarborCutoffDate: cutoff
          };
          // Ranked replays can warm this surrogate before the primary calendar is ready.
          if (observedData || !observedArchivePromise) {
            mergeObservedArchiveIndex(index, "lewes");
            refreshObservedArchiveUi();
          }
          return index;
        })
        .catch(error => {
          if (generation !== archiveGeneration) return null;
          lewesArchiveIndexPromise = null;
          console.warn(`${surrogateStationShort()} archive day index will retry when requested.`, error);
          return null;
        });
      return lewesArchiveIndexPromise;
    }

    function scheduleLewesArchiveIndexWarmup() {
      if (!surrogateEnabled() || !canPrefetchMapData()) return;
      if (lewesArchiveIndexWarmupScheduled || lewesArchiveIndexData) return;
      lewesArchiveIndexWarmupScheduled = true;
      const start = () => ensureLewesArchiveIndex().catch(() => null);
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(start, { timeout: 5000 });
      } else {
        window.setTimeout(start, 1800);
      }
    }

    function getObservedArchiveSourceForDate(dateStr) {
      const day = getObservedDayRecord(String(dateStr || ""));
      if (surrogateEnabled() && String(dateStr || "") < primaryArchiveStartDate()) return "lewes";
      if (day?.pipelineSource === "N") return "lewes";
      if (day?.pipelineSource === "U" || day?.pipelineSource === "C") return "stone-harbor";
      const cutoff = primaryArchiveStartDate();
      return surrogateEnabled() && String(dateStr || "") < cutoff ? "lewes" : "stone-harbor";
    }

    function getObservedArchiveShardUrl(source, year) {
      const index = source === "lewes" ? lewesArchiveIndexData : observed15MinuteData;
      const fallback = `./observed_archive/${source}/{year}.json`;
      const configuredTemplate = source === "lewes" ? configuredSurrogate().shardPathTemplate : "";
      const template = String(configuredTemplate || index?.shardPathTemplate || fallback);
      const url = new URL(template.replace("{year}", String(year)), APP_BASE);
      if (source === "stone-harbor") url.searchParams.set("policy", "20260921-usgs-first");
      return url.href;
    }

    function validateArchiveDays(payload, source, { summary = false, year = null, indexedDates = [] } = {}) {
      const expectedInterval = source === "lewes" ? 60 : 15;
      const legacyArchive = TOWN_CONFIG.observed?.archiveContract === "legacy";
      const legacyIndex = legacyArchive && summary && /(?:^|-)observed-day-index-v[12]$/.test(String(payload?.schema || ""));
      const intervalMinutes = payload?.intervalMinutes ?? (legacyIndex ? expectedInterval : NaN);
      if (Number(intervalMinutes) !== expectedInterval) {
        throw new Error(`Invalid ${source} archive interval; expected ${expectedInterval} minutes.`);
      }
      const primaryAlias = summary
        ? String(payload.shardPathTemplate || "").match(/observed_archive\/([a-z0-9-]+)\/\{year\}\.json$/i)?.[1]
        : observed15MinuteData?.source;
      const publishedSource = legacyArchive ? (source === "lewes" ? configuredSurrogate().key : primaryAlias) : null;
      if (payload.source && payload.source !== source && payload.source !== publishedSource) {
        throw new Error("Archive source mismatch.");
      }
      const expectedStation = source === "lewes" ? surrogateStationId() : String(TOWN_CONFIG?.observed?.usgsGaugeId);
      if (String(payload.stationId || payload.site) !== expectedStation) throw new Error("Archive gauge mismatch.");
      if (payload.datum && payload.datum !== "NAVD88") throw new Error("Archive datum mismatch.");
      if (year && payload.year != null && String(payload.year) !== String(year)) throw new Error("Archive year mismatch.");
      const days = payload.days;
      if (!Array.isArray(days) || !days.length) throw new Error("Archive has no days.");
      const dates = new Set();
      for (const day of days) {
        const date = day?.d;
        const civilDate = new Date(`${date}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(civilDate.getTime()) ||
            civilDate.toISOString().slice(0, 10) !== date) throw new Error("Invalid archive day.");
        if (year && !date.startsWith(`${year}-`)) throw new Error(`Archive day ${date} is outside ${year}.`);
        if (dates.has(date)) throw new Error(`Duplicate archive day ${date}.`);
        dates.add(date);
        if (summary && day.v === undefined) continue;
        if (!Array.isArray(day.v)) throw new Error(`Archive day ${date} has no sample array.`);
        const start = parseStoredLocalNyToDate(`${date}T00:00`);
        const end = parseStoredLocalNyToDate(`${addDaysToDateKey(date, 1)}T00:00`);
        const slots = start && end ? (end - start) / (expectedInterval * 60000) : 0;
        if (day.v.length !== slots || Number(day.u) * 1000 !== start?.getTime()) {
          throw new Error(`Invalid ${source} sample cadence for ${date}.`);
        }
        if (day.v.some(value => value !== null && !Number.isFinite(value))) throw new Error("Invalid archive sample.");
      }
      const { archiveStartDate: first, archiveEndDate: last } = payload;
      const publishedArchive = ["north-wildwood-observed-day-index-v1", "north-wildwood-observed-15min-v1",
        "north-wildwood-lewes-hourly-surrogate-v1"].includes(payload.schema);
      if (publishedArchive || (first && last) || (summary && (first || last))) {
        if (!dates.has(first) || !dates.has(last) || days.some(day => day.d < first || day.d > last)) {
          throw new Error("Archive does not match its published bounds.");
        }
        // The primary USGS index represents outages as explicit dates. The
        // Lewes index is legitimately sparse and must keep that coverage.
        if (source === "stone-harbor" && (!legacyArchive || publishedArchive) && dates.size !== (Date.parse(last) - Date.parse(first)) / 86400000 + 1) {
          throw new Error("Primary archive is missing dates in its published bounds.");
        }
      }
      if (indexedDates.some(date => !dates.has(date))) throw new Error("Archive details omit an indexed date.");
      return days;
    }

    function addArchiveShardDays(payload, source, options) {
      const days = validateArchiveDays(payload, source, options);
      const cache = source === "lewes" ? lewesHourlyDaysByDate : observed15MinuteDaysByDate;
      // Summary rows have no samples. A later index retry must not replace
      // a loaded year or advertise clock-time readings from an index alone.
      for (const day of days) {
        if (Array.isArray(day.v)) cache.set(day.d, day);
      }
      if (observedData) {
        // Update the underlying records. getObservedDayRecord returns a merged
        // copy that is discarded as soon as the calendar cache is rebuilt.
        const missing = new Map(days.map(day => [day.d, day]));
        for (const record of observedData.days) {
          missing.delete(record.date);
          if (record.isHistoricalCrestOnly && (source !== "lewes" || record.isLewesSurrogate) &&
              cache.get(record.date)?.v.some(Number.isFinite)) record.isHistoricalCrestOnly = false;
        }
        for (const day of missing.values()) {
          observedData.days.push({
            date: day.d,
            classification: day.c || "none",
            peakNAVD88: day.p != null && Number.isFinite(Number(day.p)) ? source === "lewes" ? decodeSurrogateHundredths(day.p) : Number(day.p) / 100 : null,
            hours: [],
            isLewesSurrogate: source === "lewes",
            surrogateStationId: source === "lewes" ? surrogateStationId() : null,
            surrogateStationName: source === "lewes" ? surrogateStationName() : null
          });
        }
        if (missing.size) observedData.days.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        observedDaysCache = null;
      }
      clearExportAvailabilityCache();
    }

    async function ensureObservedArchiveYear(source, year) {
      const generation = archiveGeneration;
      const key = `${source}:${year}`;
      if (observedArchiveLoadedYears.has(key)) return true;
      if (observedArchiveUnavailableYears.has(key)) return false;
      if (observedArchiveYearPromises.has(key)) return observedArchiveYearPromises.get(key);
      if (source === "stone-harbor") await ensureObserved15MinuteArchive();
      const index = source === "lewes" ? await ensureLewesArchiveIndex() : observed15MinuteData;
      if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
      // Replay and export can reach the same year while the shared index loads.
      if (observedArchiveLoadedYears.has(key)) return true;
      if (observedArchiveUnavailableYears.has(key)) return false;
      if (observedArchiveYearPromises.has(key)) return observedArchiveYearPromises.get(key);
      const indexedDates = (index?.days || []).filter(day => day.d.startsWith(`${year}-`)).map(day => day.d);
      if (index?.days?.length && !indexedDates.length) {
        observedArchiveUnavailableYears.add(key);
        return false;
      }
      const install = (payload, shardYear = null) => {
        if (generation !== archiveGeneration) throw new Error("Archive request superseded by Reload");
        const covered = Array.isArray(payload?.days) &&
          payload.days.some(day => day?.d?.startsWith(`${year}-`) && Array.isArray(day.v));
        if (!covered) throw new Error(`Archive does not cover ${source} ${year}.`);
        addArchiveShardDays(payload, source, { year: shardYear, indexedDates });
        observedArchiveLoadedYears.add(key);
        return true;
      };
      const promise = fetchJson(getObservedArchiveShardUrl(source, year), { cache: "default" })
        .then(payload => install(payload, year))
        .catch(async error => {
          if (generation !== archiveGeneration) throw error;
          console.warn(`Optimized ${source} ${year} archive unavailable.`, error);
          try {
            const fallback = source === "stone-harbor"
              ? await fetchJson(OBSERVED_15MIN_URL, { cache: "default" })
              : await ensureLewesHourlyArchive();
            const loaded = install(fallback);
            if (source === "lewes") lewesHourlyData = fallback;
            return loaded;
          } catch (fallbackError) {
            if (generation !== archiveGeneration) throw fallbackError;
            // A network failure remains retryable. Never mark an uncovered
            // year as loaded or silently borrow a different gauge's samples.
            console.warn(`Detailed ${source} ${year} history unavailable; daily peaks only.`, fallbackError);
            return false;
          }
        }).finally(() => {
          if (observedArchiveYearPromises.get(key) === promise) observedArchiveYearPromises.delete(key);
        });
      observedArchiveYearPromises.set(key, promise);
      return promise;
    }

    async function ensureObservedArchiveForDate(dateStr, { refreshRecent = true } = {}) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return false;
      const generation = archiveGeneration;
      const source = getObservedArchiveSourceForDate(dateStr);
      await ensureObservedArchiveYear(source, String(dateStr).slice(0, 4));
      if (generation !== archiveGeneration) return false;
      // Hydraulic history crosses calendar boundaries. Load adjacent shards
      // before constructing a day so January 1 has its preceding crest and
      // December 31 has the next same-gauge endpoint.
      const previousDate = addDaysToDateKey(dateStr, TOWN_CONFIG?.overlays?.streetDrainage ? -2 : -1);
      const nextDate = addDaysToDateKey(dateStr, 1);
      for (const adjacentDate of [previousDate, nextDate]) {
        if (adjacentDate.slice(0, 4) !== dateStr.slice(0, 4)
            && getObservedArchiveSourceForDate(adjacentDate) === source) {
          await ensureObservedArchiveYear(source, adjacentDate.slice(0, 4));
          if (generation !== archiveGeneration) return false;
        }
      }
      if (generation !== archiveGeneration) return false;
      // Recent primary dates can include unpublished readings. Reuse the
      // live cooldown when selecting one again, including yesterday's tail.
      if (source === "stone-harbor" && typeof extendObservedArchiveThroughToday === "function") {
        const today = getTodayNyDateKey();
        const refresh = observedData?.liveObservedRefresh;
        let firstRecentDate = refresh?.publishedEndDate && refresh.publishedEndDate < today
          ? addDaysToDateKey(today, -1) : today;
        if (refresh?.date < firstRecentDate) firstRecentDate = refresh.date;
        if (refresh?.retryStartDate < firstRecentDate) firstRecentDate = refresh.retryStartDate;
        if (dateStr >= firstRecentDate && dateStr <= today) {
          if (refreshRecent) {
            await extendObservedArchiveThroughToday();
            if (generation !== archiveGeneration) return false;
          } else if (!refresh?.promise) {
            extendObservedArchiveThroughToday().then(updated => {
              if (updated && generation === archiveGeneration) refreshObservedArchiveUi();
            }).catch(error => console.warn("Recent observed tides will retry on the next selection.", error));
          }
        }
      }
      return (source === "lewes" ? lewesHourlyDaysByDate : observed15MinuteDaysByDate).has(dateStr);
    }

    async function ensureObservedArchiveRange(startDate, endDate) {
      const startKey = getExportDayKeyFromDate(startDate);
      const endKey = getExportDayKeyFromDate(endDate);
      if (!startKey || !endKey) return;
      const keys = new Set();
      let cursor = startKey < endKey ? startKey : endKey;
      const finalKey = startKey < endKey ? endKey : startKey;
      while (cursor && cursor <= finalKey) {
        keys.add(`${getObservedArchiveSourceForDate(cursor)}:${cursor.slice(0, 4)}`);
        cursor = addDaysToDateKey(cursor, 1);
      }
      await Promise.all(Array.from(keys).map(key => {
        const [source, year] = key.split(":");
        return ensureObservedArchiveYear(source, year);
      }));
      await ensureObservedArchiveForDate(startKey < endKey ? startKey : endKey);
      if (startKey !== endKey) await ensureObservedArchiveForDate(finalKey);
    }

    function decodeLewesHourlyDay(dayRecord) {
      const compact = dayRecord?.lewesCompactDay;
      if (!compact || !Number.isFinite(Number(compact.u)) || !Array.isArray(compact.v)) return [];
      const sixMinuteIndexes = new Set(Array.isArray(compact.x) ? compact.x.map(Number) : []);
      return compact.v.map((encoded, index) => {
        const timeMs = (Number(compact.u) + index * 3600) * 1000;
        const stage = encoded == null ? null : decodeSurrogateHundredths(encoded);
        return setTimelineSlotFields({
          navd88StageFt: stage,
          stageFt: stage,
          value: stage,
          source: sixMinuteIndexes.has(index) ? `noaa-${configuredSurrogate().key || "surrogate"}-verified-6min` : `noaa-${configuredSurrogate().key || "surrogate"}-verified-hourly`,
          sourceStationId: lewesHourlyData?.stationId || surrogateStationId(),
          sourceStation: lewesHourlyData?.stationName || surrogateStationName(),
          sourceStationShort: surrogateStationShort(),
          sourceResolutionMinutes: sixMinuteIndexes.has(index) ? 6 : 60,
          isLewesSurrogate: true,
          surrogateForPrimaryGauge: true,
          isMissingObservedHour: !Number.isFinite(stage)
        }, timeMs, 60, { observedDate: dayRecord.date });
      });
    }

    function decodeObserved15MinuteDay(day) {
      if (!day || !Number.isFinite(Number(day.u)) || !Array.isArray(day.v)) return [];
      return day.v.map((encoded, index) => {
        const timeMs = (Number(day.u) + index * 900) * 1000;
        const stage = encoded == null ? null : Number(encoded) / 100;
        return setTimelineSlotFields({
          navd88StageFt: stage, stageFt: stage, value: stage,
          sourceResolutionMinutes: Number(observed15MinuteData?.sourceResolutionMinutes) || 6,
          sourceStationId: (day.s || "")[index] === "N" ? "1005" : (day.s || "")[index] === "L" ? surrogateStationId() : String(TOWN_CONFIG?.observed?.usgsGaugeId || TOWN_CONFIG?.site?.usgsGaugeId || ""),
          stormReplay: day.replay || null,
          observationQuality: (day.q || "")[index] || "unknown",
          isMeasuredQuarterHourArchive: (day.q || "")[index] === "M",
          isInterpolatedTimelineFrame: (day.q || "")[index] === "I",
          interpolationSpanSeconds: Array.isArray(day.g) ? day.g[index] : null,
          isMissingObservedHour: !Number.isFinite(stage)
        }, timeMs, 15, { observedDate: day.d });
      });
    }

    function buildObservedCanonicalSeries(dayRecord, dateStr) {
      let source = getObservedSourceHoursForDay(dayRecord);
      if (source.length && source.every(entry => entry.isDailyPeakOnly)) return source;
      const start = parseStoredLocalNyToDate(`${dateStr}T00:00`);
      const end = parseStoredLocalNyToDate(`${dateStr}T23:45`);
      let contextStart = start;
      const historyHours = TOWN_CONFIG?.overlays?.streetDrainage?.memoryHours || 8;
      const firstStation = source.find(entry => !entry.isDailyPeakOnly && Number.isFinite(getStageValue(entry)))?.sourceStationId;
      // Read elapsed hours across midnight and DST using the same gauge.
      if (start) {
        const cutoff = start.getTime() - historyHours * 3600000;
        const preceding = [];
        for (let days = 1; ; days++) {
          const dateKey = addDaysToDateKey(dateStr, -days);
          const dayStart = parseStoredLocalNyToDate(dateKey + "T00:00");
          const previousDay = getObservedDayRecord(dateKey);
          if (!dayStart || !previousDay || Boolean(previousDay.isLewesSurrogate) !== Boolean(dayRecord?.isLewesSurrogate)) break;
          preceding.push(...getObservedSourceHoursForDay(previousDay).filter(entry => {
            const time = entryTimeMs(entry);
            return !entry.isDailyPeakOnly && Number.isFinite(time) && time >= cutoff && time < start.getTime() &&
              (!firstStation || !entry.sourceStationId || entry.sourceStationId === firstStation);
          }));
          if (dayStart.getTime() <= cutoff) break;
        }
        if (preceding.length) {
          contextStart = new Date(Math.min(...preceding.map(entryTimeMs)));
          source = preceding.concat(source);
        }
      }
      if (dayRecord?.isLewesSurrogate) {
        const nextDate = addDaysToDateKey(dateStr, 1);
        const nextDay = getObservedDayRecord(nextDate);
        const midnight = parseStoredLocalNyToDate(`${nextDate}T00:00`);
        // Use a real, loaded sample from the same gauge. Never extrapolate
        // past the last reading or turn a date-only crest into a timed sample.
        if (nextDay?.isLewesSurrogate && midnight) {
          source = source.concat(getObservedSourceHoursForDay(nextDay).filter(entry =>
            !entry.isDailyPeakOnly && entryTimeMs(entry) === midnight.getTime()
          ));
        }
      }
      const sourceResolutionMinutes = detectSeriesResolutionMinutes(source);
      const series = buildQuarterHourTimelineSeries(source, {
        kind: "observed",
        observedDate: dateStr,
        startMs: contextStart ? contextStart.getTime() : null,
        endMs: end ? end.getTime() : null,
        sourceResolutionMinutes,
        fillMissingSlots: true,
        // Lewes archive samples are hourly; the primary archive is 15-minute.
        // Allow adjacent hourly readings, but keep missing hourly readings blank.
        maxGapMinutes: dayRecord?.isLewesSurrogate ? 60 : 30
      });

      const annotated = annotateHydraulicSeries(series);
      const antecedents = start ? annotated.filter(entry => entryTimeMs(entry) < start.getTime()) : [];
      return annotated.filter(entry => !start || entryTimeMs(entry) >= start.getTime()).map((entry, idx) => ({
        ...entry,
        ...(antecedents.length ? { hydraulicAntecedents: antecedents } : {}),
        observedDate: dateStr,
        quarterHourIndex: idx,
        classification: dayRecord?.classification || entry.classification || "none",
        peakNAVD88: dayRecord?.peakNAVD88 ?? entry.peakNAVD88,
        sourceResolutionMinutes: entry.isLiveObservedBackfill ? entry.sourceResolutionMinutes : sourceResolutionMinutes
      }));
    }

    function sampleCanonicalHydraulicSeries(entries = [], intervalMinutes = getTimelineIntervalMinutes()) {
      const canonical = Array.isArray(entries) ? entries : [];
      if (canonical.length && canonical.every(entry => entry.isDailyPeakOnly)) return canonical.slice();
      if (intervalMinutes === 15) {
        return canonical.map(entry => ({
          ...entry,
          timelineIntervalMinutes: 15,
          observationInterval: "15min"
        }));
      }
      if (intervalMinutes !== 60) return canonical.slice();

      return canonical
        .filter(entry => {
          const date = getEntryESTDate(entry);
          const parts = date ? getNyParts(date) : null;
          return parts && Number(parts.minute) === 0;
        })
        .map(entry => ({
          ...entry,
          timelineIntervalMinutes: 60,
          observationInterval: "1hour",
          sampledFromCanonical15MinuteHistory: true
        }));
    }

function setDatumHelpOpen(isOpen) {
      const modal = document.getElementById("datumModal");
      const btn = document.getElementById("datumHelpBtn");
      if (!modal || !btn) return;
      modal.hidden = !isOpen;
      modal.classList.toggle("open", isOpen);
      btn.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) {
        document.getElementById("datumModalCloseBtn")?.focus();
      }
    }

    const HELP_COPY = {
      dataSource: {
        title: "Flood data",
        body: `
          <p><strong>Forecast</strong> shows expected tides ahead. <strong>Past</strong> shows measured tide gauge readings. <strong>Modeled Floods</strong> shows sample floods that are possible over time.</p>
          <p>Water must reach each location across the half-foot terrain or over a mapped bulkhead. Map depths are sampled every five feet. <a href="./assets/hydraulic-half-foot/methods.md" target="_blank" rel="noopener">Terrain, bulkheads and drainage methods</a>.</p>
        `
      },
      forecastType: {
        title: "Forecast Range",
        body: `
          <p>Compare three scenarios based on NOAA PETSS guidance. <strong>Best Case</strong> uses the lower estimate, <strong>Likely</strong> uses the mean estimate, and <strong>Worst Case</strong> uses the upper estimate.</p>
        `
      },
      overlay: {
        title: "Overlay",
        body: `
          <p><strong>Flood Depth</strong> shows the estimated water depth above the ground, in inches below 1 foot and feet at 1 foot or more.</p>
          <p><strong>Flood Stages</strong> groups flooding as minor, moderate, or major.</p>
          <p><strong>Flooded Roads</strong> highlights road centerlines where modeled water depth above ground exceeds 0.5 ft. At bridges, the estimate uses the modeled surface below the deck.</p>
        `
      },
      layers: {
        title: "Map Layers",
        body: `<dl class="layer-help-list">
          <dt>Structural Impacts</dt><dd>Compares the selected water level with each building’s estimated first occupied floor.</dd>
          <dt>Buildings</dt><dd>Shows buildings on the map. Select a building for details.</dd>
          <dt>Parcel Boundaries</dt><dd>Shows property lines. Select a lot to see how much of it may flood.</dd>
          <dt>Flooded Roads</dt><dd>Highlights road sections with more than 6 inches of modeled water. At bridges, the estimate is for the surface below the deck.</dd>
          <dt>Road Names</dt><dd>Labels streets so you can identify roads near flooding.</dd>
          <dt>Street Map and Satellite</dt><dd>Choose a street map or aerial imagery beneath the flood map.</dd>
          <dt>Cameras</dt><dd>Shows camera locations. Select a camera to view its feed or open its website.</dd>
        </dl>`
      },
      timelineDetail: {
        title: "Timeline detail",
        body: `
          <p><strong>Hourly</strong> shows one point per hour. <strong>15-Min</strong> shows four points per hour when available. <strong>Daily Max</strong> shows each day's highest water level.</p>
        `
      },
      returnIntervals: {
        title: "Modeled floods",
        body: `
          <p><strong>Every 100 Years</strong> means about a 1% chance in any year. It does not mean the flood can happen only once every 100 years.</p>
          <p>Each choice shows a sample 24-hour storm whose surge peak is aligned to the first high tide in the window.</p>
        `
      },
      depthLegend: {
        title: "Flood Depth Key",
        body: `
          <p>Flooded land and open water use the same scale. Light blue shows shallow water. The darkest blue means <strong>5 ft or deeper</strong>. Select a location to see its estimated depth.</p>
          <p><strong>Uncertainty</strong> marks terrain below the selected water level that the connected flood model does not classify as flooded under the current filling conditions. Marshes and beaches are never changed just to complete a street route. During drainage, lag-retained street water is blue.</p>
        `
      },
      stageLegend: {
        title: "Flood Stages Key",
        body: `
          <p>Flood Stages colors terrain below the selected water level by its existing Minor, Moderate, or Major category.</p>
          <p><strong>Green uncertainty areas</strong> are the same areas shown in Flood Depth for the selected time. They replace the stage color wherever Flood Depth marks uncertain flooding. Uncertainty is separate from flood severity; it is not a stage below Minor. Physics forecast frames do not provide this green uncertainty layer.</p>
          <ul>
            <li><strong>Minor:</strong> low roads and public areas may flood.</li>
            <li><strong>Moderate:</strong> roads and some buildings may flood. Evacuations may be needed.</li>
            <li><strong>Major:</strong> many roads and buildings may flood. Larger evacuations may be needed.</li>
          </ul>
        `
      }
    };

    function setInfoModalOpen(isOpen, title = "Information", body = "", opener = null) {
      const modal = document.getElementById("infoModal");
      const titleEl = document.getElementById("infoModalTitle");
      const bodyEl = document.getElementById("infoModalBody");
      if (!modal || !titleEl || !bodyEl) return;
      if (isOpen) {
        titleEl.textContent = title;
        bodyEl.innerHTML = body;
      }
      modal.hidden = !isOpen;
      modal.classList.toggle("open", !!isOpen);
      modal.setAttribute("aria-hidden", isOpen ? "false" : "true");
      if (isOpen) {
        if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
        document.getElementById("infoModalCloseBtn")?.focus();
      }
    }

    function showInfoModal(key, opener) {
      const copy = HELP_COPY[key];
      if (!copy) return;
      const body = key === "forecastType" && isV41Forecast(forecastData)
        ? copy.body.replace("NOAA PETSS guidance", "experimental ShorelySafe V41 guidance")
        : copy.body;
      setInfoModalOpen(true, copy.title, body, opener);
    }

    function showLegendInfoModal(opener) {
      showInfoModal(currentOverlayMode === "dynamic" ? "stageLegend" : "depthLegend", opener);
    }

    let downloadModalGeneration = 0;
    function setDownloadModalOpen(isOpen, { preserveRange = false, opener = null } = {}) {
      const modal = document.getElementById("downloadModal");
      const btn = document.getElementById("openDownloadModalBtn");
      if (!modal || !btn) return;
      const generation = ++downloadModalGeneration;
      const wasOpen = !modal.hidden;

      modal.hidden = !isOpen;
      modal.classList.toggle("open", isOpen);
      btn.setAttribute("aria-expanded", String(isOpen));
      document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
      if (!isOpen && wasOpen && isCompactFloodmapperLayout()) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (generation !== downloadModalGeneration) return;
        const focus = document.activeElement;
        if (focus === btn) {
          btn.scrollIntoView({ block: "nearest", inline: "nearest" });
          return;
        }
        if (btn.getClientRects().length || (focus !== document.body && !modal.contains(focus))) return;
        const controls = document.getElementById("mobileControlsToggle");
        if (controls?.getClientRects().length && !controls.closest("[inert]")) controls.focus({ preventScroll: true });
      }));

      if (isOpen) {
        updateDownloadModeCopy();
        updateExportSegmentedUI();
        syncDownloadRangeInputs(!preserveRange);
        updateDownloadSummary();
        ensureExportArchiveAvailability().then(() => {
          if (generation !== downloadModalGeneration || modal.hidden) return;
          // Availability may finish while a user is halfway through a date.
          // Update only picker bounds, leaving their visible edit untouched.
          syncDownloadArchivePickerBounds();
          renderExportTimePicker();
        }).catch(error => console.warn("Export history availability could not load.", error));
        // Focus while opening. A deferred callback can run after the user has
        // already entered a date and move their focus/caret to another control.
        {
          const modalCard = modal.querySelector(".download-modal-card");
          if (modalCard) modalCard.scrollTop = 0;
          const compactTouchLayout = isCompactFloodmapperLayout();
          const visibleModeledTimeControl = ["downloadStartTimeButton", "downloadStartTimeSelect"]
            .map(id => document.getElementById(id)).find(control => {
              if (!control || control.disabled || control.getAttribute("aria-hidden") === "true") return false;
              const style = getComputedStyle(control);
              return style.display !== "none" && style.visibility !== "hidden" &&
                Number(style.opacity) > 0 && control.getClientRects().length > 0;
            });
          const focusTarget = compactTouchLayout
            ? document.getElementById("downloadModalCloseBtn")
            : currentDataMode === "return-interval"
              ? visibleModeledTimeControl || document.getElementById("downloadModalCloseBtn")
              : document.getElementById("downloadStartDateText");
          try {
            focusTarget?.focus({ preventScroll: true });
          } catch (_) {
            focusTarget?.focus();
          }
        }
      }
    }

    function updateDownloadModeCopy() {
      const launchMeta = document.getElementById("downloadLaunchMeta");
      const modalSub = document.getElementById("downloadModalSub");
      const modeled = currentDataMode === "return-interval";
      const modeledHours = Number(returnIntervalData?.windowHours || 24);
      if (launchMeta) {
        launchMeta.textContent = modeled
          ? `Create a shareable animation of the full ${modeledHours}-hour modeled storm.`
          : `Create an animation or high-resolution image sequence with ${TOWN_CONFIG.site.name} centered.`;
      }
      if (modalSub) {
        modalSub.textContent = modeled
          ? `Choose a time range within this ${modeledHours}-hour storm. Map view preserves the area you are viewing.`
          : `Choose timing, layout, and framing for up to ${EXPORT_RANGE_MAX_HOURS} hours. Map view preserves the area you are viewing.`;
      }
    }

    function refreshCurrentDisplayText() {
      updateDatumUI();
      renderTopTides();
      if (currentDataMode === "observed" && observedData) {
        renderCalendar();
        updateDayNav();
      }
      const entry = currentSeriesHours[currentHourIndex];
      if (entry) {
        const rawStage = getStageValue(entry);
        const displayStage = getOverlayStage(rawStage);
        renderSelectionMeta(entry, rawStage, displayStage);
        renderTimelineMeta(entry);
        requestAnimationFrame(fitSnapshotTimeText);
      }
    }

    function updateModeButtons() {
      document.getElementById("depthModeBtn").classList.toggle("active", currentOverlayMode === "depth");
      document.getElementById("dynamicModeBtn").classList.toggle("active", currentOverlayMode === "dynamic");
      document.getElementById("depthModeBtn").setAttribute("aria-pressed", String(currentOverlayMode === "depth"));
      document.getElementById("dynamicModeBtn").setAttribute("aria-pressed", String(currentOverlayMode === "dynamic"));
      document.getElementById("overlayModePill").textContent =
        currentOverlayMode === "depth" ? "Flood Depth" : "Flood Stages";
      renderLegend();
    }

    function updateDataModeButtons() {
      document.getElementById("forecastDataBtn").classList.toggle("active", currentDataMode === "forecast");
      document.getElementById("observedDataBtn").classList.toggle("active", currentDataMode === "observed");
      document.getElementById("returnIntervalDataBtn")?.classList.toggle("active", currentDataMode === "return-interval");
      document.getElementById("forecastDataBtn").setAttribute("aria-pressed", String(currentDataMode === "forecast"));
      document.getElementById("observedDataBtn").setAttribute("aria-pressed", String(currentDataMode === "observed"));
      document.getElementById("returnIntervalDataBtn")?.setAttribute("aria-pressed", String(currentDataMode === "return-interval"));
      document.getElementById("dataModePill").textContent = currentDataMode === "forecast"
        ? getForecastScenarioLabel()
        : currentDataMode === "return-interval"
          ? getReturnIntervalLabel()
          : "Observed";
      const scenarioCard = document.getElementById("forecastScenarioCard");
      if (scenarioCard) scenarioCard.hidden = currentDataMode !== "forecast";
      const returnCard = document.getElementById("returnIntervalCard");
      if (returnCard) returnCard.style.display = currentDataMode === "return-interval" ? "" : "none";
      document.getElementById("calendarCard").classList.toggle("active", currentDataMode === "observed");
      if (currentDataMode !== "observed") setObservedCalendarOpen(false);
      const panel = document.getElementById("leftPanel");
      if (panel && panel.dataset.dataMode !== currentDataMode) {
        panel.dataset.dataMode = currentDataMode;
        panel.scrollTop = 0;
      }
      document.body.classList.toggle("observed-mode", currentDataMode === "observed");
      document.body.classList.toggle("return-interval-mode", currentDataMode === "return-interval");
      updateForecastScenarioButtons();
      updateReturnIntervalButtons();
      updateObservedResolutionUI();
      updateDownloadModeCopy();
      scheduleForecastFreshnessNotice();
      syncLeftPanelLayout();
    }

    function renderLegend() {
      const list = document.getElementById("legendList");
      const physicsActive = physicsForecastApplies();
      const depthLegendHasNote = currentOverlayMode === "depth" && physicsActive;
      const physicsDailyMaximumActive = depthLegendHasNote &&
        document.body.classList.contains("physics-daily-maximum-active");
      const legendKey = `${currentOverlayMode}:${physicsActive}:${physicsDailyMaximumActive}`;
      // Reuse unchanged markup without suppressing model or interval changes.
      if (list.dataset.renderedLegendKey === legendKey && list.childElementCount) return;
      list.dataset.renderedLegendKey = legendKey;
      const title = document.getElementById("legendTitle");
      const sub = document.getElementById("legendSub");
      const note = document.getElementById("legendNote");
      const legendDock = document.getElementById("legendDock");

      title.textContent = currentOverlayMode === "depth" ? "Flood Depth" : "Flood Stages";
      sub.textContent = "";
      if (legendDock) {
        legendDock.dataset.legendMode = currentOverlayMode;
        legendDock.dataset.previewText = currentOverlayMode === "depth"
          ? "Flood Depth Key"
          : "Flood Stages Key";
        // Desktop legend sizing follows the card content.
      }

      list.innerHTML = "";
      if (currentOverlayMode === "depth") {
        const physicsActive = depthLegendHasNote;
        list.innerHTML = physicsActive ? `
          <div class="depth-legend-scale" aria-label="${physicsDailyMaximumActive ? "Modeled daily maximum flood depth" : "Modeled flood depth at the selected time"} from shallow to deep">
            <div class="depth-legend-labels"><span>${physicsDailyMaximumActive ? "Daily Max" : "Current Time"}</span><span>Shallow</span><span>Deep</span></div>
            <div class="depth-legend-gradient" aria-hidden="true"></div>
          </div>
          <div class="depth-legend-uncertainty-note">
            <span>${physicsDailyMaximumActive
              ? "<strong>Physics daily max</strong> shows each cell's greatest modeled depth that day"
              : "<strong>Physics frame</strong> shows cells wet by this time"}</span>
          </div>
        ` : `
          <div class="depth-legend-scale" aria-label="Uncertainty areas followed by connected modeled flood depth from shallow to deep">
            <div class="depth-legend-labels"><span>Uncertain</span><span>Shallow</span><span>Deep</span></div>
            <div class="depth-legend-gradient" aria-hidden="true"></div>
          </div>
        `;
        list.querySelector("[data-legend-help='uncertainty']")?.addEventListener("click", event => {
          event.stopPropagation();
          showInfoModal("depthLegend");
        });
        note.textContent = "";
        return;
      }
      list.innerHTML = `
        <div class="stage-legend-scale" aria-label="${physicsActive ? "" : "Flood Depth uncertainty areas, separate from "}flood stages from minor through moderate to major">
          ${physicsActive ? "" : `<div class="stage-legend-uncertainty"><span>Uncertain</span><div class="stage-legend-green" aria-hidden="true"></div></div>`}
          <div class="stage-legend-levels">
            <div class="stage-legend-labels"><span>Minor</span><span>Moderate</span><span>Major</span></div>
            <div class="stage-legend-gradient" aria-hidden="true"></div>
          </div>
        </div>
      `;
      note.textContent = "";
    }

    function roundToCatalogPrecision(value) {
      return Number(value.toFixed(2));
    }

    function floorToCatalogStep(value) {
      const stepped = Math.floor((value + 1e-9) / STAGE_STEP) * STAGE_STEP;
      return roundToCatalogPrecision(stepped);
    }

    function getOverlayStage(value) {
      const n = normalizeStageValue(value);
      if (!Number.isFinite(n)) return null;
      const minimum = MIN_DEPTH_STAGE;
      const clamped = Math.max(minimum, Math.min(MAX_STAGE, n));
      return Math.max(minimum, floorToCatalogStep(clamped));
    }

    function getVerticalBathtubPenalty(stageValue) {
      const stage = Number(stageValue);
      if (!Number.isFinite(stage)) return null;
      const configured = TOWN_CONFIG?.overlays?.depthPenalty;
      if (configured) {
        const low = Number(configured.atOrBelowMinorFt);
        const high = Number(configured.atOrAboveMajorFt);
        const decay = Number(configured.exponentialDecayRate);
        const lowPenalty = Number.isFinite(low) ? low : 0;
        const highPenalty = Number.isFinite(high) ? high : 0;
        if (stage <= MINOR_FLOOD_FT) return lowPenalty;
        if (stage >= MAJOR_FLOOD_FT) return highPenalty;
        const progress = (stage - MINOR_FLOOD_FT) / (MAJOR_FLOOD_FT - MINOR_FLOOD_FT);
        if (Number.isFinite(decay) && decay > 0) {
          const residual = Math.exp(-decay);
          const normalized = (Math.exp(-decay * progress) - residual) / (1 - residual);
          return highPenalty + (lowPenalty - highPenalty) * normalized;
        }
        return lowPenalty + (highPenalty - lowPenalty) * progress;
      }
      if (stage < MINOR_FLOOD_FT) return 0;
      if (stage >= MAJOR_FLOOD_FT) return MAJOR_VERTICAL_PENALTY_FT;
      const x0 = MINOR_FLOOD_FT;
      const x1 = MODERATE_FLOOD_FT;
      const x2 = MAJOR_FLOOD_FT;
      const l0 = ((stage - x1) * (stage - x2)) / ((x0 - x1) * (x0 - x2));
      const l1 = ((stage - x0) * (stage - x2)) / ((x1 - x0) * (x1 - x2));
      const l2 = ((stage - x0) * (stage - x1)) / ((x2 - x0) * (x2 - x1));
      return Math.max(0,
        MINOR_VERTICAL_PENALTY_FT * l0 +
        MODERATE_VERTICAL_PENALTY_FT * l1 +
        MAJOR_VERTICAL_PENALTY_FT * l2
      );
    }

    function getPenaltyRemainingFraction(stageValue, phase = "slack") {
      if (TOWN_CONFIG?.overlays?.phaseModelEnabled === false) return 1;
      const stage = Number(stageValue);
      const normalizedPhase = normalizeHydraulicPhase(phase);
      const penalty = getVerticalBathtubPenalty(stage);
      if (!Number.isFinite(penalty) || penalty <= 0 || normalizedPhase === "draining") return 0;
      if (normalizedPhase === "filling" || normalizedPhase === "slack") return 1;
      if (normalizedPhase === "draining-release-15") {
        return stage < MODERATE_FLOOD_FT ? 2 / 3 : 1 / 2;
      }
      if (normalizedPhase === "draining-release-30") {
        return stage < MODERATE_FLOOD_FT ? 1 / 3 : 0;
      }
      return 0;
    }

    function getPenalizedConnectedDepth(stageValue, groundValue, developed = true, phase = "slack", sourceDistanceFt = null) {
      const stage = Number(stageValue);
      const ground = Number(groundValue);
      const polynomialPenalty = getVerticalBathtubPenalty(stage);
      if (!Number.isFinite(stage) || !Number.isFinite(ground) || !Number.isFinite(polynomialPenalty)) return null;
      const rawDepth = Math.max(0, stage - ground);
      const configuredPenalty = TOWN_CONFIG?.overlays?.depthPenalty;
      const maximumLocalFraction = Number(configuredPenalty?.maximumLocalDepthFraction);
      const staticPenaltyModel = TOWN_CONFIG?.overlays?.phaseModelEnabled === false;
      const appliedPenalty = developed
        ? (staticPenaltyModel && Number.isFinite(maximumLocalFraction)
          ? Math.min(polynomialPenalty, rawDepth * maximumLocalFraction)
          : polynomialPenalty)
        : 0;
      const normalizedPhase = normalizeHydraulicPhase(phase);
      const penaltyRemainingFraction = getPenaltyRemainingFraction(stage, normalizedPhase);
      const adjustment = -appliedPenalty * penaltyRemainingFraction;
      const adjustedStage = stage + adjustment;
      const postCrest = staticPenaltyModel ? false : normalizedPhase.startsWith("draining");
      const waterSurface = postCrest ? stage : adjustedStage;
      const depth = Math.max(0, waterSurface - ground);
      return {
        rawDepth,
        polynomialPenalty,
        appliedPenalty,
        penaltyRemainingFraction,
        sourceDistanceFt,
        adjustment,
        adjustedStage,
        depth,
        localWaterSurface: waterSurface
      };
    }

    function getTimelineStageColor(stageValue) {
      const n = Number(stageValue);
      if (!Number.isFinite(n)) return "rgba(121,221,90,.92)";
      if (n < MINOR_FLOOD_FT) return "rgba(121,221,90,.92)";
      if (n < MODERATE_FLOOD_FT) return "rgba(213,138,0,.92)";
      if (n < MAJOR_FLOOD_FT) return "rgba(216,75,103,.92)";
      return "rgba(124,92,224,.92)";
    }

    function getTimelineHourColor(entry, stage = getStageValue(entry)) {
      return getTimelineStageColor(stage);
    }

    function buildTimelineGroupGradient(startIndex, endIndex, sampleCenters = false) {
      const entries = currentSeriesHours.slice(startIndex, endIndex + 1);
      if (!entries.length) return "";
      // Whole-series day bands meet halfway between adjacent frame centers.
      // A selected-day mobile slider instead spans its first and last centers.
      const firstEdge = sampleCenters ? startIndex : Math.max(0, startIndex - 0.5);
      const lastEdge = sampleCenters ? endIndex : Math.min(currentSeriesHours.length - 1, endIndex + 0.5);
      const span = lastEdge - firstEdge;
      if (span <= 0) {
        const color = getTimelineHourColor(entries[0]);
        return `linear-gradient(90deg, ${color}, ${color})`;
      }
      const stops = [];
      entries.forEach((entry, idx) => {
        const stage = getStageValue(entry);
        const color = stage == null ? "#94a3b8" : getTimelineHourColor(entry, stage);
        const startPct = 100 * (Math.max(firstEdge, startIndex + idx - 0.5) - firstEdge) / span;
        const endPct = 100 * (Math.min(lastEdge, startIndex + idx + 0.5) - firstEdge) / span;
        stops.push(`${color} ${startPct.toFixed(3)}%`, `${color} ${endPct.toFixed(3)}%`);
      });
      return `linear-gradient(90deg, ${stops.join(", ")})`;
    }

    function stageToCode(stageValue) {
      const n = Number(stageValue);
      const sign = n < 0 ? "m" : "p";
      const scale = Number(TOWN_CONFIG?.overlays?.stageCodeScale) || 10;
      const width = Number(TOWN_CONFIG?.overlays?.stageCodeWidth) || (scale >= 100 ? 4 : 3);
      const units = Math.round(Math.abs(n) * scale);
      return `${sign}${String(units).padStart(width, "0")}`;
    }

    function normalizeHydraulicPhase(value) {
      const phase = String(value || "").toLowerCase();
      switch (phase) {
        case "filling":
        case "draining-release-15":
        case "draining-release-30":
        case "draining":
          return phase;
        default:
          return "slack";
      }
    }

    function getHydraulicFrameMinutes(entry, fallback = 15) {
      const explicitMinutes = Number(entry?.timelineIntervalMinutes);
      if (Number.isFinite(explicitMinutes) && explicitMinutes > 0) return explicitMinutes;
      if (entry?.observationInterval === "15min") return 15;
      if (entry?.observationInterval === "1hour") return 60;
      return fallback;
    }

    function findHydraulicCrestIndex(series = [], resolvedIndex = 0) {
      const rows = Array.isArray(series) ? series : [];
      if (!rows.length) return -1;
      const safeIndex = Math.max(0, Math.min(Number(resolvedIndex) || 0, rows.length - 1));
      const currentTime = entryTimeMs(rows[safeIndex]);
      const maximumLookbackMinutes = 8 * 60;
      const separatingDropFt = 0.4;
      let crestIndex = safeIndex;
      let crestStage = getStageValue(rows[safeIndex]);

      for (let candidate = safeIndex - 1; candidate >= 0; candidate -= 1) {
        const candidateTime = entryTimeMs(rows[candidate]);
        if (Number.isFinite(currentTime) && Number.isFinite(candidateTime) &&
            currentTime - candidateTime > maximumLookbackMinutes * 60 * 1000) break;
        if (!Number.isFinite(currentTime) && safeIndex - candidate > 32) break;
        const candidateStage = getStageValue(rows[candidate]);
        if (!Number.isFinite(candidateStage)) continue;
        if (!Number.isFinite(crestStage) || candidateStage > crestStage + 1e-9 ||
            (Math.abs(candidateStage - crestStage) <= 1e-9 && candidate > crestIndex)) {
          crestStage = candidateStage;
          crestIndex = candidate;
        } else if (candidate < crestIndex && candidateStage < crestStage - separatingDropFt) {
          // This is the pre-crest trough. Stop before an earlier, potentially
          // higher tide can replace the active event's local high water.
          break;
        }
      }
      return crestIndex;
    }

    function getHydraulicElapsedMinutes(rows, crestIndex, resolvedIndex) {
      const crestTime = entryTimeMs(rows[crestIndex]);
      const currentTime = entryTimeMs(rows[resolvedIndex]);
      if (Number.isFinite(crestTime) && Number.isFinite(currentTime)) {
        return Math.max(0, (currentTime - crestTime) / 60000);
      }
      return Math.max(0, resolvedIndex - crestIndex) * getHydraulicFrameMinutes(rows[resolvedIndex]);
    }

    function inferHydraulicPhaseForIndex(series = [], index = 0) {
      const rows = Array.isArray(series) ? series : [];
      const resolvedIndex = Math.max(0, Math.min(Number(index) || 0, rows.length - 1));
      if (resolvedIndex < 0) return "slack";

      const current = getStageValue(rows[resolvedIndex]);
      const previous = resolvedIndex > 0 ? getStageValue(rows[resolvedIndex - 1]) : null;
      const next = resolvedIndex + 1 < rows.length ? getStageValue(rows[resolvedIndex + 1]) : null;
      const before = Number.isFinite(current) && Number.isFinite(previous) ? current - previous : null;
      const after = Number.isFinite(next) && Number.isFinite(current) ? next - current : null;
      const epsilon = 0.025;

      if (Number.isFinite(before) && Number.isFinite(after) && before > epsilon && after <= epsilon) return "slack";
      if (Number.isFinite(before) && Number.isFinite(after) && before >= 0 && after < -epsilon) return "slack";
      if (Number.isFinite(before) && Number.isFinite(after) && before < -epsilon && after >= -epsilon) return "draining";
      if (Number.isFinite(before) && Number.isFinite(after) && before <= epsilon && after > epsilon) {
        return before < 0 ? "draining" : "slack";
      }

      // Once the series is falling, recover the latest local high tide and
      // release the admission penalty using North Wildwood's calibrated
      // 45/30/0-minute minor/moderate/major durations.
      const falling = (Number.isFinite(before) && before < -epsilon) ||
        (Number.isFinite(after) && after < -epsilon && Number.isFinite(before) && before < 0);
      if (falling) {
        const crestIndex = findHydraulicCrestIndex(rows, resolvedIndex);
        const crestStage = getStageValue(rows[crestIndex]);
        const minutesSinceCrest = getHydraulicElapsedMinutes(rows, crestIndex, resolvedIndex);
        if (crestStage < MINOR_FLOOD_FT || crestStage >= MAJOR_FLOOD_FT) return "draining";
        if (crestStage >= MODERATE_FLOOD_FT) {
          return minutesSinceCrest <= 15 ? "draining-release-15" : "draining";
        }
        if (minutesSinceCrest <= 15) return "draining-release-15";
        if (minutesSinceCrest <= 30) return "draining-release-30";
        return "draining";
      }

      const delta = Number.isFinite(after) && (!Number.isFinite(before) || Math.abs(after) >= Math.abs(before)) ? after : before;
      if (Number.isFinite(delta) && delta > epsilon) return "filling";
      if (Number.isFinite(delta) && delta < -epsilon) return "draining";
      return "slack";
    }

    function buildStreetRetentionHistory(rows) {
      const settings = typeof TOWN_CONFIG === "undefined" ? null : TOWN_CONFIG?.overlays?.streetDrainage;
      if (!settings) return null;
      let peaks = [];
      let previousStage = null;
      let previousTime = null;
      let falling = false;
      let ebbPeakTime = null;
      return rows.map((entry, index) => {
        const stage = getStageValue(entry);
        const time = entryTimeMs(entry);
        if (!Number.isFinite(time) || !Number.isFinite(stage) || !Number.isFinite(previousTime) ||
            !Number.isFinite(previousStage) || time <= previousTime || time - previousTime > 90 * 60000) {
          peaks = [];
          falling = false;
          ebbPeakTime = null;
        } else {
          if (stage > previousStage) ebbPeakTime = null;
          if (stage < previousStage && !falling && previousStage >= MINOR_FLOOD_FT) {
            ebbPeakTime = previousTime;
            const phase = inferHydraulicPhaseForIndex(rows, index - 1);
            const stageFt = getOverlayStage(previousStage);
            const depthStage = phase === "filling" ? previousStage : stageFt;
            const surfaceFt = getPenalizedConnectedDepth(depthStage, 0, true, phase).localWaterSurface;
            const severity = Math.min(1, (previousStage - MINOR_FLOOD_FT) / (MAJOR_FLOOD_FT - MINOR_FLOOD_FT));
            const halfLifeHours = settings.minorHalfLifeHours +
              severity * (settings.majorHalfLifeHours - settings.minorHalfLifeHours);
            // Slack and filling both interpolate footprints between catalog tenths.
            const key = (phase === "slack" || phase === "filling" ? previousStage : stageFt) + ":" + phase;
            peaks = peaks.filter(peak => peak.key !== key || peak.surfaceFt > surfaceFt);
            peaks.push({ key, stageFt, rawStageFt: previousStage, phase, surfaceFt, time: previousTime, halfLifeHours });
          }
          if (stage !== previousStage) falling = stage < previousStage;
          peaks = peaks.filter(peak => time - peak.time < settings.memoryHours * 3600000);
        }
        previousStage = stage;
        previousTime = time;
        // A newly rising tide does not empty a street flooded by an earlier crest.
        return peaks.map(peak => ({
          ...peak,
          sameEbb: peak.time === ebbPeakTime,
          fraction: Math.pow(0.5, Math.max(0, (time - peak.time) / 60000 - settings.holdMinutes) /
            (60 * peak.halfLifeHours))
        }));
      });
    }

    function annotateHydraulicSeries(series = []) {
      const selected = Array.isArray(series) ? series : [];
      // Historical day timelines retain their preceding measurements as
      // context, including when Top 10 or an off-grid export reannotates them.
      const history = selected.find(entry => Array.isArray(entry?.hydraulicAntecedents))?.hydraulicAntecedents || [];
      const firstTime = entryTimeMs(selected[0]);
      const antecedents = history.filter(entry => Number.isFinite(firstTime) && entryTimeMs(entry) < firstTime);
      const rows = antecedents.concat(selected);
      const retention = buildStreetRetentionHistory(rows);
      return selected.map((entry, offset) => {
        const index = antecedents.length + offset;
        const phase = Number.isFinite(getStageValue(entry)) ? inferHydraulicPhaseForIndex(rows, index) : "slack";
        const annotated = {
          ...entry,
          hydraulicPhase: phase,
          ...(retention ? { streetRetention: retention[index] } : {}),
          hydraulicPhaseCanonical: true
        };
        if (!phase.startsWith("draining")) return annotated;
        const crestIndex = findHydraulicCrestIndex(rows, index);
        const crestEntry = rows[crestIndex];
        const crestTime = entryTimeMs(crestEntry);
        return {
          ...annotated,
          hydraulicCrestIndex: crestIndex,
          hydraulicCrestTimeUtc: Number.isFinite(crestTime) ? new Date(crestTime).toISOString() : null,
          hydraulicCrestStageFt: getStageValue(crestEntry),
          hydraulicElapsedMinutes: getHydraulicElapsedMinutes(rows, crestIndex, index)
        };
      });
    }

    function getHydraulicPhaseForEntry(entry, index = null, series = currentSeriesHours) {
      if (entry?.hydraulicPhaseCanonical && entry?.hydraulicPhase) {
        return normalizeHydraulicPhase(entry.hydraulicPhase);
      }
      const rows = Array.isArray(series) ? series : [];
      let resolvedIndex = Number.isInteger(index) ? index : rows.indexOf(entry);
      if (resolvedIndex < 0 && entry) resolvedIndex = findClosestEntryIndex(rows, entry);
      if (resolvedIndex < 0) return entry?.hydraulicPhase
        ? normalizeHydraulicPhase(entry.hydraulicPhase)
        : "slack";
      return inferHydraulicPhaseForIndex(rows, resolvedIndex);
    }

    function getOverlayFilename(mode, stageValue) {
      const code = stageToCode(stageValue);
      if (mode === "depth") return `${SITE_CONFIG.depthPngPrefix}${code}.png`;
      return `${SITE_CONFIG.stagePngPrefix}${code}.png`;
    }

    function getOverlayFilenameCandidates(mode, stageValue) {
      const png = getOverlayFilename(mode, stageValue);
      return [png.replace(/\.png$/, ".webp"), png];
    }

    function getOverlayCandidates(mode, stageValue, phase = "slack") {
      const normalizedPhase = normalizeHydraulicPhase(phase);
      const phaseRoots = OVERLAY_PHASE_ROOTS?.[mode]?.[normalizedPhase] || [];
      const roots = phaseRoots.length ? phaseRoots : (OVERLAY_ROOTS[mode] || []);
      // Keep the current bundled catalog. The old Bunny v37 filling images
      // do not match it, so they must not replace an unavailable current frame.
      const orderedRoots = roots.filter(root => {
        const url = new URL(root);
        return !(url.hostname === "floodmapperv1.b-cdn.net" && url.pathname.includes("/v37/"));
      });
      const filenames = getOverlayFilenameCandidates(mode, stageValue);
      const candidates = orderedRoots.flatMap(root => filenames.map(name => {
        const url = new URL(name, root);
        const version = OVERLAY_CACHE_VERSIONS?.hydraulic || OVERLAY_CACHE_VERSIONS?.[mode];
        if (version) url.searchParams.set("v", version);
        return url.href;
      }));
      if (!["cupajoe.live", "www.cupajoe.live"].includes(APP_BASE.hostname)) return candidates;
      // Use the identical published atlas directly; retain the local copy if
      // that host is unavailable. Live forecast JSON stays on its own route.
      const atlasPath = `${APP_BASE.pathname}assets/hydraulic-v29/`;
      const staticBase = new URL(TOWN_CONFIG.staticSiteBase);
      return candidates.flatMap(candidate => {
        const url = new URL(candidate);
        if (url.origin !== APP_BASE.origin || !url.pathname.startsWith(atlasPath)) return [candidate];
        const direct = new URL(url.pathname.slice(APP_BASE.pathname.length), staticBase);
        direct.search = url.search;
        return [direct.href, candidate];
      });
    }

    function latLngBoundsFromRing(ring) {
      if (!Array.isArray(ring) || ring.length < 3) return null;
      const points = ring
        .filter(point => Array.isArray(point) && point.length >= 2)
        .map(([lat, lng]) => L.latLng(Number(lat), Number(lng)))
        .filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
      if (!points.length) return null;
      return L.latLngBounds(points);
    }

    function getBoundaryDrivenOverlayBounds(preferMunicipalBoundary = true) {
      // Keep the startup camera independent of whether geometry was bundled
      // or fetched later. Other callers still use the authoritative extent.
      if (preferMunicipalBoundary) {
        try {
          if (cityBoundaryOutline && typeof cityBoundaryOutline.getBounds === "function") {
            const boundaryBounds = cityBoundaryOutline.getBounds();
            if (boundaryBounds && boundaryBounds.isValid && boundaryBounds.isValid()) {
              return boundaryBounds;
            }
          }
        } catch (err) {
          console.warn("Could not read drawn municipal boundary bounds; falling back to boundary ring.", err);
        }

        const ringBounds = latLngBoundsFromRing(getPrimaryMunicipalBoundaryRing());
        if (ringBounds && ringBounds.isValid && ringBounds.isValid()) {
          return ringBounds;
        }

        if (FALLBACK_LATLNG_BOUNDS && FALLBACK_LATLNG_BOUNDS.isValid && FALLBACK_LATLNG_BOUNDS.isValid()) {
          return FALLBACK_LATLNG_BOUNDS;
        }
      }

      const center = TOWN_CONFIG?.map?.center || {};
      const lat = Number(center.lat);
      const lon = Number(center.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return L.latLngBounds([lat - 0.03, lon - 0.04], [lat + 0.03, lon + 0.04]);
      }

      return L.latLngBounds([0, 0], [0.01, 0.01]);
    }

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

    function isDisconnectedRasterPixel(values, offset) {
      return values[offset + 3] > 0 &&
        Math.abs(values[offset] - 99) <= 4 &&
        Math.abs(values[offset + 1] - 212) <= 4 &&
        Math.abs(values[offset + 2] - 113) <= 4;
    }

    function isWetRasterPixel(values, offset) {
      return values[offset + 3] > 0 && !isDisconnectedRasterPixel(values, offset);
    }

    function getDrainageDepthColor(depthFt) {
      for (let index = 0; index < DRAINAGE_DEPTH_BREAKS_FT.length; index += 1) {
        if (depthFt < DRAINAGE_DEPTH_BREAKS_FT[index]) return DRAINAGE_DEPTH_COLORS[index];
      }
      return DRAINAGE_DEPTH_COLORS[DRAINAGE_DEPTH_COLORS.length - 1];
    }

    function getDrainageStageColor(stageFt) {
      if (stageFt >= MAJOR_FLOOD_FT) return DRAINAGE_STAGE_COLORS[2];
      if (stageFt >= MODERATE_FLOOD_FT) return DRAINAGE_STAGE_COLORS[1];
      return DRAINAGE_STAGE_COLORS[0];
    }

    function getFillingStageFraction(rawStageFt, lowerStageFt) {
      const raw = Number(rawStageFt);
      const lower = Number(lowerStageFt);
      if (!Number.isFinite(raw) || !Number.isFinite(lower)) return 0;
      return Math.max(0, Math.min(1, (raw - lower) / STAGE_STEP));
    }

    function getFillingTransitionBlend(stageFraction) {
      const fraction = Math.max(0, Math.min(1, Number(stageFraction) || 0));
      // Ease the whole newly connected surface in together. A spatial wipe
      // exposes the one-pixel routing skeleton first, which reads as long
      // lines and leaves large pure-green gaps between catalog stages. Treat
      // each catalog tenth as representing values that round to that tenth,
      // so the upper frame is fully established at the half-tenth boundary.
      const nearestFrameProgress = Math.min(1, fraction * 2);
      return nearestFrameProgress * nearestFrameProgress * (3 - 2 * nearestFrameProgress);
    }

    function isDevelopedRasterPixel(developedPixels, offset) {
      return Boolean(developedPixels && developedPixels[offset + 2] >= 128);
    }

    function isFillingTransitionCandidate(lowerPixels, upperPixels, developedPixels, pixel) {
      const offset = pixel * 4;
      return upperPixels[offset + 3] > 0 &&
        !isWetRasterPixel(lowerPixels, offset) &&
        !isDisconnectedRasterPixel(upperPixels, offset) &&
        isDevelopedRasterPixel(developedPixels, offset);
    }

    function getFillingTransitionPixelDepth(queryPixels, developedPixels, pixel, rawStageFt, adjustedStageFt = null) {
      if (!queryPixels || !developedPixels || queryPixels.length !== developedPixels.length) return null;
      const offset = pixel * 4;
      const encodedGround = queryPixels[offset] * 256 + queryPixels[offset + 1];
      if (!encodedGround) return null;
      const groundFt = (encodedGround - 32768) / 10;
      const connectionCode = queryPixels[offset + 2];
      const stageFt = Number(rawStageFt);
      // The upper catalog raster already limits this interpolation to cells
      // that connect during the current tenth-foot interval. Do not compare
      // its quantized connection code to the in-between gauge value or the
      // whole surface remains green until the next catalog frame.
      if (!Number.isFinite(stageFt) || connectionCode === 255) return null;
      if (typeof TOWN_CONFIG !== "undefined" && TOWN_CONFIG.overlays?.halfFootHydraulics && (connectionCode - 50) / 10 > stageFt + 1e-8) return null;
      const surfaceFt = adjustedStageFt ?? (stageFt - (isDevelopedRasterPixel(developedPixels, offset)
        ? getVerticalBathtubPenalty(stageFt) : 0));
      if (groundFt > surfaceFt + 1e-9) return null;
      // Use the same local water surface as the query and catalog depth model.
      return Math.max(0.005, surfaceFt - groundFt);
    }

    function applyFillingTransitionPixels(
      lowerPixels,
      upperPixels,
      developedPixels,
      width,
      height,
      rawStageFt,
      lowerStageFt,
      mode,
      queryPixels = null
    ) {
      if (!lowerPixels || !upperPixels || lowerPixels.length !== upperPixels.length ||
          !developedPixels || developedPixels.length !== lowerPixels.length ||
          !queryPixels || queryPixels.length !== lowerPixels.length ||
          width * height * 4 !== lowerPixels.length) return 0;
      const fraction = getFillingStageFraction(rawStageFt, lowerStageFt);
      if (!(fraction > 0)) return 0;
      const blend = getFillingTransitionBlend(fraction);
      const transitionStageRgb = getDrainageStageColor(rawStageFt);
      // Transition candidates already passed the developed-land mask, so
      // every cell in this frame uses the same adjusted water surface.
      const adjustedStageFt = Number(rawStageFt) - getVerticalBathtubPenalty(rawStageFt);
      let added = 0;
      const pixelCount = width * height;
      for (let pixel = 0; pixel < pixelCount; pixel += 1) {
        if (!isFillingTransitionCandidate(lowerPixels, upperPixels, developedPixels, pixel)) continue;
        const depthFt = getFillingTransitionPixelDepth(
          queryPixels,
          developedPixels,
          pixel,
          rawStageFt,
          adjustedStageFt
        );
        if (!Number.isFinite(depthFt)) continue;
        const offset = pixel * 4;
        const color = mode === "depth"
          ? getDrainageDepthColor(depthFt)
          : transitionStageRgb;
        const sourceAlpha = lowerPixels[offset + 3];
        if (sourceAlpha > 0) {
          lowerPixels[offset] = Math.round(lowerPixels[offset] * (1 - blend) + color[0] * blend);
          lowerPixels[offset + 1] = Math.round(lowerPixels[offset + 1] * (1 - blend) + color[1] * blend);
          lowerPixels[offset + 2] = Math.round(lowerPixels[offset + 2] * (1 - blend) + color[2] * blend);
          lowerPixels[offset + 3] = Math.round(sourceAlpha * (1 - blend) + 225 * blend);
        } else {
          lowerPixels[offset] = color[0];
          lowerPixels[offset + 1] = color[1];
          lowerPixels[offset + 2] = color[2];
          lowerPixels[offset + 3] = Math.round(225 * blend);
        }
        added += 1;
      }
      return added;
    }

    function applyDrainageRetentionPixels(currentPixels, historicalPixelSets, queryPixels, stageFt, mode) {
      const pixelCount = Math.floor(currentPixels.length / 4);
      if (!pixelCount || !queryPixels || queryPixels.length !== currentPixels.length) return 0;
      const history = (historicalPixelSets || []).filter(
        values => values && values.length === currentPixels.length
      );
      if (!history.length) return 0;
      // The first history raster is the crest footprint. A falling limb may
      // retain water from that footprint, but it must never admit a pixel that
      // was not present at crest merely because a phase penalty was released.
      // A confirmed blue pixel over the full crest footprint stays blue; it
      // may become shallower or disappear, but it never downgrades to green.
      const crestPixels = history[0];
      const retainedStageRgb = getDrainageStageColor(stageFt);
      const stage = Number(stageFt);
      let modified = 0;
      for (let offset = 0; offset < pixelCount * 4; offset += 4) {
        const currentlyWet = isWetRasterPixel(currentPixels, offset);
        if (!crestPixels[offset + 3]) {
          if (currentlyWet) {
            currentPixels[offset] = 0;
            currentPixels[offset + 1] = 0;
            currentPixels[offset + 2] = 0;
            currentPixels[offset + 3] = 0;
            modified += 1;
          }
          continue;
        }
        if (currentlyWet) continue;
        const encodedGround = queryPixels[offset] * 256 + queryPixels[offset + 1];
        if (!encodedGround) continue;
        const groundFt = (encodedGround - 32768) / 10;
        const depthFt = stage - groundFt;
        if (!(depthFt > 0.005)) continue;
        let wasWet = false;
        for (const historyPixels of history) {
          if (!isWetRasterPixel(historyPixels, offset)) continue;
          wasWet = true;
          break;
        }
        if (!wasWet) continue;
        const color = mode === "depth" ? getDrainageDepthColor(depthFt) : retainedStageRgb;
        currentPixels[offset] = color[0];
        currentPixels[offset + 1] = color[1];
        currentPixels[offset + 2] = color[2];
        currentPixels[offset + 3] = 225;
        modified += 1;
      }
      return modified;
    }

    function getDrainageRetentionMilestones(entry, series = currentRawSeriesHours) {
      const phase = getHydraulicPhaseForEntry(entry, null, series);
      const crestStage = Number(entry?.hydraulicCrestStageFt);
      const currentTime = entryTimeMs(entry);
      const crestTime = Date.parse(entry?.hydraulicCrestTimeUtc || "");
      if (!phase.startsWith("draining") || !Number.isFinite(crestStage) ||
          crestStage < MINOR_FLOOD_FT || !Number.isFinite(currentTime) || !Number.isFinite(crestTime)) return [];

      const visible = Array.isArray(series) ? series : [];
      const antecedents = entry?.hydraulicAntecedents ||
        visible.find(row => Array.isArray(row.hydraulicAntecedents))?.hydraulicAntecedents || [];
      const rows = antecedents.concat(visible)
        .filter(row => {
          const time = entryTimeMs(row);
          return Number.isFinite(time) && time >= crestTime && time < currentTime && Number.isFinite(getStageValue(row));
        });
      const selected = new Map();
      for (const row of rows) {
        const rowPhase = getHydraulicPhaseForEntry(row, null, series);
        if (rowPhase === "filling") continue;
        const existing = selected.get(rowPhase);
        if (!existing || getStageValue(row) > getStageValue(existing)) selected.set(rowPhase, row);
      }
      return Array.from(selected.values()).sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
    }

    function getStreetCrestDepthFt(event, elevation) {
      const residual = Math.max(0, event.surfaceFt - elevation) * event.fraction;
      return residual >= TOWN_CONFIG.overlays.streetDrainage.minimumPondedDepthFt ? residual : 0;
    }

    async function loadStreetCrestImage(event) {
      const record = await getOverlayRecord("depth", event.stageFt, event.phase);
      if (!record) throw new Error("Street flood crest raster is unavailable.");
      const composite = await getFillingInterpolatedOverlayRecord("depth", event.stageFt, event.phase,
        { navd88StageFt: event.rawStageFt }, record);
      const image = await getDrainageRasterImage(composite?.url);
      if (!image) throw new Error("Street flood crest raster is unavailable.");
      return image;
    }

    async function prepareStreetRetentionSample(sample, latlng, entries) {
      if (!sample?.developedFlag || !latlng) return sample;
      // Test the exact same crest pixel as the map, including the atlas's
      // independently corrected wet footprint. An elevation alone cannot establish admission.
      const masks = sample.streetCrestMasks ??= new Map();
      const pending = sample.streetCrestMaskRequests ??= new Map();
      const wanted = new Map();
      for (const entry of entries || []) {
        for (const crest of entry?.streetRetention || []) {
          if (!masks.has(crest.key) && getStreetCrestDepthFt(crest, sample.elevation) > 0) wanted.set(crest.key, crest);
        }
      }
      // Keep mobile memory bounded even on a four-day forecast with multiple peaks.
      for (const [key, event] of wanted) {
        if (masks.has(key)) continue;
        if (!pending.has(key)) {
          const request = (async () => {
            const image = await loadStreetCrestImage(event);
            const point = latLngToDepthQueryPixel(latlng.lat, latlng.lng, image.naturalWidth, image.naturalHeight);
            if (!point) return;
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context.drawImage(image, point.x, point.y, 1, 1, 0, 0, 1, 1);
            masks.set(key, isWetRasterPixel(context.getImageData(0, 0, 1, 1).data, 0));
          })();
          pending.set(key, request);
        }
        const request = pending.get(key);
        try {
          await request;
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          // An unreadable crest remains unknown and can be retried on a later click.
        } finally {
          if (pending.get(key) === request) pending.delete(key);
        }
      }
      return sample;
    }

    function getRetainedStreetDepthFt(sample, entry) {
      if (!sample?.developedFlag || !entry?.streetRetention?.length) return 0;
      let retained = 0;
      let unknownUpper = 0;
      for (const crest of entry.streetRetention) {
        const potential = getStreetCrestDepthFt(crest, sample.elevation);
        if (!potential) continue;
        const wet = sample.streetCrestMasks?.get(crest.key);
        if (wet === true) retained = Math.max(retained, potential);
        if (wet == null) unknownUpper = Math.max(unknownUpper, potential);
      }
      return unknownUpper > retained ? null : retained;
    }

    function getPointDepthForHydraulicEntry(sample, entry, renderedFlood = null) {
      const stage = getStageValue(entry);
      if (!Number.isFinite(stage) || !sample) return null;
      if (renderedFlood?.flooded === false) return 0;
      let connected = getDepthQueryDisplayDepth(sample, stage, renderedFlood, entry.hydraulicPhase || "slack");
      const retained = getRetainedStreetDepthFt(sample, entry);
      if (retained == null) return null;
      if (connected == null) return retained > 0 ? retained : null;
      const ebb = sample.developedFlag && entry.streetRetention?.find(crest => crest.sameEbb);
      if (ebb && sample.streetCrestMasks?.get(ebb.key) && getStreetCrestDepthFt(ebb, sample.elevation)) {
        // Releasing an admission penalty on the falling tide cannot deepen a
        // street beyond its admitted crest. Prior pools can still be deeper.
        connected = Math.min(connected, Math.max(0, ebb.surfaceFt - sample.elevation));
      }
      return Math.max(connected, retained);
    }

    function applyStreetCrestPixels(pixels, crestPixels, query, developed, event) {
      if (pixels.length !== crestPixels.length || pixels.length !== query.length || pixels.length !== developed.length) {
        throw new Error("Street drainage grids do not align.");
      }
      const palette = new Map(DRAINAGE_DEPTH_COLORS.map(([red, green, blue], index) => [red * 65536 + green * 256 + blue, index]));
      let changed = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        if (developed[offset + 2] < 128 || !isWetRasterPixel(crestPixels, offset)) continue;
        const code = query[offset] * 256 + query[offset + 1];
        if (!code) continue;
        const retained = getStreetCrestDepthFt(event, (code - 32768) / 10);
        if (!retained) continue;
        let color = getDrainageDepthColor(retained);
        if (isWetRasterPixel(pixels, offset)) {
          const rgb = pixels[offset] * 65536 + pixels[offset + 1] * 256 + pixels[offset + 2];
          let baseBand = palette.get(rgb);
          if (baseBand == null) {
            // Canvas premultiplies alpha. Match the parcel and point readers'
            // tolerance so a shallower old pool cannot replace a deeper tide.
            baseBand = DRAINAGE_DEPTH_COLORS.findIndex(band =>
              band.every((channel, index) => Math.abs(channel - pixels[offset + index]) <= 3));
            palette.set(rgb, baseBand);
          }
          if (baseBand >= 0) {
            const admittedBand = event.sameEbb
              ? DRAINAGE_DEPTH_COLORS.indexOf(getDrainageDepthColor(event.surfaceFt - (code - 32768) / 10))
              : baseBand;
            const finalBand = Math.max(Math.min(baseBand, admittedBand), DRAINAGE_DEPTH_COLORS.indexOf(color));
            if (finalBand === baseBand) continue;
            color = DRAINAGE_DEPTH_COLORS[finalBand];
          }
        }
        pixels[offset] = color[0];
        pixels[offset + 1] = color[1];
        pixels[offset + 2] = color[2];
        pixels[offset + 3] = 225;
        changed++;
      }
      return changed;
    }
    function awaitRasterRequest(request) {
      // The decoded grid may be shared with the interactive map. Cancel only
      // this export's wait; the shared transport has its own bounded deadline.
      if (typeof exportInProgress === "undefined" || !exportInProgress) return request;
      return new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;
        const finish = (error, value) => {
          if (settled) return;
          settled = true;
          if (timer !== null) window.clearInterval(timer);
          error ? reject(error) : resolve(value);
        };
        const cancel = () => {
          if (!exportCancelRequested) return;
          const error = new Error("Export cancelled.");
          error.name = "AbortError";
          finish(error);
        };
        timer = window.setInterval(cancel, 80);
        Promise.resolve(request).then(value => finish(null, value), error => finish(error));
        cancel();
      });
    }

    function getDrainageRasterImage(url, retainDecoded = true) {
      if (!url) return Promise.resolve(null);
      if (drainageRasterImageCache.has(url)) return awaitRasterRequest(drainageRasterImageCache.get(url));
      const releaseRaster = retainRasterObjectUrl(url);
      const promise = new Promise(resolve => {
        const image = new Image();
        let settled = false;
        const timer = window.setTimeout(() => finish(null), 20000);
        const finish = value => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          image.onload = image.onerror = null;
          releaseRaster();
          if (!value) { try { image.src = ""; } catch (_) {} }
          resolve(value);
        };
        image.crossOrigin = "anonymous";
        image.decoding = "async";
        image.onload = () => finish(image);
        image.onerror = () => finish(null);
        image.src = url;
      }).then(image => {
        // Share pending decodes. A one-use source is released once delivered
        // to its callers. Failed decodes must also be retryable.
        if ((!image || !retainDecoded) && drainageRasterImageCache.get(url) === promise) {
          drainageRasterImageCache.delete(url);
        }
        return image;
      });
      drainageRasterImageCache.set(url, promise);
      while (drainageRasterImageCache.size > DRAINAGE_RASTER_IMAGE_CACHE_LIMIT) {
        drainageRasterImageCache.delete(drainageRasterImageCache.keys().next().value);
      }
      return awaitRasterRequest(promise);
    }

    function canvasToDrainageObjectUrl(canvas) {
      return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
          if (!blob) reject(new Error("Could not encode the retained drainage raster."));
          else {
            const url = URL.createObjectURL(blob);
            floodCompositeBlobSizes.set(url, blob.size);
            // Some palette converters also use this encoder; bound bookkeeping.
            while (floodCompositeBlobSizes.size > 256) {
              floodCompositeBlobSizes.delete(floodCompositeBlobSizes.keys().next().value);
            }
            resolve(url);
          }
        }, "image/png");
      });
    }

    // A cache eviction must not revoke an image still used by a renderer or decoder.
    const rasterObjectUrlUsers = new Map();
    const retiredRasterObjectUrls = new Set();
    let rasterObjectUrlCleanupTimer = null;

    function scheduleRasterObjectUrlCleanup() {
      if (rasterObjectUrlCleanupTimer !== null || !retiredRasterObjectUrls.size) return;
      // Let promise continuations hand a generated image to the next consumer.
      rasterObjectUrlCleanupTimer = window.setTimeout(() => {
        rasterObjectUrlCleanupTimer = null;
        for (const url of retiredRasterObjectUrls) {
          if (rasterObjectUrlUsers.has(url) || currentFloodLayer?._url === url || pendingFloodLayer?._url === url) continue;
          URL.revokeObjectURL(url);
          retiredRasterObjectUrls.delete(url);
          preloadPromiseCache.delete(url);
          drainageRasterImageCache.delete(url);
          exportImageElementCache.delete(url);
        }
      }, 0);
    }

    function retainRasterObjectUrl(url) {
      if (!url?.startsWith("blob:")) return () => {};
      rasterObjectUrlUsers.set(url, (rasterObjectUrlUsers.get(url) || 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const remaining = (rasterObjectUrlUsers.get(url) || 1) - 1;
        if (remaining) rasterObjectUrlUsers.set(url, remaining);
        else rasterObjectUrlUsers.delete(url);
        scheduleRasterObjectUrlCleanup();
      };
    }

    function retireRasterObjectUrl(url) {
      if (!url?.startsWith("blob:")) return;
      retiredRasterObjectUrls.add(url);
      scheduleRasterObjectUrlCleanup();
    }

    function cacheBathtubStageOverlay(key, record) {
      bathtubStageOverlayCache.set(key, record);
      while (bathtubStageOverlayCache.size > 48) {
        const oldestKey = bathtubStageOverlayCache.keys().next().value;
        const oldest = bathtubStageOverlayCache.get(oldestKey);
        retireRasterObjectUrl(oldest?.url);
        bathtubStageOverlayCache.delete(oldestKey);
      }
      return record;
    }

    function applyBathtubStagePixels(source, target, stageValue) {
      const stage = Number(stageValue);
      if (!source || !target || source.length !== target.length || !Number.isFinite(stage)) return 0;
      let wetPixels = 0;
      for (let offset = 0; offset < source.length; offset += 4) {
        const encodedGround = source[offset] * 256 + source[offset + 1];
        if (!encodedGround) continue;
        const groundFt = (encodedGround - 32768) / 10;
        if (!(groundFt < stage - 0.005)) continue;
        const color = groundFt < MINOR_FLOOD_FT
          ? DRAINAGE_STAGE_COLORS[0]
          : groundFt < MODERATE_FLOOD_FT
            ? DRAINAGE_STAGE_COLORS[1]
            : DRAINAGE_STAGE_COLORS[2];
        target[offset] = color[0];
        target[offset + 1] = color[1];
        target[offset + 2] = color[2];
        target[offset + 3] = 225;
        wetPixels += 1;
      }
      return wetPixels;
    }

    function applyStageUncertaintyPixels(depthPixels, stagePixels) {
      if (!depthPixels || !stagePixels || depthPixels.length !== stagePixels.length) {
        throw new Error("Flood Depth and Flood Stages raster sizes do not match.");
      }
      let uncertainPixels = 0;
      for (let offset = 0; offset < depthPixels.length; offset += 4) {
        if (!isDisconnectedRasterPixel(depthPixels, offset)) continue;
        stagePixels[offset] = depthPixels[offset];
        stagePixels[offset + 1] = depthPixels[offset + 1];
        stagePixels[offset + 2] = depthPixels[offset + 2];
        stagePixels[offset + 3] = depthPixels[offset + 3];
        uncertainPixels += 1;
      }
      return uncertainPixels;
    }

    async function getBathtubStageOverlayRecord(stageValue, depthRecord = null) {
      const stage = Number(stageValue);
      if (!Number.isFinite(stage)) return null;
      // Equal water levels can have different uncertainty after filling/drainage.
      // The resolved depth-frame URL identifies the exact mask to reuse.
      const key = JSON.stringify([stageToCode(stage), depthRecord?.url || "no-uncertainty"]);
      const cache = bathtubStageOverlayCache;
      if (cache.has(key)) return awaitRasterRequest(cache.get(key));
      const releaseDepth = retainRasterObjectUrl(depthRecord?.url);
      const request = (async () => {
        try {
          const [queryGrid, depthImage] = await Promise.all([
            getDepthQueryGrid(),
            depthRecord ? getDrainageRasterImage(depthRecord.url) : null
          ]);
          if (!queryGrid?.values || !queryGrid.width || !queryGrid.height) return null;
          if (depthRecord && (!depthImage || depthImage.naturalWidth !== queryGrid.width ||
              depthImage.naturalHeight !== queryGrid.height)) {
            throw new Error("Flood Depth uncertainty raster is unavailable or its grid does not match Flood Stages.");
          }
          const canvas = document.createElement("canvas");
          canvas.width = queryGrid.width;
          canvas.height = queryGrid.height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) return null;
          const imageData = context.createImageData(canvas.width, canvas.height);
          applyBathtubStagePixels(queryGrid.values, imageData.data, stage);
          let uncertainPixelCount = 0;
          if (depthImage) {
            context.drawImage(depthImage, 0, 0);
            const depthPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
            uncertainPixelCount = applyStageUncertaintyPixels(depthPixels, imageData.data);
            if (depthRecord.isStreetRetentionComposite) {
              // Show known inundation that persists above the current tide, using
              // the existing terrain-based Flood Stages legend.
              for (let i = 0; i < depthPixels.length; i += 4) {
                if (imageData.data[i + 3] || !isWetRasterPixel(depthPixels, i)) continue;
                const code = queryGrid.values[i] * 256 + queryGrid.values[i + 1];
                if (!code) continue;
                const ground = (code - 32768) / 10;
                const rgb = DRAINAGE_STAGE_COLORS[ground < MINOR_FLOOD_FT ? 0 : ground < MODERATE_FLOOD_FT ? 1 : 2];
                imageData.data[i] = rgb[0];
                imageData.data[i + 1] = rgb[1];
                imageData.data[i + 2] = rgb[2];
                imageData.data[i + 3] = 225;
              }
            }
          }
          context.putImageData(imageData, 0, 0);
          return {
            url: await canvasToDrainageObjectUrl(canvas),
            filename: `${TOWN_CONFIG.overlays.bathtubStagePngPrefix ?? TOWN_CONFIG.overlays.stagePngPrefix}${stageToCode(stage)}.png`,
            isBathtubStage: true,
            uncertainPixelCount
          };
        } finally {
          releaseDepth();
        }
      })().then(record => {
        // A canceled export stops only its wait. Complete shared-cache cleanup
        // with the encoder so its late object URL cannot escape retirement.
        if (cache !== bathtubStageOverlayCache) {
          retireRasterObjectUrl(record?.url);
          return null;
        }
        if (!record) {
          if (cache.get(key) === request) cache.delete(key);
          return null;
        }
        return cacheBathtubStageOverlay(key, record);
      }).catch(error => {
        if (cache.get(key) === request) cache.delete(key);
        if (error?.name === "AbortError" || error?.name === "TimeoutError") {
          throw error;
        }
        console.warn("Could not build Flood Stages with its Flood Depth uncertainty areas.", error);
        return null;
      });
      cache.set(key, request);
      return awaitRasterRequest(request);
    }

    function cacheRasterComposite(cache, key, record, limit) {
      if (typeof floodCompositeBlobSizes !== "undefined" && record?.url && floodCompositeBlobSizes.has(record.url)) {
        record.compositeByteLength = floodCompositeBlobSizes.get(record.url);
        floodCompositeBlobSizes.delete(record.url);
      }
      cache.set(key, record);
      while (
        cache.size > limit ||
        (cache.size > 1 &&
          Array.from(cache.values()).reduce((bytes, item) => bytes + (item?.compositeByteLength || 0), 0) >
            (typeof FLOOD_COMPOSITE_CACHE_BYTE_LIMIT === "number" ? FLOOD_COMPOSITE_CACHE_BYTE_LIMIT : 128 * 1024 * 1024))
      ) {
        const oldestKey = cache.keys().next().value;
        retireRasterObjectUrl(cache.get(oldestKey)?.url);
        cache.delete(oldestKey);
      }
    }

    function getCachedRasterComposite(cache, key, limit, fallback, build, warning) {
      // Each caller owns its current base raster while it waits, including
      // callers joining a pending build after the old base was evicted.
      const resolveForCaller = async request => {
        const release = retainRasterObjectUrl(fallback?.url);
        try {
          return (await awaitRasterRequest(request)) ?? fallback;
        } finally {
          release();
        }
      };
      if (cache.has(key)) {
        const cached = cache.get(key);
        cache.delete(key);
        cache.set(key, cached);
        return resolveForCaller(cached);
      }

      const request = build().then(record => {
        // A cached null means the build succeeded with no pixel changes.
        // Never let two caches own (and independently revoke) the base URL.
        const composite = record === fallback ? null : record;
        if (cache.get(key) === request) {
          // Missing inputs are temporary and must be retried on selection.
          if (record) cacheRasterComposite(cache, key, composite, limit);
          else cache.delete(key);
        } else if (composite) {
          retireRasterObjectUrl(composite.url);
        }
        return composite;
      }, error => {
        if (cache.get(key) === request) cache.delete(key);
        if (error?.name === "AbortError" || error?.name === "TimeoutError") throw error;
        console.warn(warning, error);
        return null;
      });
      cache.set(key, request);
      return resolveForCaller(request);
    }

    async function getFillingInterpolatedOverlayRecord(
      mode,
      lowerStageFt,
      phase,
      entry,
      lowerRecord
    ) {
      const rawStageFt = getStageValue(entry);
      const fraction = getFillingStageFraction(rawStageFt, lowerStageFt);
      const normalizedPhase = normalizeHydraulicPhase(phase);
      if (!lowerRecord || !(fraction > 1e-6) || fraction >= 1 - 1e-6 ||
          (normalizedPhase !== "filling" && normalizedPhase !== "slack")) return lowerRecord;
      const upperStageFt = roundToCatalogPrecision(Math.min(MAX_STAGE, lowerStageFt + STAGE_STEP));
      if (!(upperStageFt > lowerStageFt)) return lowerRecord;
      const key = [
        mode,
        normalizedPhase,
        Number(rawStageFt).toFixed(3),
        stageToCode(lowerStageFt),
        stageToCode(upperStageFt)
      ].join("|");
      return getCachedRasterComposite(fillingCompositeCache, key, FILLING_COMPOSITE_CACHE_LIMIT, lowerRecord, async () => {
        const upperImageRequest = getOverlayRecord(mode, upperStageFt, normalizedPhase)
          .then(record => record ? getDrainageRasterImage(record.url) : null);
        const [lowerImage, upperImage, developedGrid, queryGrid] = await Promise.all([
          getDrainageRasterImage(lowerRecord.url),
          upperImageRequest,
          getDevelopedQueryGrid(),
          getDepthQueryGrid()
        ]);
        if (!lowerImage || !upperImage || !developedGrid || !queryGrid) return null;
        const width = lowerImage.naturalWidth;
        const height = lowerImage.naturalHeight;
        if (upperImage.naturalWidth !== width || upperImage.naturalHeight !== height ||
            developedGrid.width !== width || developedGrid.height !== height ||
            queryGrid.width !== width || queryGrid.height !== height) {
          console.warn("Filling interpolation skipped because its raster grids do not match.");
          return null;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return null;
        context.drawImage(lowerImage, 0, 0);
        const lowerImageData = context.getImageData(0, 0, width, height);
        context.clearRect(0, 0, width, height);
        context.drawImage(upperImage, 0, 0);
        const upperPixels = context.getImageData(0, 0, width, height).data;
        const addedPixelCount = applyFillingTransitionPixels(
          lowerImageData.data,
          upperPixels,
          developedGrid.values,
          width,
          height,
          rawStageFt,
          lowerStageFt,
          mode,
          queryGrid.values
        );
        if (!addedPixelCount) return lowerRecord;
        context.putImageData(lowerImageData, 0, 0);
        const url = await canvasToDrainageObjectUrl(canvas);
        return {
          ...lowerRecord,
          url,
          isContinuousFillingComposite: true,
          fillingFraction: fraction,
          addedPixelCount
        };
      }, "Could not build the continuous filling raster; using the lower catalog raster.");
    }

    async function getHydraulicOverlayRecord(mode, stageValue, phase, entry = null, series = currentRawSeriesHours) {
      let releaseRaster = null;
      try {
        if (mode === "dynamic") {
          // Physics depth has no green mask. Never substitute a static mask for it.
          if (getPhysicsDisplayRecord(getPhysicsAssetForEntry(entry), "depth")?.url) {
            return getBathtubStageOverlayRecord(stageValue);
          }
          const depthRecord = await getHydraulicOverlayRecord("depth", stageValue, phase, entry, series);
          if (!depthRecord?.url) return null;
          return getBathtubStageOverlayRecord(stageValue, depthRecord);
        }
        const base = await getConnectedHydraulicOverlayRecord(mode, stageValue, phase, entry, series);
        if (!base || !entry?.streetRetention?.length) return base;
        releaseRaster = retainRasterObjectUrl(base.url);
        return await getStreetRetentionOverlay(base, entry.streetRetention);
      } finally {
        releaseRaster?.();
      }
    }

    async function getStreetRetentionOverlay(base, events) {
      const key = JSON.stringify(["street-storage", base.url,
        events.map(event => [event.key, event.surfaceFt, event.fraction, event.sameEbb])]);
      const record = await getCachedRasterComposite(drainageCompositeCache, key, DRAINAGE_COMPOSITE_CACHE_LIMIT, null, async () => {
        const [image, query, developed] = await Promise.all([
          getDrainageRasterImage(base.url), getDepthQueryGrid(), getDevelopedQueryGrid()
        ]);
        if (!image || !query || !developed || query.width !== image.naturalWidth || query.height !== image.naturalHeight ||
            query.width !== developed.width || query.height !== developed.height) return null;
        const canvas = document.createElement("canvas");
        canvas.width = query.width;
        canvas.height = query.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0);
        const output = context.getImageData(0, 0, canvas.width, canvas.height);
        let changed = 0;
        // Cap any falling-limb penalty release before merging older standing water.
        for (const event of [...events].reverse()) {
          const crest = await loadStreetCrestImage(event);
          if (crest.naturalWidth !== query.width || crest.naturalHeight !== query.height) return null;
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.drawImage(crest, 0, 0);
          const crestPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          changed += applyStreetCrestPixels(output.data, crestPixels, query.values, developed.values, event);
        }
        if (!changed) return { unchanged: true };
        context.putImageData(output, 0, 0);
        return { ...base, url: await canvasToDrainageObjectUrl(canvas), isStreetRetentionComposite: true };
      }, "Street drainage raster unavailable.");
      return record?.unchanged ? base : record;
    }

    async function getConnectedHydraulicOverlayRecord(mode, stageValue, phase, entry, series) {
      let releaseRaster = null;
      try {
        let baseRecord = await getOverlayRecord(mode, stageValue, phase);
        if (!baseRecord || !entry) return baseRecord;
        baseRecord = await getFillingInterpolatedOverlayRecord(
          mode,
          stageValue,
          phase,
          entry,
          baseRecord
        );
        releaseRaster = retainRasterObjectUrl(baseRecord?.url);
        const milestones = getDrainageRetentionMilestones(entry, series);
        if (!milestones.length) return baseRecord;

        const key = [
          mode,
          stageToCode(stageValue),
          normalizeHydraulicPhase(phase),
          entryTimeMs(entry), getStageValue(entry),
          ...milestones.map(item => `${entryTimeMs(item)}:${normalizeHydraulicPhase(item.hydraulicPhase)}:${stageToCode(getOverlayStage(getStageValue(item)))}:${getStageValue(item)}`)
        ].join("|");
        return await getCachedRasterComposite(drainageCompositeCache, key, DRAINAGE_COMPOSITE_CACHE_LIMIT, baseRecord, async () => {
          // The first milestone supplies the crest footprint. An incomplete
          // history must not be cached as if every hydraulic input was available.
          const [baseImage, queryGrid, ...historyImages] = await Promise.all([
            getDrainageRasterImage(baseRecord.url),
            getDepthQueryGrid(),
            ...milestones.map(async item => {
              const itemStage = getOverlayStage(getStageValue(item));
              if (itemStage == null) return null;
              const record = await getOverlayRecord(mode, itemStage, getHydraulicPhaseForEntry(item, null, series));
              return record ? getDrainageRasterImage(record.url) : null;
            })
          ]);
          if (!baseImage || !queryGrid || historyImages.some(image => !image)) return null;
          if (baseImage.naturalWidth !== queryGrid.width || baseImage.naturalHeight !== queryGrid.height ||
              historyImages.some(image => image.naturalWidth !== queryGrid.width || image.naturalHeight !== queryGrid.height)) {
            console.warn("Drainage retention skipped because its raster grids do not match.");
            return null;
          }

          const canvas = document.createElement("canvas");
          canvas.width = baseImage.naturalWidth;
          canvas.height = baseImage.naturalHeight;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) return null;
          context.drawImage(baseImage, 0, 0);
          const currentImageData = context.getImageData(0, 0, canvas.width, canvas.height);
          const historicalPixelSets = historyImages.map(image => {
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, canvas.width, canvas.height).data;
          });
          const addedPixelCount = applyDrainageRetentionPixels(
            currentImageData.data,
            historicalPixelSets,
            queryGrid.values,
            stageValue,
            mode
          );
          if (!addedPixelCount) return baseRecord;
          context.putImageData(currentImageData, 0, 0);
          const url = await canvasToDrainageObjectUrl(canvas);
          return {
            ...baseRecord,
            url,
            isHistoryAwareDrainageComposite: true,
            retainedPixelCount: addedPixelCount
          };
        }, "Could not build the history-aware drainage raster; using the static phase raster.");
      } finally {
        releaseRaster?.();
      }
    }

    function preloadAroundHour(index) {
      // Full-resolution composites are loaded only for the selected frame.
    }

    function scheduleOverlayCatalogWarmup(index) {
      // The selected frame is loaded on demand by the map renderer.
    }

    function scheduleHistoricalTopTideWarmup() {
      // Historical data and its raster are requested only when a card is selected.
    }

    // The hydraulic grid is north-up in EPSG:6527, not in Web Mercator. Keep
    // all four transformed pixel-edge corners so Leaflet and MapLibre preserve
    // the world file's rotation and projection convergence instead of forcing
    // the raster into an axis-aligned WGS84 rectangle.
    function getConfiguredWorldFileCornersLatLng() {
      const configured = TOWN_CONFIG?.overlays?.worldFileCornersWgs84;
      const values = Array.isArray(configured)
        ? configured
        : configured && typeof configured === "object"
          ? [configured.northWest, configured.northEast, configured.southEast, configured.southWest]
          : [];
      if (values.length !== 4) return null;
      const corners = values.map(value => {
        const lat = Number(Array.isArray(value) ? value[0] : value?.lat);
        const lng = Number(Array.isArray(value) ? value[1] : value?.lng ?? value?.lon);
        return [lat, lng];
      });
      if (!corners.every(value => value.every(Number.isFinite))) return null;
      return corners.map(value => L.latLng(value[0], value[1]));
    }

    function getConfiguredWorldFileCoordinates() {
      const corners = getConfiguredWorldFileCornersLatLng();
      return corners?.map(corner => [corner.lng, corner.lat]) || null;
    }

    function getWorldFileRasterSize() {
      const configured = TOWN_CONFIG?.overlays?.worldFileRasterSize || {};
      const width = Number(configured.width);
      const height = Number(configured.height);
      return {
        width: Number.isFinite(width) && width > 0 ? width : 2186,
        height: Number.isFinite(height) && height > 0 ? height : 2824
      };
    }

    function latLngToWorldFileUv(lat, lng) {
      const corners = getConfiguredWorldFileCornersLatLng();
      if (!corners) return null;
      const projectedCorners = corners.map(corner => L.CRS.EPSG3857.project(corner));
      const [northWest, northEast, , southWest] = projectedCorners;
      const acrossX = northEast.x - northWest.x;
      const acrossY = northEast.y - northWest.y;
      const downX = southWest.x - northWest.x;
      const downY = southWest.y - northWest.y;
      const determinant = (acrossX * downY) - (acrossY * downX);
      if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return null;
      const point = L.CRS.EPSG3857.project(L.latLng(Number(lat), Number(lng)));
      const relativeX = point.x - northWest.x;
      const relativeY = point.y - northWest.y;
      const u = ((relativeX * downY) - (relativeY * downX)) / determinant;
      const v = ((acrossX * relativeY) - (acrossY * relativeX)) / determinant;
      return Number.isFinite(u) && Number.isFinite(v) ? { u, v } : null;
    }

    function latLngToWorldFilePixel(lat, lng, width, height) {
      const uv = latLngToWorldFileUv(lat, lng);
      if (!uv || uv.u < 0 || uv.v < 0 || uv.u >= 1 || uv.v >= 1) return null;
      const x = Math.floor(uv.u * Number(width));
      const y = Math.floor(uv.v * Number(height));
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y, u: uv.u, v: uv.v } : null;
    }

    const WorldFileImageOverlay = L.ImageOverlay.extend({
      initialize(url, corners, options = {}) {
        this._worldFileCorners = corners.map(corner => L.latLng(corner));
        this._worldFileAffine = true;
        this._pixelWidth = Number(options.pixelWidth) || 2186;
        this._pixelHeight = Number(options.pixelHeight) || 2824;
        const bounds = L.latLngBounds(this._worldFileCorners);
        L.ImageOverlay.prototype.initialize.call(this, url, bounds, options);
      },

      _worldFileLayerPoints(zoomEvent = null) {
        if (!this._map) return null;
        return this._worldFileCorners.map(corner => zoomEvent
          ? this._map._latLngToNewLayerPoint(corner, zoomEvent.zoom, zoomEvent.center)
          : this._map.latLngToLayerPoint(corner));
      },

      _applyWorldFileTransform(points) {
        if (!this._image || !points) return;
        const [northWest, northEast, , southWest] = points;
        const width = this._pixelWidth;
        const height = this._pixelHeight;
        const scaleX = (northEast.x - northWest.x) / width;
        const shearY = (northEast.y - northWest.y) / width;
        const shearX = (southWest.x - northWest.x) / height;
        const scaleY = (southWest.y - northWest.y) / height;
        this._image.style.width = `${width}px`;
        this._image.style.height = `${height}px`;
        this._image.style.left = "0";
        this._image.style.top = "0";
        this._image.style.transformOrigin = "0 0";
        // A world file is affine. Keeping the raster in Leaflet's normal 2D
        // compositor plane prevents pan/zoom flashes and z-order inversions.
        this._image.style.transform = `matrix(${[
          scaleX, shearY, shearX, scaleY, northWest.x, northWest.y
        ].join(",")})`;
      },

      _reset() {
        this._applyWorldFileTransform(this._worldFileLayerPoints());
      },

      _animateZoom(event) {
        this._applyWorldFileTransform(this._worldFileLayerPoints(event));
      }
    });

    function createWorldFileImageOverlay(url, options = {}) {
      const corners = getConfiguredWorldFileCornersLatLng();
      if (!corners) return null;
      const rasterSize = getWorldFileRasterSize();
      return new WorldFileImageOverlay(url, corners, {
        ...options,
        pixelWidth: rasterSize.width,
        pixelHeight: rasterSize.height
      });
    }

    function createHydraulicImageOverlay(url, options = {}, source = url) {
      if (url === PARCEL_BOUNDARY_PNG_URL && TOWN_CONFIG.parcels?.worldFileCornersWgs84) {
        const raster = TOWN_CONFIG.parcels.worldFileRasterSize;
        return new WorldFileImageOverlay(source, TOWN_CONFIG.parcels.worldFileCornersWgs84, {
          ...options,
          pixelWidth: raster?.width,
          pixelHeight: raster?.height
        });
      }
      return createWorldFileImageOverlay(source, options) || L.imageOverlay(source, floodLatLngBounds, options);
    }

    function getActiveFloodOverlayCoordinates() {
      const useWorldFile = currentFloodLayer?._worldFileAffine === true ||
        (!currentFloodLayer && floodOverlayGeometryMode === "world-file");
      if (useWorldFile) {
        const coordinates = getConfiguredWorldFileCoordinates();
        if (coordinates) return coordinates;
      }
      if (!floodLatLngBounds) return null;
      return [
        [floodLatLngBounds.getWest(), floodLatLngBounds.getNorth()],
        [floodLatLngBounds.getEast(), floodLatLngBounds.getNorth()],
        [floodLatLngBounds.getEast(), floodLatLngBounds.getSouth()],
        [floodLatLngBounds.getWest(), floodLatLngBounds.getSouth()]
      ];
    }

    async function ensureOverlayBounds(sampleOverlayUrl) {
      const configured = TOWN_CONFIG?.overlays?.boundsWgs84 || {};
      const south = Number(configured.south);
      const west = Number(configured.west);
      const north = Number(configured.north);
      const east = Number(configured.east);
      const hasConfiguredBounds = [south, west, north, east].every(Number.isFinite)
        && south < north
        && west < east;
      const worldFileCorners = getConfiguredWorldFileCornersLatLng();
      floodLatLngBounds = worldFileCorners
        ? L.latLngBounds(worldFileCorners)
        : hasConfiguredBounds
          ? L.latLngBounds([south, west], [north, east])
          : getBoundaryDrivenOverlayBounds();
      floodOverlayGeometryMode = worldFileCorners ? "world-file" : "axis-aligned";
      document.body.dataset.floodRasterGeometry = worldFileCorners
        ? "world-file-quadrilateral"
        : "axis-aligned";

      return {
        url: sampleOverlayUrl || null,
        mode: worldFileCorners ? "world-file-quadrilateral" : hasConfiguredBounds ? "configured-raster" : "boundary-fallback",
        bounds: floodLatLngBounds
      };
    }

    function getPrimaryMunicipalBoundaryRing() {
      return Array.isArray(municipalBoundaryRings) && municipalBoundaryRings.length ? municipalBoundaryRings[0] : FALLBACK_TOWN_MASK_RING;
    }

    function approximateRingArea(ring) {
      if (!Array.isArray(ring) || ring.length < 3) return 0;
      let area = 0;
      for (let i = 0; i < ring.length; i++) {
        const [lat1, lng1] = ring[i];
        const [lat2, lng2] = ring[(i + 1) % ring.length];
        area += (lng1 * lat2) - (lng2 * lat1);
      }
      return Math.abs(area / 2);
    }

    function webMercatorToWgs84(x, y) {
      const longitude = (Number(x) / 20037508.34) * 180;
      const mercatorLatitude = (Number(y) / 20037508.34) * 180;
      const latitude = (180 / Math.PI) * (2 * Math.atan(Math.exp(mercatorLatitude * Math.PI / 180)) - (Math.PI / 2));
      return [longitude, latitude];
    }

function normalizeBoundaryRingsFromArcGIS(rings, sourceWkid = 3857) {
      if (!Array.isArray(rings)) return [];
      const sourceCrs = Number(sourceWkid) === 4326 ? "EPSG:4326" : "EPSG:3857";

      return rings
        .map(ring => Array.isArray(ring) ? ring : [])
        .map(ring => ring
          .filter(coord => Array.isArray(coord) && coord.length >= 2)
          .map(([x, y]) => {
            const pair = sourceCrs === "EPSG:4326" ? [x, y] : webMercatorToWgs84(x, y);
            const [lng, lat] = pair;
            return [lat, lng];
          })
        )
        .map(ring => {
          if (ring.length > 1) {
            const first = ring[0];
            const last = ring[ring.length - 1];
            if (first[0] === last[0] && first[1] === last[1]) ring.pop();
          }
          return ring;
        })
        .filter(ring => ring.length >= 3)
        .sort((a, b) => approximateRingArea(b) - approximateRingArea(a));
    }

    function buildGeoJsonFeatureFromArcGIS(feature) {
      if (!feature?.geometry?.rings?.length) return null;
      const spatialReference = feature.geometry.spatialReference || {};
      const sourceWkid = Number(spatialReference.latestWkid || spatialReference.wkid || 3857);
      const rings = normalizeBoundaryRingsFromArcGIS(feature.geometry.rings, sourceWkid);
      if (!rings.length) return null;

      const coordinates = rings.length === 1
        ? [rings[0].map(([lat, lng]) => [lng, lat])]
        : rings.map(ring => [ring.map(([lat, lng]) => [lng, lat])]);

      return {
        type: "Feature",
        properties: feature.attributes || {},
        geometry: {
          type: rings.length === 1 ? "Polygon" : "MultiPolygon",
          coordinates
        }
      };
    }

    function latLngBoundsFromBoundsObject(bounds) {
      if (!bounds || typeof bounds !== "object") return null;
      const sw = bounds.southWest || bounds.sw || (Number.isFinite(Number(bounds.south)) && Number.isFinite(Number(bounds.west)) ? [bounds.south, bounds.west] : null);
      const ne = bounds.northEast || bounds.ne || (Number.isFinite(Number(bounds.north)) && Number.isFinite(Number(bounds.east)) ? [bounds.north, bounds.east] : null);
      if (!sw || !ne) return null;
      const parsed = L.latLngBounds(sw, ne);
      return parsed && parsed.isValid && parsed.isValid() ? parsed : null;
    }

    function ringFromLatLngBounds(bounds) {
      if (!bounds || !bounds.isValid || !bounds.isValid()) return [];
      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      return [
        [sw.lat, sw.lng],
        [ne.lat, sw.lng],
        [ne.lat, ne.lng],
        [sw.lat, ne.lng],
        [sw.lat, sw.lng]
      ];
    }

    function normalizeLatLngRing(ring) {
      if (!Array.isArray(ring)) return [];
      const normalized = ring
        .filter(point => Array.isArray(point) && point.length >= 2)
        .map(([lat, lng]) => [Number(lat), Number(lng)])
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
      if (normalized.length > 1) {
        const first = normalized[0];
        const last = normalized[normalized.length - 1];
        if (first[0] === last[0] && first[1] === last[1]) normalized.pop();
      }
      return normalized.length >= 3 ? normalized : [];
    }

    function normalizeRingsFromGeoJsonGeometry(geometry) {
      if (!geometry) return [];
      const rings = [];
      const addRing = ring => {
        const normalized = Array.isArray(ring)
          ? ring.map(coord => Array.isArray(coord) && coord.length >= 2 ? [Number(coord[1]), Number(coord[0])] : null).filter(Boolean)
          : [];
        const valid = normalizeLatLngRing(normalized);
        if (valid.length) rings.push(valid);
      };
      if (geometry.type === "Polygon") {
        (geometry.coordinates || []).forEach(addRing);
      } else if (geometry.type === "MultiPolygon") {
        (geometry.coordinates || []).forEach(poly => (poly || []).forEach(addRing));
      }
      return rings.sort((a, b) => approximateRingArea(b) - approximateRingArea(a));
    }

    function featureFromLatLngRings(rings, properties = {}) {
      const validRings = (rings || []).map(normalizeLatLngRing).filter(ring => ring.length >= 3);
      if (!validRings.length) return null;
      return {
        type: "Feature",
        properties,
        geometry: {
          type: validRings.length === 1 ? "Polygon" : "MultiPolygon",
          coordinates: validRings.length === 1
            ? [validRings[0].map(([lat, lng]) => [lng, lat])]
            : validRings.map(ring => [ring.map(([lat, lng]) => [lng, lat])])
        }
      };
    }

    function pickBoundaryFeatureFromGeoJson(data) {
      if (!data) return null;
      if (data.type === "Feature") return data;
      if (data.type === "FeatureCollection") {
        return (data.features || []).find(feature => {
          const type = feature?.geometry?.type;
          return type === "Polygon" || type === "MultiPolygon";
        }) || null;
      }
      if (data.type === "Polygon" || data.type === "MultiPolygon") {
        return { type: "Feature", properties: {}, geometry: data };
      }
      return null;
    }

    function seedMunicipalBoundary(data) {
      const feature = pickBoundaryFeatureFromGeoJson(data);
      const rings = normalizeRingsFromGeoJsonGeometry(feature?.geometry);
      if (!feature || !rings.length) return false;
      municipalBoundaryFeature = feature;
      municipalBoundaryRings = rings;
      FALLBACK_TOWN_MASK_RING = rings[0];
      FALLBACK_LATLNG_BOUNDS = latLngBoundsFromRing(rings[0]);
      return true;
    }

    async function fetchBunnyBoundaryFeature() {
      if (!MUNICIPAL_BOUNDARY_BUNNY_URL) return null;
      const response = await fetch(MUNICIPAL_BOUNDARY_BUNNY_URL, {
        cache: "no-store",
        headers: { "Accept": "application/geo+json, application/json" }
      });
      if (!response.ok) throw new Error(`Bunny boundary request failed: ${response.status}`);
      const data = await response.json();

      const geoJsonFeature = pickBoundaryFeatureFromGeoJson(data);
      if (geoJsonFeature) {
        const rings = normalizeRingsFromGeoJsonGeometry(geoJsonFeature.geometry);
        if (rings.length) {
          municipalBoundaryFeature = geoJsonFeature;
          municipalBoundaryRings = rings;
          FALLBACK_TOWN_MASK_RING = rings[0];
          FALLBACK_LATLNG_BOUNDS = latLngBoundsFromRing(rings[0]);
          return { feature: geoJsonFeature, rings };
        }
      }

      const rings = (data.rings || data.fallbackMaskRings || (data.fallbackMaskRing ? [data.fallbackMaskRing] : []))
        .map(normalizeLatLngRing)
        .filter(ring => ring.length >= 3)
        .sort((a, b) => approximateRingArea(b) - approximateRingArea(a));
      const bounds = latLngBoundsFromBoundsObject(data.bounds || data.fallbackLatLngBounds || data.latLngBounds);
      const finalRings = rings.length ? rings : (bounds ? [ringFromLatLngBounds(bounds)] : []);
      if (!finalRings.length) throw new Error("Bunny boundary file did not contain a usable GeoJSON polygon, rings, or bounds.");

      const feature = featureFromLatLngRings(finalRings, data.properties || {});
      FALLBACK_TOWN_MASK_RING = finalRings[0];
      FALLBACK_LATLNG_BOUNDS = bounds || latLngBoundsFromRing(finalRings[0]);
      return { feature, rings: finalRings };
    }

    async function fetchMunicipalBoundaryFeature() {
      try {
        const bunnyBoundary = await fetchBunnyBoundaryFeature();
        if (bunnyBoundary?.feature && bunnyBoundary?.rings?.length) return bunnyBoundary;
      } catch (err) {
        console.warn("Could not load municipal boundary from Bunny; trying ArcGIS query.", err);
      }

      for (const where of MUNICIPAL_BOUNDARY_QUERY_CANDIDATES) {
        const params = new URLSearchParams({
          f: "json",
          where,
          outFields: MUNICIPAL_BOUNDARY_OUTFIELDS,
          returnGeometry: "true",
          outSR: "3857",
          resultRecordCount: "1"
        });

        const response = await fetch(`${MUNICIPAL_BOUNDARY_QUERY_URL}?${params.toString()}`, {
          cache: "no-store",
          headers: { "Accept": "application/json" }
        });

        if (!response.ok) continue;
        const json = await response.json();
        const feature = Array.isArray(json?.features) ? json.features[0] : null;
        const geojsonFeature = buildGeoJsonFeatureFromArcGIS(feature);
        if (geojsonFeature) {
          return { feature: geojsonFeature, rings: normalizeBoundaryRingsFromArcGIS(feature.geometry.rings, Number(feature.geometry?.spatialReference?.latestWkid || feature.geometry?.spatialReference?.wkid || 3857)) };
        }
      }

      return null;
    }

    function makeBoundaryVector(style) {
      const boundaryStyle = {
        fill: false,
        fillOpacity: 0,
        stroke: true,
        ...style
      };

      if (["Polygon", "MultiPolygon"].includes(municipalBoundaryFeature?.geometry?.type)
        && hasValidExportBoundaryGeometry()) {
        return L.geoJSON(municipalBoundaryFeature, {
          pane: "boundaryPane",
          interactive: false,
          style: () => boundaryStyle
        });
      }

      const fallbackRing = normalizeLatLngRing(getPrimaryMunicipalBoundaryRing());
      // An extent is not a municipal boundary. Leave the outline absent until
      // real geometry is available rather than flashing a rectangular town.
      if (!fallbackRing || fallbackRing.length < 3) return null;
      return L.polygon(fallbackRing, {
        pane: "boundaryPane",
        interactive: false,
        smoothFactor: 0,
        ...boundaryStyle
      });
    }

    function createBoundaryMaskGeometry() {
      const outerWorldRing = [
        [85, -180],
        [85, 180],
        [-85, 180],
        [-85, -180]
      ];
      const innerRings = Array.isArray(municipalBoundaryRings) && municipalBoundaryRings.length
        ? municipalBoundaryRings
        : (FALLBACK_TOWN_MASK_RING.length ? [FALLBACK_TOWN_MASK_RING] : []);
      return [outerWorldRing, ...innerRings];
    }

    function updateBoundaryMaskLayer() {
      if (!map) return;

      if (cityBoundaryMask && map.hasLayer(cityBoundaryMask)) {
        map.removeLayer(cityBoundaryMask);
      }
      cityBoundaryMask = null;
      const geometry = createBoundaryMaskGeometry();
      // Never shade the whole world while the municipal cutout is missing.
      if (!hasValidExportBoundaryGeometry() || geometry.length < 2) return;

      cityBoundaryMask = L.polygon(geometry, {
        pane: "maskPane",
        interactive: false,
        smoothFactor: 0,
        stroke: false,
        fill: true,
        fillColor: "#d7d7d7",
        fillOpacity: 0.62,
        bubblingMouseEvents: false
      }).addTo(map);
    }

    function isTownBoundaryEnabled() {
      return true;
    }

    function applyTownBoundaryVisibility() {
      if (!map || !cityBoundaryOutline) {
        renderLegend();
        return;
      }

      const shouldShow = isTownBoundaryEnabled();
      const hasOutline = map.hasLayer(cityBoundaryOutline);

      if (shouldShow && !hasOutline) {
        cityBoundaryOutline.addTo(map);
      } else if (!shouldShow && hasOutline) {
        map.removeLayer(cityBoundaryOutline);
      }

      renderLegend();
    }

    function updateMunicipalBoundaryLayer() {
      if (!map) return;

      if (cityBoundaryOutline && map.hasLayer(cityBoundaryOutline)) {
        map.removeLayer(cityBoundaryOutline);
      }
      if (cityBoundaryMask && map.hasLayer(cityBoundaryMask)) {
        map.removeLayer(cityBoundaryMask);
        cityBoundaryMask = null;
      }
      if (cityBoundaryGuide && map.hasLayer(cityBoundaryGuide)) {
        map.removeLayer(cityBoundaryGuide);
        cityBoundaryGuide = null;
      }

      updateBoundaryMaskLayer();

      cityBoundaryOutline = makeBoundaryVector({
        color: getComputedStyle(document.documentElement).getPropertyValue("--boundary-color").trim() || "#000000",
        weight: 4.6,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round"
      });
      if (cityBoundaryOutline) cityBoundaryOutline.addTo(map);

      applyTownBoundaryVisibility();
      updateColorBasemapClip();
    }

    async function loadMunicipalBoundary() {
      // The bundled official polygon is ready before the map is constructed.
      // Reuse it without a second request or a visible remove/add cycle.
      if (municipalBoundaryFeature && hasValidExportBoundaryGeometry()) return;
      if (municipalBoundaryLoadPromise) return municipalBoundaryLoadPromise;
      municipalBoundaryLoadPromise = (async () => {
        try {
          const boundary = await fetchMunicipalBoundaryFeature();
          if (!boundary?.feature || !boundary?.rings?.length) {
            throw new Error("Municipal boundary query returned no geometry.");
          }
          if (!seedMunicipalBoundary(boundary.feature)) {
            throw new Error("Municipal boundary query returned invalid geometry.");
          }
        } catch (err) {
          console.warn("Municipal boundary unavailable; retaining any valid municipal geometry.", err);
        }
        updateMunicipalBoundaryLayer();
        // A preview may have created the export map before this request finished.
        // Replace its old outline/mask as soon as authoritative geometry arrives.
        if (exportMap && hasValidExportBoundaryGeometry()) updateExportBoundaryVisibility();
        syncLeftPanelLayout();
      })();
      try { return await municipalBoundaryLoadPromise; }
      finally { municipalBoundaryLoadPromise = null; }
    }

    function hasValidExportBoundaryGeometry() {
      return Array.isArray(municipalBoundaryRings) && municipalBoundaryRings.some(ring =>
        Array.isArray(ring) && ring.length >= 3 && ring.every(point =>
          Array.isArray(point) && point.length >= 2 && point.slice(0, 2).every(Number.isFinite)));
    }

    async function ensureExportMunicipalBoundary() {
      if (!hasValidExportBoundaryGeometry()) await loadMunicipalBoundary();
      throwIfExportCancelled();
      if (!hasValidExportBoundaryGeometry()) {
        throw new Error("The town boundary could not load. Please try the export again.");
      }
    }

    function updateColorBasemapClip() {
      if (!basemapColorLayer || typeof basemapColorLayer.getContainer !== "function") return;
      const container = basemapColorLayer.getContainer();
      if (!container) return;
      container.style.clipPath = "";
      container.style.webkitClipPath = "";
    }

    function syncLeftPanelLayout() {
      if(document.body.hasAttribute("data-floodmapper-unified")) return;
      const panel = document.getElementById("leftPanel");
      if (!panel) return;


      panel.classList.remove("needs-scroll");
      document.body.classList.remove(
        "observed-tight",
        "observed-ultra-tight",
        "observed-fit-tight",
        "observed-fit-ultra",
        "calendar-picker-open"
      );

      if (isCompactFloodmapperLayout()) {
        [
          "left", "right", "top", "bottom", "width", "min-width", "max-width",
          "height", "max-height", "overflow", "overflow-y", "overflow-x",
          "scrollbar-gutter", "gap", "padding", "transform", "transition",
          "animation", "display", "flex-direction", "grid-template-columns"
        ].forEach(prop => panel.style.removeProperty(prop));
        scheduleMapTitleFit();
        return;
      }

      // Desktop pane dimensions are available before first paint in controls.css.
      scheduleMapTitleFit();
    }

    function markInitialFloodFrameReady() {
      if (document.body.dataset.initialFloodFrame === "ready") return;
      document.body.dataset.initialFloodFrame = "ready";
      document.body.dataset.initialFloodFrameReadyAt = performance.now().toFixed(1);
    }

    function markInitialFloodFrameFailed() {
      if (document.body.dataset.initialFloodFrame === "ready") return;
      document.body.dataset.initialFloodFrame = "failed";
      document.body.dataset.initialFloodFrameReadyAt = performance.now().toFixed(1);
    }

    function activateDeferredMapLayers() {
      if (!map || deferredMapLayersStarted) return;
      deferredMapLayersStarted = true;
      document.body.dataset.deferredMapLayers = "active";
      document.body.dataset.deferredMapLayersStartedAt = performance.now().toFixed(1);
      roadsLayer = createRoadLabelLayer(ROAD_LABELS_URL, {
        attribution: "Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors",
        minZoom: 11,
        maxNativeZoom: 19,
        maxZoom: 20,
        subdomains: "abcd",
        crossOrigin: true,
        opacity: 0,
        updateWhenIdle: true,
        keepBuffer: 1,
        className: "roads-layer",
        pane: "roadsPane"
      });
      if (roadsLayer && !map.hasLayer(roadsLayer)) roadsLayer.addTo(map);
      updateRoadLayerAppearance();
      updateColorBasemapClip();
    }

    function fitInitialFloodView(bounds) {
      if (mapHasFit || !bounds) return;
      mapHasFit = true;
      let center, zoom;
      const fit = () => {
        const compact = isCompactFloodmapperLayout();
        const size = map.getSize();
        // Fit the boundary inside the usable map, clear of both sidebars,
        // the title and time readout. Short laptops dock the readout inline.
        const split = compact && getComputedStyle(document.body).getPropertyValue("--nww-side-reading").trim() === "1";
        const creditsBelow = split && size.x < 500 && size.y <= 300;
        const landscape = size.x >= 500 && size.y <= 560 && size.x > size.y;
        const top = compact ? (landscape ? 16 : 70) : (size.x <= 1180 ? 104 : 90);
        const bottom = compact ? Math.min(landscape ? 166 : 254, Math.max(16, size.y - top - 80))
          : (size.y <= 760 ? 140 : 196);
        // On the narrowest desktop layouts the zoom stack extends into
        // the space normally occupied by the north-east shoreline.
        const right = compact ? 16 : (size.x < 1024 ? 388 : 308);
        // At high page zoom the title and time share one side, with tools
        // and map credits on the other. Use the space between both columns.
        map.fitBounds(bounds, {
          paddingTopLeft: split ? [Math.min(188, size.x / 2 - 49), creditsBelow ? 2 : 10] : [compact ? 16 : 328, top],
          paddingBottomRight: split ? [Math.min(220, size.x / 2 - 12), creditsBelow ? size.y - 76 : 134] : [right, bottom],
          animate: false
        });
        center = map.getCenter();
        zoom = map.getZoom();
      };
      const refit = () => {
        // Rotation may round the old center by a pixel. Respect an intentional
        // pan, search, or zoom and relinquish the camera once it has moved.
        if (map.getZoom() !== zoom || map.project(center).distanceTo(map.project(map.getCenter())) > 1.5) {
          map.off("resize", refit);
          return;
        }
        fit();
      };
      fit();
      map.on("resize", refit);
    }

    // A 41% spread doubles the displayed scale. Use the same response for
    // touchscreen pinches, WebKit gestures and trackpad Ctrl+wheel events.
    const FLOOD_PINCH_RATE = 2;
    function bindFloodTrackpadPinch(element, enabled, start, change, end) {
      // Safari on macOS sends GestureEvents instead of Ctrl+wheel. On iOS
      // the same motion also produces touches, which own the gesture.
      let active = false, fingers = false;
      const finish = () => {
        if (!active) return;
        active = false;
        end();
      };
      const touches = event => {
        fingers = event.touches.length >= 2;
        if (fingers) finish();
      };
      const handle = event => {
        if (!enabled()) return;
        event.preventDefault();
        if (fingers) return;
        if (event.type === "gesturestart") {
          finish();
          active = true;
          start(event);
        } else if (active && event.type === "gesturechange") {
          if (Number.isFinite(event.scale) && event.scale > 0) change(FLOOD_PINCH_RATE * Math.log2(event.scale));
        } else finish();
      };
      const gestureEvents = ["gesturestart", "gesturechange", "gestureend"];
      const touchEvents = ["touchstart", "touchend", "touchcancel"];
      for (const type of gestureEvents) element.addEventListener(type, handle, {passive:false});
      for (const type of touchEvents) element.addEventListener(type, touches, {passive:true});
      window.addEventListener("blur", finish);
      return () => {
        for (const type of gestureEvents) element.removeEventListener(type, handle);
        for (const type of touchEvents) element.removeEventListener(type, touches);
        window.removeEventListener("blur", finish);
        finish();
      };
    }

    function installFloodMapZoom(view) {
      const surface = view.getContainer();
      let input, frame, timer;
      // Leaflet 1.9's animated setZoomAround drops successive inputs for
      // 250 ms. Use its continuous pinch path, with just one end event for
      // heavy parcel/label work and at most one camera update per frame.
      function render() {
        frame = 0;
        const {point, anchor, zoom} = input;
        const offset = point.subtract(view.getSize().divideBy(2));
        const center = view.unproject(view.project(anchor, zoom).subtract(offset), zoom);
        if (!input.moving) {
          input.moving = true;
          view._moveStart(true);
        }
        view._move(center, zoom, {pinch:true, round:false});
      }
      function finish() {
        clearTimeout(timer);
        if (frame) {
          cancelAnimationFrame(frame);
          render();
        }
        const moved = input?.moving;
        input = null;
        if (moved) view._moveEnd(true);
      }
      function begin(type, point) {
        finish();
        if (view._animatingZoom) view._onZoomTransitionEnd();
        view._stop();
        const zoom = view.getZoom();
        input = {type, point, anchor:view.containerPointToLatLng(point), zoom, start:zoom};
      }
      function update(zoom, point = input.point) {
        if (!Number.isFinite(zoom)) return;
        zoom = Math.min(view.getMaxZoom(), Math.max(view.getMinZoom(), zoom));
        if (Math.abs(zoom - input.start) < 1e-9) zoom = input.start;
        if (input.zoom === zoom && input.point.equals(point)) return;
        input.point = point;
        input.zoom = zoom;
        if (!frame) frame = requestAnimationFrame(render);
      }
      function wheel(event) {
        if (!event.deltaY || !Number.isFinite(event.deltaY)) return;
        L.DomEvent.stop(event);
        if (input && input.type !== "wheel") return;
        const point = view.mouseEventToContainerPoint(event);
        if (!input) begin("wheel", point);
        else if (!input.point.equals(point)) {
          input.anchor = view.containerPointToLatLng(point);
          input.point = point;
        }
        // Pixel deltas are already CSS pixels. Dividing by display density
        // again makes Retina trackpads much slower than other screens.
        const unit = event.deltaMode === 1 ? 1/3 : event.deltaMode === 2 ? 1 :
          event.ctrlKey ? FLOOD_PINCH_RATE / (100 * Math.LN2) : 1/100;
        const delta = Math.max(-1, Math.min(1, -event.deltaY * unit));
        update(input.zoom + delta);
        clearTimeout(timer);
        timer = setTimeout(finish, 100);
      }
      function pair(event) {
        const a = view.mouseEventToContainerPoint(event.touches[0]);
        const b = view.mouseEventToContainerPoint(event.touches[1]);
        return {point:a.add(b).divideBy(2), distance:a.distanceTo(b)};
      }
      function stopTouch() {
        L.DomEvent.off(document, "touchmove", moveTouch);
        L.DomEvent.off(document, "touchend touchcancel", stopTouch);
        if (input?.type === "touch") finish();
      }
      function moveTouch(event) {
        if (event.touches.length !== 2 || input?.type !== "touch") return stopTouch();
        L.DomEvent.preventDefault(event);
        const {point, distance} = pair(event);
        if (distance > 0) update(input.start + FLOOD_PINCH_RATE * Math.log2(distance / input.distance), point);
      }
      function startTouch(event) {
        if (event.touches.length !== 2) return stopTouch();
        const {point, distance} = pair(event);
        if (!distance) return;
        L.DomEvent.preventDefault(event);
        begin("touch", point);
        input.distance = distance;
        L.DomEvent.on(document, "touchmove", moveTouch);
        L.DomEvent.on(document, "touchend touchcancel", stopTouch);
      }
      // Keep Leaflet's enable/disable API for export-area drawing. No
      // prototype patches or handlers on hidden image-rendering maps.
      view.scrollWheelZoom.disable();
      view.addHandler("scrollWheelZoom", L.Handler.extend({
        addHooks() {
          L.DomEvent.on(surface, "wheel", wheel);
          this.unbind = bindFloodTrackpadPinch(surface, () => input?.type !== "touch", event => {
            const point = Number.isFinite(event.clientX) && Number.isFinite(event.clientY) ?
              view.mouseEventToContainerPoint(event) : view.getSize().divideBy(2);
            begin("gesture", point);
          }, delta => { if (input?.type === "gesture") update(input.start + delta); }, finish);
        },
        removeHooks() {
          L.DomEvent.off(surface, "wheel", wheel);
          this.unbind();
          if (input?.type === "wheel") finish();
        }
      }));
      view.touchZoom.disable();
      view.addHandler("touchZoom", L.Handler.extend({
        addHooks() {
          L.DomUtil.addClass(surface, "leaflet-touch-zoom");
          L.DomEvent.on(surface, "touchstart", startTouch);
          L.DomEvent.on(window, "blur", stopTouch);
        },
        removeHooks() {
          L.DomUtil.removeClass(surface, "leaflet-touch-zoom");
          L.DomEvent.off(surface, "touchstart", startTouch);
          L.DomEvent.off(window, "blur", stopTouch);
          stopTouch();
        }
      }));
      view.on("dragstart boxzoomstart", finish);
    }

    function installFloodGlZoom(scene) {
      const touch = scene.touchZoomRotate, scroll = scene.scrollZoom;
      touch?.setZoomRate?.(FLOOD_PINCH_RATE);
      touch?.setZoomThreshold?.(0.02);
      // MapLibre distinguishes trackpads from mouse wheels. Keep both
      // responsive even when it classifies a coarse trackpad as a wheel.
      const rate = ctrl => {
        const factor = ctrl ? 0.04 : 0.016;
        scroll.setZoomRate(factor);
        scroll.setWheelZoomRate(factor);
      };
      if (!scroll?.setZoomRate || !scroll.setWheelZoomRate || !scene.getCanvas) return;
      rate(false);
      scene.on("wheel", event => rate(event.originalEvent.ctrlKey));
      const canvas = scene.getCanvas();
      // A quick spread of less than 30px per finger also qualifies as
      // MapLibre's two-finger tap. Clear the pending tap only for a real
      // pinch before the container processes touchend and zooms back out.
      const resetTap = () => {
        if (!touch?.isActive() || !scene.doubleClickZoom?.isEnabled()) return;
        scene.doubleClickZoom.disable();
        scene.doubleClickZoom.enable();
      };
      canvas.addEventListener("touchend", resetTap, {passive:true});
      let startZoom, around, point;
      const unbind = bindFloodTrackpadPinch(canvas, () => scroll.isEnabled(), event => {
        const box = canvas.getBoundingClientRect();
        startZoom = scene.getZoom();
        point = Number.isFinite(event.clientX) && Number.isFinite(event.clientY) ?
          [event.clientX - box.left, event.clientY - box.top] : [box.width / 2, box.height / 2];
        around = scene.unproject(point);
      }, delta => {
        scene.zoomTo(startZoom + delta, {around, duration:0});
        // MapLibre zooms around a flat surface. On sloping terrain keep
        // the same ground location under the fingers as its height changes.
        if (!scene.getPitch() || !scene.getTerrain()) return;
        const target = scene.project(around);
        const dx = target.x - point[0], dy = target.y - point[1];
        if (Math.hypot(dx, dy) > 1) scene.panBy([dx, dy], {duration:0});
      }, () => {});
      scene.once("remove", () => {
        canvas.removeEventListener("touchend", resetTap);
        unbind();
      });
    }


    function ensureMap() {
      if (map) return;

      const startupPreview = document.getElementById("startupMapPreview");
      const retireStartupPreview = () => startupPreview?.remove();
      map = L.map("map", {
        zoomControl: false,
        minZoom: 11,
        maxZoom: 22,
        zoomSnap: 0.25,
        zoomDelta: 1,
        // Keep the two simple municipal paths in SVG. Dense property,
        // structure and road layers already opt into their own canvases.
        preferCanvas: false
      });

      installFloodMapZoom(map);
      map.attributionControl?.setPrefix(false);
      map.createPane("basemapGrayPane");
      map.createPane("basemapColorPane");
      map.createPane("satellitePane");
      map.createPane("boundaryPane");
      map.createPane("floodPane");
      map.createPane("parcelsPane");
      map.createPane("buildingsPane");
      map.createPane("structuresPane");
      map.createPane("roadsPane");
      map.createPane("maskPane");
      map.getPane("basemapGrayPane").style.zIndex = 180;
      map.getPane("basemapColorPane").style.zIndex = 190;
      map.getPane("satellitePane").style.zIndex = 200;
      map.getPane("boundaryPane").style.zIndex = 640;
      map.getPane("floodPane").style.zIndex = 500;
      map.getPane("parcelsPane").style.zIndex = 610;
      map.getPane("buildingsPane").style.zIndex = 620;
      map.getPane("structuresPane").style.zIndex = 625;
      map.getPane("roadsPane").style.zIndex = 710;
      map.getPane("maskPane").style.zIndex = 630;
      map.getPane("popupPane").style.zIndex = 800;

      basemapGrayLayer = null;
      const createRasterBasemap = () => L.tileLayer(FALLBACK_BASEMAP_URL, {
        attribution: "Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors",
        minZoom: 11,
        maxNativeZoom: 19,
        maxZoom: map.getMaxZoom(),
        crossOrigin: true,
        updateWhenIdle: true,
        keepBuffer: 1,
        className: "basemap-color-layer",
        pane: "basemapColorPane"
      });
      const vectorLayer = makeEsriBuildingBasemapLayer();
      basemapColorLayer = vectorLayer || createRasterBasemap();

      if (vectorLayer) {
        const switchToRaster = () => {
          vectorLayer.off("error load-error", switchToRaster);
          const wasActive = map.hasLayer(vectorLayer);
          if (wasActive) map.removeLayer(vectorLayer);
          basemapColorLayer = createRasterBasemap();
          if (startupPreview) basemapColorLayer.once("load", retireStartupPreview);
          if (wasActive) basemapColorLayer.addTo(map);
        };
        vectorLayer.on("error load-error", switchToRaster);
      }

      satelliteLayer = L.tileLayer(ESRI_WORLD_IMAGERY_URL, {
        attribution: "Tiles &copy; Esri",
        minZoom: 11,
        maxNativeZoom: 19,
        maxZoom: map.getMaxZoom(),
        crossOrigin: true,
        updateWhenIdle: true,
        keepBuffer: 1,
        pane: "satellitePane"
      });

      updateMunicipalBoundaryLayer();

      L.control.zoom({ position: "topright" }).addTo(map);
      map.on("zoomend moveend resize", () => {
        updateRoadLayerAppearance();
        updateColorBasemapClip();
      });
      map.on("zoomend", updateParcelBoundaryResolution);
      map.on("click", handleDepthQueryClick);
      updateRoadLayerAppearance();
      updateColorBasemapClip();

      const previewBounds = getBoundaryDrivenOverlayBounds(false);
      if (municipalBoundaryRings.length) fitInitialFloodView(getBoundaryDrivenOverlayBounds());
      else map.fitBounds(previewBounds, { padding: [20, 20], animate: false });
      basemapColorLayer.addTo(map);
      document.body.dataset.mapInitialized = "true";
      if (startupPreview) {
        const topLeft = map.latLngToContainerPoint(previewBounds.getNorthWest());
        const bottomRight = map.latLngToContainerPoint(previewBounds.getSouthEast());
        Object.assign(startupPreview.style, {
          left: `${topLeft.x}px`, top: `${topLeft.y}px`,
          width: `${bottomRight.x - topLeft.x}px`, height: `${bottomRight.y - topLeft.y}px`
        });
        const initialBasemap = basemapColorLayer;
        if (typeof initialBasemap._createMaplibreLayer === "function") {
          // Wait for painted vector tiles, not just the service metadata or flood layer.
          const onVectorReady = () => initialBasemap._maplibreGL?.getMaplibreMap()?.once("idle", retireStartupPreview);
          if (initialBasemap._maplibreGL) onVectorReady();
          else initialBasemap.once("ready", onVectorReady);
        } else {
          initialBasemap.once("load", retireStartupPreview);
        }
        map.once("movestart", retireStartupPreview);
      }
      requestAnimationFrame(() => {
        map.invalidateSize();
        updateColorBasemapClip();
      });
    }

    function setSatelliteEnabled(enabled) {
      const shouldEnable = Boolean(enabled);
      for (const [id, selected] of [["satelliteToggle", shouldEnable], ["streetMapBtn", !shouldEnable]]) {
        const button = document.getElementById(id);
        button?.classList.toggle("active", selected);
        button?.setAttribute("aria-pressed", String(selected));
      }
      document.getElementById("satelliteToggle")?.classList.toggle("on", shouldEnable);
      if (!map) ensureMap();
      if (shouldEnable) {
        if (satelliteLayer && !map.hasLayer(satelliteLayer)) satelliteLayer.addTo(map);
      } else if (satelliteLayer && map.hasLayer(satelliteLayer)) {
        map.removeLayer(satelliteLayer);
      }
      updateExportSatelliteLayer();
    }

    function parcelInfoInteractionEnabled() {
      return Boolean(
        document.getElementById("parcelsToggle")?.classList.contains("on") ||
        document.getElementById("buildingsToggle")?.classList.contains("on") ||
        document.getElementById("nsiStructuresToggle")?.classList.contains("on")
      );
    }

    function updateMapClickModeControl() {
      const control = document.getElementById("mapClickModeControl");
      const buildingButton = document.getElementById("mapClickBuildingBtn");
      const parcelButton = document.getElementById("mapClickParcelBtn");
      const depthButton = document.getElementById("mapClickDepthBtn");
      if (!control || !buildingButton || !parcelButton || !depthButton) return;
      control.hidden = !parcelInfoInteractionEnabled();
      const buildingsOn = document.getElementById("buildingsToggle")?.classList.contains("on");
      const structuresOn = document.getElementById("nsiStructuresToggle")?.classList.contains("on");
      buildingButton.hidden = !buildingsOn && !structuresOn;
      buildingButton.textContent = buildingsOn ? "Building Info" : "Structure Info";
      buildingButton.setAttribute("aria-label", buildingButton.textContent);
      parcelButton.hidden = !document.getElementById("parcelsToggle")?.classList.contains("on");
      for (const button of [buildingButton, parcelButton, depthButton]) {
        const active = button.dataset.mapClickMode === mapClickMode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      }
      if (!control.hidden) requestAnimationFrame(positionMapClickModeControl);
    }

    function positionMapClickModeControl() {
      const control = document.getElementById("mapClickModeControl");
      const title = document.getElementById("mapTitleBadge");
      if (!control || !title || control.hidden) return;
      const titleRect = title.getBoundingClientRect();
      if (!Number.isFinite(titleRect.bottom) || titleRect.height < 2) return;
      control.style.setProperty("--map-click-mode-top", `${Math.ceil(titleRect.bottom + 7)}px`);
      // The time label moves across the map above the slider. Anchor the
      // compact mode buttons to the title instead, including after rotation.
      const compact = isCompactFloodmapperLayout();
      const left = compact ? titleRect.left : (titleRect.left + titleRect.right) / 2;
      control.style.setProperty("--map-click-mode-left", `${left}px`);
      if (!compact) {
        control.style.setProperty("--map-click-mode-width", title.style.maxWidth || `${titleRect.width}px`);
      }
    }

    function setMapClickMode(mode, options = {}) {
      ++mapQueryGeneration;
      mapClickMode = mode === "building" || mode === "parcel" ? mode : "depth";
      updateMapClickModeControl();
      if (options.closePopup !== false && persistentFloodPopup && map?.hasLayer(persistentFloodPopup)) {
        map.removeLayer(persistentFloodPopup);
      }
    }

    function disableBuildingInfo() {
      if (persistentDepthQueryContext?.kind === "building" && map.hasLayer(persistentFloodPopup)) {
        map.removeLayer(persistentFloodPopup);
      }
      if (mapClickMode === "building" && !document.getElementById("nsiStructuresToggle")?.classList.contains("on")) {
        setMapClickMode(document.getElementById("parcelsToggle")?.classList.contains("on") ? "parcel" : "depth");
      } else updateMapClickModeControl();
    }

    async function setBuildingsEnabled(enabled, options = {}) {
      const shouldEnable = Boolean(enabled);
      const toggle = document.getElementById("buildingsToggle");
      if (toggle) {
        toggle.classList.toggle("on", shouldEnable);
        toggle.setAttribute("aria-checked", String(shouldEnable));
      }
      if (!map) ensureMap();
      if (!shouldEnable) {
        if (buildingsLayer && map.hasLayer(buildingsLayer)) map.removeLayer(buildingsLayer);
        updateExportBuildingsLayer();
        disableBuildingInfo();
        toast("");
        return;
      }

      if (!buildingsLayer) {
        buildingsLayer = makeEsriBuildingForegroundLayer("buildingsPane");
        if (!buildingsLayer) throw new Error("The exact building layer is unavailable in this browser.");
        const layer = buildingsLayer;
        const handleFailure = () => {
          layer.off("error load-error", handleFailure);
          if (buildingsLayer !== layer) return;
          if (map.hasLayer(layer)) {
            setBuildingsEnabled(false, { rollback: true }).catch(() => {});
            toast("The exact building layer could not be loaded.");
          }
          buildingsLayer = null;
        };
        layer.on("error load-error", handleFailure);
      }
      const layer = buildingsLayer;
      if (!map.hasLayer(layer)) layer.addTo(map);
      if (buildingsLayer !== layer) return;
      if (!options.preserveClickMode) setMapClickMode("building", { closePopup: false });
      updateExportBuildingsLayer();
      toast("");
      ensureParcelAssets().catch(error => console.warn("Building parcel matching will retry when requested.", error));
    }

    // Bake the label styling into canvas tiles so PNG/GIF captures preserve it.
    function hasRoadLabelRenderer() {
      return typeof window.ShorelyRoadLabels?.createLayer === "function"
        && hasEsriVectorRenderer();
    }

    // The live map keeps its soft gray style; exports can use stronger contrast.
    function createRoadLabelLayer(url, options) {
      if (!hasRoadLabelRenderer()) return null;
      return guardVectorZoom(window.ShorelyRoadLabels.createLayer({
        ...options,
        exportMode: Number(options?.minZoom) === 0,
        includeNames: Number(options?.minZoom) !== 0 || (TOWN_CONFIG.assets?.exportRoadFallback === true &&
          !window.NORTH_WILDWOOD_EXPORT_ROADS?.hasLocalNames?.())
      }));
    }

    function updateRoadLayerAppearance({ retry3dRoads: retryRoadLabels = false } = {}) {
      if (!map || !roadsLayer) return;

      const toggle = document.getElementById("roadsToggle");
      const roadsEnabled = !toggle || toggle.classList.contains("on");
      const zoom = map.getZoom() || 0;
      const showLabels = roadsEnabled && zoom >= ROAD_LABEL_ZOOM;

      roadsLayer.setOpacity(showLabels ? 0.98 : 0);

      const pane = map.getPane("roadsPane");
      if (pane) pane.classList.toggle("roads-dark", showLabels);

      // Only an explicit enable from the Road Names switch retries a failed renderer.
      if (retryRoadLabels && roadsEnabled && map.hasLayer(roadsLayer)) {
        roadsLayer.whenReady({ retry: true }).catch(() => {});
      }
    }

    function setDownloadStatus(message = "", isError = false) {
      const el = document.getElementById("downloadStatus");
      if (el) {
        el.textContent = message;
        el.classList.toggle("error", Boolean(isError));
      }
      if (exportInProgress || isExportProgressOpen()) {
        setExportProgress(message, null, isError);
      }
    }

    function isExportProgressOpen() {
      return document.getElementById("exportProgressOverlay")?.classList.contains("open") || false;
    }

    let exportProgressVisibilityVersion = 0;
    let exportProgressReturnFocus = null;

    function setExportProgressVisible(isVisible) {
      const overlay = document.getElementById("exportProgressOverlay");
      if (!overlay) return;
      const wasVisible = !overlay.hidden && overlay.classList.contains("open");
      exportProgressVisibilityVersion += 1;
      if (isVisible && !wasVisible && !overlay.contains(document.activeElement)) {
        exportProgressReturnFocus = document.activeElement;
      }
      overlay.hidden = !isVisible;
      overlay.classList.toggle("open", Boolean(isVisible));
      overlay.setAttribute("aria-busy", String(Boolean(isVisible && exportInProgress)));
      // Apply the shared modal isolation before assigning initial focus. The
      // settings dialog has just closed, so waiting for its observer would
      // leave a keyboard event free to activate a control behind this overlay.
      document.dispatchEvent?.(new CustomEvent("nww:modalchange"));
      if (isVisible) {
        document.getElementById("exportProgressCloseBtn")?.focus({ preventScroll: true });
      } else if (wasVisible) {
        const target = exportProgressReturnFocus;
        exportProgressReturnFocus = null;
        // A nested dialog may already have restored its own focus. Restore
        // our trigger only when focus was left inside the now-hidden overlay.
        if ((!document.activeElement || document.activeElement === document.body || overlay.contains(document.activeElement)) &&
            target?.isConnected && !target.closest("[hidden],[inert],[aria-hidden='true']") && target.getClientRects().length) {
          target.focus({ preventScroll: true });
        }
      }
    }

    function setExportProgress(message = "", percent = null, isError = false) {
      const messageEl = document.getElementById("exportProgressMessage");
      const fillEl = document.getElementById("exportProgressFill");
      const pctEl = document.getElementById("exportProgressPercent");
      if (messageEl) {
        messageEl.textContent = message || (isError ? "Export failed." : "Working...");
        messageEl.classList.toggle("error", Boolean(isError));
      }
      if (Number.isFinite(percent)) {
        const pct = Math.max(0, Math.min(100, Math.round(percent)));
        if (fillEl) fillEl.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
      }
    }

    function finishExportProgress(message = "", isError = false) {
      setExportProgress(message, isError ? null : 100, isError);
      const visibilityVersion = exportProgressVisibilityVersion;
      window.setTimeout(() => {
        if (!exportInProgress && visibilityVersion === exportProgressVisibilityVersion) setExportProgressVisible(false);
      }, isError ? 5200 : 1600);
    }

    function makeExportCancelledError() {
      const err = new Error("Export cancelled.");
      err.name = "AbortError";
      return err;
    }

    function isExportCancelledError(err) {
      const raw = String(err?.message || err || "");
      return err?.name === "AbortError" || /export (?:cancelled|canceled|aborted)|gif export was aborted/i.test(raw);
    }

    function throwIfExportCancelled() {
      if (exportCancelRequested) throw makeExportCancelledError();
    }

    function finishCancelledExportProgress(message = "Export cancelled.") {
      setExportProgress(message, null, false);
      const visibilityVersion = exportProgressVisibilityVersion;
      window.setTimeout(() => {
        if (!exportInProgress && visibilityVersion === exportProgressVisibilityVersion) setExportProgressVisible(false);
      }, 900);
    }

    function cancelCurrentExport() {
      if (!exportInProgress) {
        setExportProgressVisible(false);
        return;
      }
      exportCancelRequested = true;
      const closeBtn = document.getElementById("exportProgressCloseBtn");
      if (closeBtn) closeBtn.disabled = true;
      setExportProgress("Cancelling export...", null, false);
      cancelGifWorkerLoad();
      if (activeGifExport && typeof activeGifExport.abort === "function") {
        try { activeGifExport.abort(); } catch (_) {}
      }
    }

    function getExportBaseName(frameItems = []) {
      const mode = currentOverlayMode === "dynamic" ? "impact-thresholds" : "flood-depth";
      const firstItem = Array.isArray(frameItems) ? frameItems[0] : null;
      const view = firstItem?.mode === "observed"
        ? (firstItem.entry?.observedDate || "observed")
        : currentViewType === "forecast"
          ? "forecast"
          : currentViewType === "return-interval"
            ? `${currentReturnIntervalYears}-year-return-interval`
          : currentViewType === "observed-day"
            ? (selectedObservedDate || "observed")
            : "historic-crest";
      const aspect = getDownloadAspectValue().replace(":", "x");
      const interval = getDownloadIntervalValue();
      const townSlug = TOWN_CONFIG?.exportSlug || TOWN_CONFIG?.site?.slug || TOWN_CONFIG?.site?.name || "flood-map";
      return `${townSlug}-${view}-${mode}-${interval}-${aspect}`.replace(/[^a-z0-9\-]+/gi, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase();
    }

    function getSafeFrameStamp(entry, sequence) {
      const raw = String(entry?.displayTimeEST || entry?.timeEST || entry?.timeEst || entry?.timeUtc || `frame-${sequence + 1}`);
      return raw.replace(/[:\s]/g, "-").replace(/[^a-z0-9\-_]+/gi, "").toLowerCase();
    }

    function isDownloadModalOpen() {
      return document.getElementById("downloadModal")?.classList.contains("open") || false;
    }

    const observedArchiveDateBoundsCache = new WeakMap();

    function getObservedArchiveDateBounds() {
      const days = getObservedDays();
      if (!days.length) return null;
      const cached = observedArchiveDateBoundsCache.get(days);
      if (cached) return cached;

      // Calendar rows collapse readings into one per clock hour. Export can
      // select individual quarter-hour and six-minute readings, including
      // either occurrence of an hour on a fall-back day.
      function boundary(day, first) {
        let time = null;
        for (const entry of getObservedSourceHoursForDay(day, { includeNativeLive: true })) {
          if (!Number.isFinite(getStageValue(entry)) ||
              (entry.isDailyPeakOnly && entry.peakTimeKnown !== true) ||
              (entry.topTideDateOnly && entry.crestTimeKnown === false)) continue;
          const stamp = entryTimeMs(entry);
          if (Number.isFinite(stamp) && (time == null || (first ? stamp < time : stamp > time))) time = stamp;
        }
        if (time != null) return new Date(time);
        // A date index carries no clock-time limits until its shard arrives.
        return parseStoredLocalNyToDate(day.date + (first ? "T00:00" : "T23:59"));
      }

      const firstDate = boundary(days[0], true);
      const lastDate = boundary(days[days.length - 1], false);
      if (!firstDate || !lastDate) return null;
      const bounds = { firstDate, lastDate };
      observedArchiveDateBoundsCache.set(days, bounds);
      return bounds;
    }

    async function ensureExportArchiveAvailability() {
      if (currentDataMode === "return-interval") return;
      // Export has its own entry point: archive availability cannot depend on
      // whether the user has previously navigated to Past.
      const previousDays = getObservedDays();
      await warmBackgroundData();
      await ensureLewesArchiveIndex();
      if (!getObservedArchiveDateBounds()) {
        throw new Error("Historical export dates could not load. Please try again.");
      }
      if (getObservedDays() !== previousDays) clearExportAvailabilityCache();
    }

    function exportRangeNeedsObservedArchive(range) {
      if (!range || currentDataMode === "return-interval") return false;
      const startMs = Number.isFinite(range.startMs) ? range.startMs : range.startDate?.getTime();
      const endMs = Number.isFinite(range.endMs) ? range.endMs : range.endDate?.getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return true;
      // Past exports need to check for observations even within forecast coverage.
      if (currentDataMode === "observed" && startMs <= Date.now()) return true;
      const times = getForecastExportEntries()
        .filter(entry => Number.isFinite(getStageValue(entry)))
        .map(entryTimeMs)
        .filter(Number.isFinite);
      if (!times.length) return true;
      return startMs < Math.min(...times) || endMs > Math.max(...times);
    }

    function getForecastExportEntries() {
      const activeForecastHours = getActiveForecastHours();
      const source = activeForecastHours.length
        ? activeForecastHours
        : currentDataMode === "forecast"
          ? currentSeriesHours
          : [];
      return source.map(entry => ({
        ...entry,
        exportSourceMode: "forecast"
      }));
    }

    function getReturnIntervalExportEntries() {
      const source = Array.isArray(currentRawSeriesHours) && currentRawSeriesHours.length
        ? currentRawSeriesHours
        : currentSeriesHours;
      return source.map(entry => ({
        ...entry,
        exportSourceMode: "return-interval"
      }));
    }

    function getCurrentExportSourceMode() {
      if (currentDataMode === "observed") return "observed";
      if (currentDataMode === "return-interval") return "return-interval";
      return "forecast";
    }

    function getObservedRangeExportEntries(startDate, endDate, options = {}) {
      if (!startDate || !endDate) return [];

      const minMs = Math.min(startDate.getTime(), endDate.getTime()) - 2 * 60 * 60 * 1000;
      const maxMs = Math.max(startDate.getTime(), endDate.getTime()) + 2 * 60 * 60 * 1000;

      const startParts = getNyParts(new Date(minMs));
      const endParts = getNyParts(new Date(maxMs));
      if (!startParts || !endParts) return [];

      const startKey = `${startParts.year}-${startParts.month}-${startParts.day}`;
      const endKey = `${endParts.year}-${endParts.month}-${endParts.day}`;
      const candidates = [];

      getObservedDays().forEach(day => {
        const dateKey = String(day?.date || "");
        if (!dateKey || dateKey < startKey || dateKey > endKey) return;

        // An indexed peak with unknown time is eligible only if the range
        // covers all of the day's published quarter-hour slots.
        const includeIndexedPeak = options.includeIndexedPeak && day.liveBackfilled &&
          startDate <= parseStoredLocalNyToDate(dateKey + "T00:00") &&
          endDate >= parseStoredLocalNyToDate(dateKey + "T23:45");
        const hours = getObservedSourceHoursForDay(day, { ...options, includeIndexedPeak });
        hours.forEach((hour, idx) => {
          const t = entryTimeMs(hour);
          if (t == null || t < minMs || t > maxMs) return;
          candidates.push({
            ...hour,
            observedDate: day.date,
            classification: day.classification || "none",
            peakNAVD88: day.peakNAVD88,
            sourceHourIndex: idx,
            exportSourceMode: "observed"
          });
        });
      });

      return candidates
        .filter(entry => Number.isFinite(getStageValue(entry)))
        .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
    }

    function getDownloadSourceEntries(includeHistorical = false, startDate = null, endDate = null, options = {}) {
      if (currentDataMode === "return-interval") {
        const modeled = getReturnIntervalExportEntries();
        if (!startDate || !endDate) return modeled;
        const minMs = Math.min(startDate.getTime(), endDate.getTime());
        const maxMs = Math.max(startDate.getTime(), endDate.getTime());
        return modeled.filter(entry => {
          const time = entryTimeMs(entry);
          return Number.isFinite(time) && time >= minMs && time <= maxMs;
        });
      }

      if (!includeHistorical) {
        const sourceMode = getCurrentExportSourceMode();
        return currentSeriesHours.map(entry => ({ ...entry, exportSourceMode: sourceMode }));
      }

      if (startDate && endDate) {
        const combined = [
          ...getObservedRangeExportEntries(startDate, endDate, options),
          ...getForecastExportEntries().filter(entry => {
            const t = entryTimeMs(entry);
            if (t == null) return false;
            const minMs = Math.min(startDate.getTime(), endDate.getTime()) - 2 * 60 * 60 * 1000;
            const maxMs = Math.max(startDate.getTime(), endDate.getTime()) + 2 * 60 * 60 * 1000;
            return t >= minMs && t <= maxMs;
          })
        ].filter(entry => entryTimeMs(entry) != null);

        if (!combined.length) return [];

        const preferObserved = currentDataMode === "observed";
        if (preferObserved && options.keepOverlappingForecast) {
          // Keep forecast endpoints for quarter-hour interpolation across
          // forecast frames. The quarter-hour selection resolves the overlap.
          return combined.sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
        }

        const byInstant = new Map();
        combined.forEach(entry => {
          // A repeated fall-back wall time represents two different readings.
          // Valid observations are inserted before forecasts.
          const time = entryTimeMs(entry);
          if (!byInstant.has(time) || (!preferObserved && entry.exportSourceMode === "forecast")) {
            byInstant.set(time, entry);
          }
        });

        return Array.from(byInstant.values()).sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
      }

      return currentSeriesHours.map(entry => ({
        ...entry,
        exportSourceMode: getCurrentExportSourceMode()
      }));
    }

    function getDownloadCurrentEntry() {
      const entry = currentSeriesHours[currentHourIndex] || null;
      if (!entry) return null;
      return {
        ...entry,
        exportSourceMode: getCurrentExportSourceMode()
      };
    }

    function getDownloadFrameItemFromEntry(entry, sourceSeries = new Map()) {
      if (!entry) return null;
      const sourceMode = entry.exportSourceMode || currentDataMode;
      const dateStr = entry.observedDate || selectedObservedDate || "";
      if (sourceMode === "observed" && entry.isDailyPeakOnly && !entry.peakTimeKnown) {
        // Never splice an unknown-time peak into the midnight hydraulic history.
        return { mode: sourceMode, dateStr, index: 0, entry, series: [entry] };
      }
      const key = sourceMode === "observed" ? `observed:${dateStr}` : sourceMode;
      if (!sourceSeries.has(key)) {
        let series;
        if (sourceMode === "observed") {
          series = buildObservedCanonicalSeries(getObservedDayRecord(dateStr), dateStr);
        } else if (sourceMode === "return-interval") {
          series = annotateHydraulicSeries(currentRawSeriesHours);
        } else if (physicsForecastApplies()) {
          series = annotateHydraulicSeries(getActivePhysicsManifest().frames.map(physicsFrameToForecastEntry));
        } else {
          series = buildForecastCanonicalSeries(getActiveForecastHours());
        }
        sourceSeries.set(key, series);
      }
      let series = sourceSeries.get(key);
      let index = findClosestEntryIndex(series, entry);
      let canonical = series[index];
      if (!canonical || entryTimeMs(canonical) !== entryTimeMs(entry) ||
          Math.abs(getStageValue(canonical) - getStageValue(entry)) > 0.0001) {
        // Keep an off-grid measured peak at its actual time and water level.
        series = annotateHydraulicSeries([
          ...series.filter(row => entryTimeMs(row) !== entryTimeMs(entry)), entry
        ].sort((a, b) => entryTimeMs(a) - entryTimeMs(b)));
        index = findClosestEntryIndex(series, entry);
        canonical = series[index];
      }
      const resolvedEntry = { ...entry };
      for (const field of ["hydraulicPhase", "hydraulicPhaseCanonical", "hydraulicCrestIndex",
        "hydraulicCrestTimeUtc", "hydraulicCrestStageFt", "hydraulicElapsedMinutes"]) {
        resolvedEntry[field] = canonical?.[field];
      }
      // Export cadence and the visible timeline must never replace tide history.
      return {
        mode: sourceMode,
        ...(sourceMode === "observed" ? { dateStr } : {}),
        index,
        entry: resolvedEntry,
        series
      };
    }

    function getExportEditorPrefixFromCanonicalId(id) {
      if (id === "downloadStartInput") return "start";
      if (id === "downloadEndInput") return "end";
      return "";
    }

    function getExportDateEditorElements(prefix) {
      const cap = prefix === "end" ? "End" : "Start";
      return {
        canonical: document.getElementById(`download${cap}Input`),
        dateText: document.getElementById(`download${cap}DateText`),
        datePicker: document.getElementById(`download${cap}DatePicker`),
        timeSelect: document.getElementById(`download${cap}TimeSelect`)
      };
    }

    const EXPORT_DATE_MASK = "MM/DD/YYYY";
    const MODELED_EXPORT_DATE_PLACEHOLDER = "xx/xx/xxxx";
    const EXPORT_DATE_MASK_POSITIONS = [0, 1, 3, 4, 6, 7, 8, 9];

    function exportDateMaskPlaceholderAt(index) {
      if (index < 2) return "M";
      if (index < 5) return "D";
      return "Y";
    }

    function formatExportDateMask(value) {
      const raw = String(value || "").toUpperCase();
      if (raw.length === EXPORT_DATE_MASK.length && raw[2] === "/" && raw[5] === "/") {
        const chars = EXPORT_DATE_MASK.split("");
        EXPORT_DATE_MASK_POSITIONS.forEach(position => {
          if (/\d/.test(raw[position])) chars[position] = raw[position];
        });
        return chars.join("");
      }
      const digits = String(value || "").replace(/\D/g, "").slice(0, 8);
      const chars = EXPORT_DATE_MASK.split("");
      EXPORT_DATE_MASK_POSITIONS.forEach((position, index) => {
        chars[position] = digits[index] || exportDateMaskPlaceholderAt(position);
      });
      return chars.join("");
    }

    function normalizeExportDateMask(input) {
      if (!input) return EXPORT_DATE_MASK;
      const normalized = formatExportDateMask(input.value);
      if (input.value !== normalized) input.value = normalized;
      return normalized;
    }

    function getNextExportDateMaskPosition(index, direction = 1, includeCurrent = true) {
      let current = Number.isFinite(index) ? index : 0;
      if (!includeCurrent) current += direction;
      while (current >= 0 && current < EXPORT_DATE_MASK.length) {
        if (EXPORT_DATE_MASK_POSITIONS.includes(current)) return current;
        current += direction;
      }
      return direction > 0 ? EXPORT_DATE_MASK.length : 0;
    }

    function setExportDateMaskCaret(input, index) {
      if (!input) return;
      let position = Math.max(0, Math.min(EXPORT_DATE_MASK.length, Number(index) || 0));
      if (!EXPORT_DATE_MASK_POSITIONS.includes(position) && position < EXPORT_DATE_MASK.length) {
        position = getNextExportDateMaskPosition(position, 1, true);
      }
      // beforeinput/key deletion is prevented; commit the caret with the value
      // so a fast following key cannot land at the browser's reset-to-end caret.
      // A deferred write would also overwrite subsequent native arrow movement.
      try { input.setSelectionRange(position, position); } catch (e) {}
    }

    function clearExportDateMaskRange(chars, start, end) {
      EXPORT_DATE_MASK_POSITIONS.forEach(position => {
        if (position >= start && position < end) chars[position] = exportDateMaskPlaceholderAt(position);
      });
    }

    function insertExportDateMaskDigits(input, text) {
      normalizeExportDateMask(input);
      const digits = String(text || "").replace(/\D/g, "");
      if (!digits) return;
      const chars = input.value.split("");
      const start = input.selectionStart == null ? 0 : input.selectionStart;
      const end = input.selectionEnd == null ? start : input.selectionEnd;
      if (end > start) clearExportDateMaskRange(chars, start, end);
      let position = getNextExportDateMaskPosition(start, 1, true);
      for (const digit of digits) {
        if (position >= EXPORT_DATE_MASK.length) break;
        chars[position] = digit;
        position = getNextExportDateMaskPosition(position, 1, false);
      }
      input.value = chars.join("");
      setExportDateMaskCaret(input, position);
    }

    function deleteExportDateMaskDigits(input, backward) {
      normalizeExportDateMask(input);
      const chars = input.value.split("");
      const start = input.selectionStart == null ? 0 : input.selectionStart;
      const end = input.selectionEnd == null ? start : input.selectionEnd;
      let caret = start;
      if (end > start) {
        clearExportDateMaskRange(chars, start, end);
        caret = getNextExportDateMaskPosition(start, 1, true);
      } else if (backward) {
        if (start === 0) return;
        const target = getNextExportDateMaskPosition(start, -1, false);
        if (EXPORT_DATE_MASK_POSITIONS.includes(target)) {
          chars[target] = exportDateMaskPlaceholderAt(target);
          caret = target;
        }
      } else {
        const target = getNextExportDateMaskPosition(start, 1, true);
        if (EXPORT_DATE_MASK_POSITIONS.includes(target)) {
          chars[target] = exportDateMaskPlaceholderAt(target);
          caret = target;
        }
      }
      input.value = chars.join("");
      setExportDateMaskCaret(input, caret);
    }

    function parseExportDateText(value) {
      const raw = String(value || "").trim();
      if (!raw || /[MDY]/i.test(raw)) return null;
      let year;
      let month;
      let day;
      const digits = raw.replace(/\D/g, "");
      let match = raw.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
      if (match) {
        year = Number(match[1]);
        month = Number(match[2]);
        day = Number(match[3]);
      } else {
        match = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2}|\d{4})$/);
        if (match) {
          month = Number(match[1]);
          day = Number(match[2]);
          year = Number(match[3]);
          if (year < 100) year += 2000;
        } else if (/^\d{8}$/.test(digits)) {
          month = Number(digits.slice(0, 2));
          day = Number(digits.slice(2, 4));
          year = Number(digits.slice(4, 8));
        } else {
          return null;
        }
      }
      if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
      const test = new Date(Date.UTC(year, month - 1, day));
      if (test.getUTCFullYear() !== year || test.getUTCMonth() !== month - 1 || test.getUTCDate() !== day) return null;
      return {
        year,
        month,
        day,
        isoDate: `${year}-${pad2(month)}-${pad2(day)}`,
        displayDate: `${pad2(month)}/${pad2(day)}/${year}`
      };
    }

    function openExportDatePicker(prefix) {
      const elements = getExportDateEditorElements(prefix);
      const picker = elements.datePicker;
      if (!picker || picker.disabled) return;
      const parsed = parseExportDateText(elements.dateText?.value);
      const current = getRangeInputDate(elements.canonical?.id || "");
      const currentIso = current ? formatNyLocalIso(current).slice(0, 10) : "";
      picker.value = parsed?.isoDate || currentIso || picker.value || "";
      const rect = elements.dateText?.getBoundingClientRect?.();
      if (rect && rect.width && rect.height) {
        picker.style.left = `${Math.max(0, Math.round(rect.left))}px`;
        picker.style.top = `${Math.max(0, Math.round(rect.top))}px`;
        picker.style.width = `${Math.max(44, Math.round(rect.width))}px`;
        picker.style.height = `${Math.max(44, Math.round(rect.height))}px`;
      }
      try {
        if (typeof picker.showPicker === "function") {
          picker.showPicker();
          return;
        }
      } catch (e) {}
      try { picker.focus({ preventScroll: true }); } catch (e) { try { picker.focus(); } catch (ignore) {} }
      try { picker.click(); } catch (e) {}
    }

    function formatExportTimeLabel(value) {
      const match = String(value || "").match(/^(\d{2}):(\d{2})$/);
      if (!match) return value || "";
      const hour24 = Number(match[1]);
      const minute = Number(match[2]);
      const period = hour24 >= 12 ? "PM" : "AM";
      const hour12 = hour24 % 12 || 12;
      return `${pad2(hour12)}:${pad2(minute)} ${period}`;
    }

    function getExportTimeSelection(value) {
      const match = String(value || "").match(/^(\d{2}:\d{2})(?:\|(-?\d+))?$/);
      return match ? { time: match[1], instantMs: match[2] == null ? null : Number(match[2]) } : null;
    }

    function populateExportTimeSelect(select, selectedValue = "00:00", isoDate = "", selectedDate = null) {
      if (!select) return;
      const normalized = getExportTimeSelection(selectedValue)?.time || "00:00";
      const values = [];
      for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
        values.push(`${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`);
      }
      if (!values.includes(normalized)) values.push(normalized);
      values.sort();
      const modeled = currentDataMode === "return-interval" ? getReturnIntervalExportEntries() : null;
      const options = modeled ? modeled.flatMap(entry => {
        const instant = getEntryESTDate(entry);
        if (!instant) return [];
        return [{
          value: `${formatNyLocalIso(instant).slice(11)}|${instant.getTime()}`,
          label: formatReturnStormOffset(entry, { compact: true })
        }];
      }) : values.flatMap(time => {
        const label = formatExportTimeLabel(time);
        const candidates = isoDate ? getLocalNyDateCandidates(`${isoDate}T${time}`) : [];
        if (isoDate && !candidates.length) {
          return time === normalized ? [{ value: time, label: `${label} (unavailable)`, disabled: true }] : [];
        }
        if (candidates.length > 1) {
          return candidates.map((date, index) => ({ value: `${time}|${date.getTime()}`,
            label: `${label} ${getNyParts(date)?.timeZoneName || "ET"} (${index === 0 ? "first" : "second"})` }));
        }
        return [{ value: time, label }];
      });
      const markup = options.map(option => `<option value="${option.value}"${option.disabled ? " disabled" : ""}>${option.label}</option>`).join("");
      if (select.dataset.optionsMarkup !== markup) {
        select.innerHTML = markup;
        select.dataset.optionsMarkup = markup;
      }
      const exactValue = selectedDate ? `${normalized}|${selectedDate.getTime()}` : selectedValue;
      select.value = options.find(option => option.value === exactValue)?.value
        || options.find(option => option.value === normalized || option.value.startsWith(`${normalized}|`))?.value
        || options[0]?.value || "";
    }

    function syncExportDateTimeEditorFromCanonical(prefix, options = {}) {
      const elements = getExportDateEditorElements(prefix);
      if (!elements.canonical || !elements.dateText || !elements.timeSelect) return;
      const modeledDateLocked = currentDataMode === "return-interval";
      const cap = prefix === "end" ? "End" : "Start";
      const calendarButton = document.getElementById(`download${cap}CalendarBtn`);
      elements.dateText.readOnly = modeledDateLocked;
      elements.dateText.disabled = exportInProgress || modeledDateLocked;
      elements.dateText.classList.toggle("modeled-date-locked", modeledDateLocked);
      elements.dateText.setAttribute(
        "aria-label",
        modeledDateLocked
          ? "Modeled storm date is not applicable"
          : `Export ${prefix} date in month day year format`
      );
      if (calendarButton) {
        calendarButton.hidden = modeledDateLocked;
        calendarButton.disabled = exportInProgress || modeledDateLocked;
      }
      if (elements.datePicker) elements.datePicker.disabled = exportInProgress || modeledDateLocked;
      // Availability/summary refreshes are passive. Do not replace a partial
      // date or its caret while the user owns this editor; explicit date picks
      // and resets still synchronize through the default authoritative path.
      if (options.preserveActiveEdit && !modeledDateLocked && document.activeElement === elements.dateText) return;
      if (!modeledDateLocked && (elements.canonical.dataset.invalidDate === "1" ||
          elements.canonical.dataset.invalidLocalTime === "1")) return;
      const value = elements.canonical.value || "";
      const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
      if (!match) {
        elements.dateText.value = modeledDateLocked ? MODELED_EXPORT_DATE_PLACEHOLDER : EXPORT_DATE_MASK;
        if (elements.datePicker) elements.datePicker.value = "";
        populateExportTimeSelect(elements.timeSelect, "00:00");
        return;
      }
      const isoDate = `${match[1]}-${match[2]}-${match[3]}`;
      const timeValue = `${match[4]}:${match[5]}`;
      elements.dateText.value = modeledDateLocked
        ? MODELED_EXPORT_DATE_PLACEHOLDER
        : `${match[2]}/${match[3]}/${match[1]}`;
      elements.dateText.classList.remove("is-invalid");
      elements.dateText.removeAttribute("aria-invalid");
      if (elements.datePicker) elements.datePicker.value = isoDate;
      const selectedDate = elements.canonical.dataset.timeUtc ? new Date(elements.canonical.dataset.timeUtc) : null;
      populateExportTimeSelect(elements.timeSelect, timeValue, isoDate, selectedDate);
    }

    function commitExportDateTimeEditor(prefix, options = {}) {
      const elements = getExportDateEditorElements(prefix);
      if (!elements.canonical || !elements.dateText || !elements.timeSelect) return false;
      if (currentDataMode === "return-interval") {
        const instant = getExportTimeSelection(elements.timeSelect.value)?.instantMs;
        if (!Number.isFinite(instant)) return false;
        const date = new Date(instant);
        if (elements.canonical.dataset.timeUtc !== date.toISOString()) setRangeInputDate(elements.canonical.id, date);
        if (options.markEdited) elements.canonical.dataset.userEdited = "1";
        return true;
      }
      const invalidate = (missingHour = false) => {
        // Clear both stored timestamps. Keep the visible draft and block
        // passive range seeding until the user corrects or resets it.
        const input = elements.canonical;
        input.value = "";
        delete input.dataset.timeUtc;
        input.dataset.invalidDate = "1";
        if (missingHour) input.dataset.invalidLocalTime = "1";
        else delete input.dataset.invalidLocalTime;
        input.dataset.userEdited = "1";
        elements.dateText.classList.add("is-invalid");
        elements.dateText.setAttribute("aria-invalid", "true");
      };
      const parsed = parseExportDateText(elements.dateText.value);
      if (!parsed) {
        invalidate();
        if (options.showError) setDownloadStatus("Enter a valid date in MM/DD/YYYY format.", true);
        return false;
      }
      const timeSelection = getExportTimeSelection(elements.timeSelect.value);
      const timeValue = timeSelection?.time || "00:00";
      const localValue = `${parsed.isoDate}T${timeValue}`;
      const candidates = getLocalNyDateCandidates(localValue);
      if (!candidates.length) {
        invalidate(true);
        populateExportTimeSelect(elements.timeSelect, timeValue, parsed.isoDate);
        if (options.showError) setDownloadStatus("That time does not occur in New York on this date. Choose another time.", true);
        return false;
      }
      const selectedDate = candidates.find(date => date.getTime() === timeSelection?.instantMs) || candidates[0];
      elements.canonical.value = localValue;
      elements.canonical.dataset.timeUtc = selectedDate.toISOString();
      delete elements.canonical.dataset.invalidDate;
      delete elements.canonical.dataset.invalidLocalTime;
      if (options.markEdited) elements.canonical.dataset.userEdited = "1";
      if (options.normalize !== false) elements.dateText.value = parsed.displayDate;
      elements.dateText.classList.remove("is-invalid");
      elements.dateText.removeAttribute("aria-invalid");
      if (elements.datePicker) elements.datePicker.value = parsed.isoDate;
      populateExportTimeSelect(elements.timeSelect, timeValue, parsed.isoDate, selectedDate);
      return true;
    }

    function commitAllExportDateTimeEditors(showError = false) {
      const startOk = commitExportDateTimeEditor("start", { showError, normalize: true });
      const endOk = commitExportDateTimeEditor("end", { showError, normalize: true });
      return startOk && endOk;
    }

    function getRangeInputDate(id) {
      const input = document.getElementById(id);
      const value = input?.value || "";
      if (!value || input.dataset.invalidDate === "1" || input.dataset.invalidLocalTime === "1") return null;
      const candidates = getLocalNyDateCandidates(value);
      const selectedMs = Date.parse(input.dataset.timeUtc || "");
      return candidates.find(date => date.getTime() === selectedMs) || candidates[0] || null;
    }

    function setRangeInputDate(id, date) {
      const input = document.getElementById(id);
      if (!input) return;
      input.value = date ? formatNyLocalIso(date) : "";
      if (date) input.dataset.timeUtc = date.toISOString();
      else delete input.dataset.timeUtc;
      delete input.dataset.invalidDate;
      delete input.dataset.invalidLocalTime;
      const prefix = getExportEditorPrefixFromCanonicalId(id);
      if (prefix) syncExportDateTimeEditorFromCanonical(prefix);
    }

    function getDownloadScopeValue() {
      const hiddenScope = document.getElementById("downloadScopeSelect");
      const activeScopeButton = document.querySelector("#downloadScopeControl button[data-scope].active");
      const raw = hiddenScope?.value || activeScopeButton?.dataset?.scope || "range";
      const normalized = raw === "current" ? "current" : "range";
      if (hiddenScope && hiddenScope.value !== normalized) hiddenScope.value = normalized;
      return normalized;
    }

    function getDownloadFormatValue() {
      const hiddenFormat = document.getElementById("downloadFormatSelect");
      const activeFormatButton = document.querySelector("#downloadFormatControl button[data-format].active");
      const raw = hiddenFormat?.value || activeFormatButton?.dataset?.format || "gif";
      const normalized = raw === "png" ? "png" : "gif";
      if (hiddenFormat && hiddenFormat.value !== normalized) hiddenFormat.value = normalized;
      return normalized;
    }

    function getDownloadIntervalValue() {
      const hiddenInterval = document.getElementById("downloadIntervalSelect");
      const activeIntervalButton = document.querySelector("#downloadIntervalControl button[data-export-interval].active");
      const raw = hiddenInterval?.value || activeIntervalButton?.dataset?.exportInterval || "hourly";
      const normalized = EXPORT_INTERVALS[raw] ? raw : "hourly";
      if (hiddenInterval && hiddenInterval.value !== normalized) hiddenInterval.value = normalized;
      return normalized;
    }

    function getDownloadIntervalConfig() {
      return EXPORT_INTERVALS[getDownloadIntervalValue()] || EXPORT_INTERVALS.hourly;
    }

    function getDownloadFrameLimit() {
      return getDownloadIntervalConfig().frameLimit;
    }

    function getDownloadSpeedValue() {
      const hiddenSpeed = document.getElementById("downloadSpeedSelect");
      const activeSpeedButton = document.querySelector("#downloadSpeedControl button[data-speed].active");
      const raw = hiddenSpeed?.value || activeSpeedButton?.dataset?.speed || "normal";
      const normalized = EXPORT_GIF_SPEEDS[raw] ? raw : "normal";
      if (hiddenSpeed && hiddenSpeed.value !== normalized) hiddenSpeed.value = normalized;
      return normalized;
    }

    function getGifFrameDelayMs() {
      return EXPORT_GIF_SPEEDS[getDownloadSpeedValue()]?.delayMs || 1000;
    }

    function getDownloadAspectValue() {
      const hiddenAspect = document.getElementById("downloadAspectSelect");
      const activeAspectButton = document.querySelector("#downloadAspectControl button[data-aspect].active");
      const raw = hiddenAspect?.value || activeAspectButton?.dataset?.aspect || "viewport";
      const normalized = Object.hasOwn(EXPORT_GIF_ASPECTS, raw) ? raw : "viewport";
      if (hiddenAspect && hiddenAspect.value !== normalized) hiddenAspect.value = normalized;
      return normalized;
    }

    function getDownloadExtentValue() {
      const hiddenExtent = document.getElementById("downloadExtentSelect");
      const activeExtentButton = document.querySelector("#downloadExtentControl button[data-extent].active");
      const raw = hiddenExtent?.value || activeExtentButton?.dataset?.extent || "current";
      const normalized = raw === "town" ? "town" : "current";
      if (hiddenExtent && hiddenExtent.value !== normalized) hiddenExtent.value = normalized;
      return normalized;
    }

    function getCurrentForecastExportRange() {
      const entries = getForecastExportEntriesLimited()
        .filter(entry => entryTimeMs(entry) != null)
        .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
      if (!entries.length) return null;
      const firstDate = getEntryESTDate(entries[0]);
      const lastDate = getEntryESTDate(entries[entries.length - 1]);
      if (!firstDate || !lastDate) return null;
      const cappedLast = new Date(Math.min(lastDate.getTime(), firstDate.getTime() + EXPORT_RANGE_MAX_MS));
      return { firstDate, lastDate: cappedLast };
    }

    function getCurrentSelectionExportRange() {
      if (currentDataMode === "return-interval") {
        const entries = getReturnIntervalExportEntries()
          .filter(entry => entryTimeMs(entry) != null)
          .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
        const firstDate = entries.length ? getEntryESTDate(entries[0]) : null;
        const lastDate = entries.length ? getEntryESTDate(entries[entries.length - 1]) : null;
        return firstDate && lastDate ? { firstDate, lastDate } : null;
      }
      const currentDate = getEntryESTDate(getDownloadCurrentEntry());
      if (!currentDate) return getCurrentForecastExportRange();

      const currentMs = currentDate.getTime();
      const maxEndMs = currentMs + EXPORT_RANGE_MAX_MS;
      const remainingDates = currentSeriesHours
        .map(entry => getEntryESTDate(entry))
        .filter(date => {
          const timeMs = date?.getTime();
          return Number.isFinite(timeMs) && timeMs >= currentMs && timeMs <= maxEndMs;
        })
        .sort((a, b) => a.getTime() - b.getTime());
      const lastDate = remainingDates.length
        ? remainingDates[remainingDates.length - 1]
        : currentDate;

      return { firstDate: currentDate, lastDate };
    }

    function seedDownloadRangeToCurrentSelection(force = false) {
      const startEl = document.getElementById("downloadStartInput");
      const endEl = document.getElementById("downloadEndInput");
      if (!startEl || !endEl) return false;

      const selectedRange = getCurrentSelectionExportRange();
      if (!selectedRange) return false;

      if (force) {
        delete startEl.dataset.userEdited;
        delete endEl.dataset.userEdited;
      }

      const activeEditor = document.activeElement;
      const editingStart = activeEditor && activeEditor === document.getElementById("downloadStartDateText");
      const editingEnd = activeEditor && activeEditor === document.getElementById("downloadEndDateText");
      if (force || (!editingStart && startEl.dataset.invalidDate !== "1" &&
          (!startEl.value || startEl.dataset.userEdited !== "1"))) {
        setRangeInputDate("downloadStartInput", selectedRange.firstDate);
      }
      if (force || (!editingEnd && endEl.dataset.invalidDate !== "1" &&
          (!endEl.value || endEl.dataset.userEdited !== "1"))) {
        const endDate = getDownloadFormatValue() === "png"
          ? (getRangeInputDate("downloadStartInput") || selectedRange.firstDate)
          : selectedRange.lastDate;
        setRangeInputDate("downloadEndInput", endDate);
      }
      return true;
    }

    // Freeze the visible geographic area once for the entire export job.
    let exportViewportBounds = null;

    function getActiveMapBounds() {
      const activeMap = window.NORTH_WILDWOOD_3D?.getMap?.();
      const bounds = document.body.classList.contains("map-3d-ready") && activeMap
        ? activeMap.getBounds() : map?.getBounds();
      if (!bounds) return null;
      const south = bounds.getSouth(), north = bounds.getNorth();
      const west = bounds.getWest(), east = bounds.getEast();
      if (![south, north, west, east].every(Number.isFinite) || north <= south || east <= west) return null;
      return L.latLngBounds([[south, west], [north, east]]);
    }

    // Geometry is shared by DOM captures and the fast GIF compositor. The
    // footer owns real canvas space; no title, key or logo covers the map.
    function getExportFooterLayout(width, height) {
      const w = Math.max(2, Math.round(width));
      const h = Math.max(2, Math.round(height));
      const unit = Math.max(0.125, Math.min(w / 1200, h / 900));
      const stacked = w < h * 1.1;
      const footerHeight = Math.max(1, Math.round(Math.min(h * 0.4, (stacked ? 270 : 194) * unit)));
      const mapHeight = h - footerHeight;
      const pad = Math.round(24 * unit);
      const gap = Math.round(16 * unit);
      const brandWidth = Math.round(240 * unit);
      const timestampWidth = stacked ? w - pad * 2 - brandWidth - gap : Math.round(w * 0.48) - pad - gap;
      const rightX = Math.round(w * 0.48);
      return {
        width: w, height: h, unit, stacked, footerHeight,
        map: { x: 0, y: 0, width: w, height: mapHeight },
        timestamp: { x: pad, y: mapHeight + Math.round(16 * unit), width: timestampWidth, height: Math.round(128 * unit) },
        legend: stacked
          ? { x: pad, y: mapHeight + Math.round(156 * unit), width: w - pad * 2, height: Math.round(90 * unit) }
          : { x: rightX, y: mapHeight + Math.round(16 * unit), width: w - rightX - pad, height: Math.round(90 * unit) },
        branding: stacked
          ? { x: w - pad - brandWidth, y: mapHeight + Math.round(22 * unit), width: brandWidth, height: Math.round(80 * unit) }
          : { x: rightX, y: mapHeight + Math.round(108 * unit), width: w - rightX - pad, height: Math.round(58 * unit) },
        attribution: { x: pad, y: h - Math.round(18 * unit), size: Math.max(3, Math.round(11 * unit)) }
      };
    }

    function getExportViewportConfigForRatio(ratio, longEdge) {
      const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9;
      let width = longEdge * Math.min(1, safeRatio);
      const mapHeight = longEdge / Math.max(1, safeRatio);
      let height = mapHeight;
      // Preserve the geographic map ratio with the footer outside that area.
      for (let i = 0; i < 16; i++) height = mapHeight + getExportFooterLayout(width, height).footerHeight;
      const scale = Math.min(1, longEdge / Math.max(width, height));
      width = Math.max(2, Math.round(width * scale));
      height = Math.max(2, Math.round(height * scale));
      return { value: "viewport", width, height, label: "Map view", resolutionLabel: `${width} × ${height}` };
    }

    function getExportViewportLongEdge() {
      return getDownloadFormatValue() === "png" ? 2160 : 1800;
    }

    function getExportViewportAspect() {
      const bounds = exportViewportBounds || getActiveMapBounds();
      const nw = bounds && L.CRS.EPSG3857.latLngToPoint(bounds.getNorthWest(), 0);
      const se = bounds && L.CRS.EPSG3857.latLngToPoint(bounds.getSouthEast(), 0);
      const ratio = nw && se ? (se.x - nw.x) / (se.y - nw.y) : 16 / 9;
      return getExportViewportConfigForRatio(ratio, getExportViewportLongEdge());
    }

    function fitExportMapToSelectedExtent(mapInstance, renderConfig = null) {
      if (!mapInstance) return;
      const mode = getDownloadExtentValue();

      if (mode === "town") {
        const townBounds = getBoundaryDrivenOverlayBounds();
        if (townBounds && (!townBounds.isValid || townBounds.isValid())) {
          const aspect = renderConfig || getExportAspectConfig();
          const sidePadding = Math.round(Math.min(64, aspect.width * 0.025));
          const topPadding = sidePadding;
          mapInstance.fitBounds(townBounds, {
            paddingTopLeft: [sidePadding, topPadding],
            paddingBottomRight: [sidePadding, sidePadding],
            animate: false
          });
          return;
        }
      }

      if (mode === "current") {
        const visibleBounds = exportViewportBounds || getActiveMapBounds();
        if (!visibleBounds) throw new Error("The current map view is not ready. Please try again.");
        // Fractional zoom preserves the selected area at any output resolution.
        // A chosen social aspect crops around its center instead of zooming out.
        mapInstance.options.zoomSnap = 0;
        const zoom = mapInstance.getBoundsZoom(visibleBounds, true);
        const nw = mapInstance.project(visibleBounds.getNorthWest(), zoom);
        const se = mapInstance.project(visibleBounds.getSouthEast(), zoom);
        const center = mapInstance.unproject(nw.add(se).divideBy(2), zoom);
        mapInstance.setView(center, zoom, { animate: false });
        return;
      }

      let bounds = null;
      if (mode === "simulation" && floodLatLngBounds) {
        bounds = floodLatLngBounds;
      } else if (map) {
        bounds = getActiveMapBounds();
      }

      if ((!bounds || !bounds.isValid || !bounds.isValid()) && floodLatLngBounds) {
        bounds = floodLatLngBounds;
      }

      if (bounds && (!bounds.isValid || bounds.isValid())) {
        mapInstance.fitBounds(bounds, { padding: [0, 0], animate: false });
      } else if (map) {
        mapInstance.setView(map.getCenter(), map.getZoom(), { animate: false });
      }
    }


    function getExportAspectConfig(aspect = null) {
      const selected = aspect || getDownloadAspectValue();
      if (!Object.hasOwn(EXPORT_GIF_ASPECTS, selected)) return getExportViewportAspect();
      const base = EXPORT_GIF_ASPECTS[selected];
      if (getDownloadFormatValue() !== "png") {
        return { ...base, resolutionLabel: `${base.width} × ${base.height}` };
      }
      return {
        ...base,
        width: base.pngWidth || base.width,
        height: base.pngHeight || base.height,
        resolutionLabel: `${base.pngWidth || base.width} × ${base.pngHeight || base.height}`
      };
    }

    function applyExportStageAspect(aspect = null, renderConfig = null) {
      const config = renderConfig || getExportAspectConfig(aspect);
      const layout = getExportFooterLayout(config.width, config.height);
      const stageHost = document.getElementById("exportStage");
      const stageFrame = document.getElementById("exportStageFrame");
      [stageHost, stageFrame].filter(Boolean).forEach(element => {
        element.style.width = `${config.width}px`;
        element.style.height = `${config.height}px`;
      });
      if (stageFrame) {
        stageFrame.dataset.exportAspect = config.value;
        stageFrame.dataset.exportCompact = String(config.width < 1000);
        stageFrame.style.setProperty("--export-footer-gap", `${Math.round(12 * layout.unit)}px`);
        stageFrame.style.setProperty("--export-key-gap", `${Math.max(1, Math.round(5 * layout.unit))}px`);
        stageFrame.style.setProperty("--export-key-title", `${Math.round(26 * layout.unit)}px`);
        stageFrame.style.setProperty("--export-key-label", `${Math.round(22 * layout.unit)}px`);
        stageFrame.style.setProperty("--export-key-bar", `${Math.round(20 * layout.unit)}px`);
      }
      const mapElement = document.getElementById("exportMap");
      if (mapElement) mapElement.style.setProperty("height", `${layout.map.height}px`, "important");
      const footer = document.getElementById("exportFooter");
      if (footer) footer.style.height = `${layout.footerHeight}px`;
      [["exportTimestampLabel", layout.timestamp], ["exportLegendDock", layout.legend], ["exportLogoStrip", layout.branding]].forEach(([id, box]) => {
        const element = document.getElementById(id);
        if (!element) return;
        for (const [key, value] of Object.entries({ left: box.x, top: box.y - layout.map.height, width: box.width, height: box.height })) {
          element.style.setProperty(key, `${value}px`, "important");
        }
      });
      const attribution = document.getElementById("exportMapAttribution");
      if (attribution) {
        attribution.style.padding = `0 ${layout.attribution.x}px`;
        attribution.style.fontSize = `${layout.attribution.size}px`;
        attribution.style.lineHeight = `${Math.round(16 * layout.unit)}px`;
      }
      if (exportMap) exportMap.invalidateSize(false);
      return config;
    }


    function syncDownloadArchivePickerBounds() {
      const bounds = getDownloadArchiveBounds();
      const startPicker = document.getElementById("downloadStartDatePicker");
      const endPicker = document.getElementById("downloadEndDatePicker");
      if (bounds?.firstDate && bounds?.lastDate) {
        const minValue = formatNyLocalIso(bounds.firstDate).slice(0, 10);
        const maxValue = formatNyLocalIso(bounds.lastDate).slice(0, 10);
        [startPicker, endPicker].forEach(picker => {
          if (!picker) return;
          picker.min = minValue;
          picker.max = maxValue;
        });
      } else {
        [startPicker, endPicker].forEach(picker => {
          picker?.removeAttribute("min");
          picker?.removeAttribute("max");
        });
      }
    }

function syncDownloadRangeInputs(force = false) {
      const wrap = document.getElementById("downloadRangeFields");
      const startEl = document.getElementById("downloadStartInput");
      const endEl = document.getElementById("downloadEndInput");
      if (!startEl || !endEl) return;

      if (wrap) wrap.hidden = false;
      if (force) {
        delete startEl.dataset.userEdited;
        delete endEl.dataset.userEdited;
      }
      syncDownloadArchivePickerBounds();

      const seededSelection = seedDownloadRangeToCurrentSelection(force);
      if (!seededSelection && (!startEl.value || !endEl.value)) {
        const currentDate = getEntryESTDate(getDownloadCurrentEntry());
        if (currentDate) {
          if (!startEl.value && (force || startEl.dataset.invalidDate !== "1")) setRangeInputDate("downloadStartInput", currentDate);
          if (!endEl.value && (force || endEl.dataset.invalidDate !== "1")) setRangeInputDate("downloadEndInput", currentDate);
        }
      }

      syncExportDateTimeEditorFromCanonical("start", { preserveActiveEdit: !force });
      syncExportDateTimeEditorFromCanonical("end", { preserveActiveEdit: !force });
      renderExportTimePicker();
    }

function getDownloadRangeRequest() {
      if (!commitAllExportDateTimeEditors(false)) return null;
      const startDate = getRangeInputDate("downloadStartInput");
      const endDate = getRangeInputDate("downloadEndInput");
      if (!startDate || !endDate) return null;

      const startMs = startDate.getTime();
      const endMs = endDate.getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

      return {
        startDate,
        endDate,
        startMs,
        endMs,
        userEdited: ["downloadStartInput", "downloadEndInput"].some(id =>
          document.getElementById(id)?.dataset?.userEdited === "1"),
        durationMs: endMs - startMs
      };
    }

function getDownloadArchiveBounds() {
      if (currentDataMode === "return-interval") {
        const modeledEntries = getReturnIntervalExportEntries()
          .filter(entry => entryTimeMs(entry) != null)
          .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
        const firstDate = modeledEntries.length ? getEntryESTDate(modeledEntries[0]) : null;
        const lastDate = modeledEntries.length ? getEntryESTDate(modeledEntries[modeledEntries.length - 1]) : null;
        return firstDate && lastDate ? { firstDate, lastDate } : null;
      }
      const observedBounds = getObservedArchiveDateBounds();
      // Until history initializes, forecast-only dates are not authoritative
      // archive limits. Preview/download await availability and revalidate.
      if (!observedBounds) return null;
      const forecastEntries = getForecastExportEntries();
      const forecastFirst = forecastEntries.length ? getEntryESTDate(forecastEntries[0]) : null;
      const forecastLast = forecastEntries.length ? getEntryESTDate(forecastEntries[forecastEntries.length - 1]) : null;
      let firstDate = observedBounds?.firstDate || forecastFirst || getEntryESTDate(getDownloadCurrentEntry());
      let lastDate = observedBounds?.lastDate || forecastLast || getEntryESTDate(getDownloadCurrentEntry());
      if (forecastFirst && (!firstDate || forecastFirst.getTime() < firstDate.getTime())) firstDate = forecastFirst;
      if (forecastLast && (!lastDate || forecastLast.getTime() > lastDate.getTime())) lastDate = forecastLast;
      return firstDate && lastDate ? { firstDate, lastDate } : null;
    }

    function validateDownloadRangeForExport() {
      const range = getDownloadRangeRequest();
      if (!range) {
        return {
          ok: false,
          reason: "invalid-range",
          message: "Please select a valid start date/time and end date/time."
        };
      }

      if (range.endMs < range.startMs) {
        return {
          ok: false,
          reason: "invalid-order",
          message: "The end date and time must be after the start date and time."
        };
      }

      if (range.durationMs > EXPORT_RANGE_MAX_MS) {
        return {
          ok: false,
          reason: "range-too-long",
          message: "Please select a time range of 84 hours or less (up to 4 days)."
        };
      }

      const bounds = getDownloadArchiveBounds();
      if (bounds) {
        const firstMs = bounds.firstDate.getTime();
        const lastMs = bounds.lastDate.getTime();
        if (range.startMs < firstMs || range.endMs > lastMs) {
          return {
            ok: false,
            reason: "outside-data",
            message: `Please choose a time within the available data range: ${formatFixedESTFromUtc(bounds.firstDate.toISOString())} through ${formatFixedESTFromUtc(bounds.lastDate.toISOString())}.`
          };
        }
      }

      return { ok: true, range };
    }

    function getDownloadFrameItems(scope = null) {
      const mode = scope || getDownloadScopeValue();
      const currentEntry = getDownloadCurrentEntry();

      if (mode === "current") {
        if (!currentEntry) return [];
        const item = getDownloadFrameItemFromEntry(currentEntry);
        return item ? [item] : [];
      }

      const range = getDownloadRangeRequest();
      if (!range) return [];

      const interval = getDownloadIntervalValue();
      const snapshot = range.startMs === range.endMs && getDownloadFormatValue() === "png";
      // Midnight orders an untimed daily maximum on the calendar. A default
      // snapshot should show that selection, whereas an edited time requests
      // the actual measurement there.
      const untimedPeak = currentEntry?.isDailyPeakOnly && !currentEntry.peakTimeKnown;
      if (snapshot && untimedPeak && !range.userEdited && entryTimeMs(currentEntry) === range.startMs) {
        const item = getDownloadFrameItemFromEntry(currentEntry);
        return item ? [item] : [];
      }
      const entries = getDownloadSourceEntries(true, range.startDate, range.endDate, {
        includeNativeLive: interval === "daily" || snapshot,
        includeIndexedPeak: interval === "daily" && !snapshot,
        keepOverlappingForecast: interval === "15min"
      })
        .filter(entry => !snapshot || !entry.isDailyPeakOnly || entry.peakTimeKnown)
        .filter(entry => entryTimeMs(entry) != null)
        .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
      if (snapshot) {
        const exact = entries.find(entry => entryTimeMs(entry) === range.startMs) ||
          (!untimedPeak && entryTimeMs(currentEntry) === range.startMs ? currentEntry : null);
        const item = exact && getDownloadFrameItemFromEntry(exact);
        if (item) return [item];
      }
      if (!entries.length) return [];

      const items = buildExportRangeFrameItems(entries, range, interval);
      const frameLimit = getDownloadFrameLimit();
      if (items.length > frameLimit) {
        return items.slice(0, frameLimit);
      }
      return items;
    }

    function getDownloadRangeSummaryFrameCount(range) {
      if (!range || !Number.isFinite(range.startMs) || !Number.isFinite(range.endMs)) return 0;
      const startMs = Math.min(range.startMs, range.endMs);
      const endMs = Math.max(range.startMs, range.endMs);
      const interval = getDownloadIntervalConfig();
      if (interval.value === "daily") {
        if (currentDataMode === "return-interval") {
          const entries = getReturnIntervalExportEntries().filter(entry => {
            const time = entryTimeMs(entry);
            return Number.isFinite(time) && time >= startMs && time <= endMs;
          });
          return buildReturnIntervalDailyMaximumSeries(entries).length;
        }
        const keys = new Set();
        for (let cursor = startMs; cursor <= endMs; cursor += 6 * 60 * 60 * 1000) {
          const key = getExportDayKeyFromDate(new Date(cursor));
          if (key) keys.add(key);
        }
        const endKey = getExportDayKeyFromDate(new Date(endMs));
        if (endKey) keys.add(endKey);
        return Math.max(1, keys.size);
      }
      const stepMs = interval.minutes * 60 * 1000;
      if (interval.value === "hourly") {
        return Math.max(0, Math.floor(endMs / stepMs) - Math.ceil(startMs / stepMs) + 1);
      }
      return Math.max(1, Math.floor((endMs - startMs) / stepMs) + 1);
    }


function getExportDayKeyFromDate(date) {
      const parts = getNyParts(date);
      if (!parts) return "";
      return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
    }

    function getExportMonthKey(date) {
      const parts = getNyParts(date);
      if (!parts) return "";
      return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
    }

function clearExportAvailabilityCache() {
      exportAvailabilityDayMapCache = null;
      exportAvailabilityMonthMapCache = null;
      exportAvailabilityBoundsCache = null;
      observedExportDayIndexCache = null;
    }

    function getObservedExportDayIndex() {
      if (observedExportDayIndexCache) return observedExportDayIndexCache;
      const index = new Map();
      getObservedDays().forEach(day => {
        const dayKey = String(day?.date || "").slice(0, 10);
        if (!dayKey) return;
        const existing = index.get(dayKey);
        const existingCount = Array.isArray(existing?.hours) ? existing.hours.length : 0;
        const newCount = Array.isArray(day?.hours) ? day.hours.length : 0;
        if (!existing || newCount >= existingCount) index.set(dayKey, day);
      });
      observedExportDayIndexCache = index;
      return index;
    }

    function scheduleExportTimePickerRender(force = false) {
      if (!isDownloadModalOpen() && !force) return;
      if (exportTimePickerRenderRaf != null) cancelAnimationFrame(exportTimePickerRenderRaf);
      exportTimePickerRenderRaf = requestAnimationFrame(() => {
        exportTimePickerRenderRaf = null;
        renderExportTimePicker();
      });
    }

    function getForecastExportEntriesLimited() {
      const entries = getForecastExportEntries()
        .filter(entry => entryTimeMs(entry) != null)
        .sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
      if (!entries.length) return [];
      const firstMs = entryTimeMs(entries[0]);
      const maxMs = firstMs + EXPORT_RANGE_MAX_MS;
      return entries.filter(entry => {
        const t = entryTimeMs(entry);
        return t != null && t <= maxMs;
      });
    }

    function getExportAvailabilityDayMap() {
      if (exportAvailabilityDayMapCache) return exportAvailabilityDayMapCache;
      const map = new Map();
      const entryDates = new Map();

      function ensureMeta(dayKey) {
        if (!dayKey) return null;
        if (!map.has(dayKey)) {
          let firstDate;
          let lastDate;
          map.set(dayKey, {
            dayKey,
            observed: false,
            forecast: false,
            count: 0,
            // The archive has tens of thousands of days. Resolve exact New
            // York boundaries only when a visible day or aggregate needs them.
            get firstDate() {
              if (firstDate === undefined) {
                firstDate = parseStoredLocalNyToDate(`${dayKey}T00:00`);
                const entry = entryDates.get(dayKey)?.firstDate;
                if (entry && (!firstDate || entry.getTime() < firstDate.getTime())) firstDate = entry;
              }
              return firstDate;
            },
            set firstDate(value) { firstDate = value; },
            get lastDate() {
              if (lastDate === undefined) {
                lastDate = parseStoredLocalNyToDate(`${dayKey}T23:00`);
                const entry = entryDates.get(dayKey)?.lastDate;
                if (entry && (!lastDate || entry.getTime() > lastDate.getTime())) lastDate = entry;
              }
              return lastDate;
            },
            set lastDate(value) { lastDate = value; }
          });
        }
        return map.get(dayKey);
      }

      if (currentDataMode !== "return-interval") {
        getObservedExportDayIndex().forEach((day, dayKey) => {
          const meta = ensureMeta(dayKey);
          if (!meta) return false;
          meta.observed = true;
          const hours = Array.isArray(day?.hours) ? day.hours : [];
          meta.count += Math.max(1, hours.length || 24);
        });
      }

      const activeEntries = currentDataMode === "return-interval"
        ? getReturnIntervalExportEntries()
        : getForecastExportEntriesLimited();
      activeEntries.forEach(entry => {
        const d = getEntryESTDate(entry);
        const dayKey = getExportDayKeyFromDate(d);
        const meta = ensureMeta(dayKey);
        if (!meta) return;
        meta.forecast = true;
        meta.modeled = currentDataMode === "return-interval";
        meta.count += 1;
        if (d) {
          const dates = entryDates.get(dayKey);
          if (!dates) entryDates.set(dayKey, { firstDate: d, lastDate: d });
          else {
            if (d.getTime() < dates.firstDate.getTime()) dates.firstDate = d;
            if (d.getTime() > dates.lastDate.getTime()) dates.lastDate = d;
          }
        }
      });

      exportAvailabilityDayMapCache = map;
      return map;
    }

    function getExportAvailabilityBoundsForDays(days) {
      // ISO day keys preserve calendar order without parsing every boundary.
      const ordered = Array.from(days).sort((a, b) => a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : 0);
      let firstDate = null;
      let lastDate = null;
      for (const meta of ordered) {
        if (meta.firstDate) { firstDate = meta.firstDate; break; }
      }
      for (let i = ordered.length - 1; i >= 0; i--) {
        if (ordered[i].lastDate) { lastDate = ordered[i].lastDate; break; }
      }
      return firstDate && lastDate ? { firstDate, lastDate } : null;
    }

    function getExportAvailabilityBounds() {
      if (exportAvailabilityBoundsCache) return exportAvailabilityBoundsCache;
      const dayMap = getExportAvailabilityDayMap();
      if (!dayMap.size) return null;
      exportAvailabilityBoundsCache = getExportAvailabilityBoundsForDays(dayMap.values());
      return exportAvailabilityBoundsCache;
    }

    function getExportAvailabilityMonthMap() {
      if (exportAvailabilityMonthMapCache) return exportAvailabilityMonthMapCache;
      const months = new Map();
      const monthDays = new Map();
      getExportAvailabilityDayMap().forEach(meta => {
        const monthKey = String(meta.dayKey || "").slice(0, 7);
        if (!monthKey) return;
        if (!months.has(monthKey)) {
          const days = [];
          monthDays.set(monthKey, days);
          let bounds;
          const getBounds = () => {
            if (bounds === undefined) bounds = getExportAvailabilityBoundsForDays(days);
            return bounds;
          };
          months.set(monthKey, {
            monthKey,
            observed: false,
            forecast: false,
            get firstDate() { return getBounds()?.firstDate || null; },
            get lastDate() { return getBounds()?.lastDate || null; }
          });
        }
        const current = months.get(monthKey);
        current.observed = current.observed || !!meta.observed;
        current.forecast = current.forecast || !!meta.forecast;
        monthDays.get(monthKey).push(meta);
      });
      exportAvailabilityMonthMapCache = months;
      return months;
    }

    function formatExportCompactDate(date) {
      if (!date) return "--";
      const parts = getNyParts(date);
      if (!parts) return "--";
      const mm = String(Number(parts.month)).padStart(2, "0");
      const dd = String(Number(parts.day)).padStart(2, "0");
      const yy = String(Number(parts.year) % 100).padStart(2, "0");
      return `${mm}/${dd}/${yy}`;
    }

    function showExportDateOrderPopup(message, title = "Check export range", opener = null) {
      const finalMessage = message || "Please check the selected export range.";
      const modal = document.getElementById("exportOrderModal");
      const heading = document.getElementById("exportOrderModalTitle");
      const body = document.getElementById("exportOrderModalBody");
      if (heading) heading.textContent = title;
      if (body) body.textContent = finalMessage;
      if (modal) {
        modal.hidden = false;
        modal.classList.add("open");
        if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
        setTimeout(() => document.getElementById("exportOrderModalOkBtn")?.focus(), 0);
      } else {
        window.alert(finalMessage);
      }
      setDownloadStatus(finalMessage, true);
    }

    function closeExportDateOrderPopup() {
      const modal = document.getElementById("exportOrderModal");
      if (!modal) return;
      modal.classList.remove("open");
      modal.hidden = true;
    }

    function renderExportTimePicker() {
      const wrap = document.getElementById("exportTimePicker");
      const dataRangeEl = document.getElementById("exportDataRangeText");
      if (!wrap) return;

      wrap.hidden = false;
      const bounds = getDownloadArchiveBounds();
      if (dataRangeEl) {
        if (currentDataMode === "return-interval") {
          dataRangeEl.innerHTML = `<span>Modeled storm</span><strong>${Number(returnIntervalData?.windowHours || 24)}-hour synthetic event</strong>`;
        } else if (bounds?.firstDate && bounds?.lastDate) {
          dataRangeEl.innerHTML = `<span>Available data</span><strong>${formatExportCompactDate(bounds.firstDate)} – ${formatExportCompactDate(bounds.lastDate)}</strong>`;
        } else {
          dataRangeEl.innerHTML = `<span>Available data</span><strong>—</strong>`;
        }
      }
    }

function updateDownloadSummary() {
      const summary = document.getElementById("downloadSummary");
      if (!summary || !isDownloadModalOpen()) return;

      syncDownloadRangeInputs(false);
      const scope = getDownloadScopeValue();
      const format = getDownloadFormatValue();
      const formatLabel = format.toUpperCase();
      const aspectConfig = getExportAspectConfig();
      const aspectLabel = aspectConfig.label;
      const resolutionLabel = format === "png" ? `, ${aspectConfig.resolutionLabel}` : "";
      const extentLabel = getDownloadExtentValue() === "town" ? `Fill ${TOWN_CONFIG.site.name}` : "Current View";
      const speed = EXPORT_GIF_SPEEDS[getDownloadSpeedValue()]?.label || "Normal";
      const interval = getDownloadIntervalConfig();
      const frameLimit = getDownloadFrameLimit();

      if (format === "png") {
        if (scope === "range") {
          const range = getDownloadRangeRequest();
          const count = range ? Math.min(getDownloadRangeSummaryFrameCount(range), frameLimit) : 0;
          summary.textContent = count
            ? `PNG (${aspectLabel}${resolutionLabel}, ${interval.label}, ${extentLabel}) export of ${count} frame${count === 1 ? "" : "s"}.`
            : "No frames are available for export.";
          return;
        }
        const item = getDownloadFrameItemFromEntry(getDownloadCurrentEntry());
        summary.textContent = item ? `PNG (${aspectLabel}${resolutionLabel}, ${extentLabel}) export at ${formatHourEntryTime(item.entry)}.` : "No frames are available for export.";
        return;
      }

      if (scope === "range") {
        const range = getDownloadRangeRequest();
        if (!range) {
          summary.textContent = "No frames are available for export.";
          return;
        }
        if (range.durationMs > EXPORT_RANGE_MAX_MS) {
          summary.textContent = `${formatLabel} (${aspectLabel}, ${speed}, ${extentLabel}) export range is longer than ${EXPORT_RANGE_MAX_HOURS} hours and is not allowed.`;
          return;
        }
        const frameCount = Math.min(getDownloadRangeSummaryFrameCount(range), frameLimit);
        summary.textContent = `${formatLabel} (${aspectLabel}, ${interval.label}, ${speed}, ${extentLabel}) export of ${frameCount} frame${frameCount === 1 ? "" : "s"} from ${formatFixedESTFromUtc(range.startDate.toISOString())} to ${formatFixedESTFromUtc(range.endDate.toISOString())}.`;
        return;
      }

      const item = getDownloadFrameItemFromEntry(getDownloadCurrentEntry());
      if (!item) {
        summary.textContent = "No frames are available for export.";
        return;
      }
      summary.textContent = `${formatLabel} (${aspectLabel}, ${speed}, ${extentLabel}) export at ${formatHourEntryTime(item.entry)}.`;
    }



function updateExportSegmentedUI() {
      const scopeValue = getDownloadScopeValue();
      const formatValue = getDownloadFormatValue();
      const intervalValue = getDownloadIntervalValue();
      const aspectValue = getDownloadAspectValue();
      const extentValue = getDownloadExtentValue();
      const speedValue = getDownloadSpeedValue();

      document.querySelectorAll("#downloadScopeControl button[data-scope]").forEach(btn => {
        const active = btn.dataset.scope === scopeValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#downloadFormatControl button[data-format]").forEach(btn => {
        const active = btn.dataset.format === formatValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#downloadIntervalControl button[data-export-interval]").forEach(btn => {
        const active = btn.dataset.exportInterval === intervalValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#downloadAspectControl button[data-aspect]").forEach(btn => {
        const active = btn.dataset.aspect === aspectValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#downloadExtentControl button[data-extent]").forEach(btn => {
        const active = btn.dataset.extent === extentValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#downloadSpeedControl button[data-speed]").forEach(btn => {
        const active = btn.dataset.speed === speedValue;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      const speedField = document.getElementById("gifSpeedField");
      if (speedField) speedField.hidden = formatValue !== "gif";
      const btnLabel = document.getElementById("downloadBtnLabel");
      if (btnLabel && !exportInProgress) {
        btnLabel.textContent = formatValue === "png" ? "Download PNG Frames" : "Download GIF";
      }
    }

    function resetExportPanelToDefaults() {
      if (exportInProgress) return;

      const setHidden = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.value = value;
      };

      setHidden("downloadFormatSelect", "gif");
      setHidden("downloadIntervalSelect", "hourly");
      setHidden("downloadAspectSelect", "viewport");
      setHidden("downloadSpeedSelect", "normal");
      setHidden("downloadScopeSelect", "range");
      setHidden("downloadExtentSelect", "current");

      closeExportDateOrderPopup();
      setDownloadStatus("", false);
      updateExportSegmentedUI();
      syncDownloadRangeInputs(true);
      updateDownloadSummary();
      setTimeout(() => document.getElementById("downloadResetBtn")?.blur(), 0);
    }

    function setDownloadBusy(isBusy, message = "") {
      if (isBusy) {
        if (!exportInProgress) {
          exportViewportBounds = getActiveMapBounds();
          exportCancelRequested = false;
        }
      } else {
        exportViewportBounds = null;
        exportCancelRequested = false;
        activeGifExport = null;
      }
      exportInProgress = isBusy;
      document.getElementById("exportProgressOverlay")?.setAttribute("aria-busy", String(Boolean(isBusy)));
      const btn = document.getElementById("downloadBtn");
      const btnLabel = document.getElementById("downloadBtnLabel");
      const progressCloseBtn = document.getElementById("exportProgressCloseBtn");
      const scope = document.getElementById("downloadScopeSelect");
      const start = document.getElementById("downloadStartInput");
      const format = document.getElementById("downloadFormatSelect");
      const interval = document.getElementById("downloadIntervalSelect");
      const aspect = document.getElementById("downloadAspectSelect");
      const speed = document.getElementById("downloadSpeedSelect");
      const end = document.getElementById("downloadEndInput");
      const exportEditorControls = [
        "downloadStartDateText",
        "downloadStartDatePicker",
        "downloadStartCalendarBtn",
        "downloadStartTimeSelect",
        "downloadEndDateText",
        "downloadEndDatePicker",
        "downloadEndCalendarBtn",
        "downloadEndTimeSelect"
      ].map(id => document.getElementById(id)).filter(Boolean);
      if (btn) {
        btn.disabled = isBusy;
        btn.classList.toggle("is-busy", isBusy);
      }
      if (btnLabel) {
        btnLabel.textContent = isBusy
          ? "Creating export..."
          : getDownloadFormatValue() === "png" ? "Download PNG Frames" : "Download GIF";
      }
      if (progressCloseBtn) {
        progressCloseBtn.disabled = false;
        progressCloseBtn.classList.toggle("is-cancel-action", isBusy);
        progressCloseBtn.classList.toggle("centered-close-control", !isBusy);
        progressCloseBtn.textContent = isBusy ? "Cancel" : "×";
        progressCloseBtn.setAttribute("aria-label", isBusy ? "Cancel export" : "Hide export progress");
        progressCloseBtn.title = isBusy ? "Cancel export" : "Hide export progress";
      }
      if (scope) scope.disabled = isBusy;
      if (format) format.disabled = isBusy;
      if (interval) interval.disabled = isBusy;
      if (aspect) aspect.disabled = isBusy;
      if (speed) speed.disabled = isBusy;
      document.querySelectorAll("#downloadFormatControl button, #downloadIntervalControl button, #downloadAspectControl button, #downloadSpeedControl button").forEach(el => { el.disabled = isBusy; });
      const picker = document.getElementById("exportTimePicker");
      if (picker) picker.classList.toggle("is-busy", isBusy);
      if (start) start.disabled = isBusy;
      if (end) end.disabled = isBusy;
      const modeledDateLocked = currentDataMode === "return-interval";
      const modeledDateControlIds = new Set([
        "downloadStartDateText",
        "downloadStartDatePicker",
        "downloadStartCalendarBtn",
        "downloadEndDateText",
        "downloadEndDatePicker",
        "downloadEndCalendarBtn"
      ]);
      exportEditorControls.forEach(control => {
        control.disabled = isBusy || (modeledDateLocked && modeledDateControlIds.has(control.id));
      });
      if (isBusy) {
        setExportProgressVisible(true);
        setDownloadStatus(message || "Preparing export...");
        setExportProgress(message || "Preparing export...", 0);
      }
    }

    function wait(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }

    async function waitForStableRender() {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await wait(EXPORT_CAPTURE_DELAY_MS);
    }

    async function waitForExportChromeReady() {
      function loadLogoSource(img, expectedSrc, assignSource) {
        return new Promise((resolve, reject) => {
          let settled = false;
          let decoding = false;
          const failure = () => new Error("The export logo could not load. Please try again.");
          const ready = () => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0
            && img.currentSrc === expectedSrc && img.src === expectedSrc;
          const finish = error => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            clearInterval(cancelTimer);
            img.removeEventListener("load", check);
            img.removeEventListener("error", onError);
            if (error) reject(error);
            else resolve();
          };
          const check = () => {
            if (settled || decoding) return;
            try {
              throwIfExportCancelled();
              if (img.src !== expectedSrc) throw failure();
              if (!ready()) return;
              decoding = true;
              // Firefox can decode the previous current image while the new
              // source is pending. Decode only after this exact source loads.
              Promise.resolve(typeof img.decode === "function" ? img.decode() : undefined)
                .then(() => {
                  throwIfExportCancelled();
                  if (!ready()) throw failure();
                  finish();
                }).catch(finish);
            } catch (error) { finish(error); }
          };
          const onError = () => finish(failure());
          const timeout = setTimeout(() => finish(failure()), 20000);
          const cancelTimer = setInterval(() => {
            try { throwIfExportCancelled(); } catch (error) { finish(error); }
          }, 100);
          img.addEventListener("load", check);
          img.addEventListener("error", onError);
          try { if (assignSource) assignSource(); check(); }
          catch (error) { finish(error); }
        });
      }

      const partner = document.getElementById("exportPartnerLogo");
      const brand = document.getElementById("mapTitlePartnerLogo");
      const pendingPartnerSource = partner && !partner.getAttribute?.("src")
        ? partner.dataset?.exportBrandSrc || brand?.getAttribute?.("src") : "";
      const images = [document.getElementById("exportTownLogo"), partner];
      await Promise.all(images.map(async img => {
        if (!img) return;
        const initializePartner = img === partner && !!pendingPartnerSource;
        const sourceUrl = initializePartner ? pendingPartnerSource : img.src;
        if (!sourceUrl || (!initializePartner && (!img.classList.contains("is-visible") || img.style.display === "none"))) return;
        img.loading = "eager";
        throwIfExportCancelled();
        let expectedSrc = sourceUrl;
        if (!sourceUrl.startsWith("data:")) {
          const source = await getExportImageElement(sourceUrl);
          throwIfExportCancelled();
          if (!source || !source.naturalWidth || !source.naturalHeight) throw new Error("The export logo could not load. Please try again.");
          const canvas = document.createElement("canvas");
          try {
            canvas.width = source.naturalWidth;
            canvas.height = source.naturalHeight;
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Could not prepare the export logo.");
            context.drawImage(source, 0, 0);
            // Inline before assigning the live node, avoiding a duplicate
            // request and html2canvas's later fetch of the original URL.
            expectedSrc = canvas.toDataURL("image/png");
          } finally {
            canvas.width = 1;
            canvas.height = 1;
          }
        }
        await loadLogoSource(img, expectedSrc, initializePartner
          ? () => setExportLogoImage("exportPartnerLogo", expectedSrc, brand?.alt || "ShorelySafe")
          : img.src === expectedSrc ? null : () => { img.src = expectedSrc; });
      }));
    }


    async function waitForExportMapReady(extraDelayMs = 120, renderConfig = null) {
      if (!exportMap) return;
      exportMap.invalidateSize(false);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const vectorRoads = exportUsesScalableRoadLabels();
      // Leaflet's generic load event is not a readiness signal for an Esri
      // vector layer. Use the exact vector/raster checks once per frame.
      const vectorBasemap = exportBasemapColorLayer;
      try {
        await waitForExportVectorLayerReady(vectorBasemap);
      } catch (error) {
        if (isExportCancelledError(error)) throw error;
        useExportFallbackBasemap(vectorBasemap);
      }
      await Promise.all([
        waitForExportRasterLayerReady(exportBasemapColorLayer),
        typeof exportSatelliteLayer !== "undefined" && exportSatelliteLayer && exportMap.hasLayer(exportSatelliteLayer)
          ? waitForExportRasterLayerReady(exportSatelliteLayer) : null,
        vectorRoads ? waitForExportRoadLabelsReady(renderConfig)
          : exportRoadsLayer && Number(exportRoadsLayer.options?.opacity || 0) > 0
            ? waitForExportRasterLayerReady(exportRoadsLayer) : null,
        typeof exportBuildingsLayer !== "undefined" && exportBuildingsLayer && exportMap.hasLayer(exportBuildingsLayer)
          ? waitForExportVectorLayerReady(exportBuildingsLayer) : null
      ]);
      if (extraDelayMs > 0) await wait(extraDelayMs);
    }

    function getFriendlyExportError(err, format = "") {
      const raw = String(err?.message || err || "Download failed.").trim();
      const formatLabel = String(format || "export").toUpperCase();
      if (isExportCancelledError(err)) return "Export cancelled.";
      if (!raw) return `${formatLabel} export failed.`;
      if (/JSZip|zip export library/i.test(raw)) {
        return "PNG export could not package multiple images. Reload the page and try again.";
      }
      if (/gif\.worker|Failed to construct 'Worker'|cannot be accessed from origin/i.test(raw)) {
        return "GIF export was blocked by a worker loading issue. Reload the page and try again.";
      }
      if (/formatNyDateKey|format date key|date key/i.test(raw)) {
        return "The export date picker had an internal date-format issue. Reload the page; if it continues, use MM/DD/YY for both export dates.";
      }
      if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
        return `${formatLabel} export failed while loading map or export data. Please try again.`;
      }
      if (/html2canvas|canvasToBlob|CanvasToBlob|Canvas export failed|taint|cross-origin resource/i.test(raw)) {
        return `${formatLabel} export could not capture the map cleanly. Reload the page and try again.`;
      }
      if (raw.length > 140) {
        return `${formatLabel} export failed. Check the browser console for the full error.`;
      }
      return raw;
    }

    function getSameOriginWorkerUrl(sourceUrl, { signal, timeoutMs = 12000 } = {}) {
      // The deadline covers both response headers and the complete body. A
      // separate rejection also releases Cancel when a transport ignores abort.
      return new Promise((resolve, reject) => {
        const controller = new AbortController();
        let settled = false;
        let timer = null;
        const finish = (error, url = null) => {
          if (settled) {
            if (url) URL.revokeObjectURL(url);
            return;
          }
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", cancelled);
          if (error) {
            controller.abort();
            reject(error);
          } else {
            resolve(url);
          }
        };
        const cancelled = () => finish(makeExportCancelledError());
        signal?.addEventListener("abort", cancelled, { once: true });
        if (signal?.aborted) {
          cancelled();
          return;
        }
        timer = setTimeout(() => finish(new Error("The GIF worker download took too long. Please try the export again.")), timeoutMs);
        Promise.resolve().then(async () => {
          if (settled) return;
          const response = await fetch(sourceUrl, { mode: "cors", cache: "force-cache", signal: controller.signal });
          if (settled) return;
          if (!response.ok) throw new Error(`Could not load worker script (${response.status}).`);
          const scriptText = await response.text();
          if (settled) return;
          finish(null, URL.createObjectURL(new Blob([scriptText], { type: "text/javascript" })));
        }).catch(error => finish(error));
      });
    }

    async function waitForExportVectorLayerReady(layer, timeoutMs = 15000) {
      if (!layer || typeof layer._createMaplibreLayer !== "function") return;
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        throwIfExportCancelled();
        if (layer._map === null) return; // The layer's error handler installed a fallback.
        const glMap = layer._maplibreGL?._glMap;
        if (glMap?.loaded() && glMap.areTilesLoaded()) {
          glMap.triggerRepaint();
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return;
        }
        await wait(100);
      }
      throw new Error("The map background is still loading. Please try the export again.");
    }

    function retryExportRasterLayerTiles(layer) {
      const mapInstance = typeof exportMap === "undefined" ? null : exportMap;
      if (!mapInstance || typeof mapInstance.hasLayer !== "function" || !mapInstance.hasLayer(layer)
          || typeof mapInstance.removeLayer !== "function" || typeof mapInstance.addLayer !== "function") return false;
      const previousContainer = layer.getContainer?.();
      const parent = previousContainer?.parentNode;
      const nextSibling = previousContainer?.nextSibling;
      // Leaflet 1.9.4 redraw() uses the fractional camera zoom as its tile
      // grid zoom. Reattaching uses onAdd/_setView's rounded grid instead, so
      // integer service levels and x/y stay aligned without moving the camera.
      mapInstance.removeLayer(layer);
      mapInstance.addLayer(layer);
      const container = layer.getContainer?.();
      if (parent && container?.parentNode === parent) {
        parent.insertBefore(container, nextSibling?.parentNode === parent ? nextSibling : null);
      }
      return true;
    }

    async function waitForExportRasterLayerReady(layer, timeoutMs = 30000) {
      if (!layer || typeof layer.isLoading !== "function") return;
      const deadline = Date.now() + timeoutMs;
      let retriedFailedTiles = false;
      while (Date.now() < deadline) {
        throwIfExportCancelled();
        const tiles = Array.from(layer.getContainer()?.querySelectorAll("img.leaflet-tile, canvas.leaflet-tile") || []);
        if (tiles.some(tile => tile.complete && !tile.naturalWidth)) {
          // A preview and its download share this layer. Re-request failed tiles
          // once so a transient preview failure cannot poison the next capture.
          if (!retriedFailedTiles && retryExportRasterLayerTiles(layer)) {
            retriedFailedTiles = true;
            await wait(100);
            continue;
          }
          throw new Error("A map tile could not load. Please try the export again.");
        }
        if (!layer.isLoading() && tiles.length && tiles.every(tile => tile.complete && tile.naturalWidth > 0)) {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return;
        }
        await wait(100);
      }
      throwIfExportCancelled();
      const container = layer.getContainer();
      const tiles = Array.from(container?.querySelectorAll("img.leaflet-tile, canvas.leaflet-tile") || []);
      const loading = layer.isLoading();
      // A load can finish during the last polling interval. Check once more
      // before reporting the deadline, without adding a wait or grace period.
      if (!loading && tiles.length && tiles.every(tile => tile.complete && tile.naturalWidth > 0)) {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return;
      }
      const error = new Error("The map background is still loading. Please try the export again.");
      try {
        const mapInstance = typeof exportMap === "undefined" ? null : exportMap;
        const native = tiles.map(tile => ({
          tag: typeof tile.tagName === "string" ? tile.tagName : null,
          complete: !!tile.complete, naturalWidth: Number(tile.naturalWidth) || 0,
          naturalHeight: Number(tile.naturalHeight) || 0
        }));
        const tracked = Object.values(layer._tiles || {}).map(tile => ({
          current: !!tile.current, loaded: Number(tile.loaded) || null, active: !!tile.active,
          coords: tile.coords ? {
            x: Number.isFinite(tile.coords.x) ? tile.coords.x : null,
            y: Number.isFinite(tile.coords.y) ? tile.coords.y : null,
            z: Number.isFinite(tile.coords.z) ? tile.coords.z : null
          } : null,
          complete: !!tile.el?.complete, naturalWidth: Number(tile.el?.naturalWidth) || 0
        }));
        const freeze = value => {
          if (value && typeof value === "object") {
            Object.values(value).forEach(freeze);
            Object.freeze(value);
          }
          return value;
        };
        error.exportRasterReadiness = freeze({
          schemaVersion: 1, reason: "deadline", observedAt: Date.now(),
          layer: {
            layerId: Number(layer._leaflet_id) || null, kind: "raster",
            url: typeof layer._url === "string" ? layer._url : null,
            mapContains: !!mapInstance && mapInstance.hasLayer(layer),
            ownsMap: !!mapInstance && layer._map === mapInstance, mapMissing: !layer._map,
            containerPresent: !!container, containerAttached: !!container?.isConnected,
            isLoading: typeof loading === "boolean" ? loading : null,
            tileZoom: Number.isFinite(layer._tileZoom) ? layer._tileZoom : null,
            native: {
              count: native.length, complete: native.filter(tile => tile.complete).length,
              ready: native.filter(tile => tile.complete && tile.naturalWidth > 0).length,
              pending: native.filter(tile => !tile.complete).length,
              failed: native.filter(tile => tile.complete && !tile.naturalWidth).length, tiles: native
            },
            tracked: {
              count: tracked.length, current: tracked.filter(tile => tile.current).length,
              loaded: tracked.filter(tile => tile.loaded).length, active: tracked.filter(tile => tile.active).length,
              tiles: tracked
            }
          }
        });
      } catch (_) { /* Diagnostic capture must preserve the original error. */ }
      throw error;
    }

    function useExportFallbackBasemap(expectedLayer = exportBasemapColorLayer) {
      if (expectedLayer !== exportBasemapColorLayer) return;
      if (expectedLayer && exportMap.hasLayer(expectedLayer)) {
        // Esri Leaflet 4.3.2 cannot remove a vector layer before its style is
        // ready: onRemove assumes _maplibreGL exists, and its queued ready
        // listener would otherwise re-add the abandoned layer later.
        if (typeof expectedLayer._createMaplibreLayer === "function" && !expectedLayer._maplibreGL) {
          expectedLayer.off("ready");
          expectedLayer.onRemove = () => {};
        }
        exportMap.removeLayer(expectedLayer);
      }
      exportBasemapColorLayer = L.tileLayer(FALLBACK_BASEMAP_URL, {
        attribution: "Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors",
        minZoom: 0, maxZoom: 24, maxNativeZoom: 19,
        subdomains: "abc", crossOrigin: true, updateWhenIdle: true, keepBuffer: 1,
        className: "basemap-color-layer", pane: "basemapColorPane"
      }).addTo(exportMap);
    }

    function isOutsideExportStage(element) {
      // html2canvas clones the document before capturing the requested element.
      // Exclude the live application so its maps/images cannot delay the clone
      // or allocate a second copy of the interactive map during an export.
      const stage = document.getElementById("exportStage");
      return element.parentElement === document.body && element !== stage && !element.contains(stage)
        && !["STYLE", "LINK"].includes(element.tagName);
    }

    async function getExportFrameImage(item) {
      const displayStage = getOverlayStage(getStageValue(item?.entry));
      if (displayStage == null) throw new Error("Stage is not numeric for the selected hour.");
      const phase = getHydraulicPhaseForEntry(item.entry, item.index, item.series);
      // Resolve each frame before using the bounded URL cache. A rounded stage
      // is not an identity for a retained-water or physics forecast raster.
      const physicsRecord = currentOverlayMode === "depth"
        ? getPhysicsDisplayRecord(getPhysicsAssetForEntry(item.entry), "depth") : null;
      const record = physicsRecord
        || await getHydraulicOverlayRecord(currentOverlayMode, displayStage, phase, item.entry, item.series);
      if (!record?.url) throw new Error("The flood image is unavailable for the selected time.");
      const image = await getExportImageElement(record.url);
      throwIfExportCancelled();
      if (!image) throw new Error("The flood image could not load. Please try the export again.");
      return image;
    }

    function createStreamingGifEncoder(options, frameCount) {
      // The gif.js worker protocol emits a header for index 0 and a trailer for
      // the last frame. Encode one transferred RGBA buffer at a time, retaining
      // only compressed Blob parts instead of every full-resolution canvas.
      const worker = new Worker(options.workerScript);
      const parts = [];
      let nextIndex = 0;
      let globalPalette = options.globalPalette;
      let pending = null;
      let closed = false;
      const dispose = (error = new Error("GIF export was aborted.")) => {
        closed = true;
        worker.terminate();
        parts.length = 0;
        if (pending) {
          clearTimeout(pending.timer);
          const reject = pending.reject;
          pending = null;
          reject(error);
        }
      };
      worker.onerror = event => {
        event.preventDefault();
        dispose(new Error("GIF encoding failed. Please try the export again."));
      };
      worker.onmessageerror = () => dispose(new Error("Could not read the encoded GIF frame."));
      worker.onmessage = event => {
        if (!pending || closed) return;
        const frame = event.data;
        if (frame?.index !== nextIndex || !Array.isArray(frame.data) || !frame.data.length) {
          dispose(new Error("The GIF encoder returned an invalid frame."));
          return;
        }
        const pages = frame.data.map((page, index) => index === frame.data.length - 1
          ? page.subarray(0, frame.cursor) : page);
        parts.push(new Blob(pages));
        if (globalPalette === true) globalPalette = frame.globalPalette;
        nextIndex += 1;
        clearTimeout(pending.timer);
        const resolve = pending.resolve;
        pending = null;
        resolve();
      };
      return {
        abort: dispose,
        dispose,
        getGlobalPalette: () => globalPalette,
        async addFrame(canvas, { delay }) {
          throwIfExportCancelled();
          if (closed || pending || nextIndex >= frameCount) throw new Error("GIF encoder is not ready for another frame.");
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Could not read the GIF frame.");
          const data = context.getImageData(0, 0, options.width, options.height).data;
          await new Promise((resolve, reject) => {
            pending = { resolve, reject, timer: setTimeout(() => {
              dispose(new Error("GIF encoding timed out. Please try the export again."));
            }, 120000) };
            try {
              worker.postMessage({
                index: nextIndex, last: nextIndex === frameCount - 1,
                width: options.width, height: options.height,
                quality: options.quality, dither: options.dither,
                globalPalette, repeat: 0,
                transparent: null, delay, canTransfer: true, data
              }, [data.buffer]);
            } catch (error) {
              dispose(error);
            }
          });
          throwIfExportCancelled();
        },
        finish() {
          if (closed || pending || nextIndex !== frameCount) throw new Error("The GIF export is incomplete.");
          return new Blob(parts, { type: "image/gif" });
        }
      };
    }

    let gifWorkerLoadRequest = null;

    function cancelGifWorkerLoad() {
      const request = gifWorkerLoadRequest;
      if (!request) return;
      gifWorkerLoadRequest = null;
      if (gifWorkerUrlPromise === request.promise) gifWorkerUrlPromise = null;
      request.controller.abort();
    }

    async function getGifWorkerUrl() {
      if (gifWorkerUrlPromise) return gifWorkerUrlPromise;
      const request = { controller: new AbortController(), promise: null };
      gifWorkerLoadRequest = request;
      request.promise = getSameOriginWorkerUrl(GIF_WORKER_URL, { signal: request.controller.signal }).then(url => {
        if (gifWorkerLoadRequest !== request || request.controller.signal.aborted) {
          URL.revokeObjectURL(url);
          throw makeExportCancelledError();
        }
        return url;
      }).catch(error => {
        if (gifWorkerUrlPromise === request.promise) gifWorkerUrlPromise = null;
        throw error;
      }).finally(() => {
        if (gifWorkerLoadRequest === request) gifWorkerLoadRequest = null;
      });
      gifWorkerUrlPromise = request.promise;
      return gifWorkerUrlPromise;
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    function makeExportBoundaryVector(style) {
      const boundaryStyle = {
        fill: false,
        fillOpacity: 0,
        stroke: true,
        ...style
      };

      if (municipalBoundaryFeature) {
        return L.geoJSON(municipalBoundaryFeature, {
          pane: "boundaryPane",
          interactive: false,
          style: () => boundaryStyle
        });
      }

      const fallbackRing = getPrimaryMunicipalBoundaryRing();
      return L.polygon(fallbackRing.length ? fallbackRing : ringFromLatLngBounds(getBoundaryDrivenOverlayBounds()), {
        pane: "boundaryPane",
        interactive: false,
        smoothFactor: 0,
        ...boundaryStyle
      });
    }

    function makeExportBoundaryMask() {
      return L.polygon(createBoundaryMaskGeometry(), {
        pane: "maskPane",
        interactive: false,
        smoothFactor: 0,
        stroke: false,
        fill: true,
        fillColor: "#d7d7d7",
        fillOpacity: 0.62,
        bubblingMouseEvents: false
      });
    }

    function ensureExportMap(renderConfig = null) {
      if (exportMap) return exportMap;

      exportMap = L.map("exportMap", {
        zoomControl: false,
        attributionControl: false,
        minZoom: 0,
        maxZoom: 24,
        zoomSnap: 0,
        zoomDelta: 1,
        preferCanvas: true,
        keyboard: false,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false
      });

      exportMap.createPane("basemapColorPane");
      exportMap.createPane("satellitePane");
      exportMap.createPane("boundaryPane");
      exportMap.createPane("floodPane");
      exportMap.createPane("parcelsPane");
      exportMap.createPane("buildingsPane");
      exportMap.createPane("roadsPane");
      exportMap.createPane("maskPane");
      exportMap.getPane("basemapColorPane").style.zIndex = 190;
      exportMap.getPane("satellitePane").style.zIndex = 200;
      exportMap.getPane("boundaryPane").style.zIndex = 640;
      exportMap.getPane("floodPane").style.zIndex = 500;
      exportMap.getPane("parcelsPane").style.zIndex = 610;
      exportMap.getPane("buildingsPane").style.zIndex = 620;
      exportMap.getPane("roadsPane").style.zIndex = 710;
      exportMap.getPane("maskPane").style.zIndex = 630;

      exportBasemapColorLayer = makeEsriBuildingBasemapLayer();
      if (exportBasemapColorLayer) {
        exportBasemapColorLayer.addTo(exportMap);
        const vectorBasemap = exportBasemapColorLayer;
        vectorBasemap.on("error load-error", () => useExportFallbackBasemap(vectorBasemap));
      } else {
        useExportFallbackBasemap();
      }

      exportSatelliteLayer = L.tileLayer(ESRI_WORLD_IMAGERY_URL, {
        attribution: "Tiles &copy; Esri",
        minZoom: 0,
        maxZoom: 24,
        maxNativeZoom: 19,
        crossOrigin: true,
        updateWhenIdle: true,
        keepBuffer: 1,
        pane: "satellitePane"
      });
      updateExportSatelliteLayer();

      updateExportBuildingsLayer();
      // Without a valid inner ring a world mask would gray out the entire town.
      // First-frame preparation waits for geometry before this map is captured.
      if (hasValidExportBoundaryGeometry()) updateExportBoundaryVisibility();
      fitExportMapToSelectedExtent(exportMap, renderConfig);
      return exportMap;
    }

    function updateExportSatelliteLayer() {
      if (!exportMap || !exportSatelliteLayer) return;
      const enabled = document.getElementById("satelliteToggle")?.classList.contains("on");
      if (enabled) {
        if (!exportMap.hasLayer(exportSatelliteLayer)) exportSatelliteLayer.addTo(exportMap);
      } else if (exportMap.hasLayer(exportSatelliteLayer)) {
        exportMap.removeLayer(exportSatelliteLayer);
      }
    }

    function updateExportBuildingsLayer() {
      if (!exportMap) return;
      const enabled = document.getElementById("buildingsToggle")?.classList.contains("on");
      if (enabled) {
        if (!exportBuildingsLayer) {
          exportBuildingsLayer = makeEsriBuildingForegroundLayer("buildingsPane");
        }
        if (exportBuildingsLayer && !exportMap.hasLayer(exportBuildingsLayer)) {
          exportBuildingsLayer.addTo(exportMap);
        }
      } else if (exportBuildingsLayer && exportMap.hasLayer(exportBuildingsLayer)) {
        exportMap.removeLayer(exportBuildingsLayer);
      }
    }

    async function updateExportParcelsLayer() {
      if (!exportMap) return;
      const enabled = document.getElementById("parcelsToggle")?.classList.contains("on");
      if (!enabled) {
        if (exportParcelsLayer && exportMap.hasLayer(exportParcelsLayer)) {
          exportMap.removeLayer(exportParcelsLayer);
        }
        return;
      }
      if (!exportParcelsLayer) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        const cancel = setInterval(() => {
          if (exportCancelRequested) controller.abort();
        }, 80);
        let objectUrl = null;
        try {
          throwIfExportCancelled();
          const response = await fetch(PARCEL_BOUNDARY_PNG_URL, { cache: "force-cache", signal: controller.signal });
          if (!response.ok) throw new Error(`Parcel boundary HTTP ${response.status}`);
          const blob = await response.blob();
          throwIfExportCancelled();
          // The capture document must draw the same image without another network request.
          objectUrl = URL.createObjectURL(blob);
          const image = await getExportImageElement(objectUrl);
          throwIfExportCancelled();
          if (!image?.naturalWidth || !image.naturalHeight) throw new Error("Invalid parcel boundary image");
          exportParcelsLayer = createHydraulicImageOverlay(PARCEL_BOUNDARY_PNG_URL, {
            pane: "parcelsPane",
            opacity: 0.78,
            interactive: false,
            crossOrigin: true,
            zIndex: 610
          }, image);
        } catch (cause) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          throwIfExportCancelled();
          const error = new Error("Parcel boundaries could not load for export. Please try again.", { cause });
          error.name = "ParcelBoundaryExportUnavailableError";
          throw error;
        } finally {
          clearTimeout(timeout);
          clearInterval(cancel);
        }
      }
      if (!exportMap.hasLayer(exportParcelsLayer)) exportParcelsLayer.addTo(exportMap);
    }

    function updateExportLegend(entry = null) {
      const target = document.getElementById("exportLegendDock");
      if (!target || !document.getElementById("legendDock")) return;
      const isDepthLegend = currentOverlayMode === "depth";
      const isPhysicsDepth = isDepthLegend && physicsForecastApplies();
      const isPhysicsDailyMaximum = isPhysicsDepth && Boolean(entry?.isDailyMaximum);
      target.dataset.exportLegendMode = isDepthLegend ? "depth" : "dynamic";
      target.innerHTML = isDepthLegend
        ? `
          <div class="export-depth-key">
            <div class="export-depth-key-heading">
              <strong>Depth</strong>
            </div>
            <div class="export-depth-key-scale" aria-label="${isPhysicsDailyMaximum ? "Modeled daily maximum flood depth" : isPhysicsDepth ? "Modeled depth at this exact time" : "Uncertainty areas followed by connected modeled flood depth from shallow to deep"}">
              <div class="export-depth-key-gradient" aria-hidden="true"></div>
              <div class="export-depth-key-ends${isPhysicsDepth ? "" : " export-depth-key-ends-three"}" aria-hidden="true">
                <span>${isPhysicsDailyMaximum ? "Daily max" : isPhysicsDepth ? "Shallow" : "Uncertain"}</span>${isPhysicsDepth ? "" : "<span>Shallow</span>"}<span>Deep</span>
              </div>
            </div>
          </div>
        `
        : `<div class="export-depth-key"><div class="export-depth-key-heading"><strong>Stages</strong></div><div class="stage-legend-scale"><div class="stage-legend-uncertainty"><span>Uncertain</span><div class="stage-legend-green"></div></div><div class="stage-legend-levels"><div class="stage-legend-labels"><span>Minor</span><span>Moderate</span><span>Major</span></div><div class="stage-legend-gradient"></div></div></div></div>`;

      target.classList.remove("legend-collapsed", "legend-expanded", "legend-floating-user");
      target.style.background = "#1b2536";
      target.style.border = "1px solid rgba(191,219,254,.18)";
      target.style.boxShadow = "0 12px 24px rgba(0,0,0,.24)";
      target.style.backdropFilter = "none";
      target.style.webkitBackdropFilter = "none";
      target.style.overflow = "visible";

    }

    /* Shorely scalable road-label export integration v1. */
    function exportUsesScalableRoadLabels() {
      if (typeof export3dView !== "undefined" && export3dView) return false;
      return !!(exportRoadsLayer && window.ShorelyRoadLabels?.isLayer(exportRoadsLayer));
    }

    function exportScalableRoadLabelsEnabled() {
      return exportUsesScalableRoadLabels()
        && document.getElementById("roadsToggle")?.classList.contains("on")
        && Number(exportRoadsLayer.options?.opacity || 0) > 0;
    }

    async function waitForExportRoadLabelsReady(renderConfig = null) {
      if (!exportScalableRoadLabelsEnabled()) return;
      throwIfExportCancelled();
      const controller = new AbortController();
      let cancelTimer;
      const cancelled = new Promise((resolve, reject) => {
        cancelTimer = setInterval(() => {
          try { throwIfExportCancelled(); }
          catch (error) { controller.abort(); reject(error); }
        }, 80);
      });
      try {
        await Promise.race([
          window.ShorelyRoadLabels.whenReady(exportRoadsLayer, {
            timeoutMs: 20000, signal: controller.signal, retry: true
          }),
          cancelled
        ]);
        throwIfExportCancelled();
        updateExportRoadLayerAppearance(renderConfig);
      } finally {
        clearInterval(cancelTimer);
        controller.abort();
      }
    }

    function mountExportRoadLayer() {
      exportRoadsLayer = createRoadLabelLayer(ROAD_LABELS_URL, {
        attribution: "Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors",
        minZoom: 0,
        maxZoom: 24,
        // A 512px tile from one source zoom lower covers the same geography
        // while making road names twice as large in both PNG and GIF exports.
        tileSize: 512,
        zoomOffset: -1,
        maxNativeZoom: 20,
        roadLabelFilter: "grayscale(1) contrast(1.15)",
        roadLabelHalo: 2,
        roadLabelTownMask: true,
        subdomains: "abcd",
        crossOrigin: true,
        opacity: 0,
        updateWhenIdle: true,
        keepBuffer: 1,
        className: "roads-layer",
        pane: "roadsPane"
      });
      exportRoadsLayer?.addTo(exportMap);
    }

    function updateExportRoadLayerAppearance(renderConfig = null) {
      if (!exportMap) return;
      const roadsEnabled = document.getElementById("roadsToggle")?.classList.contains("on");
      const zoom = exportMap.getZoom() || 0;
      const showLabels = roadsEnabled && zoom >= ROAD_LABEL_ZOOM;
      const attribution = document.getElementById("exportMapAttribution");
      if (attribution && TOWN_CONFIG.assets?.exportRoadFallback === true) {
        const localSource = showLabels && window.NORTH_WILDWOOD_EXPORT_ROADS?.getAttribution?.();
        const baseAttribution = "Map: Esri, HERE, Garmin, USGS, © OpenStreetMap contributors";
        attribution.textContent = localSource && localSource !== "OpenStreetMap contributors"
          ? `${baseAttribution} · Local road names: ${localSource}` : baseAttribution;
      }
      // A hidden road pane needs no WebGL context. Keep an initialized layer
      // for later frames and retries once the selected extent can show it.
      if (showLabels && !exportRoadsLayer) mountExportRoadLayer();
      if (!exportRoadsLayer) return;
      const aspect = renderConfig || getExportAspectConfig();
      const unit = Math.min(aspect.width, aspect.height) / 1080;
      const gl = exportRoadsLayer.getMaplibreMap?.();
      const grid = gl?.style?.placement?.collisionIndex?.grid;
      const mapRect = grid ? exportMap.getContainer().getBoundingClientRect() : null;
      const canvasRect = gl?.getCanvas()?.getBoundingClientRect();
      const obstacles = [];
      if (grid && canvasRect) for (let i = 0; i < grid.boxKeys.length; i++) {
        const [a, b, c, d] = grid.bboxes.slice(i * 4, i * 4 + 4);
        const x1 = a - 100 + canvasRect.left - mapRect.left, x2 = c - 100 + canvasRect.left - mapRect.left;
        const y1 = b - 100 + canvasRect.top - mapRect.top, y2 = d - 100 + canvasRect.top - mapRect.top;
        if ([x1, y1, x2, y2].every(Number.isFinite)) obstacles.push([{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }]);
      }
      if (exportUsesScalableRoadLabels()) exportRoadsLayer.setExportUnit(unit);
      exportRoadsLayer.setOpacity(showLabels ? 0.98 : 0);
      const pane = exportMap.getPane("roadsPane");
      if (pane) pane.classList.toggle("roads-dark", showLabels);
      // Keep the smaller major-road fallback for wide views only. Measure
      // zoom at the same 1080px scale for thumbnails and full-size exports.
      const wideView = getDownloadExtentValue() === "current" && zoom - Math.log2(unit) < 15;
      window.NORTH_WILDWOOD_EXPORT_ROADS?.redraw(exportMap, {
        enabled: showLabels, unit, obstacles, fontSize: 20, fallbackFontSize: 18, maxLabelsPerName: 1,
        priorityFallbackSizes: wideView ? [17, 16, 15, 14, 13.25, 13] : [],
        fontFamily: getComputedStyle(document.body).fontFamily
      });
    }

    async function prepareExportRoadNames() {
      if (!document.getElementById("roadsToggle")?.classList.contains("on")) return;
      if (!hasRoadLabelRenderer()) {
        const error = new Error("Road names could not load. Reload the page or turn off Road Names and try again.");
        error.name = "RoadLabelRendererUnavailableError";
        throw error;
      }
      const labels = window.NORTH_WILDWOOD_EXPORT_ROADS;
      if (!labels) throw new Error("Road names could not load. Reload the page and try again.");
      await awaitRasterRequest(labels.load());
      throwIfExportCancelled();
    }

    function updateExportBoundaryVisibility() {
      if (!exportMap) return;
      if (!hasValidExportBoundaryGeometry()) {
        throw new Error("The town boundary is not ready for export.");
      }
      if (!exportBoundaryMask || !exportBoundaryOutline ||
          exportBoundaryGeometryRings !== municipalBoundaryRings ||
          exportBoundaryGeometryFeature !== municipalBoundaryFeature) {
        const nextMask = makeExportBoundaryMask();
        const nextOutline = makeExportBoundaryVector({
          color: getComputedStyle(document.documentElement).getPropertyValue("--boundary-color").trim() || "#000000",
          weight: 4.6, opacity: 1, lineCap: "round", lineJoin: "round"
        });
        [exportBoundaryMask, exportBoundaryOutline].filter(Boolean).forEach(layer => {
          if (exportMap.hasLayer(layer)) exportMap.removeLayer(layer);
        });
        exportBoundaryMask = nextMask;
        exportBoundaryOutline = nextOutline;
        exportBoundaryGeometryRings = municipalBoundaryRings;
        exportBoundaryGeometryFeature = municipalBoundaryFeature;
      }
      if (isTownBoundaryEnabled()) {
        if (!exportMap.hasLayer(exportBoundaryOutline)) exportBoundaryOutline.addTo(exportMap);
      } else if (exportMap.hasLayer(exportBoundaryOutline)) {
        exportMap.removeLayer(exportBoundaryOutline);
      }
      if (!exportMap.hasLayer(exportBoundaryMask)) exportBoundaryMask.addTo(exportMap);
    }

    async function setExportFloodLayer(mode, stageValue, phase = "slack", entry = null, series = currentRawSeriesHours) {
      throwIfExportCancelled();
      ensureExportMap();
      const physicsRecord = mode === "depth" ? getPhysicsDisplayRecord(getPhysicsAssetForEntry(entry), mode) : null;
      let overlayUrl;
      if (physicsRecord?.url) {
        overlayUrl = physicsRecord.url;
        const bounds = getActivePhysicsManifest()?.boundsWgs84;
        if (!Array.isArray(bounds) || bounds.length !== 2) {
          throw new Error("Physics forecast bounds are unavailable.");
        }
        floodLatLngBounds = L.latLngBounds(bounds[0], bounds[1]);
        floodOverlayGeometryMode = "axis-aligned";
      } else {
        const match = await getHydraulicOverlayRecord(mode, stageValue, phase, entry, series);
        if (!match) {
          throw new Error(`Overlay missing for ${stageValue.toFixed(1)} ft. Check your folder path or file naming.`);
        }
        overlayUrl = match.url;
        await ensureOverlayBounds(overlayUrl);
      }
      throwIfExportCancelled();
      const resolvedUrl = new URL(overlayUrl, APP_BASE).href;
      const className = currentDataMode === "return-interval" && mode === "depth"
        ? "return-interval-depth-overlay" : "";
      // Reusing the decoded image avoids another browser image request for
      // an unchanged frame when only the export area/aspect has changed.
      // Geometry is compared by value, including the complete affine grid.
      const geometryIdentity = (layer = null) => {
        const bounds = layer ? layer.getBounds?.() : floodLatLngBounds;
        const extent = bounds && [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];
        if (!extent?.every(Number.isFinite)) return null;
        const corners = layer
          ? layer._worldFileAffine === true ? layer._worldFileCorners : null
          : physicsRecord?.url ? null : getConfiguredWorldFileCornersLatLng();
        const affine = layer ? layer._worldFileAffine === true : Boolean(corners);
        if (!affine) return { extent, affine: false };
        if (!Array.isArray(corners) || corners.length !== 4) return null;
        const coordinates = corners.map(corner => [corner.lat, corner.lng]);
        const size = layer ? { width: layer._pixelWidth, height: layer._pixelHeight } : getWorldFileRasterSize();
        if (!coordinates.every(point => point.every(Number.isFinite)) || ![size.width,size.height].every(value => Number.isFinite(value) && value > 0)) return null;
        return { extent, affine: true, coordinates, width: size.width, height: size.height };
      };
      const geometry = geometryIdentity();
      const identity = JSON.stringify({ url: resolvedUrl, kind: physicsRecord?.url ? "physics" : "hydraulic",
        mode, className, geometryMode: floodOverlayGeometryMode, geometry });
      const previousLayer = exportFloodLayer;
      const previousImage = previousLayer?.getElement?.();
      if (geometry && previousLayer?._nwwExportFloodReady === true && previousLayer._nwwExportFloodOwner === exportMap
          && previousLayer._nwwExportFloodIdentity === identity
          && (!previousLayer._map || previousLayer._map === exportMap)
          && previousImage?.complete && previousImage.naturalWidth > 0
          && typeof previousLayer._url === "string" && new URL(previousLayer._url, APP_BASE).href === resolvedUrl
          && previousLayer.options?.className === className && previousLayer.options?.pane === "floodPane"
          && JSON.stringify(geometryIdentity(previousLayer)) === JSON.stringify(geometry)) {
        previousLayer.setOpacity(overlayOpacity);
        if (!exportMap.hasLayer(previousLayer)) previousLayer.addTo(exportMap);
        throwIfExportCancelled();
        return;
      }
      if (!await preloadImage(overlayUrl)) {
        throwIfExportCancelled();
        throw new Error("The flood image could not load. Please try the export again.");
      }
      throwIfExportCancelled();
      if (exportFloodLayer && exportMap.hasLayer(exportFloodLayer)) {
        exportMap.removeLayer(exportFloodLayer);
      }
      exportFloodLayer = physicsRecord?.url
        ? L.imageOverlay(overlayUrl, floodLatLngBounds, {
          opacity: overlayOpacity,
          interactive: false,
          crossOrigin: true,
          zIndex: 500,
          pane: "floodPane",
          className
        })
        : createHydraulicImageOverlay(overlayUrl, {
          opacity: overlayOpacity,
          interactive: false,
          crossOrigin: true,
          zIndex: 500,
          pane: "floodPane",
          className
        });
      exportFloodLayer._nwwExportFloodReady = false;
      exportFloodLayer._nwwExportFloodOwner = exportMap;
      exportFloodLayer._nwwExportFloodIdentity = identity;
      await new Promise((resolve, reject) => {
        const layer = exportFloodLayer;
        let settled = false;
        const finish = error => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearInterval(cancelTimer);
          layer.off("load", loaded);
          layer.off("error", failed);
          const image = layer.getElement();
          layer._nwwExportFloodReady = !error && Boolean(image?.complete && image.naturalWidth > 0);
          error ? reject(error) : resolve();
        };
        const loaded = () => {
          try { throwIfExportCancelled(); } catch (error) { finish(error); return; }
          const image = layer.getElement();
          if (!image?.complete || !(image.naturalWidth > 0)) { failed(); return; }
          finish();
        };
        const failed = () => finish(new Error("The flood image could not load. Please try the export again."));
        const timer = setTimeout(failed, 20000);
        const cancelTimer = setInterval(() => {
          try { throwIfExportCancelled(); } catch (error) { finish(error); }
        }, 100);
        // Subscribe before adding: cached images may finish synchronously.
        layer.once("load", loaded);
        layer.once("error", failed);
        try {
          layer.addTo(exportMap);
          const img = layer.getElement();
          if (img?.complete) img.naturalWidth > 0 ? loaded() : failed();
        } catch (error) { finish(error); }
      });
    }

    function getExportFrameWaterLevelText(entry) {
      const rawStage = getStageValue(entry);
      const value = Number.isFinite(rawStage) ? formatStageForDisplay(rawStage) : "No data";
      return `${value} ${getDatumLabel()}`;
    }

    function stripExportTimeZoneLabel(value) {
      return String(value || "")
        .replace(/\s+(?:GMT(?:[+-]\d{1,2}(?::?\d{2})?)?|UTC|E[SD]T|ET)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    function getExportFrameDateTimeText(entry) {
      if (entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) return `${formatSelectedObservedDate(entry.observedDate)} · Peak time unknown`;
      if (entry?.returnIntervalYears) {
        return getReturnIntervalStormLabel(entry.returnIntervalYears);
      }
      const date = getEntryESTDate(entry);
      const parts = date ? getNyParts(date) : null;
      if (!parts) {
        const fallback = formatHourEntryTime(entry);
        return fallback && fallback !== "--" ? stripExportTimeZoneLabel(fallback) : "Selected time";
      }
      const month = (MONTH_NAMES[Number(parts.month) - 1] || parts.month).slice(0, 3);
      const time = `${parts.hour}${parts.minute === "00" ? "" : `:${parts.minute}`} ${parts.dayPeriod || ""}`
        .replace(/\s+/g, " ")
        .trim();
      const repeatedHour = getLocalNyDateCandidates(formatNyLocalIso(date)).length > 1;
      const zone = repeatedHour ? ` ${parts.timeZoneName || "ET"}` : "";
      return `${month} ${Number(parts.day)}, ${parts.year} · ${time}${zone}`;
    }

    function getExportFrameTimestampText(entry) {
      return `${decodeHtmlText(TOWN_CONFIG?.site?.name || TOWN_CONFIG?.brandTitleLine1 || "").trim()}\n${getExportFrameDateTimeText(entry)}\n${getExportFrameWaterLevelText(entry)}`;
    }

    function getExportTimestampRows(entry, layout) {
      const lines = String(getExportFrameTimestampText(entry) || "").split(/\n+/).filter(Boolean);
      let top = layout.timestamp.y;
      return lines.map((text, index) => {
        const size = Math.round((index === 0 ? 40 : index === 1 ? 26 : 34) * layout.unit);
        const height = Math.round(size * 1.15);
        const row = { text, x: layout.timestamp.x, y: top, width: layout.timestamp.width,
          size, height, weight: index === 0 ? 800 : index === 1 ? 550 : 750,
          color: index === 2 ? "#b8d8ff" : "#ffffff" };
        top += height + Math.round(5 * layout.unit);
        return row;
      });
    }

    function updateExportTimestampLabel(entry, renderConfig = null) {
      const label = document.getElementById("exportTimestampLabel");
      if (!label) return;
      const config = renderConfig || getExportAspectConfig();
      const layout = getExportFooterLayout(config.width, config.height);
      label.replaceChildren(...getExportTimestampRows(entry, layout).map(row => {
        const span = document.createElement("span");
        span.textContent = row.text;
        Object.assign(span.style, { top: `${row.y - layout.timestamp.y}px`, width: `${row.width}px`,
          height: `${row.height}px`, lineHeight: `${row.height}px`, fontSize: `${row.size}px`,
          fontWeight: String(row.weight), color: row.color });
        return span;
      }));
    }

    let exportFrameViewPrimed = false;
    async function prepareExportFrame(item, options = {}) {
      await Promise.all([ensureExportMunicipalBoundary(), prepareExportRoadNames()]);
      const renderConfig = options.renderConfig || null;
      applyExportStageAspect(getDownloadAspectValue(), renderConfig);
      const mapInstance = ensureExportMap(renderConfig);
      const isFirstFrame = !!options.isFirstFrame;
      mapInstance.invalidateSize(false);

      if (isFirstFrame || !exportFrameViewPrimed) {
        updateExportLegend(item.entry);
        updateExportBoundaryVisibility();
        await updateExportParcelsLayer();
        fitExportMapToSelectedExtent(mapInstance, renderConfig);
        exportFrameViewPrimed = true;
      }

      updateExportTimestampLabel(item.entry, renderConfig);
      updateExportRoadLayerAppearance(renderConfig);

      const rawStage = getStageValue(item.entry);
      const displayStage = getOverlayStage(rawStage);
      if (displayStage == null) {
        throw new Error("Stage is not numeric for the selected hour.");
      }

      const hydraulicPhase = getHydraulicPhaseForEntry(item.entry, item.index, item.series || currentSeriesHours);
      await setExportFloodLayer(currentOverlayMode, displayStage, hydraulicPhase, item.entry, item.series || currentRawSeriesHours);
      mapInstance.invalidateSize(false);
      await waitForExportMapReady(isFirstFrame ? 70 : 10, renderConfig);
      await waitForStableRender();
    }

    async function captureExportElement(element, options = {}) {
      const sourceDocument = element.ownerDocument;
      const onclone = options.onclone;
      let clonedDocument = null;
      let clonedFrame = null;
      let result = null;
      const clonedCanvases = new Set();
      try {
        result = await html2canvas(element, {
          ...options,
          onclone(clone, clonedElement) {
            const frame = clone?.defaultView?.frameElement;
            if (clone && clone !== sourceDocument && frame?.ownerDocument === sourceDocument
                && frame.contentDocument === clone) {
              clonedDocument = clone;
              clonedFrame = frame;
              clone.querySelectorAll("canvas").forEach(canvas => clonedCanvases.add(canvas));
            }
            if (typeof onclone === "function") return onclone(clone, clonedElement);
          }
        });
        return result;
      } finally {
        if (clonedDocument) {
          clonedDocument.querySelectorAll("canvas").forEach(canvas => clonedCanvases.add(canvas));
          for (const canvas of clonedCanvases) {
            if (canvas !== result && canvas !== options.canvas && canvas.ownerDocument === clonedDocument) {
              canvas.width = canvas.height = 1;
            }
          }
        }
        if (clonedFrame?.contentDocument === clonedDocument) clonedFrame.remove();
      }
    }

    async function captureExportCanvas(options = {}) {
      if (typeof html2canvas !== "function") throw new Error("html2canvas did not load, so map export is unavailable.");
      const stage = document.getElementById("exportStageFrame");
      if (!stage) throw new Error("Export stage is unavailable.");
      if (!options.preparedRoadLabels) await waitForExportRoadLabelsReady();
      await waitForExportChromeReady();
      throwIfExportCancelled();
      const captureScale = Number.isFinite(options.scale) && options.scale > 0
        ? Math.min(options.scale, getExportCaptureScale()) : getExportCaptureScale();
      const roadPane = exportMap?.getPane("roadsPane");
      return await captureExportElement(stage, {
        backgroundColor: null, useCORS: true, allowTaint: false, logging: false,
        removeContainer: true, foreignObjectRendering: false, imageTimeout: 20000,
        ignoreElements: element => isOutsideExportStage(element)
          || (options.omitRoadLabels === true && element === roadPane),
        scale: captureScale
      });
    }

    async function captureExportLayerCanvas(options = {}) {
      if (typeof html2canvas !== "function") return null;
      const stage = document.getElementById("exportStageFrame");
      const mapEl = document.getElementById("exportMap");
      const timestamp = document.getElementById("exportTimestampLabel");
      const legend = document.getElementById("exportLegendDock");
      const logoStrip = document.getElementById("exportLogoStrip");
      if (!stage) return null;
      await waitForExportChromeReady();
      const footer = document.getElementById("exportFooter");
      const previousFooterVisibility = footer?.style.visibility || "";
      const previousMapVisibility = mapEl?.style.visibility || "";
      const previousTimestampVisibility = timestamp?.style.visibility || "";
      const previousLegendVisibility = legend?.style.visibility || "";
      const previousLogoVisibility = logoStrip?.style.visibility || "";
      const previousBackground = stage.style.background || "";
      const previousMapBackground = mapEl?.style.background || "";
      const hiddenPaneNames = Array.isArray(options.hiddenPaneNames) ? options.hiddenPaneNames : [];
      const hiddenPanes = hiddenPaneNames
        .map(name => exportMap?.getPane(name))
        .filter(Boolean)
        .map(pane => ({ pane, visibility: pane.style.visibility || "" }));
      try {
        hiddenPanes.forEach(({ pane }) => { pane.style.visibility = "hidden"; });
        if (options.hideFooter && footer) footer.style.visibility = "hidden";
        if (options.hideMap && mapEl) mapEl.style.visibility = "hidden";
        if (options.hideTimestamp !== false && timestamp) timestamp.style.visibility = "hidden";
        if (options.hideLegend && legend) legend.style.visibility = "hidden";
        if (options.hideLogo && logoStrip) logoStrip.style.visibility = "hidden";
        stage.style.background = "transparent";
        if (mapEl) mapEl.style.background = "transparent";
        const captureScale = getExportCaptureScale();
        return await captureExportElement(stage, {
          backgroundColor: null,
          useCORS: true,
          allowTaint: false,
          logging: false,
          removeContainer: true,
          foreignObjectRendering: false,
          imageTimeout: 20000,
          ignoreElements: isOutsideExportStage,
          scale: captureScale
        });
      } finally {
        hiddenPanes.forEach(({ pane, visibility }) => { pane.style.visibility = visibility; });
        if (footer) footer.style.visibility = previousFooterVisibility;
        if (mapEl) mapEl.style.visibility = previousMapVisibility;
        if (timestamp) timestamp.style.visibility = previousTimestampVisibility;
        if (legend) legend.style.visibility = previousLegendVisibility;
        if (logoStrip) logoStrip.style.visibility = previousLogoVisibility;
        stage.style.background = previousBackground;
        if (mapEl) mapEl.style.background = previousMapBackground;
      }
    }

    async function captureExportMapForegroundCanvas() {
      return captureExportLayerCanvas({
        hiddenPaneNames: ["basemapColorPane", "satellitePane", "floodPane", "roadsPane"],
        hideTimestamp: true,
        hideLegend: true,
        hideLogo: true,
        hideFooter: true
      });
    }

    async function captureExportRoadLabelsCanvas() {
      return captureExportLayerCanvas({
        hiddenPaneNames: ["basemapColorPane", "satellitePane", "floodPane", "parcelsPane", "buildingsPane", "boundaryPane", "maskPane"],
        hideTimestamp: true,
        hideLegend: true,
        hideLogo: true,
        hideFooter: true
      });
    }

    async function captureExportChromeCanvas() {
      return captureExportLayerCanvas({
        hideMap: true,
        hideTimestamp: true
      });
    }

function findClosestExportEntryForSlot(entries, slotMs, usedKeys = new Set(), toleranceMs = 31 * 60 * 1000) {
      if (!Array.isArray(entries) || !entries.length || !Number.isFinite(slotMs)) return null;
      let best = null;
      let bestDiff = Infinity;
      entries.forEach(entry => {
        const t = entryTimeMs(entry);
        if (t == null) return;
        const diff = Math.abs(t - slotMs);
        const key = String(t);
        if (diff <= toleranceMs && diff < bestDiff && !usedKeys.has(key)) {
          best = { entry, key };
          bestDiff = diff;
        }
      });
      return best;
    }

    function buildHourlyRangeFrameItems(entries, range, sourceSeries = new Map()) {
      if (!Array.isArray(entries) || !entries.length || !range ||
          !Number.isFinite(range.startMs) || !Number.isFinite(range.endMs) || range.endMs < range.startMs) return [];
      // Source data is padded for interpolation by the other export cadences.
      // An hourly frame keeps its real source timestamp and must remain inside
      // the user's exact bounds, including fractional-minute endpoints.
      const sorted = entries.filter(entry => {
        const time = entryTimeMs(entry);
        return Number.isFinite(time) && time >= range.startMs && time <= range.endMs;
      }).sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
      const usedKeys = new Set();
      const items = [];
      const hourMs = 60 * 60 * 1000;
      // UTC hour slots distinguish both occurrences of a repeated New York
      // hour and never invent a reading in the missing spring-forward hour.
      const firstSlotMs = Math.ceil(range.startMs / hourMs) * hourMs;
      for (let slotMs = firstSlotMs; slotMs <= range.endMs; slotMs += hourMs) {
        const match = findClosestExportEntryForSlot(sorted, slotMs, usedKeys, 31 * 60 * 1000);
        if (!match) continue;
        usedKeys.add(match.key);
        const exportEntry = {
          ...match.entry,
          observationInterval: "1hour",
          timelineIntervalMinutes: 60,
          exportInterval: "hourly"
        };
        const item = getDownloadFrameItemFromEntry(exportEntry, sourceSeries);
        if (item) items.push(item);
      }
      return items;
    }

    function getQuarterHourExportEntries(entries, range, sourceSeries = new Map()) {
      if (!Array.isArray(entries) || !entries.length || !range) return [];
      const byTime = new Map();
      const observedDates = new Set();
      const projected = entries.filter(entry => {
        if (entry.exportSourceMode && entry.exportSourceMode !== "observed") return true;
        if (entry.observedDate) observedDates.add(entry.observedDate);
        return false;
      });
      // The observed timeline decides which quarter hours actually exist.
      // In particular, the forecast's hourly interpolation cannot fill a gauge outage.
      observedDates.forEach(dateStr => {
        const canonical = buildObservedCanonicalSeries(getObservedDayRecord(dateStr), dateStr);
        sourceSeries.set(`observed:${dateStr}`, canonical);
        canonical.forEach(entry => {
          const time = entryTimeMs(entry);
          if (!entry.isDailyPeakOnly && Number.isFinite(getStageValue(entry)) &&
              time >= range.startMs && time <= range.endMs) {
            byTime.set(time, { ...entry, exportSourceMode: "observed" });
          }
        });
      });
      if (projected.length) {
        const quarterHourMs = 15 * 60 * 1000;
        const series = buildQuarterHourTimelineSeries(projected, {
          kind: projected[0].exportSourceMode,
          startMs: Math.ceil(range.startMs / quarterHourMs) * quarterHourMs,
          endMs: range.endMs,
          fillMissingSlots: false,
          maxGapMinutes: 75
        });
        const preferObserved = currentDataMode === "observed";
        series.forEach(entry => {
          const time = entryTimeMs(entry);
          if (!preferObserved || !byTime.has(time)) byTime.set(time, entry);
        });
      }
      return Array.from(byTime.values()).sort((a, b) => entryTimeMs(a) - entryTimeMs(b))
        .filter(entry => Number.isFinite(getStageValue(entry)));
    }

    function buildQuarterHourRangeFrameItems(entries, range, sourceSeries = new Map()) {
      return getQuarterHourExportEntries(entries, range, sourceSeries)
        .map(entry => {
          const exportEntry = {
            ...entry,
            observationInterval: "15min",
            timelineIntervalMinutes: 15,
            exportInterval: "15min"
          };
          return getDownloadFrameItemFromEntry(exportEntry, sourceSeries);
        })
        .filter(Boolean);
    }

    function buildDailyMaximumRangeFrameItems(entries, range, sourceSeries = new Map()) {
      if (!Array.isArray(entries) || !entries.length || !range) return [];
      const inRange = entries.filter(entry => {
        const time = entryTimeMs(entry);
        return Number.isFinite(time) && time >= range.startMs && time <= range.endMs && Number.isFinite(getStageValue(entry));
      });
      const daily = currentDataMode === "return-interval"
        ? buildReturnIntervalDailyMaximumSeries(inRange)
        : buildDailyMaximumSeries(inRange, { kind: "export" });
      return daily
        .map(entry => {
          const exportEntry = {
            ...entry,
            exportSourceMode: entry.exportSourceMode || "observed",
            observationInterval: "daily",
            timelineIntervalMinutes: 1440,
            exportInterval: "daily"
          };
          return getDownloadFrameItemFromEntry(exportEntry, sourceSeries);
        })
        .filter(Boolean);
    }

    function buildExportRangeFrameItems(entries, range, intervalValue = getDownloadIntervalValue()) {
      if (intervalValue === "daily") return buildDailyMaximumRangeFrameItems(entries, range);
      const timed = entries.filter(entry => !entry.isDailyPeakOnly);
      const dailyOnly = buildDailyMaximumRangeFrameItems(entries.filter(entry => entry.isDailyPeakOnly), range);
      const frames = intervalValue === "15min"
        ? buildQuarterHourRangeFrameItems(timed, range)
        : buildHourlyRangeFrameItems(timed, range);
      // Unknown peak times must never become interpolation endpoints or gain
      // an hourly/quarter-hour label merely because of the export selection.
      return [...frames, ...dailyOnly].sort((a, b) => entryTimeMs(a.entry) - entryTimeMs(b.entry));
    }


    async function withExportFrames(frameItems, onFrame, progressStart = 4, progressEnd = 82) {
      const total = Math.max(1, frameItems.length);
      exportFrameViewPrimed = false;
      throwIfExportCancelled();
      for (let i = 0; i < frameItems.length; i++) {
        const item = frameItems[i];
        throwIfExportCancelled();
        const pct = progressStart + ((i / total) * (progressEnd - progressStart));
        const message = `Rendering frame ${i + 1} of ${frameItems.length}...`;
        setDownloadStatus(message);
        setExportProgress(message, pct, false);
        await prepareExportFrame(item, { isFirstFrame: i === 0 });
        throwIfExportCancelled();
        const canvas = await captureExportCanvas();
        try {
          throwIfExportCancelled();
          await onFrame({ sequence: i, item, entry: item.entry, canvas });
          throwIfExportCancelled();
        } finally {
          canvas.width = 1;
          canvas.height = 1;
        }
        const donePct = progressStart + (((i + 1) / total) * (progressEnd - progressStart));
        setExportProgress(`Rendered frame ${i + 1} of ${frameItems.length}...`, donePct, false);
      }
    }

    function canvasToBlob(canvas, type = "image/png", quality) {
      return new Promise((resolve, reject) => {
        if (!canvas || typeof canvas.toBlob !== "function") {
          reject(new Error("Canvas export failed because this browser cannot create image blobs."));
          return;
        }
        canvas.toBlob(blob => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Canvas export failed because the map image could not be converted to a file."));
          }
        }, type, quality);
      });
    }

    function drawExportTimestampOnCanvas(ctx, canvas, entry) {
      const scale = getExportCaptureScale();
      const layout = getExportFooterLayout(canvas.width / scale, canvas.height / scale);
      const fontFamily = "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
      ctx.save();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      getExportTimestampRows(entry, layout).forEach(row => {
        ctx.font = `${row.weight} ${row.size * scale}px ${fontFamily}`;
        ctx.fillStyle = row.color;
        ctx.fillText(row.text, row.x * scale, (row.y + row.height / 2) * scale, row.width * scale);
      });
      ctx.restore();
    }

    function drawExportFloodOnCanvas(ctx, image, rect) {
      const layout = getExportFooterLayout(ctx.canvas.width, ctx.canvas.height);
      // Raster bounds can extend beyond the map; never paint into the footer.
      ctx.save();
      ctx.beginPath();
      ctx.rect(layout.map.x, layout.map.y, layout.map.width, layout.map.height);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(1, overlayOpacity));
      ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
      ctx.restore();
    }

    function getExportCaptureScale() {
      const dpr = Number(window.devicePixelRatio) || 1;
      return Math.max(1, Math.min(EXPORT_CAPTURE_SCALE, dpr > 1 ? dpr : EXPORT_CAPTURE_SCALE));
    }

    function getExportOverlayRect(mapInstance) {
      if (!mapInstance || !floodLatLngBounds) return null;
      // The fast compositor only supports axis-aligned image rectangles. A
      // world-file raster is captured through Leaflet so its four-corner warp
      // remains spatially correct in every exported frame.
      if (exportFloodLayer?._worldFileAffine) return null;
      const scale = getExportCaptureScale();
      const nw = mapInstance.latLngToContainerPoint(floodLatLngBounds.getNorthWest());
      const se = mapInstance.latLngToContainerPoint(floodLatLngBounds.getSouthEast());
      return {
        x: Math.round(nw.x * scale),
        y: Math.round(nw.y * scale),
        width: Math.round((se.x - nw.x) * scale),
        height: Math.round((se.y - nw.y) * scale)
      };
    }


    async function captureFastGifBaseCanvas(firstItem) {
      await ensureExportMunicipalBoundary();
      await prepareExportRoadNames();
      const mapInstance = ensureExportMap();
      applyExportStageAspect(getDownloadAspectValue());
      mapInstance.invalidateSize(false);
      updateExportLegend(firstItem?.entry);
      updateExportBoundaryVisibility();
      await updateExportParcelsLayer();
      fitExportMapToSelectedExtent(mapInstance);
      updateExportRoadLayerAppearance();

      if (exportFloodLayer && mapInstance.hasLayer(exportFloodLayer)) {
        mapInstance.removeLayer(exportFloodLayer);
      }
      const timestamp = document.getElementById("exportTimestampLabel");
      const legend = document.getElementById("exportLegendDock");
      const logoStrip = document.getElementById("exportLogoStrip");
      const previousTimestampVisibility = timestamp?.style.visibility || "";
      const previousLegendVisibility = legend?.style.visibility || "";
      const previousLogoVisibility = logoStrip?.style.visibility || "";
      let baseCanvas;
      try {
        if (timestamp) timestamp.style.visibility = "hidden";
        if (legend) legend.style.visibility = "hidden";
        if (logoStrip) logoStrip.style.visibility = "hidden";
        await waitForExportMapReady(80);
        await waitForStableRender();
        baseCanvas = await captureExportCanvas({ omitRoadLabels: exportUsesScalableRoadLabels() });
      } finally {
        // A cancelled/failed capture must not hide chrome in later exports.
        if (timestamp) timestamp.style.visibility = previousTimestampVisibility;
        if (legend) legend.style.visibility = previousLegendVisibility;
        if (logoStrip) logoStrip.style.visibility = previousLogoVisibility;
      }
      let mapForegroundCanvas, roadLabelsCanvas, chromeCanvas;
      try {
        mapForegroundCanvas = await captureExportMapForegroundCanvas();
        roadLabelsCanvas = await captureExportRoadLabelsCanvas(baseCanvas);
        chromeCanvas = await captureExportChromeCanvas();
        updateExportTimestampLabel(firstItem?.entry || null);
        return { baseCanvas, overlayRect: getExportOverlayRect(mapInstance), mapForegroundCanvas, roadLabelsCanvas, chromeCanvas };
      } catch (error) {
        [baseCanvas, mapForegroundCanvas, roadLabelsCanvas, chromeCanvas].filter(Boolean).forEach(canvas => {
          canvas.width = 1;
          canvas.height = 1;
        });
        throw error;
      }
    }

    async function addFastCompositeGifFrames(gif, frameItems, progressStart = 4, progressEnd = 96) {
      const total = Math.max(1, frameItems.length);
      throwIfExportCancelled();
      const captureFrames = () => withExportFrames(frameItems, async ({ canvas }) => {
        await gif.addFrame(canvas, { delay: getGifFrameDelayMs() });
      }, progressStart, progressEnd);
      // Palette initialization already mounted the first export frame. An
      // affine raster needs per-frame Leaflet capture to retain its geometry.
      if (exportFloodLayer?._worldFileAffine) return captureFrames();
      const {
        baseCanvas,
        overlayRect,
        mapForegroundCanvas,
        roadLabelsCanvas,
        chromeCanvas
      } = await captureFastGifBaseCanvas(frameItems[0]);
      const frameCanvas = document.createElement("canvas");
      try {
        throwIfExportCancelled();
        frameCanvas.width = baseCanvas.width;
        frameCanvas.height = baseCanvas.height;
        const ctx = frameCanvas.getContext("2d", { alpha: false, willReadFrequently: false });
        if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; }
        if (!ctx || !overlayRect) {
          await captureFrames();
          return;
        }
        for (let i = 0; i < frameItems.length; i++) {
          const item = frameItems[i];
          throwIfExportCancelled();
          const pct = progressStart + ((i / total) * (progressEnd - progressStart));
          const message = `Encoding frame ${i + 1} of ${frameItems.length}...`;
          if (i === 0 || i === frameItems.length - 1 || i % EXPORT_PROGRESS_UPDATE_EVERY === 0) {
            setDownloadStatus(message);
            setExportProgress(message, pct, false);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(baseCanvas, 0, 0);
          {
            const overlayImg = await getExportFrameImage(item);
            drawExportFloodOnCanvas(ctx, overlayImg, overlayRect);
          }
          if (mapForegroundCanvas) ctx.drawImage(mapForegroundCanvas, 0, 0, frameCanvas.width, frameCanvas.height);
          if (roadLabelsCanvas) ctx.drawImage(roadLabelsCanvas, 0, 0, frameCanvas.width, frameCanvas.height);
          if (chromeCanvas) ctx.drawImage(chromeCanvas, 0, 0, frameCanvas.width, frameCanvas.height);
          drawExportTimestampOnCanvas(ctx, frameCanvas, item.entry);
          await gif.addFrame(frameCanvas, { delay: getGifFrameDelayMs() });
          throwIfExportCancelled();
          const donePct = progressStart + (((i + 1) / total) * (progressEnd - progressStart));
          if (i === frameItems.length - 1 || i % EXPORT_PROGRESS_UPDATE_EVERY === 0) {
            setExportProgress(`Encoded frame ${i + 1} of ${frameItems.length}...`, donePct, false);
          }
          if (i % 8 === 7) await wait(0);
        }
      } finally {
        [baseCanvas, mapForegroundCanvas, roadLabelsCanvas, chromeCanvas, frameCanvas].filter(Boolean).forEach(canvas => {
          canvas.width = 1;
          canvas.height = 1;
        });
      }
    }

    async function buildStableExportGifPalette(firstItem, workerScript, aspectConfig, gifQuality) {
      throwIfExportCancelled();
      setDownloadStatus("Locking GIF key colors...");
      setExportProgress("Locking GIF key colors...", 4, false);
      exportFrameViewPrimed = false;
      await prepareExportFrame(firstItem, { isFirstFrame: true });
      throwIfExportCancelled();

      const paletteCanvas = await captureExportCanvas();
      const exportScale = getExportCaptureScale();
      let paletteGif;
      try {
        paletteGif = createStreamingGifEncoder({
          quality: gifQuality,
          workerScript,
          width: Math.round(aspectConfig.width * exportScale),
          height: Math.round(aspectConfig.height * exportScale),
          dither: EXPORT_GIF_DITHER,
          globalPalette: true,
        }, 1);
        activeGifExport = paletteGif;
        await paletteGif.addFrame(paletteCanvas, { delay: 1 });
        throwIfExportCancelled();
        const palette = paletteGif.getGlobalPalette();
        if (!palette || typeof palette.length !== "number" || palette.length < 3) {
          throw new Error("Could not create a stable GIF color palette.");
        }
        return Array.from(palette);
      } finally {
        if (activeGifExport === paletteGif) activeGifExport = null;
        paletteGif?.dispose();
        paletteCanvas.width = 1;
        paletteCanvas.height = 1;
      }
    }

    async function exportGif(frameItems) {
      throwIfExportCancelled();
      if (typeof Worker === "undefined") {
        throw new Error("This browser cannot encode GIF images.");
      }
      const aspectConfig = applyExportStageAspect(getDownloadAspectValue());
      const items = frameItems.slice(0, getDownloadFrameLimit());
      if (!items.length) throw new Error("No frames are available for export.");
      setDownloadStatus(`Preparing ${aspectConfig.label} GIF...`);
      setExportProgress(`Preparing ${aspectConfig.label} GIF...`, 2, false);
      const workerScript = await getGifWorkerUrl();
      throwIfExportCancelled();

      const gifQuality = EXPORT_GIF_QUALITY;

      const exportScale = getExportCaptureScale();
      const stableGlobalPalette = await buildStableExportGifPalette(items[0], workerScript, aspectConfig, gifQuality);
      throwIfExportCancelled();
      const gif = createStreamingGifEncoder({
        quality: gifQuality,
        workerScript,
        width: Math.round(aspectConfig.width * exportScale),
        height: Math.round(aspectConfig.height * exportScale),
        dither: EXPORT_GIF_DITHER,
        // Use the same precomputed palette for every frame, including frame one. This keeps
        // static chrome—especially the flood-depth key—pixel-stable throughout the GIF.
        globalPalette: stableGlobalPalette,
      }, items.length);
      activeGifExport = gif;
      try {
        await addFastCompositeGifFrames(gif, items, 8, 96);
        throwIfExportCancelled();
        const blob = gif.finish();
        setExportProgress("Starting GIF download...", 99, false);
        downloadBlob(blob, `${getExportBaseName(items)}.gif`);
      } finally {
        gif.dispose();
        if (activeGifExport === gif) activeGifExport = null;
      }
    }

    async function exportPng(frameItems) {
      throwIfExportCancelled();
      const aspectConfig = applyExportStageAspect(getDownloadAspectValue());
      const items = frameItems.slice(0, EXPORT_PNG_SELECTION_LIMIT);
      setDownloadStatus(`Preparing ${items.length} PNG frame${items.length === 1 ? "" : "s"}...`);
      setExportProgress(`Preparing ${aspectConfig.label} PNG export...`, 2, false);

      if (items.length === 1) {
        await withExportFrames(items, async ({ canvas, entry, sequence }) => {
          const blob = await canvasToBlob(canvas, "image/png");
          throwIfExportCancelled();
          downloadBlob(blob, `${getExportBaseName(items)}-${getSafeFrameStamp(entry, sequence)}.png`);
        }, 8, 94);
        return;
      }

      if (typeof JSZip === "undefined") {
        throw new Error("PNG zip export library did not load.");
      }
      const zip = new JSZip();
      await withExportFrames(items, async ({ canvas, entry, sequence }) => {
        const blob = await canvasToBlob(canvas, "image/png");
        throwIfExportCancelled();
        zip.file(`${String(sequence + 1).padStart(2, "0")}-${getSafeFrameStamp(entry, sequence)}.png`, blob);
        throwIfExportCancelled();
      }, 8, 76);
      setDownloadStatus("Packaging PNG files...");
      setExportProgress("Packaging PNG files...", 82, false);
      const zipBlob = await zip.generateAsync({ type: "blob", compression: "STORE" }, metadata => {
        throwIfExportCancelled();
        const pct = 82 + ((Number(metadata.percent) || 0) * 0.16);
        setExportProgress(`Packaging PNG files... ${Math.round(metadata.percent || 0)}%`, pct, false);
      });
      throwIfExportCancelled();
      downloadBlob(zipBlob, `${getExportBaseName(items)}-pngs.zip`);
    }

    async function downloadCurrentSelection() {
      if (exportInProgress) return;
      stopPlayback();
      if (getDownloadScopeValue() === "current" && floodFrameState !== "ready") {
        setDownloadStatus("Wait for a valid flood map before exporting this selection.", true);
        return;
      }
      syncDownloadRangeInputs(false);
      const format = getDownloadFormatValue();
      const validation = validateDownloadRangeForExport();
      if (!validation.ok) {
        const popupTitle = validation.reason === "range-too-long"
          ? "Time range too long"
          : "Check export range";
        // Preview preparation can outlast the activating click and disable
        // this button briefly. Restore the warning to the actual action.
        showExportDateOrderPopup(validation.message, popupTitle, document.getElementById("downloadBtn"));
        updateDownloadSummary();
        return;
      }

      const needsArchive = getDownloadScopeValue() !== "current" && exportRangeNeedsObservedArchive(validation.range);
      // Close the settings dialog before showing progress so its focus/inert
      // isolation cannot disable the progress Cancel button during preparation.
      setDownloadModalOpen(false);
      setDownloadBusy(true, "Preparing export...");
      try {
        if (needsArchive) {
          await awaitRasterRequest(ensureExportArchiveAvailability());
          throwIfExportCancelled();
          const availableValidation = validateDownloadRangeForExport();
          if (!availableValidation.ok) throw new Error(availableValidation.message);
          try {
            await awaitRasterRequest(ensureObservedArchiveRange(validation.range.startDate, validation.range.endDate));
          } catch (error) {
            throwIfExportCancelled();
            throw new Error("The selected tide-archive year could not be loaded. Please try again.", { cause: error });
          }
        }
        throwIfExportCancelled();
        let frameItems = getDownloadFrameItems();
        if (format === "png" && frameItems.length > EXPORT_PNG_SELECTION_LIMIT) {
          frameItems = frameItems.slice(0, EXPORT_PNG_SELECTION_LIMIT);
          toast(`PNG export is limited to ${EXPORT_PNG_SELECTION_LIMIT} frames.`);
        }
        if (!frameItems.length) throw new Error("No frames are available for export.");
        const label = format === "png" ? "PNG" : `${getDownloadAspectValue()} GIF`;
        const message = `Preparing ${label} export with ${frameItems.length} frame${frameItems.length === 1 ? "" : "s"}...`;
        setDownloadStatus(message);
        setExportProgress(message, 1);
        await awaitRasterRequest(ensureExportLibraries(format, frameItems.length));
        throwIfExportCancelled();
        if (format === "png") {
          await exportPng(frameItems);
        } else {
          await exportGif(frameItems);
        }
        const doneMessage = `Downloaded ${format.toUpperCase()} export.`;
        setDownloadStatus(doneMessage);
        finishExportProgress(doneMessage, false);
      } catch (err) {
        if (isExportCancelledError(err)) {
          const cancelMessage = "Export cancelled.";
          setDownloadStatus(cancelMessage, false);
          finishCancelledExportProgress(cancelMessage);
        } else {
          console.error(err);
          const friendlyMessage = getFriendlyExportError(err, format);
          toast(friendlyMessage);
          setDownloadStatus(friendlyMessage, true);
          finishExportProgress(friendlyMessage, true);
        }
      } finally {
        setDownloadBusy(false);
        updateDownloadSummary();
      }
    }

    function setFloodFrameStatus(message, state = "info") {
      if (state === "loading" || (state === "info" && /^Loading\b/i.test(String(message || "")))) message = "";
      if (state === "info") message = String(message || "").split(" • ").filter(note => note !== "Interpolated" && note !== `${TOWN_CONFIG.site.gaugeName} USGS`).join(" • ");
      const status = document.getElementById("floodFrameStatus");
      if (!status) return;
      status.dataset.frameMessage = String(message || "");
      status.dataset.frameState = state;
      scheduleForecastFreshnessNotice();
    }

    function updateFloodFrameStatus() {
      const status = document.getElementById("floodFrameStatus");
      if (!status) return;
      const freshness = currentDataMode === "forecast" ? getForecastFreshness(getForecastSourceForNotice()) : null;
      const forecastNotice = freshness?.state === "expired"
        ? `Forecast expired ${formatFixedESTFromUtc(freshness.timestamp, true)}. Select Forecast to refresh.`
        : freshness?.state === "stale"
        ? `Forecast from ${formatFixedESTFromUtc(freshness.timestamp, true)} is over 72 hours old. Select Forecast to check for an update.`
        : "";
      const message = [forecastNotice, status.dataset.frameMessage].filter(Boolean).join(" ");
      const timeline = document.getElementById("timelineDock");
      const top = timeline?.getBoundingClientRect().top;
      if (Number.isFinite(top)) status.style.setProperty("--flood-status-bottom", `${Math.max(24, window.innerHeight - top + 70)}px`);
      if (status.textContent !== message) status.textContent = message;
      status.dataset.state = freshness?.state === "expired" ? "error" : status.dataset.frameState || "info";
      status.hidden = !message;
    }

    async function decodeFloodFrameImage(image) {
      if (!image || !image.complete || !image.naturalWidth) return false;
      if (typeof image.decode === "function") {
        try { await image.decode(); } catch (_) { return false; }
      }
      return image.complete && image.naturalWidth > 0;
    }

    async function renderFloodFrameWithRetry(renderFrame, token) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (token !== lastRenderToken) return false;
        try {
          if (await renderFrame()) return token === lastRenderToken;
        } catch (error) {
          if (token !== lastRenderToken) return false;
          if (attempt === 1) console.warn("The selected flood frame could not load.", error);
        }
        if (token !== lastRenderToken) return false;
        if (attempt === 0) {
          document.body.dataset.floodFrameRecovery = "retrying";
          await new Promise(resolve => window.setTimeout(resolve, 250));
        }
      }
      return false;
    }

    function reportFloodFrameFailure() {
      // A previous time is safe to keep only if it still matches the controls
      // and the committed selection. Mode changes can replace the entire series.
      const shown = currentFloodLayer?._floodmapperFrame;
      if (shown && (shown.dataMode !== currentDataMode || shown.overlayMode !== currentOverlayMode ||
          shown.entry !== currentSeriesHours[currentHourIndex])) {
        clearFloodLayer();
      }
      const retained = Boolean(currentFloodLayer && map?.hasLayer(currentFloodLayer));
      if (typeof floodFrameState !== "undefined") floodFrameState = "failed";
      document.body.dataset.floodFrame = "failed";
      document.body.dataset.floodFrameRecovery = "failed";
      setFloodFrameStatus(retained
        ? "Selected time unavailable. Showing the previous time. Select a time to retry."
        : "Flood layer unavailable. Select the map or time again to retry.", "error");
      if (!retained && typeof markInitialFloodFrameFailed === "function") markInitialFloodFrameFailed();
      if (typeof stopPlayback === "function") stopPlayback();
    }

    function waitForRecoveryFloodLayer(layer, token, onReady) {
      return new Promise(resolve => {
        let settled = false;
        let handlingLoad = false;
        let timeout = null;
        const finish = ready => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          layer.off("load", handleLoad);
          layer.off("error", handleError);
          layer.off("remove", handleRemove);
          if (!ready) {
            if (pendingFloodLayer === layer) pendingFloodLayer = null;
            preloadPromiseCache.delete(layer._url);
            if (typeof disposeFloodLayer === "function") disposeFloodLayer(layer);
            else {
              if (map.hasLayer(layer)) map.removeLayer(layer);
              const image = layer.getElement();
              if (image) image.src = "";
            }
          }
          resolve(ready);
        };
        const handleLoad = async () => {
          if (handlingLoad) return;
          handlingLoad = true;
          if (settled || token !== lastRenderToken) return finish(false);
          if (!await decodeFloodFrameImage(layer.getElement())) return finish(false);
          await new Promise(requestAnimationFrame);
          if (settled || token !== lastRenderToken || !map.hasLayer(layer)) return finish(false);
          try {
            const ready = await onReady();
            if (ready === false || settled || token !== lastRenderToken || !map.hasLayer(layer)) return finish(false);
            finish(true);
          }
          catch (error) { console.warn("The flood image could not be displayed.", error); finish(false); }
        };
        const handleError = () => finish(false);
        const handleRemove = () => { if (currentFloodLayer !== layer) finish(false); };
        layer.on("load", handleLoad);
        layer.on("error", handleError);
        layer.on("remove", handleRemove);
        timeout = window.setTimeout(() => finish(false), 20000);
        try {
          layer.addTo(map);
          const image = layer.getElement();
          if (image?.complete && image.naturalWidth) void handleLoad();
        } catch (_) { finish(false); }
      });
    }

    function cancelPendingFloodFrame(invalidate = true) {
      if (invalidate) ++lastRenderToken;
      cancelTimelineSelection();
      requestedTimelineSelection = null;
      const pending = pendingFloodLayer;
      pendingFloodLayer = null;
      if (pending && pending !== currentFloodLayer && map?.hasLayer(pending)) {
        if (typeof disposeFloodLayer === "function") disposeFloodLayer(pending);
        else map.removeLayer(pending);
      }
      if (typeof floodFrameState !== "undefined") floodFrameState = "loading";
      document.body.dataset.floodFrame = "loading";
      if (persistentDepthQueryContext?.kind === "physics") updatePersistentDepthQueryPopup();
      if (typeof setFloodFrameStatus === "function") setFloodFrameStatus("", "loading");
      return lastRenderToken;
    }

    function clearFloodLayer() {
      floodFrameState = "unavailable";
      document.body.dataset.floodFrame = floodFrameState;
      if (persistentDepthQueryContext?.kind === "physics") updatePersistentDepthQueryPopup();
      renderedFloodPixelCache = null;
      if (pendingFloodLayer && map?.hasLayer(pendingFloodLayer)) map.removeLayer(pendingFloodLayer);
      if (currentFloodLayer && map?.hasLayer(currentFloodLayer)) map.removeLayer(currentFloodLayer);
      pendingFloodLayer = null;
      currentFloodLayer = null;
      updateNsiStructureImpactLayer();
      updatePersistentDepthQueryPopup();
      scheduleRasterObjectUrlCleanup();
    }

    function applyOverlayOpacity() {
      if (currentFloodLayer?.setOpacity) currentFloodLayer.setOpacity(overlayOpacity);
    }

    function formatFixedESTFromUtc(isoString, includeYear = false) {
      if (!isoString) return "--";
      const d = new Date(isoString);
      if (Number.isNaN(d.getTime())) return "--";
      const parts = getNyParts(d);
      if (!parts) return "--";
      const year = includeYear ? `, ${parts.year}` : "";
      // Some browsers supply a numeric GMT offset instead of the local abbreviation.
      const zone = /^E[SD]?T$/.test(parts.timeZoneName) ? parts.timeZoneName : "";
      return `${MONTH_NAMES[Number(parts.month) - 1]} ${Number(parts.day)}${year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod || ""} ${zone}`.replace(/\s+/g, " ").trim();
    }

function parseStoredESTToDate(timeEST) {
      return parseStoredLocalNyToDate(timeEST);
    }

    function formatReturnStormOffset(entry, options = {}) {
      const offset = Number(entry?.offsetHours);
      if (!Number.isFinite(offset)) return "Synthetic storm";
      if (Math.abs(offset) < 1e-8) return options.compact ? "Storm peak" : "Storm Peak • First High Tide";
      const absolute = Math.abs(offset);
      const value = Number.isInteger(absolute)
        ? String(absolute)
        : absolute.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
      return `${value} hr ${offset < 0 ? "before" : "after"} peak`;
    }

    function formatHourEntryTime(entry) {
      if (entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) return `${formatSelectedObservedDate(entry.observedDate)} • Peak time unknown`;
      if (entry?.topTideDateOnly) return formatTopTideDateLabelFromEntry(entry);
      if (entry?.returnIntervalYears) return formatReturnStormOffset(entry);
      const d = getEntryESTDate(entry);
      if (!d) return "--";
      return formatFixedESTFromUtc(d.toISOString());
    }

    function formatSnapshotTime(entry) {
      if (entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) return `${formatSelectedObservedDate(entry.observedDate)} • Peak time unknown`;
      if (entry?.topTideDateOnly) return formatTopTideDateLabelFromEntry(entry);
      if (entry?.returnIntervalYears) return formatReturnStormOffset(entry);
      const est = getEntryESTDate(entry);
      if (!est) return "--";
      return getNyDateTimeLabel(est, { includeWeekday: true, includeDate: true, includeZone: false, compact: false });
    }

function getEntryESTDate(entry) {
      // Calendar ordering anchor only, never an asserted observation timestamp.
      if (entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) return parseStoredLocalNyToDate(`${entry.observedDate}T00:00`);
      const d = entry?.timeUtc
        ? new Date(entry.timeUtc)
        : entry?.displayTimeUtc
          ? new Date(entry.displayTimeUtc)
          : entry?.displayTimeEST
            ? parseStoredESTToDate(entry.displayTimeEST)
            : entry?.displayTimeEst
              ? parseStoredESTToDate(entry.displayTimeEst)
              : entry?.timeEST
                ? parseStoredESTToDate(entry.timeEST)
                : (entry?.timeEst ? parseStoredESTToDate(entry.timeEst) : null);
      if (!d || Number.isNaN(d.getTime())) return null;
      return d;
    }

    function formatTimelineBubbleText(entry) {
      if (entry?.isDailyPeakOnly && entry.peakTimeKnown !== true) return isMobileTimeline() ? "Daily peak only" : `${formatSelectedObservedDate(entry.observedDate)} • Daily peak only`;
      if (entry?.topTideDateOnly) return formatTopTideDateLabelFromEntry(entry);
      if (entry?.returnIntervalYears) return formatReturnStormOffset(entry, { compact: true });
      const est = getEntryESTDate(entry);
      if (!est) return "--";
      const parts = getNyParts(est);
      if (!parts) return "--";
      const minuteText = parts.minute === "00" ? "" : `:${parts.minute}`;
      const time = `${parts.hour}${minuteText} ${parts.dayPeriod || ""}`.trim();
      if (isMobileTimeline()) {
        return `<span class="timeline-sr-date">${formatTimelineDayLabel(entry)} · </span>${time}`;
      }
      return `${parts.weekday} ${Number(parts.day)} · ${time}`.replace(/\s+/g, " ").trim();
    }

    function formatTimelineDayLabel(entry) {
      if (entry?.topTideDateOnly) return formatTopTideDateLabelFromEntry(entry);
      if (entry?.returnIntervalYears) {
        return `Day ${getReturnIntervalStormDay(Number(entry.offsetHours))}`;
      }
      const est = getEntryESTDate(entry);
      if (!est) return "--";
      const parts = getNyParts(est);
      if (!parts) return "--";
      return `${parts.weekday} ${Number(parts.day)}`;
    }

    function sameEntryESTDay(a, b) {
      if (a?.returnIntervalYears || b?.returnIntervalYears) {
        if (!(a?.returnIntervalYears && b?.returnIntervalYears)) return false;
        return getReturnIntervalStormDay(Number(a.offsetHours)) === getReturnIntervalStormDay(Number(b.offsetHours));
      }
      const da = getEntryESTDate(a);
      const db = getEntryESTDate(b);
      if (!da || !db) return false;
      const pa = getNyParts(da);
      const pb = getNyParts(db);
      if (!pa || !pb) return false;
      return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day;
    }

    function positionTimelineBubble() {
      if(document.body.hasAttribute("data-county-viewport")) return;
      const dock = document.getElementById("timelineDock");
      const slider = document.getElementById("hourSlider");
      const bubble = document.getElementById("timelineBubble");
      if (!dock || !slider || !bubble || !currentSeriesHours.length) return;

      const min = Number(slider.min) || 0;
      const max = Number(slider.max) || 0;
      const pct = max > min ? (currentHourIndex - min) / (max - min) : 0.5;
      const dockRect = dock.getBoundingClientRect();
      const sliderRect = slider.getBoundingClientRect();
      const thumbSize = parseFloat(getComputedStyle(slider).getPropertyValue("--nww-thumb-size")) || 16;
      const usableWidth = Math.max(0, sliderRect.width - thumbSize);
      const x = (sliderRect.left - dockRect.left) + (thumbSize / 2) + (pct * usableWidth);
      const bubbleHalf = Math.max(72, (bubble.offsetWidth / 2) + 8);
      const safe = Math.max(bubbleHalf, Math.min(dockRect.width - bubbleHalf, x));
      bubble.style.left = `${safe}px`;
    }

    function fitTextToSingleLine(el, maxPx, minPx = 11) {
      if (!el) return;
      el.style.fontSize = `${maxPx}px`;
      while (el.scrollWidth > el.clientWidth + 1 && maxPx > minPx) {
        maxPx -= 0.5;
        el.style.fontSize = `${maxPx}px`;
      }
    }

    function fitSnapshotTimeText() {
      const timeEl = document.getElementById("timeText");
      if (!timeEl) return;
      timeEl.style.fontSize = "";
      const observed = document.body.classList.contains("observed-mode");
      fitTextToSingleLine(timeEl, observed ? 17 : 20, 11.5);
    }

    function getTimelineClockMinutes(entry) {
      if (entry?.isDailyPeakOnly || entry?.topTideDateOnly) return null;
      if (entry?.returnIntervalYears) return ((Number(entry.offsetHours) * 60 % 1440) + 1440) % 1440;
      const date = getEntryESTDate(entry);
      const parts = date && getNyParts(date);
      if (!parts) return null;
      const hour = Number(parts.hour) % 12 + (parts.dayPeriod === "PM" ? 12 : 0);
      return hour * 60 + Number(parts.minute);
    }

    function getTimelineDaySelection(start, end) {
      // Compare the same local clock time across days, clamping partial days
      // to their nearest available sample. Daily maxima keep their own peak.
      const selectedIndex = getTimelineNavigationIndex();
      if (selectedIndex >= start && selectedIndex <= end) return selectedIndex;
      const minute = getTimelineClockMinutes(currentSeriesHours[selectedIndex]);
      if (minute == null || !Number.isFinite(minute)) return start;
      let selected = start, distance = Infinity;
      for (let index = start; index <= end; index++) {
        const candidate = getTimelineClockMinutes(currentSeriesHours[index]);
        if (candidate == null || !Number.isFinite(candidate)) continue;
        const delta = Math.abs(candidate - minute);
        if (delta < distance) { selected = index; distance = delta; }
      }
      return selected;
    }

    function revealTimelineDay(button, wrap) {
      if (!button) return;
      requestAnimationFrame(() => {
        if (!wrap.contains(button) || !button.classList.contains("active") || wrap.scrollWidth <= wrap.clientWidth) return;
        const stripLeft = wrap.getBoundingClientRect().left + wrap.clientLeft;
        const selected = button.getBoundingClientRect();
        const clippedLeft = selected.left - stripLeft;
        const clippedRight = selected.right - (stripLeft + wrap.clientWidth);
        // Scroll the day strip without changing the page or map position.
        if (clippedLeft < -1) wrap.scrollLeft += clippedLeft;
        else if (clippedRight > 1) wrap.scrollLeft += clippedRight;
      });
    }

    let timelineDayCache = null;
    function renderTimelineDays() {
      const wrap = document.getElementById("timelineDayTabs");
      if (!wrap) return;
      const compact = isMobileTimeline();
      const cacheKey = `${currentDataMode}:${currentOverlayMode}:${compact}`;
      if (timelineDayCache?.series === currentSeriesHours && timelineDayCache.key === cacheKey) {
        const timeChanged = timelineDayCache.hour !== currentHourIndex;
        timelineDayCache.hour = currentHourIndex;
        for (const {button, start, end} of timelineDayCache.groups) {
          const active = currentHourIndex >= start && currentHourIndex <= end;
          if (button.classList.contains("active") !== active) {
            button.classList.toggle("active", active);
            button.setAttribute("aria-current", String(active));
          }
          if (active && compact && timeChanged) revealTimelineDay(button, wrap);
        }
        return;
      }
      wrap.innerHTML = "";
      timelineDayCache = {series: currentSeriesHours, key: cacheKey, hour: currentHourIndex, groups: []};
      if (!currentSeriesHours.length) return;

      const groups = [];
      let startIndex = 0;
      for (let i = 1; i <= currentSeriesHours.length; i++) {
        if (i === currentSeriesHours.length || !sameEntryESTDay(currentSeriesHours[i - 1], currentSeriesHours[i])) {
          groups.push({
            start: startIndex,
            end: i - 1,
            label: formatTimelineDayLabel(currentSeriesHours[startIndex]),
            hours: (i - startIndex)
          });
          startIndex = i;
        }
      }

      const lastFrame = currentSeriesHours.length - 1;
      groups.forEach(group => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "timeline-day";
        const gaugeInoperable = currentDataMode === "observed" && hasDisplayedLongGaugeOutage(currentSeriesHours, group.start, group.end);
        btn.classList.toggle("gauge-inoperable", gaugeInoperable);
        const label = document.createElement("span");
        label.className = "timeline-day-label";
        label.textContent = gaugeInoperable ? "Gauge inoperable" : group.label;
        btn.appendChild(label);
        if (gaugeInoperable) {
          const outageHours = getDisplayedGaugeOutageHours(currentSeriesHours, group.start, group.end);
          btn.setAttribute("aria-label", `Gauge inoperable for more than ${GAUGE_OUTAGE_THRESHOLD_HOURS} hours`);
          btn.title = `${outageHours.toFixed(0)} consecutive hours without a usable ${TOWN_CONFIG.observed?.gaugeOutageLabel ?? TOWN_CONFIG.site.gaugeName} gauge level`;
        }
        // The first and last frames occupy half a slider interval.
        const timelineFrameWeight = lastFrame
          ? Math.min(lastFrame, group.end + 0.5) - Math.max(0, group.start - 0.5) : 1;
        btn.dataset.start = String(group.start);
        btn.dataset.end = String(group.end);
        btn.style.setProperty("--shorely-timeline-frame-weight", String(timelineFrameWeight));
        if (lastFrame) btn.style.setProperty("--day-center", String((group.start + group.end) / (2 * lastFrame)));
        // Inline priority survives the town/reference styles' equal-flex rules.
        btn.style.setProperty("flex", "var(--shorely-timeline-day-flex, 1) 1 0", "important");
        const tideGradient = gaugeInoperable ? null : buildTimelineGroupGradient(group.start, group.end, compact);
        if (tideGradient) {
          btn.style.setProperty("--timeline-day-gradient", tideGradient);
          btn.style.backgroundImage = `linear-gradient(180deg, rgba(10,18,32,.18), rgba(10,18,32,.18)), ${tideGradient}`;
        } else if (gaugeInoperable) {
          btn.style.backgroundImage = "none";
        }
        const active = currentHourIndex >= group.start && currentHourIndex <= group.end;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-current", String(active));
        timelineDayCache.groups.push({button: btn, start: group.start, end: group.end});
        btn.addEventListener("click", () => {
          stopPlayback();
          renderHour(getTimelineDaySelection(group.start, group.end)).catch(err => toast(err.message));
        });
        wrap.appendChild(btn);
        if (active) revealTimelineDay(btn, wrap);
      });
    }

    function getRawStageValue(entry) {
      if (!entry) return null;
      // Validate primitive values before coercion; town datum adjustment runs once downstream.
      const readRawStage = value => {
      if (value == null || typeof value === "boolean" ||
          (typeof value !== "number" && typeof value !== "string") ||
          (typeof value === "string" && !value.trim())) return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
      };
      const keys = [
        "navd88StageFt",
        "stageFt",
        "value",
        "waterLevel",
        "waterLevelFt",
        "waterLevelNAVD88",
        "waterLevelNavd88",
        "navd88",
        "NAVD88",
        "navd88_ft",
        "navd88Ft",
        "stage_navd88_ft",
        "stageNAVD88",
        "stageNavd88",
        "water_level",
        "water_level_ft",
        "water_level_navd88",
        "wl_navd88_ft"
      ];
      for (const key of keys) {
        if (entry[key] == null || entry[key] === "") continue;
        const n = readRawStage(entry[key]);
        if (Number.isFinite(n)) return n;
      }

      for (const key of Object.keys(entry)) {
        const k = key.toLowerCase();
        if (!/(navd|stage|water|level|height)/.test(k)) continue;
        if (/(peak|max|min|hour|index|rank|date|time|class|source)/.test(k)) continue;
        // Explicit alternate-datum values are not a NAVD88 fallback.
        if (/(mllw|mhhw|mhw|mlw|msl|ngvd)/.test(k)) continue;
        if (entry[key] == null || entry[key] === "") continue;
        const n = readRawStage(entry[key]);
        if (Number.isFinite(n)) return n;
      }
      return null;
    }

    function getStageValue(entry) {
      const raw = getRawStageValue(entry);
      return raw == null ? null : normalizeStageValue(raw);
    }

    function classifyFloodStage(stageValue) {
      const n = Number(stageValue);
      if (!Number.isFinite(n)) return "none";
      if (n < MINOR_FLOOD_FT) return "none";
      if (n < MODERATE_FLOOD_FT) return "minor";
      if (n < MAJOR_FLOOD_FT) return "moderate";
      return "major";
    }

    function classifyFloodEntries(entries = []) {
      let severity = "none";
      const rank = { none: 0, minor: 1, moderate: 2, major: 3 };
      entries.forEach(entry => {
        const next = classifyFloodStage(getStageValue(entry));
        if ((rank[next] || 0) > (rank[severity] || 0)) severity = next;
      });
      return severity;
    }

    function buildNotes(rawStage, matchedStage) {
      const notes = [];
      if (!Number.isFinite(rawStage) || !Number.isFinite(matchedStage)) return "";
      if (rawStage > MAX_STAGE) {
        notes.push(`The adjusted water level was above the published range and the raster call was clamped to ${matchedStage.toFixed(1)} ft NAVD88.`);
      } else if (rawStage < MIN_STAGE) {
        notes.push(`The adjusted water level was below the published range and the raster call was clamped to ${matchedStage.toFixed(1)} ft NAVD88.`);
      }
      return notes.join(" ");
    }

    function getPeakHourIndex(hours = currentSeriesHours) {
      if (!hours.length) return 0;
      let maxIndex = 0;
      let maxVal = -Infinity;
      hours.forEach((h, i) => {
        const v = getStageValue(h);
        if (Number.isFinite(v) && v > maxVal) {
          maxVal = v;
          maxIndex = i;
        }
      });
      return maxIndex;
    }

    function scoreObservedDayRecord(day) {
      const hours = Array.isArray(day?.hours) ? day.hours : [];
      let validStages = 0;
      hours.forEach(hour => {
        if (Number.isFinite(getStageValue(hour))) validStages++;
      });
      return validStages * 1000 + hours.length;
    }

    function mergeObservedDayRecords(records = []) {
      if (!records.length) return null;
      if (records.length === 1 && !records[0].hours?.length) {
        return {...records[0], hours: [], timelineRawHours: []};
      }
      const sortedRecords = records.slice().sort((a, b) => scoreObservedDayRecord(a) - scoreObservedDayRecord(b));
      const base = { ...sortedRecords[sortedRecords.length - 1] };
      const byHour = new Map();
      const timelineRawHours = [];

      sortedRecords.forEach(record => {
        const hours = Array.isArray(record?.hours) ? record.hours : [];
        const sourceResolutionMinutes = detectSeriesResolutionMinutes(hours);
        const fullArchiveDay = hours.length >= 20 && (!sourceResolutionMinutes || sourceResolutionMinutes >= 45);
        hours.forEach((hour, idx) => {
          if (entryTimeMs(hour) != null) {
            timelineRawHours.push({
              ...hour,
              observedDate: record.date,
              classification: record.classification || base.classification || "none",
              peakNAVD88: record.peakNAVD88 ?? base.peakNAVD88,
              sourceHourIndex: idx,
              sourceResolutionMinutes: hour.sourceResolutionMinutes ?? sourceResolutionMinutes
            });
          }

          let hourIndex = getStoredEntryHourIndex(hour);
          if (!(hourIndex >= 0 && hourIndex <= 23) && fullArchiveDay && idx >= 0 && idx <= 23) {
            hourIndex = idx;
          }
          if (!(hourIndex >= 0 && hourIndex <= 23)) {
            const direct = Number(hour?.hourIndex);
            hourIndex = Number.isInteger(direct) && direct >= 0 && direct <= 23 ? direct : null;
          }
          if (!(hourIndex >= 0 && hourIndex <= 23)) return;

          const nextStage = getStageValue(hour);
          const existing = byHour.get(hourIndex);
          const existingStage = existing ? getStageValue(existing) : null;

          if (!existing || (!Number.isFinite(existingStage) && Number.isFinite(nextStage))) {
            byHour.set(hourIndex, {
              ...hour,
              hourIndex,
              observedDate: record.date,
              classification: record.classification || base.classification || "none",
              peakNAVD88: record.peakNAVD88 ?? base.peakNAVD88,
              sourceHourIndex: idx
            });
          }
        });
      });

      if (byHour.size) {
        base.hours = Array.from(byHour.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([hourIndex, hour]) => ({
            ...hour,
            hourIndex,
            displayTimeEST: hour.displayTimeEST || hour.timeEST || hour.timeEst || `${base.date}T${pad2(hourIndex)}:00`
          }));
      } else {
        base.hours = Array.isArray(base.hours) ? base.hours : [];
      }

      if (timelineRawHours.length) {
        base.timelineRawHours = timelineRawHours
          .sort((a, b) => (entryTimeMs(a) ?? 0) - (entryTimeMs(b) ?? 0));
      } else {
        base.timelineRawHours = Array.isArray(base.hours) ? base.hours : [];
      }

      return base;
    }

    function getObservedDays() {
      if (observedDaysCache) return observedDaysCache;
      const rawDays = Array.isArray(observedData?.days) ? observedData.days : [];
      if (!rawDays.length) {
        observedDaysCache = [];
        return observedDaysCache;
      }
      const byDate = new Map();
      rawDays.forEach(day => {
        const date = String(day?.date || "");
        if (!date) return;
        if (!byDate.has(date)) byDate.set(date, []);
        byDate.get(date).push(day);
      });
      observedDaysCache = Array.from(byDate.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([, records]) => mergeObservedDayRecords(records))
        .filter(Boolean);
      return observedDaysCache;
    }

    function getMonthKeyFromDate(dateStr) {
      return String(dateStr).slice(0, 7);
    }

    function buildObservedMonthKeysFromDays(days) {
      const keys = new Set();
      days.forEach(day => {
        if (day?.date) keys.add(getMonthKeyFromDate(day.date));
      });
      return Array.from(keys).sort();
    }

    function getObservedDayRecord(dateStr) {
      if (!observedData) {
        // Ranked replays can use measured days, including adjacent tide history, before the calendar loads.
        const isLewesSurrogate = surrogateEnabled() && dateStr < primaryArchiveStartDate();
        const measuredDays = isLewesSurrogate ? lewesHourlyDaysByDate : observed15MinuteDaysByDate;
        if (measuredDays.has(dateStr)) return { date: dateStr, isLewesSurrogate, hours: [] };
      }
      const days = getObservedDays();
      let lo = 0, hi = days.length - 1;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2), day = days[mid];
        if (day.date === dateStr) return day;
        if (day.date < dateStr) lo = mid + 1;
        else hi = mid - 1;
      }
      return null;
    }

    function getObservedDaysForMonth(monthKey) {
      return getObservedDays().filter(d => getMonthKeyFromDate(d.date) === monthKey);
    }

    function getLatestObservedDate() {
      const days = getObservedDays();
      if (!days.length) return null;
      for (let index = days.length - 1; index >= 0; index -= 1) {
        const day = days[index];
        const hasPeak = day?.peakNAVD88 != null && Number.isFinite(Number(day.peakNAVD88));
        const hasMeasuredHour = getObservedSourceHoursForDay(day).some(entry => Number.isFinite(getStageValue(entry)));
        if (hasPeak || hasMeasuredHour) return day.date;
      }
      return days[days.length - 1].date;
    }

function formatSelectedObservedDate(dateStr) {
      const match = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return dateStr || "Pick a day";
      const [, y, m, d] = match;
      return `${MONTH_NAMES[Number(m) - 1]} ${Number(d)}, ${y}`;
    }

    function prettyMonthShort(monthKey) {
      if (!monthKey) return "--";
      const [y, m] = monthKey.split("-");
      return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
    }

    function getChronologicalDateIndex(dateStr) {
      return getObservedDays().findIndex(d => d.date === dateStr);
    }

    function getNeighborObservedDate(dateStr, direction) {
      const days = getObservedDays();
      const idx = getChronologicalDateIndex(dateStr);
      if (idx < 0) return null;
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= days.length) return null;
      return days[nextIdx]?.date || null;
    }

    function updateDayNav() {
      const center = document.getElementById("dayNavCenter");
      const input = document.getElementById("observedDateInput");
      const prevBtn = document.getElementById("prevDayBtn");
      const nextBtn = document.getElementById("nextDayBtn");

      const displayValue = selectedObservedDate ? formatSelectedObservedDate(selectedObservedDate) : "";

      if (input) {
        if (document.activeElement !== input) input.value = displayValue;
        input.placeholder = selectedObservedDate ? displayValue : "Type a date";
      } else if (center) {
        center.textContent = displayValue || "Pick a day";
      }

      if (!selectedObservedDate) {
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
      }

      prevBtn.disabled = !getNeighborObservedDate(selectedObservedDate, -1);
      nextBtn.disabled = !getNeighborObservedDate(selectedObservedDate, 1);
    }

    function parseTypedObservedDate(value) {
      const raw = String(value || "").trim();
      if (!raw) return null;

      const dateKey = (year, month, day) => {
        const key = `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
        const date = new Date(key + "T00:00:00Z");
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : null;
      };
      let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
      if (match) return dateKey(match[1], match[2], match[3]);

      match = raw.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/)
        || raw.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
      if (match) {
        const [, month, day, yearText] = match;
        const currentYear = Number(getTodayNyDateKey().slice(0, 4));
        let year = yearText ? Number(yearText) : Number((currentMonthKey || String(currentYear)).slice(0, 4));
        if (yearText?.length === 2) {
          year += currentYear - currentYear % 100;
          if (year > currentYear) year -= 100;
        }
        return dateKey(year, month, day);
      }

      const monthFirst = raw.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i);
      const dayFirst = raw.match(/^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/i);
      if (!monthFirst && !dayFirst) return null;
      const [, monthText, day, year] = monthFirst || [null, dayFirst[2], dayFirst[1], dayFirst[3]];
      const monthNames = ["january", "february", "march", "april", "may", "june",
        "july", "august", "september", "october", "november", "december"];
      const name = monthText.toLowerCase().replace(/^sept$/, "sep");
      const month = monthNames.findIndex(full => full === name || full.slice(0, 3) === name) + 1;
      return month ? dateKey(year, month, day) : null;
    }

    async function submitTypedObservedDate() {
      const input = document.getElementById("observedDateInput");
      if (!input) return;
      const parsed = parseTypedObservedDate(input.value);
      if (!parsed) {
        input.value = selectedObservedDate ? formatSelectedObservedDate(selectedObservedDate) : "";
        toast("Enter a date like 04192026 or 04/19/2026.");
        return;
      }
      const available = getObservedDays().some(day => day.date === parsed);
      if (!available) {
        input.value = selectedObservedDate ? formatSelectedObservedDate(selectedObservedDate) : "";
        toast(`No observed data available for ${formatSelectedObservedDate(parsed)}.`);
        return;
      }
      const pending = submitTypedObservedDate.pending;
      if (pending?.date === parsed && pending.generation === selectionGeneration) return;
      const request = { date: parsed };
      submitTypedObservedDate.pending = request;
      try {
        const load = loadObservedDay(parsed);
        request.generation = selectionGeneration;
        const loaded = await load;
        if (loaded === false || request.generation !== selectionGeneration || selectedObservedDate !== parsed ||
            parseTypedObservedDate(input.value) !== parsed) return;
        input.value = formatSelectedObservedDate(parsed);
        input.blur();
      } finally {
        if (submitTypedObservedDate.pending === request) submitTypedObservedDate.pending = null;
      }
    }

    function entryTimeMs(entry) {
      const d = getEntryESTDate(entry);
      return d ? d.getTime() : null;
    }

    function formatTopTideDateLabelFromEntry(entry) {
      if (entry?.topTideDisplayDate) return entry.topTideDisplayDate;
      if (entry?.display_date) return entry.display_date;
      if (entry?.displayDate) return entry.displayDate;
      if (entry?.observedDate) return formatSelectedObservedDate(entry.observedDate);
      const d = getEntryESTDate(entry);
      if (!d) return "--";
      const parts = getNyParts(d);
      if (!parts) return "--";
      return `${MONTH_NAMES[Number(parts.month) - 1]} ${Number(parts.day)}, ${parts.year}`;
    }

    function normalizeTopTidesJsonEntry(item, idx) {
      if (!item || typeof item !== "object") return null;
      const height = Number(item.height_ft ?? item.heightFt ?? item.navd88 ?? item.NAVD88 ?? item.stage_ft ?? item.stageFt);
      const date = String(item.date || item.crest_date || item.crestDate || "").slice(0, 10);
      if (!Number.isFinite(height) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      const standardTime = item.time_est || item.timeEST;
      const rawTime = String(standardTime || item.crest_time || item.crestTime || "").trim();
      // NWIS peak times are reported in local standard time, even in summer.
      let crestDate = null;
      if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) {
        const stamp = `${date}T${rawTime}`;
        crestDate = standardTime ? new Date(`${stamp}:00-05:00`) : parseStoredLocalNyToDate(stamp);
      }
      const crestTimeKnown = Number.isFinite(crestDate?.getTime());
      const localTime = crestTimeKnown ? formatNyLocalIso(crestDate) : `${date}T12:00`;
      const observedDate = localTime.slice(0, 10);
      const displayDate = String((observedDate === date && (item.display_date || item.displayDate))
        || formatSelectedObservedDate(observedDate));
      const sourceArea = String(item.source_area || item.sourceArea || "historical");
      const sourceSite = String(item.site_no || item.siteNo || "");
      const sourceStation = String(item.station_name || item.stationName || "");
      const sourceStationShort = String(item.station_short || item.stationShort || (sourceArea === "stone-harbor" ? "Stone Harbor" : ""));

      return {
        navd88StageFt: height,
        observedDate,
        displayTimeEST: localTime,
        timeEST: localTime,
        ...(crestTimeKnown ? { timeUtc: crestDate.toISOString() } : {}),
        topTideDateOnly: true,
        topTideDisplayDate: displayDate,
        topTideSource: "historical",
        topTideSourceIndex: idx,
        crestTimeKnown,
        sourceArea,
        sourceSite,
        sourceStation,
        sourceStationShort,
        stationPriority: Number(item.station_priority ?? item.stationPriority ?? (sourceArea === "stone-harbor" ? 3 : 1)),
        recordType: String(item.record_type || item.recordType || "USGS storm-tide crest"),
        eventName: String(item.event_name || item.eventName || ""),
        sourceUrl: String(item.source_url || item.sourceUrl || ""),
        observationInterval: "crest",
        isHistoricalTopTide: true
      };
    }

    async function loadHistoricalTopTides() {
      if (historicTopTideEntries.length) return historicTopTideEntries;
      if (historicalTopTidesPromise) return historicalTopTidesPromise;
      const generation = archiveGeneration;
      const request = fetchJson(TOP_TIDES_URL, { cache: "default" })
        .then(data => {
          if (generation !== archiveGeneration) throw new Error("Historical crest request superseded by Reload");
          const rows = Array.isArray(data?.toptides) ? data.toptides : Array.isArray(data) ? data : [];
          historicTopTideEntries = rows.map(normalizeTopTidesJsonEntry).filter(Boolean);
          return historicTopTideEntries;
        })
        .catch(error => {
          if (historicalTopTidesPromise === request) {
            historicalTopTidesPromise = null;
            historicTopTideEntries = [];
          }
          throw error;
        });
      historicalTopTidesPromise = request;
      return historicalTopTidesPromise;
    }

    function mergeHistoricalCrestsIntoObservedIndex() {
      if (!observedData || !Array.isArray(observedData.days) || !historicTopTideEntries.length) return;
      const bestCrestByDate = new Map();
      historicTopTideEntries.forEach(entry => {
        const dateKey = String(entry?.observedDate || "");
        if (!dateKey || !Number.isFinite(getStageValue(entry))) return;
        const existing = bestCrestByDate.get(dateKey);
        const nextPriority = Number(entry.stationPriority) || 0;
        const existingPriority = Number(existing?.stationPriority) || 0;
        if (!existing || nextPriority > existingPriority || (nextPriority === existingPriority && getStageValue(entry) > getStageValue(existing))) {
          bestCrestByDate.set(dateKey, entry);
        }
      });
      let changed = false;
      bestCrestByDate.forEach((entry, dateKey) => {
        const stage = getStageValue(entry);
        const crestEntry = {
          ...entry,
          observedDate: dateKey,
          observationInterval: "crest",
          isHistoricalTopTide: true,
          isHistoricalCrestOnly: true
        };
        const existingDays = observedData.days.filter(day => String(day?.date || "") === dateKey);
        if (existingDays.length) {
          existingDays.forEach(day => {
            day.classification = classifyFloodStage(stage);
            day.peakNAVD88 = stage;
            day.peakMLLW = stage + (DATUM_OFFSETS.mllw || 0);
            day.officialCrestEntry = crestEntry;
            day.officialCrestStageFt = stage;
            day.crestSourceSite = entry.sourceSite;
            day.crestSourceStation = entry.sourceStation;
          });
          changed = true;
          return;
        }
        observedData.days.push({
          date: dateKey,
          classification: classifyFloodStage(stage),
          peakNAVD88: stage,
          peakMLLW: stage + (DATUM_OFFSETS.mllw || 0),
          isHistoricalCrestOnly: true,
          crestSourceSite: entry.sourceSite,
          crestSourceStation: entry.sourceStation,
          hours: [crestEntry],
          timelineRawHours: [crestEntry]
        });
        changed = true;
      });
      if (changed) {
        observedData.days.sort((a, b) => String(a?.date || "").localeCompare(String(b?.date || "")));
        observedData.archiveStartDate = observedData.days[0]?.date || observedData.archiveStartDate;
        observedDaysCache = null;
        clearExportAvailabilityCache();
      }
    }

    function buildModernTopTideCandidates(detailDate) {
      // Rank the day index before any replay year is downloaded. Detailed
      // samples enrich the selected event; they must not decide its rank.
      const daysByDate = new Map((observed15MinuteData?.days || []).map(day => [day.d, {
        date: day.d,
        peakNAVD88: normalizeStageValue(day.p) == null ? null : Number(day.p) / 100,
        classification: day.c || "none",
        hours: []
      }]));
      getObservedDays().forEach(day => daysByDate.set(day.date, day));
      const officialDates = new Set(historicTopTideEntries
        .filter(entry => Number.isFinite(getStageValue(entry)))
        .map(entry => entry.observedDate));
      const sortedDays = Array.from(daysByDate.values())
        .filter(day => !day?.isHistoricalCrestOnly && !day?.isLewesSurrogate && !day?.officialCrestEntry
          && !officialDates.has(day.date) && Number.isFinite(normalizeStageValue(day?.peakNAVD88)))
        .sort((a, b) => Number(b.peakNAVD88) - Number(a.peakNAVD88));

      const chosen = [];
      const minGapMs = TOP_TIDE_WINDOW_HOURS * 60 * 60 * 1000;

      for (const dayRecord of sortedDays) {
        const dateKey = String(dayRecord?.date || "");
        const t = Date.parse(`${dateKey}T12:00:00Z`);
        if (!dateKey || !Number.isFinite(t)) continue;
        const overlaps = chosen.some(existing => {
          const et = Date.parse(`${existing.dateKey}T12:00:00Z`);
          return Number.isFinite(et) && Math.abs(et - t) < minGapMs;
        });
        if (overlaps) continue;

        // Daily peaks suffice for ranking. Build only the selected playback timeline.
        const canonicalSeries = dateKey === detailDate
          ? buildObservedCanonicalSeries(dayRecord, dateKey)
          : [{observedDate: dateKey, navd88StageFt: Number(dayRecord.peakNAVD88), isDailyPeakOnly: true}];
        const daySeries = canonicalSeries.every(entry => entry.isDailyPeakOnly)
          ? canonicalSeries
          : getTimelineIntervalMinutes() === 1440
            ? buildObservedDailyMaximumSeries(dateKey.slice(0, 7))
            : sampleCanonicalHydraulicSeries(canonicalSeries, getTimelineIntervalMinutes());
        if (!daySeries.some(item => Number.isFinite(getStageValue(item)))) continue;
        const dailyEventIndex = getTimelineIntervalMinutes() === 1440
          ? daySeries.findIndex(item => item?.observedDate === dateKey)
          : -1;
        const peakLocalIndex = dailyEventIndex >= 0 ? dailyEventIndex : getPeakHourIndex(daySeries);
        const sourceEntry = daySeries[peakLocalIndex];

        const entry = {
          ...sourceEntry,
          observedDate: dateKey,
          topTideDateOnly: false,
          topTideDisplayDate: formatSelectedObservedDate(dateKey),
          topTideSource: "modern",
          sourceArea: "stone-harbor",
          sourceSite: String(TOWN_CONFIG?.observed?.usgsGaugeId || TOWN_CONFIG?.site?.usgsGaugeId || ""),
          sourceStation: TOWN_CONFIG.observed?.primaryStationLabel ?? TOWN_CONFIG.site.gaugeName,
          sourceStationShort: primaryGaugeName(),
          stationPriority: 3,
          isHistoricalTopTide: false
        };

        chosen.push({
          entry,
          dateKey,
          peakStage: Number(dayRecord.peakNAVD88),
          title: formatSelectedObservedDate(dateKey),
          subtitle: "",
          series: daySeries,
          canonicalSeries,
          peakLocalIndex,
          sourceType: "modern",
          sourceArea: "stone-harbor",
          stationPriority: 3
        });

        if (chosen.length >= Math.max(TOP_TIDE_SELECT_COUNT * 2, TOP_TIDE_SELECT_COUNT + 5)) break;
      }
      return chosen;
    }

    function injectOfficialStoneHarborCrest(series, crestEntry) {
      const cloned = (Array.isArray(series) ? series : []).map(entry => ({ ...entry }));
      if (!cloned.length) return cloned;
      const officialStage = getStageValue(crestEntry);
      if (!Number.isFinite(officialStage)) return cloned;
      // Explicit calibrated replays already have their own fitted time and shape.
      // Their published maximum is distinct from the agency's recorded instant.
      if (cloned.some(entry => entry.stormReplay?.crestStationId === crestEntry.sourceSite &&
          Number(entry.stormReplay?.targetNavd88Ft) === officialStage &&
          getStageValue(entry) === officialStage)) return cloned;
      const targetIndex = crestEntry?.crestTimeKnown
        ? findClosestEntryIndex(cloned, crestEntry)
        : getPeakHourIndex(cloned);
      if (targetIndex < 0 || targetIndex >= cloned.length) return cloned;
      const archiveStage = getStageValue(cloned[targetIndex]);
      if (Number.isFinite(archiveStage) && archiveStage >= officialStage) return cloned;
      cloned[targetIndex] = {
        ...cloned[targetIndex],
        navd88StageFt: officialStage,
        stageFt: officialStage,
        value: officialStage,
        officialCrestStageFt: officialStage,
        officialCrestSourceSite: crestEntry.sourceSite,
        sourceStationShort: crestEntry.sourceStationShort,
        observationQuality: "C",
        isMissingObservedHour: false,
        isMissingTimelineFrame: false,
        isMeasuredQuarterHourArchive: false,
        isInterpolatedTimelineFrame: false,
        interpolationSpanSeconds: null,
        crestTimeEstimated: !crestEntry.crestTimeKnown,
        isOfficialCrestFrame: true
      };
      return cloned;
    }

    function fitLewesSurrogateTideToCrest(series, crestEntry) {
      const cloned = (Array.isArray(series) ? series : []).map(entry => ({ ...entry }));
      const officialStage = getStageValue(crestEntry);
      if (!cloned.length || !Number.isFinite(officialStage)) return cloned;

      const targetIndex = getPeakHourIndex(cloned);
      if (targetIndex < 0 || targetIndex >= cloned.length) return cloned;

      const sourcePeak = getStageValue(cloned[targetIndex]);
      const targetTime = entryTimeMs(cloned[targetIndex]);
      if (!Number.isFinite(sourcePeak) || !Number.isFinite(targetTime)) return cloned;

      const delta = officialStage - sourcePeak;
      const halfWindowHours = 6;
      cloned.forEach((entry, index) => {
        const stage = getStageValue(entry);
        const time = entryTimeMs(entry);
        if (!Number.isFinite(stage) || !Number.isFinite(time)) return;
        const distanceHours = Math.abs(time - targetTime) / (60 * 60 * 1000);
        if (distanceHours > halfWindowHours) return;
        const weight = 0.5 * (1 + Math.cos(Math.PI * distanceHours / halfWindowHours));
        const adjusted = Number((stage + delta * weight).toFixed(4));
        cloned[index] = {
          ...entry,
          navd88StageFt: adjusted,
          stageFt: adjusted,
          value: adjusted,
          sourceStationShort: surrogateStationShort(),
          surrogateForStoneHarbor: true,
          crestFitMethod: "raised-cosine-12-hour-tide-window",
          observationQuality: "C",
          crestTimeEstimated: !crestEntry.crestTimeKnown,
          fittedStoneHarborCrestStageFt: officialStage,
          isFittedCrestFrame: index === targetIndex
        };
      });

      cloned[targetIndex] = {
        ...cloned[targetIndex],
        navd88StageFt: officialStage,
        stageFt: officialStage,
        value: officialStage,
        isFittedCrestFrame: true
      };
      return cloned;
    }

    function buildHistoricalTopTideCandidates(detailDate) {
      const seenDates = new Set();
      const duplicateDates = new Set();
      for (const entry of historicTopTideEntries) {
        if (seenDates.has(entry.observedDate)) duplicateDates.add(entry.observedDate);
        seenDates.add(entry.observedDate);
      }
      return historicTopTideEntries
        .filter(entry => Number.isFinite(getStageValue(entry)))
        .map(entry => {
          const dateKey = entry.observedDate || "";
          const dayRecord = dateKey ? getObservedDayRecord(dateKey) : null;
          const canUseStoneHarborArchive = Boolean(
            dayRecord && !dayRecord.isHistoricalCrestOnly && !dayRecord.isLewesSurrogate
          );
          const canUseLewesSurrogate = Boolean(
            dayRecord && dayRecord.isLewesSurrogate
          );
          let canonicalSeries = (dateKey === detailDate || duplicateDates.has(dateKey)) && (canUseStoneHarborArchive || canUseLewesSurrogate)
            ? buildObservedCanonicalSeries(dayRecord, dateKey)
            : [];
          const gaugeOutageHours = getLongestGaugeOutageHours(canonicalSeries);
          const forceCrestOnly = gaugeOutageHours > GAUGE_OUTAGE_THRESHOLD_HOURS;
          if (forceCrestOnly) canonicalSeries = [];
          if (canonicalSeries.length > 1) {
            canonicalSeries = canUseLewesSurrogate
              ? fitLewesSurrogateTideToCrest(canonicalSeries, entry)
              : injectOfficialStoneHarborCrest(canonicalSeries, entry);
            canonicalSeries = annotateHydraulicSeries(canonicalSeries);
          }
          const replayable = canonicalSeries.length > 1 && canonicalSeries.some(item => Number.isFinite(getStageValue(item)));
          const series = !replayable
            ? []
            : getTimelineIntervalMinutes() === 1440
              ? [{
                  ...canonicalSeries[getPeakHourIndex(canonicalSeries)],
                  observationInterval: "daily",
                  timelineIntervalMinutes: 1440,
                  isDailyMaximum: true
                }]
              : sampleCanonicalHydraulicSeries(canonicalSeries, getTimelineIntervalMinutes());
          const dailyEventIndex = replayable && getTimelineIntervalMinutes() === 1440
            ? series.findIndex(item => item?.observedDate === dateKey)
            : -1;
          const useRecordedCrestTime = entry.crestTimeKnown && !canonicalSeries.some(item => item.stormReplay);
          const peakLocalIndex = replayable
            ? (dailyEventIndex >= 0 ? dailyEventIndex : (useRecordedCrestTime ? findClosestEntryIndex(series, entry) : getPeakHourIndex(series)))
            : 0;
          return {
            entry,
            dateKey,
            peakStage: getStageValue(entry),
            title: formatTopTideDateLabelFromEntry(entry),
            subtitle: entry.sourceStationShort || "USGS crest",
            series: replayable ? series : [{ ...entry, topTideHourIndex: 0, observationInterval: "crest" }],
            canonicalSeries: replayable ? canonicalSeries : [],
            peakLocalIndex,
            sourceType: replayable ? (canUseLewesSurrogate ? "lewes-surrogate-crest" : "archive-crest") : "historical",
            sourceArea: entry.sourceArea,
            surrogateSource: canUseLewesSurrogate ? `NOAA ${surrogateStationShort()} ${surrogateStationId()}` : "",
            stationPriority: Number(entry.stationPriority) || 0,
            forceCrestOnly,
            gaugeOutageHours
          };
        });
    }

    function buildTopTideEvents(detailDate = null) {
      const combined = [
        ...buildModernTopTideCandidates(detailDate),
        ...buildHistoricalTopTideCandidates(detailDate)
      ].filter(event => Number.isFinite(event.peakStage)
        // User-reported invalid sensor peaks; exclude both feed paths before ranking.
        && !["2026-09-21", "2026-08-23"].includes(event.dateKey));

      const bestByDate = new Map();
      combined.forEach(event => {
        const key = event.dateKey || event.title || `${event.sourceType}-${bestByDate.size}`;
        const existing = bestByDate.get(key);
        if (!existing) {
          bestByDate.set(key, event);
          return;
        }
        const eventPriority = Number(event.stationPriority) || (event.sourceType === "modern" ? 3 : 0);
        const existingPriority = Number(existing.stationPriority) || (existing.sourceType === "modern" ? 3 : 0);
        const eventReplayable = Array.isArray(event.series) && event.series.length > 1;
        const existingReplayable = Array.isArray(existing.series) && existing.series.length > 1;
        const shouldReplace = (event.forceCrestOnly && !existing.forceCrestOnly)
          || (!existing.forceCrestOnly && eventPriority > existingPriority)
          || (!existing.forceCrestOnly && eventPriority === existingPriority && eventReplayable && !existingReplayable)
          || (event.forceCrestOnly === existing.forceCrestOnly && eventPriority === existingPriority && eventReplayable === existingReplayable && event.peakStage > existing.peakStage);
        if (shouldReplace) bestByDate.set(key, event);
      });

      return Array.from(bestByDate.values())
        .sort((a, b) => b.peakStage - a.peakStage)
        .slice(0, TOP_TIDE_SELECT_COUNT)
        .map((event, idx) => ({
          ...event,
          rank: idx + 1,
          title: event.title || formatTopTideDateLabelFromEntry(event.entry),
          series: (event.series || [event.entry]).map((entry, localIdx) => ({
            ...entry,
            topTideHourIndex: localIdx,
            topTideDateOnly: event.sourceType === "historical" || (event.series || []).length <= 1,
            topTideDisplayDate: event.title || formatTopTideDateLabelFromEntry(entry),
            observationInterval: event.sourceType === "historical" ? "crest" : (entry.observationInterval || "1hour")
          }))
        }));
    }

    function createTopTideButton(event, idx, options = {}) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = options.extraClass ? `top-tide-item ${options.extraClass}` : "top-tide-item";
      btn.dataset.floodDate = event.dateKey || "";
      btn.addEventListener("pointerenter", () => prefetchRankedFlood(event), {once: true});
      btn.addEventListener("focus", () => prefetchRankedFlood(event), {once: true});
      btn.dataset.sourceType = event.sourceType || "unknown";
      if (event.surrogateSource) btn.dataset.surrogateSource = event.surrogateSource;
      const selected = currentViewType === "top-tide" && event.dateKey === selectedObservedDate;
      btn.classList.toggle("active", selected);
      if (selected) btn.setAttribute("aria-current", "true");
      const stage = formatStageForDisplay(event.peakStage);
      const title = options.inline
        ? event.title.replace(/^[A-Za-z]{4,}(?=\s+\d)/, month => month.slice(0, 3))
        : event.title;
      for (const [className, value] of [
        ["top-tide-rank", `#${event.rank}`], ["top-tide-main", title], ["top-tide-sub", stage]
      ]) {
        const cell = document.createElement("div");
        cell.className = className;
        cell.textContent = value;
        btn.appendChild(cell);
      }
      btn.addEventListener("click", () => {
        const closesDrawer = btn.closest("#topTidesModalList") && document.body.classList.contains("mobile-controls-open");
        // Close the parent before restoring focus from the child, so the
        // modal cannot return focus to a drawer that is about to disappear.
        if (closesDrawer) setMobileControlsOpen(false);
        setTopTidesModalOpen(false);
        if (closesDrawer) document.getElementById("mobileControlsToggle")?.focus({ preventScroll: true });
        loadTopTideEvent(idx).catch(err => toast(err.message));
      });
      return btn;
    }

    function renderTopTidesModal() {
      const list = document.getElementById("topTidesModalList");
      if (!list) return;
      const status = document.getElementById("topTidesRankStatus");
      if (status) {
        const message = observed15MinuteData || observedData
          ? "Select a flood to replay its observed record when available."
          : scheduleTopTidesListWarmup.indexUnavailable
            ? "Documented crests shown. Recent gauge records are unavailable."
            : "Documented crests shown while recent gauge records load…";
        if (status.textContent !== message) status.textContent = message;
      }
      const focusedDate = list.contains(document.activeElement) ? document.activeElement.dataset.floodDate : "";
      list.innerHTML = "";
      const modalEvents = topTideEvents.slice(0, TOP_TIDE_SELECT_COUNT);
      if (!modalEvents.length) {
        const empty = document.createElement("div");
        empty.className = "muted";
        empty.textContent = "No flood crests are available.";
        list.appendChild(empty);
        return;
      }
      modalEvents.forEach((event, globalIdx) => {
        list.appendChild(createTopTideButton(event, globalIdx, { extraClass: "top-tide-modal-item" }));
      });
      if (focusedDate) {
        const sameEvent = [...list.children].find(button => button.dataset.floodDate === focusedDate);
        (sameEvent || document.getElementById("topTidesModalCloseBtn"))?.focus({ preventScroll: true });
      }
    }

    function setTopTidesModalOpen(open, opener = null) {
      const modal = document.getElementById("topTidesModal");
      if (!modal || modal.hidden === !open) return;
      if (modal.parentElement !== document.body) document.body.appendChild(modal);
      if (open) renderTopTidesModal();
      modal.hidden = !open;
      modal.classList.toggle("open", !!open);
      modal.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.classList.toggle("top-tides-modal-open", !!open);
      document.querySelectorAll(".top-tide-more-btn").forEach(button => {
        button.setAttribute("aria-expanded", String(open && button === opener));
      });
      document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
      if (open) document.getElementById("topTidesModalCloseBtn")?.focus();
    }

    function renderTopTides() {
      const wraps = [document.getElementById("topTideList"), document.getElementById("topTideListMobile")].filter(Boolean);
      const hasMore = topTideEvents.length > TOP_TIDE_DISPLAY_COUNT;

      wraps.forEach(wrap => {
        const focusedDate = wrap.contains(document.activeElement) ? document.activeElement.dataset.floodDate : "";
        const more = hasMore ? wrap.querySelector(".top-tide-more-btn") : null;
        for (const child of [...wrap.children]) {
          if (child !== more) child.remove();
        }

        if (!topTideEvents.length) {
          const empty = document.createElement("div");
          empty.className = "muted";
          empty.textContent = "No archive data.";
          wrap.appendChild(empty);
          return;
        }

        topTideEvents.slice(0, TOP_TIDE_DISPLAY_COUNT).forEach((event, idx) => {
          const button = createTopTideButton(event, idx, { inline: true });
          wrap.insertBefore(button, more);
          if (focusedDate && event.dateKey === focusedDate) button.focus({ preventScroll: true });
        });

        if (hasMore && !more) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "top-tide-more-btn";
          button.setAttribute("aria-controls", "topTidesModal");
          button.setAttribute("aria-expanded", "false");
          button.setAttribute("aria-haspopup", "dialog");
          button.innerHTML = '<span class="unified-more-plus" aria-hidden="true">+</span><span>Show more</span>';
          button.addEventListener("click", () => setTopTidesModalOpen(true, button));
          wrap.appendChild(button);
        }
      });
      renderTopTidesModal();
    }

    function isCrestOnlySelection(entry) {
      if (entry?.rankedPeakHasReplay) return false;
      if (currentViewType === "top-tide") {
        return Boolean(entry?.isHistoricalTopTide || entry?.topTideDateOnly || entry?.isDailyPeakOnly ||
          entry?.observationInterval === "crest");
      }
      return currentSeriesHours.length <= 1 && entry?.observationInterval === "crest";
    }

    function renderTimelineMeta(currentEntry = null) {
      syncSliderBounds();
      const timelineValue = document.getElementById("timelineValue");
      const timelineMeta = document.getElementById("timelineMeta");
      const timelineStart = document.getElementById("timelineStart");
      const timelineEnd = document.getElementById("timelineEnd");
      const label = document.getElementById("timelineLabel");
      const bubble = document.getElementById("timelineBubble");

      const entry = currentEntry || currentSeriesHours[currentHourIndex];

      if (!currentSeriesHours.length) {
        timelineValue.textContent = "--";
        timelineMeta.textContent = "--";
        timelineStart.textContent = "--";
        timelineEnd.textContent = "--";
        label.textContent = "Replay";
        document.getElementById("timelineDock")?.classList.remove("top-tide-crest-only");
        if (bubble) bubble.textContent = "--";
        updateTimelineAccessibility();
        return;
      }

      const currentTime = formatHourEntryTime(entry);
      timelineValue.textContent = currentTime;

      if (currentViewType === "forecast") {
        label.textContent = `${getForecastScenarioLabel()} • ${getTimelineIntervalLabel()}`;
      } else if (currentViewType === "return-interval") {
        label.textContent = `${getReturnIntervalLabel()} Flood • ${getTimelineIntervalLabel()}`;
      } else if (currentViewType === "observed-day") {
        label.textContent = entry?.isDailyPeakOnly ? "Observed • Daily peak only" : entry?.observationInterval === "crest" ? "Observed • USGS crest" : `Observed • ${getTimelineIntervalLabel()}`;
      } else {
        label.textContent = "Top 10 Highest Floods";
      }

      const crestOnlyTopTide = isCrestOnlySelection(entry);
      const timelineDock = document.getElementById("timelineDock");
      if (timelineDock) timelineDock.classList.toggle("top-tide-crest-only", Boolean(crestOnlyTopTide));

      if (crestOnlyTopTide) {
        const crestStation = entry?.sourceStationShort ? `${entry.sourceStationShort} USGS` : "USGS";
        const msg = entry?.isDailyPeakOnly
          ? "Only the daily peak water level is available; maximum flood extent is plotted."
          : `Only the ${crestStation} storm-tide crest is available; maximum flood extent is plotted.`;
        timelineMeta.textContent = msg;
        timelineStart.textContent = msg;
        timelineEnd.textContent = "";
        if (bubble) {
          const stageValue = getStageValue(entry);
          const stageText = Number.isFinite(stageValue) ? formatStageForDisplay(stageValue) : "--";
          const stageClass = Number.isFinite(stageValue) ? classifyFloodStage(stageValue) : "none";
          bubble.innerHTML = `<span class="timeline-bubble-current">Maximum extent</span><span class="timeline-bubble-stage timeline-bubble-stage-${stageClass}">${stageText}</span>`;
        }
      } else {
        timelineMeta.textContent = "";

        timelineStart.textContent = "";
        timelineEnd.textContent = "";
        if (timelineStart) timelineStart.setAttribute("aria-hidden", "true");
        if (timelineEnd) timelineEnd.setAttribute("aria-hidden", "true");
        if (bubble) {
          const stageValue = getStageValue(entry);
          if (!Number.isFinite(stageValue)) {
            const outageLabel = hasDisplayedLongGaugeOutage(currentSeriesHours) ? "Gauge inoperable" : "No gauge level";
            bubble.innerHTML = `<span class="timeline-bubble-current">${formatTimelineBubbleText(entry)}</span><span class="timeline-bubble-stage timeline-bubble-stage-gauge">${outageLabel}</span>`;
          } else {
            const stageText = formatStageForDisplay(stageValue);
            const stageClass = classifyFloodStage(stageValue);
            bubble.innerHTML = `<span class="timeline-bubble-current">${formatTimelineBubbleText(entry)}</span><span class="timeline-bubble-stage timeline-bubble-stage-${stageClass}">${stageText}</span>`;
          }
        }
      }
      updateTimelineAccessibility();
      renderTimelineDays();
      updateDownloadSummary();
      requestAnimationFrame(positionTimelineBubble);
    }

    function updateTimelineAccessibility() {
      const slider = document.getElementById("hourSlider");
      const bubble = document.getElementById("timelineBubble");
      if (!slider) return;
      slider.setAttribute("aria-label", currentDataMode === "observed" ? "Observed flood time"
        : currentDataMode === "return-interval" ? "Modeled flood time" : "Flood forecast time");
      const parts = bubble ? [...bubble.querySelectorAll(".timeline-bubble-current,.timeline-bubble-stage")]
        .map(part => part.textContent.trim()) : [];
      const valueText = (parts.length ? parts.join(" ") : bubble?.textContent)?.replace(/\s+/g, " ").trim();
      slider.setAttribute("aria-valuetext", valueText || "No time available");
      slider.disabled = !currentSeriesHours.length || slider.min === slider.max;
      const play = document.getElementById("playBtn");
      if (play) play.disabled = currentDataMode === "return-interval" && currentSeriesHours.length === 1;
    }

    function getSnapshotSubLabel(entry) {
      if (entry?.rankedPeakNote) return entry.isDailyMaximum && entry.rankedPeakHasReplay
        ? "Daily Max record • " + entry.rankedPeakNote : entry.rankedPeakNote;
      if (entry?.isDailyPeakOnly) return "Daily peak only • detailed observations unavailable";
      if (currentViewType === "forecast") return getForecastScenarioPercentileLabel();
      if (currentViewType === "return-interval") return `Synthetic ${returnIntervalData?.windowHours || 24}-hour storm`;
      if (isCrestOnlySelection(entry)) return "Maximum extent only";
      if (currentViewType === "top-tide") {
        return `${getTimelineIntervalLabel()} record`;
      }
      return "";
    }

    function renderSelectionMeta(entry, rawStage, displayStage) {
      currentSelectionQualityNote = "";
      document.getElementById("timeText").textContent = formatSnapshotTime(entry);
      if (entry?.isMissingObservedHour || !Number.isFinite(rawStage)) {
        const gaugeInoperable = currentDataMode === "observed" && hasDisplayedLongGaugeOutage(currentSeriesHours);
        document.getElementById("stageText").textContent = gaugeInoperable ? "Gauge inoperable" : "No data";
        document.getElementById("stageSubText").textContent = gaugeInoperable
          ? `More than ${GAUGE_OUTAGE_THRESHOLD_HOURS} consecutive hours are unavailable`
          : "No observed record for this time";
      } else {
        document.getElementById("stageText").textContent = formatStageForDisplay(rawStage);
        const stageSub = currentViewType === "forecast"
          ? getForecastScenarioLabel()
          : currentViewType === "return-interval"
            ? `${getReturnIntervalLabel()} synthetic • ${getDatumLabel()}`
            : currentViewType === "top-tide"
              ? (isCrestOnlySelection(entry) ? "Maximum extent only" : `${getTimelineIntervalLabel()} record`)
              : entry?.observationInterval === "crest"
                ? `USGS crest • ${getDatumLabel()}`
                : `${classifyFloodStage(rawStage) === "none" ? "No flooding" : `${classifyFloodStage(rawStage).charAt(0).toUpperCase() + classifyFloodStage(rawStage).slice(1)} flooding`} • ${getDatumLabel()}`;
        const stationNote = currentDataMode !== "observed" ? "" : entry?.sourceStationId === String(TOWN_CONFIG?.observed?.usgsGaugeId || TOWN_CONFIG?.site?.usgsGaugeId || "") ? `${TOWN_CONFIG.site.gaugeName} USGS` : entry?.sourceStationId === surrogateStationId() ? `${surrogateStationShort()} tide shape` : "";
        const qualityNote = entry?.observationQuality === "I" || entry?.isInterpolatedTimelineFrame
          ? "Interpolated" : entry?.observationQuality === "U" || entry?.observationQuality === "unknown"
            ? "Sampling quality not recorded" : entry?.observationQuality === "C"
              ? (entry.isDailyPeakOnly && entry.peakTimeKnown === true ? "USGS storm-tide crest" : "Calibrated storm replay") : "";
        const peakNote = entry?.isDailyPeakOnly
          ? (entry.peakTimeKnown === true ? "Daily peak only" : "Daily peak only • peak time unknown") : "";
        currentSelectionQualityNote = [stationNote, qualityNote, entry?.crestTimeEstimated ? "Replay timing estimated from source tide" : "", peakNote].filter(Boolean).join(" • ");
        document.getElementById("stageSubText").textContent = [stageSub, currentSelectionQualityNote].filter(Boolean).join(" • ");
      }
      updateSnapshotWaterLevelSeverity(rawStage);
      document.getElementById("selectedText").textContent = currentSelectedLabel;
      document.getElementById("selectedSubText").textContent = currentSelectedSubLabel;
      const snapshotSubLabel = getSnapshotSubLabel(entry);
      const timeSubText = document.getElementById("timeSubText");
      timeSubText.textContent = snapshotSubLabel;
      timeSubText.style.display = snapshotSubLabel ? "" : "none";
      requestAnimationFrame(fitSnapshotTimeText);
    }

    async function setFloodLayer(mode, stageValue, phase, token, entry = null, series = currentRawSeriesHours) {
      const frameEntry = typeof entry !== "undefined" && entry ? entry : currentSeriesHours[currentHourIndex];
      const frameStage = getStageValue(frameEntry);
      const frameMetadata = { entry: frameEntry, stage: Number.isFinite(frameStage) ? frameStage : stageValue,
        phase, dataMode: currentDataMode, overlayMode: mode, overlayStage: stageValue, series,
        forecastSource: currentDataMode === "forecast" && forecastData
          ? { petssCycleUtc: forecastData.petssCycleUtc, forecastEndUtc: forecastData.forecastEndUtc } : null };

      let releaseRaster = null;
      try {
        toast("");
        ensureMap();
        const imageGeneration = imageExistsCache;

        const match = await getHydraulicOverlayRecord(mode, stageValue, phase, entry, series,
          () => token === lastRenderToken);
        if (token !== lastRenderToken) return;

        if (!match) {
          toast(`Overlay missing for ${stageValue.toFixed(1)} ft. Check your folder path or file naming.`);
          return;
        }

        const overlayUrl = match.url;
        releaseRaster = retainRasterObjectUrl(overlayUrl);
        try {
          await ensureOverlayBounds(overlayUrl);
        } catch (err) {
          if (token === lastRenderToken) toast(err.message);
          return false;
        }

        if (token !== lastRenderToken) return;

        const previousLayer = currentFloodLayer;
        const className = currentDataMode === "return-interval" && mode === "depth"
          ? "return-interval-depth-overlay"
          : "";
        const mountedImage = previousLayer?.getElement?.();
        const reuseMountedLayer = previousLayer?._url === overlayUrl &&
          previousLayer._floodmapperImageGeneration === imageGeneration &&
          previousLayer._floodmapperFrame?.overlayMode === mode &&
          (previousLayer.options?.className || "") === className &&
          Boolean(previousLayer._worldFileAffine) === (floodOverlayGeometryMode === "world-file") &&
          previousLayer.getBounds?.()?.equals?.(floodLatLngBounds) &&
          mountedImage?.complete && mountedImage.naturalWidth > 0 && map.hasLayer(previousLayer);
        let initialImage = null;
        if (document.body.dataset.initialFloodFrame === "loading") {
          if (startupOverlayCandidate?.url === overlayUrl) initialImage = startupOverlayCandidate.image;
          startupOverlayCandidate = null;
        }
        if (!reuseMountedLayer && !initialImage) {
          const loaded = await preloadImage(overlayUrl, "high");
          if (token !== lastRenderToken || !loaded) return false;
        }
        if (pendingFloodLayer && map.hasLayer(pendingFloodLayer)) {
          if (pendingFloodLayer !== previousLayer) map.removeLayer(pendingFloodLayer);
          pendingFloodLayer = null;
        }

        const nextLayer = reuseMountedLayer ? previousLayer : createHydraulicImageOverlay(
          overlayUrl,
          {
            opacity: 0,
            interactive: false,
            crossOrigin: true,
            zIndex: 500,
            pane: "floodPane",
            className
          },
          initialImage || overlayUrl
        );

        pendingFloodLayer = nextLayer;
        const commit = async () => {
          // Leaflet also backs the visible WebGL map. Its hidden image being
          // decoded is only the first half of a frame commit in pitched 3D.
          if (typeof window !== "undefined" && window.NORTH_WILDWOOD_3D?.prepareFloodFrame &&
              !await window.NORTH_WILDWOOD_3D.prepareFloodFrame(nextLayer, frameMetadata, token)) return false;
          if (token !== lastRenderToken || pendingFloodLayer !== nextLayer || !map.hasLayer(nextLayer)) return false;
          if (typeof window !== "undefined" && window.NORTH_WILDWOOD_3D?.commitFloodFrame &&
              !window.NORTH_WILDWOOD_3D.commitFloodFrame(nextLayer, token)) return false;
          nextLayer.setOpacity(overlayOpacity);
          nextLayer._floodmapperFrame = frameMetadata;
          nextLayer._floodmapperImageGeneration = imageGeneration;
          currentFloodLayer = nextLayer;
          floodFrameState = "ready";
          document.body.dataset.floodFrame = "ready";
          pendingFloodLayer = null;
  
          if (previousLayer && previousLayer !== nextLayer && map.hasLayer(previousLayer)) {
            map.removeLayer(previousLayer);
          }
  
          updatePersistentDepthQueryPopup();
  
          if (!mapHasFit && floodLatLngBounds) fitInitialFloodView(getBoundaryDrivenOverlayBounds() || floodLatLngBounds);
          markInitialFloodFrameReady();
          return true;
        };
        if (!reuseMountedLayer) return await waitForRecoveryFloodLayer(nextLayer, token, commit);
        try {
          return await commit();
        } finally {
          if (token === lastRenderToken && pendingFloodLayer === nextLayer) pendingFloodLayer = null;
        }
      } finally {
        releaseRaster?.();
      }
    }

    async function setPhysicsFloodLayer(asset, token, entry = null, phase = "slack") {
      const frameEntry = typeof entry !== "undefined" && entry ? entry : currentSeriesHours[currentHourIndex];
      const frameStage = getStageValue(frameEntry);
      const frameMetadata = { entry: frameEntry, stage: Number.isFinite(frameStage) ? frameStage : (typeof stageValue !== "undefined" ? stageValue : null), phase: typeof phase !== "undefined" ? phase : "slack", dataMode: currentDataMode,
        forecastSource: currentDataMode === "forecast" && forecastData
          ? { petssCycleUtc: forecastData.petssCycleUtc, forecastEndUtc: forecastData.forecastEndUtc } : null };

      toast("");
      ensureMap();
      const overlayUrl = getPhysicsDisplayRecord(asset)?.url;
      const bounds = getActivePhysicsManifest()?.boundsWgs84;
      if (!overlayUrl || !Array.isArray(bounds) || bounds.length !== 2) {
        throw new Error("The selected physics frame is incomplete.");
      }
      const loaded = await preloadImage(overlayUrl, "high");
      if (token !== lastRenderToken) return;
      if (!loaded) return false;
      floodLatLngBounds = L.latLngBounds(bounds[0], bounds[1]);
      floodOverlayGeometryMode = "axis-aligned";

      const previousLayer = currentFloodLayer;
      if (pendingFloodLayer && map.hasLayer(pendingFloodLayer)) {
        if (pendingFloodLayer !== previousLayer) map.removeLayer(pendingFloodLayer);
        pendingFloodLayer = null;
      }
      const nextLayer = L.imageOverlay(overlayUrl, floodLatLngBounds, {
        opacity: 0,
        interactive: false,
        crossOrigin: true,
        zIndex: 500,
        pane: "floodPane"
      });
      pendingFloodLayer = nextLayer;
      return await waitForRecoveryFloodLayer(nextLayer, token, async () => {
        if (typeof window !== "undefined" && window.NORTH_WILDWOOD_3D?.prepareFloodFrame &&
            !await window.NORTH_WILDWOOD_3D.prepareFloodFrame(nextLayer, frameMetadata, token)) return false;
        if (token !== lastRenderToken || pendingFloodLayer !== nextLayer || !map.hasLayer(nextLayer)) return false;
        if (typeof window !== "undefined" && window.NORTH_WILDWOOD_3D?.commitFloodFrame &&
            !window.NORTH_WILDWOOD_3D.commitFloodFrame(nextLayer, token)) return false;
        nextLayer.setOpacity(overlayOpacity);
        nextLayer._floodmapperFrame = frameMetadata;
        currentFloodLayer = nextLayer;
        floodFrameState = "ready";
        document.body.dataset.floodFrame = "ready";
        pendingFloodLayer = null;
        renderedFloodPixelCache = null;
        if (previousLayer && map.hasLayer(previousLayer)) map.removeLayer(previousLayer);
        if (!mapHasFit) fitInitialFloodView(getBoundaryDrivenOverlayBounds() || floodLatLngBounds);
        markInitialFloodFrameReady();
      });
    }

    function ownPlaybackFrame(playback, token) {
      playback.renderToken = token;
      if (playback.restoreDisplay) return;
      const savedState = floodFrameState;
      const savedRecovery = document.body.dataset.floodFrameRecovery;
      const { frameMessage, frameState } = document.getElementById("floodFrameStatus")?.dataset || {};
      playback.restoreDisplay = () => {
        floodFrameState = savedState;
        document.body.dataset.floodFrame = savedState;
        if (savedRecovery == null) delete document.body.dataset.floodFrameRecovery;
        else document.body.dataset.floodFrameRecovery = savedRecovery;
        setFloodFrameStatus(frameMessage || "", frameState || "info");
        updatePersistentDepthQueryPopup();
      };
    }

    async function renderHour(index, { playback = null, observedSelection = null } = {}) {
      cancelTimelineSelection();
      const previousSeries = currentSeriesHours;
      const requestedSeries = observedSelection?.series || previousSeries;

      const entry = requestedSeries[index];
      if (!entry) return;

      const previousHourIndex = currentHourIndex;
      const token = ++lastRenderToken;
      if (playback) ownPlaybackFrame(playback, token);
      requestedTimelineSelection = { series: requestedSeries, index, token };
      // Keep the last displayed frame visible while its replacement loads.
      floodFrameState = "loading";
      setFloodFrameStatus("", "loading");
      document.body.dataset.floodFrame = floodFrameState;

      const rawStage = getStageValue(entry);
      const displayStage = getOverlayStage(rawStage);
      const hydraulicPhase = getHydraulicPhaseForEntry(entry, index, requestedSeries);
      const observedDate = !observedSelection && entry.isDailyMaximum && currentViewType === "observed-day" &&
        entry.observedDate !== selectedObservedDate ? entry.observedDate : null;
      const observedDay = observedDate ? getObservedDayRecord(observedDate) : null;
      const rawSeries = observedSelection?.rawSeries ?? (observedDay ? buildObservedCanonicalSeries(observedDay, observedDate) : currentRawSeriesHours);
      const slider = document.getElementById("hourSlider");
      const commitSelection = () => {
        if (playback) playback.renderToken = null;
        observedSelection?.commit();
        currentHourIndex = index;
        if (observedDay) {
          // The month-wide Daily Max slider can change the selected day.
          // Commit its date and tide context only when this frame is displayed.
          setObservedDaySelection(observedDate, observedDay);
          currentRawSeriesHours = rawSeries;
        }
        if (observedSelection || observedDay) renderCalendar().catch(error => toast(error.message));
        if (playback) {
          slider.value = String(index);
          updateSliderProgress();
        }
        renderSelectionMeta(entry, rawStage, displayStage);
        renderTimelineMeta(entry);
      };

      updatePersistentDepthQueryPopup({ useRenderedFlood: false });

      if (!playback) {
        slider.value = String(index);
        updateSliderProgress();
      }

      if (displayStage == null) {
        commitSelection();
        toast(currentDataMode === "observed" && hasDisplayedLongGaugeOutage(currentSeriesHours)
          ? `Gauge inoperable: more than ${GAUGE_OUTAGE_THRESHOLD_HOURS} consecutive hours are unavailable.`
          : "No observed record for this time.");
        ++lastRenderToken;
        requestedTimelineSelection = null;
        clearFloodLayer();
        setFloodFrameStatus("Water-level data are unavailable for this time.", "error");
        return;
      }

      const initialFramePending = document.body.dataset.initialFloodFrame === "loading";
      const physicsAsset = currentOverlayMode === "depth" ? getPhysicsAssetForEntry(entry) : null;
      const physicsUiWasActive = document.body.classList.contains("physics-forecast-active");
      const physicsUiIsActive = Boolean(physicsAsset);
      const physicsDailyUiWasActive = document.body.classList.contains("physics-daily-maximum-active");
      const physicsDailyUiIsActive = Boolean(physicsAsset && entry?.isDailyMaximum);
      const updatePhysicsLegend = () => {
        document.body.classList.toggle("physics-forecast-active", physicsUiIsActive);
        document.body.classList.toggle("physics-daily-maximum-active", physicsDailyUiIsActive);
        if (physicsUiWasActive !== physicsUiIsActive || physicsDailyUiWasActive !== physicsDailyUiIsActive) renderLegend();
      };
      if (!playback) updatePhysicsLegend();
      const note = physicsAsset
        ? (entry?.isDailyMaximum
          ? (currentOverlayMode === "dynamic"
            ? "Modeled flood-impact bands reached during this local day."
            : "Cell-by-cell maximum depth from every 15-minute physics frame in this local day.")
          : (currentOverlayMode === "dynamic"
            ? "Flood-impact bands reached by this exact 15-minute shallow-water simulation."
            : "Exact 15-minute nonlinear shallow-water simulation for this PETSS boundary level."))
        : buildNotes(rawStage, displayStage);
      toast(note);

      const ready = await renderFloodFrameWithRetry(() => physicsAsset
        ? setPhysicsFloodLayer(physicsAsset, token, entry, hydraulicPhase)
        : setFloodLayer(currentOverlayMode, displayStage, hydraulicPhase, token, entry, rawSeries), token);
      if (token !== lastRenderToken || previousSeries !== currentSeriesHours) return false;
      if (!ready) {
        if (playback) playback.renderToken = null;
        requestedTimelineSelection = null;
        currentHourIndex = previousHourIndex;
        slider.value = String(previousHourIndex);
        updateSliderProgress();
        if (!playback) {
          document.body.classList.toggle("physics-forecast-active", physicsUiWasActive);
          document.body.classList.toggle("physics-daily-maximum-active", physicsDailyUiWasActive);
          if (physicsUiWasActive !== physicsUiIsActive || physicsDailyUiWasActive !== physicsDailyUiIsActive) renderLegend();
        }
        reportFloodFrameFailure();
        return false;
      }
      requestedTimelineSelection = null;
      if (playback) updatePhysicsLegend();
      commitSelection();
      updateNsiStructureImpactLayer();
      floodFrameState = "ready";
      document.body.dataset.floodFrame = "ready";
      document.body.dataset.floodFrameRecovery = "ready";
      setFloodFrameStatus("", "info");
      if (initialFramePending) scheduleOverlayCatalogWarmup(index);
      else preloadAroundHour(index);
    }

    // Coalesce drag events into one render per animation frame. A final change
    // flushes immediately; any other navigation cancels the queued selection.
    let timelineSelectionFrame = 0;
    let pendingTimelineSelection = null;
    let requestedTimelineSelection = null;
    function getTimelineNavigationIndex() {
      if (pendingTimelineSelection?.series === currentSeriesHours) return pendingTimelineSelection.index;
      if (requestedTimelineSelection?.series === currentSeriesHours) return requestedTimelineSelection.index;
      return currentHourIndex;
    }
    function cancelTimelineSelection() {
      if (timelineSelectionFrame) cancelAnimationFrame(timelineSelectionFrame);
      timelineSelectionFrame = 0;
      pendingTimelineSelection = null;
    }
    function flushTimelineSelection() {
      const pending = pendingTimelineSelection;
      cancelTimelineSelection();
      if (!pending || pending.series !== currentSeriesHours) return;
      if (pending.index === currentHourIndex && floodFrameState === "ready") return;
      renderHour(pending.index).catch(error => toast(error.message));
    }
    function queueTimelineSelection(index, commit = false) {
      const selected = Math.max(0, Math.min(currentSeriesHours.length - 1, Math.round(index)));
      if (!currentSeriesHours.length || !Number.isFinite(selected)) return;
      pendingTimelineSelection = {index: selected, series: currentSeriesHours};
      if (commit) flushTimelineSelection();
      else if (!timelineSelectionFrame) timelineSelectionFrame = requestAnimationFrame(flushTimelineSelection);
    }
    function stepTimeline(direction) {
      stopPlayback();
      const selected = getTimelineNavigationIndex();
      queueTimelineSelection(selected + direction, true);
    }

    let timelineGradientCache = null;
    function updateSliderProgress() {
      const slider = document.getElementById("hourSlider");
      if (!slider) return;
      const min = Number(slider.min) || 0;
      const max = Number(slider.max) || 0;
      const value = Number(slider.value) || 0;
      const percent = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
      slider.style.setProperty("--timeline-progress", percent.toFixed(3) + "%");
      const key = `${min}:${max}:${currentOverlayMode}`;
      if (timelineGradientCache?.series !== currentSeriesHours || timelineGradientCache.key !== key) {
        const gradient = buildTimelineGroupGradient(min, max, true);
        slider.style.setProperty("--nww-stage-gradient", gradient || "linear-gradient(#94a3b8,#94a3b8)");
        timelineGradientCache = {series: currentSeriesHours, key};
      }
    }

    function isMobileTimeline() {
      return isCompactFloodmapperLayout();
    }

    let timelineBoundsCache = null;
    function getTimelineSliderBounds() {
      const last = Math.max(0, currentSeriesHours.length - 1);
      const selected = Math.max(0, Math.min(currentHourIndex, last));
      let start = 0, end = last;
      // The phone shows one day. Give that day's hours the whole touch track;
      // retain global indices so rendering, playback, and exports stay in sync.
      if (isMobileTimeline() && currentSeriesHours.length) {
        if (timelineBoundsCache?.series === currentSeriesHours && selected >= timelineBoundsCache.start && selected <= timelineBoundsCache.end) {
          ({start, end} = timelineBoundsCache);
        } else {
          start = end = selected;
          while (start > 0 && sameEntryESTDay(currentSeriesHours[start - 1], currentSeriesHours[selected])) start--;
          while (end < last && sameEntryESTDay(currentSeriesHours[end + 1], currentSeriesHours[selected])) end++;
          timelineBoundsCache = {series: currentSeriesHours, start, end};
        }
      }
      return { start, end, selected };
    }

    const timelineScaleTimeFormatter = new Intl.DateTimeFormat("en-US", {timeZone:"America/New_York", hour:"numeric", minute:"2-digit"});
    let timelineScaleCache = null;
    function syncSliderBounds() {
      const slider = document.getElementById("hourSlider");
      if (!slider) return;
      const { start, end, selected } = getTimelineSliderBounds();
      document.getElementById("timelineDock").dataset.singleTimelineTime = String(start === end);
      slider.min = String(start);
      slider.max = String(end);
      slider.value = String(selected);
      if (timelineScaleCache?.series !== currentSeriesHours || timelineScaleCache.start !== start || timelineScaleCache.end !== end) {
        const middle = Math.round((start + end) / 2);
        for (const [id, index] of [["timelineFirstTime", start], ["timelineMiddleTime", middle], ["timelineLastTime", end]]) {
          const label = document.getElementById(id);
          const date = getEntryESTDate(currentSeriesHours[index]);
          if (label) label.textContent = date ? timelineScaleTimeFormatter.format(date).replace(":00", "") : "";
        }
        const midLabel = document.getElementById("timelineMiddleTime");
        if (midLabel) {
          midLabel.style.left = `${end > start ? 100 * (middle - start) / (end - start) : 50}%`;
          midLabel.hidden = end - start < 3;
        }
        timelineScaleCache = {series: currentSeriesHours, start, end};
      }
      const minutes = getTimelineIntervalMinutes();
      const stepLabel = minutes === 1440 ? "1d" : minutes === 60 ? "1h" : `${minutes}m`;
      for (const [id, direction] of [["timelineStepBack", -1], ["timelineStepForward", 1]]) {
        const button = document.getElementById(id);
        if (!button) continue;
        button.disabled = !currentSeriesHours.length || selected + direction < 0 || selected + direction >= currentSeriesHours.length;
        button.textContent = `${direction < 0 ? "−" : "+"}${stepLabel}`;
        const target = currentSeriesHours[selected + direction];
        button.setAttribute("aria-label", `${direction < 0 ? "Previous" : "Next"} time${target ? ": " + formatHourEntryTime(target) : " unavailable"}`);
        button.title = button.getAttribute("aria-label");
      }
      updateSliderProgress();
    }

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


    function setObservedCalendarOpen(open) {
      const modal = document.getElementById("observedCalendarModal");
      const trigger = document.getElementById("observedCalendarOpenBtn");
      if (!modal) return;
      // The full calendar is outside the control rail, so opening it cannot
      // move the datum, overlay, interval, or legend below the timeline.
      if (modal.parentElement !== document.body) document.body.appendChild(modal);
      if (!open && modal.hidden) return;
      if (open && isCompactFloodmapperLayout()) setMobileControlsOpen(false);
      if (!open) {
        setCalendarPopoverOpen(false);
        setObservedCalendarHelpOpen(false);
      }
      modal.hidden = !open;
      trigger?.setAttribute("aria-expanded", String(open));
      if (open) {
        document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener: trigger } }));
        document.getElementById("observedCalendarCloseBtn")?.focus({ preventScroll: true });
      } else if (isCompactFloodmapperLayout()) requestAnimationFrame(() => {
        // Wait for the modal focus controller to release background isolation.
        if (modal.hidden) document.getElementById("mobileControlsToggle")?.focus({ preventScroll: true });
      });
    }

    function setObservedCalendarHelpOpen(open) {
      document.getElementById("observedCalendarHelp").hidden = !open;
      document.getElementById("observedCalendarHelpBtn").setAttribute("aria-expanded", String(open));
    }

    function ensureCalendarPopoverIsBodyChild() {
      const popover = document.getElementById("calendarPopover");
      if (popover && popover.parentElement !== document.body) {
        document.body.appendChild(popover);
      }
      const grid = popover?.querySelector(".calendar-popover-grid");
      const close = document.getElementById("calendarPopoverCloseBtn");
      if (grid && close && close.parentElement !== grid) grid.prepend(close);
      if (grid) {
        grid.setAttribute("role", "dialog");
        grid.setAttribute("aria-modal", "true");
        grid.setAttribute("aria-label", "Choose month");
      }
      return popover;
    }

    function setCalendarPopoverOpen(open, opener = null) {
      const popover = ensureCalendarPopoverIsBodyChild();
      if (!popover) return;
      if (open) populateCalendarSelectors();
      popover.classList.toggle("open", !!open);
      popover.setAttribute("aria-hidden", open ? "false" : "true");

      if (open) {
        document.getElementById("calendarMonthMessage").hidden = true;
        popover.style.setProperty("position", "fixed", "important");
        popover.style.setProperty("top", "50%", "important");
        popover.style.setProperty("left", "50%", "important");
        popover.style.setProperty("right", "auto", "important");
        popover.style.setProperty("bottom", "auto", "important");
        popover.style.setProperty("transform", "translate(-50%, -50%)", "important");
        popover.style.setProperty("z-index", "12000", "important");
        if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
        document.getElementById("calendarPopoverCloseBtn")?.focus({ preventScroll: true });
      }

      document.body.classList.remove("calendar-picker-open");
      requestAnimationFrame(syncLeftPanelLayout);
      setTimeout(syncLeftPanelLayout, 80);
    }

    function populateCalendarSelectors() {
      const monthSelect = document.getElementById("monthSelect");
      const yearSelect = document.getElementById("yearSelect");
      const pickingMonth = document.getElementById("calendarPopover")?.classList.contains("open");
      const [currentYear, currentMonth] = currentMonthKey?.split("-") || [];
      const month = (pickingMonth && monthSelect.value) || (currentMonth ? String(Number(currentMonth)) : "");
      const years = [...new Set(observedMonthKeys.map(key => key.slice(0, 4)))].sort();
      const year = pickingMonth && years.includes(yearSelect.value) ? yearSelect.value : currentYear;

      const needsMonths = monthSelect.options.length !== MONTH_NAMES.length;
      const needsYears = years.length !== yearSelect.options.length ||
        years.some((value, index) => value !== yearSelect.options[index].value);
      const change = needsMonths || needsYears ||
        (month && monthSelect.value !== month) || (year && yearSelect.value !== year);
      if (!change) return;

      if (needsMonths) monthSelect.replaceChildren(...MONTH_NAMES.map((name, index) => new Option(name, String(index + 1))));
      if (needsYears) yearSelect.replaceChildren(...years.map(value => new Option(value, value)));
      if (month) monthSelect.value = month;
      if (year) yearSelect.value = year;
    }

    async function renderCalendar() {
      if ((!observedData && !observedCalendarPreviewDays) || !currentMonthKey) return;
      const monthLabel = document.getElementById("monthLabel");
      const monthText = prettyMonthShort(currentMonthKey);
      if (monthLabel.textContent !== monthText) monthLabel.textContent = monthText;

      const grid = document.getElementById("calendarGrid");
      if (grid.dataset.monthKey !== currentMonthKey) {
        const [year, month] = currentMonthKey.split("-").map(Number);
        const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const cells = document.createDocumentFragment();
        for (let index = 0; index < firstWeekday; index++) {
          const blank = document.createElement("div");
          blank.className = "calendar-day empty";
          cells.append(blank);
        }
        for (let day = 1; day <= lastDay; day++) {
          const date = `${currentMonthKey}-${pad2(day)}`;
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.observedDate = date;
          button.textContent = String(day);
          button.addEventListener("click", () => {
            setObservedCalendarOpen(false);
            const archiveReady = observedCalendarPreviewDays || !observedData ? warmObservedArchive() : null;
            loadObservedDay(date, null, null, { archiveReady }).catch(error => toast(error.message));
          });
          cells.append(button);
        }
        grid.replaceChildren(cells);
        grid.dataset.monthKey = currentMonthKey;
      }

      const preview = Boolean(observedCalendarPreviewDays);
      const days = preview
        ? observedCalendarPreviewDays.filter(day => getMonthKeyFromDate(day.date) === currentMonthKey)
        : getObservedDaysForMonth(currentMonthKey);
      const daysByDate = new Map(days.map(day => [day.date, day]));
      for (const button of grid.querySelectorAll("button[data-observed-date]")) {
        const date = button.dataset.observedDate;
        const record = daysByDate.get(date);
        const stored = String(record?.classification || "").toLowerCase();
        const severity = preview || !record ? "none" : ["minor", "moderate", "major"].includes(stored)
          ? stored : classifyFloodEntries(record.hours || []);
        const selected = selectedObservedDate === date && currentViewType !== "top-tide";
        // The first index confirms dates. Use the merged archive for flood classifications.
        const className = `calendar-day${preview && record ? "" : ` day-${severity}`}${selected ? " selected" : ""}`;
        const title = record ? formatSelectedObservedDate(date) + (preview ? "" : ` • ${severity}`) : "";
        if (button.className !== className) button.className = className;
        if (button.title !== title) button.title = title;
        if (button.disabled !== !record) button.disabled = !record;
      }

      const monthIndex = observedMonthKeys.indexOf(currentMonthKey);
      document.getElementById("prevMonthBtn").disabled = monthIndex <= 0;
      document.getElementById("nextMonthBtn").disabled = monthIndex === -1 || monthIndex >= observedMonthKeys.length - 1;
      updateDayNav();
      populateCalendarSelectors();
      syncLeftPanelLayout();
    }

    function setObservedDaySelection(dateStr, dayRecord, followCalendar = true) {
      selectedObservedDate = dateStr;
      if (followCalendar) currentMonthKey = dateStr.slice(0, 7);
      const rankedEvent = topTideEvents.find(event => event?.dateKey === dateStr);
      currentSelectedLabel = dateStr;
      if (rankedEvent) {
        currentSelectedSubLabel = `${formatStageForDisplay(rankedEvent.peakStage)} peak`;
      } else if (dayRecord?.peakNAVD88 != null) {
        currentSelectedSubLabel = `${formatStageForDisplay(normalizeStageValue(dayRecord.peakNAVD88))} peak`;
      } else {
        const derived = classifyFloodEntries(dayRecord?.hours || []);
        currentSelectedSubLabel = derived === "none" ? "Observed" : derived.charAt(0).toUpperCase() + derived.slice(1);
      }
    }

    async function loadObservedDay(dateStr, preferredHourIndex = null, preferredEntry = null, options = {}) {
      const playback = options.playback;
      if (playback) ownPlaybackFrame(playback, lastRenderToken);
      else stopPlayback();
      const token = cancelPendingFloodFrame();
      const generation = ++selectionGeneration;
      if (playback) {
        playback.renderToken = token;
        playback.observedGeneration = generation;
      }
      loadObservedDay.pendingSelection = { generation, dateStr };
      try {
      if (options.archiveReady) {
        await options.archiveReady;
        if (generation !== selectionGeneration || token !== lastRenderToken) return false;
      }
      let archiveAvailable = true;
      try {
        await ensureObservedArchiveForDate(dateStr, { refreshRecent: !options.initialSelection });
      } catch {
        archiveAvailable = false;
      }
      if (generation !== selectionGeneration || token !== lastRenderToken) return false;
      const dayRecord = archiveAvailable ? getObservedDayRecord(dateStr) : null;
      const failPlaybackDay = () => {
        stopPlayback();
        const message = "The next observed day could not load. Try selecting it again.";
        setFloodFrameStatus(message, "error");
        toast(message);
        return false;
      };
      if (!dayRecord) {
        if (playback) return failPlaybackDay();
        currentDataMode = "observed";
        currentRawSeriesHours = [];
        currentSeriesHours = [];
        currentHourIndex = 0;
        currentViewType = "observed-day";
        currentSelectedLabel = "Observed";
        currentSelectedSubLabel = "";
        updateDataModeButtons();
        syncSliderBounds();
        document.getElementById("hourSlider").value = "0";
        clearFloodLayer();
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = "Observed data could not load";
        renderTimelineMeta();
        if (typeof reportFloodFrameFailure === "function") reportFloodFrameFailure();
        const message = "Observed data could not load. Try another selection or reload.";
        if (typeof setFloodFrameStatus === "function") setFloodFrameStatus(message, "error");
        toast(message);
        return false;
      }

      const rawSeries = buildObservedCanonicalSeries(dayRecord, dateStr);
      const daily = getTimelineIntervalMinutes() === 1440;
      const series = daily
        ? buildObservedDailyMaximumSeries(dateStr.slice(0, 7))
        : sampleCanonicalHydraulicSeries(rawSeries, getTimelineIntervalMinutes());

      let index;
      const selectedDayIndex = daily ? series.findIndex(entry => entry?.observedDate === dateStr) : -1;
      if (selectedDayIndex >= 0) {
        index = selectedDayIndex;
      } else if (preferredEntry) {
        index = findClosestMeasuredEntryIndex(series, preferredEntry);
      } else if (daily) {
        index = getPeakHourIndex(series);
      } else if (options.dayStep) {
        index = options.dayStep < 0 ? Math.max(0, series.length - 1) : 0;
      } else if (preferredHourIndex != null) {
        index = Math.max(0, Math.min(preferredHourIndex, Math.max(0, series.length - 1)));
      } else {
        index = getPeakHourIndex(series);
      }

      const commit = () => {
        currentDataMode = "observed";
        currentViewType = "observed-day";
        // Cadence changes rebuild the committed series, rather than editing an in-flight request.
        if (loadObservedDay.pendingSelection?.generation === generation) loadObservedDay.pendingSelection = null;
        topTideEvents = buildTopTideEvents();
        const calendarOpen = document.getElementById("observedCalendarModal")?.hidden === false;
        setObservedDaySelection(dateStr, dayRecord, !options.initialSelection || !calendarOpen);
        currentRawSeriesHours = rawSeries;
        currentSeriesHours = series;
        currentHourIndex = index;
        updateDataModeButtons();
        syncSliderBounds();
        document.getElementById("hourSlider").value = String(index);
      };

      if (!playback) {
        commit();
        await renderCalendar();
        if (generation !== selectionGeneration || token !== lastRenderToken) return false;
      } else if (!series[index]) {
        return failPlaybackDay();
      }
      const observedSelection = playback ? { series, rawSeries, commit } : null;
      const rendered = await renderHour(index, { playback, observedSelection });
      if (rendered === false || generation !== selectionGeneration) return false;
      renderTopTides();
      } finally {
        if (loadObservedDay.pendingSelection?.generation === generation) loadObservedDay.pendingSelection = null;
      }
    }

    function buildRankedFloodTimeline(event, canonical, interval) {
      const sameStage = entry => {
        const stage = getStageValue(entry);
        return Number.isFinite(stage) && Math.abs(stage - event.peakStage) < 0.00001;
      };
      const official = event.entry?.topTideSource === "historical" || event.entry?.isHistoricalTopTide;
      const recordedTime = official && event.entry.crestTimeKnown;
      const matches = canonical.filter(entry => sameStage(entry) && !entry.isMissingObservedHour);
      let crest = recordedTime ? event.entry
        : matches.find(entry => entry.isMeasuredQuarterHourArchive) || matches[0];
      if (!crest && official) crest = event.entry;
      if (!crest) {
        const day = getObservedDayRecord(event.dateKey);
        if (day) crest = getObservedSourceHoursForDay(day, { includeNativeLive: true }).find(sameStage);
      }
      if (!crest) {
        // A published daily maximum may be the only surviving observation.
        crest = {
          observedDate: event.dateKey, navd88StageFt: event.peakStage,
          isDailyPeakOnly: true, peakTimeKnown: false
        };
      }
      const dateOnly = (crest.isDailyPeakOnly && !crest.peakTimeKnown) ||
        (crest.topTideDateOnly && !recordedTime && !crest.peakTimeKnown && !crest.isFittedCrestFrame);
      let note;
      if (recordedTime || (official && dateOnly)) {
        const source = event.entry.recordType || "Published flood crest";
        note = dateOnly ? source + " • peak time unknown" : source;
      } else if (crest.isFittedCrestFrame || crest.stormReplay) {
        note = "Calibrated storm replay • estimated peak time";
      } else if (dateOnly) {
        note = "Daily peak • peak time unknown";
      } else if (crest.isLiveObservedBackfill) {
        note = "Live gauge archive peak";
      } else {
        const quality = crest.observationQuality;
        note = quality === "I" || crest.isInterpolatedTimelineFrame ? "Interpolated 15-minute archive peak"
          : quality === "M" || crest.isMeasuredQuarterHourArchive ? "Measured 15-minute archive peak"
          : "15-minute archive peak";
      }
      if (recordedTime && canonical.length > 1) {
        const time = entryTimeMs(crest);
        const frame = canonical.find(entry => entryTimeMs(entry) === time && sameStage(entry));
        // A documented off-cadence peak participates in the same antecedent
        // and ebb calculation as the export of that observation.
        crest = frame ? { ...frame, ...crest } : annotateHydraulicSeries([
          ...canonical.filter(entry => entryTimeMs(entry) !== time), crest
        ].sort((a, b) => entryTimeMs(a) - entryTimeMs(b))).find(entry => entryTimeMs(entry) === time);
      }
      const onlyCrest = event.sourceType === "historical" || canonical.length <= 1;
      const ranked = {
        ...crest, rankedPeakHasReplay: !onlyCrest, topTideDisplayDate: event.title, topTideDateOnly: Boolean(dateOnly),
        observedDate: event.dateKey, rankedPeakNote: note
      };
      if (onlyCrest || interval === 1440) {
        return { series: [{ ...ranked, ...(interval === 1440 && {isDailyMaximum: true, observationInterval: "daily", timelineIntervalMinutes: 1440}) }], peakIndex: 0 };
      }
      const series = sampleCanonicalHydraulicSeries(canonical, interval);
      const time = dateOnly ? null : entryTimeMs(ranked);
      // Keep every original hourly reading, even if an official crest was
      // reported separately at that time. Insert only the ranked observation.
      let peakIndex = Number.isFinite(time)
        ? series.findIndex(entry => entryTimeMs(entry) === time && sameStage(entry)) : -1;
      if (peakIndex >= 0) {
        series[peakIndex] = { ...series[peakIndex], ...ranked };
      } else {
        peakIndex = Number.isFinite(time) ? series.findIndex(entry => entryTimeMs(entry) > time) : 0;
        if (peakIndex < 0) peakIndex = series.length;
        series.splice(peakIndex, 0, ranked);
      }
      return { series, peakIndex };
    }

    async function loadTopTideEvent(index, preferredEntry = null) {
      const generation = ++selectionGeneration;
      if (!topTideEvents[index]) throw new Error("Top 10 flood crest not available.");
      stopPlayback();
      let floodSelectionToken = cancelPendingFloodFrame();
      // A click on the currently active data mode still cancels this pending
      // historical selection. Only this request may clear its owner stamp.
      loadTopTideEvent.pendingSelectionGeneration = generation;
      const requestedEvent = topTideEvents[index];
      const requestedDate = requestedEvent.dateKey || requestedEvent.entry?.observedDate || null;

      try {
      if (!observedData) await warmRankedFloodArchive();
      if (generation !== selectionGeneration) return false;
      if (!historicTopTideEntries.length) {
        // A selected indexed peak remains available when the supplemental
        // historical crest file is temporarily offline.
        await loadHistoricalTopTides().catch(error => console.warn("Historical crest metadata unavailable.", error));
      }
      if (generation !== selectionGeneration) return false;
      mergeHistoricalCrestsIntoObservedIndex();
      if (generation !== selectionGeneration) return false;
      let event = topTideEvents.find(candidate => candidate?.dateKey === requestedDate) || requestedEvent;
      if (requestedDate) {
        const archiveSource = getObservedArchiveSourceForDate(requestedDate);
        // Finish the compact Lewes day index before loading a pre-Stone Harbor
        // record. Otherwise its idle refresh can replace the event catalog
        // after this click has already captured the crest-only placeholder,
        // leaving the first replay stuck at "Maximum extent" until the user
        // changes the timeline interval.
        if (archiveSource === "lewes") await ensureLewesArchiveIndex();
        if (generation !== selectionGeneration) return false;
        await ensureObservedArchiveForDate(requestedDate);
        if (generation !== selectionGeneration) return false;
        topTideEvents = buildTopTideEvents(requestedDate);
        event = topTideEvents.find(candidate => candidate?.dateKey === requestedDate) || event;
      }
      currentDataMode = "observed";
      updateDataModeButtons();
      // Overlay/cadence changes belonged to this data request while it loaded.
      // Once its series commits, later controls rebuild that historical series.
      if (loadTopTideEvent.pendingSelectionGeneration === generation) {
        loadTopTideEvent.pendingSelectionGeneration = null;
      }
      floodSelectionToken = lastRenderToken;
      currentViewType = "top-tide";
      currentSelectedLabel = `Flood #${event.rank}`;
      currentSelectedSubLabel = formatStageForDisplay(event.peakStage);
      selectedObservedDate = event.dateKey || event.entry.observedDate || null;
      if (selectedObservedDate) currentMonthKey = selectedObservedDate.slice(0, 7);

      const eventSeries = (event.series && event.series.length ? event.series : [event.entry]);
      const eventCanonicalSeries = event.canonicalSeries && event.canonicalSeries.length
        ? event.canonicalSeries
        : eventSeries;
      const isCrestOnly = event.sourceType === "historical" || eventCanonicalSeries.length <= 1;
      currentRawSeriesHours = eventCanonicalSeries.map((entry, idx) => ({
        ...entry,
        topTideHourIndex: idx,
        topTideDateOnly: isCrestOnly,
        topTideDisplayDate: event.title,
        observationInterval: isCrestOnly ? "crest" : (entry.observationInterval || "1hour"),
        isHistoricalTopTide: isCrestOnly && Boolean(entry.isHistoricalTopTide || event.sourceType === "historical")
      }));
      const ranked = buildRankedFloodTimeline(event, currentRawSeriesHours, getTimelineIntervalMinutes());
      currentSeriesHours = ranked.series.map((entry, idx) => ({ ...entry, topTideHourIndex: idx }));
      syncSliderBounds();
      currentHourIndex = preferredEntry && !isCrestOnly
        ? findClosestMeasuredEntryIndex(currentSeriesHours, preferredEntry)
        : ranked.peakIndex;
      document.getElementById("hourSlider").value = String(currentHourIndex);

      observedMonthKeys = buildObservedMonthKeysFromDays(getObservedDays());
      populateCalendarSelectors();
      await renderCalendar();
      if (floodSelectionToken !== lastRenderToken || generation !== selectionGeneration) return false;
      const rendering = renderHour(currentHourIndex);
      // renderHour creates its own render token synchronously.
      floodSelectionToken = lastRenderToken;
      await rendering;
      if (floodSelectionToken !== lastRenderToken || generation !== selectionGeneration) return false;
      renderTopTides();
      scheduleHistoricalTopTideWarmup();
      } catch (error) {
        if (generation !== selectionGeneration) return false;
        if (loadTopTideEvent.pendingSelectionGeneration !== generation && floodSelectionToken !== lastRenderToken) return false;
        throw error;
      } finally {
        if (loadTopTideEvent.pendingSelectionGeneration === generation) {
          loadTopTideEvent.pendingSelectionGeneration = null;
        }
      }
    }

    async function setTimelineIntervalMinutes(minutes) {
      const requested = Number(minutes);
      const nextMinutes = requested === 15 || requested === 1440 ? requested : 60;
      const previousMinutes = getTimelineIntervalMinutes();
      if (nextMinutes === previousMinutes) return;
      stopPlayback();

      // Interval choices belong to a pending data selection. They must not
      // cancel its request or preserve a timestamp from the previous mode.
      const observedSelectionPending = currentDataMode === "observed" && (
        loadObservedDay.pendingSelection?.generation === selectionGeneration ||
        switchDataMode.pendingObservedSelectionGeneration === selectionGeneration
      );
      const modeledSelectionPending = currentDataMode === "return-interval" &&
        loadReturnInterval.pendingSelection?.generation === selectionGeneration;
      const topTideSelectionPending = loadTopTideEvent.pendingSelectionGeneration === selectionGeneration;
      const forecastSelectionPending = currentDataMode === "forecast" && loadForecast.pendingSelectionGeneration === selectionGeneration;
      if (observedSelectionPending || modeledSelectionPending || topTideSelectionPending || forecastSelectionPending) {
        toast("");
        currentTimelineIntervalMinutes = nextMinutes;
        updateTimelineIntervalUI();
        return;
      }
      const referenceEntry = currentSeriesHours[getTimelineNavigationIndex()] || null;
      const observedDate = referenceEntry?.observedDate || selectedObservedDate;
      const generation = ++selectionGeneration;
      const floodSelectionToken = cancelPendingFloodFrame();
      toast("");
      currentTimelineIntervalMinutes = nextMinutes;
      updateTimelineIntervalUI();

      if (currentDataMode === "observed" && nextMinutes !== 60) {
        try {
          if (observedDate) await ensureObservedArchiveForDate(observedDate);
        } catch (error) {
          if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return false;
          currentTimelineIntervalMinutes = previousMinutes;
          updateTimelineIntervalUI();
          floodFrameState = currentFloodLayer ? "ready" : "failed";
          document.body.dataset.floodFrame = floodFrameState;
          const message = "Observed detail could not load. Previous interval shown. Select an interval to retry.";
          setFloodFrameStatus(message, "error");
          toast(message);
          return false;
        }
      }
      if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return false;

      if (currentViewType === "return-interval" || currentDataMode === "return-interval") {
        currentDataMode = "return-interval";
        currentViewType = "return-interval";
        updateDataModeButtons();
        const loaded = await loadReturnInterval(referenceEntry, { generation });
        if (generation !== selectionGeneration || loaded === false) return false;
        await renderHour(currentHourIndex);
        return;
      }

      if (currentViewType === "forecast" || currentDataMode === "forecast") {
        currentDataMode = "forecast";
        currentViewType = "forecast";
        updateDataModeButtons();
        await loadForecast(referenceEntry, { generation });
        if (generation !== selectionGeneration || floodSelectionToken !== lastRenderToken) return false;
        renderTopTides();
        await renderHour(currentHourIndex);
        return;
      }

      if (currentViewType === "observed-day" && observedDate) {
        await loadObservedDay(observedDate, null, referenceEntry);
        return;
      }

      if (currentViewType === "top-tide" && selectedObservedDate) {
        topTideEvents = buildTopTideEvents();
        const nextIndex = topTideEvents.findIndex(event => event.dateKey === selectedObservedDate);
        if (nextIndex >= 0) {
          await loadTopTideEvent(nextIndex, referenceEntry);
        } else {
          await loadObservedDay(selectedObservedDate, null, referenceEntry);
        }
        return;
      }

      refreshCurrentDisplayText();
    }

    async function switchOverlayMode(mode) {
      if (mode === currentOverlayMode && (typeof floodFrameState === "undefined" || floodFrameState !== "failed")) return;

      stopPlayback();
      const index = getTimelineNavigationIndex();
      const dataSelectionPending = (currentDataMode === "forecast" &&
        loadForecast.pendingSelectionGeneration === selectionGeneration) ||
        (currentDataMode === "observed" && (
          loadObservedDay.pendingSelection?.generation === selectionGeneration ||
          switchDataMode.pendingObservedSelectionGeneration === selectionGeneration
        ));
      if (!dataSelectionPending) cancelPendingFloodFrame();
      toast("");
      currentOverlayMode = mode;
      updateModeButtons();

      if (dataSelectionPending || loadTopTideEvent.pendingSelectionGeneration === selectionGeneration) return;
      if (currentDataMode === "return-interval" && loadReturnInterval.pendingSelection?.generation === selectionGeneration) {
        setFloodFrameStatus("", "info");
        return;
      }
      await renderHour(index);
    }

    async function refreshInitialObservedReplay(date, selection, playback, frame) {
      await backgroundDataPromise;
      if (selection !== selectionGeneration || playback !== playbackGeneration || frame !== lastRenderToken ||
          currentDataMode !== "observed" || currentViewType !== "observed-day" || selectedObservedDate !== date) return;

      const latest = getLatestObservedDate();
      if (!latest) return;
      if (latest === date) {
        const day = getObservedDayRecord(date);
        if (!day?.liveBackfilled) return;
        const daily = getTimelineIntervalMinutes() === 1440;
        const shown = daily ? currentSeriesHours : currentRawSeriesHours;
        const fresh = daily ? buildObservedDailyMaximumSeries(date.slice(0, 7)) : buildObservedCanonicalSeries(day, date);
        if (fresh.length === shown.length && fresh.every((entry, index) =>
          entryTimeMs(entry) === entryTimeMs(shown[index]) && getStageValue(entry) === getStageValue(shown[index]) &&
          entry.observationQuality === shown[index].observationQuality)) return;
      }
      await loadObservedDay(latest, null, null, { initialSelection: true });
    }

    async function switchDataMode(mode) {
      let modeFailureToken = lastRenderToken;
      let modeFailureGeneration = null;
      try {
      if (mode === currentDataMode &&
          ((mode === "forecast" && loadForecast.pendingSelectionGeneration === selectionGeneration) ||
           (mode === "return-interval" && loadReturnInterval.pendingSelection?.generation === selectionGeneration))) return;
      // A V41 run can still cover several days after its replacement arrives.
      // Recheck on Forecast selection without interrupting a replay in progress.
      const displayedForecast = mode === "forecast" && getForecastSourceForNotice();
      const nextRunDue = displayedForecast && isV41Forecast(forecastData) &&
        Date.now() >= Date.parse(forecastData.issuedUtc) + 6 * 60 * 60 * 1000;
      const retryStale = mode === "forecast" && Boolean(nextRunDue || getForecastFreshness(displayedForecast).state);
      const replayEntry = retryStale && currentViewType === "forecast" ? currentSeriesHours[getTimelineNavigationIndex()] : null;
      if (!retryStale && mode === currentDataMode && currentViewType !== "top-tide" && currentSeriesHours.length
          && (typeof floodFrameState === "undefined" || floodFrameState !== "failed")
          && loadTopTideEvent.pendingSelectionGeneration !== selectionGeneration) return;
      const generation = ++selectionGeneration;
      modeFailureGeneration = generation;
      stopPlayback();
      const floodSelectionToken = cancelPendingFloodFrame();
      modeFailureToken = floodSelectionToken;
      toast("");

      if (mode === "forecast") {
        currentDataMode = "forecast";
        updateDataModeButtons();
        await loadForecast(replayEntry, { generation, forceRefresh: retryStale, retryStale, selectCurrent: retryStale });
      if (floodSelectionToken !== lastRenderToken) return false;
        if (generation !== selectionGeneration) return;
        renderTopTides();
        await renderHour(currentHourIndex);
        return;
      }

      if (mode === "return-interval") {
        currentDataMode = "return-interval";
        currentViewType = "return-interval";
        updateDataModeButtons();
        const loaded = await loadReturnInterval(null, { generation });
        if (generation !== selectionGeneration || loaded === false) return false;
        renderTopTides();
        await renderHour(currentHourIndex);
        return;
      }

      currentDataMode = "observed";
      switchDataMode.pendingObservedSelectionGeneration = generation;
      updateDataModeButtons();
      const preferredObservedDate = currentViewType === "top-tide" ? null : selectedObservedDate;
      // The old image may remain visible while loading, but its forecast
      // timeline and labels must not be presented as observations.
      currentViewType = "observed-day";
      currentRawSeriesHours = [];
      currentSeriesHours = [];
      currentHourIndex = 0;
      currentSelectedLabel = "Observed";
      currentSelectedSubLabel = "";
      syncSliderBounds();
      document.getElementById("hourSlider").value = "0";
      renderSelectionMeta(null, null, null);
      document.getElementById("stageSubText").textContent = "";
      renderTimelineMeta();
      renderTimelineDays();
      setFloodFrameStatus("", "info");
      // Replay the published archive while the latest gauge readings refresh independently.
      await warmBackgroundData({ waitForRefresh: false });
      if (generation !== selectionGeneration) return;
      await renderCalendar();
      if (generation !== selectionGeneration) return;

      const defaultDate = preferredObservedDate || getLatestObservedDate();
      if (defaultDate) {
        const replay = loadObservedDay(defaultDate, null, null, { initialSelection: true });
        const replaySelection = selectionGeneration;
        const replayPlayback = playbackGeneration;
        const rendered = await replay;
        if (rendered === false || replaySelection !== selectionGeneration) return false;
        scheduleHistoricalTopTideWarmup();
        if (!preferredObservedDate) {
          // The initial archive frame is usable immediately. Apply later readings
          // only while that automatic replay still owns the map.
          refreshInitialObservedReplay(defaultDate, replaySelection, replayPlayback, lastRenderToken)
            .catch(error => console.warn("Newer observed tides could not replace the initial replay.", error));
        }
      } else {
        throw new Error("No observed dates were found in observed.json.");
      }
      } catch (error) {
        if ((mode !== "observed" && modeFailureToken !== lastRenderToken) || currentDataMode !== mode) return false;
        if (modeFailureGeneration !== null && modeFailureGeneration !== selectionGeneration) return false;
        const failedMode = mode;
        const failedLabel = failedMode === "forecast" ? "Forecast" : failedMode === "return-interval" ? "Modeled flood" : "Observed";
        currentDataMode = failedMode;
        currentRawSeriesHours = [];
        currentSeriesHours = [];
        currentHourIndex = 0;
        currentViewType = failedMode === "observed" ? "observed-day" : failedMode;
        currentSelectedLabel = failedMode === "forecast" ? getForecastScenarioLabel() : failedLabel;
        currentSelectedSubLabel = "";
        updateDataModeButtons();
        syncSliderBounds();
        document.getElementById("hourSlider").value = "0";
        clearFloodLayer();
        renderSelectionMeta(null, null, null);
        document.getElementById("stageSubText").textContent = `${failedLabel} data could not load`;
        renderTimelineMeta();
        if (typeof reportFloodFrameFailure === "function") reportFloodFrameFailure();
        const message = `${failedLabel} data could not load. Try another selection or reload.`;
        if (typeof setFloodFrameStatus === "function") setFloodFrameStatus(message, "error");
        toast(message);
        return false;
      } finally {
        if (switchDataMode.pendingObservedSelectionGeneration === modeFailureGeneration) {
          switchDataMode.pendingObservedSelectionGeneration = null;
        }
      }
    }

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

    function formatLocalBannerTime(value) {
      if (!value) return "";
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return "";
      return formatFixedESTFromUtc(d.toISOString());
    }

    async function checkNwsAlerts() {
      if (TOWN_CONFIG?.alerts?.enabled === false) {
        setBanner(false);
        document.body.dataset.nwsAlertState = "disabled";
        return "disabled";
      }
      if (nwsAlertPromise) return nwsAlertPromise;
      nwsAlertPromise = (async () => {
        const zoneCodes = new Set((TOWN_CONFIG?.alerts?.zoneCodes || []).filter(Boolean).map(String));
        let incomplete = false;
        if (NWS_POINT_URL) {
          try {
            const point = await fetchJson(NWS_POINT_URL, { timeoutMs: 15000 });
            [point?.properties?.forecastZone, point?.properties?.county].forEach(url => {
              const code = String(url || "").split("/").pop();
              if (code) zoneCodes.add(code);
            });
          } catch (error) {
            incomplete = true;
            // A failed point lookup can still refresh zones discovered earlier.
            for (const zoneCode of lastSuccessfulNwsAlerts?.byZone?.keys() || []) zoneCodes.add(zoneCode);
          }
        }
        const allFeatures = [];
        const cachedFeatures = [];
        const byZone = new Map();
        await Promise.all(Array.from(zoneCodes, async zoneCode => {
          try {
            const alerts = await fetchJson(`https://api.weather.gov/alerts/active?zone=${encodeURIComponent(zoneCode)}`,
              { timeoutMs: 15000 });
            if (!Array.isArray(alerts?.features)) throw new Error("Invalid alert response");
            byZone.set(zoneCode, alerts.features);
            allFeatures.push(...alerts.features);
          } catch (error) {
            incomplete = true;
            const cached = lastSuccessfulNwsAlerts?.byZone?.get(zoneCode);
            if (cached) {
              byZone.set(zoneCode, cached);
              cachedFeatures.push(...cached);
            }
          }
        }));
        // Only failed zones reuse cached alerts. A healthy empty response is
        // authoritative for its own zone; fresh copies win across zone overlap.
        const candidates = allFeatures.concat(cachedFeatures);
        const now = Date.now();
        const seen = new Set();
        const floodAlerts = candidates.filter(feature => {
          const id = String(feature?.id || feature?.properties?.id || "");
          if (id && seen.has(id)) return false;
          if (id) seen.add(id);
          const expires = Date.parse(feature?.properties?.expires || "");
          if (Number.isFinite(expires) && expires <= now) return false;
          return /(coastal flood|storm surge|lakeshore flood|flood warning|flood watch|flood advisory)/i.test(feature?.properties?.event || "");
        });
        const alertPriority = feature => /warning/i.test(feature?.properties?.event || "") ? 3
          : /watch/i.test(feature?.properties?.event || "") ? 2 : 1;
        floodAlerts.sort((a, b) => alertPriority(b) - alertPriority(a));
        const unavailable = incomplete || !zoneCodes.size;
        if (byZone.size || lastSuccessfulNwsAlerts) {
          lastSuccessfulNwsAlerts = { features: floodAlerts, byZone,
            checkedAt: unavailable ? lastSuccessfulNwsAlerts?.checkedAt : new Date().toISOString() };
        }
        const shown = floodAlerts;
        const state = unavailable ? (lastSuccessfulNwsAlerts?.checkedAt || shown.length ? "stale" : "unavailable") : shown.length ? "active" : "none";
        document.body.dataset.nwsAlertState = state;
        const primary = shown[0]?.properties || {};
        const checked = lastSuccessfulNwsAlerts?.checkedAt;
        const meta = unavailable
          ? `Alert updates unavailable${checked ? "; last checked " + formatLocalBannerTime(checked) : ". Please check weather.gov"}`
          : [primary.severity, primary.expires ? `Until ${formatLocalBannerTime(primary.expires)}` : ""].filter(Boolean).join(" • ");
        setBanner(unavailable || shown.length > 0, primary.event || (unavailable ? "Flood alert status unavailable" : "No active flood alerts"), meta, shown.length);
        const countLabel = document.getElementById("bannerCount");
        if (unavailable && countLabel) countLabel.textContent = shown.length ? `${shown.length} last reported` : "Status unknown";
        return state;
      })().finally(() => { nwsAlertPromise = null; });
      return nwsAlertPromise;
    }

    function startNwsAlertRefresh() {
      if (nwsAlertRefreshTimer !== null) window.clearInterval(nwsAlertRefreshTimer);
      nwsAlertRefreshTimer = null;
      if (TOWN_CONFIG?.alerts?.enabled === false) { setBanner(false); return; }
      checkNwsAlerts().catch(error => console.warn("Flood alert refresh failed.", error));
      nwsAlertRefreshTimer = window.setInterval(() => {
        checkNwsAlerts().catch(error => console.warn("Flood alert refresh failed.", error));
      }, 5 * 60 * 1000);
    }

    function formatExpectedFloodCount(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return "—";
      if (n > 0 && n < 1) return "<1";
      return n >= 100 ? Math.round(n).toLocaleString() : n.toFixed(n < 10 ? 1 : 0);
    }

    function formatFloodIntervalValue(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return "—";
      if (n <= 0) return "0";
      if (n < 0.1) return "<0.1";
      if (n < 10) return n.toFixed(1);
      return n >= 100 ? Math.round(n).toLocaleString() : Math.round(n).toString();
    }

    const FLOOD_PROJECTION_SCENARIOS = {
      observedTrend: { label: "Existing trend", color: "#e2e8f0" },
      low: { label: "NOAA Low", color: "#2dd4bf" },
      intermediateLow: { label: "NOAA Int. Low", color: "#38bdf8" },
      intermediate: { label: "NOAA Intermediate", color: "#facc15" },
      intermediateHigh: { label: "NOAA Int. High", color: "#fb923c" },
      high: { label: "NOAA High", color: "#fb7185" }
    };
    let selectedFloodProjectionScenario = "intermediate";
    let floodHistoryRequest = 0;
    let parcelAreaStagesPromise = null;
    const PARCEL_PROJECTION_SHARES = [25, 50, 75];
    const pendingPropertyGestureUpdates = new WeakSet();

    // Keep the action clear of the map credits, even when a tap is just above
    // the timeline. Allow for the attribution growing as the basemap loads.
    function compactDepthPopupPadding(bottom) {
      const credits = map.attributionControl?.getContainer()?.getBoundingClientRect();
      if (credits?.height) {
        const top = credits.bottom - Math.max(credits.height, 40);
        bottom = Math.max(bottom, Math.ceil(window.innerHeight - top + 6));
      }
      const available = window.innerHeight - bottom;
      return [Math.min(126, Math.max(70, available - 254)), bottom];
    }

    function openPersistentFloodPopup(latlng, html, maxWidth = 360) {
      if (!map) ensureMap();
      persistentDepthQueryContext = null;
      if (persistentFloodPopup && map.hasLayer(persistentFloodPopup)) {
        map.removeLayer(persistentFloodPopup);
      }
      const mobilePopup = isCompactFloodmapperLayout();
      const compactLandscapePopup = mobilePopup && window.innerHeight <= 560 && window.innerWidth > window.innerHeight;
      const desktopRightRailWidth = mobilePopup
        ? 0
        : Math.ceil(document.getElementById("rightRail")?.getBoundingClientRect().width || 0);
      const isHouseAlertPopup = String(html).includes("house-alert-popup");
      const isDepthQueryPopup = String(html).includes("depth-query-popup");
      const requestedPopupWidth = compactLandscapePopup && isHouseAlertPopup ? 520 : maxWidth;
      const viewportPopupWidth = mobilePopup
        ? Math.max(240, Math.min(requestedPopupWidth, window.innerWidth - 28))
        : requestedPopupWidth;
      let topPadding = mobilePopup ? 126 : 16;
      let bottomPadding = mobilePopup
        ? Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--shorely-mobile-timeline-height")) + 16 || 140
        : 16;
      if (isDepthQueryPopup && mobilePopup) [topPadding, bottomPadding] = compactDepthPopupPadding(bottomPadding);
      let rightPadding = mobilePopup ? 10 : desktopRightRailWidth + 30;
      if (isHouseAlertPopup || isDepthQueryPopup || String(html).includes("nsi-structure-popup")) {
        const directionControl = document.getElementById("nwDefaultNavControl")?.getBoundingClientRect();
        if (directionControl?.width && directionControl.left >= viewportPopupWidth + 36) {
          rightPadding = Math.max(rightPadding, Math.ceil(window.innerWidth - directionControl.left + 12));
        } else if (mobilePopup && directionControl?.height &&
          directionControl.bottom + 64 <= window.innerHeight - bottomPadding) {
          // A wide card cannot fit to the left of the controls on a phone.
          topPadding = Math.max(topPadding, Math.ceil(directionControl.bottom + 12));
        }
      }
      const popup = L.popup({
        className: isDepthQueryPopup ? "shorely-flood-popup shorely-depth-popup" : "shorely-flood-popup",
        maxWidth: viewportPopupWidth,
        minWidth: 0,
        autoClose: false,
        closeOnClick: false,
        closeButton: true,
        keepInView: !document.body.classList.contains("map-3d-ready"),
        autoPan: !document.body.classList.contains("map-3d-ready"),
        autoPanPaddingTopLeft: L.point(mobilePopup ? 10 : 16, topPadding),
        autoPanPaddingBottomRight: L.point(rightPadding, bottomPadding)
      })
        .setLatLng(latlng)
        .setContent(html)
        .addTo(map);
      persistentFloodPopup = popup;
      document.body.classList.add("persistent-flood-popup-open");
      if (isHouseAlertPopup || isDepthQueryPopup) wireShortLeafletPopup(popup, isDepthQueryPopup);
      popup.once("remove", () => {
        if (persistentFloodPopup === popup) {
          persistentFloodPopup = null;
          persistentDepthQueryContext = null;
          document.body.classList.remove("persistent-flood-popup-open");
        }
      });
      return popup;
    }

    function wireShortLeafletPopup(popup, isDepthQueryPopup) {
      const element = popup.getElement();
      const pane = element.parentElement;
      const app = document.getElementById("app");
      const shortLayout = window.matchMedia("(orientation:landscape) and (max-height:420px)");
      const autoPan = popup.options.autoPan;
      const content = element.querySelector(".leaflet-popup-content");
      function reveal(control) {
        if (!element.classList.contains("nw-short-leaflet-popup") || !content.contains(control) ||
            content.scrollHeight <= content.clientHeight) return;
        const top = content.getBoundingClientRect().top + content.clientTop;
        const bottom = top + content.clientHeight;
        const bounds = control.getBoundingClientRect();
        if (bounds.top < top) content.scrollTop += bounds.top - top - 4;
        else if (bounds.bottom > bottom) content.scrollTop += bounds.bottom - bottom + 4;
      }
      let anchorFrame = 0;
      function updateAnchor() {
        const compact = isCompactFloodmapperLayout();
        const dock = document.getElementById("timelineDock")?.getBoundingClientRect();
        const rail = document.getElementById("rightRail")?.getBoundingClientRect();
        const panel = document.getElementById("leftPanel")?.getBoundingClientRect();
        const right = Math.ceil(rail?.width || 0) + 30;
        const left = Math.ceil(panel?.right || 0) + 12;
        const fitsBetweenPanels = left + right + element.offsetWidth <= innerWidth;
        popup.options.autoPanPaddingTopLeft = compact ? L.point(10, 126) : L.point(fitsBetweenPanels ? left : 16, 16);
        popup.options.autoPanPaddingBottomRight = compact
          ? L.point(10, dock?.height ? innerHeight - dock.top + 8 : 140)
          : L.point(right, 16);
        if (isDepthQueryPopup && compact) {
          [popup.options.autoPanPaddingTopLeft.y, popup.options.autoPanPaddingBottomRight.y] =
            compactDepthPopupPadding(popup.options.autoPanPaddingBottomRight.y);
        }
        popup.options.autoPan = autoPan;
        if (isDepthQueryPopup) {
          // Leaflet 1.9 caches the old card width and skips a pan if it was
          // interrupted by rotation. Remeasure without replacing the button
          // that an open depth dialog must return focus to when it closes.
          popup._autopanning = false;
          popup._updateLayout();
        }
        popup.setLatLng(popup.getLatLng());
      }
      let renderer3d = document.body.classList.contains("map-3d-ready");
      function sync(event) {
        if (renderer3d) {
          popup.options.autoPan = false;
          cancelAnimationFrame(anchorFrame);
          return;
        }
        const short = innerHeight <= 420 && innerWidth > innerHeight;
        const parent = short ? app : pane;
        if (short || event) {
          // Leaflet's moveend can run before the surrounding controls finish
          // their resize. Recompute padding after the new layout is in place.
          popup.options.autoPan = false;
          cancelAnimationFrame(anchorFrame);
          if (!short) anchorFrame = requestAnimationFrame(() => {
            anchorFrame = requestAnimationFrame(updateAnchor);
          });
        }
        if (element.parentElement === parent) {
          if (short) reveal(document.activeElement);
          return;
        }
        const focused = element.contains(document.activeElement) ? document.activeElement : null;
        // A short card needs its own scroll surface above the map controls.
        // Keep it in the app's modal-isolation branch and preserve its map anchor.
        element.classList.toggle("nw-short-leaflet-popup", short);
        parent.appendChild(element);
        if (focused && document.activeElement === document.body && !focused.closest("[inert]")) {
          focused.focus({ preventScroll: true });
        }
      }
      element.addEventListener("focusin", event => reveal(event.target));
      window.addEventListener("resize", sync, true);
      shortLayout.addEventListener("change", sync);
      const rendererObserver = new MutationObserver(() => {
        const ready = document.body.classList.contains("map-3d-ready");
        if (ready === renderer3d) return;
        renderer3d = ready;
        // A graphics fallback can return to Leaflet without a viewport resize.
        sync(true);
      });
      rendererObserver.observe(document.body, { attributeFilter: ["class"] });
      popup.once("remove", () => {
        rendererObserver.disconnect();
        cancelAnimationFrame(anchorFrame);
        window.removeEventListener("resize", sync, true);
        shortLayout.removeEventListener("change", sync);
      });
      sync();
    }

    function deferPropertyPopupUpdate(element, refresh) {
      const active = element?.querySelector(".house-alert-cta:active, .point-forecast-action:active, .property-help summary:active");
      if (!active) return false;
      if (!pendingPropertyGestureUpdates.has(active)) {
        pendingPropertyGestureUpdates.add(active);
        const controller = new AbortController();
        const finish = () => {
          controller.abort();
          pendingPropertyGestureUpdates.delete(active);
          requestAnimationFrame(refresh);
        };
        for (const event of ["pointerup", "pointercancel", "keyup", "blur"]) {
          window.addEventListener(event, finish, { capture: true, signal: controller.signal });
        }
      }
      return true;
    }

    function updatePropertyPopup(popup, html) {
      if (popup.getContent() === html) return;
      const element = popup.getElement?.();
      const selector = ".house-alert-cta, .point-forecast-action, .property-help summary";
      // Leave the control connected until its pointer or keyboard gesture ends.
      if (deferPropertyPopupUpdate(element, () => {
        if (persistentFloodPopup === popup) updatePersistentDepthQueryPopup();
      })) return;
      const controls = Array.from(element?.querySelectorAll(selector) || []);
      const focusedIndex = controls.indexOf(document.activeElement);
      const helpOpen = element?.querySelector(".property-help")?.open;
      popup.setContent(html);
      popup.update();
      if (element?.isConnected) {
        const help = element.querySelector(".property-help");
        if (help) help.open = Boolean(helpOpen);
        element.querySelectorAll(selector)[focusedIndex]?.focus({ preventScroll: true });
      }
    }

    function buildPointDepthChartActionHtml(reading = "") {
      if (typeof getPointDepthChartTitle !== "function") return "";
      const label = escapeTownAddressHtml(getPointDepthChartTitle());
      // One focus target lets the numeric reading and the action open the same point.
      return '<button class="point-forecast-action' + (reading ? ' point-visualize-entry' : '') +
        '" type="button" aria-haspopup="dialog" data-focus-restore-key="point-forecast">' + reading +
        '<span class="point-forecast-label">' + label + ' <span aria-hidden="true">→</span></span></button>';
    }

    function buildHouseAlertPopup(feature) {
      const p = feature?.properties || {};
      const address = escapeTownAddressHtml(p.address || `Selected ${TOWN_CONFIG.site.name} parcel`);
      const focusRestoreKey = p.parcelId == null ? "" : ` data-focus-restore-key="${escapeTownAddressHtml("parcel-profile:" + p.parcelId)}"`;
      return '<div class="house-alert-popup building-info-card">' +
        '<span class="house-alert-kicker">Building</span>' +
        '<h3>' + address + '</h3>' +
        buildPointDepthChartActionHtml() +
        '<button class="house-alert-cta" type="button"' + focusRestoreKey + '>See Flood History &amp; Projections</button>' +
        '</div>';
    }

    function openParcelFloodPrompt(feature, latlng) {
      selectedParcelFeature = feature;
      const p = feature?.properties || {};
      const popupLatLng = latlng || L.latLng(
        Number(p.centroidLat || p.analysisLat),
        Number(p.centroidLon || p.analysisLon)
      );
      const popup = openPersistentFloodPopup(popupLatLng, buildHouseAlertPopup(feature), 460);
      persistentDepthQueryContext = { popup, kind: "building", feature };
      return popup;
    }

    function hasValidFloodProjectionData(data) {
      if (!/flood-history-projections-v4$/.test(String(data?.schema || ""))) return false;
      const { years, elevationGridFtNavd88: elevations, historicFloodEventCountByElevation: historic, scenarioOrder } = data;
      const increasing = (values, valid) => Array.isArray(values) && values.length > 0 &&
        values.every((value, index) => valid(value) && (index === 0 || value > values[index - 1]));
      const minimumDepth = data.floodDefinition?.minimumDepthFt;
      const maximumCount = data.independentTidesPerYear;
      if (!increasing(years, Number.isInteger) || !increasing(elevations, Number.isFinite) ||
          !Number.isFinite(minimumDepth) || minimumDepth < 0 || !Number.isFinite(maximumCount) || maximumCount <= 0 ||
          !Array.isArray(historic) || historic.length !== elevations.length ||
          !historic.every((count, index) => Number.isInteger(count) && count >= 0 && (index === 0 || count <= historic[index - 1])) ||
          !Array.isArray(scenarioOrder) || !scenarioOrder.length || new Set(scenarioOrder).size !== scenarioOrder.length) return false;
      return scenarioOrder.every(key => {
        if (typeof key !== "string" || !key || !Object.hasOwn(data.annualFloodEventCount || {}, key)) return false;
        const record = data.annualFloodEventCount[key];
        return ["estimate", "lower95", "upper95"].every(band => {
          const rows = record?.[band];
          return Array.isArray(rows) && rows.length === elevations.length && rows.every(row =>
            Array.isArray(row) && row.length === years.length &&
            row.every(count => Number.isFinite(count) && count >= 0 && count <= maximumCount));
        }) && record.lower95.every((row, i) => row.every((count, j) => count <= record.upper95[i][j]));
      });
    }

    async function ensureFloodProjectionData() {
      if (houseAlertCdfData) return houseAlertCdfData;
      if (!HOUSE_ALERT_CDF_URL) throw new Error("Flood projection data is not configured.");
      if (!houseAlertCdfPromise) {
        const generation = archiveGeneration;
        const request = fetchJson(HOUSE_ALERT_CDF_URL, { cache: "no-cache" })
          .then(payload => {
            if (generation !== archiveGeneration) throw new Error("Flood projection request superseded by Reload.");
            if (!hasValidFloodProjectionData(payload)) {
              throw new Error("The flood projection dataset needs to be refreshed.");
            }
            houseAlertCdfData = payload;
            return payload;
          })
          .catch(error => {
            if (houseAlertCdfPromise === request) houseAlertCdfPromise = null;
            throw error;
          });
        houseAlertCdfPromise = request;
      }
      return houseAlertCdfPromise;
    }

    function closeFloodHistoryPane() {
      ++floodHistoryRequest;
      const backdrop = document.getElementById("floodHistoryBackdrop");
      if (!backdrop) return;
      backdrop.hidden = true;
      backdrop.setAttribute("aria-hidden", "true");
      backdrop.querySelector(".property-help")?.removeAttribute("open");
      document.body.classList.remove("flood-history-open");
    }

    function hasValidParcelProjectionData(data) {
      const validTable = (table, width) => {
        if (!table || typeof table !== "object" || Array.isArray(table)) return false;
        const rows = Object.values(table);
        return rows.length > 0 && rows.every(row => Array.isArray(row) && row.length === width &&
          row.every(value => value === null || Number.isInteger(value)));
      };
      if (data?.schema !== "north-wildwood-parcel-area-stages-v1" ||
          data.catalogVersion !== OVERLAY_CACHE_VERSIONS.hydraulic ||
          !Array.isArray(data.sharesPercent) || data.sharesPercent.length !== PARCEL_PROJECTION_SHARES.length ||
          !PARCEL_PROJECTION_SHARES.every((share, i) => data.sharesPercent[i] === share) ||
          !validTable(data.stagesInTenthsFtNavd88, PARCEL_PROJECTION_SHARES.length)) return false;
      if (data.endpointSharesPercent == null && data.endpointStagesInTenthsFtNavd88 == null) return true;
      const endpoints = data.endpointStagesInTenthsFtNavd88;
      const parcelIds = Object.keys(data.stagesInTenthsFtNavd88);
      return Array.isArray(data.endpointSharesPercent) && data.endpointSharesPercent.length === 2 &&
        data.endpointSharesPercent[0] === 0 && data.endpointSharesPercent[1] === 100 &&
        validTable(endpoints, 2) && Object.keys(endpoints).length === parcelIds.length &&
        parcelIds.every(id => Object.hasOwn(endpoints, id));
    }

    async function getParcelProjectionOptions(feature, data) {
      if (!PARCEL_AREA_STAGES_URL) return [];
      if (!parcelAreaStagesPromise) {
        parcelAreaStagesPromise = fetchJson(PARCEL_AREA_STAGES_URL, { cache: "no-cache" })
          .then(payload => {
            if (!hasValidParcelProjectionData(payload)) {
              throw new Error("The parcel-area projection dataset needs to be refreshed.");
            }
            return payload;
          }).catch(error => {
            parcelAreaStagesPromise = null;
            throw error;
          });
      }
      const payload = await parcelAreaStagesPromise;
      if (payload.catalogVersion !== OVERLAY_CACHE_VERSIONS.hydraulic) {
        parcelAreaStagesPromise = null;
        throw new Error("The parcel-area projection dataset needs to be refreshed.");
      }
      const stages = payload.stagesInTenthsFtNavd88?.[String(feature.id)];
      if (!Array.isArray(stages)) return [];
      const endpoints = payload.endpointSharesPercent?.length === 2 &&
        payload.endpointSharesPercent[0] === 0 && payload.endpointSharesPercent[1] === 100
        ? payload.endpointStagesInTenthsFtNavd88?.[String(feature.id)] : null;
      const thresholds = [
        [0, endpoints?.[0]],
        ...PARCEL_PROJECTION_SHARES.map((share, index) => [share, stages[index]]),
        [100, endpoints?.[1]]
      ];
      const minimumDepth = Number(data.floodDefinition?.minimumDepthFt);
      return thresholds.map(([share, stageTenths]) => {
        const stage = Number.isInteger(stageTenths) ? stageTenths / 10 : null;
        // Existing CDF rows use gauge level > elevation + minimum depth.
        const elevationIndex = stage == null ? -1 : data.elevationGridFtNavd88.findIndex(
          value => Math.abs(Number(value) + minimumDepth - stage) < 1e-6);
        return { share, stage, elevationIndex };
      });
    }

    function getVerifiedFloodHistoryElevation(properties) {
      if (!properties.parcelId || !properties.nsi2026FootprintId) return null;
      const certificate = TOWN_CONFIG.parcels?.verifiedElevationCertificates?.[properties.parcelId];
      if (certificate?.footprintId !== properties.nsi2026FootprintId ||
          typeof certificate.reference !== "string" || !certificate.reference.trim() ||
          !Number.isFinite(certificate.firstFloorNavd88Ft)) return null;
      return certificate.firstFloorNavd88Ft;
    }

    function findProjectionElevationIndex(feature, data, verifiedElevation = null) {
      const grid = Array.isArray(data?.elevationGridFtNavd88) ? data.elevationGridFtNavd88 : [];
      const p = feature?.properties || {};
      if (verifiedElevation == null) {
        const preferred = finiteStructureNumber(p.nsi2026ModelElevationIndex ?? p.modelElevationIndex);
        if (Number.isInteger(preferred) && preferred >= 0 && preferred < grid.length) return preferred;
      } else if (!grid.length || verifiedElevation < grid[0] || verifiedElevation > grid.at(-1)) {
        return -1;
      }
      const elevation = verifiedElevation ?? finiteStructureNumber(
        p.nsi2026ModelElevationNavd88Ft ?? p.nsi2026ModeledFirstFloorNavd88Ft ??
        p.modelElevationNavd88Ft ?? p.elevationNavd88Ft
      );
      if (!Number.isFinite(elevation) || !grid.length) return -1;
      let bestIndex = 0;
      let bestDifference = Infinity;
      grid.forEach((candidate, index) => {
        const difference = Math.abs(Number(candidate) - elevation);
        if (difference < bestDifference) {
          bestDifference = difference;
          bestIndex = index;
        }
      });
      return bestIndex;
    }

    function niceProjectionMaximum(value) {
      const n = Math.max(1, Number(value) || 1);
      const magnitude = 10 ** Math.floor(Math.log10(n));
      const normalized = n / magnitude;
      const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
      return nice * magnitude;
    }

    function renderProjectionChart(data, scenarioKey, elevationIndex, selectedYearIndex) {
      const years = data.years || [];
      const record = data.annualFloodEventCount?.[scenarioKey] || {};
      const estimate = record.estimate?.[elevationIndex] || [];
      const lower = record.lower95?.[elevationIndex] || [];
      const upper = record.upper95?.[elevationIndex] || [];
      const width = 420;
      const height = 168;
      const plot = { left: 42, right: 9, top: 10, bottom: 25 };
      const plotWidth = width - plot.left - plot.right;
      const plotHeight = height - plot.top - plot.bottom;
      const maxValue = niceProjectionMaximum(Math.max(...upper.map(Number).filter(Number.isFinite), 1));
      const x = index => plot.left + (years.length > 1 ? index / (years.length - 1) : 0) * plotWidth;
      const y = value => plot.top + plotHeight - Math.min(1, Math.max(0, Number(value) / maxValue)) * plotHeight;
      const line = estimate.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
      const band = upper.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`)
        .concat(lower.map((value, index) => `${x(lower.length - 1 - index).toFixed(1)},${y(lower[lower.length - 1 - index]).toFixed(1)}`))
        .join(" ");
      const gridValues = [0, maxValue / 2, maxValue];
      const selectedIndex = Math.max(0, Math.min(years.length - 1, selectedYearIndex));
      const tickYears = [2026, 2050, 2075, 2100].filter(year => years.includes(year));
      return `
        <svg class="flood-projection-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Expected annual flood exceedances with 95 percent uncertainty">
          ${gridValues.map(value => `<line class="flood-chart-grid" x1="${plot.left}" x2="${width - plot.right}" y1="${y(value)}" y2="${y(value)}"></line><text class="flood-chart-axis" x="${plot.left - 6}" y="${y(value) + 3}" text-anchor="end">${formatExpectedFloodCount(value)}</text>`).join("")}
          <polygon class="flood-chart-band" points="${band}"></polygon>
          <polyline class="flood-chart-line" points="${line}"></polyline>
          ${tickYears.map(year => {
            const index = years.indexOf(year);
            return `<text class="flood-chart-axis" x="${x(index)}" y="${height - 7}" text-anchor="${year === years[0] ? "start" : year === years[years.length - 1] ? "end" : "middle"}">${year}</text>`;
          }).join("")}
          <circle class="flood-chart-dot" cx="${x(selectedIndex)}" cy="${y(estimate[selectedIndex])}" r="4"></circle>
        </svg>`;
    }

    function renderFloodHistoryProjection(feature, data, parcelOptions = null, selectedShare = null, yearIndex = null) {
      const body = document.getElementById("floodHistoryBody");
      if (!body) return;
      const p = feature?.properties || {};
      const years = Array.isArray(data.years) ? data.years : [];
      const supportedParcelOptions = parcelOptions?.filter(option => option.elevationIndex >= 0);
      const parcelOption = supportedParcelOptions?.find(option => option.share === selectedShare) ??
        supportedParcelOptions?.find(option => option.share > 0 && option.share < 100) ??
        supportedParcelOptions?.[0];
      if (parcelOptions && !parcelOption) {
        body.innerHTML = '<div class="flood-history-error">Parcel-area projections are unavailable within the model’s coverage.</div>';
        return;
      }
      const verifiedElevation = parcelOption ? null : getVerifiedFloodHistoryElevation(p);
      const elevationIndex = parcelOption?.elevationIndex ?? findProjectionElevationIndex(feature, data, verifiedElevation);
      const firstFloor = verifiedElevation ?? getNsiFirstOccupiedFloorNavd88(p);
      const hasFloor = Number.isFinite(firstFloor);
      const historic = finiteStructureNumber(parcelOption || verifiedElevation != null
        ? data.historicFloodEventCountByElevation?.[elevationIndex]
        : hasFloor ? p.nsi2026HistoricFirstFloorExceedanceCount : p.historicFloodEventCount);
      const elevationLabel = parcelOption ? "Estimated Area Threshold"
        : verifiedElevation != null ? "Verified Elevation"
        : hasFloor ? "Estimated Occupied Floor" : "Parcel Ground";
      const displayElevation = parcelOption?.stage.toFixed(1) ??
        verifiedElevation ?? (hasFloor ? firstFloor : finiteStructureNumber(p.elevationNavd88Ft))?.toFixed(1);
      const elevationValue = displayElevation == null ? "—" : `${displayElevation} <small>ft NAVD88</small>`;
      const summary = `
        <div class="flood-history-summary">
          <div class="flood-summary-item">
            <span>${parcelOption ? "Past Tides Above Area Threshold" : hasFloor ? "Past Floods Above Floor" : "Past Floods at Parcel"}</span>
            <strong>${Number.isFinite(historic) ? historic.toLocaleString() : "—"}</strong>
          </div>
          <div class="flood-summary-item">
            <span>${elevationLabel}</span>
            <strong>${elevationValue}</strong>
          </div>
        </div>`;
      if (elevationIndex < 0) {
        const message = verifiedElevation != null
          ? "The verified elevation is outside the flood model’s range."
          : "This property has no elevation available for flood projections.";
        body.innerHTML = `${summary}<div class="flood-history-error">${message}</div>`;
        return;
      }
      const defaultYearIndex = yearIndex ?? Math.max(0, years.indexOf(2050));
      const scenarioKey = data.annualFloodEventCount?.[selectedFloodProjectionScenario]
        ? selectedFloodProjectionScenario
        : (data.scenarioOrder || []).find(key => data.annualFloodEventCount?.[key]);
      selectedFloodProjectionScenario = scenarioKey || "intermediate";
      const scenario = FLOOD_PROJECTION_SCENARIOS[selectedFloodProjectionScenario] || FLOOD_PROJECTION_SCENARIOS.intermediate;
      const record = data.annualFloodEventCount[selectedFloodProjectionScenario];
      const estimate = record.estimate[elevationIndex];
      const lower = record.lower95[elevationIndex];
      const upper = record.upper95[elevationIndex];
      body.style.setProperty("--scenario-color", scenario.color);
      body.innerHTML = `${summary}
        <section class="flood-history-section">
          <div class="flood-history-section-head">
            <h3>${parcelOption ? "Future Floods by Parcel Area" : hasFloor ? "Future Floods Above Floor" : "Future Floods at Parcel"}</h3>
            ${parcelOption ? `<label class="flood-scenario-field flood-area-field">
              Flooded area
              <select id="floodProjectionAreaSelect" class="flood-scenario-select">
                ${parcelOptions.map(option => {
                  const label = option.share === 0 ? "Any Flooding (&gt;0%)"
                    : option.share === 100 ? "Entire Parcel (100%)" : `At least ${option.share}%`;
                  const available = option.elevationIndex >= 0;
                  const state = !available ? " disabled" : option === parcelOption ? " selected" : "";
                  return `<option value="${option.share}"${state}>${label}${available ? "" : " (unavailable)"}</option>`;
                }).join("")}
              </select>
            </label>` : ""}
            <label class="flood-scenario-field">
              Sea-level scenario
              <select id="floodProjectionScenarioSelect" class="flood-scenario-select" aria-label="Sea level projection curve">
                ${(data.scenarioOrder || Object.keys(data.annualFloodEventCount)).map(key => {
                  const item = FLOOD_PROJECTION_SCENARIOS[key] || { label: key };
                  return `<option value="${escapeTownAddressHtml(key)}"${key === selectedFloodProjectionScenario ? " selected" : ""}>${escapeTownAddressHtml(item.label)}</option>`;
                }).join("")}
              </select>
            </label>
          </div>
          <div class="flood-projection-layout">
            <div id="floodProjectionChart">${renderProjectionChart(data, selectedFloodProjectionScenario, elevationIndex, defaultYearIndex)}</div>
            <ul class="flood-projection-key" aria-label="Projection key">
              <li><i class="projection-key-line" aria-hidden="true"></i>Floods per year</li>
              <li><i class="projection-key-band" aria-hidden="true"></i>95% range</li>
            </ul>
          </div>
          <div class="flood-year-control">
            <input id="floodProjectionYearSlider" type="range" min="0" max="${Math.max(0, years.length - 1)}" value="${defaultYearIndex}" step="1" aria-label="Projection year">
            <div id="floodProjectionYearReadout" class="flood-year-readout">
              <span>${years[defaultYearIndex] || "—"}</span>
              <strong>${formatExpectedFloodCount(estimate[defaultYearIndex])}/yr</strong>
              <small>95%: ${formatFloodIntervalValue(lower[defaultYearIndex])}–${formatFloodIntervalValue(upper[defaultYearIndex])}</small>
            </div>
          </div>
        </section>
      `;

      const updateSelectedYear = index => {
        const selectedIndex = Math.max(0, Math.min(years.length - 1, Number(index) || 0));
        const readout = document.getElementById("floodProjectionYearReadout");
        const chart = document.getElementById("floodProjectionChart");
        if (readout) {
          readout.innerHTML = `<span>${years[selectedIndex]}</span><strong>${formatExpectedFloodCount(estimate[selectedIndex])}/yr</strong><small>95%: ${formatFloodIntervalValue(lower[selectedIndex])}–${formatFloodIntervalValue(upper[selectedIndex])}</small>`;
        }
        if (chart) chart.innerHTML = renderProjectionChart(data, selectedFloodProjectionScenario, elevationIndex, selectedIndex);
      };
      document.getElementById("floodProjectionYearSlider")?.addEventListener("input", event => updateSelectedYear(event.target.value));
      const currentYearIndex = () => Number(document.getElementById("floodProjectionYearSlider")?.value ?? defaultYearIndex);
      document.getElementById("floodProjectionScenarioSelect")?.addEventListener("change", event => {
        selectedFloodProjectionScenario = event.target.value;
        renderFloodHistoryProjection(feature, data, parcelOptions, parcelOption?.share, currentYearIndex());
        document.getElementById("floodProjectionScenarioSelect")?.focus({ preventScroll: true });
      });
      document.getElementById("floodProjectionAreaSelect")?.addEventListener("change", event => {
        renderFloodHistoryProjection(feature, data, parcelOptions, Number(event.target.value), currentYearIndex());
        document.getElementById("floodProjectionAreaSelect")?.focus({ preventScroll: true });
      });
    }

    async function openFloodHistoryPane(feature, kind = "building", opener) {
      if (!feature) return;
      const request = ++floodHistoryRequest;
      selectedParcelFeature = feature;
      const backdrop = document.getElementById("floodHistoryBackdrop");
      const body = document.getElementById("floodHistoryBody");
      const address = document.getElementById("floodHistoryAddress");
      if (!backdrop || !body) return;
      const parcel = kind === "parcel";
      const properties = feature.properties || {};
      const verifiedElevation = parcel ? null : getVerifiedFloodHistoryElevation(properties);
      address.textContent = properties.address || `Selected ${TOWN_CONFIG.site.name} parcel`;
      document.getElementById("floodHistoryTitle").textContent = parcel ? "Parcel Flood Projections" : "Flood History & Projections";
      const help = document.getElementById("floodHistoryHelpText");
      help.textContent = parcel
        ? "Any Flooding means water covers more than 0% of the parcel. Projections include water already inside the parcel and require a threshold within the model’s range."
        : verifiedElevation != null
          ? "The occupied floor elevation comes from a signed elevation certificate. Where covered, past flood counts and future projections use the nearest tenth of a foot in the model."
          : Number.isFinite(getNsiFirstOccupiedFloorNavd88(properties))
            ? "Past tides show how often water rose above the estimated floor. Future estimates show how that could change as sea level rises."
            : "Past tides and future estimates use parcel ground elevation.";
      body.innerHTML = '<div class="flood-history-loading" aria-hidden="true"></div>';
      backdrop.hidden = false;
      backdrop.setAttribute("aria-hidden", "false");
      document.body.classList.add("flood-history-open");
      if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
      document.getElementById("floodHistoryCloseBtn")?.focus({ preventScroll: true });
      try {
        const data = await ensureFloodProjectionData();
        const parcelOptions = parcel ? await getParcelProjectionOptions(feature, data) : null;
        if (request === floodHistoryRequest && !backdrop.hidden) {
          const archive = data.observedArchive || {};
          const usesArchive = parcel || verifiedElevation != null;
          const start = usesArchive ? archive.startDate : properties.historicStartDate || archive.startDate;
          const end = usesArchive ? archive.endDate : properties.historicEndDate || archive.endDate;
          const dates = [start, end].map(date => {
            const parsed = new Date(`${date}T00:00:00Z`);
            return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
              ? formatSelectedObservedDate(date) : "";
          });
          if (dates.every(Boolean)) help.textContent += ` Historical counts cover ${dates[0]} through ${dates[1]}.`;
          renderFloodHistoryProjection(feature, data, parcelOptions);
        }
      } catch (error) {
        if (request === floodHistoryRequest && !backdrop.hidden) {
          body.innerHTML = `<div class="flood-history-error"><strong>This projection could not be loaded.</strong><br>${escapeTownAddressHtml(error?.message || "Please try again in a moment.")}</div>`;
        }
      }
    }

    function wireFloodHistoryPane() {
      const backdrop = document.getElementById("floodHistoryBackdrop");
      document.getElementById("floodHistoryCloseBtn")?.addEventListener("click", closeFloodHistoryPane);
      backdrop?.addEventListener("click", event => {
        if (event.target === backdrop) closeFloodHistoryPane();
      });
      document.addEventListener("click", event => {
        const button = event.target?.closest?.(".house-alert-cta");
        if (button && selectedParcelFeature) openFloodHistoryPane(selectedParcelFeature, button.dataset.propertyProfile, button);
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape" && backdrop && !backdrop.hidden) closeFloodHistoryPane();
      });
    }

    function getSelectedStageNavd88() {
      const committedStage = currentFloodLayer?._floodmapperFrame?.stage;
      if (Number.isFinite(committedStage)) return committedStage;
      const entry = currentSeriesHours[currentHourIndex];
      const stage = normalizeStageValue(getStageValue(entry));
      return Number.isFinite(stage) ? stage : null;
    }

    function finiteStructureNumber(value) {
      if (value == null || String(value).trim() === "") return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }

    function getNsiFirstOccupiedFloorNavd88(properties) {
      const p = properties || {};
      const localGround = finiteStructureNumber(p.localGroundNavd88Ft ?? p.nsi2026LocalGroundNavd88Ft);
      const riseToOccupiedFloor = finiteStructureNumber(p.foundationHeightFt ?? p.nsi2026FoundationHeightFt);
      if (localGround != null && riseToOccupiedFloor != null) {
        return localGround + Math.max(0, riseToOccupiedFloor);
      }
      return finiteStructureNumber(p.modeledFirstFloorNavd88Ft ?? p.nsi2026ModeledFirstFloorNavd88Ft);
    }

    function getNsiWaterAboveFloor(properties, stage) {
      const firstFloor = getNsiFirstOccupiedFloorNavd88(properties);
      if (!Number.isFinite(firstFloor) || !Number.isFinite(stage)) return null;
      // Cancel subtraction noise at exact decimal boundaries such as 5.9 - 5.8.
      return Math.round((stage - firstFloor) * 1e9) / 1e9;
    }

    function getNsiStructureImpactStyle(properties, stage = getSelectedStageNavd88()) {
      const waterAboveFloor = getNsiWaterAboveFloor(properties, stage);
      if (waterAboveFloor === null) {
        return { radius: 2.7, color: "#94a3b8", weight: 0.7, opacity: 0.8, fillColor: "#64748b", fillOpacity: 0.42 };
      }
      if (waterAboveFloor > 0.1) {
        return { radius: 4.3, color: "#fff1f2", weight: 1.1, opacity: 0.95, fillColor: "#fb7185", fillOpacity: 0.95 };
      }
      if (waterAboveFloor >= -0.5) {
        return { radius: 3.6, color: "#fff7d6", weight: 1.0, opacity: 0.95, fillColor: "#fbbf24", fillOpacity: 0.88 };
      }
      return { radius: 2.7, color: "#d9fdff", weight: 0.7, opacity: 0.72, fillColor: "#22d3ee", fillOpacity: 0.48 };
    }

    function formatNsiImpactStatus(properties, stage = getSelectedStageNavd88()) {
      const difference = getNsiWaterAboveFloor(properties, stage);
      if (difference === null) return "Choose a water level to compare.";
      if (difference > 0.1) return `Current water is ${formatWaterDepth(difference, 1)} above the occupied first floor.`;
      if (difference >= -0.1) return "Current water is at the occupied first floor.";
      return `Current water is ${formatWaterDepth(Math.abs(difference), 1)} below the occupied first floor.`;
    }

    function buildNsiStructurePopup(feature) {
      const p = feature?.properties || {};
      const firstFloor = getNsiFirstOccupiedFloorNavd88(p);
      const address = escapeTownAddressHtml(p.address || `Modeled ${TOWN_CONFIG.site.name} structure`);
      return '<div class="nsi-structure-popup">' +
        '<details class="property-help"><summary aria-label="About the first-floor estimate"><span class="help-glyph" aria-hidden="true"></span></summary>' +
          '<p>This compares the selected water level with the estimated occupied floor.</p></details>' +
        '<span class="house-alert-kicker">Estimated First-Floor Flooding</span>' +
        '<h3>' + address + '</h3>' +
        '<div class="nsi-impact-status">' + escapeTownAddressHtml(formatNsiImpactStatus(p)) + '</div>' +
        '<div class="nsi-structure-grid">' +
          '<span>Occupied First-Floor Elevation</span><strong>' + (Number.isFinite(firstFloor) ? firstFloor.toFixed(1) + ' ft NAVD88' : '—') + '</strong>' +
        '</div>' +
        '<div class="house-alert-note">Estimate</div>' +
        buildPointDepthChartActionHtml() +
        '</div>';
    }

    function openNsiStructurePopup(feature, latlng) {
      const popup = openPersistentFloodPopup(latlng, buildNsiStructurePopup(feature), 360);
      persistentDepthQueryContext = { popup, kind: "structure", feature };
      return popup;
    }

    function updateNsiStructureImpactLayer() {
      if (!nsiStructuresLayer) return;
      const stage = getSelectedStageNavd88();
      if (nsiStructuresLayer._nwwImpactStage === stage) return;
      nsiStructuresLayer._nwwImpactStage = stage;
      nsiStructuresLayer.eachLayer(layer => {
        if (layer?.feature?.properties && typeof layer.setStyle === "function") {
          layer.setStyle(getNsiStructureImpactStyle(layer.feature.properties, stage));
        }
      });
    }

    function findNsiStructureFeatureForLocation(lat, lon, maximumDistanceMeters = 24) {
      let nearest = null;
      let nearestDistance = Infinity;
      const longitudeScale = Math.cos(Number(lat) * Math.PI / 180);
      nsiStructureFeatures.forEach(feature => {
        const coordinates = feature?.geometry?.coordinates || [];
        const dLat = Number(coordinates[1]) - Number(lat);
        const dLon = (Number(coordinates[0]) - Number(lon)) * longitudeScale;
        const meters = Math.hypot(dLat, dLon) * 111320;
        if (Number.isFinite(meters) && meters < nearestDistance) {
          nearestDistance = meters;
          nearest = feature;
        }
      });
      return nearestDistance <= maximumDistanceMeters ? nearest : null;
    }

    async function loadNsiStructureData() {
      if (!NSI_STRUCTURES_URL) throw new Error("USACE NSI 2026 structures are not configured.");
      if (!nsiStructureLoadPromise) {
        nsiStructureLoadPromise = fetchJson(NSI_STRUCTURES_URL, { cache: "force-cache", priority: "high" })
          .then(payload => {
            const schema = String(payload?.metadata?.schema || "");
            const configuredStructureSchema = TOWN_CONFIG.structures?.firstFloorAssetSchema;
            const townStructures = configuredStructureSchema && schema === configuredStructureSchema &&
              payload.type === "FeatureCollection" && Array.isArray(payload.features);
            if (!/nsi-2026-first-floor-v1$/.test(schema) && !townStructures) {
              throw new Error("The USACE NSI 2026 structure asset needs to be refreshed.");
            }
            return payload;
          })
          .catch(error => {
            nsiStructureLoadPromise = null;
            throw error;
          });
      }
      return nsiStructureLoadPromise;
    }

    async function ensureNsiStructureAssets() {
      if (nsiStructuresLayer) return nsiStructuresLayer;
      const payload = await loadNsiStructureData();
      if (nsiStructuresLayer) return nsiStructuresLayer;
      const stage = getSelectedStageNavd88();
      nsiStructureFeatures = Array.isArray(payload.features) ? payload.features : [];
      nsiStructureRenderer = nsiStructureRenderer || L.canvas({ pane: "structuresPane", padding: 0.1, tolerance: 7 });
      nsiStructuresLayer = L.geoJSON(payload, {
        pane: "structuresPane",
        renderer: nsiStructureRenderer,
        pointToLayer: (feature, latlng) => L.circleMarker(latlng, {
          ...getNsiStructureImpactStyle(feature?.properties, stage),
          pane: "structuresPane",
          renderer: nsiStructureRenderer,
          bubblingMouseEvents: false,
          interactive: true
        }),
        onEachFeature: (feature, layer) => {
          layer.on("click", event => {
            if (mapClickMode !== "building") {
              handleDepthQueryClick(event);
              return;
            }
            if (event?.originalEvent) event.originalEvent._parcelHandled = true;
            beginMapQuery();
            openNsiStructurePopup(feature, event.latlng);
          });
        }
      });
      nsiStructuresLayer._nwwImpactStage = stage;
      return nsiStructuresLayer;
    }

    async function setNsiStructuresEnabled(enabled) {
      const generation = ++nsiLayerGeneration;
      const shouldEnable = Boolean(enabled);
      const toggle = document.getElementById("nsiStructuresToggle");
      if (toggle) {
        toggle.classList.toggle("on", shouldEnable);
        toggle.setAttribute("aria-checked", String(shouldEnable));
      }
      if (!map) ensureMap();
      const key = document.getElementById("structuralImpactsKey");
      if (!shouldEnable) {
        if (key) key.hidden = true;
        if (nsiStructuresLayer && map.hasLayer(nsiStructuresLayer)) map.removeLayer(nsiStructuresLayer);
        if (persistentDepthQueryContext?.kind === "structure" && map.hasLayer(persistentFloodPopup)) {
          map.removeLayer(persistentFloodPopup);
        }
        if (mapClickMode === "building" && !document.getElementById("buildingsToggle")?.classList.contains("on")) {
          setMapClickMode(document.getElementById("parcelsToggle")?.classList.contains("on") ? "parcel" : "depth");
        } else updateMapClickModeControl();
        toast("");
        return;
      }
      // Choose the layer's default interaction when it is requested. A later
      // explicit depth choice must survive the asynchronous asset completion.
      setMapClickMode("building", { closePopup: false });
      let layer;
      try {
        layer = await ensureNsiStructureAssets();
      } catch (error) {
        if (generation !== nsiLayerGeneration) return;
        throw error;
      }
      if (generation !== nsiLayerGeneration) return;
      updateNsiStructureImpactLayer();
      if (!map.hasLayer(layer)) layer.addTo(map);
      if (key) key.hidden = false;
    }

    async function ensureParcelAssets() {
      // Parcel matching needs only metadata. Keep it available even when the
      // independent boundary image fails, and reuse it for an image retry.
      if (!parcelLoadPromise) {
        parcelLoadPromise = fetchJson(PARCELS_URL, { cache: "force-cache" })
          .then(geojson => {
            parcelFeatures = Array.isArray(geojson?.features) ? geojson.features : [];
          }).catch(err => {
            parcelLoadPromise = null;
            throw err;
          });
      }
      await parcelLoadPromise;
      if (!parcelsLayer) {
        parcelsLayer = createHydraulicImageOverlay(PARCEL_BOUNDARY_PNG_URL, {
          pane: "parcelsPane",
          opacity: 0.78,
          interactive: false,
          crossOrigin: true,
          zIndex: 610
        });
      }
      return parcelsLayer;
    }

    function loadParcelBoundaryLayer(layer) {
      if (!layer._floodmapperParcelLoadPromise) {
        layer._floodmapperParcelLoadPromise = new Promise((resolve, reject) => {
          let settled = false;
          const finish = error => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            layer.off("load", loaded);
            layer.off("error", failed);
            if (error) {
              // A zoom during image loading can mount detailed outlines.
              // Retire this layer's vector and dedicated canvas before retry.
              const vector = layer._parcelVector;
              const renderer = vector?.options?.renderer;
              if (vector && map.hasLayer(vector)) map.removeLayer(vector);
              if (renderer && map.hasLayer(renderer)) map.removeLayer(renderer);
              if (map.hasLayer(layer)) map.removeLayer(layer);
              const image = layer.getElement?.();
              if (image) { try { image.src = ""; } catch (_) {} }
              // A late error from a retired image cannot evict its replacement.
              if (parcelsLayer === layer) parcelsLayer = null;
              reject(error);
            } else resolve(layer);
          };
          const failed = () => finish(new Error("Parcels could not be loaded. Please try again."));
          const loaded = async () => {
            const image = layer.getElement?.();
            if (!image?.naturalWidth || !image?.naturalHeight) { failed(); return; }
            try {
              if (typeof image.decode === "function") await image.decode();
              finish();
            } catch (_) { failed(); }
          };
          const timer = window.setTimeout(() => finish(new Error("Parcels took too long to load. Please try again.")), 20000);
          layer.on("load", loaded);
          layer.on("error", failed);
        });
      }
      if (!map.hasLayer(layer)) layer.addTo(map);
      return layer._floodmapperParcelLoadPromise;
    }

    function updateParcelBoundaryResolution() {
      const layer = parcelsLayer;
      if (!layer || !map?.hasLayer(layer) || !Number.isFinite(map.getZoom?.())) return;
      const detailed = map.getZoom() >= 17 && parcelFeatures.length > 0;
      if (detailed && !layer._parcelVector) {
        layer._parcelVector = L.geoJSON({ type: "FeatureCollection", features: parcelFeatures }, {
          pane: "parcelsPane",
          renderer: L.canvas({ pane: "parcelsPane" }),
          style: { color: "#ef4444", weight: 1.15, opacity: 0.72, fill: false },
          interactive: false
        });
      }
      const vector = layer._parcelVector;
      if (detailed && vector && !map.hasLayer(vector)) vector.addTo(map);
      if (!detailed && vector && map.hasLayer(vector)) map.removeLayer(vector);
      layer.setOpacity(detailed ? 0 : 0.78);
    }

    async function setParcelsEnabled(enabled) {
      const generation = ++parcelLayerGeneration;
      const shouldEnable = Boolean(enabled);
      const toggle = document.getElementById("parcelsToggle");
      if (toggle) {
        toggle.classList.toggle("on", shouldEnable);
        toggle.setAttribute("aria-checked", String(shouldEnable));
      }
      if (!map) ensureMap();
      if (!shouldEnable) {
        const vector = parcelsLayer?._parcelVector;
        if (vector && map.hasLayer(vector)) map.removeLayer(vector);
        if (parcelsLayer && map.hasLayer(parcelsLayer)) map.removeLayer(parcelsLayer);
        if (persistentDepthQueryContext?.kind === "parcel" && map.hasLayer(persistentFloodPopup)) {
          map.removeLayer(persistentFloodPopup);
        }
        if (mapClickMode === "parcel") {
          const buildingModeAvailable = document.getElementById("buildingsToggle")?.classList.contains("on") ||
            document.getElementById("nsiStructuresToggle")?.classList.contains("on");
          setMapClickMode(buildingModeAvailable ? "building" : "depth");
        } else updateMapClickModeControl();
        toast("");
        return;
      }
      setMapClickMode("parcel", { closePopup: false });
      let layer;
      try {
        layer = await ensureParcelAssets();
        if (generation !== parcelLayerGeneration) return;
        await loadParcelBoundaryLayer(layer);
      } catch (error) {
        if (generation !== parcelLayerGeneration) return;
        throw error;
      }
      if (generation !== parcelLayerGeneration) return;
      updateParcelBoundaryResolution();
      toast("");
    }

    function pointInRing(lon, lat, ring) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = Number(ring[i]?.[0]), yi = Number(ring[i]?.[1]);
        const xj = Number(ring[j]?.[0]), yj = Number(ring[j]?.[1]);
        const intersects = ((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || Number.EPSILON) + xi);
        if (intersects) inside = !inside;
      }
      return inside;
    }

    function pointInParcelFeature(feature, lat, lon) {
      const geometry = feature?.geometry;
      if (!geometry) return false;
      const polygons = geometry.type === "Polygon" ? [geometry.coordinates] :
        (geometry.type === "MultiPolygon" ? geometry.coordinates : []);
      return polygons.some(rings => {
        if (!Array.isArray(rings?.[0]) || !pointInRing(lon, lat, rings[0])) return false;
        return !rings.slice(1).some(hole => pointInRing(lon, lat, hole));
      });
    }

    function getParcelRasterRows(feature, width, height) {
      const geometry = feature?.geometry;
      const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] :
        (geometry?.type === "MultiPolygon" ? geometry.coordinates : []);
      const project = ([lon, lat]) => latLngToWorldFileUv(lat, lon);
      const rows = new Map();
      let total = 0;
      for (const polygon of polygons) {
        const rings = polygon.map(ring => ring.map(project));
        const points = rings.flat();
        if (!points.length || points.some(point => !point)) continue;
        const minY = Math.min(...points.map(point => point.v * height));
        const maxY = Math.max(...points.map(point => point.v * height));
        for (let y = Math.ceil(minY - 0.5); y < maxY - 0.5; y += 1) {
          const crossing = [];
          const center = (y + 0.5) / height;
          for (const ring of rings) {
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
              const a = ring[j], b = ring[i];
              if ((a.v > center) === (b.v > center)) continue;
              crossing.push((a.u + (center - a.v) * (b.u - a.u) / (b.v - a.v)) * width);
            }
          }
          crossing.sort((a, b) => a - b);
          for (let i = 0; i + 1 < crossing.length; i += 2) {
            const start = Math.ceil(crossing[i] - 0.5);
            const end = Math.ceil(crossing[i + 1] - 0.5);
            if (end <= start) continue;
            total += end - start;
            if (y < 0 || y >= height || end <= 0 || start >= width) continue;
            const spans = rows.get(y) || [];
            spans.push([Math.max(0, start), Math.min(width, end)]);
            rows.set(y, spans);
          }
        }
      }
      return { rows, total, width, height };
    }

    function measureParcelFloodPixels(footprint, grid, context) {
      let covered = 0, wet = 0, deepest = -1, unresolvedDepth = false;
      for (const [y, spans] of footprint.rows) {
        for (const [start, end] of spans) {
          const colors = context.getImageData(start, y, end - start, 1).data;
          for (let x = start; x < end; x += 1) {
            const offset = (y * grid.width + x) * 4;
            if (!(grid.values[offset] || grid.values[offset + 1])) continue;
            covered += 1;
            const colorOffset = (x - start) * 4;
            if (!isWetRasterPixel(colors, colorOffset)) continue;
            wet += 1;
            const band = DRAINAGE_DEPTH_COLORS.findIndex(color =>
              color.every((channel, index) => Math.abs(channel - colors[colorOffset + index]) <= 3));
            if (band < 0) unresolvedDepth = true;
            deepest = Math.max(deepest, band);
          }
        }
      }
      return { total: footprint.total, covered, wet, deepest, unresolvedDepth };
    }

    function formatParcelDepthBand(metrics) {
      if (!metrics.wet) return "Dry";
      if (metrics.deepest < 0) return "Depth unavailable";
      const low = metrics.deepest ? DRAINAGE_DEPTH_BREAKS_FT[metrics.deepest - 1] : 0;
      const high = DRAINAGE_DEPTH_BREAKS_FT[metrics.deepest];
      if (metrics.unresolvedDepth) return low > 0 ? `≥${low} ft` : "Depth varies";
      return Number.isFinite(high) ? `${low}–${high} ft` : `≥${low} ft`;
    }

    function buildParcelAreaPopup(feature, metrics, loading) {
      const address = escapeTownAddressHtml(feature?.properties?.address || `Selected ${TOWN_CONFIG.site.name} parcel`);
      const facts = metrics?.covered
        ? `<div class="parcel-flood-facts">
            <div><span>${metrics.covered === metrics.total ? "Flooded Area" : "Covered Area Flooded"}</span>
            <strong>${(100 * metrics.wet / metrics.covered).toFixed(1)}%</strong></div>
            <div><span>Maximum Flood Depth</span><strong>${formatParcelDepthBand(metrics)}</strong></div>
          </div>${metrics.covered === metrics.total ? "" : `<p class="house-alert-note">${Math.round(100 * metrics.covered / metrics.total)}% of this parcel has model coverage.</p>`}`
        : `<p class="house-alert-note" role="status">${loading ? "" : "Parcel depth and area are unavailable for this frame."}</p>`;
      return '<div class="house-alert-popup building-info-card parcel-area-popup">' +
        '<span class="house-alert-kicker">Parcel Flooding</span><h3>' + address + '</h3>' + facts +
        buildPointDepthChartActionHtml() +
        '<button class="house-alert-cta" data-property-profile="parcel" type="button">See Parcel Flood Projections</button></div>';
    }

    function openParcelAreaPopup(feature, latlng) {
      selectedParcelFeature = feature;
      const popup = openPersistentFloodPopup(latlng, buildParcelAreaPopup(feature, null, true), 460);
      persistentDepthQueryContext = { popup, kind: "parcel", feature };
      updatePersistentDepthQueryPopup();
      return popup;
    }

    async function refreshParcelFloodPopup(context) {
      const layer = currentFloodLayer;
      const frame = layer?._floodmapperFrame;
      if (context.layer === layer) {
        if (context.html) updatePropertyPopup(context.popup, context.html);
        return;
      }
      context.layer = layer;
      context.html = null;
      const isCurrent = () => persistentDepthQueryContext === context && currentFloodLayer === layer &&
        map?.hasLayer(context.popup);
      let metrics = null;
      try {
        if (frame && layer._worldFileAffine) {
          const image = frame.overlayMode === "depth"
            ? layer.getElement()
            : await getHydraulicOverlayRecord("depth", frame.overlayStage, frame.phase, frame.entry, frame.series)
              .then(record => getDrainageRasterImage(record?.url));
          const grid = await getDepthQueryGrid();
          if (!isCurrent()) return;
          if (image && grid && image.naturalWidth === grid.width && image.naturalHeight === grid.height) {
            if (!context.footprint || context.footprint.width !== grid.width || context.footprint.height !== grid.height) {
              context.footprint = getParcelRasterRows(context.feature, grid.width, grid.height);
            }
            const canvas = document.createElement("canvas");
            // Only read the parcel's rows. The decoded frame is already in memory.
            canvas.width = grid.width;
            canvas.height = 1;
            const pixels = canvas.getContext("2d", { willReadFrequently: true });
            if (pixels) {
              metrics = measureParcelFloodPixels(context.footprint, grid, {
                getImageData(start, y, width) {
                  pixels.clearRect(0, 0, width, 1);
                  pixels.drawImage(image, start, y, width, 1, 0, 0, width, 1);
                  return pixels.getImageData(0, 0, width, 1);
                }
              });
            }
          }
        }
      } catch (error) {
        console.warn("Parcel depth and area are unavailable.", error);
        if (context.layer === layer) delete context.layer;
      }
      if (isCurrent()) {
        context.html = buildParcelAreaPopup(context.feature, metrics, false);
        updatePropertyPopup(context.popup, context.html);
      }
    }

    async function findParcelFeatureForLocation(lat, lon, options = {}) {
      await ensureParcelAssets();
      const features = options.matchesFeature ? parcelFeatures.filter(options.matchesFeature) : parcelFeatures;
      const containing = features.find(feature => pointInParcelFeature(feature, lat, lon));
      if (containing) return containing;
      if (options.allowNearest === false) return null;
      let nearest = null;
      let nearestDistance = Infinity;
      features.forEach(feature => {
        const p = feature?.properties || {};
        const dLat = Number(p.centroidLat) - lat;
        const dLon = (Number(p.centroidLon) - lon) * Math.cos(lat * Math.PI / 180);
        const meters = Math.hypot(dLat, dLon) * 111320;
        if (Number.isFinite(meters) && meters < nearestDistance) {
          nearestDistance = meters;
          nearest = feature;
        }
      });
      return nearestDistance <= 90 ? nearest : null;
    }

    function loadDepthQueryPng(url, timeoutMs = 20000) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        let settled = false;
        const timer = window.setTimeout(() => {
          const error = new Error("Packed depth-query image took too long to load. Please try again.");
          error.name = "TimeoutError";
          finish(error);
        }, timeoutMs);
        const finish = (error, grid) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          image.onload = image.onerror = null;
          if (error) {
            try { image.src = ""; } catch (_) {}
            reject(error);
          } else resolve(grid);
        };
        image.crossOrigin = "anonymous";
        image.decoding = "async";
        image.onload = () => {
          let canvas;
          try {
            canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (!context) throw new Error("Could not create the depth-query canvas.");
            context.drawImage(image, 0, 0);
            finish(null, {
              width: canvas.width,
              height: canvas.height,
              values: context.getImageData(0, 0, canvas.width, canvas.height).data
            });
          } catch (error) {
            finish(error);
          } finally {
            if (canvas) canvas.width = canvas.height = 1;
          }
        };
        image.onerror = () => finish(new Error("Packed depth-query image could not be loaded."));
        image.src = url;
      });
    }

    async function loadPackedQueryGrid(pngUrl, webpUrl, attempts = 1) {
      const size = TOWN_CONFIG?.overlays?.worldFileRasterSize;
      const validateGrid = grid => {
        if (!grid || !Number.isInteger(grid.width) || grid.width <= 0 ||
            !Number.isInteger(grid.height) || grid.height <= 0 ||
            (size && (grid.width !== size.width || grid.height !== size.height))) {
          throw new Error("Packed depth-query image does not match the native raster dimensions.");
        }
        return grid;
      };
      if (webpUrl) {
        // Both formats contain the same packed RGBA cells. Bound the optional
        // delivery path so a stalled request still falls back to the original.
        try {
          return validateGrid(await loadDepthQueryPng(webpUrl, 5000));
        } catch (_) {}
      }
      let lastError;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
          const url = new URL(pngUrl);
          if (attempt) url.searchParams.set("_retry", String(Date.now()));
          return validateGrid(await loadDepthQueryPng(url.href));
        } catch (error) {
          // A stalled transport has already used its full deadline. Let the
          // frame controller/user retry instead of doubling that wait.
          if (error?.name === "TimeoutError") throw error;
          lastError = error;
        }
      }
      throw lastError;
    }

    async function getDepthQueryGrid() {
      if (!DEPTH_QUERY_PNG_URL) return null;
      if (!depthQueryGridPromise) {
        const request = loadPackedQueryGrid(DEPTH_QUERY_PNG_URL, DEPTH_QUERY_WEBP_URL, 2).catch(error => {
          if (depthQueryGridPromise === request) depthQueryGridPromise = null;
          throw error;
        });
        depthQueryGridPromise = request;
      }
      return awaitRasterRequest(depthQueryGridPromise);
    }

    async function getDevelopedQueryGrid() {
      if (!DEVELOPED_QUERY_PNG_URL) return null;
      if (!developedQueryGridPromise) {
        const request = loadPackedQueryGrid(DEVELOPED_QUERY_PNG_URL, DEVELOPED_QUERY_WEBP_URL)
          .catch(error => {
            if (developedQueryGridPromise === request) developedQueryGridPromise = null;
            throw error;
          });
        developedQueryGridPromise = request;
      }
      return awaitRasterRequest(developedQueryGridPromise);
    }

    async function readDepthCogWithDeadline(read) {
      const controller = new AbortController();
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = window.setTimeout(() => {
          const error = new Error("Depth query GeoTIFF took too long to load. Please try again.");
          error.name = "TimeoutError";
          reject(error);
          controller.abort();
        }, 20000);
      });
      try {
        return await Promise.race([deadline, read(controller.signal)]);
      } finally {
        window.clearTimeout(timer);
      }
    }

    function getDepthQueryImage() {
      if (!depthQueryImagePromise) {
        const request = (async () => {
          if (!DEPTH_QUERY_COG_URL) throw new Error("Depth query COG is not configured.");
          if (!window.GeoTIFF?.fromUrl) await ensureDepthQueryLibrary();
          return await readDepthCogWithDeadline(async signal => {
            const tiff = await GeoTIFF.fromUrl(DEPTH_QUERY_COG_URL, {}, signal);
            return tiff.getImage();
          });
        })().catch(error => {
          if (depthQueryImagePromise === request) depthQueryImagePromise = null;
          throw error;
        });
        depthQueryImagePromise = request;
      }
      return depthQueryImagePromise;
    }

    // Query grids follow their own georeferencing, not one town's layout.
    // Rotated grids keep the affine transform; north-up catalogs use Mercator Y.
    function latLngToDepthQueryPixel(lat, lng, width, height) {
      if (![lat, lng, width, height].every(Number.isFinite) ||
          width <= 0 || height <= 0 || Math.abs(lat) >= 90) return null;
      if (TOWN_CONFIG?.overlays?.worldFileCornersWgs84) {
        return latLngToWorldFilePixel(lat, lng, width, height);
      }
      const bounds = TOWN_CONFIG?.overlays?.boundsWgs84;
      if (!bounds) return null;
      const { west, east, south, north } = bounds;
      if (![west, east, south, north].every(Number.isFinite) ||
          west >= east || south >= north || south <= -90 || north >= 90) return null;
      const mercY = latitude => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
      const u = (lng - west) / (east - west);
      const v = (mercY(north) - mercY(lat)) / (mercY(north) - mercY(south));
      if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || v < 0 || u >= 1 || v >= 1) return null;
      return { x: Math.floor(u * width), y: Math.floor(v * height), u, v };
    }

    async function samplePackedDepthGrid(lat, lon) {
      const [grid, developedGrid] = await Promise.all([
        getDepthQueryGrid(),
        getDevelopedQueryGrid().catch(error => {
          console.warn("Developed-land query mask is unavailable.", error);
          return undefined;
        })
      ]);
      if (!grid || !floodLatLngBounds) return null;
      const pixel = latLngToDepthQueryPixel(lat, lon, grid.width, grid.height);
      if (!pixel) return null;
      const { x, y } = pixel;
      const offset = (y * grid.width + x) * 4;
      const encodedElevation = grid.values[offset] * 256 + grid.values[offset + 1];
      if (encodedElevation === 0) return null;
      const elevation10 = encodedElevation - 32768;
      const connectionCode = grid.values[offset + 2];
      const developedOffset = developedGrid &&
        developedGrid.width === grid.width && developedGrid.height === grid.height
        ? (y * developedGrid.width + x) * 4
        : -1;
      const encodedSourceDistance = developedOffset >= 0
        ? developedGrid.values[developedOffset] * 256 + developedGrid.values[developedOffset + 1]
        : 65535;
      return {
        elevation: elevation10 / 10,
        zoneId: 0,
        connectionStage: connectionCode === 255 ? 9999 : (connectionCode - 50) / 10,
        sourceFlag: false,
        hardStructureFlag: false,
        stormGrateFlag: false,
        developedFlag: developedOffset >= 0
          ? developedGrid.values[developedOffset + 2] >= 128 : developedGrid === null ? false : null,
        sourceDistanceFt: encodedSourceDistance === 65535 ? null : encodedSourceDistance,
        featureDistanceFt: null
      };
    }

    async function sampleDepthModelFromCog(lat, lon, exactPoint = false) {
      const imageRequest = getDepthQueryImage();
      const image = await awaitRasterRequest(imageRequest);
      const bounds = image.getBoundingBox();
      const width = image.getWidth();
      const height = image.getHeight();
      const longitudeStep = (bounds[2] - bounds[0]) / width;
      const latitudeStep = (bounds[3] - bounds[1]) / height;
      const x = Math.floor((lon - bounds[0]) / longitudeStep);
      const y = Math.floor((bounds[3] - lat) / latitudeStep);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= width || y >= height) return null;
      // A one-foot feature can be narrower than one screen pixel at ordinary
      // zooms. Use a physical radius so a diagonal or resampled cell cannot
      // snap to a bulkhead or drain farther away than the intended 16 feet.
      const feetPerDegreeLatitude = 364000;
      const xStepFt = longitudeStep * feetPerDegreeLatitude * Math.cos(lat * Math.PI / 180);
      const yStepFt = latitudeStep * feetPerDegreeLatitude;
      const featureRadiusFt = exactPoint ? 0 : 16;
      const xRadius = Math.ceil(featureRadiusFt / xStepFt);
      const yRadius = Math.ceil(featureRadiusFt / yStepFt);
      const x0 = Math.max(0, x - xRadius);
      const y0 = Math.max(0, y - yRadius);
      const x1 = Math.min(width, x + xRadius + 1);
      const y1 = Math.min(height, y + yRadius + 1);
      const sampleCount = 7;
      const windowWidth = x1 - x0;
      const rasterRequest = readDepthCogWithDeadline(signal => image.readRasters({
        window: [x0, y0, x1, y1],
        samples: [0, 1, 2, 3, 4, 5, 6],
        interleave: true,
        signal
      })).catch(error => {
        if (depthQueryImagePromise === imageRequest) depthQueryImagePromise = null;
        throw error;
      });
      const values = await awaitRasterRequest(rasterRequest);
      let sampleOffset = ((y - y0) * windowWidth + (x - x0)) * sampleCount;
      let bestDistanceSquared = Infinity;
      for (let row = 0; row < y1 - y0; row += 1) {
        for (let column = 0; column < windowWidth; column += 1) {
          const offset = (row * windowWidth + column) * sampleCount;
          const candidateElevation = Number(values[offset]);
          const hardFlag = Number(values[offset + 4]);
          const grateFlag = Number(values[offset + 5]);
          const plausibleElevation = Number.isFinite(candidateElevation) &&
            candidateElevation > -100 && candidateElevation < 100;
          const isFeature = plausibleElevation &&
            ((hardFlag >= 0.5 && hardFlag <= 1.5) || (grateFlag >= 0.5 && grateFlag <= 1.5));
          if (!isFeature) continue;
          const distanceSquared = ((x0 + column - x) * xStepFt) ** 2 + ((y0 + row - y) * yStepFt) ** 2;
          if (distanceSquared <= featureRadiusFt ** 2 && distanceSquared < bestDistanceSquared) {
            bestDistanceSquared = distanceSquared;
            sampleOffset = offset;
          }
        }
      }
      const elevation = Number(values[sampleOffset]);
      const zoneId = Math.round(Number(values[sampleOffset + 1]));
      const connectionStage = Number(values[sampleOffset + 2]);
      const sourceFlag = Number(values[sampleOffset + 3]);
      const hardStructureFlag = Number(values[sampleOffset + 4]);
      const stormGrateFlag = Number(values[sampleOffset + 5]);
      const developedFlag = Number(values[sampleOffset + 6]);
      if (!Number.isFinite(elevation) || elevation <= -1000 || elevation >= 1000) return null;
      return {
        elevation,
        zoneId,
        connectionStage,
        sourceFlag: sourceFlag >= 0.5,
        hardStructureFlag: hardStructureFlag >= 0.5,
        stormGrateFlag: stormGrateFlag >= 0.5,
        developedFlag: developedFlag >= 0.5,
        featureDistanceFt: Number.isFinite(bestDistanceSquared) ? Math.sqrt(bestDistanceSquared) : null
      };
    }

    async function sha256Hex(buffer) {
      if (!window.crypto?.subtle) return "";
      const digest = await window.crypto.subtle.digest("SHA-256", buffer);
      return Array.from(new Uint8Array(digest))
        .map(value => value.toString(16).padStart(2, "0"))
        .join("");
    }

    function preloadPhysicsQueryImage(record) {
      const url = record?.url;
      if (!url) return Promise.resolve(null);
      if (physicsQueryImageCache.has(url)) return physicsQueryImageCache.get(url);
      const promise = (async () => {
        const response = await fetch(url, {
          mode: "cors",
          credentials: "omit",
          cache: "force-cache",
          headers: { Accept: "image/png" }
        });
        if (!response.ok) throw new Error(`Physics query PNG returned HTTP ${response.status}.`);
        const buffer = await response.arrayBuffer();
        if (record.sha256 && window.crypto?.subtle) {
          const actual = await sha256Hex(buffer);
          if (actual !== String(record.sha256).toLowerCase()) {
            throw new Error("Physics query PNG failed its SHA-256 integrity check.");
          }
        }
        const objectUrl = URL.createObjectURL(new Blob([buffer], { type: "image/png" }));
        const image = new Image();
        image.decoding = "async";
        try {
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error("Physics query PNG could not be decoded."));
            image.src = objectUrl;
          });
          return image;
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      })().catch(error => {
        physicsQueryImageCache.delete(url);
        throw error;
      });
      physicsQueryImageCache.set(url, promise);
      return promise;
    }

    function latLngToPhysicsQueryPixel(manifest, lat, lon, width, height) {
      const bounds = manifest?.boundsWgs84;
      if (manifest?.schema !== "north-wildwood-physics-forecast-v2" ||
          manifest?.image?.crs !== "EPSG:3857" ||
          manifest?.image?.coordinateSystem !== "web-mercator" ||
          !Array.isArray(bounds) || bounds.length !== 2 ||
          ![lat, lon, width, height].every(Number.isFinite) ||
          width <= 0 || height <= 0) return null;
      const south = Number(bounds[0]?.[0]);
      const west = Number(bounds[0]?.[1]);
      const north = Number(bounds[1]?.[0]);
      const east = Number(bounds[1]?.[1]);
      if (
        ![south, west, north, east].every(Number.isFinite) ||
        west >= east || south >= north || south <= -85.05112878 || north >= 85.05112878 ||
        lat < south || lat > north || lon < west || lon > east
      ) return null;
      const mercY = latitude => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
      const u = (lon - west) / (east - west);
      const v = (mercY(north) - mercY(lat)) / (mercY(north) - mercY(south));
      if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || v < 0 || u >= 1 || v >= 1) return null;
      return { x: Math.floor(u * width), y: Math.floor(v * height) };
    }

    async function samplePhysicsDepth(asset, lat, lon) {
      if (!asset?.query?.url) return null;
      const manifest = getActivePhysicsManifest();
      // Check the schema and extent before requesting any image. Native-grid
      // v1 products cannot be safely sampled as Web Mercator pixels.
      if (!latLngToPhysicsQueryPixel(manifest, lat, lon, 1, 1)) return null;
      const image = await preloadPhysicsQueryImage(asset.query);
      if (!image || image.naturalWidth !== manifest.image.width || image.naturalHeight !== manifest.image.height) return null;
      const point = latLngToPhysicsQueryPixel(manifest, lat, lon, image.naturalWidth, image.naturalHeight);
      if (!point) return null;
      const { x, y } = point;
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      const wet = pixel[2] === 1;
      return { wet, depthM: wet ? (pixel[0] * 256 + pixel[1]) / 1000 : null };
    }

    async function sampleDepthModel(lat, lon, exactPoint = false) {
      if (DEPTH_QUERY_PNG_URL) {
        try {
          return await samplePackedDepthGrid(lat, lon);
        } catch (error) {
          console.warn("Packed routed-depth query failed; retrying through the COG.", error);
        }
      }
      if (DEPTH_QUERY_COG_URL) {
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            return await sampleDepthModelFromCog(lat, lon, exactPoint);
          } catch (error) {
            if (error?.name === "TimeoutError" || error?.name === "AbortError") throw error;
            lastError = error;
          }
        }
        throw lastError || new Error("Depth query data is unavailable.");
      }
      throw new Error("Depth query data is unavailable.");
    }

    function sampleRenderedFloodPixel(lat, lon) {
      const image = currentFloodLayer?.getElement?.();
      if (
        !image ||
        !image.complete ||
        image.naturalWidth <= 0 ||
        image.naturalHeight <= 0 ||
        !floodLatLngBounds
      ) return null;
      const imageUrl = image.currentSrc || image.src;
      try {
        if (
          !renderedFloodPixelCache ||
          renderedFloodPixelCache.url !== imageUrl ||
          renderedFloodPixelCache.width !== image.naturalWidth ||
          renderedFloodPixelCache.height !== image.naturalHeight
        ) {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) return null;
          context.drawImage(image, 0, 0);
          renderedFloodPixelCache = {
            url: imageUrl,
            width: image.naturalWidth,
            height: image.naturalHeight,
            context
          };
        }
        const pixel = currentFloodLayer?._worldFileAffine
          ? latLngToWorldFilePixel(lat, lon, image.naturalWidth, image.naturalHeight)
          : (() => {
            const west = floodLatLngBounds.getWest();
            const east = floodLatLngBounds.getEast();
            const south = floodLatLngBounds.getSouth();
            const north = floodLatLngBounds.getNorth();
            const x = Math.floor(((lon - west) / (east - west)) * image.naturalWidth);
            const y = Math.floor(((north - lat) / (north - south)) * image.naturalHeight);
            return x >= 0 && y >= 0 && x < image.naturalWidth && y < image.naturalHeight ? { x, y } : null;
          })();
        if (!pixel) return null;
        const { x, y } = pixel;
        const rgba = renderedFloodPixelCache.context.getImageData(x, y, 1, 1).data;
        const visible = rgba[3] > 0;
        const green = isDisconnectedRasterPixel(rgba, 0);
        const depthBandIndex = currentOverlayMode === "depth" ? DRAINAGE_DEPTH_COLORS.findIndex(color =>
          color.every((channel, index) => Math.abs(channel - rgba[index]) <= 3)) : -1;
        const depthBandFt = depthBandIndex < 0 ? null : [depthBandIndex ? DRAINAGE_DEPTH_BREAKS_FT[depthBandIndex - 1] : 0,
          DRAINAGE_DEPTH_BREAKS_FT[depthBandIndex] ?? Infinity];
        return { visible, green, flooded: visible && !green, depthBandFt };
      } catch (error) {
        console.warn("Rendered flood-pixel sampling was unavailable.", error);
        renderedFloodPixelCache = null;
        return null;
      }
    }

    function getDepthQueryDisplayDepth(sample, stageValue, renderedFlood = null, phase = "slack") {
      if (!sample) return null;
      const stage = normalizeStageValue(stageValue);
      if (!Number.isFinite(stage)) return null;
      // A failed or misaligned companion does not classify the terrain. A dry
      // raster pixel is still meaningful, but a wet pixel has no point estimate.
      if (sample.developedFlag === null) return renderedFlood?.flooded === false ? 0 : null;
      const overlayStage = getOverlayStage(stage);
      const depthStage = normalizeHydraulicPhase(phase) === "filling" ? stage : overlayStage;
      const developed = sample.developedFlag === true;
      const depthModel = getPenalizedConnectedDepth(
        depthStage,
        sample.elevation,
        developed,
        phase,
        sample.sourceDistanceFt
      );
      const adjustedStage = Number(depthModel?.adjustedStage);
      const normalizedPhase = normalizeHydraulicPhase(phase);
      const connectionStageLimit = normalizedPhase === "draining"
        ? adjustedStage
        : overlayStage;
      const modeledConnected = Number.isFinite(adjustedStage) &&
        sample.elevation < adjustedStage - 0.005 &&
        Number.isFinite(sample.connectionStage) &&
        sample.connectionStage <= connectionStageLimit + 0.0001;
      const connected = renderedFlood ? renderedFlood.flooded : modeledConnected;
      const depth = connected && depthModel ? depthModel.depth : null;
      // A visible pooled/feeder pixel is not evidence for an invented point depth.
      if (renderedFlood?.flooded && (!Number.isFinite(depth) || depth <= 0.005)) {
        // Only an actual shallow raster band supports the displayed 0–0.1 ft range.
        return renderedFlood.depthBandFt?.[1] === 0.1 ? 0.05 : null;
      }
      return Number.isFinite(depth) ? depth : 0;
    }

    function getDepthQueryPopupHeading() {
      const displayedMode = currentFloodLayer?._floodmapperFrame?.dataMode || currentDataMode;
      if (displayedMode === "forecast") return "Forecast Water Depth";
      if (displayedMode === "observed") return "Depth Reanalysis";
      return "Modeled Water Depth";
    }

    function formatDepthQueryValue(depth) {
      if (!Number.isFinite(depth)) return "N/A";
      if (depth > 0 && depth <= 0.1000001) return "0–1.2 in";
      return formatWaterDepth(depth);
    }

    function buildDepthQueryValueHtml(value) {
      const parts = String(value).match(/^(.*?)\s+(in|ft)$/);
      if (!parts) return '<span class="depth-query-number">' + value + '</span>';
      return '<span class="depth-query-number">' + parts[1] + '</span> ' +
        '<span class="depth-query-unit">' + parts[2] + '</span>';
    }

    function buildDepthQueryPopupHtml(depth, latlng) {
      const value = formatDepthQueryValue(depth);
      const mode = currentFloodLayer?._floodmapperFrame?.dataMode || currentDataMode;
      const visualize = mode === "forecast" || mode === "observed";
      // Carry the actual reading, including sub-inch depths, without parsing a rounded label.
      const snapshot = visualize && Number.isFinite(depth) && depth >= 0 && typeof lastRenderToken === "number"
        ? ` data-depth-ft="${depth}" data-depth-frame="${lastRenderToken}"` : "";
      const reading = '<span class="point-depth-inline"' + snapshot + '><span class="depth-query-value">' +
        buildDepthQueryValueHtml(value) + '</span></span>';
      const action = buildPointDepthChartActionHtml(visualize ? reading : "");
      return '<div class="depth-query-popup" role="status" aria-live="polite">' +
        (mode === "observed" ? '<h3 class="depth-reanalysis">' : '<h3>') + getDepthQueryPopupHeading() + '</h3>' +
        (latlng && typeof buildPointDepthStreetHtml === "function" ? buildPointDepthStreetHtml(latlng) : "") +
        (visualize && action ? action : reading + action) + '</div>';
    }

    function updatePersistentDepthQueryPopup(options = {}) {
      const context = persistentDepthQueryContext;
      const popup = persistentFloodPopup;
      if (!context || !popup || context.popup !== popup || !map?.hasLayer(popup)) return;
      if (context.kind === "structure") {
        updatePropertyPopup(popup, buildNsiStructurePopup(context.feature));
        return;
      }
      if (context.kind === "parcel") {
        return refreshParcelFloodPopup(context);
      }
      if (context.kind === "physics") {
        // Physics values belong to one frame; close them when navigation starts.
        if (floodFrameState !== "ready") {
          map.removeLayer(popup);
          persistentDepthQueryContext = null;
        }
        return;
      }
      if (context.kind === "building") {
        updatePropertyPopup(popup, buildHouseAlertPopup(context.feature));
        return;
      }
      const displayedFrame = currentFloodLayer?._floodmapperFrame;
      const stage = displayedFrame ? displayedFrame.stage : getStageValue(currentSeriesHours[currentHourIndex]);
      if (floodFrameState !== "ready") {
        popup.setContent(buildDepthQueryPopupHtml(null, context.latlng));
        popup.update();
        return;
      }
      const renderedFlood = options.useRenderedFlood === false
        ? null
        : sampleRenderedFloodPixel(context.latlng.lat, context.latlng.lng);
      const phase = displayedFrame?.phase || getHydraulicPhaseForEntry(
        currentSeriesHours[currentHourIndex],
        currentHourIndex,
        currentSeriesHours
      );
      const entry = displayedFrame?.entry || currentSeriesHours[currentHourIndex];
      if (entry?.streetRetention?.length && context.sample) {
        const frameToken = lastRenderToken;
        return prepareStreetRetentionSample(context.sample, context.latlng, [entry]).then(() => {
          if (frameToken !== lastRenderToken || persistentDepthQueryContext !== context ||
              currentFloodLayer?._floodmapperFrame !== displayedFrame || floodFrameState !== "ready") return;
          const depth = getPointDepthForHydraulicEntry(context.sample, entry, renderedFlood);
          updatePropertyPopup(popup, buildDepthQueryPopupHtml(depth, context.latlng));
        }).catch(() => {
          if (frameToken === lastRenderToken && persistentDepthQueryContext === context) {
            updatePropertyPopup(popup, buildDepthQueryPopupHtml(null, context.latlng));
          }
        });
      }
      const depth = getDepthQueryDisplayDepth(context.sample, stage, renderedFlood, phase);
      updatePropertyPopup(popup, buildDepthQueryPopupHtml(depth, context.latlng));
    }

    function openDepthQueryPopup(latlng, sample) {
      const displayedFrame = currentFloodLayer?._floodmapperFrame;
      const stage = displayedFrame ? displayedFrame.stage : getStageValue(currentSeriesHours[currentHourIndex]);
      const renderedFlood = sample
        ? sampleRenderedFloodPixel(latlng.lat, latlng.lng)
        : null;
      const phase = displayedFrame?.phase || getHydraulicPhaseForEntry(
        currentSeriesHours[currentHourIndex],
        currentHourIndex,
        currentSeriesHours
      );
      const entry = displayedFrame?.entry || currentSeriesHours[currentHourIndex];
      const depth = floodFrameState !== "ready" ? null : entry?.streetRetention?.length
        ? getPointDepthForHydraulicEntry(sample, entry, renderedFlood)
        : getDepthQueryDisplayDepth(sample, stage, renderedFlood, phase);
      const popup = openPersistentFloodPopup(latlng, buildDepthQueryPopupHtml(depth, latlng), 300);
      if (sample) {
        persistentDepthQueryContext = { popup, latlng, sample };
      }
      return popup;
    }

    function beginMapQuery() {
      if (cancelPendingTownAddressLookup()) setTownAddressStatus("");
      return ++mapQueryGeneration;
    }

    async function handleDepthQueryClick(event) {
      if (event?.originalEvent?._parcelHandled || !event?.latlng) return;
      const queryGeneration = beginMapQuery();
      const queryMode = mapClickMode;
      const queryRenderToken = lastRenderToken;
      const isCurrentQuery = () => queryGeneration === mapQueryGeneration && queryMode === mapClickMode && queryRenderToken === lastRenderToken;
      try {
        if (queryMode === "parcel" && document.getElementById("parcelsToggle")?.classList.contains("on")) {
          const feature = await findParcelFeatureForLocation(event.latlng.lat, event.latlng.lng, { allowNearest: false });
          if (!isCurrentQuery() || !document.getElementById("parcelsToggle")?.classList.contains("on")) return;
          if (feature) {
            openParcelAreaPopup(feature, event.latlng);
            return;
          }
        }
        if (queryMode === "building" && parcelInfoInteractionEnabled()) {
          const nsiEnabled = document.getElementById("nsiStructuresToggle")?.classList.contains("on");
          if (nsiEnabled) {
            const structureFeature = findNsiStructureFeatureForLocation(event.latlng.lat, event.latlng.lng);
            if (structureFeature) {
              openNsiStructurePopup(structureFeature, event.latlng);
              return;
            }
          }
          if (document.getElementById("buildingsToggle")?.classList.contains("on")) {
            const parcelFeature = await findParcelFeatureForLocation(event.latlng.lat, event.latlng.lng, { allowNearest: false });
            if (!isCurrentQuery() || !document.getElementById("buildingsToggle")?.classList.contains("on")) return;
            if (parcelFeature) {
              openParcelFloodPrompt(parcelFeature, event.latlng);
              return;
            }
          }
        }
        const entry = currentSeriesHours[currentHourIndex];
        const physicsAsset = getPhysicsAssetForEntry(entry);
        if (physicsAsset) {
          const queryToken = lastRenderToken;
          const result = await samplePhysicsDepth(physicsAsset, event.latlng.lat, event.latlng.lng);
          if (!isCurrentQuery() || queryToken !== lastRenderToken || entry !== currentSeriesHours[currentHourIndex] || floodFrameState !== "ready") return;
          const depthFt = result?.depthM == null ? null : result.depthM / 0.3048;
          const html = '<div class="depth-query-popup" role="status" aria-live="polite">' +
            '<h3>Physics Water Depth</h3>' +
            (typeof buildPointDepthStreetHtml === "function" ? buildPointDepthStreetHtml(event.latlng) : "") +
            '<div class="depth-query-value">' +
            buildDepthQueryValueHtml(result == null ? "N/A" : formatWaterDepth(depthFt == null ? 0 : depthFt)) +
            '</div><div class="house-alert-note">' +
            (result == null ? 'Outside modeled coverage' : result.wet ? 'Hydraulically connected modeled flooding' : 'Dry in this exact time step') +
            ' • cycle ' + escapeTownAddressHtml(getActivePhysicsManifest()?.cycleId || '—') +
            '</div>' + buildPointDepthChartActionHtml() + '</div>';
          const popup = openPersistentFloodPopup(event.latlng, html, 330);
          persistentDepthQueryContext = { popup, kind: "physics" };
          return;
        }
        const sample = await sampleDepthModel(event.latlng.lat, event.latlng.lng, true);
        if (!isCurrentQuery()) return;
        if (!sample) {
          await openDepthQueryPopup(event.latlng, null);
          return;
        }
        const displayEntry = currentFloodLayer?._floodmapperFrame?.entry || entry;
        if (displayEntry?.streetRetention?.length) {
          await prepareStreetRetentionSample(sample, event.latlng, [displayEntry]);
          if (!isCurrentQuery()) return;
        }
        await openDepthQueryPopup(event.latlng, sample);
      } catch (err) {
        if (!isCurrentQuery()) return;
        console.error("Depth query failed", err);
        toast("Depth query is temporarily unavailable.");
      }
    }

    function wireLayerToggles() {
      const layerList = document.querySelector(".layer-list");
      layerList?.addEventListener("click", event => {
        if (event.target.closest("button, a, input, select, label, [role='switch']")) return;
        event.target.closest(".layer-item")?.querySelector("[role='switch']:not([aria-disabled='true'])")?.click();
      });
      // Route custom switches through their click handlers once per key press.
      // Capture first so independently loaded layers cannot toggle a second time.
      layerList?.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const toggle = event.target.closest("div[role='switch']");
        if (!toggle || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat && toggle.getAttribute("aria-disabled") !== "true") toggle.click();
      }, true);
      for (const [id, mode] of [["mapClickBuildingBtn", "building"], ["mapClickParcelBtn", "parcel"], ["mapClickDepthBtn", "depth"]]) {
        document.getElementById(id)?.addEventListener("click", () => {
          if (cancelPendingTownAddressLookup()) setTownAddressStatus("");
          setMapClickMode(mode);
          // Start the shared terrain lookup only when the user chooses Depth in Past.
          // A tap reuses this promise. A failed preload can retry at the point.
          if (mode === "depth" && currentDataMode === "observed" &&
              window.coastalRasterMap && !window.coastalRasterMap.pointTiles && !window.navigator.connection?.saveData) {
            getDepthQueryGrid().catch(() => {});
          }
        });
      }
      document.getElementById("structuralImpactsKeyClose")?.addEventListener("click", () => {
        document.getElementById("structuralImpactsKey").hidden = true;
        document.getElementById("timelineDock")?.querySelector("#playBtn")?.focus({ preventScroll: true });
      });
      const roadsToggle = document.getElementById("roadsToggle");
      roadsToggle?.addEventListener("click", () => {
        const enabled = roadsToggle.classList.toggle("on");
        roadsToggle.setAttribute("aria-checked", String(enabled));
        updateRoadLayerAppearance({ retry3dRoads: enabled });
      });
      document.getElementById("satelliteToggle")?.addEventListener("click", () => setSatelliteEnabled(true));
      document.getElementById("streetMapBtn")?.addEventListener("click", () => setSatelliteEnabled(false));
      const buildingsToggle = document.getElementById("buildingsToggle");
      buildingsToggle?.addEventListener("click", () => {
        ++townAddressBuildingChoiceGeneration;
        const enabled = !buildingsToggle.classList.contains("on");
        setBuildingsEnabled(enabled).catch(error => {
          setBuildingsEnabled(false, { rollback: true }).catch(() => {});
          toast(error?.message || "Buildings could not be loaded.");
        });
      });
      const parcelsToggle = document.getElementById("parcelsToggle");
      parcelsToggle?.addEventListener("click", () => {
        const enabled = !parcelsToggle.classList.contains("on");
        setParcelsEnabled(enabled).catch(err => {
          setParcelsEnabled(false);
          toast(err.message || "Parcels could not be loaded.");
        });
      });
      const nsiStructuresToggle = document.getElementById("nsiStructuresToggle");
      nsiStructuresToggle?.addEventListener("click", () => {
        const enabled = !nsiStructuresToggle.classList.contains("on");
        setNsiStructuresEnabled(enabled).catch(error => {
          setNsiStructuresEnabled(false).catch(() => {});
          toast(error?.message || "USACE NSI 2026 structures could not be loaded.");
        });
      });
    }


    function ensureMobileControlShell() {
      let toggle = document.getElementById("mobileControlsToggle");
      if (!toggle) {
        toggle = document.createElement("button");
        toggle.id = "mobileControlsToggle";
        toggle.type = "button";
        toggle.innerHTML = '<span class="mobile-controls-icon" aria-hidden="true"><i></i><i></i><i></i></span>';
        toggle.setAttribute("aria-label", "Open controls");
        toggle.setAttribute("title", "Open controls");
        toggle.setAttribute("aria-controls", "leftPanel");
        toggle.setAttribute("aria-expanded", "false");
        document.body.appendChild(toggle);
      }

      let backdrop = document.getElementById("mobileDrawerBackdrop");
      if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "mobileDrawerBackdrop";
        backdrop.setAttribute("aria-hidden", "true");
        document.body.appendChild(backdrop);
      }

      let mobileRailMount = document.getElementById("mobileRailMount");
      if (!mobileRailMount) {
        mobileRailMount = document.createElement("div");
        mobileRailMount.id = "mobileRailMount";
      }

      let closeBtn = document.getElementById("mobileControlsClose");
      if (!closeBtn) {
        closeBtn = document.createElement("button");
        closeBtn.id = "mobileControlsClose";
        closeBtn.type = "button";
        closeBtn.innerHTML = "&times;";
        closeBtn.className = "centered-close-control";
        closeBtn.setAttribute("aria-label", "Close controls");
        closeBtn.setAttribute("title", "Close controls");
      }
      // Bind both the initial HTML button and any replacement made on resize.
      if (closeBtn.dataset.mobileCloseWired !== "1") {
        closeBtn.dataset.mobileCloseWired = "1";
        closeBtn.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          setMobileControlsOpen(false);
        });
      }


      return { toggle, backdrop, mobileRailMount, closeBtn };
    }

    function setMobileControlsOpen(isOpen) {
      const open = Boolean(isOpen);
      document.body.classList.toggle("mobile-controls-open", open);
      const toggle = document.getElementById("mobileControlsToggle");
      if (toggle) {
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute("aria-label", open ? "Close controls" : "Open controls");
        toggle.setAttribute("title", open ? "Close controls" : "Open controls");
      }
      setTimeout(() => {
        if (map) {
          map.invalidateSize();
          updateColorBasemapClip();
        }
        positionTimelineBubble();
        fitSnapshotTimeText();
      }, 80);
    }

    function syncMobileControlsLayout() {
      const isMobile = isCompactFloodmapperLayout();
      const leftPanel = document.getElementById("leftPanel");
      const rightRail = document.getElementById("rightRail");
      const app = document.getElementById("app");
      if (!leftPanel || !rightRail || !app) return;
      const wasMobile = document.body.classList.contains("mobile-optimized");
      const focused = document.activeElement;
      const movingFocus = wasMobile !== isMobile && (leftPanel.contains(focused) || rightRail.contains(focused));

      const { mobileRailMount, closeBtn } = ensureMobileControlShell();

      if (isMobile) {
        document.body.classList.add("mobile-optimized");
        if (!wasMobile) {
          leftPanel.scrollTop = 0;
          rightRail.scrollTop = 0;
        }
        const mobileCloseBtn = document.getElementById("mobileControlsClose") || closeBtn;
        if (mobileCloseBtn && mobileCloseBtn.parentNode !== leftPanel) {
          leftPanel.insertBefore(mobileCloseBtn, leftPanel.firstChild);
        }
        if (!mobileRailMount.parentNode) leftPanel.appendChild(mobileRailMount);
        Array.from(rightRail.children).forEach(node => mobileRailMount.appendChild(node));

      } else {
        document.body.classList.remove("mobile-optimized");
        document.body.classList.remove("mobile-legend-open");
        setMobileControlsOpen(false);
        if (wasMobile) {
          leftPanel.scrollTop = 0;
          rightRail.scrollTop = 0;
        }

        const mobileCloseBtn = document.getElementById("mobileControlsClose");
        if (mobileCloseBtn && mobileCloseBtn.parentNode === leftPanel) {
          leftPanel.removeChild(mobileCloseBtn);
        }

        Array.from(mobileRailMount.children).forEach(node => {
          rightRail.appendChild(node);
        });

        if (mobileRailMount.parentNode) mobileRailMount.parentNode.removeChild(mobileRailMount);
      }
      syncLegendPlacement();
      // Wait for the unified layout and modal isolation to release the moved control.
      if (movingFocus) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (document.activeElement !== document.body || isMobile !== isCompactFloodmapperLayout()) return;
        const target = isMobile ? document.getElementById("mobileControlsToggle") : focused;
        if (target?.getClientRects().length && !target.closest("[inert]")) target.focus();
      }));
    }

    function wireMobileControlShell() {
      const { toggle, backdrop } = ensureMobileControlShell();
      toggle.addEventListener("click", () => {
        setMobileControlsOpen(!document.body.classList.contains("mobile-controls-open"));
      });
      backdrop.addEventListener("click", () => setMobileControlsOpen(false));
      document.addEventListener("keydown", e => {
        if (e.key === "Escape" && !e.defaultPrevented && !document.body.hasAttribute("data-floodmapper-unified")) {
          setMobileControlsOpen(false);
        }
      });
      syncMobileControlsLayout();
    }

    function syncLegendPlacement() {
      if(document.body.hasAttribute("data-floodmapper-unified")) return;
      if(document.body.hasAttribute("data-floodmapper-reference")) return;
      if(document.body.hasAttribute("data-county-viewport")) return;
      const legend = document.getElementById("legendDock");
      const panel = document.getElementById("leftPanel");
      if (!legend || !panel) return;
      legend.classList.add("panel-card", "compact-card", "left-lower-legend-card");
      legend.classList.remove("map-floating", "legend-floating-user", "legend-collapsed", "legend-expanded");
      if (isCompactFloodmapperLayout()) {
        if (legend.parentElement !== document.body) document.body.appendChild(legend);
      } else {
        const interval = document.getElementById("timelineIntervalCard");
        const next = interval?.parentElement === panel ? interval.nextSibling : null;
        if (legend.parentElement !== panel || (next && next !== legend)) panel.insertBefore(legend, next);
      }
    }

    function escapeTownAddressHtml(value) {
      return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function getTownAddressConfig() {
      return TOWN_CONFIG?.addressLookup || {};
    }

    function getTownAddressDisplayName() {
      return getTownAddressConfig().displayName || TOWN_CONFIG?.site?.name || "this town";
    }

    function setTownAddressStatus(message = "", type = "") {
      const status = document.getElementById("townAddressStatus");
      if (!status) return;
      status.textContent = message;
      status.classList.toggle("error", type === "error");
      status.classList.toggle("success", type === "success");
    }

    let townAddressLookupController = null;
    let townAddressPopup = null;
    let townAddressBuildingChoiceGeneration = 0;

    function cancelPendingTownAddressLookup() {
      if (!townAddressLookupController) return false;
      ++townAddressSearchGeneration;
      townAddressLookupController.abort();
      townAddressLookupController = null;
      const button = document.getElementById("townAddressSearchBtn");
      if (button) button.disabled = false;
      return true;
    }

    function removeTownAddressResult() {
      if (townAddressMarker && map && map.hasLayer(townAddressMarker)) {
        map.removeLayer(townAddressMarker);
      }
      townAddressMarker = null;
      window.NORTH_WILDWOOD_3D?.setAddressMarker?.(null);
      townAddressPopup?.remove();
    }

    function clearTownAddressLookup() {
      cancelPendingTownAddressLookup();
      const input = document.getElementById("townAddressInput");
      if (input) input.value = "";
      setTownAddressStatus("");
      removeTownAddressResult();
      input?.focus();
    }

    function escapeRegExp(value) {
      return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function normalizeTownAddressQuery(value) {
      const cfg = getTownAddressConfig();
      const trailingTerms = [
        cfg.displayName,
        TOWN_CONFIG?.site?.name,
        TOWN_CONFIG?.site?.municipalityName,
        cfg.city,
        cfg.state,
        cfg.stateName,
        cfg.postalCode
      ].filter(Boolean).map(escapeRegExp).join("|");
      let cleaned = String(value || "").replace(/\s+/g, " ").trim();
      if (trailingTerms) {
        cleaned = cleaned.replace(new RegExp(`,?\\s*(${trailingTerms})(\\s*,?\\s*(${trailingTerms}))*\\s*$`, "i"), "").trim();
      }
      return cleaned;
    }

    function isInsideTownLookupBox(lat, lon) {
      const box = getTownAddressConfig().bbox || {};
      const south = Number(box.south);
      const north = Number(box.north);
      const west = Number(box.west);
      const east = Number(box.east);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
      if ([south, north, west, east].every(Number.isFinite) &&
          (lat < south || lat > north || lon < west || lon > east)) return false;
      return !municipalBoundaryFeature || pointInParcelFeature(municipalBoundaryFeature, lat, lon);
    }

    function normalizeTownAddressText(value, keepPlaceNames = false) {
      const cfg = getTownAddressConfig();
      const removable = [
        cfg.displayName,
        TOWN_CONFIG?.site?.name,
        TOWN_CONFIG?.site?.municipalityName,
        cfg.city,
        cfg.state,
        cfg.stateName,
        cfg.postalCode,
        "borough",
        "township",
        "city",
        cfg.countryCode,
        cfg.sourceCountry,
        "united",
        "states"
      ].filter(Boolean).map(v => String(v).toLowerCase());
      const removablePattern = removable.length ? new RegExp(`\\b(${removable.map(escapeRegExp).join("|")})\\b`, "g") : null;
      let cleaned = String(value || "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/\b(avenue|ave\.?|av)\b/g, "ave")
        .replace(/\b(street|st\.?)\b/g, "st")
        .replace(/\b(road|rd\.?)\b/g, "rd")
        .replace(/\b(drive|dr\.?)\b/g, "dr")
        .replace(/\b(place|pl\.?)\b/g, "pl")
        .replace(/\b(court|ct\.?)\b/g, "ct")
        .replace(/\b(lane|ln\.?)\b/g, "ln")
        .replace(/\b(boulevard|blvd\.?)\b/g, "blvd")
        .replace(/\b(north|n)\b/g, "n")
        .replace(/\b(south|s)\b/g, "s")
        .replace(/\b(east|e)\b/g, "e")
        .replace(/\b(west|w)\b/g, "w")
        .replace(/[^a-z0-9\s]/g, " ");
      if (!keepPlaceNames && removablePattern) cleaned = cleaned.replace(removablePattern, " ");
      return cleaned.replace(/\s+/g, " ").trim();
    }

    function getTownAddressHouseNumber(value) {
      return String(value || "").trim().match(/^\d+[a-z]?(?:-\d+[a-z]?)?(?=\s|,|$)/i)?.[0].toLowerCase() || "";
    }

    function normalizeTownStreetAddress(value) {
      const street = String(value || "").split(",", 1)[0]
        .replace(/\s+(?:apt|unit|suite|ste)\.?\s+.*$|\s*#.*$/i, "");
      return normalizeTownAddressText(street, true);
    }

    function levenshteinTownAddress(a, b) {
      a = normalizeTownAddressText(a);
      b = normalizeTownAddressText(b);
      if (!a) return b.length;
      if (!b) return a.length;
      const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      const curr = new Array(b.length + 1);
      for (let i = 1; i <= a.length; i++) {
        curr[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        }
        for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
      }
      return prev[b.length];
    }

    function similarityTownAddress(a, b) {
      const aa = normalizeTownAddressText(a);
      const bb = normalizeTownAddressText(b);
      const maxLen = Math.max(aa.length, bb.length, 1);
      return 1 - (levenshteinTownAddress(aa, bb) / maxLen);
    }

    function resultHasTownPlaceText(result) {
      const cfg = getTownAddressConfig();
      const address = result && result.address ? result.address : {};
      const displayName = String(result && result.display_name ? result.display_name : "").toLowerCase();
      const placeText = [
        address.city,
        address.town,
        address.village,
        address.municipality,
        address.borough,
        address.suburb,
        address.county,
        displayName
      ].filter(Boolean).join(" ").toLowerCase();
      const placeTerms = [cfg.displayName, TOWN_CONFIG?.site?.name, TOWN_CONFIG?.site?.municipalityName, cfg.city]
        .filter(Boolean)
        .map(value => String(value).toLowerCase());
      const postcode = String(address.postcode || "").trim();
      return placeTerms.some(term => placeText.includes(term)) || (cfg.postalCode && postcode === String(cfg.postalCode));
    }

    function isLikelyTownResult(result) {
      const lat = Number(result && result.lat);
      const lon = Number(result && result.lon);
      return isInsideTownLookupBox(lat, lon) && resultHasTownPlaceText(result);
    }

    function formatTownAddressLabel(result) {
      if (result && result.label) return String(result.label);
      const address = result && result.address ? result.address : {};
      const parts = [];
      const houseRoad = [address.house_number, address.road].filter(Boolean).join(" ").trim();
      if (houseRoad) parts.push(houseRoad);
      if (address.city || address.town || address.village || address.municipality || address.borough) {
        parts.push(address.city || address.town || address.village || address.municipality || address.borough);
      }
      if (address.state) parts.push(address.state);
      if (address.postcode) parts.push(address.postcode);
      return parts.length ? parts.join(", ") : String(result.display_name || "address");
    }

    function townAddressCandidateScore(candidate, cleanQuery) {
      const label = formatTownAddressLabel(candidate);
      const normalizedQuery = normalizeTownAddressText(cleanQuery);
      const normalizedLabel = normalizeTownAddressText(label);
      let score = Number(candidate.score || 0);
      if (candidate.source === "arcgis") score = Math.max(score, Number(candidate.arcgisScore || 0) / 100);
      if (normalizedQuery && normalizedLabel) {
        if (normalizedLabel.includes(normalizedQuery)) score += 0.40;
        score += Math.max(0, similarityTownAddress(normalizedQuery, normalizedLabel)) * 0.45;
      }
      const queryHouseNumber = (normalizedQuery.match(/^\d+\b/) || [""])[0];
      if (queryHouseNumber && normalizedLabel.startsWith(queryHouseNumber)) score += 0.15;
      return score;
    }

    function normalizeNominatimTownCandidate(result, cleanQuery) {
      if (!isLikelyTownResult(result)) return null;
      const address = result.address || {};
      const houseNumber = getTownAddressHouseNumber(cleanQuery);
      if (!address.road || String(address.house_number || "").toLowerCase() !== houseNumber) return null;
      const lat = Number(result.lat);
      const lon = Number(result.lon);
      const candidate = {
        source: "nominatim",
        lat,
        lon,
        label: formatTownAddressLabel(result),
        address,
        streetAddress: houseNumber ? normalizeTownStreetAddress(`${address.house_number} ${address.road}`) : "",
        display_name: result.display_name || "",
        score: 0.45
      };
      candidate.score = townAddressCandidateScore(candidate, cleanQuery);
      return candidate;
    }

    function normalizeArcgisTownCandidate(candidate, cleanQuery) {
      const lon = Number(candidate?.location?.x);
      const lat = Number(candidate?.location?.y);
      if (!isInsideTownLookupBox(lat, lon)) return null;
      const attrs = candidate.attributes || {};
      const label = String(attrs.Match_addr || candidate.address || "address").replace(/,\s*USA$/i, "");
      const houseNumber = getTownAddressHouseNumber(cleanQuery);
      const addressTypes = houseNumber ? ["PointAddress", "Subaddress", "StreetAddress"] : ["StreetName", "StreetInt"];
      if (!addressTypes.includes(attrs.Addr_type) || getTownAddressHouseNumber(label) !== houseNumber) return null;
      const normalized = {
        source: "arcgis",
        lat,
        lon,
        label,
        streetAddress: houseNumber ? normalizeTownStreetAddress(label) : "",
        arcgisScore: Number(candidate.score || attrs.Score || 0),
        score: 0
      };
      normalized.score = townAddressCandidateScore(normalized, cleanQuery);
      return normalized;
    }

    async function fetchTownAddressJson(url, searchSignal) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      let timeout;
      const deadline = new Promise((resolve, reject) => {
        controller.signal.addEventListener("abort", () => {
          reject(new Error(searchSignal?.aborted ? "Address lookup canceled." : "Address provider timed out."));
        }, { once: true });
        if (searchSignal?.aborted) abort();
        else {
          searchSignal?.addEventListener("abort", abort, { once: true });
          timeout = setTimeout(abort, 8000);
        }
      });
      try {
        // Bound the body read as well as the initial response. The explicit
        // deadline also releases the UI if a provider ignores an abort.
        return await Promise.race([deadline, (async () => {
          const response = await fetch(url, {
            headers: { "Accept": "application/json" }, signal: controller.signal
          });
          return response.ok ? response.json() : null;
        })()]);
      } finally {
        clearTimeout(timeout);
        searchSignal?.removeEventListener("abort", abort);
      }
    }

    async function fetchNominatimTownCandidates(clean, signal) {
      const cfg = getTownAddressConfig();
      const city = cfg.city || TOWN_CONFIG?.site?.name || "";
      const state = cfg.state || "";
      const postalCode = cfg.postalCode || "";
      const box = cfg.bbox || {};
      const params = new URLSearchParams({
        format: "jsonv2",
        q: [clean, city, state, postalCode].filter(Boolean).join(", "),
        addressdetails: "1",
        limit: "10",
        countrycodes: cfg.countryCode || ""
      });
      if ([box.west, box.north, box.east, box.south].every(value => Number.isFinite(Number(value)))) {
        params.set("viewbox", `${box.west},${box.north},${box.east},${box.south}`);
        params.set("bounded", "1");
      }
      const results = await fetchTownAddressJson(`https://nominatim.openstreetmap.org/search?${params.toString()}`, signal);
      return Array.isArray(results) ? results.map(item => normalizeNominatimTownCandidate(item, clean)).filter(Boolean) : [];
    }

    async function fetchArcgisTownCandidates(clean, signal) {
      const cfg = getTownAddressConfig();
      const city = cfg.city || TOWN_CONFIG?.site?.name || "";
      const state = cfg.state || "";
      const postalCode = cfg.postalCode || "";
      const center = cfg.geocodeCenter || TOWN_CONFIG?.map?.center || {};
      const params = new URLSearchParams({
        f: "json",
        SingleLine: [clean, city, state, postalCode].filter(Boolean).join(", "),
        outFields: "Match_addr,Addr_type,Score",
        maxLocations: "10",
        sourceCountry: cfg.sourceCountry || "",
        category: "Address,Street Address,Postal,Populated Place",
        outSR: "4326",
        forStorage: "false"
      });
      if (Number.isFinite(Number(center.lon)) && Number.isFinite(Number(center.lat))) {
        params.set("location", `${center.lon},${center.lat}`);
      }
      if (cfg.searchDistanceMeters) params.set("distance", String(cfg.searchDistanceMeters));
      const data = await fetchTownAddressJson(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${params.toString()}`, signal);
      const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
      return candidates.map(item => normalizeArcgisTownCandidate(item, clean)).filter(Boolean);
    }

    function pickBestTownAddressCandidate(candidates, queryStreet) {
      // Provider confidence alone can favor a different street or the opposite
      // side of town. Compare the complete numbered street before ranking.
      let best = null;
      let exact = null;
      for (const candidate of candidates) {
        if (!Number.isFinite(candidate.score)) continue;
        if (!best || candidate.score > best.score) best = candidate;
        if (queryStreet && candidate.streetAddress === queryStreet && (!exact || candidate.score > exact.score)) {
          exact = candidate;
        }
      }
      return exact || best;
    }

    function getCurrentFloodThresholdsForDatum() {
      return currentDatum === "mllw"
        ? (SITE_CONFIG.floodThresholdsMllwFt || {})
        : (SITE_CONFIG.floodThresholdsNavd88Ft || {});
    }

    function classifyFloodStageForDisplay(rawNavdStage) {
      const display = convertStageForDisplay(rawNavdStage);
      const thresholds = getCurrentFloodThresholdsForDatum();
      const minor = Number(thresholds.minor);
      const moderate = Number(thresholds.moderate);
      const major = Number(thresholds.major);
      if (!Number.isFinite(display) || !Number.isFinite(minor) || !Number.isFinite(moderate) || !Number.isFinite(major)) {
        return classifyFloodStage(rawNavdStage);
      }
      if (display < minor) return "none";
      if (display < moderate) return "minor";
      if (display < major) return "moderate";
      return "major";
    }

    function updateSnapshotWaterLevelSeverity(rawNavdStage) {
      const waterBox = document.getElementById("stageText")?.closest(".stat-box");
      if (!waterBox) return;
      waterBox.classList.remove("snapshot-water-minor", "snapshot-water-moderate", "snapshot-water-major");
      const severity = classifyFloodStageForDisplay(rawNavdStage);
      if (severity === "minor" || severity === "moderate" || severity === "major") {
        waterBox.classList.add(`snapshot-water-${severity}`);
      }
    }

    function getShorelySafeAddressIcon() {
      return L.divIcon({
        className: "shorely-address-marker-wrap",
        html: '<span class="shorely-address-marker"><span></span></span>',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -14]
      });
    }

    async function searchTownAddress(rawValue) {
      const generation = ++townAddressSearchGeneration;
      townAddressLookupController?.abort();
      removeTownAddressResult();
      const controller = new AbortController();
      townAddressLookupController = controller;
      const button = document.getElementById("townAddressSearchBtn");
      const clean = normalizeTownAddressQuery(rawValue);
      const townName = getTownAddressDisplayName();
      if (!clean) {
        townAddressLookupController = null;
        if (button) button.disabled = false;
        setTownAddressStatus(`Enter a ${townName} address or street first.`, "error");
        return;
      }
      if (!map) ensureMap();

      ++mapQueryGeneration;
      const buildingChoice = townAddressBuildingChoiceGeneration;
      if (button) button.disabled = true;
      setTownAddressStatus(`Finding the closest ${townName} match…`);

      try {
        const arcgis = fetchArcgisTownCandidates(clean, controller.signal).catch(() => []);
        const nominatim = fetchNominatimTownCandidates(clean, controller.signal).catch(() => []);
        const arcgisCandidates = await arcgis;
        if (generation !== townAddressSearchGeneration) return;
        const queryStreet = normalizeTownStreetAddress(clean);
        const arcgisMatch = pickBestTownAddressCandidate(arcgisCandidates, queryStreet);
        // An exact numbered ArcGIS match above Nominatim's maximum score can
        // finish while the backup provider is still waiting on its response.
        const decisive = arcgisMatch?.arcgisScore === 100 && arcgisMatch.score > 1.45 &&
          arcgisMatch.streetAddress && arcgisMatch.streetAddress === queryStreet;
        if (decisive) controller.abort();
        const match = decisive ? arcgisMatch
          : pickBestTownAddressCandidate([...arcgisCandidates, ...await nominatim], queryStreet);
        if (generation !== townAddressSearchGeneration) return;
        if (!match) {
          setTownAddressStatus(`No close ${townName} match found. Try a street number and street name.`, "error");
          return;
        }

        const latLng = L.latLng(match.lat, match.lon);
        const label = formatTownAddressLabel(match);
        let parcelFeature = null;
        if (match.streetAddress) {
          try {
            parcelFeature = await findParcelFeatureForLocation(match.lat, match.lon, {
              matchesFeature: feature => normalizeTownStreetAddress(feature?.properties?.address) === match.streetAddress
            });
            if (generation !== townAddressSearchGeneration) return;
            if (parcelFeature && buildingChoice === townAddressBuildingChoiceGeneration) await setBuildingsEnabled(true);
          } catch (parcelErr) {
            if (generation !== townAddressSearchGeneration) return;
            console.warn("House Alert parcel match was unavailable.", parcelErr);
          }
        }

        if (generation !== townAddressSearchGeneration) return;
        townAddressMarker = L.marker(latLng, {
          title: label,
          riseOnHover: true,
          icon: getShorelySafeAddressIcon()
        }).addTo(map);

        // The 3D camera follows Leaflet's moveend. Finish that move before
        // opening the building card, even if History opens immediately.
        const animate = document.body.dataset?.mapViewMode !== "3d" &&
          !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        map.setView(latLng, Math.max(map.getZoom(), 17), { animate });
        window.NORTH_WILDWOOD_3D?.setAddressMarker?.(latLng, label);
        if (document.body.classList.contains("mobile-optimized")) {
          document.getElementById("townAddressInput")?.blur();
          setMobileControlsOpen(false);
        }
        const popup = parcelFeature
          ? openParcelFloodPrompt(parcelFeature, latLng)
          : openPersistentFloodPopup(
            latLng,
            '<div class="town-address-popup"><strong>Closest match</strong><br>' + escapeTownAddressHtml(label) + "</div>",
            370
          );
        townAddressPopup = popup;
        popup.once("remove", () => {
          if (townAddressPopup === popup) townAddressPopup = null;
        });
        setTownAddressStatus(parcelFeature ? `Building flood profile found: ${label}` : `Closest match: ${label}`, "success");
      } catch (err) {
        if (generation !== townAddressSearchGeneration) return;
        setTownAddressStatus(err && err.message ? err.message : "Address lookup failed. Please try again.", "error");
      } finally {
        if (generation === townAddressSearchGeneration) {
          townAddressLookupController = null;
          if (button) button.disabled = false;
        }
      }
    }

    function wireTownAddressLookup() {
      const form = document.getElementById("townAddressForm");
      const input = document.getElementById("townAddressInput");
      const clearBtn = document.getElementById("townAddressClearBtn");
      if (!form || !input || form.dataset.wired === "1") return;
      form.dataset.wired = "1";
      form.addEventListener("submit", e => {
        e.preventDefault();
        searchTownAddress(input.value);
      });
      input.addEventListener("input", () => {
        if (cancelPendingTownAddressLookup()) setTownAddressStatus("");
      });
      clearBtn?.addEventListener("click", clearTownAddressLookup);
    }

    const MAPPER_TUTORIAL_STEPS = [
      {
        title: "Welcome to the Floodmapper",
        target: "#mapTitleBadge",
        body: "<p>Try the controls as you go. You’ll compare flood forecasts, move through time, and change what the map shows.</p>"
      },
      {
        title: "Start with the forecast",
        target: "#forecastScenarioCard",
        fallback: ".data-source-card",
        practice: "forecast",
        body: "<p>Compare <strong>Likely</strong> and <strong>Worst Case</strong> in Forecast Range. Watch the same time on the map as the forecast changes.</p>"
      },
      {
        title: "Switch to observations",
        target: ".data-source-card",
        practice: "past",
        body: "<p>Choose <strong>Past</strong> to replay measured tide levels. Use <strong>Interval</strong> to switch between Hourly, 15-Min, and Daily Max.</p>"
      },
      {
        title: "Choose a historic flood",
        target: "#calendarCard",
        fallback: ".data-source-card",
        practice: "calendar",
        body: "<p>In <strong>Past</strong>, pick a date from the calendar. The date color shows the highest flood stage recorded that day.</p>"
      },
      {
        title: "Move through time",
        target: "#timelineDock",
        practice: "time",
        body: "<p>Step through time and watch the water level change. On the map, drag the timeline slider or press <strong>Play</strong> to animate it.</p>"
      },
      {
        title: "Control map layers",
        target: ".layers-card",
        practice: "layers",
        body: "<p>Open <strong>Transportation</strong> with the <strong>+</strong> to find <strong>Road Names</strong>. Use the <strong>?</strong> beside Layers for details about the map layers.</p>"
      },
      {
        title: "Jump to the largest floods",
        target: ".mobile-top-tides-card, .top-tides-card",
        practice: "crest",
        body: "<p><strong>Top 10</strong> ranks the archive’s highest crests. From that list, choose a flood to see how far the water reached.</p>"
      },
      {
        title: "Export and share",
        target: "#downloadCard",
        practice: "export",
        body: "<p>Save one map as a <strong>PNG</strong>, or export a time range as a PNG sequence or an animated <strong>GIF</strong>.</p>"
      }
    ];
    let mapperTutorialIndex = 0;
    let mapperTutorialResizeHandler = null;

    function getVisibleTutorialTarget(selector) {
      return Array.from(document.querySelectorAll(selector)).find(element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 4 && rect.height > 4 && style.display !== "none" && style.visibility !== "hidden";
      }) || null;
    }

    function revealMapperTutorialTarget(selector) {
      if (!isCompactFloodmapperLayout()) return;
      const target = getVisibleTutorialTarget(selector) || document.querySelector(selector);
      const needsDrawer = Boolean(target?.closest("#leftPanel, #mobileRailMount, #rightRail"));
      setMobileControlsOpen(needsDrawer);
      if (needsDrawer) document.dispatchEvent(new CustomEvent("nww:reveal-control", { detail: selector }));
    }

    function getMapperTutorialTarget(step) {
      return getVisibleTutorialTarget(step.target) || (step.fallback ? getVisibleTutorialTarget(step.fallback) : null);
    }

    const mapperTutorialGesturePointers = new Set();
    let mapperTutorialGestureSettling = false;
    let mapperTutorialGestureTimer = null;
    let mapperTutorialPositionPending = false;

    function finishMapperTutorialGesture(applyPending = true) {
      clearTimeout(mapperTutorialGestureTimer);
      mapperTutorialGestureTimer = null;
      mapperTutorialGesturePointers.clear();
      mapperTutorialGestureSettling = false;
      const pending = mapperTutorialPositionPending;
      mapperTutorialPositionPending = false;
      if (applyPending && pending) positionMapperTutorial();
    }

    function positionMapperTutorial() {
      if (document.getElementById("mapperTutorial")?.hidden !== false) return;
      if (mapperTutorialGestureSettling) {
        mapperTutorialPositionPending = true;
        return;
      }
      const step = MAPPER_TUTORIAL_STEPS[mapperTutorialIndex];
      const target = step ? getMapperTutorialTarget(step) : null;
      const spotlight = document.getElementById("mapperTutorialSpotlight");
      const card = document.getElementById("mapperTutorialCard");
      if (!target || !spotlight || !card) return;
      const rect = target.getBoundingClientRect();
      const pad = 8;
      const left = Math.max(4, Math.min(window.innerWidth - 24, rect.left - pad));
      const top = Math.max(4, Math.min(window.innerHeight - 24, rect.top - pad));
      spotlight.style.left = left + "px";
      spotlight.style.top = top + "px";
      spotlight.style.width = Math.max(20, Math.min(window.innerWidth - left - 4, rect.right + pad - left)) + "px";
      spotlight.style.height = Math.max(20, Math.min(window.innerHeight - top - 4, rect.bottom + pad - top)) + "px";
      const cardRect = card.getBoundingClientRect();
      const compact = isCompactFloodmapperLayout();
      const gap = compact ? 10 : 18;
      const margin = compact ? 8 : 14;
      const width = Math.min(cardRect.width, window.innerWidth - margin * 2);
      const height = Math.min(cardRect.height, window.innerHeight - margin * 2);
      const clampLeft = value => Math.max(margin, Math.min(window.innerWidth - width - margin, value));
      const clampTop = value => Math.max(margin, Math.min(window.innerHeight - height - margin, value));
      const targetBox = {
        left: Math.max(0, rect.left - pad), top: Math.max(0, rect.top - pad),
        right: Math.min(window.innerWidth, rect.right + pad), bottom: Math.min(window.innerHeight, rect.bottom + pad)
      };
      const centered = (window.innerWidth - width) / 2;
      const positions = compact ? [
        [centered, window.innerHeight - height - margin],
        [centered, margin],
        [centered, rect.bottom + gap],
        [centered, rect.top - height - gap]
      ] : [
        [rect.right + gap, rect.top],
        [rect.left - width - gap, rect.top],
        [rect.left, rect.bottom + gap],
        [rect.left, rect.top - height - gap],
        [margin, margin],
        [window.innerWidth - width - margin, margin],
        [margin, window.innerHeight - height - margin],
        [window.innerWidth - width - margin, window.innerHeight - height - margin]
      ];
      const candidates = positions.map(([rawLeft, rawTop]) => ({ left: clampLeft(rawLeft), top: clampTop(rawTop) }));
      const overlapArea = candidate => {
        const overlapWidth = Math.max(0, Math.min(candidate.left + width, targetBox.right) - Math.max(candidate.left, targetBox.left));
        const overlapHeight = Math.max(0, Math.min(candidate.top + height, targetBox.bottom) - Math.max(candidate.top, targetBox.top));
        return overlapWidth * overlapHeight;
      };
      candidates.sort((a, b) => overlapArea(a) - overlapArea(b));
      const chosen = candidates[0];
      card.style.setProperty("left", chosen.left + "px", "important");
      card.style.setProperty("top", chosen.top + "px", "important");
      card.style.setProperty("right", "auto", "important");
      card.style.setProperty("bottom", "auto", "important");
      const focus = document.activeElement;
      if (card.contains(focus) && focus.matches(":focus-visible")) {
        focus.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }

    let mapperTutorialGeneration = 0;
    let mapperTutorialStartedInDrawer = false;
    let mapperTutorialMobileOpener = null;

    function updateMapperTutorialPractice(step) {
      const practice = document.getElementById("mapperTutorialPractice");
      const labels = {
        forecast: currentForecastScenario === "highEnd" ? "Try Likely" : "Try Worst Case",
        past: "Try Past",
        calendar: "Show Calendar",
        time: "Step Through Time",
        layers: "Toggle Road Names",
        crest: "Show Highest Crest",
        export: "Open Export Map"
      };
      practice.hidden = !step.practice;
      practice.textContent = labels[step.practice] || "";
      practice.removeAttribute("aria-disabled");
    }

    async function runMapperTutorialPractice() {
      const step = MAPPER_TUTORIAL_STEPS[mapperTutorialIndex];
      const practice = document.getElementById("mapperTutorialPractice");
      if (!step?.practice || practice.getAttribute("aria-disabled") === "true") return;
      const generation = mapperTutorialGeneration;
      const feedback = document.getElementById("mapperTutorialFeedback");
      const isCurrent = () => generation === mapperTutorialGeneration;
      practice.setAttribute("aria-disabled", "true");
      let message;
      try {
        switch (step.practice) {
          case "forecast":
            await switchForecastScenario(currentForecastScenario === "highEnd" ? "mean" : "highEnd");
            message = floodFrameState === "ready" ? `Showing ${getForecastScenarioLabel()}.` : "This forecast couldn’t load.";
            break;
          case "past":
          case "calendar":
            if (currentDataMode !== "observed" || !currentSeriesHours.length) await switchDataMode("observed");
            message = currentDataMode !== "observed" || !currentSeriesHours.length ? "Past data couldn’t load." : step.practice === "past"
              ? "Past is selected. The map now uses measured water levels."
              : "The date picker is in the highlighted Past panel.";
            break;
          case "time": {
            if (currentSeriesHours.length < 2) await switchDataMode("forecast");
            if (!isCurrent()) return;
            stopPlayback();
            cancelTimelineSelection();
            const previous = currentHourIndex;
            if (currentSeriesHours.length > 1) await renderHour(previous + (previous < currentSeriesHours.length - 1 ? 1 : -1));
            const time = document.getElementById("timeText").textContent;
            message = currentHourIndex !== previous && time ? `Map time changed to ${time.trim()}.` : "No other time is available for this map.";
            break;
          }
          case "layers": {
            const roads = document.getElementById("roadsToggle");
            const group = roads.closest(".layer-group");
            if (group) group.open = true;
            roads.click();
            message = roads.getAttribute("aria-checked") === "true" ? "Road names are on." : "Road names are off.";
            break;
          }
          case "crest": {
            const crest = topTideEvents[0];
            message = crest ? `Highest crest: ${crest.title}, ${formatStageForDisplay(crest.peakStage)}.` : "The crest rankings aren’t available yet.";
            break;
          }
          case "export":
            setMapperTutorialOpen(false);
            document.getElementById("openDownloadModalBtn").click();
            return;
        }
      } catch (_) {
        message = "That action couldn’t finish. Try it again or continue the tour.";
      }
      if (!isCurrent()) return;
      feedback.textContent = message;
      updateMapperTutorialPractice(step);
      if (step.practice === "calendar") {
        revealMapperTutorialTarget(step.target);
        getMapperTutorialTarget(step)?.scrollIntoView({ block: "center", inline: "nearest" });
      }
      positionMapperTutorial();
    }

    function renderMapperTutorialStep(opener) {
      const generation = ++mapperTutorialGeneration;
      const isCurrentStep = () => generation === mapperTutorialGeneration &&
        document.getElementById("mapperTutorial")?.hidden === false;
      const step = MAPPER_TUTORIAL_STEPS[mapperTutorialIndex];
      if (!step) return;
      const progress = (mapperTutorialIndex + 1) + " of " + MAPPER_TUTORIAL_STEPS.length;
      document.getElementById("mapperTutorialProgress").textContent = progress;
      const track = document.getElementById("mapperTutorialTrack");
      track.max = MAPPER_TUTORIAL_STEPS.length;
      track.value = mapperTutorialIndex + 1;
      document.getElementById("mapperTutorialTitle").textContent = step.title;
      document.getElementById("mapperTutorialBody").innerHTML = step.body;
      document.getElementById("mapperTutorialFeedback").textContent = "";
      const practiceHadFocus = document.activeElement === document.getElementById("mapperTutorialPractice");
      updateMapperTutorialPractice(step);
      document.getElementById("mapperTutorialAnnouncement").textContent = opener ? "" : progress + ". " + step.title;
      const back = document.getElementById("mapperTutorialBack");
      const next = document.getElementById("mapperTutorialNext");
      const backHadFocus = document.activeElement === back;
      back.disabled = mapperTutorialIndex === 0;
      next.textContent = mapperTutorialIndex === MAPPER_TUTORIAL_STEPS.length - 1 ? "Finish" : "Next";
      if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange", { detail: { opener } }));
      revealMapperTutorialTarget(step.target);
      const backBecameDisabled = backHadFocus && back.disabled;
      if (opener || backBecameDisabled || (practiceHadFocus && !step.practice) || document.activeElement === document.body) {
        next.focus({ preventScroll: !backBecameDisabled });
      }
      positionMapperTutorial();
      window.setTimeout(() => {
        if (!isCurrentStep()) return;
        const resolved = getMapperTutorialTarget(step);
        const mobileBlockByStep = { 1: "start", 3: "end", 6: "end", 7: "start" };
        const block = isCompactFloodmapperLayout() ? (mobileBlockByStep[mapperTutorialIndex] || "center") : "center";
        resolved?.scrollIntoView({ block, inline: "center", behavior: "auto" });
        window.setTimeout(() => { if (isCurrentStep()) positionMapperTutorial(); }, 80);
        window.setTimeout(() => { if (isCurrentStep()) positionMapperTutorial(); }, 320);
      }, 40);
    }

    function setMapperTutorialOpen(open, startIndex = 0, opener = document.getElementById("mapperTutorialBtn")) {
      const tutorial = document.getElementById("mapperTutorial");
      if (!tutorial || tutorial.hidden === !open) return;
      finishMapperTutorialGesture(false);
      const generation = ++mapperTutorialGeneration;
      if (open) {
        mapperTutorialMobileOpener = opener?.id === "mobileMapperTutorialBtn" ? opener : null;
        document.body.removeAttribute("data-tour-attention");
        mapperTutorialStartedInDrawer = isCompactFloodmapperLayout() &&
          document.body.classList.contains("mobile-controls-open");
      } else if (isCompactFloodmapperLayout()) {
        setMobileControlsOpen(mapperTutorialStartedInDrawer);
        if (mapperTutorialStartedInDrawer) {
          document.dispatchEvent(new CustomEvent("nww:reveal-control", { detail: "#mapperTutorialBtn" }));
        }
      }
      tutorial.hidden = !open;
      tutorial.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.classList.toggle("tutorial-active", open);
      if (open) {
        mapperTutorialIndex = Math.max(0, Math.min(startIndex, MAPPER_TUTORIAL_STEPS.length - 1));
        renderMapperTutorialStep(opener);
        let resizePending = false;
        const handleResize = () => {
          if (resizePending) return;
          resizePending = true;
          requestAnimationFrame(() => requestAnimationFrame(() => {
            resizePending = false;
            if (tutorial.hidden || mapperTutorialResizeHandler !== handleResize) return;
            const step = MAPPER_TUTORIAL_STEPS[mapperTutorialIndex];
            revealMapperTutorialTarget(step.target);
            getMapperTutorialTarget(step)?.scrollIntoView({ block: "center", inline: "nearest" });
            positionMapperTutorial();
          }));
        };
        mapperTutorialResizeHandler = handleResize;
        window.addEventListener("resize", handleResize);
      } else {
        window.removeEventListener("resize", mapperTutorialResizeHandler);
        mapperTutorialResizeHandler = null;
        document.dispatchEvent(new CustomEvent("nww:modalchange"));
        const mobileOpener = mapperTutorialMobileOpener;
        mapperTutorialMobileOpener = null;
        if (isCompactFloodmapperLayout() || mobileOpener) {
          requestAnimationFrame(() => requestAnimationFrame(() => {
            if (generation !== mapperTutorialGeneration) return;
            const active = document.activeElement;
            // Browsers can report focus on the hidden tour until the next render.
            if (!mapperTutorialStartedInDrawer &&
                (active === document.body || active === opener || active === mobileOpener || tutorial.contains(active))) {
              let fallback = opener;
              if (isCompactFloodmapperLayout()) {
                fallback = mobileOpener?.getClientRects().length ? mobileOpener : document.getElementById("mobileControlsToggle");
              }
              if (!fallback?.closest("[inert]")) fallback?.focus({ preventScroll: true });
            } else if (active === opener) {
              opener.scrollIntoView({ block: "nearest", inline: "nearest" });
            }
          }));
        }
      }
    }

    function wireMapperTutorial() {
      document.addEventListener("pointerdown", event => {
        if (document.getElementById("mapperTutorial")?.hidden !== false ||
            !document.getElementById("mapperTutorialCard")?.contains(event.target)) return;
        clearTimeout(mapperTutorialGestureTimer);
        mapperTutorialGestureTimer = null;
        mapperTutorialGesturePointers.add(event.pointerId);
        mapperTutorialGestureSettling = true;
      }, true);
      document.addEventListener("pointerup", event => {
        if (!mapperTutorialGesturePointers.delete(event.pointerId) || mapperTutorialGesturePointers.size) return;
        // A compatibility click may follow pointerup in a later browser task.
        mapperTutorialGestureTimer = setTimeout(finishMapperTutorialGesture, 500);
      }, true);
      document.addEventListener("click", () => {
        if (!mapperTutorialGestureSettling || mapperTutorialGesturePointers.size) return;
        clearTimeout(mapperTutorialGestureTimer);
        mapperTutorialGestureTimer = setTimeout(finishMapperTutorialGesture, 0);
      }, true);
      document.addEventListener("pointercancel", event => {
        if (mapperTutorialGesturePointers.delete(event.pointerId) && !mapperTutorialGesturePointers.size) {
          finishMapperTutorialGesture();
        }
      }, true);
      window.addEventListener("blur", () => finishMapperTutorialGesture());
      for (const id of ["mapperTutorialBtn", "mobileMapperTutorialBtn"]) {
        document.getElementById(id)?.addEventListener("click", event => setMapperTutorialOpen(true, 0, event.currentTarget));
      }
      const loader = document.getElementById("nwSiteLoader");
      const highlight = () => {
        if (loader && !loader.hidden) return;
        observer?.disconnect();
        document.body.dataset.tourAttention = "true";
        setTimeout(() => document.body.removeAttribute("data-tour-attention"), 5000);
      };
      const observer = loader && !loader.hidden ? new MutationObserver(highlight) : null;
      if (observer) observer.observe(loader, { attributes: true, attributeFilter: ["hidden"] });
      else highlight();
      document.getElementById("mapperTutorialClose")?.addEventListener("click", () => setMapperTutorialOpen(false));
      document.getElementById("mapperTutorialPractice")?.addEventListener("click", runMapperTutorialPractice);
      document.getElementById("mapperTutorialBack")?.addEventListener("click", () => {
        if (mapperTutorialIndex > 0) {
          mapperTutorialIndex -= 1;
          renderMapperTutorialStep();
        }
      });
      document.getElementById("mapperTutorialNext")?.addEventListener("click", () => {
        if (mapperTutorialIndex >= MAPPER_TUTORIAL_STEPS.length - 1) setMapperTutorialOpen(false);
        else {
          mapperTutorialIndex += 1;
          renderMapperTutorialStep();
        }
      });
      document.getElementById("mapperTutorial")?.addEventListener("keydown", event => {
        if (event.defaultPrevented || !["Escape", "ArrowRight", "ArrowLeft"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") setMapperTutorialOpen(false);
        else document.getElementById(event.key === "ArrowRight" ? "mapperTutorialNext" : "mapperTutorialBack")?.click();
      });
    }

    function wireEvents() {
      floodmapperLayoutMedia.addEventListener("change", () => {
        syncMobileControlsLayout();
        syncLeftPanelLayout();
        renderTimelineMeta();
        positionTimelineBubble();
      });
      document.getElementById("topBannerCloseBtn")?.addEventListener("click", clearTopBanner);
      document.getElementById("toastCloseBtn")?.addEventListener("click", () => toast(""));
      document.getElementById("exportProgressCloseBtn")?.addEventListener("click", cancelCurrentExport);

      const timeSlider = document.getElementById("hourSlider");
      timeSlider.addEventListener("input", event => {
        stopPlayback();
        queueTimelineSelection(Number(event.target.value));
      });
      timeSlider.addEventListener("change", event => queueTimelineSelection(Number(event.target.value), true));
      timeSlider.addEventListener("keydown", event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        // Step continuously across midnight even though the phone rail shows one day.
        event.preventDefault();
        stepTimeline(event.key === "ArrowLeft" ? -1 : 1);
      });
      document.getElementById("timelineStepBack")?.addEventListener("click", () => stepTimeline(-1));
      document.getElementById("timelineStepForward")?.addEventListener("click", () => stepTimeline(1));

      document.getElementById("intervalHourBtn")?.addEventListener("click", () => {
        setTimelineIntervalMinutes(60).catch(err => toast(err.message));
      });

      document.getElementById("intervalQuarterBtn")?.addEventListener("click", () => {
        setTimelineIntervalMinutes(15).catch(err => toast(err.message));
      });

      document.getElementById("intervalDailyBtn")?.addEventListener("click", () => {
        setTimelineIntervalMinutes(1440).catch(err => toast(err.message));
      });

      document.getElementById("opacitySlider").addEventListener("input", e => {
        overlayOpacity = Number(e.target.value) / 100;
        setOpacityText();
        applyOverlayOpacity();
      });

      document.getElementById("datumNavd88Btn").addEventListener("click", () => {
        if (currentDatum === "navd88") return;
        currentDatum = "navd88";
        refreshCurrentDisplayText();
      });

      document.getElementById("datumMllwBtn").addEventListener("click", () => {
        if (currentDatum === "mllw") return;
        currentDatum = "mllw";
        refreshCurrentDisplayText();
      });

      document.getElementById("forecastDataBtn").addEventListener("click", () => {
        switchDataMode("forecast").catch(err => toast(err.message));
      });

      document.getElementById("observedDataBtn").addEventListener("click", () => {
        switchDataMode("observed").catch(err => toast(err.message));
      });

      document.getElementById("returnIntervalDataBtn")?.addEventListener("click", () => {
        switchDataMode("return-interval").catch(err => toast(err.message));
      });

      document.getElementById("forecastLowBtn").addEventListener("click", () => {
        switchForecastScenario("lowEnd").catch(err => toast(err.message));
      });

      document.getElementById("forecastMeanBtn").addEventListener("click", () => {
        switchForecastScenario("mean").catch(err => toast(err.message));
      });

      document.getElementById("forecastHighBtn").addEventListener("click", () => {
        switchForecastScenario("highEnd").catch(err => toast(err.message));
      });

      document.querySelectorAll("[data-return-years]").forEach(button => {
        button.addEventListener("click", () => {
          switchReturnInterval(Number(button.dataset.returnYears)).catch(err => toast(err.message));
        });
      });

      document.getElementById("depthModeBtn").addEventListener("click", () => {
        switchOverlayMode("depth").catch(err => toast(err.message));
      });

      document.getElementById("dynamicModeBtn").addEventListener("click", () => {
        switchOverlayMode("dynamic").catch(err => toast(err.message));
      });

      const playButton = document.getElementById("playBtn");
      if (playButton) {
        playButton.disabled = false;
        playButton.removeAttribute("title");
        playButton.style.pointerEvents = "auto";
        updatePlayPauseButton();

        const isInsidePlayButton = event => {
          if (!event || typeof event.clientX !== "number" || typeof event.clientY !== "number") return false;
          const rect = playButton.getBoundingClientRect();
          if (!rect.width || !rect.height) return false;

          const pad = 12;
          const x = event.clientX;
          const y = event.clientY;
          return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
        };

        const activatePlay = event => {
          if (playButton.disabled || (event && typeof event.button === "number" && event.button !== 0)) return;
          if (event) {
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
          }


          playButton.classList.add("just-pressed");
          window.setTimeout(() => playButton.classList.remove("just-pressed"), 160);
          togglePlayback(event);
        };

        // Native click covers completed mouse/touch gestures and Enter/Space.
        // Activating on pointerdown as well toggles twice after a longer press.
        playButton.addEventListener("click", activatePlay, { capture:true });
        document.addEventListener("click", event => {
          if (playButton.contains(event.target)) return;
          // The enlarged hit area must not intercept dialogs or other buttons.
          if (!event.target?.closest?.("#timelineDock") || event.target.closest("button, input, select, a")) return;
          if (isInsidePlayButton(event)) activatePlay(event);
        }, { capture:true });
      }
      const stopBtn = document.getElementById("stopBtn");
      if (stopBtn) stopBtn.addEventListener("click", stopPlayback);
      document.getElementById("timelineSpeedBtn")?.addEventListener("click", togglePlaybackSpeed);

      const reloadBtn = document.getElementById("reloadBtn");
      if (reloadBtn) {
        reloadBtn.addEventListener("click", () => {
          reloadAll().catch(err => toast(err.message));
        });
      }

      document.getElementById("prevMonthBtn").addEventListener("click", () => {
        const idx = observedMonthKeys.indexOf(currentMonthKey);
        if (idx > 0) {
          currentMonthKey = observedMonthKeys[idx - 1];
          renderCalendar().catch(err => toast(err.message));
        }
      });

      document.getElementById("nextMonthBtn").addEventListener("click", () => {
        const idx = observedMonthKeys.indexOf(currentMonthKey);
        if (idx >= 0 && idx < observedMonthKeys.length - 1) {
          currentMonthKey = observedMonthKeys[idx + 1];
          renderCalendar().catch(err => toast(err.message));
        }
      });

      document.getElementById("dataSourceHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showInfoModal("dataSource", e.currentTarget);
      });
      document.getElementById("forecastTypeHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showInfoModal("forecastType", e.currentTarget);
      });
      document.getElementById("returnIntervalHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showInfoModal("returnIntervals", e.currentTarget);
      });
      document.getElementById("overlayHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showInfoModal("overlay", e.currentTarget);
      });
      for (const button of document.querySelectorAll("[data-layer-help]")) {
        button.addEventListener("click", event => {
          event.stopPropagation();
          showInfoModal(button.dataset.layerHelp, button);
        });
      }
      document.getElementById("timelineDetailHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showInfoModal("timelineDetail", e.currentTarget);
      });
      document.getElementById("legendHelpBtn")?.addEventListener("click", e => {
        e.stopPropagation();
        showLegendInfoModal(e.currentTarget);
      });
      document.getElementById("infoModalCloseBtn")?.addEventListener("click", () => setInfoModalOpen(false));
      document.getElementById("infoModal")?.addEventListener("click", e => {
        if (e.target === e.currentTarget) setInfoModalOpen(false);
      });

      document.getElementById("datumHelpBtn").addEventListener("click", e => {
        e.stopPropagation();
        setDatumHelpOpen(true);
      });

      document.getElementById("datumModalCloseBtn").addEventListener("click", () => {
        setDatumHelpOpen(false);
      });

      document.getElementById("datumModal").addEventListener("click", e => {
        if (e.target === e.currentTarget) {
          setDatumHelpOpen(false);
        }
      });

      document.getElementById("openDownloadModalBtn").addEventListener("click", event => {
        setDownloadModalOpen(true, { opener: event.currentTarget });
        window.setTimeout(warmExportLibraries, 0);
      });

      document.getElementById("downloadModalCloseBtn").addEventListener("click", () => {
        setDownloadModalOpen(false);
      });

      document.getElementById("downloadResetBtn")?.addEventListener("click", resetExportPanelToDefaults);

      document.getElementById("exportOrderModalCloseBtn")?.addEventListener("click", closeExportDateOrderPopup);
      document.getElementById("exportOrderModalOkBtn")?.addEventListener("click", closeExportDateOrderPopup);
      document.getElementById("exportOrderModal")?.addEventListener("click", e => {
        if (e.target === e.currentTarget) closeExportDateOrderPopup();
      });

      const stopPlaybackFromPrompt = () => {
        stopPlayback();
      };
      document.getElementById("playbackStillThereCloseBtn")?.addEventListener("click", stopPlaybackFromPrompt);
      document.getElementById("playbackStillThereStopBtn")?.addEventListener("click", stopPlaybackFromPrompt);
      document.getElementById("playbackStillThereContinueBtn")?.addEventListener("click", continuePlaybackAfterDayConfirmation);
      document.getElementById("playbackStillThereModal")?.addEventListener("click", event => {
        if (event.target === event.currentTarget) stopPlaybackFromPrompt();
      });

      document.getElementById("downloadModal").addEventListener("click", e => {
        if (e.target === e.currentTarget) {
          setDownloadModalOpen(false);
        }
      });

      document.addEventListener("keydown", e => {
        if (e.key === "Escape") {
          const rangeWarning = document.getElementById("exportOrderModal");
          if (rangeWarning && !rangeWarning.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeExportDateOrderPopup();
            return;
          }
          const topTides = document.getElementById("topTidesModal");
          if (topTides && !topTides.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            setTopTidesModalOpen(false);
            return;
          }
          const help = e.target?.closest?.("#infoModal, #datumModal");
          if (help && !help.hidden) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (help.id === "infoModal") setInfoModalOpen(false);
            else setDatumHelpOpen(false);
            return;
          }
          const calendarHelp = document.getElementById("observedCalendarHelp");
          if (e.target?.closest?.("#observedCalendarModal") && calendarHelp && !calendarHelp.hidden) {
            e.preventDefault();
            setObservedCalendarHelpOpen(false);
            document.getElementById("observedCalendarHelpBtn").focus();
            return;
          }
          setDatumHelpOpen(false);
          setInfoModalOpen(false);
          setDownloadModalOpen(false);
          if (!document.getElementById("calendarPopover")?.classList.contains("open")) setObservedCalendarOpen(false);
          setCalendarPopoverOpen(false);
          closeExportDateOrderPopup();
          if (playbackPausedForConfirmation) stopPlayback();
          setPlaybackStillThereOpen(false);
          if (exportInProgress && isExportProgressOpen()) cancelCurrentExport();
          else setExportProgressVisible(false);
          toast("");
        }
      });

      document.getElementById("prevDayBtn").addEventListener("click", () => {
        const date = getNeighborObservedDate(selectedObservedDate, -1);
        if (date) loadObservedDay(date).catch(err => toast(err.message));
      });

      document.getElementById("nextDayBtn").addEventListener("click", () => {
        const date = getNeighborObservedDate(selectedObservedDate, 1);
        if (date) loadObservedDay(date).catch(err => toast(err.message));
      });

      document.getElementById("observedCalendarOpenBtn").addEventListener("click", () => setObservedCalendarOpen(true));
      document.getElementById("observedCalendarCloseBtn").addEventListener("click", () => setObservedCalendarOpen(false));
      document.getElementById("observedCalendarHelpBtn").addEventListener("click", event => {
        setObservedCalendarHelpOpen(event.currentTarget.getAttribute("aria-expanded") !== "true");
      });
      document.getElementById("observedCalendarModal").addEventListener("click", event => {
        if (event.target === event.currentTarget) setObservedCalendarOpen(false);
      });

      document.getElementById("calendarTitleBtn").addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const popover = ensureCalendarPopoverIsBodyChild();
        const open = !(popover && popover.classList.contains("open"));
        setCalendarPopoverOpen(open, event.currentTarget);
      });

      document.getElementById("calendarPopoverCloseBtn")?.addEventListener("click", () => setCalendarPopoverOpen(false));

      document.getElementById("calendarGoBtn").addEventListener("click", () => {
        goToCalendarSelection().catch(err => toast(err.message));
      });

      const calendarMonthMessage = document.getElementById("calendarMonthMessage");
      document.getElementById("calendarPopover").addEventListener("change", () => {
        calendarMonthMessage.hidden = true;
      });
      document.getElementById("calendarPopover").addEventListener("click", e => {
        e.stopPropagation();
      });

      document.addEventListener("click", e => {
        const popover = document.getElementById("calendarPopover");
        const titleBtn = document.getElementById("calendarTitleBtn");
        if (!popover || !popover.classList.contains("open")) return;
        if (popover.contains(e.target) || titleBtn?.contains(e.target)) return;
        setCalendarPopoverOpen(false);
      });

      const observedDateInput = document.getElementById("observedDateInput");
      if (observedDateInput) {
        observedDateInput.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            submitTypedObservedDate().catch(err => toast(err.message));
          }
          if (e.key === "Escape") {
            observedDateInput.value = selectedObservedDate ? formatSelectedObservedDate(selectedObservedDate) : "";
            observedDateInput.blur();
          }
        });
        observedDateInput.addEventListener("blur", () => {
          const typed = observedDateInput.value.trim();
          const currentDisplay = selectedObservedDate ? formatSelectedObservedDate(selectedObservedDate) : "";
          if (!typed || typed === currentDisplay) {
            observedDateInput.value = currentDisplay;
            return;
          }
          submitTypedObservedDate().catch(err => toast(err.message));
        });
        observedDateInput.addEventListener("focus", () => observedDateInput.select());
      }

      document.querySelectorAll("#downloadScopeControl button[data-scope]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadScopeSelect");
          if (!input) return;
          input.value = btn.dataset.scope || "current";
          document.querySelectorAll("#downloadScopeControl button[data-scope]").forEach(other => other.classList.toggle("active", other === btn));
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          syncDownloadRangeInputs(true);
          updateDownloadSummary();
        });
      });

      document.getElementById("downloadScopeSelect").addEventListener("change", () => {
        if (!exportInProgress) setDownloadStatus("", false);
        updateExportSegmentedUI();
        syncDownloadRangeInputs(true);
        updateDownloadSummary();
      });

      document.querySelectorAll("#downloadFormatControl button[data-format]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadFormatSelect");
          if (!input) return;
          const previousFormat = getDownloadFormatValue();
          input.value = btn.dataset.format || "gif";
          if (input.value !== previousFormat && input.value === "png") {
            const endEl = document.getElementById("downloadEndInput");
            if (endEl) delete endEl.dataset.userEdited;
          }
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          scheduleExportTimePickerRender(true);
          updateDownloadSummary();
        });
      });

      document.querySelectorAll("#downloadIntervalControl button[data-export-interval]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadIntervalSelect");
          if (!input) return;
          input.value = btn.dataset.exportInterval || "hourly";
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          scheduleExportTimePickerRender(true);
          updateDownloadSummary();
        });
      });

      document.getElementById("downloadIntervalSelect")?.addEventListener("change", () => {
        if (!exportInProgress) setDownloadStatus("", false);
        updateExportSegmentedUI();
        scheduleExportTimePickerRender(true);
        updateDownloadSummary();
      });

      document.querySelectorAll("#downloadAspectControl button[data-aspect]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadAspectSelect");
          if (!input) return;
          input.value = btn.dataset.aspect || "viewport";
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          updateDownloadSummary();
        });
      });

      document.getElementById("downloadAspectSelect")?.addEventListener("change", () => {
        if (!exportInProgress) setDownloadStatus("", false);
        updateExportSegmentedUI();
        updateDownloadSummary();
      });

document.querySelectorAll("#downloadExtentControl button[data-extent]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadExtentSelect");
          if (!input) return;
          input.value = btn.dataset.extent || "current";
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          updateDownloadSummary();
        });
      });

      document.getElementById("downloadExtentSelect")?.addEventListener("change", () => {
        if (!exportInProgress) setDownloadStatus("", false);
        updateExportSegmentedUI();
        updateDownloadSummary();
      });

      document.getElementById("adjustExportViewBtn")?.addEventListener("click", event => {
        event.preventDefault();
        const extentInput = document.getElementById("downloadExtentSelect");
        if (extentInput) extentInput.value = "current";
        updateExportSegmentedUI();
        setDownloadModalOpen(false);
        toast("Zoom or pan the map to the area you want, then reopen Export and keep Current View selected.");
      });

      document.querySelectorAll("#downloadSpeedControl button[data-speed]").forEach(btn => {
        btn.addEventListener("click", event => {
          event.preventDefault();
          const input = document.getElementById("downloadSpeedSelect");
          if (!input) return;
          input.value = btn.dataset.speed || "normal";
          if (!exportInProgress) setDownloadStatus("", false);
          updateExportSegmentedUI();
          updateDownloadSummary();
        });
      });

      document.getElementById("downloadSpeedSelect")?.addEventListener("change", () => {
        if (!exportInProgress) setDownloadStatus("", false);
        updateExportSegmentedUI();
        updateDownloadSummary();
      });

      ["start", "end"].forEach(prefix => {
        const cap = prefix === "end" ? "End" : "Start";
        const elements = getExportDateEditorElements(prefix);
        if (!elements.canonical || !elements.dateText || !elements.timeSelect) return;
        const refresh = () => {
          if (!exportInProgress) setDownloadStatus("", false);
          scheduleExportTimePickerRender(true);
          updateDownloadSummary();
        };
        normalizeExportDateMask(elements.dateText);
        elements.dateText.addEventListener("focus", () => {
          normalizeExportDateMask(elements.dateText);
          const firstOpen = elements.dateText.value.search(/[MDY]/);
          setExportDateMaskCaret(elements.dateText, firstOpen >= 0 ? firstOpen : 0);
        });
        elements.dateText.addEventListener("click", () => {
          const start = elements.dateText.selectionStart == null ? 0 : elements.dateText.selectionStart;
          setExportDateMaskCaret(elements.dateText, start);
        });
        elements.dateText.addEventListener("beforeinput", event => {
          const type = String(event.inputType || "");
          if (type.startsWith("insert")) {
            const text = event.data || (event.dataTransfer ? event.dataTransfer.getData("text") : "");
            if (text && /\d/.test(text)) {
              event.preventDefault();
              insertExportDateMaskDigits(elements.dateText, text);
            } else if (type !== "insertCompositionText") {
              event.preventDefault();
            }
          } else if (type === "deleteContentBackward" || type === "deleteWordBackward" || type === "deleteSoftLineBackward") {
            event.preventDefault();
            deleteExportDateMaskDigits(elements.dateText, true);
          } else if (type.startsWith("delete")) {
            event.preventDefault();
            deleteExportDateMaskDigits(elements.dateText, false);
          }
          elements.canonical.dataset.userEdited = "1";
          elements.dateText.classList.remove("is-invalid");
          elements.dateText.removeAttribute("aria-invalid");
          if (!exportInProgress) setDownloadStatus("", false);
        });
        elements.dateText.addEventListener("paste", event => {
          event.preventDefault();
          insertExportDateMaskDigits(elements.dateText, event.clipboardData?.getData("text") || "");
          elements.canonical.dataset.userEdited = "1";
        });
        elements.dateText.addEventListener("input", () => {
          normalizeExportDateMask(elements.dateText);
          elements.canonical.dataset.userEdited = "1";
          elements.dateText.classList.remove("is-invalid");
          elements.dateText.removeAttribute("aria-invalid");
          if (!exportInProgress) setDownloadStatus("", false);
        });
        elements.dateText.addEventListener("keydown", event => {
          if (event.key === "Enter") {
            event.preventDefault();
            elements.dateText.blur();
          } else if (event.key === "Backspace") {
            event.preventDefault();
            deleteExportDateMaskDigits(elements.dateText, true);
          } else if (event.key === "Delete") {
            event.preventDefault();
            deleteExportDateMaskDigits(elements.dateText, false);
          } else if (event.key === "Home") {
            event.preventDefault();
            setExportDateMaskCaret(elements.dateText, 0);
          } else if (event.key === "End") {
            event.preventDefault();
            setExportDateMaskCaret(elements.dateText, EXPORT_DATE_MASK.length);
          }
        });
        elements.dateText.addEventListener("blur", () => {
          if (commitExportDateTimeEditor(prefix, { markEdited: true, showError: true, normalize: true })) {
            refresh();
          } else {
            updateDownloadSummary();
          }
        });
        elements.timeSelect.addEventListener("change", () => {
          if (commitExportDateTimeEditor(prefix, { markEdited: true, showError: true, normalize: true })) refresh();
        });
        const calendarButton = document.getElementById(`download${cap}CalendarBtn`);
        calendarButton?.addEventListener("click", event => {
          event.preventDefault();
          openExportDatePicker(prefix);
        });
        if (elements.datePicker) {
          const applyPickerValue = () => {
            const match = String(elements.datePicker.value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (!match) return;
            elements.dateText.value = `${match[2]}/${match[3]}/${match[1]}`;
            if (commitExportDateTimeEditor(prefix, { markEdited: true, showError: true, normalize: true })) refresh();
          };
          elements.datePicker.addEventListener("input", applyPickerValue);
          elements.datePicker.addEventListener("change", applyPickerValue);
        }
      });
      document.getElementById("downloadBtn").addEventListener("click", () => {
        downloadCurrentSelection().catch(err => {
          const format = getDownloadFormatValue();
          const friendlyMessage = getFriendlyExportError(err, format);
          console.error(err);
          toast(friendlyMessage);
          setDownloadStatus(friendlyMessage, true);
        });
      });

      document.getElementById("timelineDock").addEventListener("wheel", e => {
        if (currentDataMode !== "observed" || !currentSeriesHours.length) return;
        if (e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        e.preventDefault();
        stopPlayback();
        stepSeriesBy(e.deltaY > 0 ? 1 : -1).catch(err => toast(err.message));
      }, { passive: false });

      document.addEventListener("keydown", e => {
        if (e.defaultPrevented) return;
        if (currentDataMode !== "observed" || !currentSeriesHours.length) return;
        if (e.target?.closest?.('dialog, [role="dialog"], #calendarPopover, #mapperTutorial')) return;
        const tag = String(document.activeElement?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "select" || tag === "textarea") return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          stopPlayback();
          stepSeriesBy(1).catch(err => toast(err.message));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          stopPlayback();
          stepSeriesBy(-1).catch(err => toast(err.message));
        } else if (e.key === "Escape") {
          setDatumHelpOpen(false);
          setInfoModalOpen(false);
        }
      });

      const topTidesModal = document.getElementById("topTidesModal");
      document.getElementById("topTidesModalCloseBtn")?.addEventListener("click", () => setTopTidesModalOpen(false));
      topTidesModal?.addEventListener("click", e => {
        if (e.target === e.currentTarget) setTopTidesModalOpen(false);
      });
      wireLayerToggles();
      wireMapperTutorial();
    }

    async function main() {
      document.body.dataset.initialFloodFrame = "loading";
      document.body.dataset.deferredMapLayers = "waiting";
      ensureMap();
      const boundaryReady = loadMunicipalBoundary().catch(() => {});
      setOpacityText();
      updateDatumUI();
      updateObservedResolutionUI();
      updateModeButtons();
      updateDataModeButtons();
      setDatumHelpOpen(false);
      setInfoModalOpen(false);
      setDownloadModalOpen(false);
      wireEvents();
      wireTownAddressLookup();
      wireFloodHistoryPane();
      ensureCalendarPopoverIsBodyChild();
      wireMobileControlShell();
      updateRoadLayerAppearance();
      updateExportSegmentedUI();
      syncDownloadRangeInputs(true);
      updateDownloadSummary();
      scheduleMapTitleFit();
      if (typeof ResizeObserver === "function") {
        const titleBadge = document.getElementById("mapTitleBadge");
        if (titleBadge) {
          const mobileTour = document.getElementById("mobileMapperTutorialBtn");
          const titleModeObserver = new ResizeObserver(() => {
            positionMapClickModeControl();
            mobileTour?.style.setProperty("--nww-tour-title-height", `${Math.ceil(titleBadge.getBoundingClientRect().height)}px`);
          });
          titleModeObserver.observe(titleBadge);
        }
      }
      window.addEventListener('resize', () => {
        if (map) {
          map.invalidateSize();
          updateColorBasemapClip();
        }
        syncMobileControlsLayout();
        syncLeftPanelLayout();
        positionTimelineBubble();
        fitSnapshotTimeText();
        scheduleMapTitleFit();
        positionMapClickModeControl();
      });
      requestAnimationFrame(() => {
        if (map) {
          map.invalidateSize();
          updateColorBasemapClip();
        }
        syncMobileControlsLayout();
        syncLeftPanelLayout();
        positionTimelineBubble();
        fitSnapshotTimeText();
        scheduleMapTitleFit();
      });
      startNwsAlertRefresh();
      await Promise.all([reloadAll(), boundaryReady]);
    }

    function applyMobileObservedOrdering() {
      const leftPanel = document.getElementById("leftPanel");
      if (!leftPanel || !document.body.classList.contains("mobile-optimized")) return;
      const afterDataSource = document.querySelector(".data-source-card");
      const order = [
        document.getElementById("forecastScenarioCard"),
        document.getElementById("calendarCard"),
        document.getElementById("returnIntervalCard"),
        document.querySelector(".overlay-card"),
        document.querySelector(".datum-card"),
        document.querySelector(".opacity-card"),
        document.querySelector(".mobile-top-tides-card"),
        document.querySelector(".snapshot-card")
      ].filter(Boolean);
      let anchor = afterDataSource;
      order.forEach(node => {
        if (node.parentNode === leftPanel) {
          const next = anchor ? anchor.nextSibling : leftPanel.firstChild;
          // Do not detach an already ordered card during a pointer gesture.
          if (node !== next) leftPanel.insertBefore(node, next);
          anchor = node;
        }
      });
      const mobileRailMount = document.getElementById("mobileRailMount");
      if (mobileRailMount) {
        const exportCard = mobileRailMount.querySelector(".download-launch-card, .download-card");
        const addressCard = mobileRailMount.querySelector("#townAddressCard, .town-address-card");
        if (exportCard && addressCard && addressCard.nextElementSibling !== exportCard) {
          mobileRailMount.insertBefore(addressCard, exportCard);
        }
      }
    }

    const _shorelyOriginalSetMobileControlsOpen = setMobileControlsOpen;
    setMobileControlsOpen = function(isOpen) {
      _shorelyOriginalSetMobileControlsOpen(isOpen);
      window.setTimeout(applyMobileObservedOrdering, 0);
      window.setTimeout(applyMobileObservedOrdering, 120);
    };

    const _shorelyOriginalSyncMobileControlsLayout = syncMobileControlsLayout;
    syncMobileControlsLayout = function() {
      _shorelyOriginalSyncMobileControlsLayout();
      applyMobileObservedOrdering();
    };

    const _shorelyOriginalSwitchDataMode = switchDataMode;
    switchDataMode = async function(mode) {
      const result = await _shorelyOriginalSwitchDataMode(mode);
      applyMobileObservedOrdering();
      return result;
    };
