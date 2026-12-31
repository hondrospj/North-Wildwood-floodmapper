// North Wildwood, NJ. Reconstructed roof planes are tied to the verified
// footprint IDs. Window placement is inferred from wall geometry and story data.
const ROOF_KIND_COUNT = 7;
const ANCHOR = [-74.8, 39.005];
const CUTOVER = 15.25;
const LAYER = "nw-measured-roofs";
const ORIGINAL = "nw-3d-buildings";
const STRIDE = 24;

function need(pass) {
  if (!pass) throw new Error("Invalid North Wildwood roof geometry");
}

// These footprints have no usable survey height. Build their facades in the
// same coordinate system as measured buildings, without altering the survey.
function infillMesh(row) {
  const [height, rgb, rise, triangles] = row.infill;
  const rad = Math.PI / 180, scale = 6371008.8 * Math.cos(ANCHOR[1] * rad);
  const originY = Math.asinh(Math.tan(ANCHOR[1] * rad));
  const points = row.ring.slice(0, -1).map(([lon, lat]) => [
    (lon - ANCHOR[0]) * rad * scale,
    (originY - Math.asinh(Math.tan(lat * rad))) * scale,
    Math.round(100 * (height - rise))
  ]);
  const n = points.length, walls = [];
  const length = (a, b) => Math.round(100 * Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]));
  let indices = triangles;
  if (rise > 0) {
    // Split the gable ends at the ridge but keep a continuous window grid.
    if (length(0, 1) < length(1, 2)) points.push(points.shift());
    for (const [a, b] of [[1, 2], [3, 0]]) {
      points.push([(points[a][0] + points[b][0]) / 2, (points[a][1] + points[b][1]) / 2,
        Math.round(100 * height)]);
    }
    indices = [0,1,4, 0,4,5, 5,4,2, 5,2,3];
  }
  for (let a = 0; a < n; a++) {
    const b = (a+1) % n, span = length(a,b);
    if (rise > 0 && a % 2) {
      const mid = a === 1 ? 4 : 5, half = Math.round(span/2);
      walls.push([a,mid,0,half,span], [mid,b,half,span,span]);
    } else {
      walls.push([a,b,0,span,span]);
    }
  }
  return {
    x: points[0][0], y: points[0][1], grade: row.visualGround, row: {...row, height}, rgb,
    vertices: points.length, faces: indices.length / 3, sides: walls.length,
    infill: { points, indices, walls }
  };
}

function localScale(y) {
  const rad = ANCHOR[1] * Math.PI / 180;
  return Math.cos(rad) * Math.cosh(Math.asinh(Math.tan(rad)) - y / (6371008.8 * Math.cos(rad)));
}

// Extract only the triangles of the selected structure. The map and popup
// share the cached decode. Never substitute a different building on the lot.
export function isolateBuilding(model, id) {
  const part = model.picks.find(row => row[8] === id);
  if (!part) return null;
  const [start,end,x0,y0,grade,x1,y1] = part;
  const x = (x0+x1)/2, y = (y0+y1)/2, scale = localScale(y);
  const position = new Float32Array(model.geometry);
  const color = new Uint8Array(model.geometry);
  const detail = new Int16Array(model.geometry);
  const vertices = new Map(), faces = [];
  function vertex(index) {
    if (vertices.has(index)) return vertices.get(index);
    const p = index*6;
    const v = {
      x:(position[p]-x)/scale, y:(position[p+1]-y)/scale, z:(position[p+2]-grade)/scale,
      r:color[4*p+12], g:color[4*p+13], b:color[4*p+14], type:color[4*p+15],
      u:detail[2*p+8]/100, v:detail[2*p+9]/100,
      span:detail[2*p+10]/100, step:detail[2*p+11]/100, eave:0
    };
    vertices.set(index,v);
    return v;
  }
  for (let i=start; i<end; i+=3) {
    const a=vertex(model.indices[i]), b=vertex(model.indices[i+1]), c=vertex(model.indices[i+2]);
    // Each wall is two triangles. Pair its bottom endpoints with the eaves.
    if (a.type && a.z>0 && b.z>0) c.eave = a.z-c.z;
    if (a.type && b.z<0) b.eave = a.z-b.z;
    faces.push([a,b,c]);
  }
  return {id,vertices:[...vertices.values()],faces};
}

export async function selectedBuilding(config, payload, id) {
  const feature = payload.features.find(f => f.id === id);
  if (!feature) return null;
  const model = await prepare(config,payload.features);
  return isolateBuilding(model,feature.properties.sameRoofAs || id);
}

// The binary holds short, local coordinates, indexed roof triangles, and
// outer-wall lengths from the full rings. Tile clipping cannot restart a facade.
export function decode(buffer, inventory) {
  const view = new DataView(buffer);
  const text = new TextDecoder();
  let cursor = 0;
  const word = () => { const v = view.getUint16(cursor, true); cursor += 2; return v; };
  const byte = () => view.getUint8(cursor++);
  const float = () => { const v = view.getFloat32(cursor, true); cursor += 4; return v; };
  const take = length => {
    const data = text.decode(new Uint8Array(buffer, cursor, length)); cursor += length; return data;
  };
  need(take(4) === "NWR1");
  const count = view.getUint32(cursor, true);
  cursor += 4;
  const seen = new Set(), tiles = new Map(), report = [], picks = [];
  let nv = 0, ni = 0;
  for (let j = 0; j < count; ++j) {
    const id = word(), vertices = word(), faces = word(), sides = word();
    const x = float(), y = float(), grade = float(), length = float(), width = float();
    const kind = byte(), flags = byte(), rgb = [byte(), byte(), byte()], key = take(byte());
    const row = inventory[id];
    need(row && row.id === key && !seen.has(key) && !row.alias && row.height > 0);
    need(vertices >= 3 && faces && sides >= 3 && kind < ROOF_KIND_COUNT);
    need(Math.abs(x) < 4400 && Math.abs(y) < 4500 && Math.abs(grade - row.grade) < .001);
    need(width > 0 && length >= width && length < 500);
    seen.add(key);
    const tile = Math.floor(x / 145) + "," + Math.floor(y / 145);
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push({ cursor, x, y, grade, row, vertices, faces, sides, rgb, kind });
    report.push([id, kind, flags, length, width]);
    nv += vertices + 4 * sides;
    ni += 3 * faces + 6 * sides;
    cursor += 12 * vertices + 6 * faces + 10 * sides;
    need(cursor <= buffer.byteLength);
  }
  need(cursor === buffer.byteLength && count === inventory.filter(r => !r.alias && r.height > 0).length);
  for (const row of inventory) {
    if (row.alias || row.height > 0 || !row.infill) continue;
    const mesh = infillMesh(row);
    const tile = Math.floor(mesh.x / 145) + "," + Math.floor(mesh.y / 145);
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push(mesh);
    nv += mesh.vertices + 4 * mesh.sides;
    ni += mesh.faces * 3 + mesh.sides * 6;
  }
  need(nv < 2000000 && ni < 5000000);
  const geometry = new ArrayBuffer(nv * STRIDE);
  const pos = new Float32Array(geometry), color = new Uint8Array(geometry), details = new Int16Array(geometry);
  const indices = new Uint32Array(ni), ranges = [];
  let vertex = 0, index = 0;
  function put(x, y, z, rgb, type, u, v, span, step) {
    const p = vertex * 6;
    pos[p] = x; pos[p+1] = y; pos[p+2] = z;
    color[p*4+12] = rgb[0]; color[p*4+13] = rgb[1]; color[p*4+14] = rgb[2]; color[p*4+15] = type;
    details[p*2+8] = u; details[p*2+9] = v;
    details[p*2+10] = span; details[p*2+11] = step;
    return vertex++;
  }
  const walls = [[222,223,214],[212,219,218],[226,219,201],[200,211,216],[228,224,216],[206,207,199]];
  for (const list of tiles.values()) {
    const start = index;
    let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity, top=-Infinity, bottom=Infinity;
    for (const obj of list) {
      const { row, x, y, grade, vertices, faces, sides, rgb } = obj;
      const infill = obj.infill;
      if (!infill) cursor = obj.cursor;
      const base = vertex, heights = [], pickStart = index;
      let radius=0;
      // Mercator metres are relative to the city origin, just as for the water plane.
      const scale = localScale(y);
      const brightness = rgb[0]*.30 + rgb[1]*.59 + rgb[2]*.11;
      const tint = rgb.map((c,k) => Math.max(51, Math.min(222,
        Math.round(brightness*.94 - 29 + (c-brightness)*.86 + [0,0,11][k]))));
      for (let i = 0; i < vertices; ++i) {
        let px, py, h;
        if (infill) {
          [px, py, h] = infill.points[i];
        } else {
          px = x + view.getInt32(cursor, true) / 1000;
          py = y + view.getInt32(cursor+4, true) / 1000;
          h = view.getInt32(cursor+8, true); cursor += 12;
        }
        need(h >= 140 && h <= 100 * (row.height + 1.02) && Math.hypot(px-x,py-y) < 310);
        radius=Math.max(radius,Math.hypot(px-x,py-y));
        const pz = (grade + h / 100) * scale;
        minX=Math.min(minX,px); maxX=Math.max(maxX,px); minY=Math.min(minY,py); maxY=Math.max(maxY,py);
        top=Math.max(top,pz); bottom=Math.min(bottom,(grade-5)*scale);
        heights.push(h);
        put(px,py,pz,tint,0,0,0,0,0);
      }
      for (let i = 0; i < faces*3; ++i) {
        const v = infill ? infill.indices[i] : word(); need(v < vertices); indices[index++] = v + base;
      }
      if (obj.kind === 6) {
        // Interpolate shading across adaptive survey facets. Explicit gable
        // and hip creases keep their separate normals. Positions never change.
        const normals=new Float32Array(vertices*3);
        for(let j=index-faces*3;j<index;j+=3){
          const a=indices[j]*6,b=indices[j+1]*6,c=indices[j+2]*6;
          const x=pos[b]-pos[a],y=pos[a+1]-pos[b+1],z=pos[b+2]-pos[a+2];
          const X=pos[c]-pos[a],Y=pos[a+1]-pos[c+1],Z=pos[c+2]-pos[a+2];
          const nx=y*Z-z*Y,ny=z*X-x*Z,nz=x*Y-y*X;
          const weight=Math.sign(nz)/Math.max(.15,Math.hypot(nx,ny,nz));
          for(let t=j;t<j+3;t++){
            const at=(indices[t]-base)*3;
            normals[at]+=nx*weight;normals[at+1]+=ny*weight;normals[at+2]+=nz*weight;
          }
        }
        for(let j=0;j<vertices;j++){
          const p=(base+j)*12+8;
          const k=3*j;
          const len=Math.max(.01,Math.hypot(normals[k],normals[k+1],normals[k+2]));
          for(let c=0;c<3;c++)details[p+c]=Math.round(normals[k+c]*100/len);
        }
      }
      const edgeHeights = [];
      const first = cursor;
      for (let i = 0; i < sides; ++i) {
        edgeHeights.push(heights[infill ? infill.walls[i][0] : word()]);
        if (!infill) cursor += 8;
      }
      cursor = first;
      edgeHeights.sort((a,b)=>a-b);
      const eave = edgeHeights[Math.floor(edgeHeights.length * .24)];
      // Fit whole stories between the foundation and the lower eaves.
      const sill = Math.min(Math.max(0,Math.round(row.foundation * 30.48)), Math.max(0,eave-238));
      const floors = Math.max(1, Math.min(Math.floor((eave-sill)/225), Math.round(row.stories || (eave-sill)/305)));
      const step = Math.min(465,Math.round((eave-sill)/floors));
      const levels = step < 210 ? 0 : Math.min(22,floors);
      let seed = 0;
      for (const ch of row.id) seed = (seed*31 + ch.charCodeAt(0)) >>> 0;
      const paint = walls[seed%walls.length];
      const type = 1 + levels + 24 * (row.business ? 4 : (seed % 4));
      for (let i = 0; i < sides; ++i) {
        const [a,b,u,w,span] = infill ? infill.walls[i] : [word(),word(),word(),word(),word()];
        need(a < vertices && b < vertices && span < 32768 && u <= span+1 && w <= span+1);
        const p=(base+a)*6, q=(base+b)*6;
        const startWall=put(pos[p],pos[p+1],pos[p+2],paint,type,u,heights[a]-sill,span,step);
        put(pos[q],pos[q+1],pos[q+2],paint,type,w,heights[b]-sill,span,step);
        put(pos[p],pos[p+1],(grade-5)*scale,paint,type,u,-500-sill,span,step);
        put(pos[q],pos[q+1],(grade-5)*scale,paint,type,w,-500-sill,span,step);
        indices[index++]=startWall;indices[index++]=startWall+1;indices[index++]=startWall+2;
        indices[index++]=startWall+1;indices[index++]=startWall+3;indices[index++]=startWall+2;
      }
      picks.push([pickStart,index,x-radius,y-radius,grade*scale,x+radius,y+radius,(grade+row.height+1.04)*scale,row.id]);
    }
    ranges.push([start,index-start,minX,minY,bottom,maxX,maxY,top]);
  }
  need(vertex===nv && index===ni);
  return { geometry, indices, ranges, report, picks };
}

async function getBinary(url, digest, rows) {
  const r = await fetch(url, {signal: AbortSignal.timeout(60000)});
  if (!r.ok) throw new Error("Building geometry unavailable");
  const wire = await r.arrayBuffer();
  const buffer = new Uint8Array(wire)[0] === 31
    ? await new Response(new Blob([wire]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : wire;
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  need(Array.from(new Uint8Array(hash), x=>x.toString(16).padStart(2,"0")).join("") === digest);
  return decode(buffer, rows);
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      const model = await getBinary(data.url,data.digest,data.rows);
      self.postMessage(model,[model.geometry,model.indices.buffer]);
    } catch (e) { self.postMessage({error:e.message}); }
  };
}

let loaded;
function prepare(config, features) {
  if (loaded) return loaded;
  const rows = features.map(({id,properties:p,geometry})=>({
    infill: p.visualInfillM ? config.infill?.[id] : null,
    ring: p.visualInfillM ? geometry.coordinates[0] : null,
    visualGround: p.visualGroundNavd88Ft * .3048,
    id, alias:p.sameRoofAs, height:p.renderHeightM, grade:p.lidarGroundM, stories:Number(p.stories),
    foundation:Number(p.foundationHeightFt)||0, business:/^COM/.test(p.occupancyType||"")
  }));
  loaded = new Promise((resolve,reject)=>{
    const worker = new Worker(import.meta.url,{type:"module",name:"North Wildwood roof geometry"});
    const timeout=setTimeout(()=>finish(null,new Error("Roof geometry timed out")),75000);
    function finish(result,error) {
      clearTimeout(timeout);worker.terminate();
      if (error) reject(error); else resolve(result);
    }
    worker.onmessage=({data})=>finish(data,data.error ? new Error(data.error) : null);
    worker.onerror=e=>finish(null,new Error(e.message||"Roof worker unavailable"));
    worker.postMessage({url:new URL(config.path,import.meta.url).href,digest:config.sha256,rows});
  }).catch(error=>{loaded=null;throw error});
  return loaded;
}

const vertexSource = `#version 300 es
precision highp float;
uniform mat4 u_projection;
layout(location=0) in vec3 a_position;
layout(location=1) in vec4 a_color;
layout(location=2) in vec4 a_wall;
out vec3 world;
out vec4 wall;
flat out vec4 paint;
void main() {
  world=vec3(a_position.x,-a_position.y,a_position.z);
  paint=vec4(a_color.rgb/255.,a_color.w);
  wall=a_wall*.01;
  gl_Position=u_projection*vec4(a_position,1.);
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 world;
in vec4 wall;
flat in vec4 paint;
out vec4 outputColor;

float coverage(vec2 p, vec2 halfWidth, vec2 aa) {
  vec2 a=1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(p));
  return a.x*a.y;
}
void main() {
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  vec3 base=paint.rgb;
  vec3 sun=normalize(vec3(-.53,-.39,.79));
  float px=max(.002,length(fwidth(world)));
  if(paint.a < .5) {
    if(n.z<0.) n=-n;
    if(length(wall.xyz)>.25) n=normalize(mix(n,normalize(wall.xyz),.71));
    float illumination=.64+.414*max(0.,dot(n,sun))+.071*n.z;
    float row=world.z*.83+world.x*.26+world.y*.14;
    float grain=.012*sin(40.*row)*clamp(1.-px*7.,0.,1.);
    base=base*illumination+vec3(grain);
  } else {
    float u=wall.x,v=wall.y,span=wall.z,level=wall.w;
    float light=.765+.30*max(dot(n,sun),0.);
    float levels=mod(paint.a-1.,24.);
    float style=floor((paint.a-1.)/24.);
    float reveal=clamp(1.-px*2.8,0.,1.);
    float corner=1.-smoothstep(.08,.12+px,min(u,span-u));
    float siding=.022*cos(v*39.27)*clamp(1.-px*8.,0.,1.);
    base=mix(base+vec3(siding),vec3(.97,.964,.93),corner*reveal);
    base*=.86+.14*smoothstep(-.05,1.3,v);
    base=mix(vec3(.69,.69,.66),base,smoothstep(-.1,.04,v));
    // Draw windows on full-height walls in the map and in 3D exports.
    if(levels>.5 && span>1.85 && v>0. && v<level*levels) {
      float spacing=style==4. ? 3.65 : (style==2. ? 2.48 : (style==3. ? 3.64 : 3.05));
      float bays=max(1.,floor((span-.35)/spacing+.5));
      float bay=span/bays;
      float width=style==4. ? 1.14 : (style==3. ? .91 : (style==2. ? .456 : .55));
      vec2 size=vec2(min(width,bay*.325),min(style==1. ? .88 : .733,level*.232));
      vec2 rel=vec2(mod(u,bay)-bay*.5,mod(v,level)-level*.525);
      vec2 aa=max(vec2(.012),.6*fwidth(wall.xy));
      float shadow=coverage(rel+vec2(.04,.075),size+.098,aa);
      float casing=coverage(rel,size+.075,aa);
      float glass=coverage(rel,size,aa);
      float sash=1.-smoothstep(.018,.022+aa.y,abs(rel.y));
      if(style>=3.0) sash=max(sash,1.-smoothstep(.055,.075+aa.x,abs(rel.x)));
      if(style==4.)sash=1.-smoothstep(.026,.044+aa.x,abs(rel.x));
      if(style==1.) {
        float shutter=coverage(rel,size+vec2(.325,.068),aa);
        base=mix(base,vec3(.24,.32,.378),shutter*.86);
      }
      vec3 pane=mix(vec3(.17,.266,.321),vec3(.36,.495,.56),smoothstep(-.7,.7,rel.y));
      pane+=vec3(.05,.065,.076)*n.y;
      base=mix(base,base*.63,shadow);
      base=mix(base,vec3(.985,.964,.911),casing);
      base=mix(base,pane,glass*(1.-sash*.78));
      float sill=coverage(rel+vec2(0.,size.y+.055),vec2(size.x+.128,.049),aa);
      base=mix(base,vec3(.97,.954,.936),sill);
    }
    base*=light;
  }
  outputColor=vec4(base,1.);
}`;

function shader(gl,type,source) {
  const handle=gl.createShader(type);
  gl.shaderSource(handle,source);gl.compileShader(handle);
  if (!gl.getShaderParameter(handle,gl.COMPILE_STATUS)) {
    const msg=gl.getShaderInfoLog(handle);gl.deleteShader(handle);throw new Error(msg);
  }
  return handle;
}

function visible(m,r) {
  // Positive-vertex bounding box test against each clip plane.
  for(let k=0;k<3;++k) for(const sign of [-1,1]) {
    const x=m[3]+sign*m[k], y=m[7]+sign*m[4+k], z=m[11]+sign*m[8+k];
    if (x*r[x<0?2:5]+y*r[y<0?3:6]+z*r[z<0?4:7]+m[15]+sign*m[12+k]<0) return false;
  }
  return true;
}

// Resolve the nearest actual triangle at a screen pixel. The native MapLibre
// hit target has a level cap and can overhang a sloping eave in a pitched view.
function roofPick(model, m, point, canvas) {
  const sx=2*point.x/canvas.clientWidth-1,sy=1-2*point.y/canvas.clientHeight;
  if(!Number.isFinite(sx+sy))return null;
  const pos=new Float32Array(model.geometry);
  const {indices}=model;
  const u=[0,4,8,12].map(k=>m[k]-sx*m[k+3]);
  const v=[0,4,8,12].map(k=>m[k+1]-sy*m[k+3]);
  function line(plane,i) {
    return plane[0]*pos[i]+plane[1]*pos[i+1]+plane[2]*pos[i+2]+plane[3];
  }
  function cuts(p,b){
    const a=p[0],c=p[1],d=p[2];
    return a*b[a<0?2:5]+c*b[c<0?3:6]+d*b[d<0?4:7]+p[3]>=0 &&
      a*b[a<0?5:2]+c*b[c<0?6:3]+d*b[d<0?7:4]+p[3]<=0;
  }
  let nearest=Infinity,result=null;
  for(const b of model.picks){
    if(!cuts(u,b)||!cuts(v,b))continue;
    for(let j=b[0];j<b[1];j+=3) {
      const a=6*indices[j],h=6*indices[j+1],c=6*indices[j+2];
      const ax=line(u,a),bx=line(u,h),cx=line(u,c);
      const ay=line(v,a),by=line(v,h),cy=line(v,c);
      const i=bx*cy-cx*by,k=cx*ay-ax*cy,l=ax*by-bx*ay;
      const sum=i+k+l;
      if(Math.abs(sum)<1e-14||i*sum<0||k*sum<0||l*sum<0)continue;
      const z=(i*pos[a+2]+k*pos[h+2]+l*pos[c+2])/sum;
      if(z<b[4]-.08)continue;
      const x=(i*pos[a]+k*pos[h]+l*pos[c])/sum;
      const y=(i*pos[a+1]+k*pos[h+1]+l*pos[c+1])/sum;
      const w=m[3]*x+m[7]*y+m[11]*z+m[15];
      if(w<=0)continue;
      const depth=(m[2]*x+m[6]*y+m[10]*z+m[14])/w;
      if(depth<nearest && depth>=-1 && depth<=1){nearest=depth;result=b[8];}
    }
  }
  return result;
}

function createLayer(model, options) {
  let map,vao,vbo,ibo,program,projection,origin,unit;
  const m=new Float32Array(16);
  function clear(gl) {
    if(vao)gl.deleteVertexArray(vao);
    if(vbo)gl.deleteBuffer(vbo);
    if(ibo)gl.deleteBuffer(ibo);
    if(program)gl.deleteProgram(program);
    vao=vbo=ibo=program=null;
  }
  function initialize(gl) {
    const prior=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const priorBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    let vs,fs;
    try {
      vs=shader(gl,gl.VERTEX_SHADER,vertexSource);fs=shader(gl,gl.FRAGMENT_SHADER,fragmentSource);
      program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
      projection=gl.getUniformLocation(program,"u_projection");
      vbo=gl.createBuffer();ibo=gl.createBuffer();vao=gl.createVertexArray();
      need(vbo&&ibo&&vao);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,model.geometry,gl.STATIC_DRAW);
      need(gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE)===model.geometry.byteLength);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.STATIC_DRAW);
      need(gl.getBufferParameter(gl.ELEMENT_ARRAY_BUFFER,gl.BUFFER_SIZE)===model.indices.byteLength);
      for (let k=0;k<3;k++)gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(0,3,gl.FLOAT,false,STRIDE,0);
      gl.vertexAttribPointer(1,4,gl.UNSIGNED_BYTE,false,STRIDE,12);
      gl.vertexAttribPointer(2,4,gl.SHORT,false,STRIDE,16);
    } catch(e) {clear(gl);throw e;}
    finally {
      if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);
      gl.bindVertexArray(prior);gl.bindBuffer(gl.ARRAY_BUFFER,priorBuffer);
    }
  }
  return {
    id:LAYER,type:"custom",renderingMode:"3d",
    onAdd(instance,gl) {
      map=instance;
      origin=window.maplibregl.MercatorCoordinate.fromLngLat(ANCHOR,0);
      unit=origin.meterInMercatorCoordinateUnits();
      initialize(gl);
      if (!options.exportOnly) options.setPicker(point=>roofPick(model,m,point,map.getCanvas()));
    },
    onRemove(_map,gl) {clear(gl);if (!options.exportOnly) options.setPicker(null);map=null;},
    render(gl,args) {
      if(!map || map.getZoom()<CUTOVER || map.getPitch()<=10 ||
          !map.getLayer(ORIGINAL) || map.getLayoutProperty(ORIGINAL,"visibility")==="none")return;
      const a=args.defaultProjectionData?.mainMatrix || args.projectionMatrix || args;
      if(!a || gl.isContextLost())return;
      if(!program || !gl.isProgram(program))initialize(gl);
      for(let k=0;k<12;++k)m[k]=a[k]*unit;
      for(let k=0;k<4;++k)m[12+k]=a[k]*origin.x+a[4+k]*origin.y+a[12+k];
      gl.useProgram(program);gl.uniformMatrix4fv(projection,false,m);
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);gl.depthFunc(gl.LESS);
      let calls=0;
      for(const range of model.ranges) {
        if(!visible(m,range))continue;
        gl.drawElements(gl.TRIANGLES,range[1],gl.UNSIGNED_INT,range[0]*4);calls++;
      }
      gl.depthMask(false);gl.bindVertexArray(null);
      if(!options.exportOnly && calls>0 && document.body.dataset.nwRoofDraw!=="ready")
        document.body.dataset.nwRoofDraw="ready";
    }
  };
}

export async function install(map,config,payload,options) {
  const model=await prepare(config,payload.features);
  if (!options.current() || !map.getLayer(ORIGINAL) || map.getLayer(LAYER)) return;
  try {
    map.addLayer(createLayer(model,options),ORIGINAL);
    need(map.getLayer(LAYER));
    // The original layer remains the stable vector-tile hit target and fallback.
    map.setPaintProperty(ORIGINAL,"fill-extrusion-opacity",["step",["zoom"],1,CUTOVER,0]);
    if (!options.exportOnly) {
      document.body.dataset.nwRoofModels=String(model.picks.length);
    }
    map.triggerRepaint();
  } catch(e) {
    if(map.getLayer(ORIGINAL))map.setPaintProperty(ORIGINAL,"fill-extrusion-opacity",1);
    if(map.getLayer(LAYER))map.removeLayer(LAYER);
    throw e;
  }
}
