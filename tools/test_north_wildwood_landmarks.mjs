// Run offline with node tools/test_north_wildwood_landmarks.mjs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { atlasSize, buildLandmarks, sites } from "../assets/3d/landmarks.js";
import { decode, isolateBuilding } from "../assets/3d/roof-surfaces.js";

const bytes = path => readFileSync(new URL("../assets/3d/" + path, import.meta.url));
const renderer = bytes("roof-surfaces.js").toString();
for (const name of ["landmarks.js", "landmark-facades.js"]) {
  const revision = createHash("sha256").update(bytes(name)).digest("hex").slice(0,16);
  assert.ok(renderer.includes(name + "?v=" + revision), name + " cache key");
}
const rows = JSON.parse(bytes("NorthWildwoodBuildings3D.geojson")).features.map(({id,properties:p})=>({
  id, alias:p.sameRoofAs, height:p.calculatedHeightM, grade:p.lidarGroundM, stories:p.stories,
  foundation:p.foundationHeightFt || 0
}));
const source = gunzipSync(bytes("NorthWildwoodRoofs.bin.gz"));
const extra = buildLandmarks();
const result = decode(source.buffer.slice(source.byteOffset, source.byteOffset+source.length), rows, extra);
assert.equal(extra.models.length,40);
assert.equal(extra.views.size,44);
assert.equal(extra.models.flatMap(m=>m.ids).length,extra.aliases.size);
assert.equal(result.picks.length,new Set(result.picks.map(p=>p[8])).size);
for (const [name,x,y,w,h] of extra.tiles) {
  assert.ok(x>=4 && y>=4 && x+w+4<=atlasSize && y+h+4<=atlasSize,name);
}
for (const [id,target] of extra.aliases) {
  const mesh = isolateBuilding(result,id);
  assert.equal(mesh.id,target);
  assert.ok(Number.isFinite(mesh.view));
  assert.ok(mesh.vertices.some(v=>v.type===132),id);
  assert.ok(mesh.vertices.some(v=>v.type===0),id);
  for (const v of mesh.vertices) {
    assert.ok(Number.isFinite(v.x+v.y+v.z) && v.z>=-5.01 && v.z<40,id);
    if (v.type===132) assert.ok(v.u>0 && v.v>0 && Math.max(v.u,v.v)*10<atlasSize,id);
  }
  if (id!==target) assert.ok(!result.picks.some(p=>p[8]===id),id);
}
for (const [key,wing,alias] of [
  ["bay","34009_118176","vector-4712"],
  ["regency","34009_159229","vector-3824"]
]) {
  const main = sites[key][1][0];
  const first = isolateBuilding(result,main);
  const second = isolateBuilding(result,alias);
  assert.equal(second.id,wing);
  assert.equal(second.faces.length,first.faces.length);
  assert.notDeepEqual(result.picks.find(p=>p[8]===wing).slice(0,2),
                      result.picks.find(p=>p[8]===main).slice(0,2));
}
for (const id of ["34009_183909","34009_124380","34009_118176","34009_159229"]) assert.equal(extra.aliases.get(id),id);
assert.notEqual(sites.hall[1][0],sites.police[1][0]);
assert.ok(isolateBuilding(result,"34009_63710").vertices.some(v=>v.type===129));
console.log("Landmark geometry and identity checks passed for",extra.models.length,"sites.");
