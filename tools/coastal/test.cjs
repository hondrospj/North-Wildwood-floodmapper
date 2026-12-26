// Run with Node 24. No network, GIS downloads or browser required.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const model=require("./model.cjs"),cfg=require("./config.json"),grid=require("./grid/grid.json");
const {forecastFrames}=require("./forecast_frames.cjs"),{validateForecastWindow}=require("./forecast_source.cjs");
require("./test_forecast_source.cjs");
require("./test_point_series.cjs");
require("./test_export_scene.cjs");
require("./test_export_render.cjs");
const root=path.resolve(__dirname,"../..");
assert.equal(grid.town,cfg.town);
for (const [name,checksum] of Object.entries(grid.hashes)) {
  const bytes=fs.readFileSync(path.join(__dirname,"grid",name));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),checksum);
}
const start=Date.UTC(2021,1,1,1), thresholds=cfg.thresholds.navd88;
const scenarios={};
for(const [name,add] of [["mean",0],["lowEnd",-0.2],["highEnd",0.2]]){
 const hours=Array.from({length:144},(_,i)=>({timeUtc:new Date(start+3600000*i).toISOString(),
   navd88StageFt:Math.max(-1,7-Math.abs(i-12)*1.5)+add}));
 scenarios[name]={hours};
}
for (const {hours} of Object.values(scenarios)) for (const row of hours) {
 row.mllwStageFt = row.navd88StageFt - cfg.datums.navd88OffsetFromMllwFt;
}
const f={sourceCycleUtc:new Date(start-3600000).toISOString(),issuedUtc:new Date(start+7*3600000).toISOString(),
 sourceType:"SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS",weatherPaths:103,hours:scenarios.mean.hours,
 mapDatum:"NAVD88",sourceDatum:"MLLW",stationId:cfg.site.petssGaugeId,usgsGaugeId:cfg.site.usgsGaugeId,
 sourceCsvSha256:"1".repeat(64),forecastStartUtc:scenarios.mean.hours[0].timeUtc,forecastEndUtc:scenarios.mean.hours[143].timeUtc,
 scenarioForecasts:scenarios,navd88OffsetFromMllwFt:cfg.datums.navd88OffsetFromMllwFt};
validateForecastWindow(f);
for (const bad of [{variant:"geps20"},{issued_crest_hold:{}},{replay:true},
 {family_weights:{ifs:.25,eps:.25,aifs:.25,geps:.25}},{weatherPaths:124},{sourceType:"other"},{sourceCycleUtc:f.forecastStartUtc},
 {forecastEndUtc:f.hours[142].timeUtc},{hours:f.hours.slice(1)},{stationId:"wrong"}]){
 assert.throws(()=>validateForecastWindow({...f,...bad}));
}
const seen=new Set(), curves={mean:[],highEnd:[],lowEnd:[]};
for(const {key,water} of forecastFrames(f,root,thresholds,{})){
 const d=water.depthAt(20,40,40,.5,model.travelMinutes(120),true);
 const ref=model.travelPoint([20,40,40,40,40,40,40],0,[120,120,120,1],0,water,.5);
 assert.equal(d,ref.model);assert.equal(water.depthAt(20,32767,32767,0,-1,false),0);
 curves[key.split("/")[0]].push(d);seen.add(key);
}
assert.equal(seen.size,1719);
for(const c of Object.values(curves)){
 assert.equal(c.length,573); assert.equal(c[0],0);assert.ok(c[48]>0);
 assert.ok(c[60]>c[36],"Routed water must remain on the falling tide");
 assert.ok(c[572]<c[60],"Retained water must eventually drain");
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
  const keyFor = reader.slice(reader.indexOf("  function keyFor("),reader.indexOf("  async function lookup("));
  const frameLevel = reader.slice(reader.indexOf("  function frameLevel("),reader.indexOf("  function tidalDepth("));
  const buildMeasure = new Function("terrain","depthTable","water","getStageValue","entryTimeMs",
    keyFor+frameLevel+measure+"return measureParcel;");
  const terrain = async () => ({groups,width:4});
  const measureParcel = buildMeasure(terrain,depthTable,null);
  const frame = {entry,phase:"draining",stage:3.5};
  const acrossParcel = await measureParcel({rows:new Map([[0,[[0,4]]]]),total:5},frame);
  assert.deepEqual(acrossParcel,{total:5,covered:3,wet:2,maxDepth:1.5});
  const dry = await measureParcel({rows:new Map([[0,[[1,2]]]]),total:1},frame);
  assert.deepEqual(dry,{total:1,covered:1,wet:0,maxDepth:0});
  const missing = await measureParcel({rows:new Map([[0,[[2,3]]]]),total:1},frame);
  assert.deepEqual(missing,{total:1,covered:0,wet:0,maxDepth:0});
  const water = new Function(fs.readFileSync(path.join(__dirname,"open_water.js"),"utf8")+
    "\nreturn northWildwoodWater;")();
  // A land cell, a dry channel, a direct tidal source and a delayed channel.
  // Tidal depths use the encoded bed and routing group, never a land placeholder.
  const bed = new Uint32Array([0,(1<<16)|25000,31712,(3<<16)|26989]);
  water.grid = async () => ({bed});
  table.set([2,41,0,255],4*3); // 0.553 ft above the channel placeholder
  const coastal = buildMeasure(terrain,async()=>table,water,e=>e.navd88StageFt,()=>0);
  const tide = -2.949469937;
  const forecast = {...frame,stage:tide,entry:{...entry,navd88StageFt:tide}};
  const cell = x => ({rows:new Map([[0,[[x,x+1]]]]),total:1});
  assert.equal((await coastal(cell(0),forecast)).maxDepth,1.5);
  assert.equal((await coastal(cell(1),forecast)).wet,0);
  assert.equal((await coastal(cell(2),forecast)).maxDepth,31.712+tide);
  assert.equal((await coastal(cell(3),forecast)).maxDepth.toFixed(3),"24.042");
  const past = {...forecast,entry:{navd88StageFt:tide}};
  assert.equal((await coastal(cell(2),past)).maxDepth,31.712-2.9);
  assert.deepEqual(await coastal({rows:new Map([[0,[[0,4]]]]),total:5},forecast),
    {total:5,covered:4,wet:3,maxDepth:31.712+tide});
  bed[2]=1500;
  assert.equal((await coastal(cell(2),forecast)).wet,0,"Shallow direct cells can dry out");
  console.log("Coastal parcel coverage, dry cells, flooded cells, and maximum depth checks passed");
}
testParcelCoverage().catch(error=>{
  console.error(error);
  process.exitCode=1;
});

require("./test_open_water.cjs");

// Exercise the chart's SVG builder without a DOM. A zero-tide year must not
// acquire the minimum visible bar height used for positive counts.
{
  const profile=fs.readFileSync(path.join(__dirname,"history/profile.js"),"utf8");
  const bars=/if\(showHistory\) \{[\s\S]+?(?=if\(projected\.length\))/.exec(profile)[0];
  const render=new Function("visible","x","y",`
    let svg="";
    const bar=4,showHistory=true;
    ${bars}
    return svg;
  `);
  const draw=counts=>render(counts.map((count,year)=>({year,count})),year=>year*10,count=>100-count);
  assert.equal(draw([null,0,0]),"");
  const mixed=draw([0,1,null,5]);
  assert.equal((mixed.match(/class="nh-bar"/g)||[]).length,2);
  assert.match(mixed,/x="8"[^>]*height="1.5"/);
  assert.match(mixed,/x="28"[^>]*height="5"/);
}
