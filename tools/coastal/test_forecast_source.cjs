// Offline fixtures exercise all three V41 routes, including a six-hour off-cycle.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const config = require("./config.json");
const { selectForecast, validateForecastWindow } = require("./forecast_source.cjs");

const hour = 3600000;
const issue = Math.floor(Date.now() / (12 * hour)) * 12 * hour;
const at = hours => new Date(issue + hours * hour).toISOString();
const key = config.site.petssGaugeId;
const base = "v41_forecasts_mllw.json";
const extended = "v41_geps20_forecasts_mllw.json";

function statewide(offset, geps = false) {
  const stamp = at(offset);
  const station = {
    station_id: key, gauge_id: config.site.usgsGaugeId, gauge_agency: "USGS", datum: "MLLW",
    forecast_receipt_sha256: "b".repeat(64), model_time_utc: stamp, physical_paths: geps ? 124 : 103,
    navd88_to_mllw_ft: -config.datums.navd88OffsetFromMllwFt, forecast_hours: 144, through_utc: at(offset + 144),
    points: Array.from({length: 144}, (_, i) => ({
      t: at(offset + i + 1), fcst: 3, tide: 2, source_twl10p: 2, source_twl90p: 4
    }))
  };
  const feed = {
    schema_version: 1, model_version: "v41", datum: "MLLW", units: "ft", forecast_statistic: "ensemble_mean",
    model_time_utc: stamp, generated_utc: stamp, stations: {[key]: station}
  };
  if (geps) {
    const paths = {ifs: 1, aifs: 1, eps: 50, aifs_ens: 51, geps: 21};
    const familyMap = value => Object.fromEntries(Object.keys(paths).map(name => [name, value]));
    Object.assign(feed, {
      variant: "geps20", replay: false, physical_paths: 124, geps_cycle_policy: "same_cycle",
      family_paths: paths, family_weights: familyMap(0.2), family_issues_utc: familyMap(stamp)
    });
  }
  return feed;
}

function direct(offset) {
  const n = offset % 12 === 0 ? 360 : 144;
  const csv = [
    "issue_utc,valid_time_utc,lead_hours,weighted_mean_ft_NAVD88,weighted_p10_ft_NAVD88,weighted_p90_ft_NAVD88",
    ...Array.from({length: n}, (_, i) => [at(offset), at(offset + i + 1), i + 1, 2, 1, 3].join(","))
  ].join("\n");
  const sha256 = createHash("sha256").update(csv).digest("hex");
  const release = {
    status: "passed", experimental: true, issue_utc: at(offset), forecast_hours: n, weather_paths: 103,
    files: {"latest.csv": {bytes: Buffer.byteLength(csv), sha256}},
    mapForecast: {
      stationId: key, usgsGaugeId: config.site.usgsGaugeId, mapDatum: "NAVD88", sourceDatum: "MLLW",
      sourceType: "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS", sourceCsvSha256: sha256,
      sourceCycleUtc: at(offset), issuedUtc: at(offset)
    }
  };
  return {"latest.json": release, "latest.csv": csv};
}

async function choose(files) {
  const result = await selectForecast(config, () => {throw Error("Unexpected NOAA fallback");}, async url => {
    const value = files[new URL(url).pathname.split("/").pop()];
    if (!value) return new Response(null, {status: 404});
    return new Response(typeof value === "string" ? value : JSON.stringify(value));
  });
  validateForecastWindow(result);
  return new URL(result.sourceUrl).pathname.split("/").pop();
}

async function test() {
  const sources = {[base]: statewide(-6), [extended]: statewide(-12, true)};
  assert.equal(await choose({...sources, ...direct(-12)}), base, "newer off-cycle beats the older GEPS blend");
  assert.equal(await choose({...sources, ...direct(0)}), "latest.csv", "newer direct release beats both feeds");
  assert.equal(await choose({...sources, [extended]: statewide(0, true), ...direct(-6)}), extended);
  assert.equal(await choose({[base]: statewide(0), [extended]: statewide(0, true), ...direct(0)}), extended);
  assert.equal(await choose(direct(-6)), "latest.csv", "direct release works without statewide coverage");
  const corrupt = {...direct(0), "latest.csv": "damaged"};
  const invalidBlend = statewide(0, true);
  invalidBlend.stations[key].gauge_id = "wrong station";
  assert.equal(await choose({...sources, [extended]: invalidBlend, ...corrupt}), base);
  const held = statewide(-6);
  held.stations[key].issued_crest_hold = true;
  assert.equal(await choose({[base]: held, [extended]: statewide(0, true), ...direct(0)}), base);
  console.log(config.site.name, "V41 cycle ordering, coverage, validation and hold checks passed");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
