// Offline checks for the export-only capture adapters. The browser suite
// also compares rendered pixels with the map at the same camera position.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function testRenderer() {
  const calls = [], training = [];
  const ctx = {
    save(){}, restore(){}, scale(){}, translate(){}, beginPath(){}, rect(){}, clip(){}, fillRect(){},
    transform(...matrix){ calls.push(matrix); },
    drawImage(image, ...args){ calls.push([image.id, this.globalAlpha, ...args]); }
  };
  const rect = {left:-20000, top:0, width:800, height:600, right:-19200, bottom:600};
  const style = {display:"block", visibility:"visible", opacity:"1", filter:"none", mixBlendMode:"normal",
    clipPath:"none", transform:"none", backgroundColor:"#fff"};
  class Canvas {
    getContext(){ return ctx; }
    getBoundingClientRect(){ return rect; }
  }
  class Image {
    getBoundingClientRect(){ return {...rect, left:-19920, top:10, width:120, height:120}; }
  }
  const base = Object.assign(new Canvas(), { id:"base" });
  const water = Object.assign(new Image(), { id:"tide", complete:true, naturalWidth:200,
    css:{opacity:".75", width:"200px", height:"200px", transform:"matrix(.5,-.1,.1,.5,80,30)"} });
  const pane = (child,zIndex) => {
    const layer = {css:{zIndex}, children:[child], querySelectorAll:()=>[child]};
    child.parentElement = layer;
    return layer;
  };
  const layers = {basemapColorPane:pane(base,190), floodPane:pane(water,500)};
  layers.mapPane = {children:[layers.floodPane, layers.basemapColorPane]};
  let tiles = false;
  const map = {
    getBoundingClientRect:()=>rect,
    querySelector:selector => selector.includes("basemapColor") ? base : tiles
  };
  const env = { console,
    getComputedStyle:el=>({...style,...el.css}), HTMLCanvasElement:Canvas, HTMLImageElement:Image,
    DOMMatrixReadOnly:class { constructor(){ Object.assign(this,{a:.5,b:-.1,c:.1,d:.5,is2D:true}); } },
    exportMap:{getContainer:()=>map, getPane:name=>layers[name]},
    document:{createElement:()=>new Canvas(), getElementById:()=>map},
    waitForExportChromeReady:async()=>{}, waitForExportRoadLabelsReady:async()=>{},
    getExportCaptureScale:()=>1, throwIfExportCancelled(){},
    captureExportCanvas:async()=>"fallback", isExportCancelledError:()=>false,
    createStreamingGifEncoder:options=>({
      addFrame:async frame=>training.push([options.width,options.height,frame.width,frame.height])
    })
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"export-render.js"),"utf8"),env);
  const canvas = await env.captureExportCanvas();
  assert.equal(canvas.width,800);
  assert.deepEqual(calls,[
    ["base",1,0,0,800,600], [.5,-.1,.1,.5,80,30], ["tide",.75,0,0,200,200]
  ], "The flood image must retain the world-file rotation, layer order and opacity");
  tiles = true;
  assert.equal(await env.captureExportCanvas(),"fallback");
  const original = {width:1800,height:1440};
  await env.createStreamingGifEncoder({...original,globalPalette:true},1).addFrame(original,{delay:1});
  await env.createStreamingGifEncoder({...original,globalPalette:[1,2,3]},2).addFrame(original,{delay:500});
  assert.deepEqual(training,[[640,512,640,512],[1800,1440,1800,1440]]);
  console.log("Export affine image, satellite fallback and full-size GIF checks passed");
}
testRenderer().catch(error=>{console.error(error);process.exitCode=1;});

// GIFs reuse one key and draw the level and time anew for each frame.
// A still must produce the same labels in a single pass.
async function testFooter() {
  const labels = [];
  const ctx = {
    save(){}, restore(){}, resetTransform(){}, translate(){}, scale(){}, fillRect(){},
    beginPath(){}, roundRect(){}, fill(){}, stroke(){},
    createLinearGradient:()=>({addColorStop(){}}),
    measureText:value=>({width:value.length * 8}),
    fillText:value=>labels.push(value.replace(/\s+/g," "))
  };
  const canvas = {width:1800, height:1486, getContext:()=>ctx};
  const nodes = {
    exportStageFrame:{style:{width:"1800px",height:"1486px"}},
    exportTimestampLabel:{style:{}}, exportMapAttribution:{textContent:"Map credits"}
  };
  const env = {
    document:{getElementById:id=>nodes[id],createElement:()=>({...canvas})},
    getComputedStyle:()=>({getPropertyValue:()=>"Inter"}),
    updateExportTimestampLabel(){}, captureExportCanvas:async()=>canvas,
    captureExportChromeCanvas(){}, drawExportTimestampOnCanvas(){},
    waitForExportChromeReady:async()=>{}, throwIfExportCancelled(){},
    getExportFooterLayout:()=>({map:{height:1195},footerHeight:291}),
    currentOverlayMode:"depth", physicsForecastApplies:()=>false,
    TOWN_CONFIG:{site:{name:"North Wildwood"}}, decodeHtmlText:s=>s,
    getExportFrameWaterLevelText:e=>e.level, getExportFrameDateTimeText:e=>e.label,
    getEntryESTDate:e=>e, getNyParts:e=>e, MONTH_NAMES:{11:"December"}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"export-footer.js"),"utf8"),env);
  const entry = {month:12,day:23,year:2026,hour:11,minute:30,dayPeriod:"AM",timeZoneName:"EST",level:"3.83 ft MLLW"};
  env.updateExportTimestampLabel(entry);
  await env.captureExportCanvas();
  const still = labels.splice(0);
  assert(still.includes("Flood Depth") && !still.includes("Map credits"));
  await env.captureExportChromeCanvas({footerOnly:true});
  assert(!labels.includes("North Wildwood"));
  env.drawExportTimestampOnCanvas(ctx,canvas,entry);
  assert.deepEqual(labels,still);
  assert.deepEqual(labels.splice(-4),["North Wildwood","3.83","ft MLLW","Dec 23, 2026 · 11:30 AM EST"]);
  labels.length = 0;
  env.drawExportTimestampOnCanvas(ctx,canvas,{...entry,minute:45,level:"-1.25 ft NAVD88"});
  assert.deepEqual(labels.splice(0),["North Wildwood","-1.25","ft NAVD88","Dec 23, 2026 · 11:45 AM EST"]);
  env.currentOverlayMode = "stage";
  env.updateExportTimestampLabel({level:"No data MLLW",isDailyPeakOnly:true,label:"Peak time unknown"});
  await env.captureExportCanvas();
  assert(labels.includes("Flood Stage") && labels.includes("Peak time unknown") && labels.includes("No data MLLW"));
}
testFooter().catch(error=>{console.error(error);process.exitCode=1;});
