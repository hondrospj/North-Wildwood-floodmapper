// Regression for the Allen Drive channel at the Dec 17, 2026, 8 PM EST forecast.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const assert=require('node:assert/strict'), zlib=require('node:zlib'), crypto=require('node:crypto');
const input=name=>fs.readFileSync(path.join(__dirname,name));
const read=name=>zlib.gunzipSync(input('grid/'+name+'.gz'));
const bed=read('open-water'), routes=read('routes'), masks=read('masks');
const cells=2186*2824;
assert.equal(bed.length,cells*4);
assert.equal(crypto.createHash('sha256').update(bed).digest('hex'),'b3203c2ea23f08956a0fb6a8ae723148a2e96550ca5cbc4122779a236ef50f55');
let count=0,delayed=0;
for(let i=0;i<cells;i++){
  const code=bed.readUInt32LE(i*4);
  if(!code)continue;
  assert.ok(code&65535);
  count++;
  assert.equal(masks[i],0);
  assert.notEqual(routes.readInt16LE(8*i),-32768);
  assert.ok(routes.readInt16LE(8*i+2)<=0);
  if(code>>>16){
    delayed++;
    for(let n=0;n<3;n++)assert.equal(routes.readInt16LE(8*i+n*2),-35);
    const travel=routes.readInt16LE(8*i+6);
    assert.ok(travel>0&&travel<32767);
  }else assert.equal(routes.readInt16LE(8*i+6),0);
}
assert.equal(count,486084);
assert.equal(delayed,45466);
// Exercise the same palette and lookup as the deployed browser, and compare
// them with the actual bands and RGBA bytes used to publish land images.
const palette=input('../app/runtime/07-image-loading.js').toString()
  .match(/const DRAINAGE_DEPTH_BREAKS_FT[\s\S]*?(?=const DRAINAGE_RASTER_IMAGE_CACHE_LIMIT)/)[0];
const lookup=input('../app/runtime/08-filling-and-drainage.js').toString()
  .match(/function getDrainageDepthColor[\s\S]*?(?=function getDrainageStageColor)/)[0];
const source=input('open_water.js').toString().replace('__OPEN_WATER_GZIP__',input('grid/open-water.gz').toString('base64'));
const app={Blob,atob,DecompressionStream};
const api=vm.runInNewContext([palette,lookup,source,'northWildwoodWater;'].join('\n'),app);
const catalog=input('build_raster_catalog.cjs').toString();
const landColor=vm.runInNewContext([
  catalog.match(/const breaks = [\s\S]*?(?=const thresholds)/)[0],
  catalog.match(/function band\([\s\S]*?(?=async function build)/)[0],
  'feet => colors[2 + band(feet,breaks)]'
].join('\n'));
const index=523*2186+1443, b=bed.readUInt16LE(index*4), tide=-2.949469937;
assert.equal(b,31712);
assert.equal(routes.readInt16LE(index*8),-35);
assert.equal(((tide+3.5)*12).toFixed(1),'6.6');
assert.equal(api.depth(b,tide).toFixed(2),'28.76');
assert.equal(api.depth(48351,20),68.351);
assert.equal(api.depth(1500,-2),0);
assert.equal(api.depth(b,null),null);
assert.equal(api.depth(0,2),null);
const pixels=new Uint8ClampedArray(12).fill(17);
api.paint(pixels,[b,1500],[1,2],tide,'depth');
assert.deepEqual([...pixels],[17,17,17,17,5,14,51,225,0,0,0,0]);
api.paint(pixels,[b,1500],[1,2],tide,'dynamic');
assert.deepEqual([...pixels],[17,17,17,17,244,167,66,225,0,0,0,0]);
const channel=bed.readUInt32LE((938*2186+1526)*4);
assert.equal(channel>>>16,18386);
assert.equal(channel&65535,26989);
assert.equal(api.routedDepth(channel&65535,0.553).toFixed(3),'24.042');
assert.equal(api.routedDepth(channel&65535,0),0);
assert.equal(api.routedDepth(channel&65535,null),null);
api.paint(pixels,[channel],[0],tide,'depth',group=>{
  assert.equal(group,18386);return .553;
});
assert.deepEqual([...pixels.slice(0,4)],[5,14,51,225]);
// A reported seam at adjacent 5 ft cells on the December 19 forecast.
const seam=bed.readUInt32LE((1435*2186+1057)*4);
assert.equal(bed.readUInt32LE((1435*2186+1056)*4),0);
assert.equal(seam>>>16,18388);
assert.equal(api.routedDepth(seam&65535,2.589).toFixed(3),'2.575');
pixels.set(landColor(2.589));
api.paint(pixels,[seam],[1],-0.911,'depth',()=>2.589);
assert.deepEqual([...pixels.slice(4,8)],[...pixels.slice(0,4)]);
for(const edge of [.1,.25,.5,1,1.5,2,2.5,3,4,5,25,50]){
  for(const offset of [-.001,0,.001]){
    const feet=edge+offset;
    pixels.set([99,212,113,205]);
    api.paint(pixels,[3500,(18388<<16)|3500],[1,2],feet-3.5,'depth',()=>feet);
    assert.deepEqual([...pixels],[99,212,113,205,...landColor(feet),...landColor(feet)]);
  }
}
// Exercise the production gzip path and deliberately split words across reads.
(async()=>{
  const grid=await api.grid();
  assert.strictEqual(await api.grid(),grid);
  assert.equal(grid.codes.byteLength+grid.cells.byteLength,count*8);
  for(let i=0;i<cells;i++)assert.equal(api.codeAt(grid,i),bed.readUInt32LE(i*4));
  const isolated=vm.runInNewContext(source.replace('return {grid,codeAt','return {decode,grid,codeAt')+';northWildwoodWater;',{...app});
  function reader(bytes) {
    let offset=0;
    return {async read(){
      if(offset>=bytes.length)return {done:true};
      const value=bytes.subarray(offset,offset+32771);
      offset+=value.length;
      return {value};
    }};
  }
  const split=await isolated.decode(reader(bed));
  assert.ok(Buffer.from(split.cells.buffer).equals(Buffer.from(grid.cells.buffer)));
  assert.ok(Buffer.from(split.codes.buffer).equals(Buffer.from(grid.codes.buffer)));
  await assert.rejects(isolated.decode(reader(bed.subarray(1))),/dimensions/);
  await assert.rejects(isolated.decode(reader(Buffer.alloc(bed.length))),/coverage/);
  const band=new Uint8ClampedArray(8).fill(77);
  api.paint(band,[12000,b,1500],[0,900,901],tide,'depth',null,1,3,900);
  assert.deepEqual([...band],[5,14,51,225,0,0,0,0]);
  console.log('North Wildwood open-water checks passed for every packed cell, palette and split-word decoding');
})().catch(error=>{console.error(error);process.exitCode=1;});
