// Offline producer regression. Run with the same sharp dependency as the atlas.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");
const {buildPointSeries} = require("./point_series.cjs");
const config = require("./config.json");
const grid = require("./grid/grid.json");
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 24);

async function test(dir) {
  const files = path.join(dir, "files");
  fs.mkdirSync(files);
  const start = Date.UTC(2026, 11, 17, 19);
  const time = hour => new Date(start + hour * 3600000).toISOString();
  const forecast = {forecastStartUtc: time(0), forecastEndUtc: time(143), issuedUtc: time(-1),
    sourceType: "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS", weatherPaths:103,
    sourceCsvSha256:"a".repeat(64),sourceDatum:"MLLW",mapDatum:"NAVD88",sourceCycleUtc:time(-1), usgsGaugeId: config.site.usgsGaugeId, stationId: config.site.petssGaugeId,
    navd88OffsetFromMllwFt: config.datums.navd88OffsetFromMllwFt, scenarioForecasts: {}};
  const pack = {town: config.town, forecast, frames: {}, queryWidth: 768, queryHeight: 3,
    gridId: hash(JSON.stringify(grid)), groupId: hash("groups"), width: grid.width, height: grid.height};
  function save() {
    pack.run = hash(JSON.stringify([forecast.sourceType, forecast.issuedUtc, pack.frames]));
    fs.writeFileSync(path.join(dir, "current.json"), JSON.stringify(pack));
  }
  const names = ["mean", "lowEnd", "highEnd"];
  const value = (s, t, g) => !g || g >= 2304 ? 0 : (s * 13579 + t * 71 + g * 31) % 65000;
  for (const [s, name] of names.entries()) {
    forecast.scenarioForecasts[name] = {hours: Array.from({length: 144}, (_, h) =>
      ({timeUtc: time(h), navd88StageFt: 0, mllwStageFt: -config.datums.navd88OffsetFromMllwFt}))};
    for (let t = 0; t < 573; t++) {
      const pixels = Buffer.alloc(2304 * 3);
      for (let g = 0; g < 2304; g++) pixels.writeUInt16BE(value(s, t, g), g * 3);
      const bytes = await sharp(pixels, {raw: {width: 768, height: 3, channels: 3}}).png().toBuffer();
      const query = hash(bytes);
      pack.frames[name + "/" + (start / 1000 + t * 900)] = {query};
      fs.writeFileSync(path.join(files, query + ".png"), bytes);
    }
  }
  forecast.hours = forecast.scenarioForecasts.mean.hours;
  save();
  await buildPointSeries(dir);
  const target = path.join(dir, "points-v1.json");
  const valid = fs.readFileSync(target);
  const manifest = JSON.parse(valid);
  assert.equal(manifest.run, pack.run);
  assert.equal(manifest.forecastStartUtc, time(0));
  assert.equal(manifest.steps, 573);
  assert.equal(manifest.blockSize, 2048);
  for (const [s, name] of names.entries()) {
    assert.equal(manifest.scenarios[name].length, 2);
    for (const [i, digest] of manifest.scenarios[name].entries()) {
      const file = fs.readFileSync(path.join(files, digest + ".png"));
      assert.equal(hash(file), digest);
      const {data, info} = await sharp(file).raw().toBuffer({resolveWithObject: true});
      assert.deepEqual([info.width, info.height, info.channels], [2048, 573, 3]);
      for (let t = 0; t < 573; t++) {
        for (let x = 0; x < 2048; x++) {
          const p = (t * 2048 + x) * 3;
          assert.equal(data.readUInt16BE(p), value(s, t, i * 2048 + x));
          assert.equal(data[p + 2], 0);
        }
      }
    }
  }
  const key = "mean/" + start / 1000;
  const first = pack.frames[key];
  delete pack.frames[key];
  pack.frames["mean/" + (start / 1000 - 900)] = first;
  save();
  await assert.rejects(buildPointSeries(dir), /Missing depth table/);
  delete pack.frames["mean/" + (start / 1000 - 900)];
  pack.frames[key] = first;
  save();
  fs.writeFileSync(path.join(files, first.query + ".png"), "corrupted");
  await assert.rejects(buildPointSeries(dir), /checksum mismatch/);
  assert.ok(valid.equals(fs.readFileSync(target)), "Failed builds must not replace the manifest");
  console.log("Verified all point-series bytes, scenario and time order, edge padding and invalid inputs.");
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-coastal-series-"));
test(dir).catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, {recursive: true, force: true}));
