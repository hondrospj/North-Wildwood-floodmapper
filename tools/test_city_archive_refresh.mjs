import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./archive_north_wildwood_city_gauge.mjs", import.meta.url));
const scratch = await mkdtemp(path.join(os.tmpdir(), "nww-city-refresh-"));
const data = path.join(scratch, "city-gauge", "data");
const saved = JSON.stringify({
  year: 2017, usableRecordCount: 3, firstTimestamp: "2017-01-01 00:00:00",
  lastTimestamp: "2017-12-31 23:59:00",
  readings: [["2017-01-01 00:00:00", 2], ["2017-05-01 00:00:00", 2.3], ["2017-12-31 23:59:00", 3.1]],
});
const index = "previous index";
const marker = row => `<marker v1="${row}" />`;

const output = path.join(scratch, "outputs");
function run(fault, scheduled = false) {
  const source = `
    const now = Date.parse(${JSON.stringify(fault === "before-local-midnight" ? "2027-01-01T02:40Z" : "2027-01-02T08:40Z")});
    globalThis.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    globalThis.fetch = async url => {
      const year = new URL(url).searchParams.get("start").slice(6, 10);
      console.log("request " + year);
      const fault = ${JSON.stringify(fault)};
      if (year === "2027") {
        const meta = '<markers>\\n<marker offet="-18000"/>\\n<marker name="North Wildwood Tide"/>\\n<marker units="ft"/>\\n</markers>';
        if (fault === "pending") return new Response(meta);
        if (fault === "wrong-sensor") return new Response(meta.replace("North Wildwood", "Other"));
        if (fault === "invalid-reading") return new Response(meta.replace("</markers>", '<marker v1="2027-01-01 01:30:00,99"/></markers>'));
        if (fault === "malformed") return new Response("<html>Busy</html>");
      }
      const endYear = String(Number(year) + 1);
      const marker = ${marker.toString()};
      const rows = [
        year + "-12-31 23:59:00,3.1",
        year + "-01-01 00:00:00,2.0",
        year + "-02-30 00:00:00,4.0",
        year + "-02-01 00:00:00,",
        endYear + "-01-01 00:00:00,7.0",
      ];
      if (fault !== "interior") rows.push(year + "-05-01 00:00:00,2.3");
      if (year === "2027") rows.push("2027-01-01 01:00:00,5", "2027-01-01 01:15:00,7", "2027-01-01 01:30:00,5");
      if (year === "2018") rows.push(
        "2018-03-11 01:45:00,5", "2018-03-11 03:00:00,7", "2018-03-11 03:15:00,5",
        "2018-11-04 01:00:00,13", "2018-11-04 01:15:00,14", "2018-11-04 01:30:00,13"
      );
      if (fault === "blank" && year === "2018") return new Response("<markers />");
      if (fault === "truncated" && year === "2017") rows.shift();
      return new Response(rows.map(marker).join("\\n"));
    };
  `;
  return spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(source), script,
    ...(scheduled ? ["--scheduled"] : [])],
    { cwd: scratch, encoding: "utf8", timeout: 15000, env: { ...process.env, GITHUB_OUTPUT: output } });
}

try {
  await mkdir(data, { recursive: true });
  const firstYear = path.join(data, "2017.json");
  const savedIndex = path.join(data, "index.json");
  await writeFile(firstYear, saved);
  await writeFile(savedIndex, index);

  for (const [fault, error] of [
    ["blank", /2018: municipal gauge returned no usable readings/],
    ["interior", /2017: municipal gauge response would erase previously archived days/],
    ["truncated", /2017: municipal gauge response would erase previously archived days/],
  ]) {
    const attempt = run(fault);
    assert.equal(attempt.status, 1, attempt.stderr);
    assert.match(attempt.stderr, error);
    assert.equal(await readFile(firstYear, "utf8"), saved);
    assert.equal(await readFile(savedIndex, "utf8"), index);
  }

  const previousIndex = JSON.stringify({ years: [{ year: 2026 }] });
  await writeFile(savedIndex, previousIndex);
  for (const fault of ["before-local-midnight", "pending"]) {
    await writeFile(output, "");
    const attempt = run(fault, true);
    assert.equal(attempt.status, 0, attempt.stderr);
    assert.match(attempt.stderr, /::warning::No municipal readings/);
    assert.equal(await readFile(output, "utf8"), "deferred=true\n");
    assert.equal(attempt.stdout.trim(), fault === "pending" ? "request 2027" : "");
    assert.equal(await readFile(firstYear, "utf8"), saved);
    assert.equal(await readFile(savedIndex, "utf8"), previousIndex);
    await assert.rejects(readFile(path.join(data, "2027.json")), { code: "ENOENT" });
  }
  for (const fault of ["wrong-sensor", "invalid-reading", "malformed", "pending"]) {
    const attempt = run(fault, fault !== "pending"); // manual runs remain strict
    assert.equal(attempt.status, 1, attempt.stderr);
    assert.match(attempt.stderr, /2027: municipal gauge returned no usable readings/);
  }
  await writeFile(output, "");
  const healthy = run(null, true);
  assert.equal(healthy.status, 0, healthy.stderr);
  assert.equal(await readFile(output, "utf8"), "");
  assert.equal(healthy.stdout.match(/request 2027/g).length, 1);
  const latest = JSON.parse(await readFile(savedIndex, "utf8")).annualFlooding.years.at(-1);
  assert.equal(latest.year, 2027);
  assert.equal(latest.moderate, 1);
  const prior = await readFile(path.join(data, "2027.json"), "utf8");
  assert.equal(run("pending", true).status, 1, "An existing year cannot be deferred");
  assert.equal(await readFile(path.join(data, "2027.json"), "utf8"), prior);
  const restored = JSON.parse(await readFile(firstYear, "utf8"));
  assert.deepEqual(restored.readings, [["2017-01-01 00:00:00", 2], ["2017-05-01 00:00:00", 2.3], ["2017-12-31 23:59:00", 3.1]]);
  assert.equal(restored.recordCount, 3);
  assert.equal(restored.usableRecordCount, 3);
  const annual = JSON.parse(await readFile(savedIndex, "utf8")).annualFlooding.years.find(item => item.year === 2018);
  assert.equal(annual.annualMaximum, 4.25, "An ambiguous fall-back wall time cannot set the annual maximum");
  assert.equal(annual.moderate, 1, "Spring-forward readings separated by 15 real minutes form one peak");
  assert.equal(annual.major, 0);
  assert.ok(JSON.parse(await readFile(path.join(data, "2018.json"), "utf8")).readings.some(([, value]) => value === 14),
    "The raw fall-back readings remain available");
  console.log("Municipal archive refresh rejects empty and truncated responses and preserves valid levels.");
} finally {
  await rm(scratch, { recursive: true, force: true });
}
