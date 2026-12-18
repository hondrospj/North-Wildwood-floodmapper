// A display correction for direct tidal sources only. In model.depthAt these
// cells have no routing delay. Both the bed and the tide use NAVD88 feet.
// The 5 ft display grid samples the historical 3 m CUDEM without interpolation.
const northWildwoodWater = (() => {
  "use strict";
  const width=2186,height=2824, count=440618;
  const data="__OPEN_WATER_GZIP__";
  const frames=new Map();
  let decoded;
  function grid(){
    if(!decoded)decoded=(async()=>{
      const bytes=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const bed=new Uint16Array(await new Response(stream).arrayBuffer());
      if(bed.length!==width*height)throw Error("Wrong open-water grid dimensions");
      const cells=new Uint32Array(count);
      let n=0;
      for(let i=0;i<bed.length;i++)if(bed[i])cells[n++]=i;
      if(n!==count)throw Error("Wrong open-water coverage");
      return {bed,cells};
    })();
    return decoded;
  }
  function compatible(pack){
    return pack.gridId==="c1d814f426aaeb93c361177f"&&pack.groundId==="73ba94768e8c84a276867d0c"&&
      pack.groupId==="91227de34be172960c158e3e"&&pack.width===width&&pack.height===height;
  }
  function depth(bed,level){
    return bed&&Number.isFinite(level)?Math.max(0,level+bed/1000):null;
  }
  // The normal land legend saturates at 5 ft. Give offshore cells their own
  // scale, preserving the existing shallow-to-deep direction and opacity.
  const stops=[0,1,3,5,10,20,30,40,50];
  const ramp=[[147,247,248],[57,222,238],[14,191,228],[6,158,218],
    [12,119,196],[23,77,164],[29,46,122],[21,28,84],[5,14,51]];
  const colors=Array.from({length:501},(_,n)=>{
    const d=n/10;
    let j=1;
    while(stops[j]<d)j++;
    const t=(d-stops[j-1])/(stops[j]-stops[j-1]);
    return ramp[j].map((c,i)=>Math.round(c*t+ramp[j-1][i]*(1-t)));
  });
  function paint(pixels,bed,cells,level,mode){
    if(!Number.isFinite(level))throw Error("Missing NAVD88 water level");
    for(let k=0;k<cells.length;k++){
      const i=cells[k],p=i*4;
      const feet=depth(bed[i],level);
      if(!feet){
        pixels[p]=pixels[p+1]=pixels[p+2]=pixels[p+3]=0;
        continue;
      }
      // Direct sources enter at or below zero, the first Flood Stages band.
      const color=mode==="dynamic"?DRAINAGE_STAGE_COLORS[0]:colors[Math.min(500,Math.round(feet*10))];
      pixels[p]=color[0];pixels[p+1]=color[1];pixels[p+2]=color[2];pixels[p+3]=225;
    }
  }
  async function overlay(image,url,level,mode){
    const key=JSON.stringify([mode,url,level]);
    const result=await getCachedRasterComposite(frames,key,12,null,async()=>{
      const {bed,cells}=await grid();
      const canvas=document.createElement("canvas");
      canvas.width=width;canvas.height=height;
      try{
        const ctx=canvas.getContext("2d",{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const rgba=ctx.getImageData(0,0,width,height);
        paint(rgba.data,bed,cells,level,mode);
        ctx.putImageData(rgba,0,0);
        return {url:await canvasToDrainageObjectUrl(canvas),modelStageFt:level,
          filename:"north-wildwood-"+mode+"-"+level+".png",openWater:true};
      }finally{canvas.width=canvas.height=0;}
    },"Could not draw the North Wildwood open-water raster.");
    if(!result)throw Error("Open-water raster unavailable");
    return result;
  }
  function installPopup(){
    // The initial popup is built synchronously before the base app stores the
    // persistent context. Later frame refreshes use that persistent sample.
    const originalOpen=openDepthQueryPopup,originalHtml=buildDepthQueryPopupHtml;
    let opening;
    openDepthQueryPopup=function(location,point){
      opening={point};
      try{return originalOpen.apply(this,arguments);}
      finally{opening=null;}
    };
    buildDepthQueryPopupHtml=function(value){
      const point=opening?opening.point:persistentDepthQueryContext?.sample;
      if(!point?.bedMillift)return originalHtml.apply(this,arguments);
      const heading=currentFloodLayer?._floodmapperFrame?.dataMode==="forecast"?
        "Forecast Water Depth":getDepthQueryPopupHeading();
      const bed=(point.bedMillift/1000).toFixed(2);
      return '<div class="depth-query-popup" role="status" aria-live="polite">'+
        '<h3>'+heading+'</h3><div class="depth-query-value">'+buildDepthQueryValueHtml(formatDepthQueryValue(value))+'</div>'+
        '<div style="font-size:12px;line-height:1.45;margin:5px 0 9px;color:#c9d8ee">Open water · Bed −'+bed+' ft NAVD88<br>'+
        'NOAA CUDEM 2018 · Estimate only<br>Not for navigation</div>'+buildPointDepthChartActionHtml()+'</div>';
    };
  }
  return {grid,compatible,depth,overlay,paint,installPopup};
})();
