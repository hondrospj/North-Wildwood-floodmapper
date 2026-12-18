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
const api=vm.runInNewContext(input('open_water.js').toString()+'\nnorthWildwoodWater;', {DRAINAGE_STAGE_COLORS:[[244,167,66]]});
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
api.paint(pixels,[0,b,1500],[1,2],tide,'depth');
assert.deepEqual([...pixels],[17,17,17,17,28,50,127,225,0,0,0,0]);
api.paint(pixels,[0,b,1500],[1,2],tide,'dynamic');
assert.deepEqual([...pixels],[17,17,17,17,244,167,66,225,0,0,0,0]);
const channel=bed.readUInt32LE((938*2186+1526)*4);
assert.equal(channel>>>16,18386);
assert.equal(channel&65535,26989);
assert.equal(api.routedDepth(channel&65535,0.553).toFixed(3),'24.042');
assert.equal(api.routedDepth(channel&65535,0),0);
assert.equal(api.routedDepth(channel&65535,null),null);
api.paint(pixels,[channel,0,0],[0],tide,'depth',group=>{
  assert.equal(group,18386);return .553;
});
assert.deepEqual([...pixels.slice(0,4)],[25,65,147,225]);
console.log('North Wildwood open-water mask, numeric bed, depth raster and stage checks passed');
