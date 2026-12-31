// A single, fixed exterior view. Project the same indexed triangles as the map
// without making another map, moving the user's camera or requiring WebGL.
const FT = 0.3048;
const clamp = t => Math.max(0, Math.min(1, t));

function project({ vertices, faces, facade, view }) {
  // A length-weighted fourfold mean finds the building axes even where the
  // eaves have many small subdivisions. Show the short elevation and one side.
  let c = 0, s = 0;
  for (const [a,b] of faces) {
    if (!a.type || a.type===127 || a.z < 0 || b.z < 0) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const angle = 4 * Math.atan2(dy,dx), length = Math.hypot(dx,dy);
    c += length * Math.cos(angle);
    s += length * Math.sin(angle);
  }
  function rotate(angle) {
    const ax = Math.cos(angle), ay = Math.sin(angle);
    let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
    for (const v of vertices) {
      v.right = ax*v.x + ay*v.y;
      v.back = -ay*v.x + ax*v.y;
      left = Math.min(left,v.right); right = Math.max(right,v.right);
      near = Math.min(near,v.back); far = Math.max(far,v.back);
    }
    return { left, near, width:right-left, length:far-near };
  }
  let axis = Math.atan2(s,c)/4;
  const extent = rotate(axis);
  if (extent.width > extent.length) axis += Math.PI/2;
  const aspect = Math.min(extent.width,extent.length) / Math.max(extent.width,extent.length);
  const {left,near,width,length} = rotate(view ?? (facade ? .11 : axis + Math.min(.31, .46*aspect)));
  // Oblique projection keeps the vertical scale exact. Water and ground use
  // the same recession, and the nearest corner sits on the car's baseline.
  const rise = Math.min(.084, 1.05/length);
  let height = 0;
  for (const v of vertices) {
    // Mercator Y increases south. Looking south from the mural corner,
    // west is screen right. Keep the lettering and storefront in street order.
    v.right = facade || view!==undefined ? width-(v.right-left) : v.right-left;
    v.back -= near;
    v.up = v.z + rise*v.back;
    height = Math.max(height,v.up);
  }
  return { width, height, recession: length*rise };
}

// The wall strip stores its original span and bay coordinates, including the
// offset above the foundation. Match the map's four residential styles and shops.
function material(a,b,c,facade) {
  const x=b.right-a.right, y=b.back-a.back, z=b.z-a.z;
  const X=c.right-a.right, Y=c.back-a.back, Z=c.z-a.z;
  const nx=y*Z-z*Y, ny=z*X-x*Z, nz=x*Y-y*X;
  const norm = Math.max(1e-8,Math.hypot(nx,ny,nz));
  if (!a.type || a.type===127) { // roof or projecting canopy
    const light = .75 + .35*Math.max(0,Math.sign(nz)*(-.53*nx-.39*ny+.79*nz)/norm);
    return { roof:true, light };
  }
  const light = .69 + .36*Math.abs(ny)/norm;
  if (a.type===132) return facade ? {light, facade, atlas:true} : {light, roof:true};
  if (a.type>=128 && facade) return { light, facade, row:a.type-128 };
  const levels = (a.type-1)%24, style = Math.floor((a.type-1)/24);
  const spacing = [3.05,3.05,2.48,3.64,3.65][style];
  const bay = a.span/Math.max(1,Math.round((a.span-.35)/spacing));
  const w = Math.min([.55,.55,.456,.91,1.14][style],bay*.325);
  const h = Math.min(style===1 ? .88 : .733, a.step*.232);
  return { light, levels, style, bay, w, h };
}

function paint(bytes, offset, face, a, u, v, eave, z, water, resolution) {
  let {r,g,b} = a;
  let light = face.light;
  if (face.facade) {
    const {width,height,data} = face.facade;
    const x = face.atlas ? Math.floor(u*10) : Math.round((width-1)*clamp(1-u/a.span));
    const y = face.atlas ? Math.floor(v*10)-face.facade.top :
      Math.round((height/4-1)*clamp(1-v/8))+face.row*(height/4);
    const pixel = 4*(x+y*width);
    r=data[pixel]; g=data[pixel+1]; b=data[pixel+2];
  } else if (!face.roof) {
    const {levels,style,bay,w,h} = face;
    if (v < 0) {
      r=163; g=171; b=173;
      light *= .78 + .2*clamp(z/.32);
    } else {
      if (Math.min(u,a.span-u)<.106) { r=249; g=246; b=234; }
      if (resolution > 20 && v % .16 < .021) light *= .90;
      if (levels && a.span>1.85 && v < a.step*levels) {
        const dx = Math.abs(u%bay-bay*.5), dy = v%a.step-a.step*.525;
        if (style===1 && dx<w+.325 && Math.abs(dy)<h+.068) { r=60; g=82; b=98; }
        if (dx<w+.107 && Math.abs(dy+.045)<h+.105) light *= .72;
        if ((dx<w+.075 && Math.abs(dy)<h+.075) || (dx<w+.128 && Math.abs(dy+h+.055)<.049)) {
          r=252; g=248; b=233; light=face.light;
        }
        if (dx<w && Math.abs(dy)<h && Math.abs(dy)>(style===4 ? .026 : .022) &&
            (style<3 || dx>(style===4 ? .034 : .065))) {
          const sky=clamp((dy/h+1)*.5);
          r=33+61*sky; g=56+75*sky; b=76+80*sky; light=face.light;
        }
      }
    }
    // Eaves cast a narrow shadow over the top of each actual wall segment.
    light *= .69 + .31*clamp(eave/.28);
    if (eave < .075) { r=252; g=249; b=236; light=face.light; }
  }
  r*=light; g*=light; b*=light;
  if (water > 0 && z <= water) {
    const t = clamp(1-z/water), alpha = .52 + .22*t;
    r += (46-38*t-r)*alpha; g += (214-88*t-g)*alpha; b += (246-25*t-b)*alpha;
    if (water-z < 2.3/resolution) { r=122; g=246; b=255; }
  }
  bytes[offset]=r; bytes[offset+1]=g; bytes[offset+2]=b; bytes[offset+3]=255;
}

// Rasterize just the requested footprint. Depth testing at each pixel preserves
// recessed walls, courtyards and overhanging roof lines on complex buildings.
export function elevation(mesh, depthFt) {
  const {width,height,recession} = project(mesh);
  if (!(width>0 && height>0 && Number.isFinite(width+height))) return null;
  const ppm = Math.min(115,1260/Math.max(width,height));
  const canvas = document.createElement("canvas");
  const w = canvas.width = Math.ceil(width*ppm), h = canvas.height = Math.ceil(height*ppm);
  const ctx = canvas.getContext("2d"), image = ctx.createImageData(w,h);
  const nearest = new Float32Array(w*h).fill(Infinity);
  for (const v of mesh.vertices) {
    v.sx=v.right*ppm; v.sy=h-v.up*ppm;
  }
  for (const [a,b,c] of mesh.faces) {
    const x=b.sx-a.sx, y=b.sy-a.sy, X=c.sx-a.sx, Y=c.sy-a.sy;
    const det=x*Y-y*X;
    if (Math.abs(det)<1e-6) continue;
    const face = material(a,b,c,mesh.facade);
    const minX = Math.max(0,Math.floor(Math.min(a.sx,b.sx,c.sx)));
    const maxX = Math.min(w,Math.ceil(Math.max(a.sx,b.sx,c.sx)));
    const minY = Math.max(0,Math.floor(Math.min(a.sy,b.sy,c.sy)));
    const maxY = Math.min(h,Math.ceil(Math.max(a.sy,b.sy,c.sy)));
    for (let iy=minY; iy<maxY; iy++) {
      const dy=iy+.5-a.sy;
      for (let ix=minX; ix<maxX; ix++) {
        const dx=ix+.5-a.sx;
        const j=(dx*Y-dy*X)/det, k=(dy*x-dx*y)/det, i=1-j-k;
        if (Math.min(i,j,k)<-1e-7) continue;
        const p=iy*w+ix, back=i*a.back+j*b.back+k*c.back;
        if (back>=nearest[p]) continue;
        const z=i*a.z+j*b.z+k*c.z;
        if (z<0) continue;
        nearest[p]=back;
        paint(image.data,4*p,face,a,i*a.u+j*b.u+k*c.u,i*a.v+j*b.v+k*c.v,
          i*a.eave+j*b.eave+k*c.eave,z,depthFt*FT,ppm);
      }
    }
  }
  ctx.putImageData(image,0,0);
  const units = 36/(ppm*FT);
  return { src:canvas.toDataURL(), width:w*units, height:h*units, ground:36*recession/FT };
}
