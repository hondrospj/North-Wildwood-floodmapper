// Regression for the Allen Drive channel at the Dec 17, 2026, 8 PM EST forecast.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const assert=require('node:assert/strict'), zlib=require('node:zlib'), crypto=require('node:crypto');
const input=name=>fs.readFileSync(path.join(__dirname,name));
const read=name=>zlib.gunzipSync(input('grid/'+name+'.gz'));
const bed=read('open-water'), routes=read('routes'), masks=read('masks');
const cells=2186*2824;
assert.equal(bed.length,cells*2);
assert.equal(crypto.createHash('sha256').update(bed).digest('hex'),'c49b0ba6465daf0e2b46cef5c6a3d86c95268e387d5ce73cb289d464517d10b7');
let count=0;
for(let i=0;i<cells;i++){
  if(!bed.readUInt16LE(2*i))continue;
  count++;
  assert.equal(masks[i],0);
  assert.notEqual(routes.readInt16LE(8*i),-32768);
  assert.ok(routes.readInt16LE(8*i+2)<=0);
  assert.equal(routes.readInt16LE(8*i+6),0);
}
assert.equal(count,440618);
const api=vm.runInNewContext(input('open_water.js').toString()+'\nnorthWildwoodWater;', {DRAINAGE_STAGE_COLORS:[[244,167,66]]});
const index=523*2186+1443, b=bed.readUInt16LE(index*2), tide=-2.949469937;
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
console.log('North Wildwood open-water mask, numeric bed, depth raster and stage checks passed');
