// Run with Node 24. No network, GIS downloads or browser required.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const model=require("./model.cjs"),cfg=require("./config.json"),grid=require("./grid/grid.json");
const {forecastFrames}=require("./forecast_frames.cjs"),{validateForecastWindow}=require("./forecast_source.cjs");
require("./test_point_series.cjs");
require("./test_export_scene.cjs");
require("./test_export_render.cjs");
const root=path.resolve(__dirname,"../..");
assert.equal(grid.town,cfg.town);
for (const [name,checksum] of Object.entries(grid.hashes)) {
  const bytes=fs.readFileSync(path.join(__dirname,"grid",name));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),checksum);
}
const start=Date.UTC(2021,1,1), thresholds=cfg.thresholds.navd88;
const scenarios={};
for(const [name,add] of [["mean",0],["lowEnd",-0.2],["highEnd",0.2]]){
 const hours=Array.from({length:85},(_,i)=>({timeUtc:new Date(start+3600000*i).toISOString(),
   navd88StageFt:Math.max(-1,7-Math.abs(i-12)*1.5)+add}));
 scenarios[name]={hours};
}
const f={forecastStartUtc:scenarios.mean.hours[0].timeUtc,forecastEndUtc:scenarios.mean.hours[84].timeUtc,
 scenarioForecasts:scenarios,navd88OffsetFromMllwFt:cfg.datums.navd88OffsetFromMllwFt};
validateForecastWindow(f);
const seen=new Set(), curves={mean:[],highEnd:[],lowEnd:[]};
for(const {key,water} of forecastFrames(f,root,thresholds,{})){
 const d=water.depthAt(20,40,40,.5,model.travelMinutes(120),true);
 const ref=model.travelPoint([20,40,40,40,40,40,40],0,[120,120,120,1],0,water,.5);
 assert.equal(d,ref.model);assert.equal(water.depthAt(20,32767,32767,0,-1,false),0);
 curves[key.split("/")[0]].push(d);seen.add(key);
}
assert.equal(seen.size,1011);
for(const c of Object.values(curves)){
 assert.equal(c.length,337); assert.equal(c[0],0);assert.ok(c[48]>0);
 assert.ok(c[60]>c[36],"Routed water must remain on the falling tide");
 assert.ok(c[336]<c[60],"Retained water must eventually drain");
}
assert.ok(curves.highEnd[48]>curves.lowEnd[48]);
scenarios.highEnd.hours.pop();assert.throws(()=>validateForecastWindow(f));
console.log(cfg.site.name,seen.size,"clock, grid integrity, travel, recession and incomplete-run checks passed");

// The visible color and transparency do not encode hydraulic coverage or depth.
// Exercise the same packed group and depth bytes used by the production reader.
async function testParcelCoverage() {
  const reader = fs.readFileSync(path.join(__dirname,"reader.js"),"utf8");
  const measure = /  function groupAt[\s\S]+?(?=  async function sample)/.exec(reader)[0];
  const groups = Uint8Array.from([1,0,1,255, 0,0,1,255, 0,0,0,255, 0,0,2,255]);
  const table = new Uint8Array(4*65538);
  table.set([0,1,0,255],4*2);
  table.set([5,220,0,255],4*65537);
  const entry = {coastalRun:"run",coastalScenario:"highEnd"};
  const depthTable = async (...args) => {
    assert.deepEqual(args,[entry,"draining",3.5]);
    return table;
  };
  const measureParcel = new Function("terrain","depthTable",measure+"return measureParcel;")(
    async () => ({groups,width:4}),depthTable
  );
  const frame = {entry,phase:"draining",stage:3.5};
  const acrossParcel = await measureParcel({rows:new Map([[0,[[0,4]]]]),total:5},frame);
  assert.deepEqual(acrossParcel,{total:5,covered:3,wet:2,maxDepth:1.5});
  const dry = await measureParcel({rows:new Map([[0,[[1,2]]]]),total:1},frame);
  assert.deepEqual(dry,{total:1,covered:1,wet:0,maxDepth:0});
  const missing = await measureParcel({rows:new Map([[0,[[2,3]]]]),total:1},frame);
  assert.deepEqual(missing,{total:1,covered:0,wet:0,maxDepth:0});
  console.log("Coastal parcel coverage, dry cells, flooded cells, and maximum depth checks passed");
}
testParcelCoverage().catch(error=>{
  console.error(error);
  process.exitCode=1;
});

require("./test_open_water.cjs");
