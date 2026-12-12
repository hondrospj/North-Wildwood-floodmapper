import { readAppSource } from './app_source.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=readAppSource(path.join(root,'index.html'));
const extract=name=>{
  const match=html.match(new RegExp('    (?:async )?function '+name+'\\([^]*?\\n    }'));
  assert.ok(match,`Missing ${name}`);return match[0];
};
// Parse the actual town configuration without evaluating the whole application.
const config = JSON.parse(fs.readFileSync(new URL("./app/town-profile.json", import.meta.url), "utf8")).config;
const overlay=config.overlays||{};
assert.ok(overlay.depthQueryPngPath,'Clickable depth requires a configured packed query grid');
assert.ok(overlay.worldFileCornersWgs84||overlay.boundsWgs84,'Query grid georeferencing is missing');
assert.match(extract('samplePackedDepthGrid'),/latLngToDepthQueryPixel\(lat, lon, grid.width, grid.height\)/);
const rgba=new Uint8ClampedArray(4*4*4);
for(let i=0;i<16;i++){rgba[i*4]=128;rgba[i*4+1]=23;rgba[i*4+2]=85;rgba[i*4+3]=255;}
let affineCalls=0;
const context=vm.createContext({Number,Math,Promise,URL,Date,console,
  TOWN_CONFIG:{overlays:{boundsWgs84:{west:-75,east:-73,south:38,north:42}}},
  floodLatLngBounds:{},getDepthQueryGrid:async()=>({width:4,height:4,values:rgba}),
  getDevelopedQueryGrid:async()=>null,
  latLngToWorldFilePixel:()=>{affineCalls++;return{x:2,y:1,u:.5,v:.25};}
});
vm.runInContext(extract('latLngToDepthQueryPixel')+'\n'+extract('samplePackedDepthGrid'),context);
const mercY=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
const fromMercY=y=>(2*Math.atan(Math.exp(y))-Math.PI/2)*180/Math.PI;
const lat=fromMercY(mercY(42)*.625+mercY(38)*.375);
let point=context.latLngToDepthQueryPixel(lat,-74.25,4,4);
assert.equal(point.x,1);assert.equal(point.y,1);assert.equal(affineCalls,0);
let sample=await context.samplePackedDepthGrid(lat,-74.25);
assert.equal(sample.elevation,2.3);assert.equal(sample.connectionStage,3.5);
assert.equal(sample.developedFlag,false,'A site without a developed-land grid keeps its configured default');
context.getDevelopedQueryGrid=async()=>({width:3,height:4,values:rgba});
assert.equal((await context.samplePackedDepthGrid(lat,-74.25)).developedFlag,null,'A misaligned companion is unknown');
context.getDevelopedQueryGrid=async()=>{throw Error('Deliberate companion outage');};
assert.equal((await context.samplePackedDepthGrid(lat,-74.25)).developedFlag,null,'A failed companion is unknown');
context.getDevelopedQueryGrid=async()=>null;
vm.runInContext(extract('getDepthQueryDisplayDepth'),context);
context.normalizeStageValue=value=>value;
assert.equal(context.getDepthQueryDisplayDepth({developedFlag:null},3.9,{flooded:true}),null);
assert.equal(context.getDepthQueryDisplayDepth({developedFlag:null},3.9,{flooded:false}),0);
assert.equal(await context.samplePackedDepthGrid(45,-74.25),null);
assert.equal(context.latLngToDepthQueryPixel(NaN,-74.25,4,4),null);
assert.equal(context.latLngToDepthQueryPixel(lat,-73,4,4),null);
assert.equal(context.latLngToDepthQueryPixel(38,-74,4,4),null);
assert.equal(context.latLngToDepthQueryPixel(lat,-74,0,4),null);
rgba[(1*4+1)*4]=0;rgba[(1*4+1)*4+1]=0;
assert.equal(await context.samplePackedDepthGrid(lat,-74.25),null,'No-data must not become dry/zero depth');
context.TOWN_CONFIG.overlays.worldFileCornersWgs84={northWest:[42,-75]};
point=context.latLngToDepthQueryPixel(lat,-74.25,4,4);
assert.equal(point.x,2);assert.equal(point.y,1);assert.equal(affineCalls,1);
delete context.TOWN_CONFIG.overlays.worldFileCornersWgs84;
context.TOWN_CONFIG.overlays.boundsWgs84={west:-73,east:-75,south:38,north:42};
assert.equal(context.latLngToDepthQueryPixel(lat,-74.25,4,4),null);
// A rejected fetch must not permanently poison the cached query promise.
let calls=0,fail=true;
const recovery=vm.createContext({URL,Date,Promise,Error,
  DEPTH_QUERY_PNG_URL:'https://example.test/query.png',
  DEPTH_QUERY_WEBP_URL:'',
  TOWN_CONFIG:{overlays:{worldFileRasterSize:{width:4,height:4}}},
  loadDepthQueryPng:async()=>{calls++;if(fail)throw Error('transient failure');return{width:4,height:4};}
});
vm.runInContext(['let depthQueryGridPromise=null;', ...['awaitRasterRequest', 'loadPackedQueryGrid', 'getDepthQueryGrid'].map(extract)].join('\n'),recovery);
await assert.rejects(recovery.getDepthQueryGrid(),/transient failure/);
assert.equal(calls,2);fail=false;
assert.equal((await recovery.getDepthQueryGrid()).width,4);
assert.equal(calls,3);await recovery.getDepthQueryGrid();assert.equal(calls,3);
const png = recovery.DEPTH_QUERY_PNG_URL;
const webp = 'https://example.test/query.webp';
for (const caseName of ['optimized', 'failed', 'held', 'wrong-size']) {
  const inputs = [];
  const grid = { width: 4, height: 4, values: rgba };
  recovery.loadDepthQueryPng = async (url, timeout) => {
    inputs.push([url, timeout]);
    if (url === webp) {
      if (caseName === 'failed') throw new Error('Decode failed');
      if (caseName === 'held') throw Object.assign(new Error('Held image'), {name:'TimeoutError'});
      if (caseName === 'wrong-size') return {width:1,height:1};
    }
    return grid;
  };
  assert.equal(await recovery.loadPackedQueryGrid(png, webp, 2), grid);
  assert.deepEqual(inputs, caseName === 'optimized' ? [[webp, 5000]] : [[webp, 5000], [png, undefined]]);
}
// A decoded PNG is still unusable if its cells do not match the native grid.
// Reject and retry it rather than silently sampling different map locations.
let fallbackCalls = 0;
const alignedGrid = {width:4,height:4,values:rgba};
recovery.loadDepthQueryPng = async () => ++fallbackCalls === 1 ? {width:1,height:1} : alignedGrid;
assert.equal(await recovery.loadPackedQueryGrid(png, '', 2), alignedGrid);
assert.equal(fallbackCalls, 2);
recovery.loadDepthQueryPng = async () => ({width:1,height:1});
await assert.rejects(recovery.loadPackedQueryGrid(png, '', 2), /native raster dimensions/);
vm.runInContext('depthQueryGridPromise = null;', recovery);
await assert.rejects(recovery.getDepthQueryGrid(), /native raster dimensions/);
recovery.loadDepthQueryPng = async () => alignedGrid;
assert.equal(await recovery.getDepthQueryGrid(), alignedGrid, 'A misaligned image must not poison future queries');
// The GeoTIFF fallback uses physical distances, including non-square cells.
const cogLatitude = 39;
const cogLongitude = -74.81;
const cogXStep = 2 / (364000 * Math.cos(cogLatitude * Math.PI / 180));
const cogYStep = 1 / 364000;
const cogWidth = 48;
const cogHeight = 48;
let cogTimer;
let cogSignal;
let rasterStalled = false;
let openedCogs = 0;
const cogImage = {
  getBoundingBox: () => [
    cogLongitude, cogLatitude - cogHeight * cogYStep,
    cogLongitude + cogWidth * cogXStep, cogLatitude
  ],
  getWidth: () => cogWidth,
  getHeight: () => cogHeight,
  async readRasters({window: [left, top, right, bottom], signal}) {
    cogSignal = signal;
    if (rasterStalled) return new Promise(() => {});
    const values = [];
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const bulkhead = x === 20 && y === 20;
        values.push(bulkhead ? 12 : 2.25, 7, 3.6, 0, Number(bulkhead), 0, 1);
      }
    }
    return values;
  }
};
const cogLibrary = { async fromUrl() { openedCogs++; return { getImage: async () => cogImage }; } };
const cog = vm.createContext({
  AbortController, DEPTH_QUERY_PNG_URL: '', DEPTH_QUERY_COG_URL: 'https://example.test/query.tif',
  GeoTIFF: cogLibrary,
  window: { GeoTIFF: cogLibrary, setTimeout(callback) { cogTimer = callback; }, clearTimeout() {} }
});
vm.runInContext([
  'let depthQueryImagePromise = null;',
  ...['awaitRasterRequest', 'readDepthCogWithDeadline', 'getDepthQueryImage',
    'sampleDepthModelFromCog', 'sampleDepthModel'].map(extract)
].join('\n'), cog);
const sampleCog = (x, y) => cog.sampleDepthModel(
  cogLatitude - (y + 0.5) * cogYStep, cogLongitude + (x + 0.5) * cogXStep
);
assert.equal((await sampleCog(13,14)).elevation, 12, 'Nearby bulkhead remains selectable');
assert.equal((await sampleCog(13,10)).elevation, 2.25, 'Diagonal outside radius uses actual terrain');
assert.equal((await sampleCog(11,20)).featureDistanceFt, null, 'A nine-pixel horizontal offset can exceed 16 feet');
assert.equal((await sampleCog(20,20)).featureDistanceFt, 0);
assert.equal(await sampleCog(-1,20), null);
rasterStalled = true;
const stalledCog = sampleCog(20,20);
await new Promise(resolve => setImmediate(resolve));
cogTimer();
await assert.rejects(stalledCog, { name: 'TimeoutError' });
assert.equal(cogSignal.aborted, true);
assert.equal(openedCogs, 1, 'A full timeout is not retried automatically');
rasterStalled = false;
assert.equal((await sampleCog(20,20)).elevation, 12);
assert.equal(openedCogs, 2, 'A later user retry reopens the failed raster');

// Compile every inline script, so a small query fix cannot break application startup.
let scripts=0;
for(const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/\bsrc\s*=|application\/(?:ld\+)?json/i.test(match[1]))continue;
  new vm.Script(match[2],{filename:`index.html:inline-${++scripts}`});
}
if(process.argv.includes('--assets')){
  const url=overlay.depthQueryPngPath;
  if(/^https:\/\//.test(url)){
    assert.equal(new URL(url).origin,'https://hondrospj.github.io');
    const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
    assert.ok(response.ok,`Remote query grid HTTP ${response.status}`);
    const bytes=new Uint8Array(await response.arrayBuffer());
    assert.deepEqual(Array.from(bytes.slice(0,8)),[137,80,78,71,13,10,26,10]);
  }else{
    const local=path.resolve(root,decodeURIComponent(url.split('?')[0]));
    assert.ok(local.startsWith(root+path.sep),'Query file must stay in repository');
    const bytes=fs.readFileSync(local);
    assert.deepEqual(Array.from(bytes.subarray(0,8)),[137,80,78,71,13,10,26,10]);
  }
  for (const key of ['depthQueryWebpPath', 'developedQueryWebpPath']) {
    const [relative, version] = overlay[key].split('?v=');
    const local = path.resolve(root, decodeURIComponent(relative));
    assert.ok(local.startsWith(root + path.sep), 'Optimized query files stay in the application');
    const bytes = fs.readFileSync(local);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8L', 'Packed cells require lossless encoding');
    assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 16), version);
  }
}
console.log(`PASS depth-query geometry, sampling, no-data, fetch recovery, configuration, ${scripts} scripts`);

// A road exception may admit developed ground only after its native inlet path
// opens. Mark disconnected low terrain separately from dry high or no-data.
const hydraulics = vm.createContext({
  normalizeHydraulicPhase: value => value,
  getPenalizedConnectedDepth: stage => ({adjustedStage: stage - .5}),
  getDrainageDepthColor: () => [0, 75, 220],
  isWetRasterPixel: (catalog, offset) => catalog[offset + 3] === 225
});
vm.runInContext(extract('paintHalfFootDepth'), hydraulics);
const terrain = new Uint8Array([128, 38, 111, 255, 128, 58, 111, 255,
  128, 58, 111, 255, 128, 38, 255, 255, 0, 0, 0, 255, 128, 82, 132, 255]);
const land = new Uint8Array(terrain.length);
land[6] = 128;
land[10] = 128 + 64;
const roads = new Uint8Array(terrain.length);
roads[7] = roads[11] = 225;
const expectedAlphas = [
  [6.0, [205, 205, 205, 205, 0, 0]],
  [6.1, [225, 205, 225, 205, 0, 0]],
  [6.4, [225, 225, 225, 205, 0, 0]]
];
for (const [stage, alphas] of expectedAlphas) {
  const output = new Uint8Array(terrain.length);
  hydraulics.paintHalfFootDepth(terrain, land, roads, output, stage, 'filling');
  assert.deepEqual(Array.from(output.filter((_, i) => i % 4 === 3)), alphas);
}
console.log('PASS native half-foot barrier admission and routed road exception');
