import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const s=fs.readFileSync(new URL('../assets/3d/north-wildwood-3d.js', import.meta.url),'utf8');
function fn(n){const start=s.search(new RegExp('^  (?:async )?function '+n+'\\(','m'));assert(start>=0);const end=s.indexOf('\n  }',start)+4;return s.slice(start,end);}
const classes=new Set();const body={dataset:{},classList:{add:n=>classes.add(n),remove:n=>classes.delete(n)}};
const ctx={glMap:null,glMapPromise:null,glStyleReady:false,mapStylePromise:null,buildingDataPromise:null,document:{body,getElementById:()=>({})},map:null,window:{setTimeout,clearTimeout},console:{warn:()=>{}},MAP_MAX_ZOOM:20,DEFAULT_PITCH:0,DEFAULT_BEARING:0,TERRAIN_EXAGGERATION:4,loadMapLibreRuntime:async()=>{},load3dStyle:async()=>({}),syncBuildings3d:async()=>{throw Error('building request failed')},maplibregl:{Map:class{on(){} once(n,cb){cb()}getPitch(){return 0}remove(){this.removed=true}}}};
for(const n of ['schedulePersistentNavControlSync','syncFloodPresentationMode','syncPersistentNavControl','addCore3dLayers','wire3dInteractions','wire3dContextRecovery','syncBoundary3d','syncFloodLayer3d','syncSatellite3d','syncRoadLabels3d','syncParcels3d','syncNsi3d','updateDiagnostics','suspendLeafletVisualLayers'])ctx[n]=()=>{};
ctx.retryFloodRecovery3d=()=>Promise.resolve(false);
ctx.disposePendingFloodFrame3d=()=>{};
vm.createContext(ctx);vm.runInContext(fn('ensure3dMap'),ctx);await ctx.ensure3dMap();assert.equal(ctx.glMap,null);assert(!classes.has('map-3d-ready'));
assert.equal(ctx.retryFloodRecovery3d,null,'Startup rollback cannot retain a retired map recovery action');
const elements=new Map();let scripts=0;const runtime={window:{setTimeout,clearTimeout},mapLibreRuntimePromise:null,MAPLIBRE_CSS_URL:'style',MAPLIBRE_JS_URL:'script',document:{getElementById:id=>elements.get(id),createElement:tag=>({tag,dataset:{},remove(){elements.delete(this.id)},addEventListener:()=>{}}),head:{appendChild:el=>{elements.set(el.id,el);if(el.tag==='script')scripts++;queueMicrotask(()=>el.tag==='script'?el.onerror():el.onload());}}}};
vm.createContext(runtime);vm.runInContext(fn('loadMapLibreRuntime'),runtime);await runtime.loadMapLibreRuntime().catch(()=>{});
const retry=await Promise.race([runtime.loadMapLibreRuntime().then(()=>'resolved',()=>'rejected'),new Promise(r=>setTimeout(()=>r('still-pending'),30))]);assert.equal(retry,'rejected');assert.equal(scripts,2);
console.log('3D rollback and dependency retry regressions passed');

// The external 3D script is evaluated before the inline town configuration.
// Exercise that ordering and a failed request so neither can cache an empty
// building collection for the rest of the visit.
const requests=[];
let failBuildings=true;
const buildings={
  TOWN_CONFIG:null, APP_BASE:new URL('https://example.test/north-wildwood/'), URL,
  buildingData:null, buildingDataPromise:null, TERRAIN_EXAGGERATION:4,
  document:{body:{dataset:{}}}, console, AbortController, window:{setTimeout,clearTimeout},
  buildingInsideMunicipality:()=>true,
  prepareVisualBuildingGround:features=>({values:features.map(()=>({value:2,source:'test ground'})),measuredCount:features.length,derivedCount:0,medianCount:0}),
  fetch:async url=>{
    requests.push(url);
    if(url.includes('Buildings')){
      if(failBuildings)return {ok:false};
      return {ok:true,json:async()=>({type:'FeatureCollection',metadata:{schema:'north-wildwood-3d-buildings-v2'},features:[{type:'Feature',properties:{stories:2},geometry:{type:'Polygon',coordinates:[]}}]})};
    }
    return {ok:true,json:async()=>({type:'FeatureCollection',features:[]})};
  }
};
vm.createContext(buildings);
// Include any module-level captured URLs, as well as the real loader.
vm.runInContext(s.split('\n').filter(line=>/^  var (?:BUILDINGS_3D_URL|MUNICIPAL_BOUNDARY_3D_URL) =/.test(line)).join('\n')+'\n'+fn('fetch3dJson')+'\n'+fn('loadBuildingData'),buildings);
buildings.TOWN_CONFIG={structures:{buildings3dPath:'./assets/Buildings.geojson?v=1'},boundary:{boundaryUrl:'./Boundaries/town.geojson'}};
await assert.rejects(buildings.loadBuildingData(),/building asset could not be loaded/);
assert.equal(buildings.buildingData,null);
assert.equal(buildings.buildingDataPromise,null);
failBuildings=false;
const payload=await buildings.loadBuildingData();
assert.equal(payload.features.length,1);
assert.equal(payload.features[0].properties.renderHeightM,7.3);
assert.deepEqual(requests.slice(-2),['https://example.test/north-wildwood/assets/Buildings.geojson?v=1','https://example.test/north-wildwood/Boundaries/town.geojson']);
assert.equal(await buildings.loadBuildingData(),payload);
assert.equal(requests.length,4);

console.log('Late building configuration and asset retry regressions passed');

// Pitch selects walls or flat footprints, with no altitude cutoff.
for (const pitch of [0,10,10.01,60,85]) for (const on of [false,true]) {
  const layers = new Map([['nw-2d-buildings', 'none'], ['nw-3d-buildings', 'none']]);
  const c=vm.createContext({
    glMap:{
      getPitch:()=>pitch, getLayer:id=>layers.has(id),
      getLayoutProperty:id=>layers.get(id),
      setLayoutProperty(id,name,value){assert.equal(name,'visibility');layers.set(id,value);}
    },
    document:{body:{dataset:{}}}, layerVisible:()=>on,
    visibility:value=>value?'visible':'none'
  });
  for(const name of ['buildingsShouldRenderForCamera','syncBuildingVisibilityForCamera'])vm.runInContext(fn(name),c);
  assert.equal(c.buildingsShouldRenderForCamera(),on&&pitch>10);
  c.syncBuildingVisibilityForCamera();
  assert.equal(layers.get('nw-2d-buildings'),on&&pitch<=10?'visible':'none');
  assert.equal(layers.get('nw-3d-buildings'),on&&pitch>10?'visible':'none');
}
{
  const c=vm.createContext({glMap:null,layerVisible:()=>true});
  vm.runInContext(fn('buildingsShouldRenderForCamera'),c);
  assert.equal(c.buildingsShouldRenderForCamera(),false);
}
for (const [generation,preference] of [[0,null],[1,true],[2,false]]) for (const initiallyOn of [false,true]) {
  let on=initiallyOn,updates=0;
  const attributes={},toggle={classList:{add:name=>{assert.equal(name,'on');on=true;}},setAttribute:(name,value)=>attributes[name]=value};
  const c=vm.createContext({buildingToggleGeneration:generation,buildingVisibilityPreference:preference,leafletBuildingRollback:null,layerVisible:()=>on,
    document:{getElementById:()=>toggle},updateExportBuildingsLayer:()=>updates++,updateMapClickModeControl:()=>updates++});
  vm.runInContext(fn('enableDefaultBuildings3d'),c);c.enableDefaultBuildings3d();
  assert.equal(on,initiallyOn||preference!==false,'A prior explicit off choice must survive 3D entry; failed on remains retryable');
  assert.equal(c.buildingToggleGeneration,generation,'A default is not an explicit user choice');
  assert.equal(updates,preference!==false&&!initiallyOn?2:0);
  if(preference!==false&&!initiallyOn)assert.equal(attributes['aria-checked'],'true');
}
{
  const c=vm.createContext({buildingVisibilityPreference:null,layerVisible:()=>false,document:{getElementById:()=>null}});
  vm.runInContext(fn('enableDefaultBuildings3d'),c);c.enableDefaultBuildings3d();
}
const transition=s.slice(s.indexOf('    function transitionMode('),s.indexOf('    function updateDefaultWheel('));
assert.match(transition,/if \(desired3dMode\) enableDefaultBuildings3d\(\)/);
assert.doesNotMatch(transition,/\bzoom:/,'3D entry retains the current center and zoom');
console.log('18 building visibility/default cases passed; camera entry preserves view and explicit layer intent');

// Run the actual recovery controller with controlled MapLibre events and
// image readiness. Unlike a timed happy-path test, these assertions hold the
// selected image pending while old promises, loss events and deadlines fire.
function deferred() {
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
function pendingPlane(url) {
  return {url,committedUrl:'',textureReady:false,pending:deferred(),
    whenReady(){return this.pending.promise;},
    cancelTextureLoad(){this.pending.resolve(false);}};
}
async function flushRecovery() { for(let i=0;i<12;i++)await Promise.resolve(); }
function recoveryHarness(planes, visibleNativeMap = false) {
  const listeners=new Map(),timers=new Map(),statuses=[],warnings=[];
  const nativeSource={};
  let timerId=0,styleLoaded=false,repaints=0;
  const mapInstance={
    on(name,callback){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(callback);},
    off(name,callback){listeners.get(name)?.delete(callback);},
    emit(name){for(const callback of [...(listeners.get(name)||[])])callback();},
    isStyleLoaded(){return styleLoaded;},triggerRepaint(){repaints++;},getSource(){return nativeSource;}
  };
  const context={glMap:mapInstance,glStyleReady:true,floodPlaneLayer:pendingPlane('before-loss'),
    document:{body:{dataset:{map3d:'ready'},classList:{contains:name=>visibleNativeMap&&name==='map-3d-ready'}}},
    window:{setTimeout(callback,delay){const id=++timerId;timers.set(id,{callback,delay});return id;},clearTimeout(id){timers.delete(id);}},
    console:{warn(...args){warnings.push(args);}},setStatus(message){statuses.push(message||null);},
    syncFloodLayer3d(){context.floodPlaneLayer=planes.shift()||null;},syncBuildings3d:async()=>{},
    waitForNativeFloodImage3d:async()=>true,
    disposePendingFloodFrame3d(){},
    floodDrapeIds:()=>({sourceId:'nw-flood-drape-source'}),
    restoreLeafletAfter3dFailure(instance){
      assert.equal(instance,mapInstance);
      context.glMap=null;
      context.document.body.dataset.map3d='fallback';
    },
  };
  for(const name of ['syncBoundary3d','syncSatellite3d','syncRoadLabels3d','syncParcels3d','syncNsi3d','syncPersistentNavControl'])context[name]=()=>{};
  vm.createContext(context);vm.runInContext(fn('wire3dContextRecovery'),context);
  context.wire3dContextRecovery(mapInstance);
  return {context,map:mapInstance,statuses,warnings,timers,
    restore(){mapInstance.emit('webglcontextrestored');},
    style(){styleLoaded=true;mapInstance.emit('style.load');},
    lose(){styleLoaded=false;mapInstance.emit('webglcontextlost');},
    deadline(){for(const [id,row] of [...timers]){timers.delete(id);assert.equal(row.delay,20000);row.callback();}},
    finish(plane,ready=true){plane.textureReady=ready;if(ready)plane.committedUrl=plane.url;plane.pending.resolve(ready);},
    get repaints(){return repaints;}
  };
}

// The launcher must only consume a usable flood-source retry. A context that
// never restores, or a restored context without its style, has no such action.
const actualViewClick=s.match(/launcher\.addEventListener\("click", function \(\) \{([\s\S]+?)\n    \}\);/)?.[1];
assert.ok(actualViewClick,'Exercise the actual view-button recovery dispatch');
for(const phase of ['lost-context','missing-style','new-loss']) {
  const selected=pendingPlane('retry-lifetime'),h=recoveryHarness([selected]);
  assert.equal(h.context.retryFloodRecovery3d,null,'Wiring alone cannot advertise a usable recovery action');
  h.lose();
  if(phase!=='lost-context')h.restore();
  if(phase==='new-loss') {
    h.style();h.finish(selected);await flushRecovery();
    assert.equal(typeof h.context.retryFloodRecovery3d,'function','An established restored style can retry its sources');
    h.lose();
  }
  h.deadline();
  assert.equal(h.context.document.body.dataset.map3d,'unavailable');
  assert.equal(h.context.retryFloodRecovery3d,null,`${phase}: an ineligible recovery cannot swallow the normal view action`);
  let activations=0,busyCalls=0;
  Object.assign(h.context,{launcher:{getAttribute:()=> 'false'},setModeBusy(){busyCalls++;},pendingBearing:1,
    map3dReady:()=>false,activate3d(){activations++;},transitionMode(){assert.fail('No healthy renderer to transition');},actual3dMode:()=>false});
  vm.runInContext('(function(){'+actualViewClick+'})()',h.context);await flushRecovery();
  assert.equal(activations,1);assert.equal(busyCalls,0,'An absent retry must not consume a click in an empty busy cycle');
}

// A visible renderer without a recovered style releases WebGL on timeout.
for (const styleWasRestoring of [false,true]) {
  const h=recoveryHarness([],true);
  h.lose();
  if (styleWasRestoring) h.restore();
  h.deadline();
  assert.equal(h.context.document.body.dataset.map3d,'fallback');
  assert.equal(h.context.glMap,null);
  h.lose();h.restore();h.style();await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'fallback','A retired WebGL renderer cannot replace Leaflet');
}

// A healthy GPU plane alone cannot certify the top-down native image. A failed
// native restore remains visible as unavailable, and the existing view control
// may retry the same selected frame after its source becomes healthy.
for(const nativeReady of [false,true]) {
  const selected=pendingPlane('native-and-plane'),native=deferred();
  const h=recoveryHarness([selected,selected]);
  h.context.waitForNativeFloodImage3d=()=>native.promise;
  h.lose();h.restore();h.style();h.finish(selected);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'recovering','The native image is still pending after the GPU plane finishes');
  native.resolve(nativeReady);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,nativeReady?'ready':'unavailable');
  assert.equal(h.repaints,nativeReady?1:0);
  if(!nativeReady){
    assert.match(h.statuses.at(-1),/could not recover/i);
    h.context.waitForNativeFloodImage3d=async()=>true;
    assert.equal(await h.context.retryFloodRecovery3d(),true);
    assert.equal(h.context.document.body.dataset.map3d,'ready');
    assert.equal(h.context.floodPlaneLayer,selected,'Retry retains the selected frame');
  }
  assert.equal(h.timers.size,0);
}

for(const replacement of ['new-layer','new-url']) {
  const first=pendingPlane('selected-A'),second=pendingPlane('selected-B');
  const h=recoveryHarness([first]);h.lose();
  assert.equal(h.context.glStyleReady,false);
  assert.equal(h.context.floodPlaneLayer,null);
  h.restore();await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'recovering','Style readiness must precede texture recovery');
  h.style();
  const oldPromise=first.pending;
  let current=second;
  if(replacement==='new-layer')h.context.floodPlaneLayer=second;
  else {first.url='selected-B';first.pending=second.pending;current=first;}
  oldPromise.resolve(false);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'recovering',`${replacement}: old completion must not certify a pending newer frame`);
  assert.equal(h.repaints,0);
  h.finish(current);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'ready');
  assert.equal(current.committedUrl,'selected-B');assert.equal(h.timers.size,0);assert.equal(h.repaints,1);
}

{
  const first=pendingPlane('first-recovery'),second=pendingPlane('second-recovery');
  const h=recoveryHarness([first,second]);h.lose();h.restore();h.style();
  h.lose();h.restore();h.style();
  h.finish(first);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'recovering','A prior graphics generation must not mark the second recovery healthy');
  assert.equal(h.repaints,0);
  h.finish(second);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'ready');assert.equal(h.repaints,1);
}

{
  const selected=pendingPlane('slow-current-frame');
  const h=recoveryHarness([selected]);h.lose();h.restore();h.style();h.deadline();
  assert.equal(h.context.document.body.dataset.map3d,'unavailable');
  assert.match(h.statuses.at(-1),/could not recover.*Reload/i);
  assert.equal(h.warnings.length,1);assert.equal(h.repaints,0);
  // Late success may clear the warning only after the currently selected
  // image really has a committed GPU texture, not just an old promise result.
  h.finish(selected);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'ready');assert.equal(h.statuses.at(-1),null);
}

{
  const selected=pendingPlane('failed-current-frame');
  const h=recoveryHarness([selected]);h.lose();h.restore();h.style();
  selected.pending.resolve(true);await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'unavailable','A resolved promise without a committed texture must fail visibly');
  assert.equal(h.repaints,0);
}

{
  const h=recoveryHarness([]);h.lose();h.restore();h.deadline();h.style();await flushRecovery();
  assert.equal(h.context.document.body.dataset.map3d,'unavailable','Timed-out style restoration must retain its visible failure notice');
  assert.equal(h.repaints,0);
}

{
  const selected=pendingPlane('retired-map-frame');
  const h=recoveryHarness([selected]);h.lose();h.restore();h.style();
  h.context.glMap={};h.context.document.body.dataset.map3d='replacement-map-loading';
  h.finish(selected);await flushRecovery();h.deadline();
  assert.equal(h.context.document.body.dataset.map3d,'replacement-map-loading','A removed map must not mutate its replacement');
  assert.equal(h.repaints,0);
}
console.log('Graphics restoration follows the latest selection, ignores stale map/loss generations, and shows bounded failure notices');
