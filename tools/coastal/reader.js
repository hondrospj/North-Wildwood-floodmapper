// Coastal raster reader. The timeline carries the published run and scenario.
// The browser selects a finished image, never a new hydraulic solution.
(() => {
  "use strict";
  const {town,base,gridId,width,height,gauge,station,offset} = {"town":"north","base":"https://floodmapperv1.b-cdn.net/ShorelySafe/NorthWildwood/coastal-v1/","gridId":"c1d814f426aaeb93c361177f","width":2186,"height":2824,"gauge":"01411360","station":"8535581","offset":-2.75};
  // The assembled North Wildwood map embeds the reviewed local bed grid.
  const water=typeof northWildwoodWater==="undefined"?null:northWildwoodWater;
  const runs = new Map(), labels = ["mean","lowEnd","highEnd"];
  const id = v => typeof v==="string" && /^[a-f0-9]{24}$/.test(v);
  let current, pending, catalog, gridPromise;
  async function json(path,timeout=20000) {
    const res = await fetch(base+path,{cache:"no-cache",signal:AbortSignal.timeout(timeout)});
    if(!res.ok) throw Error("Flood image manifest unavailable");
    return res.json();
  }
  function consistentV41(record) {
    if (!record || record.variant != null || record.issued_crest_hold != null ||
        (record.replay != null && record.replay !== false) ||
        (record.physical_paths != null && record.physical_paths !== 103)) return false;
    // Older V41 envelopes identify the fixed model by source and path count.
    // When they also declare weights, reject any contradictory product mix.
    const products = ["ifs", "eps", "aifs", "aifs_ens"];
    return [record.family_weights, record.v41_family_weights].every(weights =>
      weights == null || (Object.keys(weights).length === 4 &&
        products.every(product => weights[product] === 0.25)));
  }

  function validate(m,past=false) {
    const hour=3600000;
    const count=144;
    const steps=(count-1)*4+1;
    if(m.town!==town || m.gridId!==gridId || m.width!==width || m.height!==height ||
       !id(m.groupId)||!id(m.groundId)||m.queryWidth!==768||!Number.isInteger(m.queryHeight)||m.queryHeight<=0||m.queryHeight>512||
       m.folder!==(past?"past/"+gridId+"/":"cycles/"+m.run+"/")||
       Object.keys(m.frames).length!==(past?1757:steps*labels.length) ||
       !Object.values(m.frames).every(f=>id(f.depth)&&id(f.dynamic)&&id(f.query))) throw Error("Incompatible flood grid");
    if(water&&!water.compatible(m))throw Error("Open-water and municipal grids differ");
    if (current && m.groupId!==current.groupId) throw Error("Grid revision changed");
    if(past){
      // A complete count can still contain a duplicated phase under a wrong
      // name. Validate every key before caching the catalog for this session.
      for(const phase of ["rising","crest","ebb-2","ebb-6","ebb-12","ebb-24","peak"]){
        for(let n=-50;n<=200;n++)if(!m.frames[phase+"/"+n])throw Error("Missing historical frame");
      }
      return m;
    }
    const f=m.forecast, t=Date.parse(f.forecastStartUtc);
    const cycle=Date.parse(f.sourceCycleUtc),issued=Date.parse(f.issuedUtc);
    const end=Date.parse(f.forecastEndUtc);
    if(!consistentV41(m) || !consistentV41(f) ||
       f.sourceType!=="SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS" || f.weatherPaths!==103 ||
       f.sourceDatum!=="MLLW" || f.mapDatum!=="NAVD88" || !/^[0-9a-f]{64}$/.test(f.sourceCsvSha256) ||
       !Number.isFinite(cycle) || cycle%(6*hour)!==0 || cycle>Date.now() ||
       (f.petssCycleUtc!=null && Date.parse(f.petssCycleUtc)!==cycle) ||
       !(issued>=cycle && issued<=Date.now()+300000) || end<=Date.now() ||
       t!==cycle+hour ||
       !id(m.run)||f.usgsGaugeId!==gauge||f.stationId!==station||f.navd88OffsetFromMllwFt!==offset||
       !Number.isFinite(t)||end!==t+(count-1)*hour) throw Error("Wrong forecast station, datum or horizon");
    // Freshness timers use the legacy field even for V41-only manifests.
    f.petssCycleUtc=f.sourceCycleUtc;
    for(const scenario of labels){
      const rows=f.scenarioForecasts[scenario].hours;
      if(!Array.isArray(rows)||rows.length!==count)throw Error("Incomplete forecast");
      for(let n=0;n<steps;n++){
        if(!m.frames[scenario+"/"+(t/1000+n*900)])throw Error("Missing quarter hour");
        if(n%4===0){
          const row=rows[n/4];
          if(Date.parse(row.timeUtc)!==t+n*900000||!Number.isFinite(row.navd88StageFt)||Math.abs(row.navd88StageFt)>=50||
             !Number.isFinite(row.mllwStageFt)||Math.abs(row.navd88StageFt-row.mllwStageFt-offset)>0.000001||
             (scenario==="highEnd" && row.navd88StageFt<f.scenarioForecasts.lowEnd.hours[n/4].navd88StageFt))
            throw Error("Invalid forecast hour");
          row.coastalRun=m.run; row.coastalScenario=scenario;
        }
      }
    }
    if (!Array.isArray(f.hours) || f.hours.length!==count ||
        f.hours.some((row,i)=>row.timeUtc!==f.scenarioForecasts.mean.hours[i].timeUtc ||
          row.navd88StageFt!==f.scenarioForecasts.mean.hours[i].navd88StageFt ||
          row.mllwStageFt!==f.scenarioForecasts.mean.hours[i].mllwStageFt)) throw Error("V41 mean series differs");
    f.hours=f.scenarioForecasts.mean.hours;
    return m;
  }
  // Refresh an open map without interrupting historical views, playback or export.
  // Reuse the checked manifest instead of fetching an unverified second copy.
  let checkingCycle = false, handoff = null, resumeTimer;
  function idleForecast() {
    return !document.hidden && typeof forecastData !== "undefined" && forecastData &&
      currentDataMode === "forecast" && currentViewType === "forecast" &&
      !(typeof exportInProgress !== "undefined" && exportInProgress) &&
      !(typeof playTimer !== "undefined" && playTimer) &&
      loadForecast.pendingSelectionGeneration !== selectionGeneration &&
      document.body?.dataset.floodFrame !== "loading";
  }
  async function refreshVisibleCycle() {
    if (checkingCycle || !idleForecast()) return;
    checkingCycle = true;
    try {
      const before = forecastData, version = selectionGeneration, render = lastRenderToken;
      const next = await forecast();
      if (!idleForecast() || version !== selectionGeneration || render !== lastRenderToken ||
          before !== forecastData || next === before ||
          next.scenarioForecasts.mean.hours[0].coastalRun === before.scenarioForecasts.mean.hours[0].coastalRun) return;
      const selected = currentSeriesHours[currentHourIndex];
      const generation = ++selectionGeneration;
      handoff = next;
      const loaded = await loadForecast(selected, {forceRefresh:true, deferPhysicsCatalog:true,
        preserveForecastDay:true, generation});
      if (loaded === false || generation !== selectionGeneration || render !== lastRenderToken ||
          currentDataMode !== "forecast" || forecastData !== next || !currentSeriesHours.length) return;
      renderTopTides();
      await renderHour(currentHourIndex);
    } catch (error) {
      console.warn("Waiting for a complete forecast release", error.message);
    } finally {
      checkingCycle = false;
      handoff = null;
    }
  }
  if (typeof window.setInterval === "function" && typeof document.addEventListener === "function") {
    const resume = () => {
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(refreshVisibleCycle, 500);
    };
    window.setInterval(refreshVisibleCycle, 5*60*1000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("click", event => {
      if (event.target?.closest?.("#forecastDataBtn")) resume();
    });
  }

  function forecast() {
    if(handoff)return Promise.resolve(handoff);
    if(!pending) pending=json("current.json?v="+Math.floor(Date.now()/60000)).then(raw=>{
      const p=validate(raw);
      if(current){
        const before=current.forecast, after=p.forecast;
        const delta=Date.parse(after.sourceCycleUtc)-Date.parse(before.sourceCycleUtc);
        if(p.run===current.run || delta<0 || (delta===0 &&
            (after.hours.length<before.hours.length || (after.hours.length===before.hours.length &&
            Date.parse(after.issuedUtc)<Date.parse(before.issuedUtc)))))return before;
      }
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
  function frameLevel(entry,key){
    return entry?.coastalRun?getStageValue(entry):Number(key.split("/")[1])/10;
  }
  function tidalDepth(point,entry,phase,stage){
    const level=(entry&&getStageValue(entry))??stage;
    if(!Number.isFinite(level)||entry?.isMissingObservedHour||entry?.isMissingTimelineFrame)return null;
    const key=keyFor(entry,phase,level);
    if(entry?.coastalRun&&!runs.get(entry.coastalRun)?.frames[key])return null;
    return water.depth(point.bedMillift,frameLevel(entry,key));
  }
  function display(){return currentFloodLayer?._floodmapperFrame;}
  async function overlay(mode,stage,phase,entry,series,isCurrent){
    const {pack,row,key}=await lookup(entry,phase,stage);
    if(typeof isCurrent==="function"&&!isCurrent())return null;
    if(!["depth","dynamic"].includes(mode))throw Error("Unrecognized overlay mode");
    for(const ext of [".webp",".png"]){
      const filename=row[mode]+ext,url=base+pack.folder+filename;
      const [image,table]=await Promise.all([
        getDrainageRasterImage(url),water?depthTable(entry,phase,stage):null
      ]);
      if(typeof isCurrent==="function"&&!isCurrent())return null;
      if(image?.naturalWidth===width && image.naturalHeight===height){
        const level=frameLevel(entry,key);
        if(!water)return {url,image,filename,modelStageFt:level};
        const result=await water.overlay(image,url,level,mode,row.query,group=>groupDepth(table,group));
        return typeof isCurrent==="function"&&!isCurrent()?null:result;
      }
    }
    throw Error("No verified image for "+key);
  }
  async function verifyBytes(bytes,digest){
    const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    const actual=Array.from(hash.subarray(0,12),x=>x.toString(16).padStart(2,"0")).join("");
    if(actual!==digest)throw Error("Numeric flood grid checksum mismatch");
  }
  async function pixels(url,w,h,digest,{rgb=false,timeout=30000}={}){
    const response=await fetch(url,{signal:AbortSignal.timeout(timeout)});
    if(!response.ok)throw Error("Depth raster missing");
    const blob=await response.blob();
    if(!rgb)await verifyBytes(await blob.arrayBuffer(),digest);
    const bi=await createImageBitmap(blob,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
    const canvas=document.createElement("canvas");
    try{
      if(bi.width!==w||bi.height!==h)throw Error("Depth grid dimensions differ");
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(bi,0,0);
      const data=ctx.getImageData(0,0,w,h).data;
      if(rgb){
        // build_raster_catalog.cjs names group and ground grids by their
        // original RGB triples, not their compressed PNG representations.
        const plane=new Uint8Array(data.length/4*3);
        for(let i=0,j=0;i<data.length;i+=4){
          plane[j++]=data[i];plane[j++]=data[i+1];plane[j++]=data[i+2];
        }
        await verifyBytes(plane,digest);
      }
      return data;
    }finally{bi.close();canvas.width=canvas.height=0;}
  }
  function terrain() {
    if(!gridPromise)gridPromise=Promise.resolve(current||past()).then(async p=>{
      const root=base+p.folder;
      const [groups,values]=await Promise.all([
        pixels(root+p.groupId+".png",width,height,p.groupId,{rgb:true}),
        pixels(root+p.groundId+".png",width,height,p.groundId,{rgb:true})
      ]);
      return {width,height,values,groups};
    }).catch(err=>{gridPromise=null;throw err;});
    return gridPromise;
  }
  const tables=new Map();
  async function depthTable(entry,phase,stage){
    const {pack,row}=await lookup(entry,phase,stage);
    const url=base+pack.folder+row.query+".png";
    if(!tables.has(url)){
      const request=pixels(url,pack.queryWidth,pack.queryHeight,row.query).catch(e=>{
        if(tables.get(url)===request)tables.delete(url);
        throw e;
      });
      tables.set(url,request);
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
    const {entry,phase,stage}=frame;
    const [{groups,width},table,grid]=await Promise.all([terrain(),depthTable(entry,phase,stage),water?.grid()]);
    // Match overlay(): forecasts carry the exact level, while past and
    // modeled rasters use the level of the selected catalog frame.
    const level=grid?frameLevel(entry,keyFor(entry,phase,getStageValue(entry)??stage)):null;
    const readGroup=group=>groupDepth(table,group);
    let covered=0,wet=0,maxDepth=0;
    for(const [y,spans] of footprint.rows){
      for(const [start,end] of spans){
        for(let x=start;x<end;x++){
          const pixel=y*width+x;
          const code=grid?.bed[pixel];
          const group=groupAt(groups,pixel*4);
          if(!code&&!group)continue;
          const depth=code?water.cellDepth(code,level,readGroup):readGroup(group);
          if(!Number.isFinite(depth))throw Error("Parcel water depth unavailable");
          covered++;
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
    const index=xy.y*width+xy.x;
    const code=water?(await water.grid()).bed[index]:0;
    if(code){
      const bedMillift=code&65535;
      const point={bedMillift,elevation:-bedMillift/1000,group:code>>>16};
      if(point.group){
        point.cache=new Map();
        await read(point,f.entry,f.phase,f.stage);
      }
      return point;
    }
    const g=await terrain(),i=index*4;
    const group=groupAt(g.groups,i);
    if(!group)return null;
    const point={group,cache:new Map(),elevation:(g.values[i]*256+g.values[i+1]-32768)/10};
    await read(point,f.entry,f.phase,f.stage);
    return point;
  }
  function depth(point,entry,phase,stage){
    if(point?.bedMillift&&!point.group)return tidalDepth(point,entry,phase,stage);
    if(!point?.cache)return null;
    const key=(entry?.coastalRun||"past")+"/"+keyFor(entry,phase,(entry&&getStageValue(entry))??stage);
    if(point.cache.has(key)){
      const raw=point.cache.get(key);
      return point.bedMillift?water.routedDepth(point.bedMillift,raw):raw;
    }
    const f=display();
    read(point,entry,phase,stage).then(()=>{if(f===display()&&f?.entry===entry)updatePersistentDepthQueryPopup();}).catch(()=>{});
    return null;
  }
  function shown(point){
    const f=display();
    return f?depth(point,f.entry,f.phase,f.stage):null;
  }
  // Each column holds a group's original depth bytes for the entire model run.
  // Keep just two decoded blocks (~5.3 MiB), including in-flight requests.
  const indexes=new WeakMap(), blocks=new Map();
  function pointIndex(pack){
    if(!indexes.has(pack)){
      const request=json(pack.folder+"points-v1.json",3000).then(index=>{
        const count=Math.ceil(pack.queryWidth*pack.queryHeight/2048);
        if(index.version!==1||index.run!==pack.run||index.gridId!==pack.gridId||
           index.groupId!==pack.groupId||index.forecastStartUtc!==pack.forecast.forecastStartUtc||
           index.steps!==(pack.forecast.hours.length-1)*4+1||index.blockSize!==2048||!labels.every(name=>{
             const list=index.scenarios?.[name];
             return Array.isArray(list)&&list.length===count&&list.every(id);
           }))throw Error("Incompatible point forecast");
        // Individual dry blocks can legitimately be shared. Identical sets
        // of blocks must agree for every input frame, not just the popup time.
        const first=Date.parse(pack.forecast.forecastStartUtc)/1000;
        for(const [i,a] of labels.entries())for(const b of labels.slice(i+1)){
          if(!index.scenarios[a].every((hash,j)=>hash===index.scenarios[b][j]))continue;
          for(let t=0;t<index.steps;t++){
            const suffix="/"+(first+900*t);
            if(pack.frames[a+suffix].query!==pack.frames[b+suffix].query)throw Error("Point forecast scenario mismatch");
          }
        }
        return index;
      }).catch(error=>{indexes.delete(pack);throw error;});
      indexes.set(pack,request);
    }
    return indexes.get(pack);
  }
  async function prepareForecast(point,entries){
    const {coastalRun:run,coastalScenario:scenario}=entries[0];
    const pack=runs.get(run);
    if(!pack||!labels.includes(scenario)||!Number.isInteger(point.group)||point.group<=0||
       point.group>=pack.queryWidth*pack.queryHeight)return false;
    const start=Date.parse(pack.forecast.forecastStartUtc);
    const slots=[];
    for(const e of entries){
      const t=(entryTimeMs(e)-start)/900000;
      if(e.coastalRun!==run||e.coastalScenario!==scenario||!Number.isInteger(t)||t<0||t>(pack.forecast.hours.length-1)*4)return false;
      slots.push([run+"/"+keyFor(e),t]);
    }
    const index=await pointIndex(pack);
    const hash=index.scenarios[scenario][Math.floor(point.group/index.blockSize)];
    const url=base+pack.folder+hash+".png";
    if(!blocks.has(url)){
      const request=pixels(url,index.blockSize,index.steps,hash,{timeout:5000}).catch(error=>{
        if(blocks.get(url)===request)blocks.delete(url);
        throw error;
      });
      blocks.set(url,request);
      if(blocks.size>2)blocks.delete(blocks.keys().next().value);
    }
    const table=await blocks.get(url);
    const column=point.group%index.blockSize;
    const readings=slots.map(([key,t])=>[key,groupDepth(table,t*index.blockSize+column)]);
    // Reject the entire block if a value disagrees with a prior popup reading.
    if(readings.some(([key,d])=>point.cache.has(key)&&point.cache.get(key)!==d))return false;
    for(const [key,d] of readings)point.cache.set(key,d);
    return true;
  }
  async function prepare(point,location,entries){
    // Direct tidal points need no query. Delayed cells cache the original
    // depth bytes, then depth() applies each pixel's bed exactly once.
    if(!point?.cache)return;
    const valid=entries.filter(e=>e&&!e.isMissingObservedHour&&!e.isMissingTimelineFrame&&Number.isFinite(getStageValue(e)));
    if(valid.length>1&&valid[0].coastalRun){
      try{
        if(await prepareForecast(point,valid))return;
      }catch(error){
        // Older runs and a failed optional download retain the original query path.
        console.warn("Using individual depth tables for this forecast.",error);
      }
    }
    let i=0;
    async function worker(){
      while(i<valid.length){
        const e=valid[i++];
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
