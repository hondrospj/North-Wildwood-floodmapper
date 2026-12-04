import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const appPath = new URL("./app/", import.meta.url);
const template = readFileSync(new URL("index.template.html", appPath), "utf8");
const startup = template.match(/<script id="floodmapper-early-forecast">([\s\S]+?)<\/script>/)?.[1];
assert.ok(startup, "The early forecast loader is part of the normal entry point");
const config = JSON.parse(readFileSync(new URL("town-profile.json", appPath), "utf8")).config;
const script = new vm.Script(startup);
const hour = 60 * 60 * 1000;
const now = Date.parse("2026-12-01T15:00:00Z");
const issue = Date.parse("2026-12-01T06:00:00Z");
const iso = value => new Date(value).toISOString();
const sourceType = "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS";
const petss = { schema: "local PETSS fallback", source: "fixture" };

function makeRun({
  cycle = issue,
  corruptDigest = false,
  corruptPoint = false,
  badStation = false
} = {}) {
  const horizon = new Date(cycle).getUTCHours() % 12 === 0 ? 360 : 144;
  const columns = "issue_utc,valid_time_utc,lead_hours,weighted_mean_ft_NAVD88,weighted_p10_ft_NAVD88,weighted_p90_ft_NAVD88";
  const rows = Array.from({ length: horizon }, (_, index) => {
    const lead = index + 1;
    return [iso(cycle), iso(cycle + lead * hour), lead, 1.5, 1.25, corruptPoint && lead === 13 ? 1 : 1.75].join(",");
  });
  const csv = [columns, ...rows].join("\n");
  const sha256 = corruptDigest ? "0".repeat(64) : createHash("sha256").update(csv).digest("hex");
  return { csv, manifest: {
    status: "passed", experimental: true, weather_paths: 103, forecast_hours: horizon,
    issue_utc: iso(cycle), files: { "latest.csv": { sha256, bytes: Buffer.byteLength(csv) } },
    mapForecast: {
      sourceType,
      stationId: badStation ? "unrelated" : config.site.petssGaugeId,
      usgsGaugeId: config.site.usgsGaugeId,
      mapDatum: "NAVD88", sourceDatum: "MLLW",
      issuedUtc: iso(cycle + hour), sourceCycleUtc: iso(cycle), sourceCsvSha256: sha256
    }
  } };
}

async function load(run, { stallBody = false, configured = true } = {}) {
  const profile = structuredClone(config);
  if (!configured) delete profile.data.v41Forecast;
  const requests = [];
  const timedOut = [];
  class FixtureDate extends Date { static now() { return now; } }
  const page = vm.createContext({
    Date: FixtureDate, URL, TextDecoder, AbortController, crypto: webcrypto,
    console: { warn() {} },
    document: { getElementById: () => ({ content: { textContent: JSON.stringify(profile) } }) },
    location: { href: "https://cupajoe.live/north-wildwood/floodmapper/" },
    setTimeout: (fn, wait) => setTimeout(fn, stallBody && wait === 6000 ? 5 : wait),
    clearTimeout,
    fetch: async (address, { signal }) => {
      const path = new URL(address).pathname;
      requests.push(path);
      if (path.endsWith("/latest.json")) return Response.json(run.manifest);
      if (path.endsWith("/latest.csv")) {
        if (!stallBody) return new Response(run.csv);
        return {
          ok: true,
          arrayBuffer: () => new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => {
              timedOut.push(path);
              reject(signal.reason);
            }, { once: true });
          })
        };
      }
      assert.ok(path.endsWith("/forecast.json"), path);
      return Response.json(petss);
    }
  });
  page.window = page;
  script.runInContext(page);
  const provider = page.floodmapperStartupForecast;
  const initial = await provider.request;
  assert.equal(initial.error, undefined);
  return { provider, initial: initial.data, requests, timedOut };
}

const main = await load(makeRun());
assert.equal(main.initial.sourceType, sourceType);
assert.equal(main.initial.forecastStartUtc, iso(now));
assert.equal(main.initial.forecastEndUtc, iso(now + 96 * hour));
assert.deepEqual(Object.keys(main.initial.scenarioForecasts), ["mean", "lowEnd", "highEnd"]);
for (const scenario of Object.values(main.initial.scenarioForecasts)) assert.equal(scenario.hours.length, 97);
assert.equal(main.initial.scenarioForecasts.lowEnd.hours[0].navd88StageFt, 1.25);
assert.equal(main.initial.scenarioForecasts.mean.hours[0].mllwStageFt, 1.5 + config.datums.offsets.mllw);
assert.equal(main.initial.scenarioForecasts.highEnd.hours[0].navd88StageFt, 1.75);
for (const [name, scenario] of Object.entries(main.initial.scenarioForecasts)) {
  const history = scenario.hours[0].hydraulicAntecedents;
  assert.equal(history.length, 8, "The first shown hour retains earlier tides from this issue");
  assert.equal(history[0].timeUtc, iso(issue + hour));
  assert.equal(history.at(-1).timeUtc, iso(now - hour));
  assert.ok(history.every(row => row.scenario === name && row.navd88StageFt === scenario.hours[0].navd88StageFt));
  assert.ok(scenario.hours.slice(1).every(row => !Object.hasOwn(row, "hydraulicAntecedents")));
}
assert.equal(main.requests.length, 2);
assert.equal((await main.provider.load()).sourceType, sourceType);
assert.equal(main.requests.length, 4, "Reload fetches both current release files again");
for (const failed of [
  makeRun({ corruptDigest: true }),
  makeRun({ corruptPoint: true }),
  makeRun({ badStation: true }),
  makeRun({ cycle: issue + 24 * hour }),
  makeRun({ cycle: issue - 48 * hour })
]) {
  const observed = await load(failed);
  assert.deepEqual(observed.initial, petss);
  assert.equal(observed.requests.length, 3);
}
const stalled = await load(makeRun(), { stallBody: true });
assert.deepEqual(stalled.initial, petss);
assert.equal(stalled.timedOut.length, 1, "Deadline must include reading the forecast body");
const localOnly = await load(makeRun(), { configured: false });
assert.deepEqual(localOnly.initial, petss);
assert.equal(localOnly.requests.length, 1);
console.log("PASS forecast provider: verified scenarios, current reload, deadlines, stale/mismatched rejection, PETSS fallback");
