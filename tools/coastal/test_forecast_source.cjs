// Exercise the checksummed grid at a main cycle and a six-hour off-cycle.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const config = require("./config.json");
const { selectForecast, validateForecastWindow } = require("./forecast_source.cjs");

const hour = 3600000;
const issue = Math.floor(Date.now() / (12 * hour)) * 12 * hour;
const at = hours => new Date(issue + hours * hour).toISOString();
const key = config.site.petssGaugeId;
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
      weatherPaths: 103, sourceType: "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS", sourceCsvSha256: sha256,
      sourceCycleUtc: at(offset), issuedUtc: at(offset)
    }
  };
  return {"latest.json": release, "latest.csv": csv};
}

async function choose(files) {
  const result = await selectForecast(config, () => {throw Error("Unexpected NOAA fallback");}, async url => {
    assert.match(url, /North-Wildwood-floodmapper\/data\/v41\/latest\.(json|csv)\?/);
    const value = files[new URL(url).pathname.split("/").pop()];
    if (!value) return new Response(null, {status: 404});
    return new Response(typeof value === "string" ? value : JSON.stringify(value));
  });
  validateForecastWindow(result);
  return result;
}

async function test() {
  for (const offset of [0,-6]) {
    const result=await choose(direct(offset));
    assert.equal(result.sourceCycleUtc, at(offset));
    assert.equal(result.hours.length,144);
    assert.equal(Date.parse(result.hours[0].timeUtc),Date.parse(at(offset+1)));
    assert.equal(Date.parse(result.forecastEndUtc), Date.parse(at(offset+144)));
    assert.equal(result.weatherPaths,103);
    assert.equal(result.scenarioForecasts.mean.hours[143].navd88StageFt,2);
  }
  for (const invalidate of [
    m=>m.weather_paths=124, m=>m.mapForecast.weatherPaths=124,
    m=>m.mapForecast.sourceType="other", m=>m.mapForecast.issued_crest_hold=true,
    m=>m.mapForecast.variant="geps20", m=>m.mapForecast.replay=true, m=>m.physical_paths=124,
    m=>m.mapForecast.family_weights={ifs:.5,eps:.25,aifs:.125,aifs_ens:.125},
    m=>m.issued_crest_hold={}, m=>m.mapForecast.usgsGaugeId="wrong", m=>m.forecast_hours=143,
    m=>m.mapForecast.mapDatum="MLLW", m=>m.mapForecast.sourceCycleUtc=at(-6),
    m=>m.mapForecast.sourceCsvSha256="b".repeat(64),m=>m.status="failed",
    m=>m.variant="geps20"
  ]) {
    const pair=direct(0);
    invalidate(pair["latest.json"]);
    await assert.rejects(choose(pair));
  }
  await assert.rejects(choose({...direct(0),"latest.csv":"damaged"}));
  await assert.rejects(choose(direct(-24)));
  await assert.rejects(choose({}));
  console.log(config.site.name,"verified both upstream horizons, SHA, receipt, identity and 144-hour grids");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
