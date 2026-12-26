// Reorder a cycle's published numeric PNGs so one request covers the entire
// forecast for a group. The two depth bytes are copied without recalculation.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const {validateForecastWindow} = require("./forecast_source.cjs");
const grid = require("./grid/grid.json");
const config = require("./config.json");

const scenarios = ["mean", "lowEnd", "highEnd"];
const steps = 573, blockSize = 2048;
const digest = data => crypto.createHash("sha256").update(data).digest("hex").slice(0, 24);
const id = /^[a-f0-9]{24}$/;

function validate(pack) {
  const {forecast, frames, run, queryWidth, queryHeight} = pack;
  validateForecastWindow(forecast);
  assert.equal(pack.town, config.town);
  assert.equal(pack.gridId, digest(JSON.stringify(grid)));
  assert.equal(pack.width, grid.width);
  assert.equal(pack.height, grid.height);
  assert.match(pack.groupId, id);
  assert.equal(forecast.usgsGaugeId, config.site.usgsGaugeId);
  assert.equal(forecast.stationId, config.site.petssGaugeId);
  assert.equal(forecast.navd88OffsetFromMllwFt, config.datums.navd88OffsetFromMllwFt);
  assert.equal(queryWidth, 768);
  // North Wildwood uses 396 rows. Bound the allocation even for a bad input.
  assert.ok(Number.isInteger(queryHeight) && queryHeight > 0 && queryHeight <= 512);
  assert.equal(run, digest(JSON.stringify([forecast.sourceType, forecast.issuedUtc, frames])),
    "The frame list does not match the published cycle");
  const first = Date.parse(forecast.forecastStartUtc) / 1000;
  assert.ok(Number.isInteger(first));
  assert.equal(Object.keys(frames).length, scenarios.length * steps);
  for (const scenario of scenarios) {
    for (let t = 0; t < steps; t++) {
      const key = scenario + "/" + (first + 900 * t);
      assert.match(frames[key]?.query, id, "Missing depth table for " + key);
    }
  }
  return first;
}

async function decode(bytes, width, height) {
  const image = sharp(bytes, {limitInputPixels: width * height, failOn: "warning"});
  const meta = await image.metadata();
  if (meta.format !== "png" || meta.width !== width || meta.height !== height ||
      meta.channels !== 3 || meta.depth !== "uchar" || meta.isPalette || meta.hasProfile) {
    throw Error("Expected an unprofiled RGB8 depth PNG with the declared dimensions");
  }
  return image.raw().toBuffer();
}

async function buildPointSeries(directory) {
  const pack = JSON.parse(fs.readFileSync(path.join(directory, "current.json")));
  const first = validate(pack);
  const {run, gridId, groupId, queryWidth, queryHeight} = pack;
  const manifest = {version: 1, run, gridId, groupId, forecastStartUtc: pack.forecast.forecastStartUtc,
    blockSize, steps, scenarios: {}};
  const file = hash => path.join(directory, "files", hash + ".png");
  const rowBytes = blockSize * 3;
  // Reuse one scenario of storage. All valid groups are overwritten at each
  // pass and the unused right edge of the final block stays zero-filled.
  const blocks = Array.from({length: Math.ceil(queryWidth * queryHeight / blockSize)},
    () => Buffer.alloc(rowBytes * steps));
  for (const scenario of scenarios) {
    for (let t = 0; t < steps; t++) {
      const key = scenario + "/" + (first + 900 * t);
      const hash = pack.frames[key].query;
      const bytes = fs.readFileSync(file(hash));
      assert.equal(digest(bytes), hash, "Depth table checksum mismatch for " + key);
      const rgb = await decode(bytes, queryWidth, queryHeight);
      for (let b = 2; b < rgb.length; b += 3) {
        if (rgb[b] !== 0) throw Error("Unexpected depth encoding for " + key);
      }
      for (let i = 0; i < blocks.length; i++) {
        rgb.copy(blocks[i], t * rowBytes, i * rowBytes, (i + 1) * rowBytes);
      }
    }
    const hashes = manifest.scenarios[scenario] = [];
    for (const block of blocks) {
      const png = await sharp(block, {raw: {width: blockSize, height: steps, channels: 3}})
        .png({compressionLevel: 4, adaptiveFiltering: true}).toBuffer();
      const hash = digest(png);
      fs.writeFileSync(file(hash), png);
      const saved = fs.readFileSync(file(hash));
      assert.equal(digest(saved), hash, "Point block checksum mismatch");
      assert.ok((await decode(saved, blockSize, steps)).equals(block), "Point block changed depth bytes");
      hashes.push(hash);
    }
  }
  const target = path.join(directory, "points-v1.json");
  const temporary = target + "." + process.pid + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(manifest));
  fs.renameSync(temporary, target);
  return manifest;
}

module.exports = {buildPointSeries};
if (require.main === module) {
  buildPointSeries(process.argv[2]).then(m => {
    console.log("Verified point series", m.run, scenarios.length, "scenarios,", m.steps, "quarter hours");
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
