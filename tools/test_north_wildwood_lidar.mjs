import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";

const read = file => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const src = read("../assets/3d/north-wildwood-3d.js");
const text = read("../assets/3d/NorthWildwoodBuildings3D.geojson");
const layer = JSON.parse(text);
const boundary = JSON.parse(read("../Boundaries/North Wildwood.geojson"));
const config = JSON.parse(read("./app/town-profile.json")).config;
const version = createHash("sha256").update(text).digest("hex").slice(0, 16);
assert.equal(config.structures.buildings3dPath, "./assets/3d/NorthWildwoodBuildings3D.geojson?v=" + version);
assert.equal(config.structures.verticalScale, 1);
assert.equal(layer.metadata.schema, "north-wildwood-3d-buildings-v3");

const ctx = vm.createContext({
  TOWN_CONFIG: config, FLOODMAPPER_TOWN_DATA: config, URL, console,
  APP_BASE: new URL("https://example.test/"), document: { body: { dataset: {} } },
  buildingData: null, buildingDataPromise: null,
  fetch3dJson: async url => url.endsWith(version) ? layer : boundary,
});
const scale = src.match(/  var TERRAIN_EXAGGERATION = [^;]+;/)[0];
vm.runInContext(scale, ctx);
assert.equal(ctx.TERRAIN_EXAGGERATION, 1);
assert.equal(vm.runInNewContext(scale + " TERRAIN_EXAGGERATION"), 4);
for (const name of ["buildingFeatureCenter", "finiteBuildingNumber", "prepareVisualBuildingGround",
  "pointInsideRing", "pointInsideMunicipalGeometry", "buildingInsideMunicipality", "loadBuildingData"]) {
  const start = src.search(new RegExp("^  (?:async )?function " + name + "\\(", "m"));
  assert.ok(start >= 0, name);
  vm.runInContext(src.slice(start, src.indexOf("\n  }", start) + 4), ctx);
}
const drawn = await ctx.loadBuildingData();
const ids = new Map(drawn.features.map(f => [f.properties.roofModelId, f]));
assert.equal(ids.size, 4622);
const counts = {};
let unresolved = 0, fitted = 0, repeated = 0, tall = 0, unmatched = 0;
for (const {id, properties: p} of layer.features) {
  const {properties: actual} = ids.get(id);
  assert.equal(actual.footprintId, p.footprintId);
  if (!p.footprintId) {
    assert.match(id, /^vector-/);
    unmatched++;
  }
  assert.ok(p.planLengthFt >= p.planWidthFt && p.planWidthFt > 0 && p.footprintSqFt > 0, id);
  assert.ok(p.footprintSqFt <= (p.planLengthFt + 0.006) * (p.planWidthFt + 0.006) + 0.06, id);
  if (p.outlineMethod === "lidar") fitted++;
  if (p.sameRoofAs) {
    assert.ok(!p.footprintId && p.lidarYear && ids.has(p.sameRoofAs), id);
    assert.ok(!ids.get(p.sameRoofAs).properties.sameRoofAs);
    repeated++;
  }
  if (p.lidarYear) {
    assert.ok([2019, 2020, 2022].includes(p.lidarYear));
    assert.ok(p.roofPointCount >= 12 && p.roofCoveragePct >= 55);
    assert.ok(Math.abs(p.lidarRoofM - p.lidarGroundM - actual.renderHeightM) < 0.0011, id);
    assert.ok(Math.abs(actual.renderHeightM / 0.3048 - actual.renderHeightFt) <= 0.05001, id);
    assert.equal(actual.renderHeightM, p.calculatedHeightM);
    if (actual.renderHeightM > 30) tall++;
    counts[p.lidarYear] = (counts[p.lidarYear] || 0) + 1;
  } else {
    assert.ok(p.heightUnavailable);
    assert.equal(actual.renderHeightM, 0);
    assert.equal(actual.renderHeightFt, null);
    unresolved++;
  }
}
assert.ok(tall > 0 && fitted > 0 && unmatched === 969);
assert.deepEqual(counts, layer.metadata.heightCounts);
assert.equal(unresolved, layer.metadata.unknownHeights);
assert.equal(repeated, layer.metadata.coincidentRoofs);
assert.equal(fitted, layer.metadata.lidarFittedOutlines);
console.log("LiDAR renderer verified", {counts, unresolved, fitted, repeated, tall, unmatched});
