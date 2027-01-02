// Pack the exact RGB group and 16-bit elevation channels into independently
// verified blocks. Separate byte planes compress better than interleaved cells.
const fs = require("node:fs");
const path = require("node:path");
const {gzipSync} = require("node:zlib");
const {buildTerrain,fileHash} = require("./terrain.cjs");
const {width,height} = require("./config.json").overlays.worldFileRasterSize;

function pack({gridId,idPixels,elevPixels},write) {
  const side=128, area=side*side, names=[];
  for(let y=0;y<height;y+=side) for(let x=0;x<width;x+=side) {
    const data=Buffer.alloc(5*area);
    let covered=false;
    for(let j=0;j<side && y+j<height;j++) for(let i=0;i<side && x+i<width;i++) {
      const offset=3*((y+j)*width+x+i), k=j*side+i;
      const group=idPixels.readUIntBE(offset,3), ground=elevPixels.readUInt16BE(offset);
      if(Boolean(group)!==Boolean(ground) || elevPixels[offset+2]) throw Error("Inconsistent terrain cell");
      if(!group) continue;
      covered=true;
      data[k]=idPixels[offset];
      data[k+area]=idPixels[offset+1];
      data[k+2*area]=idPixels[offset+2];
      data[k+3*area]=elevPixels[offset];
      data[k+4*area]=elevPixels[offset+1];
    }
    const name=covered ? fileHash(data) : "";
    if(name && write) write(name,gzipSync(data));
    names.push(name);
  }
  return {width,height,gridId,groupId:fileHash(idPixels),groundId:fileHash(elevPixels),side,names};
}

if(require.main===module) {
  const dest=process.argv[2];
  if(dest) fs.mkdirSync(dest,{recursive:true});
  const index=pack(buildTerrain(),dest && ((name,bytes)=>fs.writeFileSync(path.join(dest,name+".bin"),bytes)));
  process.stdout.write(JSON.stringify(index));
}
module.exports={pack};
