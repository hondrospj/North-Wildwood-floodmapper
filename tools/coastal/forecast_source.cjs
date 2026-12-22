async function loadTownRelease(config, fetcher) {
  const { offset, name } = {offset:-config.datums.navd88OffsetFromMllwFt, name:config.site.gaugeName};
  const hour = 60 * 60 * 1000;
  const base = "https://hondrospj.github.io/North-Wildwood-floodmapper/data/v41/";
  const sourceType = "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS";
  const suffix = `?v=${Date.now()}`;
  const [manifest, response] = await Promise.all([
    fetcher(base + "latest.json" + suffix, {signal:AbortSignal.timeout(6000)}).then(r=>{if (!r.ok) throw Error("Unavailable V41 manifest"); return r.json();}),
    fetcher(base + "latest.csv" + suffix, {cache: "no-store", signal: AbortSignal.timeout(6000)})
  ]);
  const map = manifest?.mapForecast;
  const issue = Date.parse(manifest?.issue_utc);
  const issued = Date.parse(map?.issuedUtc);
  const now = Date.now();
  const horizon = new Date(issue).getUTCHours() % 12 === 0 ? 360 : 144;
  const file = manifest?.files?.["latest.csv"];
  if (!response.ok || manifest?.status !== "passed" || manifest.experimental !== true ||
      manifest.weather_paths !== 103 || manifest.forecast_hours !== horizon ||
      map?.sourceType !== sourceType || map.stationId !== "8535581" || map.usgsGaugeId !== "01411360" ||
      map.mapDatum !== "NAVD88" || map.sourceDatum !== "MLLW" ||
      Object.hasOwn(map, "issued_crest_hold") || Date.parse(map.sourceCycleUtc) !== issue ||
      !Number.isFinite(issue) || issue % (6 * hour) || issue > now || now - issue > 24 * hour ||
      !Number.isFinite(issued) || issued < issue || issued > now + 5 * 60000 ||
      !/^[0-9a-f]{64}$/.test(file?.sha256) || map.sourceCsvSha256 !== file.sha256) {
    throw new Error("No current Stone Harbor V41 forecast");
  }
  const bytes = await response.arrayBuffer();
  const checksum = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(checksum), byte => byte.toString(16).padStart(2, "0")).join("");
  if (bytes.byteLength !== file.bytes || hex !== file.sha256) throw new Error("V41 release files do not match");
  const [header, ...rows] = new TextDecoder().decode(bytes).trim().split(/\r?\n/);
  const columns = header.split(",");
  const wanted = ["issue_utc", "valid_time_utc", "lead_hours", "weighted_mean_ft_NAVD88",
                  "weighted_p10_ft_NAVD88", "weighted_p90_ft_NAVD88"];
  const indexes = wanted.map(key => columns.indexOf(key));
  if (indexes.includes(-1) || new Set(columns).size !== columns.length || rows.length !== horizon) {
    throw new Error("Invalid Stone Harbor forecast columns or horizon");
  }
  const start = Math.max(issue + hour, Math.ceil(now / hour) * hour);
  const end = start + FORECAST_HOURS * hour;
  const scenarios = {
    mean: {label: "Mean", percentile: "Ensemble mean", product: "mean", hours: []},
    lowEnd: {label: "Low End", percentile: "10th percentile", product: "p10", hours: []},
    highEnd: {label: "High End", percentile: "90th percentile", product: "p90", hours: []}
  };
  rows.forEach((row, index) => {
    const cells = row.split(",");
    const [run, stamp, lead, mean, low, high] = indexes.map(position => cells[position]);
    const time = Date.parse(stamp?.replace(" ", "T"));
    const levels = [mean, low, high].map(Number);
    if (cells.length !== columns.length || Date.parse(run) !== issue ||
        time !== issue + (index + 1) * hour || Number(lead) !== index + 1 ||
        ![mean, low, high].every(value => value?.trim()) ||
        !levels.every(level => Number.isFinite(level) && Math.abs(level) < 50) || levels[1] > levels[2]) {
      throw new Error("Invalid Stone Harbor forecast hour");
    }
    if (time < start || time > end) return;
    Object.entries(scenarios).forEach(([scenario, settings], slot) => {
      const navd88StageFt = levels[slot];
      const mllwStageFt = Number((navd88StageFt + offset).toFixed(8));
      const target = settings.hours;
      target.push({timeUtc: new Date(time).toISOString(), scenario, navd88StageFt,
                           mllwStageFt, twlMllwFt: mllwStageFt});
    });
  });
  if (scenarios.mean.hours.length !== FORECAST_HOURS + 1) throw new Error("V41 coverage is shorter than 84 hours");
  return {
    schema: "shorelysafe-v41-town-map-forecast-v1",
    sourceType, sourceUrl: base + "latest.csv", experimental: true, sourceDatum: "MLLW", mapDatum: "NAVD88",
    gaugeName: name, stationId: "8535581", usgsGaugeId: "01411360", navd88OffsetFromMllwFt: -offset,
    sourceCsvSha256: hex, weatherPaths: manifest.weather_paths,
    sourceCycleUtc: map.sourceCycleUtc, petssCycleUtc: map.sourceCycleUtc, issuedUtc: map.issuedUtc,
    forecastStartUtc: new Date(start).toISOString(), forecastEndUtc: new Date(end).toISOString(),
    scenarioForecasts: scenarios, hours: scenarios.mean.hours
  };
}

const FORECAST_HOURS = 84;
const HOUR_MS = 3600000;

function validateForecastWindow(forecast) {
  const start = Date.parse(forecast.forecastStartUtc);
  const end = Date.parse(forecast.forecastEndUtc);
  if (!Number.isFinite(start) || end !== start + FORECAST_HOURS * HOUR_MS)
    throw Error("Highlands requires an 84-hour forecast before replacing the published cycle.");
  for (const name of ["mean", "lowEnd", "highEnd"]) {
    const rows = forecast.scenarioForecasts?.[name]?.hours;
    if (!Array.isArray(rows) || rows.length !== FORECAST_HOURS + 1 ||
        !rows.every((row, i) => Date.parse(row?.timeUtc) === start + i * HOUR_MS &&
          Number.isFinite(row.navd88StageFt))) {
      throw Error("Incomplete hourly forecast coverage for " + name);
    }
  }
}

// Select the same validated statewide guidance used by the Highlands mapper.
async function selectForecast(config, fallback, fetcher = fetch) {
  const v41Url = "https://hondrospj.github.io/statewide-service/data/v41_forecasts_mllw.json";
  const hour = HOUR_MS;
  const stationId = config.site.petssGaugeId;
  const gaugeId = config.site.usgsGaugeId;
  const navdOffset = config.datums.navd88OffsetFromMllwFt;
  const sourceType = "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS";
  const geps20SourceType = "SHORELYSAFE_V41_WEIGHTED_ECMWF_GEPS20_124_PATHS";
  const geps20Url = new URL("v41_geps20_forecasts_mllw.json", v41Url).href;
  const holdRelease = Date.parse("2026-11-26T05:00:00Z");
  const firstReplacementIssue = Date.parse("2026-11-26T00:00:00Z");
  const heldStationId = stationId === "8531804" ? "8531680" : stationId;
  const geps20Paths = { ifs: 1, aifs: 1, eps: 50, aifs_ens: 51, geps: 21 };

  async function getJson(url, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetcher(url, {
        cache: "no-cache",
        headers: { Accept: "application/geo+json, application/json" },
        signal: controller.signal,
        priority: "high"
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function isGeps20(feed, issue) {
    if (feed?.variant !== "geps20" || feed.replay !== false ||
        feed.physical_paths !== 124 || feed.geps_cycle_policy !== "same_cycle" ||
        issue % (12 * hour) !== 0 || issue < firstReplacementIssue) return false;
    const families = Object.keys(geps20Paths);
    if ([feed.family_weights, feed.family_paths, feed.family_issues_utc]
        .some(value => !value || Object.keys(value).length !== families.length)) return false;
    return families.every(family => feed.family_weights[family] === 0.2 &&
      feed.family_paths[family] === geps20Paths[family] &&
      Date.parse(feed.family_issues_utc[family]) === issue);
  }

  function canLoadGeps20(feed, now) {
    // The Sea Bright mapper shares Highlands' release gate with its Sandy Hook counterpart.
    const heldStation = feed.stations?.[heldStationId];
    return now >= holdRelease && Date.parse(feed.model_time_utc) >= firstReplacementIssue &&
      heldStation?.station_id === heldStationId &&
      heldStation.model_time_utc === feed.model_time_utc &&
      !Object.hasOwn(heldStation, "issued_crest_hold") &&
      !Object.hasOwn(feed.stations[stationId], "issued_crest_hold");
  }

  function toTownForecast(feed, now, geps20 = false) {
    const station = feed?.stations?.[stationId];
    const issue = Date.parse(feed?.model_time_utc);
    const generated = Date.parse(feed?.generated_utc);
    const sourceOffset = station?.navd88_to_mllw_ft;
    const rows = station?.points;
    if (feed?.schema_version !== 1 || feed.model_version !== "v41" ||
        feed.datum !== "MLLW" || feed.units !== "ft" || feed.forecast_statistic !== "ensemble_mean" ||
        station?.station_id !== stationId || station.gauge_id !== gaugeId || station.gauge_agency !== "USGS" ||
        station.datum !== "MLLW" || station.model_time_utc !== feed.model_time_utc ||
        station.physical_paths !== (geps20 ? 124 : 103) ||
        !/^[0-9a-f]{64}$/.test(station.forecast_receipt_sha256) ||
        (geps20 && (!isGeps20(feed, issue) || station.forecast_hours < 144 ||
          Object.hasOwn(station, "issued_crest_hold"))) ||
        !Number.isFinite(sourceOffset) || !Number.isFinite(navdOffset) ||
        Math.abs(sourceOffset + navdOffset) > 0.1 ||
        !Number.isFinite(issue) || issue % (6 * hour) !== 0 || issue > now ||
        now - issue > (geps20 ? 30 : 18) * hour ||
        !Number.isFinite(generated) || generated < issue || generated > now + 5 * 60000 ||
        !Array.isArray(rows) || rows.length !== station.forecast_hours ||
        Date.parse(station.through_utc) !== issue + rows.length * hour) {
      throw new Error("No current V41 forecast for this gauge");
    }
    const start = Math.max(issue + hour, Math.ceil(now / hour) * hour);
    const end = start + FORECAST_HOURS * hour;
    const scenarios = {
      mean: { label: "Weighted mean", product: "mean", hours: [] },
      lowEnd: { label: "10th percentile", product: "p10", hours: [] },
      highEnd: { label: "90th percentile", product: "p90", hours: [] }
    };
    rows.forEach((row, index) => {
      const valid = Date.parse(row?.t);
      if (valid !== issue + (index + 1) * hour ||
          ![row.fcst, row.tide, row.source_twl10p, row.source_twl90p].every(Number.isFinite) ||
          row.source_twl10p > row.source_twl90p) {
        throw new Error("Invalid V41 forecast hour");
      }
      if (valid < start || valid > end) return;
      // Preserve the issued mean and percentiles in NAVD88, then use the mapper's MLLW datum.
      const values = { mean: row.fcst, lowEnd: row.source_twl10p, highEnd: row.source_twl90p };
      for (const [name, level] of Object.entries(values)) {
        const navd88StageFt = Number((level - sourceOffset).toFixed(4));
        scenarios[name].hours.push({
          timeUtc: row.t,
          tideMllwFt: Number((row.tide - sourceOffset - navdOffset).toFixed(4)),
          navd88StageFt,
          mllwStageFt: Number((navd88StageFt - navdOffset).toFixed(4))
        });
      }
    });
    if (scenarios.mean.hours.length !== FORECAST_HOURS + 1) throw new Error("V41 coverage is shorter than 84 hours");
    return {
      schema: "shorelysafe-v41-town-map-forecast-v1",
      sourceType: geps20 ? geps20SourceType : sourceType,
      sourceUrl: geps20 ? geps20Url : v41Url,
      forecastReceiptSha256: station.forecast_receipt_sha256,
      experimental: true,
      gaugeName: config.site.gaugeName,
      stationId,
      usgsGaugeId: gaugeId,
      weatherPaths: station.physical_paths,
      sourceCycleUtc: feed.model_time_utc,
      petssCycleUtc: feed.model_time_utc, // Compatibility key for the mapper's freshness checks.
      issuedUtc: feed.generated_utc,
      forecastStartUtc: new Date(start).toISOString(),
      forecastEndUtc: new Date(end).toISOString(),
      sourceDatum: "MLLW",
      mapDatum: "NAVD88",
      navd88OffsetFromMllwFt: navdOffset,
      scenarioForecasts: scenarios,
      hours: scenarios.mean.hours
    };
  }

  async function chooseForecast() {
    let statewide;
    try {
      const feed = await getJson(v41Url, 4500);
      const now = Date.now();
      const baseline = toTownForecast(feed, now);
      // Preserve the issued crest whenever the station's release gate is closed.
      if (!canLoadGeps20(feed, now)) return baseline;
      statewide = baseline;
      try {
        const geps = toTownForecast(await getJson(geps20Url, 4500), Date.now(), true);
        if (Date.parse(geps.sourceCycleUtc) >= Date.parse(baseline.sourceCycleUtc)) statewide = geps;
      } catch {
        // The optional ensemble can be unavailable or fail validation.
      }
    } catch {
      // The Stone Harbor gauge is also issued independently of the statewide feed.
    }
    try {
      const direct = await loadTownRelease(config, fetcher);
      if (!statewide || Date.parse(direct.sourceCycleUtc) > Date.parse(statewide.sourceCycleUtc)) return direct;
    } catch (e) {
      if (!statewide) console.warn("V41 unavailable, checking local PETSS release.", e.message);
    }
    if (statewide) return statewide;
    try {
      const url="https://hondrospj.github.io/North-Wildwood-floodmapper/forecast.json";
      const regional=await getJson(url,8000);
      if (regional.stationId==="8535581" && regional.usgsGaugeId==="01411360") {
        validateForecastWindow(regional);
        if(Date.parse(regional.forecastStartUtc) >= Date.parse(fallback().forecastStartUtc)) return regional;
      }
    } catch (e) {console.warn(e.message);}
    return fallback();
  }
  return chooseForecast();
}
module.exports = { selectForecast, validateForecastWindow };

if (require.main === module) {
  const fs = require("node:fs");
  const root = require("node:path").resolve(__dirname, "../..");
  const config = require("./config.json");
  selectForecast(config, () => require(root + "/forecast.json")).then(data => {
    validateForecastWindow(data);
    if (data.usgsGaugeId !== config.site.usgsGaugeId || data.stationId !== config.site.petssGaugeId ||
        data.mapDatum !== "NAVD88" || Math.abs(data.navd88OffsetFromMllwFt-config.datums.navd88OffsetFromMllwFt) > .1)
      throw Error("Incorrect gauge, station or datum");
    // Preserve NAVD88 in the local PETSS fallback, even if its MLLW zero differs.
    const diff = data.navd88OffsetFromMllwFt-config.datums.navd88OffsetFromMllwFt;
    if (diff) {
      for (const group of Object.values(data.scenarioForecasts)) for (const row of group.hours) {
        row.mllwStageFt=Number((row.navd88StageFt-config.datums.navd88OffsetFromMllwFt).toFixed(4));
        if (Number.isFinite(row.tideMllwFt)) row.tideMllwFt+=diff;
      }
      data.hours=data.scenarioForecasts.mean.hours;
      data.navd88OffsetFromMllwFt=config.datums.navd88OffsetFromMllwFt;
    }
    if (!Number.isFinite(Date.parse(data.issuedUtc)) || Date.parse(data.forecastStartUtc) < Date.now()-12*HOUR_MS)
      throw Error("Forecast stale, retaining last complete cycle");
    if (Date.parse(data.forecastEndUtc) <= Date.now())
      throw Error("No forecast with remaining coverage. Keeping the existing deployment.");
    fs.writeFileSync(process.argv[2], JSON.stringify(data));
    console.log(data.sourceType, data.issuedUtc, data.forecastEndUtc);
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
