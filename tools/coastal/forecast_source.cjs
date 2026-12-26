// Use the full issue-relative hourly grid. Lead one is the first model value.
const FORECAST_HOURS = 144;
const HOUR_MS = 3600000;
const V41_SOURCE = "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS";

function consistentV41(record) {
  if (!record || record.variant != null || record.issued_crest_hold != null ||
      (record.replay != null && record.replay !== false) ||
      (record.physical_paths != null && record.physical_paths !== 103)) return false;
  // Older V41 envelopes identify the fixed model by source and path count.
  // When they also declare weights, reject any contradictory product mix.
  const products = ["ifs", "eps", "aifs", "aifs_ens"];
  return [record.family_weights, record.v41_family_weights].every(weights =>
    weights == null || (Object.keys(weights).length === 4 &&
      products.every(product => weights[product] === 0.25)));
}

function validateForecastWindow(forecast) {
  const issue = Date.parse(forecast.sourceCycleUtc);
  const start = Date.parse(forecast.forecastStartUtc);
  const end = Date.parse(forecast.forecastEndUtc);
  const issued = Date.parse(forecast.issuedUtc);
  const receipt = forecast.sourceCsvSha256;
  const offset = forecast.navd88OffsetFromMllwFt;
  if (!consistentV41(forecast) || forecast.sourceType !== V41_SOURCE || forecast.weatherPaths !== 103 ||
      forecast.stationId !== "8535581" || forecast.usgsGaugeId !== "01411360" ||
      forecast.sourceDatum !== "MLLW" || forecast.mapDatum !== "NAVD88" || offset !== -2.75 ||
      !/^[0-9a-f]{64}$/.test(receipt) || !Number.isFinite(issue) || issue % (6 * HOUR_MS) !== 0 ||
      !(issued >= issue) || start !== issue + HOUR_MS || end !== issue + FORECAST_HOURS * HOUR_MS) {
    throw Error("Expected a verified four-product V41 release through hour 144");
  }
  const scenarios = forecast.scenarioForecasts;
  for (const name of ["mean", "lowEnd", "highEnd"]) {
    const rows = scenarios?.[name]?.hours;
    if (!Array.isArray(rows) || rows.length !== FORECAST_HOURS ||
        !rows.every((row, i) => Date.parse(row?.timeUtc) === start + i * HOUR_MS &&
          Number.isFinite(row.navd88StageFt) && Number.isFinite(row.mllwStageFt) &&
          Math.abs(row.navd88StageFt) < 50 &&
          Math.abs(row.mllwStageFt + offset - row.navd88StageFt) <= 0.000001)) {
      throw Error("Incomplete hourly forecast coverage for " + name);
    }
  }
  if (!Array.isArray(forecast.hours) || forecast.hours.length !== FORECAST_HOURS ||
      forecast.hours.some((row, i) => row?.timeUtc !== scenarios.mean.hours[i].timeUtc ||
        row.navd88StageFt !== scenarios.mean.hours[i].navd88StageFt ||
        row.mllwStageFt !== scenarios.mean.hours[i].mllwStageFt ||
        scenarios.lowEnd.hours[i].navd88StageFt > scenarios.highEnd.hours[i].navd88StageFt)) {
    throw Error("Inconsistent V41 stages or bounds");
  }
}

async function loadTownRelease(config, fetcher) {
  const { offset, name } = {offset:-config.datums.navd88OffsetFromMllwFt, name:config.site.gaugeName};
  const hour = 60 * 60 * 1000;
  const base = "https://hondrospj.github.io/North-Wildwood-floodmapper/data/v41/";
  const sourceType = V41_SOURCE;
  const suffix = `?v=${Date.now()}`;
  const [manifest, response] = await Promise.all([
    fetcher(base + "latest.json" + suffix, {signal:AbortSignal.timeout(12000)}).then(r=>{if (!r.ok) throw Error("Unavailable V41 manifest"); return r.json();}),
    fetcher(base + "latest.csv" + suffix, {cache: "no-store", signal: AbortSignal.timeout(12000)})
  ]);
  const map = manifest?.mapForecast;
  const issue = Date.parse(manifest?.issue_utc);
  const issued = Date.parse(map?.issuedUtc);
  const now = Date.now();
  const horizon = new Date(issue).getUTCHours() % 12 === 0 ? 360 : 144;
  const file = manifest?.files?.["latest.csv"];
  if (!response.ok || !consistentV41(manifest) || !consistentV41(map) || manifest?.status !== "passed" || manifest.experimental !== true ||
      manifest.weather_paths !== 103 || map?.weatherPaths !== 103 ||
      manifest.variant != null || manifest.replay === true || manifest.forecast_hours !== horizon ||
      map?.sourceType !== sourceType || map.stationId !== "8535581" || map.usgsGaugeId !== "01411360" ||
      map.mapDatum !== "NAVD88" || map.sourceDatum !== "MLLW" ||
      Object.hasOwn(map, "issued_crest_hold") || Date.parse(map.sourceCycleUtc) !== issue ||
      !Number.isFinite(issue) || issue % (6 * hour) || issue > now || now - issue > 18 * hour ||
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
  const start = issue + hour;
  const end = issue + FORECAST_HOURS * hour;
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
  if (scenarios.mean.hours.length !== FORECAST_HOURS) throw new Error("V41 coverage is incomplete");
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

async function selectForecast(config, _unused, fetcher = fetch) {
  if (config?.site?.petssGaugeId !== "8535581" || config.site.usgsGaugeId !== "01411360" ||
      config.datums?.navd88OffsetFromMllwFt !== -2.75) {
    throw Error("Unexpected forecast station, gauge or vertical datum");
  }
  const data = await loadTownRelease(config, fetcher);
  validateForecastWindow(data);
  return data;
}

module.exports = { selectForecast, validateForecastWindow };

if (require.main === module) {
  const fs = require("node:fs");
  const config = require("./config.json");
  selectForecast(config).then(data => {
    if (Date.parse(data.forecastEndUtc) <= Date.now()) throw Error("The forecast expired");
    fs.writeFileSync(process.argv[2], JSON.stringify(data));
    console.log(data.sourceType, data.sourceCycleUtc, data.forecastEndUtc);
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
