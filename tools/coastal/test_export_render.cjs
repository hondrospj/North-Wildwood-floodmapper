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
