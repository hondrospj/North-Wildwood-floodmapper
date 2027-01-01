// Replace the floor only in verified tidal water. Direct cells use the
// published tide, other channels keep the routed surface from their group.
// The 5 ft display grid samples the historical 3 m CUDEM without interpolation.
const northWildwoodWater = (() => {
  "use strict";
  const width=2186,height=2824, count=486084;
  const data="__OPEN_WATER_GZIP__";
  const frames=new Map();
  let decoded;
  // The source is a little-endian uint32 per map pixel, mostly zeros. Stream
  // it directly into ordered pairs so we never allocate the 24 MB source plane.
  async function decode(reader){
    const cells=new Uint32Array(count),codes=new Uint32Array(count);
    let n=0,pixel=0,code=0,shift=0;
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      // Chunks can end in the middle of a word, including on Safari.
      for(let i=0;i<value.length;i++){
        code|=value[i]<<shift;
        shift+=8;
        if(shift!==32)continue;
        if(code){
          cells[n]=pixel;
          codes[n++]=code;
        }
        pixel++;
        code=shift=0;
      }
    }
    if(shift||pixel!==width*height)throw Error("Wrong open-water grid dimensions");
    if(n!==count)throw Error("Wrong open-water coverage");
    return {cells,codes};
  }
  function grid(){
    if(!decoded)decoded=(async()=>{
      const raw=atob(data),bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return decode(stream.getReader());
    })().catch(error=>{decoded=null;throw error;});
    return decoded;
  }
  function codeAt({cells,codes},pixel){
    let lo=0,hi=cells.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(cells[mid]<pixel)lo=mid+1;
      else hi=mid;
    }
    return cells[lo]===pixel?codes[lo]:0;
  }
  function compatible(pack){
    return pack.gridId==="c1d814f426aaeb93c361177f"&&pack.groundId==="73ba94768e8c84a276867d0c"&&
      pack.groupId==="91227de34be172960c158e3e"&&pack.width===width&&pack.height===height;
  }
  function depth(bed,level){
    return bed&&Number.isFinite(level)?Math.max(0,level+bed/1000):null;
  }
  function routedDepth(bed,originalDepth){
    // The routed model measures water above a -3.5 ft placeholder at these
    // cells only. Keep zero dry, including when there is no admitted flow.
    if(!Number.isFinite(originalDepth))return null;
    return originalDepth>0?depth(bed,originalDepth-3.5):0;
  }
  // Raster paint and parcel summaries must use the same per-cell bed.
  function cellDepth(code,level,table){
    const group=code>>>16, bed=code&65535;
    return group?routedDepth(bed,table(group)):depth(bed,level);
  }
  function paint(pixels,codes,cells,level,mode,table,first=0,end=cells.length,origin=0){
    if(!Number.isFinite(level))throw Error("Missing NAVD88 water level");
    for(let k=first;k<end;k++){
      const p=(cells[k]-origin)*4;
      const feet=cellDepth(codes[k],level,table);
      if(!feet){
        pixels[p]=pixels[p+1]=pixels[p+2]=pixels[p+3]=0;
        continue;
      }
      // Direct sources enter at or below zero, the first Flood Stages band.
      // Share the land palette and the catalog builder's tolerance at band
      // edges. Only the color saturates at 5 ft. Numeric depths stay uncapped.
      const color=mode==="dynamic"?DRAINAGE_STAGE_COLORS[0]:getDrainageDepthColor(feet+1e-8);
      pixels[p]=color[0];pixels[p+1]=color[1];pixels[p+2]=color[2];pixels[p+3]=225;
    }
  }
  const frameKey=(url,level,mode,query)=>JSON.stringify([mode,url,level,query]);
  function cachedOverlay(url,level,mode,query){
    // A finished frame already owns its encoded image. Reuse it without
    // downloading or decoding either source raster again.
    const key=frameKey(url,level,mode,query), frame=frames.get(key);
    if(!frame?.url)return null;
    frames.delete(key);
    frames.set(key,frame);
    return frame;
  }
  async function overlay(image,url,level,mode,query,table){
    const key=frameKey(url,level,mode,query);
    const result=await getCachedRasterComposite(frames,key,FLOOD_COMPOSITE_CACHE_COMPACT?4:12,null,async()=>{
      const {codes,cells}=await grid();
      const canvas=document.createElement("canvas");
      canvas.width=width;canvas.height=height;
      try{
        const ctx=canvas.getContext("2d",{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        // Keep the readback under 1.1 MiB, even on a Retina display.
        for(let first=0;first<cells.length;){
          const y=Math.floor(cells[first]/width);
          const rows=Math.min(128,height-y);
          let end=first+1;
          while(end<cells.length&&cells[end]<(y+rows)*width)end++;
          const rgba=ctx.getImageData(0,y,width,rows);
          paint(rgba.data,codes,cells,level,mode,table,first,end,y*width);
          ctx.putImageData(rgba,0,y);
          first=end;
        }
        return {url:await canvasToDrainageObjectUrl(canvas),modelStageFt:level,
          filename:"north-wildwood-"+mode+"-"+level+".png",openWater:true};
      }finally{canvas.width=canvas.height=0;}
    },"Could not draw the North Wildwood open-water raster.");
    if(!result)throw Error("Open-water raster unavailable");
    return result;
  }
  return {grid,codeAt,compatible,depth,routedDepth,cellDepth,cachedOverlay,overlay,paint};
})();
