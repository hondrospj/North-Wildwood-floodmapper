// Build with Node, sharp and pngjs. The display PNG is the source for every WebP.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const sharp = require("sharp");
const { PNG } = require("pngjs");
const model = require("./model.cjs");
const root = path.resolve(__dirname, "../..");
const source = path.join(__dirname,"grid");
const out = process.argv[2] || path.join(root,"out");
const forecastFile = process.argv[3];
const config = require("./config.json");
const { width, height } = config.overlays.worldFileRasterSize;
const cells = width * height;
const min = -50,
  max = 200; // tenths of a foot NAVD88
const ebbDrops = [0.2, 0.6, 1.2, 2.4];
const phases = ["rising", "crest", ...ebbDrops.map(drop => "ebb-" + Math.round(10*drop)), "peak"];
const breaks = [0.1, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
const colors = [
  [0, 0, 0, 0],
  [99, 212, 113, 205],
  ...[
    [125, 249, 255],
    [93, 231, 255],
    [56, 211, 255],
    [27, 183, 245],
    [22, 140, 235],
    [21, 107, 224],
    [24, 83, 198],
    [23, 62, 168],
    [19, 47, 132],
    [11, 30, 91],
    [5, 14, 51],
    [244, 167, 66],
    [231, 76, 60],
    [125, 60, 152],
  ].map((rgb) => [...rgb, 225]),
];
const thresholds = config.thresholds.navd88;
const stageBreaks = [thresholds.moderate, thresholds.major];
const fileHash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 24);
const crc32 = zlib.crc32;
function chunk(name, bytes) {
  const tag = Buffer.from(name);
  const buf = Buffer.allocUnsafe(12 + bytes.length);
  buf.writeUInt32BE(bytes.length);
  tag.copy(buf, 4);
  bytes.copy(buf, 8);
  buf.writeUInt32BE(crc32(bytes, crc32(tag)), buf.length - 4);
  return buf;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(width);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 3;
const pngHeader = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("PLTE", Buffer.from(colors.flatMap((c) => c.slice(0, 3)))),
  chunk("tRNS", Buffer.from(colors.map((c) => c[3]))),
]);
const end = chunk("IEND", Buffer.alloc(0));
const encoded = new Map(),
  checks = { variants: 0, unique: 0 };
const objects = path.join(out, "files");
fs.mkdirSync(objects, { recursive: true });
async function saveDisplay(plane) {
  // plane includes the leading PNG filter byte on each scanline (filter None).
  const digest = fileHash(plane);
  if (encoded.has(digest)) return encoded.get(digest);
  const work = (async () => {
    const png = Buffer.concat([pngHeader, chunk("IDAT", zlib.deflateSync(plane, { level: 2 })), end]);
    const id = fileHash(png),
      base = path.join(objects, id);
    const webp = await sharp(png).webp({ lossless: true, effort: 0 }).toBuffer();
    const [a, b] = await Promise.all([png, webp].map((bytes) => sharp(bytes).ensureAlpha().raw().toBuffer()));
    if (!a.equals(b)) throw Error("WebP differs from its PNG: " + id);
    fs.writeFileSync(base + ".png", png);
    fs.writeFileSync(base + ".webp", webp);
    checks.unique++;
    return id;
  })();
  encoded.set(digest, work);
  return work;
}
function pngRgb(bytes, w, h) {
  return sharp(bytes, { raw: { width: w, height: h, channels: 3 } })
    .png({ compressionLevel: 3 })
    .toBuffer();
}
function buildHistory(stage, phase) {
  if (phase === "peak") return [{ time: NaN, level: stage, row: { isHistoricalCrestOnly: true } }];
  const rise = 0.58, fall = 0.61; // ft/hour, median local hourly changes
  const drop = phase.startsWith("ebb-") ? Number(phase.slice(4))/10 : 0;
  const crest = Math.min(20, stage + drop);
  const rows = [];
  for (let i = -24; i <= 0; i++) rows.push({ level: crest + rise*i/4, time: i*900000 });
  if (phase !== "rising") rows.push({ level: crest, time: 900000 });
  // Follow one continuous rise, crest and recession. Short first-ebb frames
  // include only the storage that could have arrived since that nearby crest.
  const duration = (crest - stage) / fall * 3600000;
  const steps = Math.ceil(duration / 900000);
  for (let i = 1; i <= steps; i++) rows.push({
    level: crest + (stage - crest)*i/steps, time: 900000 + duration*i/steps,
  });
  return rows.map(point => ({...point, row: {timelineIntervalMinutes: 15}}));
}
function band(value, edges) {
  let i = 0;
  while (i < edges.length && value >= edges[i] - 1e-8) i++;
  return i;
}
async function build() {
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
  const groups=await pngRgb(idPixels,width,height);
  const terrain=await pngRgb(elevPixels,width,height);
  const groupId=fileHash(idPixels), groundId=fileHash(elevPixels);
  fs.writeFileSync(path.join(objects,groupId+".png"),groups);
  fs.writeFileSync(path.join(objects,groundId+".png"),terrain);
  const queryWidth=768, queryHeight=Math.ceil(reps.length/queryWidth);
  const metadata={town:config.town,gridId,groupId,groundId,width,height,queryWidth,queryHeight};
  const params=reps.map(c=>[fields[4*c],fields[4*c+1],fields[4*c+2],resistance[c]/8,model.travelMinutes(fields[4*c+3]),!!(flags[c]&1)]);
  console.log("Query groups:", reps.length, "height:", queryHeight);
  const frames = {}, initialization = {};
  const forecast = forecastFile && JSON.parse(fs.readFileSync(forecastFile));
  function* archiveFrames() {
    for (const phase of phases) for (let level=min; level<=max; level++) {
      const stage=level/10;
      yield {key:phase+"/"+level,stage,water:model.travelWater(buildHistory(stage, phase), thresholds, 20)};
    }
  }
  const sequence = forecast ? require("./forecast_frames.cjs").forecastFrames(forecast,root,thresholds,initialization) : archiveFrames();
  const start = Date.now();
  const limit=Number(process.env.TEST_FRAME_LIMIT||0);
  const select=process.env.PHASE;
  for (const {key,stage,water} of sequence) {
    if (select && key.split("/")[0]!==select) continue;
    if (limit && checks.variants>=limit*2) break;
    const depth = new Uint8Array(reps.length), severity = new Uint8Array(reps.length);
    const queries=Buffer.alloc(queryWidth*queryHeight*3);
    for(let id=1;id<reps.length;id++){
      const p=params[id];
      if(p[1]>water.peak*10+1e-8)continue;
      // Exactly travelPoint().surface. There are no local, separate surcharge bands.
      const ft=water.depthAt(p[0],p[1],p[2],p[3],p[4],p[5]);
      if(!Number.isFinite(ft)||ft<0||ft>=65.535)throw Error("Invalid depth");
      if(ft>1e-8){
        depth[id]=2+band(ft,breaks);
        severity[id]=13+band(p[1]/10,stageBreaks);
        queries.writeUInt16BE(Math.max(ft>0.5+1e-9?501:1,Math.round(ft*1000)),id*3);
      }
    }
    const planeBytes = (width + 1) * height;
    const depthPlane = Buffer.alloc(planeBytes),
      stagePlane = Buffer.alloc(planeBytes);
    for (let c = 0; c < cells; c++) {
      const id = ids[c],
        p = c + 1 + Math.floor(c / width);
      if (depth[id]) {
        depthPlane[p] = depth[id];
        stagePlane[p] = severity[id];
      } else if (id && (flags[c]&4) && fields[c*4] <= (stage - 0.25) * 10 + 1e-8) {
        depthPlane[p] = stagePlane[p] = 1;
      }
    }
    const [depthId, stageId] = await Promise.all([saveDisplay(depthPlane), saveDisplay(stagePlane)]);
    const query = await pngRgb(queries, queryWidth, queryHeight),
      queryId = fileHash(query);
    const queryFile = path.join(objects, queryId + ".png");
    if (!fs.existsSync(queryFile)) fs.writeFileSync(queryFile, query);
    frames[key] = {
      depth: depthId,
      dynamic: stageId,
      query: queryId,
    };
    checks.variants += 2;
    if (checks.variants % 50 === 0) console.log(key, checks, Math.round((Date.now() - start) / 1000) + "s");
  }
  console.log("Seconds",Math.round((Date.now()-start)/1000),checks);
  if (forecast) {
    const run = fileHash(Buffer.from(JSON.stringify([forecast.sourceType, forecast.issuedUtc, frames])));
    const pack = {version:1, run, ...metadata, initialization, forecast, frames};
    fs.writeFileSync(path.join(out,"current.json"),JSON.stringify(pack));
    console.log("Packaged forecast",run,Object.keys(frames).length,"frames",initialization);
    return;
  }
  fs.writeFileSync(
    path.join(out, "catalog.json"),
    JSON.stringify({ version: 2, ...metadata, ebbDrops, min, max, phases, frames }) + "\n",
  );
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
