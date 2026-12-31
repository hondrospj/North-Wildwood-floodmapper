import { buildLandmarks, atlasSize } from "./landmarks.js?v=343955734377ba4a";
import { landmarkMaterial } from "./landmark-facades.js?v=0b26f4572f265476";

// North Wildwood, NJ. Reconstructed roof planes are tied to the verified
// footprint IDs. Window placement is inferred from wall geometry and story data.
const ROOF_KIND_COUNT = 7;
const ANCHOR = [-74.8, 39.005];
const CUTOVER = 15.25;
const LAYER = "nw-measured-roofs";
const ORIGINAL = "nw-3d-buildings";
const STRIDE = 24;

// Shore Fitness at 10th. The inventory joins 1003 and 1005 New Jersey Ave.
// Keep its measured spans and roof, but end the gym frontage at the party wall.
// Reference views for the openings and finishes (no remote textures at runtime):
// https://www.myshorefitness.com/north-wildwood-gym
// https://wildwoodvideoarchive.com/jersey-shore-fitness-gym-unveils-new-mural/
// https://www.bestprosintown.com/nj/north-wildwood/shore-fitness-at-10th-/gallery/#id=IpiqOaR7sr.jpg
// Positions in metres below are photographic estimates, not survey points.
const GYM = "34009_63710";
// Type zero is reserved for the surveyed roof. Trim and awning faces
// project beyond it and must never contribute to plan area.
const CANOPY = 127;
const GYM_FRONT = 128, GYM_MURAL = 129, GYM_BACK = 130, GYM_SERVICE = 131;
const GYM_WIDTH = 14.35;
let gymAtlas;
function gymMaterial() {
  if (gymAtlas) return gymAtlas;
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 4 * 448;
  const g = canvas.getContext("2d", {alpha:false});
  const navy="#142e50", gold="#ffda0d", sky="#39b9ee", steel="#dce2e0", white="#f3f2ec";
  const box=(x,y,w,h,color)=>{g.fillStyle=color; g.fillRect(x,y,w,h);};
  function line(x,y,X,Y,color,width) {
    g.beginPath(); g.moveTo(x,y); g.lineTo(X,Y);
    g.strokeStyle=color; g.lineWidth=width; g.stroke();
  }
  function panel(row,width,color) {
    g.setTransform(canvas.width/width,0,0,56,0,448*row);
    box(0,0,width,8,color);
    box(0,7.89,width,.11,"rgba(0,0,0,.18)");
  }
  function label(text,x,y,h,w,color) {
    g.save();
    g.font="bold 100px 'Arial Narrow',Arial,sans-serif";
    g.textAlign="center"; g.textBaseline="middle";
    g.fillStyle=color;
    g.translate(x,y); g.scale(w/g.measureText(text).width,h/74);
    g.fillText(text,0,0); g.restore();
  }
  function logo(x,y,w) {
    g.save(); g.translate(x,y); g.scale(w,w);
    box(-.38,-.35,.97,.82,"rgba(0,13,30,.36)");
    box(-.5,-.4,1,.8,"#c39a0e"); box(-.5,-.42,.99,.79,gold);
    label("SHORE",0,-.222,.246,.91,navy);
    label("FITNESS",0,.03,.22,.91,navy);
    label("AT 10TH",0,.244,.10,.53,navy);
    g.restore();
  }
  function windowBay(x,y,w,h,panes=1,door=false) {
    const pane=g.createLinearGradient(0,y,0,y+h);
    pane.addColorStop(0,"#274055"); pane.addColorStop(.52,"#87a7bc");
    pane.addColorStop(.56,"#59768c"); pane.addColorStop(1,"#263744");
    box(x-.065,y-.095,w+.13,h+.14,"#0c1a27");
    box(x-.037,y-.034,w+.074,h+.076,steel);
    box(x,y,w,h,pane);
    box(x,y,w,.12,"rgba(4,21,32,.30)");
    g.fillStyle="rgba(247,252,255,.17)";
    g.beginPath(); g.moveTo(x,y);g.lineTo(x+.81*w,y);
    g.lineTo(x+.23*w,y+h);g.lineTo(x,y+h);g.fill();
    for (let i=1;i<panes;i++) box(x+i*w/panes-.021,y,.042,h,steel);
    box(x-.064,y+h,w+.128,.061,white);
    box(x-.058,y+h+.061,w+.12,.032,"rgba(0,0,0,.4)");
    if (door) {
      box(x-.023,y+h-.106,w+.046,.13,"#a4a9ab");
      box(x+.037,y+.84,.045,.38,white);
    }
  }
  function waves(x,y,width,rows) {
    g.strokeStyle=sky; g.lineWidth=.136;
    for(let k=0;k<rows;k++) {
      g.beginPath(); g.moveTo(x,y);
      for(let i=0;i<width-.02;i+=.73) {
        const d=Math.min(.73,width-i);
        g.quadraticCurveTo(x+i+d*.5,y+.31,x+i+d,y);
      }
      g.stroke(); y+=.73;
    }
  }
  // New Jersey Ave. Exposed brick under the canopy, four different openings
  // between recessed entries. Pale upper wall with narrow vertical lights.
  panel(0,24.60,"#e7e6df");
  box(0,.45,GYM_WIDTH,4.26,"#d7d6d0");
  box(0,.65,GYM_WIDTH,.22,white);
  box(0,.87,GYM_WIDTH,.08,"#b6b9ba");
  for (const x of [1.84,3.74,5.64,7.54,9.44,11.34,13.24]) windowBay(x-.175,1.82,.35,1.58);
  box(0,4.54,GYM_WIDTH,3.46,"#b9a697");
  const bricks=["#8e523f","#985d45","#ad6f55","#734036","#995845","#c49579","#a05b42","#704335"];
  for(let j=0;j<44;j++) for(let i=0;i<70;i++) {
    const x=i*.205+(j%2)*.102;
    box(x,4.57+j*.078,Math.min(.191,GYM_WIDTH-x),.066,bricks[(i*7+j*3+((i*j+17)%11))%8]);
  }
  for(const [x,w,n] of [[3.64,2.66,3],[7.54,1.33,1],[9.52,.98,1],[11.12,1.47,1]]) {
    windowBay(x,5.56,w,1.58,n);
  }
  box(0,4.79,2.47,3.21,navy);
  waves(0,5.61,2.47,4);
  // The self-service recess continues the waves around the street corner.
  box(.59,5.51,1.33,2.49,"rgba(0,10,24,.48)");
  windowBay(.81,5.74,.87,2.11,1,true);
  label("SELF-SERVICE",1.245,5.98,.092,.71,gold);
  label("24/7 ENTRANCE",1.245,6.10,.091,.73,gold);
  box(1.86,6.46,.127,.19,"#222d30"); box(1.88,6.49,.08,.03,"#b0c36b");
  box(12.94,4.81,1.41,3.19,"#736253");
  windowBay(13.22,5.69,.84,2.16,1,true);
  const shadow=g.createLinearGradient(0,4.7,0,5.91);
  shadow.addColorStop(0,"rgba(19,17,22,.7)"); shadow.addColorStop(1,"rgba(19,17,22,0)");
  box(0,4.7,GYM_WIDTH,1.21,shadow);
  box(.18,4.77,6.19,.59,white);
  label("SHORE FITNESS AT 10TH",3.28,5.07,.35,5.77,navy);

  // The attached single-storey commercial property has its own finish.
  box(GYM_WIDTH,3.12,10.25,.26,"#c2c5bf");
  box(GYM_WIDTH,3.38,10.25,.09,"#989e9e");
  windowBay(15.18,5.52,3.21,1.67,2);
  windowBay(19.06,5.52,1.02,2.34,1,true);
  windowBay(20.68,5.52,3.28,1.67,2);

  // E 10th Avenue. Locate the seven slot windows independently of the paint.
  // The sign and circular sun fit between the two windows nearest the street.
  panel(1,26.25,navy);
  box(0,4.57,26.25,.035,"#0e213b");
  waves(0,5.61,26.25,4);
  const arc=x=>4.63+.0151*(x-9.84)**2;
  g.beginPath();g.moveTo(2.81,arc(2.81));
  g.quadraticCurveTo(9.84,3.88,16.87,arc(16.87));
  g.strokeStyle=gold;g.lineWidth=.51;g.stroke();
  for(const side of [-1,1]) {
    g.save();g.translate(9.84+side*7.1,5.39);g.rotate(side*.32);g.scale(side,1);
    for(const [x,h,w] of [[-.33,2.80,.76],[.49,1.79,.49],[1.04,.68,.34]]) {
      g.beginPath();g.roundRect(x,-h/2,w,h,.13);g.fillStyle=gold;g.fill();
    }
    g.restore();
  }
  // Each raised hand wraps the curved bar. Mirror the two right grips.
  for(const x of [4.60,7.28,9.84,12.40,15.08]) {
    g.save();g.translate(x,arc(x));g.scale(x>9.84?-1:1,1);
    g.strokeStyle=gold;g.fillStyle=navy;g.lineWidth=.086;g.lineJoin="round";
    g.beginPath();g.moveTo(-.44,8-arc(x));g.lineTo(-.48,1.21);
    g.bezierCurveTo(-.48,.86,-.79,.98,-.79,.43);g.lineTo(-.79,-.04);
    g.lineTo(.79,-.04);g.lineTo(.79,.54);
    g.bezierCurveTo(.79,.91,.49,.97,.49,1.21);g.lineTo(.49,8-arc(x));
    g.fill();g.stroke();
    for(let i=0;i<4;i++) {
      const h=[.55,.67,.70,.59][i];
      g.beginPath();g.roundRect(-.77+.389*i,-h,.37,h+.08,.17);g.fill();g.stroke();
    }
    g.beginPath();g.moveTo(-.78,.49);g.lineTo(-.78,-.04);g.lineTo(.09,-.04);
    g.quadraticCurveTo(.05,.26,-.44,.31);
    g.bezierCurveTo(.06,.28,.27,.72,.26,1.01);g.fill();g.stroke();
    g.restore();
  }
  // Curved yellow lettering above the bar.
  for(const [ch,x,w] of [["R",3.53,1.26],["A",4.88,1.30],["I",5.84,.33],["S",6.74,1.17],
    ["E",7.92,1.11],["T",9.46,1.16],["H",10.71,1.20],["E",11.98,1.09],
    ["B",13.59,1.18],["A",14.98,1.27],["R",16.33,1.26]]) {
    g.save();g.translate(x,arc(x)-1.90);g.rotate(.039*(x-9.84));
    label(ch,0,0,2.03,w,gold);g.restore();
  }
  g.fillStyle=gold;g.beginPath();g.arc(22.22,2.49,1.73,0,2*Math.PI);g.fill();
  logo(22.22,2.47,2.28);
  for(const x of [2.36,5.96,9.47,13.05,16.65,20.15,23.77]) windowBay(x-.155,2.02,.31,1.40);
  box(24.53,1.04,.10,6.93,"#0a192d");box(24.62,1.04,.038,6.93,"#2f4961");
  box(24.43,6.13,.25,.32,"#25303a");box(24.48,6.18,.13,.18,steel);
  box(0,.73,26.25,.42,white);box(0,1.15,26.25,.06,"#80899a");

  // Rear exercise yard. Upper landing, external steel stairs and utility runs.
  panel(2,GYM_WIDTH,"#eceee9");
  box(9.04,2.38,1.09,2.14,"#253341");box(9.17,2.48,.86,1.97,"#354759");
  box(11.44,5.67,.98,2.22,"#a2abaf");box(11.51,5.73,.84,2.12,white);
  for(const x of [12.96,13.43,13.78]) {
    box(x,1.13,.098,6.83,"#9da5aa");box(x,1.13,.065,6.83,white);
  }
  const iron="#202730";
  box(8.03,4.51,2.7,.22,iron);
  for(const x of [8.03,10.61]) box(x,3.46,.118,4.54,iron);
  for(let i=0;i<=6;i++) {
    line(8.03,3.46+i*.16,10.72,3.46+i*.16,iron,.045);
    line(3.22,6.88+i*.16,8.03,3.46+i*.16,iron,.045);
  }
  line(3.22,7.88,8.03,4.56,iron,.151);
  for(let i=0;i<18;i++)box(3.17+i*.27,7.88-i*.19,.34,.083,iron);
  for(let i=0;i<5;i++)box(3.22+i*.96,6.88-i*.684,.062,1.04,iron);
  panel(3,24,"#e0e2dc");
  gymAtlas=canvas;
  return canvas;
}

// Project the shingled awning from the actual front edge. Its short hip
// faces E 10th. Both the picker and the selected-house view use this mesh.
const canopyTop = [
  [0,0,3.34], [0,1.03,3.34], [GYM_WIDTH,1.03,3.34], [GYM_WIDTH,0,3.34],
  [0.96,0,4.22], [GYM_WIDTH,0,4.22]
];
const canopyTrim = [
  [0,0,3.34], [0,1.03,3.34], [GYM_WIDTH,1.03,3.34], [GYM_WIDTH,0,3.34],
  [0,0,3.23], [0,1.03,3.23], [GYM_WIDTH,1.03,3.23], [GYM_WIDTH,0,3.23]
];
const canopyFaces = [
  0,1,4, 4,1,2, 4,2,5, 5,2,3,
  6,7,10, 7,11,10, 7,8,11, 8,12,11, 8,9,12, 9,13,12,
  10,11,12, 10,12,13
];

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
  id = model.landmarks?.aliases.get(id) || id;
  const part = model.picks.find(row => row[8] === id);
  if (!part) return null;
  const [,,x0,y0,grade,x1,y1] = part;
  const [start,end] = model.landmarks?.complexes?.get(id) || part;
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
    if (a.type && a.type!==CANOPY && a.z>0 && b.z>0) c.eave = a.z-c.z;
    if (a.type && b.z<0) b.eave = a.z-b.z;
    faces.push([a,b,c]);
  }
  const mesh = {id,vertices:[...vertices.values()],faces};
  if (id===GYM && typeof document !== "undefined") {
    const atlas = gymMaterial();
    mesh.facade = atlas.getContext("2d").getImageData(0,0,atlas.width,atlas.height);
  }
  if (model.landmarks?.views.has(id)) {
    mesh.view = model.landmarks.views.get(id);
    if (typeof document !== "undefined") {
      const atlas = landmarkMaterial(model.landmarks.tiles, atlasSize, atlasSize);
      // Copy only the material rows used by this structure.
      let lo=atlas.height, hi=0;
      for (const v of vertices.values()) if (v.type===132) {
        const y=Math.floor(v.v*10);
        lo=Math.min(lo,y); hi=Math.max(hi,y);
      }
      if (hi>=lo) {
        const { width, height, data } = atlas.getContext("2d").getImageData(0,lo,atlas.width,hi-lo+1);
        mesh.facade = { width, height, data, top:lo };
      }
    }
  }
  return mesh;
}

export async function selectedBuilding(config, payload, id) {
  const feature = payload.features.find(f => f.id === id);
  if (!feature) return null;
  const model = await prepare(config,payload.features);
  return isolateBuilding(model,feature.properties.sameRoofAs || id);
}

// The binary holds short, local coordinates, indexed roof triangles, and
// outer-wall lengths from the full rings. Tile clipping cannot restart a facade.
export function decode(buffer, inventory, landmarks = null) {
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
    report.push([id, kind, flags, length, width]);
    // Keep validating the source inventory. An independently modeled site
    // replaces all of its tiled fragments before either GPU pass or picking.
    if (!landmarks?.aliases.has(key)) {
      const tile = Math.floor(x / 145) + "," + Math.floor(y / 145);
      if (!tiles.has(tile)) tiles.set(tile, []);
      tiles.get(tile).push({ cursor, x, y, grade, row, vertices, faces, sides, rgb, kind });
      if (key === GYM) {
        nv += canopyTop.length + canopyTrim.length;
        ni += canopyFaces.length;
      }
      nv += vertices + 4 * sides;
      ni += 3 * faces + 6 * sides;
    }
    cursor += 12 * vertices + 6 * faces + 10 * sides;
    need(cursor <= buffer.byteLength);
  }
  need(cursor === buffer.byteLength && count === inventory.filter(r => !r.alias && r.height > 0).length);
  for (const row of inventory) {
    if (landmarks?.aliases.has(row.id) || row.alias || row.height > 0 || !row.infill) continue;
    const mesh = infillMesh(row);
    const tile = Math.floor(mesh.x / 145) + "," + Math.floor(mesh.y / 145);
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push(mesh);
    nv += mesh.vertices + 4 * mesh.sides;
    ni += mesh.faces * 3 + mesh.sides * 6;
  }
  if (landmarks) {
    const ids = new Set(inventory.map(row=>row.id));
    for (const site of landmarks.models) {
      need(site.ids.every(id=>ids.has(id)));
      nv += site.vertices.length;
      ni += site.indices.length;
    }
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
      const gym = row.id === GYM;
      const sill = gym ? 0 : Math.min(Math.max(0,Math.round(row.foundation * 30.48)), Math.max(0,eave-238));
      // A default one-story record on a high-rise formerly filled only the
      // bottom 4.65 m. Estimate bays from the measured clear height in that case.
      const clearance = eave-sill;
      const undercount = clearance > 650 && clearance > 465 * (row.stories || 1);
      const count = undercount ? clearance/(row.business ? 345 : 305) : row.stories || clearance/305;
      const floors = Math.max(1, Math.min(Math.floor(clearance/225), Math.round(count)));
      const step = Math.min(465,Math.round((eave-sill)/floors));
      const levels = step < 210 ? 0 : Math.min(22,floors);
      let seed = 0;
      for (const ch of row.id) seed = (seed*31 + ch.charCodeAt(0)) >>> 0;
      const paint = walls[seed%walls.length];
      let corner, end;
      const wallType = 1 + levels + 24 * (row.business ? 4 : (seed % 4));
      for (let i = 0; i < sides; ++i) {
        const [a,b,u,w,span] = infill ? infill.walls[i] : [word(),word(),word(),word(),word()];
        need(a < vertices && b < vertices && span < 32768 && u <= span+1 && w <= span+1);
        const p=(base+a)*6, q=(base+b)*6;
        const type = !gym ? wallType : span===2460 ? GYM_FRONT : span===2625 ? GYM_MURAL :
          span===1435 ? GYM_BACK : GYM_SERVICE;
        if (type===GYM_FRONT) {
          if (u===span || w===span) corner = u===span ? p : q;
          if (u===0 || w===0) end = u===0 ? p : q;
        }
        const startWall=put(pos[p],pos[p+1],pos[p+2],paint,type,u,heights[a]-sill,span,step);
        put(pos[q],pos[q+1],pos[q+2],paint,type,w,heights[b]-sill,span,step);
        put(pos[p],pos[p+1],(grade-5)*scale,paint,type,u,-500-sill,span,step);
        put(pos[q],pos[q+1],(grade-5)*scale,paint,type,w,-500-sill,span,step);
        indices[index++]=startWall;indices[index++]=startWall+1;indices[index++]=startWall+2;
        indices[index++]=startWall+1;indices[index++]=startWall+3;indices[index++]=startWall+2;
      }
      if (gym) {
        need(corner!==undefined && end!==undefined);
        const x0=pos[corner], y0=pos[corner+1];
        const dx=pos[end]-x0, dy=pos[end+1]-y0, factor=scale/Math.hypot(dx,dy);
        const start=vertex;
        for (const part of [canopyTop,canopyTrim]) {
          const color=part===canopyTop ? [107,91,80] : [233,230,214];
          for (const [d,over,z] of part) {
            const px=x0+factor*(dx*d-dy*over), py=y0+factor*(dy*d+dx*over);
            put(px,py,(grade+z)*scale,color,CANOPY,0,0,0,0);
            radius=Math.max(radius,Math.hypot(px-x,py-y));
            minX=Math.min(minX,px);maxX=Math.max(maxX,px);
            minY=Math.min(minY,py);maxY=Math.max(maxY,py);
          }
        }
        for (const i of canopyFaces) indices[index++]=start+i;
      }
      picks.push([pickStart,index,x-radius,y-radius,grade*scale,x+radius,y+radius,(grade+row.height+1.04)*scale,row.id]);
    }
    ranges.push([start,index-start,minX,minY,bottom,maxX,maxY,top]);
  }
  const model = { geometry, indices, ranges, report, picks };
  if (landmarks) {
    const { models, aliases, views, tiles } = landmarks;
    model.landmarks = { aliases, views, tiles, complexes: new Map() };
    for (const site of models) {
      const start = index, base = vertex, scale = localScale(site.y);
      const ground = site.grade * scale;
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,top=-Infinity;
      for (const [x,y,z,c,type,u,v] of site.vertices) {
        const height = ground+z*scale;
        put(x,y,height,c,type,u,v,0,0);
        x0=Math.min(x0,x); x1=Math.max(x1,x);
        y0=Math.min(y0,y); y1=Math.max(y1,y);
        top=Math.max(top,height);
      }
      for (const i of site.indices) indices[index++]=base+i;
      ranges.push([start,index-start,x0,y0,ground-5*scale,x1,y1,top]);
      for (let i=0;i<site.sections.length;i++) {
        const [offset,id]=site.sections[i];
        // The marina and Regency wings touch. Pick their flood records
        // separately but include adjoining walls in the flood illustration.
        if (site.key==="bay" || site.key==="regency")
          model.landmarks.complexes.set(id,[start,index]);
        const end=site.sections[i+1]?.[0] ?? site.indices.length;
        picks.push([start+offset,start+end,x0,y0,ground,x1,y1,top,id]);
      }
    }
  }
  need(vertex===nv && index===ni);
  return model;
}

// Inventory-specific render aliases. Each smaller record has the same data
// source, a north/south or east/west tile cut over 3 m, >=99.5% containment,
// no projection beyond 12 cm and >=40% shared perimeter. A measured fragment
// never yields to a height estimate. Complementary fragments keep both meshes.
// All records retain their original pick triangles, IDs and flood associations.
const clippedFootprints = new Map([
  ["34009_110818", "vector-724"],
  ["34009_101545", "vector-740"],
  ["34009_84348", "vector-757"],
  ["34009_64515", "vector-1205"],
  ["vector-1244", "vector-1205"],
  ["34009_136928", "vector-1303"],
  ["34009_136967", "vector-1346"],
  ["vector-1490", "vector-1472"],
  ["34009_88080", "vector-1491"],
  ["34009_88079", "vector-1497"],
  ["34009_23817", "vector-2351"],
  ["vector-2452", "vector-2510"],
  ["vector-2481", "vector-2510"],
  ["vector-2442", "vector-2510"],
  ["vector-2519", "34009_150323"],
  ["vector-2956", "34009_183910"],
  ["34009_162558", "vector-3075"],
  ["34009_162555", "vector-3076"],
  ["vector-3112", "vector-3095"],
  ["34009_148273", "vector-3095"],
  ["34009_159229", "vector-3824"],
  ["34009_62767", "vector-3830"],
  ["34009_159231", "vector-3825"],
  ["vector-4350", "34009_110635"],
  ["34009_109060", "vector-4516"],
  ["34009_151888", "vector-4581"],
  ["34009_151890", "vector-4582"],
  ["34009_26167", "vector-4592"],
  ["34009_118180", "vector-4713"],
  ["34009_132685", "vector-5160"],
  ["34009_101160", "vector-5349"],
  ["34009_84344", "vector-813"],
  ["vector-819", "vector-820"],
  ["34009_140427", "vector-820"],
  ["34009_25584", "vector-1460"],
  ["vector-1507", "34009_155204"],
  ["vector-1504", "vector-1499"],
  ["34009_83490", "vector-5215"],
  ["34009_97326", "vector-5428"],
  ["vector-5435", "vector-5422"],
  ["34009_123548", "vector-5484"],
  ["vector-6186", "vector-6184"],
  ["vector-6197", "vector-6185"],
  ["vector-6206", "34009_63289"],
  ["vector-6207", "vector-6192"],
  ["vector-6216", "34009_63278"],
]);

// Only known overlapping footprints participate. A tiled outline may repeat a
// single wall as many short strips in one record and one long strip in another.
// Keep the original triangles for picking and individual building elevations.
function reconcileWalls(model, pairs) {
  const {geometry,indices,ranges,picks} = model;
  const pos = new Float32Array(geometry), bytes = new Uint8Array(geometry);
  const attrs = new Int16Array(geometry);
  const present = new Set(picks.map(row => row[8]));
  const omitted = [], requested = new Set(pairs.flat()), records = new Map();
  for (const [start,end,,,grade,,,,id] of picks) {
    // Custom facades already replaced their overlapping source records.
    if (model.landmarks?.views.has(id)) continue;
    // Drop the entire repeated shell, including its internal cut face and
    // its duplicate roof. Never drop a record if its full outline is absent.
    if (present.has(clippedFootprints.get(id))) {
      omitted.push([start,[],end-start]);
      continue;
    }
    if (!requested.has(id)) continue;
    let area = 0, height = 0;
    const strips = [];
    for (let i = start; i < end;) {
      const a = indices[i]*6, b = indices[i+1]*6, c = indices[i+2]*6;
      const x = pos[a], y = pos[a+1], dx = pos[b]-x, dy = pos[b+1]-y;
      if (!bytes[4*a+15]) {
        area += Math.abs(dx*(pos[c+1]-y) - dy*(pos[c]-x)) / 2;
        i += 3;
        continue;
      }
      const length = Math.hypot(dx,dy);
      if (length > .001) {
        strips.push({i,a,b,x,y,length,ux:dx/length,uy:dy/length,covered:[]});
        height = Math.max(height,pos[a+2]-grade,pos[b+2]-grade);
      }
      i += 6;
    }
    // Rank once for the entire footprint, so the winning material never
    // alternates from one short triangle to the next on the same facade.
    records.set(id,{strips,rank:height + 2*Math.log1p(area)});
  }
  for (const [first,second] of pairs) {
    let winner = records.get(first), other = records.get(second);
    if (!winner || !other) continue;
    if (winner.rank < other.rank) [winner,other] = [other,winner];
    for (const s of other.strips) for (const t of winner.strips) {
      const cos = s.ux*t.ux + s.uy*t.uy;
      if (Math.abs(cos) < .9998) continue;
      const x = t.x-s.x, y = t.y-s.y;
      const start = x*s.ux + y*s.uy, delta = t.length*cos;
      let lo = Math.max(0,Math.min(start,start+delta));
      let hi = Math.min(s.length,Math.max(start,start+delta));
      if (hi-lo < .001) continue;
      const offset = s.ux*y-s.uy*x, slope = (s.ux*t.uy-s.uy*t.ux)/cos;
      if (Math.max(Math.abs(offset+(lo-start)*slope), Math.abs(offset+(hi-start)*slope)) > .04) continue;
      // Snap just the endpoints affected by millimetre vertex quantization.
      if (lo < .003) lo = 0;
      if (s.length-hi < .003) hi = s.length;
      const dz = (pos[t.b+2]-pos[t.a+2])/delta;
      s.covered.push({lo,hi,z:pos[t.a+2]-start*dz,dz});
    }
  }

  const replacements = new Map(), extra = [];
  const mix = (a,b,t) => a + (b-a)*t;
  for (const {strips} of records.values()) for (const s of strips) {
    if (!s.covered.length) continue;
    const fragments = [];
    replacements.set(s.i,fragments);
    const {a,b,length} = s;
    const top = d => mix(pos[a+2],pos[b+2],d/length);
    const ground = pos[indices[s.i+2]*6+2];
    const cuts = [0,length];
    for (const line of s.covered) {
      cuts.push(line.lo,line.hi);
      // Keep the upper portion where the losing eave extends above its neighbor.
      const cross = (line.z-top(0))/((top(length)-top(0))/length-line.dz);
      if (cross > line.lo && cross < line.hi) cuts.push(cross);
    }
    cuts.sort((x,y)=>x-y);
    for (let n=1; n<cuts.length; n++) {
      const lo=cuts[n-1], hi=cuts[n];
      if (hi-lo < .0005) continue;
      let left=ground, right=ground;
      for (const line of s.covered) {
        if (line.lo >= hi || line.hi <= lo) continue;
        left = Math.max(left,line.z + line.dz*lo);
        right = Math.max(right,line.z + line.dz*hi);
      }
      const z0=top(lo), z1=top(hi);
      if (left >= z0-.001 && right >= z1-.001) continue;
      const k = geometry.byteLength/STRIDE + extra.length;
      extra.push([s,lo,z0],[s,hi,z1],[s,lo,Math.min(z0,left)],[s,hi,Math.min(z1,right)]);
      fragments.push(k,k+1,k+2,k+1,k+3,k+2);
    }
  }

  // Preserve the original vertex prefix. Interpolate texture coordinates in
  // the initial wall's frame so a trimmed portion never starts a new window row.
  if (extra.length) {
    const extended = new ArrayBuffer(geometry.byteLength+extra.length*STRIDE);
    const dst = new Uint8Array(extended), xyz = new Float32Array(extended), details = new Int16Array(extended);
    dst.set(bytes);
    let p = geometry.byteLength/4;
    for (const [s,d,z] of extra) {
      const {a,b} = s, t = d/s.length;
      const top = mix(pos[a+2],pos[b+2],t), base = indices[s.i+2]*6;
      xyz[p]=mix(pos[a],pos[b],t); xyz[p+1]=mix(pos[a+1],pos[b+1],t); xyz[p+2]=z;
      dst.set(bytes.subarray(a*4+12,a*4+24),p*4+12);
      details[p*2+8] = Math.round(mix(attrs[a*2+8],attrs[b*2+8],t));
      const v = mix(attrs[a*2+9],attrs[b*2+9],t);
      details[p*2+9] = Math.round(mix(attrs[base*2+9],v,(z-pos[base+2])/(top-pos[base+2])));
      p += 6;
    }
    model.geometry = extended;
  }
  const edits = omitted.concat([...replacements].map(([index,part])=>[index,part,6]));
  edits.sort((a,b)=>a[0]-b[0]);
  const draw = new Uint32Array(indices.length + edits.reduce((n,[,part,size])=>n+part.length-size,0));
  let out = 0, e = 0;
  model.drawRanges = ranges.map(([start,count,...bounds]) => {
    const first = out, end = start+count;
    while (e < edits.length && edits[e][0] < end) {
      const [index,part,size] = edits[e++];
      draw.set(indices.subarray(start,index),out); out += index-start;
      draw.set(part,out); out += part.length;
      start = index+size;
    }
    draw.set(indices.subarray(start,end),out); out += end-start;
    return [first,out-first,...bounds];
  });
  model.drawIndices = draw;
  return model;
}

async function getBinary(url, digest, rows) {
  const r = await fetch(url, {signal: AbortSignal.timeout(60000)});
  if (!r.ok) throw new Error("Building geometry unavailable");
  const wire = await r.arrayBuffer();
  const buffer = new Uint8Array(wire)[0] === 31
    ? await new Response(new Blob([wire]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : wire;
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  need(Array.from(new Uint8Array(hash), x=>x.toString(16).padStart(2,"0")).join("") === digest);
  return decode(buffer, rows, buildLandmarks());
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      const model = await getBinary(data.url,data.digest,data.rows);
      reconcileWalls(model, data.pairs || []);
      self.postMessage(model,[model.geometry,model.indices.buffer,model.drawIndices.buffer]);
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
    worker.postMessage({url:new URL(config.path,import.meta.url).href,digest:config.sha256,rows,pairs:config.sharedWalls});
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
uniform sampler2D u_facade;
uniform sampler2D u_landmarks;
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
  } else if(paint.a == ${CANOPY}.) {
    float light=.67+.38*max(0.,dot(n,sun))+.05*n.z;
    float course=fract((world.z+world.x*.002)*9.);
    float seam=(1.-smoothstep(.0,.11,course))*max(n.z,0.)*clamp(1.-px*9.,0.,1.);
    base*=light-.15*seam;
  } else if(paint.a == 132.) {
    vec2 uv=wall.xy*10./vec2(textureSize(u_landmarks,0));
    float lod=clamp(log2(max(.001,px*34.)),0.,2.);
    base=textureLod(u_landmarks,uv,lod).rgb;
    base*=.81+.28*max(dot(n,sun),0.);
  } else if(paint.a >= 128.) {
    // Atlas rows follow the original wall runs. U increases clockwise on
    // the surveyed ring, hence the reversal when facing the building.
    float x=clamp(1.-wall.x/max(.01,wall.z),.001,.999);
    float y=clamp(1.-wall.y/8.,.005,.995);
    vec2 uv=vec2(x,(paint.a-128.+y)/4.);
    base=textureLod(u_facade,uv,clamp(log2(max(.001,px*56.)),0.,3.)).rgb;
    base*=.79+.28*max(dot(n,sun),0.);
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
  let map,vao,vbo,ibo,program,projection,origin,unit,facade,landmarkTexture,landmarkSampler;
  const m=new Float32Array(16);
  function clear(gl) {
    if(vao)gl.deleteVertexArray(vao);
    if(vbo)gl.deleteBuffer(vbo);
    if(ibo)gl.deleteBuffer(ibo);
    if(facade)gl.deleteTexture(facade);
    if(landmarkTexture)gl.deleteTexture(landmarkTexture);
    if(program)gl.deleteProgram(program);
    vao=vbo=ibo=program=facade=landmarkTexture=null;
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
      landmarkSampler=gl.getUniformLocation(program,"u_landmarks");
      const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);
      const oldFlip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
      function texture(canvas) {
        const handle=gl.createTexture(); need(handle);
        gl.bindTexture(gl.TEXTURE_2D,handle);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        return handle;
      }
      try {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        facade=texture(gymMaterial());
        landmarkTexture=texture(landmarkMaterial(model.landmarks.tiles,atlasSize,atlasSize));
      } finally {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,oldFlip);
        gl.bindTexture(gl.TEXTURE_2D,oldTexture);
      }
      vbo=gl.createBuffer();ibo=gl.createBuffer();vao=gl.createVertexArray();
      need(vbo&&ibo&&vao);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,model.geometry,gl.STATIC_DRAW);
      need(gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE)===model.geometry.byteLength);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.drawIndices,gl.STATIC_DRAW);
      need(gl.getBufferParameter(gl.ELEMENT_ARRAY_BUFFER,gl.BUFFER_SIZE)===model.drawIndices.byteLength);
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
      // Keep the gym on unit zero. Restore both of the host map's bindings.
      gl.uniform1i(landmarkSampler,1);
      const oldUnit=gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE0);
      const oldBinding=gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D,facade);
      gl.activeTexture(gl.TEXTURE1);
      const oldLandmarks=gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D,landmarkTexture);
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);gl.depthFunc(gl.LESS);
      let calls=0;
      for(const range of model.drawRanges) {
        if(!visible(m,range))continue;
        gl.drawElements(gl.TRIANGLES,range[1],gl.UNSIGNED_INT,range[0]*4);calls++;
      }
      gl.bindTexture(gl.TEXTURE_2D,oldLandmarks);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,oldBinding);
      gl.activeTexture(oldUnit);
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
