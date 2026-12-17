// Coastal raster reader. The timeline carries the published run and scenario.
// The browser selects a finished image, never a new hydraulic solution.
(() => {
  "use strict";
  const {town,base,gridId,width,height,gauge,station,offset} = {"town":"north","base":"https://floodmapperv1.b-cdn.net/ShorelySafe/NorthWildwood/coastal-v1/","gridId":"c1d814f426aaeb93c361177f","width":2186,"height":2824,"gauge":"01411360","station":"8535581","offset":-2.75};
  const runs = new Map(), labels = ["mean","lowEnd","highEnd"];
  const id = v => typeof v==="string" && /^[a-f0-9]{24}$/.test(v);
  let current, pending, catalog, gridPromise;
  async function json(path) {
    const res = await fetch(base+path,{cache:"no-cache",signal:AbortSignal.timeout(20000)});
    if(!res.ok) throw Error("Flood image manifest unavailable");
    return res.json();
  }
  function validate(m,past=false) {
    if(m.town!==town || m.gridId!==gridId || m.width!==width || m.height!==height ||
       !id(m.groupId)||!id(m.groundId)||m.queryWidth!==768||!(m.queryHeight>0&&m.queryHeight<8192)||
       m.folder!==(past?"past/"+gridId+"/":"cycles/"+m.run+"/")||
       Object.keys(m.frames).length!==(past?1757:1011) ||
       !Object.values(m.frames).every(f=>id(f.depth)&&id(f.dynamic)&&id(f.query))) throw Error("Incompatible flood grid");
    if (current && m.groupId!==current.groupId) throw Error("Grid revision changed");
    if(past) return m;
    const f=m.forecast, t=Date.parse(f.forecastStartUtc);
    if(!id(m.run)||f.usgsGaugeId!==gauge||f.stationId!==station||f.navd88OffsetFromMllwFt!==offset||
       !Number.isFinite(t)||Date.parse(f.forecastEndUtc)-t!==84*3600000) throw Error("Wrong forecast station, datum or horizon");
    for(const scenario of labels){
      const rows=f.scenarioForecasts[scenario].hours;
      if(rows.length!==85)throw Error("Incomplete forecast");
      for(let n=0;n<=336;n++){
        if(!m.frames[scenario+"/"+(t/1000+n*900)])throw Error("Missing quarter hour");
        if(n%4===0){
          const row=rows[n/4];
          if(Date.parse(row.timeUtc)!==t+n*900000||!Number.isFinite(row.navd88StageFt))throw Error("Invalid forecast hour");
          row.coastalRun=m.run; row.coastalScenario=scenario;
        }
      }
    }
    f.hours=f.scenarioForecasts.mean.hours;
    return m;
  }
  function forecast() {
    if(!pending) pending=json("current.json?v="+Math.floor(Date.now()/60000)).then(raw=>{
      const p=validate(raw);
      if(current && Date.parse(p.forecast.forecastStartUtc)<Date.parse(current.forecast.forecastStartUtc))return current.forecast;
      runs.set(p.run,p);current=p;
      if(runs.size>3)runs.delete(runs.keys().next().value);
      return p.forecast;
    }).finally(()=>{pending=null;});
    return pending;
  }
  function past(){
    if(!catalog)catalog=json("past/"+gridId+"/catalog.json").then(m=>validate(m,true)).catch(err=>{catalog=null;throw err;});
    return catalog;
  }
  function keyFor(entry,phase,level) {
    if(entry?.coastalRun)return entry.coastalScenario+"/"+entryTimeMs(entry)/1000;
    const tenths=Math.min(200,Math.max(-50,Math.floor(level*10+0.5+1e-9)));
    const peak=entry?.isDailyPeakOnly||entry?.isHistoricalCrestOnly||entry?.observationInterval==="crest"||
        (entry?.isOfficialCrestFrame&&!entry.timeUtc);
    let family=peak?"peak":phase==="filling"?"rising":"crest";
    if(!peak && phase?.startsWith("draining") && Number.isFinite(entry?.hydraulicCrestStageFt)) {
      const delta=Math.max(0,entry.hydraulicCrestStageFt-level);
      let closest=0;
      for(const d of [0.2,0.6,1.2,2.4])if(Math.abs(d-delta)<Math.abs(closest-delta))closest=d;
      if(closest)family="ebb-"+Math.round(10*closest);
    }
    return family+"/"+tenths;
  }
  async function lookup(entry,phase,stage){
    const level=(entry && getStageValue(entry))??stage;
    if(!Number.isFinite(level))throw Error("No water-level data for this time");
    const key=keyFor(entry,phase,level);
    const pack=entry?.coastalRun?runs.get(entry.coastalRun):await past();
    const row=pack?.frames[key];
    if(!row)throw Error("No published raster for "+key);
    return {pack,row,key};
  }
  function display(){return currentFloodLayer?._floodmapperFrame;}
  async function overlay(mode,stage,phase,entry,series,isCurrent){
    const {pack,row,key}=await lookup(entry,phase,stage);
    if(typeof isCurrent==="function"&&!isCurrent())return null;
    if(!["depth","dynamic"].includes(mode))throw Error("Unrecognized overlay mode");
    for(const ext of [".webp",".png"]){
      const filename=row[mode]+ext,url=base+pack.folder+filename;
      const image=await getDrainageRasterImage(url);
      if(typeof isCurrent==="function"&&!isCurrent())return null;
      if(image?.naturalWidth===width && image.naturalHeight===height)
        return {url,image,filename,modelStageFt:entry?.coastalRun?getStageValue(entry):Number(key.split("/")[1])/10};
    }
    throw Error("No verified image for "+key);
  }
  async function pixels(url,w,h){
    const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error("Depth raster missing");
    const bi=await createImageBitmap(await response.blob(),{colorSpaceConversion:"none",premultiplyAlpha:"none"});
    const canvas=document.createElement("canvas");
    try{
      if(bi.width!==w||bi.height!==h)throw Error("Depth grid dimensions differ");
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(bi,0,0);
      return ctx.getImageData(0,0,w,h).data;
    }finally{bi.close();canvas.width=canvas.height=0;}
  }
  function terrain() {
    if(!gridPromise)gridPromise=Promise.resolve(current||past()).then(async p=>{
      const root=base+p.folder;
      const groups=await pixels(root+p.groupId+".png",width,height);
      const values=await pixels(root+p.groundId+".png",width,height);
      return {width,height,values,groups};
    }).catch(err=>{gridPromise=null;throw err;});
    return gridPromise;
  }
  const tables=new Map();
  async function depthTable(entry,phase,stage){
    const {pack,row}=await lookup(entry,phase,stage);
    const url=base+pack.folder+row.query+".png";
    if(!tables.has(url)){
      tables.set(url,pixels(url,pack.queryWidth,pack.queryHeight).catch(e=>{tables.delete(url);throw e;}));
      if(tables.size>5)tables.delete(tables.keys().next().value);
    }
    return tables.get(url);
  }
  function groupAt(groups,index){
    return (groups[index]*256+groups[index+1])*256+groups[index+2];
  }
  function groupDepth(table,group){
    const index=4*group;
    if(index+1>=table.length)throw Error("Invalid depth index");
    return (table[index]*256+table[index+1])/1000;
  }
  async function read(point,entry,phase,stage){
    const key=keyFor(entry,phase,(entry&&getStageValue(entry))??stage);
    const cacheKey=(entry?.coastalRun||"past")+"/"+key;
    if(point.cache.has(cacheKey))return point.cache.get(cacheKey);
    const depth=groupDepth(await depthTable(entry,phase,stage),point.group);
    point.cache.set(cacheKey,depth);
    return depth;
  }
  async function measureParcel(footprint,frame){
    if(!footprint.rows.size)return {total:footprint.total,covered:0,wet:0,maxDepth:0};
    const [{groups,width},table]=await Promise.all([terrain(),depthTable(frame.entry,frame.phase,frame.stage)]);
    let covered=0,wet=0,maxDepth=0;
    for(const [y,spans] of footprint.rows){
      for(const [start,end] of spans){
        for(let x=start;x<end;x++){
          const group=groupAt(groups,(y*width+x)*4);
          if(!group)continue;
          covered++;
          const depth=groupDepth(table,group);
          if(depth>0)wet++;
          maxDepth=Math.max(maxDepth,depth);
        }
      }
    }
    return {total:footprint.total,covered,wet,maxDepth};
  }
  async function sample(lat,lon){
    const f=display(); if(!f)return null;
    const project=currentFloodLayer?._worldFileAffine?latLngToWorldFilePixel:latLngToDepthQueryPixel;
    const xy=project(lat,lon,width,height);
    if(!xy||xy.x<0||xy.x>=width||xy.y<0||xy.y>=height)return null;
    const g=await terrain(),i=(xy.y*width+xy.x)*4;
    const group=groupAt(g.groups,i);
    if(!group)return null;
    const point={group,cache:new Map(),elevation:(g.values[i]*256+g.values[i+1]-32768)/10};
    await read(point,f.entry,f.phase,f.stage);
    return point;
  }
  function depth(point,entry,phase,stage){
    if(!point?.cache)return null;
    const key=(entry?.coastalRun||"past")+"/"+keyFor(entry,phase,(entry&&getStageValue(entry))??stage);
    if(point.cache.has(key))return point.cache.get(key);
    const f=display();
    read(point,entry,phase,stage).then(()=>{if(f===display()&&f?.entry===entry)updatePersistentDepthQueryPopup();}).catch(()=>{});
    return null;
  }
  function shown(point){
    const f=display();
    return f?depth(point,f.entry,f.phase,f.stage):null;
  }
  async function prepare(point,location,entries){
    if(!point?.cache)return;
    let i=0;
    async function worker(){
      while(i<entries.length){
        const e=entries[i++];
        if(!e||e.isMissingObservedHour||e.isMissingTimelineFrame||!Number.isFinite(getStageValue(e)))continue;
        const f=display();
        await read(point,e,e===f?.entry?f.phase:e.hydraulicPhase,getStageValue(e));
      }
    }
    await Promise.all(Array.from({length:4},worker));
  }
  const original=applyTownConfig;
  applyTownConfig=function(c){
    const result=original.apply(this,arguments);
    const previousFetch=fetchJson;
    fetchJson=function(url,options){return url===FORECAST_URL?forecast():previousFetch.apply(this,arguments);};
    window.floodmapperLoadTownForecast=forecast;
    if(town==="crest")window.loadCrestForecast=forecast;
    if(town==="stone")StoneHarborAtlas.forecast=forecast;
    if(town==="north")window.floodmapperStartupForecast={url:FORECAST_URL,load:forecast};
    if(typeof physicsForecastApplies==="function")physicsForecastApplies=()=>false;
    if(typeof physicsManifestMatchesForecastCycle==="function")physicsManifestMatchesForecastCycle=()=>false;
    getHydraulicOverlayRecord=overlay;
    getOverlayStage=value=>Number.isFinite(value)?Math.max(-5,Math.min(20,value)):null;
    sampleDepthModel=sample;
    getDepthQueryGrid=terrain;
    getDepthQueryDisplayDepth=shown;
    if(typeof readDisplayedPointDepth==="function")readDisplayedPointDepth=(_,p)=>shown(p);
    if(typeof prepareStreetRetentionSample==="function")prepareStreetRetentionSample=prepare;
    if(typeof getPointDepthForHydraulicEntry==="function")getPointDepthForHydraulicEntry=(p,e)=>
      e===display()?.entry?shown(p):depth(p,e,e?.hydraulicPhase,getStageValue(e));
    if(window.floodmapperHydraulicCatalog) Object.assign(window.floodmapperHydraulicCatalog,{
      getHydraulicOverlayRecord:overlay,getOverlayStage,sample,townDepth:shown});
    window.coastalRasterMap={town,gridId,width,height,forecast,past,keyFor,lookup,overlay,sample,shown,prepare,measureParcel};
    return result;
  };
})();
