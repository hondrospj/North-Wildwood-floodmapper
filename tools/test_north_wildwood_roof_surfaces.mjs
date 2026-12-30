import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { decode } from "../assets/3d/roof-surfaces.js";

const read = relative => fs.readFileSync(new URL(relative, import.meta.url));
const sha = b => createHash("sha256").update(b).digest("hex");
const model = read("../assets/3d/NorthWildwoodRoofs.bin.gz");
const renderer = read("../assets/3d/roof-surfaces.js");
// Windows belong to the facade material. Opening a popup must never be required.
assert.doesNotMatch(renderer.toString(), /u_windows|showWindows/);
for (const file of ["../assets/3d/north-wildwood-3d.js", "../assets/app/runtime.js"]) {
  assert.doesNotMatch(read(file).toString(), /nw-window-example|nwIllustrativeNote|nw-roof-summary|Roof above grade|Illustrative windows/i);
}
const meta = JSON.parse(read("app/town-profile.json")).config.structures.roofSurfaces;
assert.equal(meta.path, "./NorthWildwoodRoofs.bin.gz?v=" + sha(model).slice(0, 16));
assert.equal(meta.module, "./assets/3d/roof-surfaces.js?v=" + sha(renderer).slice(0, 16));
const unzipped = gunzipSync(model);
assert.equal(sha(unzipped), meta.sha256);
const bytes = unzipped.buffer.slice(unzipped.byteOffset, unzipped.byteOffset + unzipped.length);
const raw = JSON.parse(read("../assets/3d/NorthWildwoodBuildings3D.geojson")).features;
const rows = raw.map(({id,properties:p})=>({
  id, alias:p.sameRoofAs, height:p.calculatedHeightM, grade:p.lidarGroundM, stories:p.stories,
  foundation:p.foundationHeightFt||0
}));
const { geometry, report, indices, picks, ranges } = decode(bytes, rows);
const points = new Float32Array(geometry), paint = new Uint8Array(geometry);
assert.equal(report.length, 4356);
assert.equal(picks.length, report.length);
assert.equal(report.filter(r=>r[1]===0).length, 37);
assert.equal(report.filter(r=>r[2]&1).length, 130);
assert.equal(ranges.reduce((a,b)=>a+b[1],0),indices.length);
const byId=new Map(raw.map(f=>[f.id,f.properties]));
const flags=new Map(report.map(r=>[rows[r[0]].id,r[2]]));
let count=0, last=0;
for (const [start,end,x0,y0,z0,x1,y1,z1,id] of picks) {
  assert.equal(start,last); last=end;
  const p=byId.get(id);
  assert.ok(p.calculatedHeightM && !p.sameRoofAs);
  let area=0;
  for(let i=start;i<end;i+=3){
    const a=indices[i]*6, b=indices[i+1]*6, c=indices[i+2]*6;
    for(const v of [a,b,c]){
      assert.ok(points[v]>=x0-.001 && points[v]<=x1+.001 && points[v+1]>=y0-.001 && points[v+1]<=y1+.001,id);
      assert.ok(points[v+2]>=z0-5.02 && points[v+2]<=z1+.001,id);
    }
    if (paint[4*a+15] !== 0) continue;
    count++;
    area+=Math.abs((points[b]-points[a])*(points[c+1]-points[a+1])-(points[c]-points[a])*(points[b+1]-points[a+1]))/2;
  }
  const metric=p.footprintSqFt*.3048*.3048;
  const refined=reportById(id);
  const ratio=area/metric;
  assert.ok(Math.abs(ratio-1)<(refined ? .165 : .009),id+" plan area ratio "+ratio);
}
function reportById(id) {return flags.get(id)&1;}
assert.equal(count,400651);
assert.equal(last,indices.length);
assert.throws(()=>decode(bytes.slice(0,300),rows));
assert.throws(()=>decode(bytes,rows.toReversed()));
console.log("Reviewed roof triangles and wall strips",count,report.length);
