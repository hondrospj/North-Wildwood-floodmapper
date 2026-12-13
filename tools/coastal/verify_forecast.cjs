const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = process.argv[2];
const pack = JSON.parse(fs.readFileSync(path.join(root, "current.json")));
require("./forecast_source.cjs").validateForecastWindow(pack.forecast);
assert.equal(pack.forecast.usgsGaugeId, require("./config.json").site.usgsGaugeId);
assert.match(pack.run, /^[0-9a-f]{24}$/);
let count = 0;
for (const scenario of ["mean", "lowEnd", "highEnd"]) {
  const hours = pack.forecast.scenarioForecasts[scenario].hours;
  assert.ok(hours.length >= 2);
  const first = Date.parse(hours[0].timeUtc)/1000;
  const last = Date.parse(hours.at(-1).timeUtc)/1000;
  assert.equal(last-first,(hours.length-1)*3600);
  for (let t=first;t<=last;t+=900) {
    const frame = pack.frames[scenario+"/"+t];
    assert.ok(frame,scenario+" missing "+t);
    for (const [mode,exts] of [["depth",["png","webp"]],["dynamic",["png","webp"]],["query",["png"]]]) {
      assert.match(frame[mode],/^[0-9a-f]{24}$/);
      for (const ext of exts) assert.ok(fs.statSync(path.join(root,"files",frame[mode]+"."+ext)).size);
    }
    count++;
  }
}
assert.equal(count,Object.keys(pack.frames).length);
console.log(pack.forecast.sourceType,pack.forecast.issuedUtc,count,"verified frames");
