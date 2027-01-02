// Generate the point tiles and full raster catalog from the same cell ordering.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const model = require("./model.cjs");
const source = path.join(__dirname,"grid");
const config = require("./config.json");
const {width,height} = config.overlays.worldFileRasterSize;
const cells = width*height;
const fileHash = bytes => crypto.createHash("sha256").update(bytes).digest("hex").slice(0,24);

function buildTerrain() {
  const meta = require("./grid/grid.json");
  if(meta.town!==config.town || meta.width!==width || meta.height!==height) throw Error("Grid mismatch");
  function unpack(name,size) {
    const raw=fs.readFileSync(path.join(source,name));
    if(crypto.createHash("sha256").update(raw).digest("hex")!==meta.hashes[name]) throw Error("Grid changed");
    const data=zlib.gunzipSync(raw);
    if (data.length!==size) throw Error("Grid truncated");
    return data;
  }
  const raw=unpack("routes.gz",cells*8);
  const fields=new Int16Array(raw.buffer,raw.byteOffset,cells*4);
  const flags=unpack("masks.gz",cells);
  const gridId=fileHash(Buffer.from(JSON.stringify(meta)));
  // Land use represents neighborhood resistance. Average a 45-foot window of
  // valid terrain only. Sills, ground, roads and grate connectivity stay on
  // their own original cells. Never smooth water or route across a wall.
  const resistance = new Uint8Array(cells);
  const stride = width + 1;
  const coverage = new Uint32Array(stride * (height + 1));
  const developed = new Uint32Array(coverage.length);
  for (let y=0; y<height; y++) {
    let valid=0, urban=0;
    for (let x=0; x<width; x++) {
      const c=y*width+x, i=(y+1)*stride+x+1;
      if (fields[c*4] !== -32768) {
        valid++;
        urban += (flags[c]>>1)&1;
      }
      coverage[i]=coverage[i-stride]+valid;
      developed[i]=developed[i-stride]+urban;
    }
  }
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const top=Math.max(0,y-4)*stride, bottom=Math.min(height,y+5)*stride;
    const left=Math.max(0,x-4), right=Math.min(width,x+5);
    const sum = a => a[bottom+right]-a[top+right]-a[bottom+left]+a[top+left];
    const count=sum(coverage);
    if (count) resistance[y*width+x]=Math.round(8*sum(developed)/count);
  }
  const ids = new Uint32Array(cells),
    reps = [-1],
    classes = new Map();
  const idPixels = Buffer.alloc(cells * 3),
    elevPixels = Buffer.alloc(cells * 3);
  for (let c = 0; c < cells; c++) {
    const off = c*4, g=fields[off];
    if (g === -32768) continue;
    const k=[g,fields[off+1],fields[off+2],resistance[c],flags[c]&1,model.travelMinutes(fields[off+3])].join("/");
    let id = classes.get(k);
    if (!id) {
      id = reps.length;
      reps.push(c);
      classes.set(k, id);
    }
    ids[c] = id;

    elevPixels.writeUInt16BE(g + 32768, 3 * c);
  }
  // Neighboring lookup pixels with similar controls compress well in the query PNGs.
  const ordered = [...classes.keys()].sort(),
    remap = new Uint32Array(reps.length),
    sorted = [-1];
  for (const k of ordered) {
    const id = classes.get(k);
    remap[id] = sorted.length;
    sorted.push(reps[id]);
  }
  for (let id = 0; id < reps.length; id++) reps[id] = sorted[id];
  for (let c = 0; c < cells; c++) {
    ids[c] = remap[ids[c]];
    idPixels.writeUIntBE(ids[c], 3 * c, 3);
  }
  classes.clear();
  return {fields,flags,resistance,ids,reps,gridId,idPixels,elevPixels};
}

module.exports = {buildTerrain,fileHash};
