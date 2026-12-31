// Local surveys · North Wildwood, NJ. See tools/north_wildwood_lidar/landmarks.md.
// [name, [click ID, ...alternate records], [anchor X,Y, basis Xx,Xy,Yx,Yy],
// ground in m NAVD88, street side, oblique angle in degrees]. Bounds and
// roof sections come from point returns. IDs only link back to flood records.
export const sites = {
  hall: ["City Hall", ["34009_140361"], [348.417, 472.066, -0.6842262, 0.7293344, 0.7263778, 0.6870113], 2.5, 0, 15],
  police: ["North Wildwood Police Headquarters", ["34009_140358"], [348.417, 472.066, -0.6842262, 0.7293344, 0.7263778, 0.6870113], 2.32, 1, 20],
  rec: ["North Wildwood Community Center", ["34009_110635", "vector-4350"], [154.733, 288.913, -0.6842243, 0.7293681, 0.7264115, 0.6870092], 1.62, 2, -17],
  mace: ["Margaret Mace School", ["34009_183910", "vector-2956", "34009_183909"], [213.421, 684.115, -0.6841953, 0.7293269, 0.7263702, 0.6869804], 2.16, 0, 11],
  hereford: ["Hereford Inlet Lighthouse", ["34009_67520", "vector-5248"], [759.459, -198.324, -0.6843223, 0.7293596, 0.7264034, 0.6871073], 1.93, 0, 20],
  catholic: ["Wildwood Catholic Academy", ["34009_196495", "vector-3532"], [-220.61, 613.384, -0.6841615, 0.7293714, 0.7264145, 0.6869464], 2.42, 2, 12],
  hq: ["Fire Headquarters", ["34009_133017"], [314.5, -124.315, -0.6842749, 0.7293919, 0.7264355, 0.6870598], 1.75, 2, 14],
  central: ["North Wildwood Volunteer Fire Company No. 1", ["34009_63966"], [-81.116, 656.693, -0.6841706, 0.7293552, 0.7263984, 0.6869556], 1.68, 0, -16],
  anglesea: ["Anglesea Volunteer Fire Company No. 1", ["34009_132929"], [477.294, -219.728, -0.6842982, 0.7293863, 0.72643, 0.6870831], 1.37, 0, 13],
  greek: ["St. Demetrios Greek Orthodox Church", ["34009_63287"], [583.702, -873.492, 0.0645786, 1.0000239, 0.9959715, -0.0648413], 1.63, 0, 15],
  simeon: ["St. Simeon’s by-the-Sea", ["34009_64515", "vector-1244", "vector-1205", "vector-1270"], [-745.751, 1248.894, -0.684058, 0.7293594, 0.7264021, 0.6868429], 2.2, 2, 14],
  chapel: ["North Wildwood United Methodist Church", ["34009_116906"], [584.789, -185.877, -0.6843052, 0.7293738, 0.7264175, 0.6870901], 1.7, 2, 22],
  king: ["Christ the King", ["34009_100997", "vector-5018"], [685.519, 90.451, -0.6842904, 0.7293397, 0.7263834, 0.6870755], 2.16, 0, -17],
  pub: ["Anglesea Pub", ["34009_23628"], [465.752, -342.67, -0.6843078, 0.7293985, 0.7264423, 0.6870927], 1.51, 3, 22],
  keenan: ["Keenan’s Irish Pub", ["34009_117840"], [589.882, -339.749, -0.684319, 0.7293874, 0.7264312, 0.6871039], 1.39, 0, 18],
  acropolis: ["Acropolis Oceanfront Resort", ["34009_117780"], [1020.606, 428.345, -0.6842919, 0.7292795, 0.7263231, 0.6870772], 2.53, 2, 11],
  aloha: ["Aloha Oceanfront Motel", ["34009_151891"], [1067.582, 380.501, -0.6843003, 0.7292798, 0.7263234, 0.6870856], 2.46, 1, 13],
  athens: ["Athens II Motor Inn", ["34009_151886"], [1010.966, 285.008, -0.6843034, 0.7292934, 0.7263371, 0.6870887], 2.02, 3, -20],
  condor: ["Condor Motel", ["34009_109104"], [261.68, 1090.409, -0.6841645, 0.7292856, 0.7263287, 0.6869497], 1.96, 1, 21],
  matador: ["Matador Oceanfront Resort", ["34009_109102"], [309.338, 1112.899, -0.6841669, 0.7292794, 0.7263225, 0.6869522], 2.01, 2, 16],
  florentine: ["Florentine Family Motel", ["34009_124408", "34009_124380"], [-84.692, 1193.755, -0.6841236, 0.7293065, 0.7263495, 0.6869088], 2.25, 1, -26],
  montego: ["Montego Bay Resort", ["34009_155204", "vector-1499", "vector-1507", "vector-1504"], [213.434, 1248.519, -0.6841463, 0.7292754, 0.7263184, 0.6869316], 1.9, 2, -9],
  boardwalk: ["1900 Boardwalk", ["34009_124393"], [92.894, 1359.631, -0.6841255, 0.7292758, 0.7263188, 0.6869108], 1.76, 2, 13],
  gateway: ["Gateway 26", ["34009_118539"], [-340.175, 1627.115, -0.6840624, 0.7292893, 0.726332, 0.6868477], 2.11, 2, -12],
  american: ["American Inn", ["34009_23812", "vector-2344"], [435.076, 1006.963, -0.6841877, 0.729278, 0.7263212, 0.686973], 2.21, 2, -16],
  acme: ["ACME Markets", ["34009_150323", "vector-2519"], [-1112.84, 795.867, -0.6840635, 0.7294329, 0.7264757, 0.6868482], 1.62, 2, 12],
  tank: ["North Wildwood Water Tower", ["34009_63051"], [287.567, -17.469, -0.6842632, 0.7293845, 0.726428, 0.687048], 1.63, 0, 16],
  bay: ["Marina Bay Towers", ["34009_118180", "vector-4713", "34009_118176", "vector-4712"], [79.465, -166.821, -0.684257, 0.7294163, 0.7264599, 0.6870417], 1.47, 0, 22],
  regency: ["Regency Towers", ["34009_159231", "vector-3825", "vector-3834", "vector-3850", "34009_159229", "vector-3824"], [902.647, 522.739, -0.6842728, 0.7292812, 0.7263248, 0.6870581], 2.43, 1, -23],
  pointe: ["The Pointe at Moore’s Inlet", ["vector-5437", "vector-5423"], [690.785, -565.852, -0.684348, 0.7293992, 0.7264431, 0.6871328], 1.88, 3, 19],
  lollipop: ["Lollipop Motel", ["34009_110936"], [-448.842, 1288.683, -0.6840819, 0.7293298, 0.7263725, 0.6868669], 2.13, 0, -14],
  freshAir: ["Children’s Fresh Air Home", ["34009_63446"], [328.993, 659.202, -0.6842081, 0.7293191, 0.7263624, 0.6869933], 2.2, 2, 16],
  russo: ["Russo’s Market", ["34009_148271"], [613.6, 701.889, -0.6842306, 0.7292902, 0.7263336, 0.6870159], 2.03, 0, -23],
  inlet: ["The Inlet", ["34009_97326", "vector-5428"], [697.707, -448.561, -0.6843384, 0.7293879, 0.7264317, 0.6871233], 1.66, 3, 19],
  owen: ["Owen’s Pub", ["34009_132909"], [-274.474, 696.645, -0.6841493, 0.7293685, 0.7264116, 0.6869343], 1.58, 1, -19],
  samuel: ["Samuel’s Pancake House", ["34009_132798"], [29.629, 990.489, -0.6841518, 0.7293151, 0.7263581, 0.6869369], 2.22, 2, -23],
  starlite: ["Starlite Diner", ["34009_101153"], [381.516, -834.624, -0.6843429, 0.7294508, 0.7264947, 0.6871275], 1.43, 1, -18],
  cabana: ["Hotel Cabana", ["34009_148317", "vector-802"], [-142.193, 1500.791, -0.6840916, 0.7292835, 0.7263264, 0.6868769], 2.07, 1, 16],
  sturdy: ["Sturdy Savings Bank", ["34009_128884"], [-536.718, 766.001, -0.6841192, 0.7293852, 0.7264281, 0.686904], 2.0, 2, -17],
  wawa: ["Wawa", ["34009_67750"], [303.083, -795.547, -0.6843323, 0.7294542, 0.726498, 0.6871168], 1.62, 0, -13],
};

const PI = Math.PI;
const limestone = "#eee6d4", ivory = "#f9f5e8", concrete = "#bdb8ae", steel = "#69818b";
const slate = "#566371", charcoal = "#404851", copper = "#6a9284", brick = "#9d5542";
const roof = "#aaa9a4", felt = "#777e83", white = "#eceee9", sand = "#dcc6a7";
const dark = "#273849", bronze = "#8f5a38", brass = "#e5b860", glass = "#6995a9";
const mix = (a,b,t) => a+(b-a)*t;
const point = (a,b,t) => [mix(a[0],b[0],t),mix(a[1],b[1],t)];
const corners = (x,y,X,Y) => [[x,y],[X,y],[X,Y],[x,Y]];
const rgb = c => {
  const v = parseInt(c.slice(1),16);
  return [v>>16, (v>>8)&255, v&255];
};
const repeat = (k,n) => Array(n).fill(k);
const row = (...cells) => cells.flat();
const bays = (k,n,r=1) => ({rows:repeat(repeat(k,n),r)});
const course = (...rows) => ({rows});
const heights = h => Array.isArray(h) ? h : repeat(h,4);

// Allocate patterns once, irrespective of how many openings use them. Keep a
// border for mipmapped filtering. Coordinates in the vertex stream are signed
// shorts, in tenths of a texel. The worker never needs a canvas.
const sizes = { hall:[816,320], hallL:[368,256], hallR:[368,256],
  maceGate:[200,272], academyGate:[176,248], greekEntry:[224,136],
  arcade:[384,112], market:[352,112], station:[280,112], center:[312,136],
  pubEntry:[216,144], tavern:[256,128], hotel:[256,96], gable:[192,160],
  popSign:[260,96], deli:[268,112], deliSign:[432,92], inletName:[312,84],
  owenFront:[336,112], owenName:[256,104], samuelName:[384,104], starName:[248,92],
  cabanaName:[248,104], bankName:[368,80], storeName:[280,104],
  lantern:[64,104], grille:[64,72] };
export const atlasSize = 2048;
function atlasPlanner() {
  const booked = new Map(), tiles = [];
  let x=0, y=0, band=0;
  return { tiles, get(key) {
    if (booked.has(key)) return booked.get(key);
    const [w,h] = sizes[key] || [120,120];
    if (x+w+8>atlasSize) {y+=band; x=band=0;}
    if (y+h+8>atlasSize) throw new Error("Landmark atlas is full");
    tiles.push([key,x+4,y+4,w,h]);
    const uv=[(x+4.5)*10,(y+4.5)*10,(x+w+3.5)*10,(y+h+3.5)*10];
    booked.set(key,uv);
    band=Math.max(band,h+8);
    x+=w+8;
    return uv;
  }};
}

// Axes run down the numbered streets (+x) and toward the ocean (+y), except
// at St. Demetrios where the frame follows the angled street grid. Looking at
// side 0, +x goes to the right. Side 2 is the seaward wall.
function structure(key, atlas) {
  const [name,ids,[ox,oy,xx,xy,yx,yy],grade,side,turn] = sites[key];
  const view = Math.atan2(-xy,-xx)-(side*90+turn)*PI/180;
  const vertices=[], indices=[];
  const sections = [[0,ids[0]]];
  const model = {key,name,ids,grade,view,vertices,indices,sections,x:ox,y:oy};
  // Some sites have independently recorded wings with their own flood data.
  // Preserve those IDs when clicking either the roof or a ground-floor window.
  function annex(id) {
    if (!ids.includes(id)) throw new Error("Missing wing identity");
    sections.push([indices.length,id]);
  }

  // Triangles or convex quads. Roof = 0, solid details = 127, atlas = 132.
  function plane(points,color,type=127,texture) {
    const first=vertices.length;
    const c=rgb(color);
    for (let i=0;i<points.length;i++) {
      const [x,y,z]=points[i];
      const [u,v]=texture?.[i] || [0,0];
      vertices.push([ox+xx*x+yx*y,oy+xy*x+yy*y,z,c,type,u,v]);
    }
    for(let k=1;k+1<points.length;k++) indices.push(first,first+k,first+k+1);
  }
  function wall(a,b,lo,hi,pattern,H=hi) {
    if (!pattern || (hi<=lo && H<=lo)) return;
    if (typeof pattern==="string" && pattern[0]==="#") {
      plane([[...a,hi],[...b,H],[...b,lo],[...a,lo]],pattern);
      return;
    }
    const rows=typeof pattern==="string" ? [[pattern]] : pattern.rows;
    for(let i=0;i<rows.length;i++){
      const cells=rows[i], t=i/rows.length, T=(i+1)/rows.length;
      for(let j=0;j<cells.length;j++){
        const k=cells[j];
        if (!k) continue;
        const f=j/cells.length, g=(j+1)/cells.length;
        const p=point(a,b,f), q=point(a,b,g);
        const z=mix(hi,H,f), Z=mix(hi,H,g);
        const face=[[...p,mix(lo,z,T)],[...q,mix(lo,Z,T)],[...q,mix(lo,Z,t)],[...p,mix(lo,z,t)]];
        if (k[0]==="#") { plane(face,k); continue; }
        const [u,v,U,V]=atlas.get(k);
        plane(face,ivory,132,[[u,v],[U,v],[U,V],[u,V]]);
      }
    }
  }
  function shell(ring,lo,h,walls) {
    const top=heights(h);
    for(let i=0;i<ring.length;i++) {
      const j=(i+1)%ring.length;
      const w=Array.isArray(walls) ? walls[i] : walls;
      if (!w) continue;
      wall(ring[i],ring[j],lo,top[i%4],w,top[j%4]);
      if (lo===0) wall(ring[i],ring[j],-5,0,"#999995");
    }
  }
  function block(x,y,X,Y,h,walls,cap=roof,lo=0) {
    const r=corners(x,y,X,Y), top=heights(h);
    shell(r,lo,top,walls);
    if(cap) plane(r.map((a,i)=>[...a,top[i]]),cap,0);
  }
  // Rectangular trim (for projecting sills, eaves and decks).
  function bar(x,y,X,Y,lo,h,c,top=c) {
    const r=corners(x,y,X,Y);
    shell(r,lo,h,c);
    plane(r.map(p=>[...p,h]),top);
    if(lo>0)plane(r.map(p=>[...p,lo]),c);
  }
  function gable(x,y,X,Y,h,peak,walls,cap=slate,across=false,end=ivory,hip=0,lo=0) {
    block(x,y,X,Y,h,walls,null,lo);
    const r=corners(x,y,X,Y);
    if(across)r.push(r.shift());
    const [a,b,c,d]=r.map(p=>[...p,h]);
    const l=Math.hypot(a[0]-d[0],a[1]-d[1]);
    const m=point(a,b,.5), n=point(c,d,.5);
    const p=[...point(m,n,hip/l),peak], q=[...point(n,m,hip/l),peak];
    plane([a,d,q,p],cap,0);
    plane([b,c,q,p],cap,0);
    for (const [s,t,u,side] of [[a,b,p,across?1:0],[c,d,q,across?3:2]]) {
      // An end joined to a taller wing has no exposed gable triangle.
      if (!hip && Array.isArray(walls) && walls[side]===null) continue;
      if(hip)plane([s,t,u],cap,0);
      else if(end[0]==="#")plane([s,t,u],end);
      else {
        const [U,V,W,H]=atlas.get(end);
        plane([s,t,u],ivory,132,[[U,H],[W,H],[(U+W)/2,V]]);
      }
    }
  }
  function drum(x,y,lo,z,r,R,n,finish,cap,phase=PI/n) {
    const pt=(i,h,w)=>[x+w*Math.cos(i*2*PI/n+phase),y+w*Math.sin(i*2*PI/n+phase),h];
    for(let i=0;i<n;i++) {
      const a=pt(i,lo,r),b=pt(i+1,lo,r),c=pt(i+1,z,R),d=pt(i,z,R);
      if(!R) plane([a,b,d],finish,0);
      else if (finish[0]==="#")plane([d,c,b,a],finish);
      else {
        const [u,v,U,V]=atlas.get(finish);
        plane([d,c,b,a],ivory,132,[[u,v],[U,v],[U,V],[u,V]]);
      }
      if(cap && R)plane([d,c,[x,y,z]],cap,0);
    }
  }
  function cross(x,y,z,h,c=ivory) {
    const t=h*.047;
    bar(x-t,y-t,x+t,y+t,z,z+h,c);
    bar(x-.29*h,y-t,x+.29*h,y+t,z+.65*h,z+.65*h+2*t,c);
  }
  // Projection in front of one specified wall. Railings have real gaps.
  function deck(x,y,X,Y,i,lo,h,levels,depth,posts,trim,rail,dividers=false,openTop=false) {
    const ring=corners(x,y,X,Y), a=ring[i], b=ring[(i+1)%4];
    const L=Math.hypot(a[0]-b[0],a[1]-b[1]);
    const u=(b[0]-a[0])/L,v=(b[1]-a[1])/L;
    const at=(s,d)=>[a[0]+u*s+v*d,a[1]+v*s-u*d];
    const strip=(s,S,d,D,z,Z,c,top=c)=>{
      const [x,y]=at(s,d),[X,Y]=at(S,D);
      bar(Math.min(x,X),Math.min(y,Y),Math.max(x,X),Math.max(y,Y),z,Z,c,top);
    };
    const step=(h-lo)/levels;
    for(let j=0;j<=levels;j++) {
      const z=lo+step*j;
      if(z>.2) strip(-.055,L+.055,.001,depth+.06,z-.18,z,trim,concrete);
      if((j===levels && !openTop) || z<.54)continue;
      for(const base of [.14,.91]) strip(0,L,depth-.055,depth+.035,z+base,z+base+.067,rail);
      const n=Math.ceil(L/.36);
      // Paired faces avoid drawing thousands of nearly invisible boxes.
      for(let k=1;k<n;k++) {
        const s=L*k/n;
        wall(at(s-.023,depth-.008),at(s+.023,depth-.008),z+.15,z+.93,rail);
      }
      for(const s of [.035,L-.035]) strip(s-.03,s+.03,.02,depth,z+.91,z+.98,rail);
    }
    for(let j=0;j<=posts;j++) {
      const t=.071;
      const s=mix(t,L-t,j/posts);
      strip(s-t,s+t,dividers ? .012 : depth-.18,depth-.026,lo,openTop?h+.93:h-.18,trim);
    }
  }
  function awning(x,y,X,Y,i,z,depth,drop,c,edge=c) {
    const r=corners(x,y,X,Y),a=r[i],b=r[(i+1)%4];
    const dx=depth*Math.sign(b[1]-a[1]),dy=-depth*Math.sign(b[0]-a[0]);
    const p=[a[0]+dx,a[1]+dy],q=[b[0]+dx,b[1]+dy];
    plane([[...a,z],[...b,z],[...q,z-drop],[...p,z-drop]],c);
    wall(p,q,z-drop-.23,z-drop,edge);
    for(const [s,t] of [[a,p],[b,q]])plane([[...s,z],[...t,z-drop],[...s,z-drop]],c);
  }
  return {model,plane,wall,block,bar,gable,drum,cross,deck,awning,annex};
}

// Openings below are hand composed in local coordinates. A patterned course
// is one row of apertures, ordered from left to right as seen from outdoors.
const designs = {
  hall({block,bar,drum,plane}) {
    const w=12.62, y=-23.74, Y=-9.41, h=9.64;
    // City roof plan gives an inner field of about 79 x 44 ft. The higher
    // perimeter and the stepped crest come from separate bands of returns.
    block(-w,y,w,Y,h,["hall","hallR",bays("hallBack",8,2),"hallL"],null);
    const line = [[-w+.2,y+.2],[w-.2,y+.2],[w-.2,Y-.2],[-w+.2,Y-.2]];
    plane([[-w,y,9.25],[w,y,9.25],[w,Y,8.59],[-w,Y,8.59]],slate,0);
    for(let k=0;k<4;k++) {
      const [x0,y0]=line[k], [x1,y1]=line[(k+1)%4];
      const strip=(d,a,b,c)=>bar(Math.min(x0,x1)-d,Math.min(y0,y1)-d,
        Math.max(x0,x1)+d,Math.max(y0,y1)+d,a,b,c);
      strip(.19,8.54,h,brick);
      strip(.23,h,h+.08,limestone);
    }
    bar(-2.48,y-.045,2.48,y+.27,h+.04,10.03,brick,ivory);
    bar(-1.23,y-.063,1.23,y+.27,10.03,10.51,brick);
    bar(-1.37,y-.14,1.37,y+.32,10.51,10.64,ivory);
    for(const [k,r,c] of [[0,.47,"#713e32"],[1,.404,"#e5c68e"],[2,.32,"#53685d"],[3,.22,ivory]]) {
      const at=a=>[r*Math.cos(a),y-.1-.01*k,9.66+r*Math.sin(a)];
      for(let i=0;i<20;i++)plane([at(i*PI/10),at((i+1)*PI/10),[0,y-.1-.01*k,9.66]],c);
    }
    for(const s of [-1,1])for(const u of [6.28,8.46,17.75,27.17,36.66]) {
      const x=u*s*.3048;
      drum(x,y-.068,1.62,7.83,.215,.215,12,limestone,null);
      bar(x-.31,y-.325,x+.31,y,1.48,1.74,limestone);
      bar(x-.31,y-.325,x+.31,y,7.80,8.04,ivory);
    }
    bar(-w-.09,y-.315,w+.09,y,8.04,8.15,ivory);
    block(-3.46,Y,3.45,-5.57,7.34,[null,"hallBack",bays("hallBack",2,2),"hallBack"],felt);
    block(3.45,Y,6.12,-5.57,9.02,[null,"hallBack",bays("hallBack",1,2),null],felt);
    bar(-1.73,y-1.86,1.73,y-.004,0,1.48,concrete,limestone);
    for(let i=0;i<8;i++){
      const f=y-1.86-i*.285, z=1.32-i*.165;
      bar(-1.64,f-.285,1.64,f,0,z,concrete,ivory);
      for(const s of [-1,1]){
        const x=s*1.56;
        if(!(i%2))bar(x-.024,f-.1,x+.024,f-.05,z,z+.92,dark);
        for(const b of [.47,.9])plane([[x,f,z+b],[x,f-.285,z+b-.165],
          [x,f-.285,z+b-.215],[x,f,z+b-.05]],dark);
      }
    }
  },
  police({block,bar,awning,wall,plane}){
    const h=4.44, single=bays("civic",6);
    block(-23.68,-3.18,18.92,19.92,h,[bays("civic",12),null,bays("civic",12),single],roof);
    block(18.92,-15.84,30.81,11.74,h,[bays("civic",3),
      course(row("civic","civic","civic","police","policeDoor","civic","civic","civic")),
      null,bays("civic",8)],roof);
    block(18.92,11.74,28.83,19.92,h,[null,bays("civic",2),bays("civic",3),null],roof);
    block(1.45,19.92,14.46,23.52,h,[null,"civic",bays("civic",4),"civic"],roof);
    block(13.58,3.06,27.5,11.39,5.68,"#b7aba0",concrete,h);
    // The low wing steps back diagonally to leave the passage beside City Hall.
    block(14.7,-15.11,18.92,-9.13,3.49,["civic",null,null,bays("civic",2)],felt);
    const a=[14.7,-9.13], b=[18.92,-9.13], c=[18.92,-3.18], d=[10.48,-3.18];
    plane([[...a,3.49],[...b,3.49],[...c,3.61],[...d,3.61]],felt,0);
    wall(d,a,0,3.61,bays("civic",2),3.49);
    wall(d,a,-5,0,concrete);
    awning(30,-5.9,30.81,1.82,1,3.48,1.54,.49,"#314f73",ivory);
    for(const y of [-5.73,1.60])bar(32.04,y,32.24,y+.19,0,2.95,limestone);
  },
  rec({block,bar,awning}) {
    const x=-28.57,X=28.72,y=-23.33,Y=21.85;
    const h=5.78, flank=bays("rec",11);
    block(x,y,X,Y,h,[bays("rec",14),flank,
      course(row(repeat("rec",5),"center","centerDoor","centerWindow",repeat("rec",5))),flank],roof);
    block(-13.65,y-.013,13.91,7.89,8.89,[bays("recHigh",8),bays("recHigh",9),bays("recHigh",8),bays("recHigh",9)],concrete,h);
    for (const a of [-13.64,13.84])bar(a-.09,y,a+.09,7.92,8.89,9.03,limestone);
    for (const a of [-10.34,0,10.24])for(const b of [-15.28,-1.15])
      bar(a-.65,b-.87,a+.65,b+.87,8.9,a===0?10.12:9.6,"#969ea0",white);
    bar(x-.06,Y,X+.06,Y+.16,5.23,5.57,limestone);
    awning(-6.62,Y-.01,6.62,Y,2,3.78,1.74,.41,slate,limestone);
    for (const a of [-6.28,-2.3,2.3,6.28])bar(a-.14,Y+1.15,a+.14,Y+1.42,0,3.38,brick,limestone);
  },
  mace({block,gable,bar,annex}) {
    const stack=bays("class",3,3);
    const band=row("macePier",repeat("class",3),"macePier",repeat("class",3));
    const front=course(band,band,band);
    for (const s of [-1,1]) {
      const x=s<0?-30.13:3.22, X=s<0?-3.22:30.13;
      block(x,-85.22,X,-73.45,12.6,[front,stack,bays("class",8,3),stack],roof);
      for(const h of [.85,4.64,8.64,12.13])
        bar(x-.04,-85.38,X+.04,-85.22,h,h+.17,limestone);
      for (let k=0;k<=8;k+=4) {
        const p=mix(x,X,k/8);
        bar(p-.20,-85.48,p+.20,-85.22,.8,12.66,sand,ivory);
      }
      const a=s<0?-26.46:11.06,b=s<0?-11.06:26.46;
      block(a,-60.55,b,-13.17,s<0?[4.83,4.05,4.05,4.83]:[4.05,4.83,4.83,4.05],
        [null,bays("class",13),bays("class",4),bays("class",13)],"#7d8a91");
    }
    block(-3.22,-85.5,3.22,-78.42,15.92,["maceGate",sand,bays("class",2,3),sand],concrete);
    block(-3.22,-78.42,3.22,-73.45,12.67,[null,null,null,null],roof);
    for (const z of [4.65,13.72,15.82])bar(-3.43,-85.77,3.43,-85.22,z,z+.29,ivory);
    bar(-4.02,-86.31,4.02,-85.53,.02,.44,concrete,limestone);
    block(-25.15,-73.45,25.15,-60.55,14.49,[bays("class",14,3),stack,bays("class",14,3),stack],roof);
    block(-6.27,-60.55,6.27,-58.31,14.61,[null,sand,bays("class",4,3),sand],concrete);
    gable(-11.05,-60.55,11.05,-26.4,8.04,11.72,[null,bays("gymWall",8),bays("gymWall",6),bays("gymWall",8)],slate,false,sand);
    block(-11.05,-26.4,11.05,-21.61,9.19,[null,"gymWall",bays("gymWall",6),"gymWall"],felt);
    block(-11.05,-21.61,-4.26,-13.17,7.93,[null,"gymWall",bays("class",2,2),"gymWall"],felt);
    block(4.41,-21.61,11.05,-13.17,7.93,[null,"gymWall",bays("class",2,2),"gymWall"],felt);
    block(-4.26,-21.61,4.41,-13.17,3.97,[null,null,bays("class",2),null],roof);
    block(-3.73,-13.17,3.28,-8.45,6.33,[null,"class",bays("class",2),"class"],concrete);
    block(-16.6,-13.17,-13.64,-3.1,4.46,[null,bays("class",3),null,bays("class",3)],felt);
    annex("34009_183909");
    block(-26.38,-3.1,-4.1,17.86,4.87,[bays("class",6),bays("class",5),bays("class",6),bays("class",5)],concrete);
  },
  catholic({block,bar,drum,cross}) {
    const h=10.38, along=bays("academy",18,3), ends=bays("academy",6,3);
    block(-11.34,-49.92,8.91,17.49,h,[null,along,null,along],roof);
    block(8.91,-32.04,14.42,-19.32,h,[bays("academy",2,3),bays("academy",4,3),bays("academy",2,3),null],roof);
    block(-16.18,-57.74,12.8,-49.92,10.1,[bays("academy",8,3),bays("academy",2,3),bays("academy",8,3),bays("academy",2,3)],felt);
    block(-26.03,17.49,-5.92,33.28,h,[ends,null,ends,bays("academy",4,3)],roof);
    block(-5.92,17.49,.84,32.56,h,[null,null,null,null],roof);
    block(.84,12.26,25.87,38.4,h,[bays("academy",7,3),bays("academy",8,3),bays("academy",7,3),bays("academy",7,3)],roof);
    for(const z of [.84,4,7.05,9.98]) {
      bar(.84,38.4,25.87,38.52,z,z+.16,limestone);
      bar(-26,33.28,-5.92,33.41,z,z+.16,limestone);
    }
    // Projecting entrance, paired stages and copper-clad spire.
    block(-5.92,32.56,.84,39.02,14.09,["academySide","academySide","academyGate","academySide"],limestone);
    for (const z of [3.75,10.18,13.82])bar(-6.09,32.46,1.02,39.19,z,z+.22,ivory);
    bar(-5.8,39.04,.66,40.24,0,.6,concrete,limestone);
    block(-4.13,34.24,-.91,37.7,18.48,"bell",ivory,14.09);
    bar(-4.38,33.99,-.66,37.95,18.48,18.75,limestone);
    drum(-2.52,35.94,18.75,21.66,2.13,1.06,4,copper,ivory);
    drum(-2.52,35.94,21.66,22.98,.92,0,8,copper);
    cross(-2.52,35.94,22.85,1.36,brass);
  },
  hereford({block,bar,gable,plane,drum,wall}) {
    const buff="#edd5a4", chestnut="#6b3728", cedar="#716154", iron="#2e3339";
    // A pair of windows on each floor in the two gable ends. The lower wing
    // has its own ridge at right angles to the main roof.
    gable(18.18,-31.03,26.62,-19.75,7.93,10.08,
      [bays("keeperPair",1,2),bays("keeper",3,2),bays("keeperPair",1,2),buff],
      cedar,false,"gable");
    gable(10.16,-28.49,18.18,-18.9,4.99,7.17,
      [course(["keeper","keeperDoor","keeper"]),null,bays("keeper",3),"keeperPair"],
      cedar,true,"gable");
    block(15.96,-31.03,18.18,-26.2,[6.9,7.93,7.93,6.9],
      ["keeper",null,buff,"keeper"],cedar);
    for (const x of [18.21,26.57]) for (const y of [-31.04,-19.74])
      bar(x-.105,y-.11,x+.105,y+.11,.4,8,chestnut);
    for (const y of [-31.07,-19.7]) {
      for (const x of [18.03,26.77]) {
        plane([[x,y,7.82],[22.4,y,9.99],[22.4,y,10.24],[x,y,8.08]],chestnut);
      }
      bar(22.3,y-.045,22.5,y+.045,8.1,10.48,chestnut);
    }
    bar(18.1,-31.135,26.69,-31.04,4.39,4.57,chestnut);
    // Porch and diagonal stick-work over the openings.
    bar(10.17,-30.32,16.3,-28.5,0,1.03,"#9d583e",concrete);
    block(9.98,-30.51,16.29,-28.48,[4.79,4.79,5.22,5.22],chestnut,cedar,4.69);
    for(let i=0;i<=3;i++) {
      const x=10.34+i*1.9;
      bar(x-.065,-30.31,x+.065,-30.15,1.03,4.7,chestnut);
      if(i===3)continue;
      for(const h of [4.08,4.63]) {
        const z=h===4.08?4.63:4.08;
        plane([[x,-30.305,h],[x+1.9,-30.305,z],[x+1.9,-30.305,z+.081],[x,-30.305,h+.081]],chestnut);
      }
    }
    for(let i=0;i<5;i++)bar(12.38,-30.62-i*.3,14.12,-30.32-i*.3,0,.85-.17*i,concrete);
    for (const [x,y] of [[12.67,-23.63],[24.04,-23.78]]) {
      bar(x-.31,y-.39,x+.31,y+.39,6.95,x<17?8.46:11.24,brick);
      const h=x<17?8.46:11.24;
      bar(x-.37,y-.42,x+.37,y+.42,h,h+.17,chestnut);
    }
    const x=17.99,y=-23.39;
    block(x-1.79,y-1.79,x+1.79,y+1.79,13.61,
      [bays("towerBack",1,2),bays("tower",1,2),bays("tower",1,2),bays("tower",1,2)],chestnut,6.85);
    for (const i of [-1,1])for(const j of [-1,1])
      bar(x+i*1.79-.09,y+j*1.79-.09,x+i*1.79+.09,y+j*1.79+.09,6.91,13.6,chestnut);
    for(const z of [10.27,13.39])bar(x-1.94,y-1.94,x+1.94,y+1.94,z,z+.14,chestnut);
    bar(x-2.23,y-2.23,x+2.23,y+2.23,13.56,13.82,chestnut,iron);
    const ring=corners(x-2.08,y-2.08,x+2.08,y+2.08);
    for(let i=0;i<4;i++) {
      const a=ring[i], b=ring[(i+1)%4];
      for(const z of [14.14,14.66])wall(a,b,z,z+.061,iron);
      for(let j=0;j<9;j++) {
        const [u,v]=point(a,b,j/9);
        bar(u-.032,v-.032,u+.032,v+.032,13.82,14.73,iron);
      }
    }
    // The 2019 flight measured the gallery, the later two also hit the cap.
    drum(x,y,13.82,14.49,1.22,1.2,8,iron,iron);
    drum(x,y,14.49,16.01,1.19,1.19,8,"lantern",iron);
    drum(x,y,16.01,16.19,1.36,1.34,8,iron,iron);
    drum(x,y,16.19,16.91,1.32,.19,8,iron,iron);
    drum(x,y,16.91,17.63,.098,.033,8,iron,iron);
  },
  hq({block,gable,bar}) {
    // Five apparatus bays. The low ridge runs parallel to New Jersey Avenue.
    const bays5=course(row(repeat("fireDoor",5)));
    const y=-15.25, X=23.42;
    gable(-24.44,y,X,1.06,5.33,6.05,[bays("fireRear",10),bays("fireSide",4),bays("fireSide",11),bays("fireSide",4)],slate,true,brick);
    block(-24.44,1.06,-6.18,3.67,5.31,[null,brick,course(["fireSide","station","fireEntry","fireSide"]),brick],slate);
    block(-6.18,1.06,18.42,2.4,5.34,[null,brick,bays5,brick],slate);
    bar(-24.57,3.67,-6.12,3.95,4.67,4.92,limestone);
    bar(-6.23,2.4,18.48,2.68,4.67,4.92,limestone);
    for(let j=0;j<=5;j++) {
      const x=-6.18+4.92*j;
      bar(x-.18,2.39,x+.18,2.61,0,4.67,brick);
    }
    bar(7.69,-16.07,7.89,-15.87,0,18.38,steel);
  },
  central({block,bar,plane,wall}) {
    // The original station has a shallow curved roof behind a parapet.
    const x=-7.46,X=8.01,y=-20.77,Y=3.87;
    block(x,y,X,Y,8.28,[course(repeat("historicBay",3),repeat("fireUpper",3)),
      bays("fireUpper",7,2),bays("fireUpper",4,2),bays("fireUpper",7,2)],null);
    for (let k=0;k<10;k++){
      const a=mix(x,X,k/10),b=mix(x,X,(k+1)/10);
      const z=t=>9.53-1.25*(1-t/5)**2;
      plane([[a,y,z(k)],[b,y,z(k+1)],[b,Y,z(k+1)],[a,Y,z(k)]],felt,0);
      wall([a,Y],[b,Y],8.26,z(k),brick,z(k+1));
    }
    bar(x,y-.12,X,y+.18,8.27,9.21,brick);
    bar(x-.13,y-.2,X+.13,y+.22,9.15,9.35,limestone);
    bar(-4.12,y-.15,4.6,y+.44,9.35,9.82,brick,ivory);
    bar(-1.44,y-.16,2,y+.46,9.82,10.26,limestone);
    for(const z of [4.13,7.98])bar(x-.09,y-.21,X+.09,y,z,z+.18,limestone);
    for(let i=0;i<4;i++){
      const p=mix(x,X,i/3);
      bar(p-.15,y-.19,p+.15,y,0,8.94,brick);
    }
  },
  anglesea({block,bar}) {
    const h=6.78;
    // Four main bays facing New Jersey Ave. Two in the low corner annex.
    block(-15.64,-16.73,-4.83,-2.14,4.81,[bays("whiteBay",2),null,null,bays("fireRear",3)],felt);
    block(-4.83,-16.73,15.62,-2.14,h,[bays("modernBay",4),bays("fireSide",4),null,brick],roof);
    block(-15.64,-2.14,15.62,14.06,h,[null,bays("fireRear",4),bays("fireRear",7),course(["fireEntry","fireSide","fireSide","fireSide"])],roof);
    block(15.62,.63,35.25,11.35,4.84,[bays("fireRear",5),bays("fireRear",3),bays("fireSide",5),null],felt);
    bar(-4.92,-16.98,15.78,-16.73,4.87,5.16,limestone);
    bar(-4.92,-16.91,15.78,-16.73,6.37,6.69,ivory);
    bar(-15.74,-16.91,-4.91,-16.73,4.51,4.82,ivory);
  },
  greek({block,bar,plane,drum,cross}) {
    const green="#4c8279", plaster="#faf6e7";
    block(-9.78,-14.27,14,-.5,8.09,[bays("orthodox",6),null,null,bays("orthodox",3)],concrete);
    block(-9.78,-.5,14,7.37,8.09,[null,null,bays("orthodox",6),bays("orthodox",2)],concrete);
    block(14,-14.27,19.95,7.37,[8.09,8.99,8.99,8.09],["orthodox",null,"orthodox",null],green);
    block(19.95,-14.27,26.29,7.37,[8.99,5.09,5.09,8.99],[plaster,bays("orthodox",6),plaster,null],green);
    block(10.23,7.37,19.95,13.03,[3.83,8.99,8.99,3.83],[null,null,bays("orthodox",2),plaster],green);
    block(19.95,7.37,28.65,13.03,[8.99,4.02,4.02,8.99],[plaster,plaster,bays("orthodox",2),null],green);
    block(14.04,-17.24,26.02,-14.27,4.92,["greekEntry","orthodox",null,"orthodox"],green);
    plane([[14.04,-17.25,4.91],[26.02,-17.25,4.91],[19.95,-17.25,6.82]],plaster);
    for(const a of [14.04,26.02])plane([[a,-17.27,4.91],[19.95,-17.27,6.82],[19.95,-14.24,6.82],[a,-14.24,4.91]],green,0);
    block(1.66,-17.12,5.1,-14.27,3.92,["portico",plaster,null,plaster],green);
    for(const x of [14.3,18.17,21.97,25.8])drum(x,-17.43,0,4.88,.18,.18,10,ivory,ivory);
    bar(-9.83,-14.45,14.02,-14.27,7.64,8.16,plaster,green);
    // Compact belfry northeast of the entrance, not a dome over the nave.
    const x=15.96,y=-12.87;
    block(x-1.22,y-1.21,x+1.22,y+1.21,13.61,"orthodoxBell",plaster,8.05);
    bar(x-1.39,y-1.39,x+1.39,y+1.39,13.61,13.86,ivory);
    drum(x,y,13.86,14.62,1.41,1.25,16,green,green);
    drum(x,y,14.62,15.23,1.25,.81,16,green,green);
    drum(x,y,15.23,15.52,.81,.22,16,green,green);
    cross(x,y,15.48,1.91,brass);
  },
  simeon({block,gable,plane,wall:surface,cross}) {
    const shake="#796458", blue="#515e67";
    // Folded planes fan down to the north and west edges of the sanctuary.
    const r=[[2.14,6.64,7.48],[12.81,6.64,11.31],[12.81,17.02,7.51],[2.14,17.02,4.61]];
    const q=[[12.81,6.64,7.88],[23.19,6.64,4.21],[23.19,17.02,4.12],[12.81,17.02,7.42]];
    for(const pts of [r,q]){
      plane(pts,blue,0);
      for(let i=0;i<4;i++) {
        const a=pts[i],b=pts[(i+1)%4];
        foldedWall(a,b,i===2?bays("simeon",3):bays("chapel",3));
      }
    }
    function foldedWall(a,b,face) {
      // Use a lower course for glass and a solid triangular spandrel above it.
      const low=Math.min(a[2],b[2]);
      const u=a.slice(0,2), v=b.slice(0,2);
      surface(u,v,0,low,face);
      surface(u,v,-5,0,concrete);
      if(a[2]!==b[2])plane([a,b,a[2]>b[2]?[...u,low]:[...v,low]],shake);
    }
    block(1.91,-3.41,12.81,6.64,[4.04,4.04,7.84,7.84],[bays("simeon",3),shake,null,bays("simeon",3)],blue);
    block(12.81,-3.41,16.24,6.64,[7.91,7.93,8.18,7.86],["simeon",null,null,shake],slate);
    block(16.24,-3.41,23.19,6.64,[7.93,4.21,4.73,8.18],[bays("simeon",2),bays("simeon",3),null,null],slate);
    block(18.31,-15.12,27,-3.41,[5.51,4.06,4.06,5.51],[null,bays("chapel",5),bays("chapel",2),bays("chapel",4)],blue);
    gable(-.2,-24.59,27,-15.12,6.94,9.24,[bays("parish",7,2),bays("parish",2,2),bays("parish",7,2),shake],felt,true,shake);
    gable(-16.47,-24.59,-.2,-17.12,4.03,7.19,[bays("parish",4),null,bays("parish",4),bays("parish",2)],blue,true,shake);
    gable(-10.47,-50.85,9.12,-24.51,4,7.82,[bays("parish",4),bays("parish",7),shake,bays("parish",7)],blue,false,shake);
    cross(12.37,17.14,4.31,2.95);
  },
  chapel({gable,block,drum,bar,cross}) {
    const red="#994f3d";
    gable(-1.74,-6.63,8.83,30.26,4.84,7.84,
      ["methodist",bays("methodist",9),"methodistGate",bays("methodist",9)],slate,false,red);
    gable(-9.55,-6.45,3.47,3.53,4.54,6.92,[bays("methodist",2),null,bays("methodist",2),bays("methodist",3)],slate,true,red);
    gable(-1.72,4.68,11.11,16.48,4.6,7.79,
      [bays("methodist",2),bays("methodist",3),bays("methodist",2),null],slate,true,red);
    block(2.51,28.82,4.47,30.64,9.38,"steeple",ivory,6.32);
    drum(3.49,29.74,9.38,12.28,1.53,.077,4,slate,ivory);
    cross(3.49,29.74,12.23,.76,ivory);
    cross(3.51,30.31,4.93,1.84,ivory);
    for(const x of [-1.72,8.67])bar(x-.12,30.26,x+.12,30.37,.14,4.86,limestone);
  },
  king({gable,cross}) {
    const wood="#e2decf";
    gable(-13.19,-21.82,2.48,-4.63,3.71,6.7,
      [course(["chapel","churchDoor","chapel"]),bays("chapel",4),null,bays("chapel",4)],slate,false,wood);
    gable(-13.19,-4.63,6.18,6.01,3.72,7.28,
      [wood,bays("chapel",3),wood,bays("chapel",3)],slate,false,wood);
    gable(-8.82,6.01,6.18,16.52,3.61,6.37,[null,bays("chapel",3),bays("chapel",4),bays("chapel",3)],slate,false,wood);
    // The freestanding building to the south has its own roof and click ID.
    cross(-5.35,-21.93,5.03,1.81,bronze);
  },
  pub({block,gable,bar,awning}) {
    const cladding="#dadbd2", wine="#832736";
    // The old hotel has a tall hipped center and a much lower wraparound porch.
    gable(-11.45,-3.92,-1.79,5.42,10.44,12.99,
      [bays("pub",3,3),bays("pub",3,3),bays("pub",3,3),bays("pub",3,3)],charcoal,false,cladding,4.51);
    gable(-1.79,-4.24,4.11,4.11,8.04,9.75,
      [bays("pub",2,2),cladding,bays("pub",2,2),null],slate,true,cladding);
    gable(4.11,-3.17,7.74,3.03,6.75,7.89,[bays("pub",1,2),bays("pub",2,2),bays("pub",1,2),null],slate,true,cladding);
    block(-14.45,-4.68,-11.45,9.11,[4.08,4.81,4.81,4.08],
      ["pubShop",null,"pubShop",course(["pubShop","pubEntry","pubShop"])],felt);
    block(-11.45,5.42,-1.64,9.11,[4.88,4.88,3.77,3.77],
      [null,"pub",bays("pubShop",3),null],felt);
    block(-11.45,-4.68,-1.79,-3.92,[3.61,3.61,4.12,4.12],[bays("pubShop",3),cladding,null,null],felt);
    block(7.74,-3.2,11.2,2.22,4.08,["pub","pubShop","pub",null],slate);
    awning(-14.45,-4.78,-11,9.1,3,3.76,1.61,.72,wine,wine);
    awning(-11.44,-4.73,-1.88,4,0,3.56,1.1,.52,wine,wine);
    for(const y of [-4.3,.2,4.38,8.56])bar(-15.78,y,-15.67,y+.1,0,2.93,ivory);
    for(let i=0;i<5;i++)bar(-15.04-i*.36,.52,-14.46-i*.36,3.82,0,.85-.17*i,concrete);
  },
  keenan({block,gable,awning,bar}) {
    const green="#185339", shingle="#645444";
    gable(-15.08,-12.37,-.62,.04,3.17,6.84,[course(["irish","tavern","irish"]),green,green,bays("irish",3)],shingle,false,limestone);
    block(-15.08,.04,1.6,20.38,6.16,[green,green,bays("irish",4),bays("irish",5)],felt);
    block(-.62,-15.52,14.96,.04,4.35,[course(["irish","irish","tavern","irish"]),bays("irish",4),null,green],roof);
    block(1.6,.04,14.96,13.56,4.35,[null,bays("irish",3),bays("irish",3),null],roof);
    block(-6.53,-15.52,-.62,-12.37,3.18,["irish",null,null,green],shingle);
    awning(-15.16,-12.38,-6.6,0,0,3.31,1.16,.72,shingle,green);
    awning(-6.53,-15.53,15.05,0,0,3.73,1.36,.87,shingle,green);
    for (const y of [4.2,9.72,15.73])bar(-3.15,y-.91,-1.04,y+1.41,6.16,7.92,steel,concrete);
  },
  acropolis({block,bar,deck}) {
    // The ocean wall bows inward between the projecting end bays. Follow
    // that arc rather than filling the balcony recess with a single plane.
    const tan="#dfc39f", h=16.82;
    for(let j=0;j<14;j++) {
      const x=-27.93+3.99*j, X=x+3.99, u=Math.abs((j-6.5)/6.5);
      const Y=.27+2.52*u*u, y=-7.73+1.89*u*u;
      block(x,y,X,Y,h,[bays("walk",1,6),tan,bays("ocean",1,6),tan],roof);
      deck(x,y,X,Y,2,0,h,6,1.43,1,ivory,white,true);
      deck(x,y,X,Y,0,0,h,6,1.38,1,limestone,white);
    }
    block(-2.67,-12.57,2.67,-7.59,16.96,[bays("stair",2,6),bays("stair",2,6),null,bays("stair",2,6)],concrete);
    block(-2.15,-8.24,2.12,-1.53,17.71,tan,white,16.82);
    block(-1.31,-10.97,1.32,-8.24,18.94,"grille",white,16.96);
    block(-4.12,-18.86,4.12,-13.09,[4.42,4.42,3.52,3.52],tan,concrete,3.47);
    for(const x of [-3.52,3.52])bar(x-.16,-18.47,x+.16,-18.11,0,3.83,tan);
    bar(-3.43,.3,3.43,.86,16.82,17.31,white);
  },
  aloha({block,deck,bar}) {
    const ink="#394752", h=8.7;
    block(-14.22,-16.85,-1.87,25.17,h,
      [bays("aloha",3,3),bays("aloha",10,3),bays("aloha",3,3),bays("walk",10,3)],concrete);
    deck(-14.22,-16.85,-1.87,25.17,1,0,h,3,1.65,10,white,ink);
    block(-.18,13.83,1.46,25.17,h,["stair",bays("walk",3,3),"stair",null],roof);
    block(1.46,12.27,9.24,25.17,3.43,[bays("lobby",2),bays("lobby",3),bays("lobby",2),null],concrete);
    bar(-14.26,-16.89,-.12,25.24,h,h+.17,white,roof);
    block(-14.11,-20.64,-7.27,-16.85,3.02,[bays("lobby",2),"lobby",null,"lobby"],roof);
    for(const y of [12.52,24.95])bar(-.17,y,9.2,y+.085,3.43,3.57,white);
  },
  athens({block,deck,bar}) {
    const blue="#3e778b";
    block(2.81,-18.61,14.5,18.27,[13.21,12.74,12.74,13.21],
      [bays("athens",3,4),bays("walk",9,4),bays("athens",3,4),bays("athens",9,4)],roof);
    deck(2.81,-18.61,14.5,18.27,3,0,13.21,4,1.68,9,white,white);
    block(-10.05,6.22,1.02,18.27,14.25,
      [bays("athens",3,4),null,bays("athens",3,4),bays("athens",3,4)],white);
    deck(-10.05,6.22,1.02,18.27,0,0,14.25,4,1.58,3,white,white);
    block(-12.4,.32,.94,4.58,3.85,[bays("lobby",3),blue,null,"lobby"],roof);
    block(-12.42,4.58,-10.05,18.27,12.22,[bays("stair",1,4),null,blue,bays("stair",3,4)],felt);
    bar(-10.14,18.25,1.11,18.54,13.87,14.38,blue);
  },
  american({block,bar,deck}) {
    const red="#bf3c32", h=8.64;
    const x=-29.62,X=29.49,y=-5.72,Y=4.05;
    // Rooms span the end parking bays. A two-storey crosswing supports the
    // roof deck level with the upper walkway.
    block(x+3.83,y,X-3.83,Y,2.88,[bays("park",13),"park",bays("american",13),"park"],null);
    block(x,y,X,Y,h,[bays("walk",15,2),bays("american",2,2),bays("american",15,2),bays("american",2,2)],roof,2.88);
    deck(x,y,X,Y,2,0,h,3,1.59,15,white,white);
    for(const a of [x+.65,X-.87])bar(a,y+.43,a+.24,Y-.33,0,2.88,limestone);
    block(-25.58,5.72,-11.55,21.38,6.01,[null,bays("american",4,2),course(["walk","lobby","walk"],repeat("walk",3)),bays("walk",4,2)],concrete);
    deck(-25.58,5.72,-11.55,21.38,1,0,6.01,2,1.26,4,white,white);
    bar(-25.58,21.32,-11.55,21.47,6.01,6.19,red);
    for(const a of [-25.49,-11.64]) {
      for(let k=0;k<=12;k++)bar(a-.04,5.78+k*1.29,a+.04,5.86+k*1.29,6.01,6.87,white);
      bar(a-.05,5.78,a+.05,21.35,6.86,6.94,white);
    }
    block(-4.19,-9.71,-.29,-5.72,10.93,[bays("stair",1,3),red,null,red],white);
    block(-3.69,-9.12,-.93,-6.33,13.76,"grille",white,10.93);
  },
  condor({block,bar,deck}) {
    const aqua="#229fa3", cream="#f5ebd0";
    block(-14.98,-8.13,-6.42,23.04,8.47,[bays("condor",2,3),bays("condor",8,3),bays("condor",2,3),bays("walk",8,3)],roof);
    deck(-14.98,-8.13,-6.42,23.04,1,0,8.47,3,1.45,8,cream,aqua);
    block(-4.97,-8.13,13.42,-1.82,8.76,[bays("walk",5,3),bays("condor",2,3),bays("condor",5,3),null],roof);
    deck(-4.97,-8.13,13.42,-1.82,2,0,8.76,3,1.55,5,cream,aqua);
    block(-1.72,-.28,12.69,6.18,3.49,[null,"lobby",bays("lobby",4),"lobby"],concrete);
    block(-8.69,-18.13,13.64,-11.72,9.03,[bays("walk",6,3),bays("condor",2,3),bays("condor",6,3),bays("condor",2,3)],roof);
    deck(-8.69,-18.13,13.64,-11.72,2,0,9.03,3,1.35,6,cream,aqua);
    block(5.61,-22.52,13.64,-18.13,9.03,[bays("condor",2,3),bays("condor",1,3),null,bays("walk",1,3)],roof);
    block(-14.62,-20.59,-8.69,-10.43,6.19,[bays("lobby",2,2),cream,bays("lobby",2,2),bays("walk",3,2)],felt);
    block(-5.54,-11.04,-3.04,-8.01,10.53,["stair",aqua,"stair",aqua],white);
    for (const [x,y,X,Y,h] of [[-14.98,-8.13,-4.97,23.04,8.47],[-4.97,-8.13,13.42,-.26,8.76],[-8.69,-18.13,13.64,-10.29,9.03]])
      bar(x-.07,y-.07,X+.07,Y+.07,h,h+.17,aqua,roof);
  },
  matador({block,bar,deck}) {
    const red="#ba3e34", h=11.31;
    const plain=bays("walk",3,4);
    block(-28.21,-21.26,2.76,-10.21,h,
      [bays("walk",7,4),plain,course(repeat("park",7),...repeat(repeat("matador",7),3)),plain],roof);
    deck(-28.21,-21.26,2.76,-10.21,2,0,h,4,1.58,7,white,white);
    block(2.76,-15.47,28.38,-5.45,11.19,[bays("walk",6,4),plain,bays("matador",6,4),plain],roof);
    deck(2.76,-15.47,28.38,-5.45,2,0,11.19,4,1.62,6,white,white);
    block(1.26,-3.76,11.79,19.55,8.64,[null,course(repeat("park",5),repeat("matador",5),repeat("matador",5)),
      bays("matador",3,3),bays("walk",5,3)],concrete);
    deck(1.26,-3.76,11.79,19.55,1,0,8.64,3,1.62,5,white,white);
    for (const x of [1.35,13.24]) {
      bar(x-.065,-3.71,x+.065,19.41,9.43,9.53,white);
      for(let k=0;k<15;k++)bar(x-.048,-3.7+1.64*k,x+.048,-3.61+1.64*k,8.64,9.52,white);
    }
    block(-2.47,-8.56,1.26,1.8,11.35,["stair",red,"stair",bays("stair",2,4)],white);
    block(-1.34,-6.32,.81,-4.06,13.66,"grille",white,11.35);
    block(13.47,12.91,28.58,19.55,3.05,[bays("lobby",4),"lobby",bays("lobby",4),null],concrete);
    bar(-28.28,-8.75,2.79,-8.53,11.21,11.51,red);
    bar(2.79,-3.99,28.46,-3.74,11.07,11.42,red);
    bar(1.16,19.55,13.31,19.78,8.36,8.74,red);
  },
  florentine({block,bar,deck,annex}) {
    const cream="#f5efe1", blue="#42769a";
    block(-28.18,-15.27,-16.46,16.16,8.36,
      [bays("florentine",3,3),bays("florentine",8,3),bays("walk",3,3),bays("walk",8,3)],roof);
    deck(-28.18,-15.27,-16.46,16.16,1,0,8.36,3,1.52,8,cream,white);
    block(-14.89,5.21,-6.62,16.16,8.36,[bays("florentine",2,3),bays("walk",3,3),bays("walk",2,3),null],roof);
    deck(-14.89,5.21,-6.62,16.16,0,0,8.36,3,1.39,2,cream,white);
    block(-14.91,-15.27,-11.93,-9.83,8.41,[bays("stair",1,3),bays("stair",1,3),blue,null],felt);
    block(-14.91,-9.83,-6.91,3.68,3.05,[bays("lobby",2),bays("lobby",3),bays("lobby",2),null],concrete);
    block(-14.73,-12.51,-12.13,-10.42,9.85,"grille",white,8.41);
    bar(-14.89,3.66,-6.62,3.86,8.26,8.53,blue);
    annex("34009_124380");
    block(-6.62,5.21,9.72,12.57,5.79,[bays("florentine",4,2),bays("florentine",2,2),bays("walk",4,2),bays("walk",2,2)],roof);
    deck(-6.62,5.21,9.72,12.57,0,0,5.79,2,1.42,4,cream,white);
    bar(-6.62,3.64,9.74,3.81,5.64,5.93,blue);
  },
  montego({block,bar,deck}) {
    const gold="#efca5b", yellow="#f5d26d", h=18.27;
    const end=bays("island",4,6);
    // Boardwalk shops under the taller guest wing. The back of the hotel
    // continues far beyond the front parcel, around an open courtyard.
    block(-26.17,-3.32,28.22,10.61,h,[bays("island",13,6),end,
      course(repeat("shop",13),repeat("island",13),...repeat(repeat("montego",13),4)),end],roof);
    deck(-26.17,-3.32,28.22,10.61,2,h/3,h,4,1.35,13,yellow,white,true);
    block(-26.46,-8.26,-21.36,-3.32,h,[bays("stair",1,6),gold,null,gold],roof);
    block(8.89,-60.41,24.09,-3.32,19.4,[gold,bays("montego",14,6),null,bays("island",14,6)],concrete);
    deck(8.89,-60.41,24.09,-3.32,1,0,19.4,6,1.49,14,white,white);
    block(4.14,-77.01,25.49,-60.41,19.37,[bays("island",5,6),end,end,end],roof);
    // Shallow asymmetrical ridge over the inland end.
    block(-23.77,-94.79,9.53,-78.67,[16.92,16.92,20.48,20.48],
      [bays("hotel",7,3),bays("island",4,4),null,bays("island",4,4)],steel);
    block(-23.77,-78.67,9.53,-71.83,[20.48,20.48,19.8,19.8],
      [null,gold,bays("island",8,5),gold],steel);
    block(-26.25,12.17,28.48,18.64,[7.02,7.02,7.66,7.66],
      [gold,"shop",bays("shop",13),"shop"],"#bfb8a2");
    bar(-26.42,18.64,28.57,19.14,6.59,6.93,white);
    for(const [x,y,h] of [[17.48,-29.46,23.58],[14.31,-56.36,23.99],[14.4,-11.12,21.7]])
      block(x-1.44,y-2.19,x+1.44,y+2.19,h,"grille",concrete,19.4);
  },
  boardwalk({block,bar,deck}) {
    // Ten levels. The lower podium fills the seaward end. Keep the court
    // open above it, and leave the pool aperture through its center.
    const buff="#dccbb1", h=27.95;
    block(-28.52,-28.67,33.1,-13.45,h,[bays("condoRear",16,10),bays("condoRear",4,10),bays("condo",16,10),bays("condoRear",4,10)],concrete);
    deck(-18.43,-28.67,23.26,-13.45,2,0,h,10,1.36,10,white,white,true);
    for (const [x,X] of [[-28.52,-18.43],[23.26,33.1]]) {
      block(x,-13.45,X,1.61,h,[null,bays("condoRear",4,10),bays("condo",3,10),bays("condoRear",4,10)],concrete);
      deck(x,-13.45,X,1.61,2,0,h,10,1.51,3,white,white,true);
      bar(x,-28.67,X-3.11,-26.33,h,30.41,buff,white);
    }
    block(-.91,-26.78,5.25,-20.31,32.51,"grille",concrete,h);
    for (const [x,X] of [[-18.43,0],[6.68,23.26]]) {
      block(x,-10.07,X,4.86,6.7,[concrete,concrete,bays("lobby",4),concrete],"#c9bbab");
    }
    for(const [y,Y] of [[-10.07,-9.1],[1.66,4.86]])block(0,y,6.68,Y,6.7,[concrete,null,"lobby",null],concrete);
    bar(-28.52,4.86,33.1,5.02,3.87,4.26,white);
    for(const [x,X] of [[-28.53,-18.43],[23.26,33.11]])block(x,3.24,X,4.86,5.37,[null,buff,bays("lobby",3),buff],roof);
    for(let k=0;k<12;k++) {
      const x=-17.97+3.68*k;
      bar(x-.058,4.78,x+.058,4.87,6.7,7.68,ivory);
    }
    bar(-18.42,4.78,23.26,4.92,7.62,7.7,ivory);
    block(-.07,-8.98,6.69,1.65,6.79,"#83b7c0","#58b8c6");
    for(const [x,X] of [[-7.2,-.07],[6.69,11.63]])block(x,-8.99,X,1.66,7.35,white,"#d9c3aa",6.7);
    for(const [y,Y] of [[-10.07,-8.99],[1.66,3.55]])block(-7.2,y,11.63,Y,7.35,white,"#d9c3aa",6.7);
  },
  gateway({block,bar,plane,wall}) {
    const teal="#246678", cream="#f6ebc8";
    block(-26.28,-18.64,3.94,4.13,8.46,[bays("service",6),concrete,null,bays("service",5)],roof);
    block(3.94,-18.64,15.42,.09,6.91,[bays("service",2),null,null,concrete],felt);
    // The south hall has a curved barrel roof.
    block(15.42,-18.64,34.7,.09,5.92,[bays("service",4),bays("shop",4),null,null],null);
    for(let i=0;i<10;i++) {
      const a=mix(-18.64,.09,i/10),b=mix(-18.64,.09,(i+1)/10);
      const z=t=>8.5-2.58*(1-t/5)**2;
      plane([[15.42,a,z(i)],[34.7,a,z(i)],[34.7,b,z(i+1)],[15.42,b,z(i+1)]],steel,0);
      for(const x of [15.42,34.7])wall([x,a],[x,b],5.92,z(i),cream,z(i+1));
    }
    // Diagonal Boardwalk frontage. Both shop bays and marquee use this line.
    const f=x=>31.26-(x+26.28)*.445;
    for(const [x,X,y] of [[-26.28,3.94,4.13],[3.94,34.7,.09]]) {
      plane([[x,y,5.99],[X,y,5.99],[X,f(X),6.86],[x,f(x),6.86]],concrete,0);
      wall([X,y],[X,f(X)],0,5.99,teal,6.86);
      wall([x,f(x)],[x,y],0,6.86,cream,5.99);
      wall([X,f(X)],[x,f(x)],-5,2.38,"#938066");
      wall([X,f(X)],[x,f(x)],2.38,6.86,bays("shop",7));
      wall([X,f(X)+.07],[x,f(x)+.07],6.38,7.95,teal);
      wall([X,f(X)+.08],[x,f(x)+.08],7.76,7.93,cream);
    }
    const a=18.68,b=32.94;
    wall([b,f(b)+.13],[a,f(a)+.13],6.91,10.47,"arcade");
    for(const x of [a,b])bar(x-.19,f(x)-.23,x+.19,f(x)+.18,2.38,10.63,cream);
  },
  acme({block,bar,awning}) {
    const tan="#d7bb9d", h=6.88;
    block(-36.42,-59.27,18.61,-7.45,[6.58,6.58,h,h],
      [bays("service",11),bays("service",9),course(row(repeat("marketWall",3),"marketEntry",repeat("marketWall",3),"marketEntry",repeat("marketWall",3))),bays("service",9)],concrete);
    block(18.61,-36.71,26.89,-7.45,h,[tan,bays("service",6),bays("marketWall",2),null],concrete);
    block(-36.43,-59.28,-18.15,-48.26,7.81,[bays("service",4),tan,tan,tan],roof,6.54);
    block(-17.28,-66.73,-5.16,-59.27,4.05,[bays("service",3),tan,null,tan],felt);
    awning(-36.43,-10,26.94,-7.42,2,5.38,2.39,.91,"#974734",limestone);
    for(let k=0;k<12;k++) {
      const x=-36.28+k*5.72;
      bar(x-.14,-5.42,x+.14,-5.14,0,4.63,tan);
    }
    block(-22.19,-7.45,-.72,-5.44,8.53,[tan,tan,"market",tan],concrete,5.31);
    for(const x of [-33.31,-28.79,-24.55,-20.73])
      bar(x-.67,-55.34,x+.67,-52.27,7.81,9.46,steel,white);
  },
  tank({drum}) {
    // Circular fit to the cylindrical wall and the radial slope of its cap.
    const x=-7.98,y=8.67,r=4.56, blue="#90bbcc", light="#b8d5df";
    const band=(lo,hi,radius,fill)=>drum(x,y,lo,hi,radius,radius,48,fill,null);
    band(-5,.24,r+.12,concrete);
    band(.24,34.3,r,"tankPanel");
    for(const h of [3.12,7.54,12.02,16.49,20.97,23.1,25.27,27.49,29.63,32.03])
      band(h,h+.055,r+.025,blue);
    band(34.22,34.37,r+.15,light);
    drum(x,y,34.37,36.07,r+.13,0,48,"#a1c4ce");
    drum(x,y,35.83,37.08,.52,.52,16,steel,light);
    drum(x,y,37.08,37.17,.64,0,16,light);
    // Silhouette of the upper rim. The fine fittings are simplified.
    for(let i=0;i<12;i++) {
      const a=PI*i/6;
      drum(x+4.88*Math.cos(a),y+4.88*Math.sin(a),32.19,34.44,.16,.16,8,light,white);
    }
  },
  bay({block,bar,deck,wall,annex}) {
    // The two ranges carry separate flood records. The taller service
    // rooms and setback at the turn stay on the transverse range.
    const h=23.67, color="#d8d2c5", pale="#eeeae0", edge="#778e99";
    const units=(n,lobby=false)=>course(Array.from({length:n},(_,i)=>lobby && i===(n>>1)?"lobby":"marinaLow"),
      ...repeat(repeat("marina",n),6));
    block(-6.41,8.48,30.53,25.77,h,[units(12,true),null,units(12),units(4)],felt);
    wall([30.53,8.48],[30.53,14.72],0,h,units(2));
    wall([30.53,8.48],[30.53,14.72],-5,0,concrete);
    deck(-5.24,8.48,27.06,25.77,2,h/7,19.64,5,2.33,10,pale,edge,false,true);
    for(const x of [-6.43,4.93,15.67,26.27])bar(x,8.25,x+.29,8.52,0,h+.82,pale);
    block(30.53,14.72,52.51,31.26,h,[null,units(5),units(7),null],felt);
    wall([30.53,31.26],[30.53,25.77],0,h,"stair");
    wall([30.53,31.26],[30.53,25.77],-5,0,concrete);
    wall([30.53,14.72],[36.66,14.72],0,h,units(2));
    wall([30.53,14.72],[36.66,14.72],-5,0,concrete);
    block(27.86,25.85,30.53,31.26,21.96,["stair",null,bays("marina",1,6),bays("marina",2,6)],color);
    block(37.19,14.29,42.46,20.02,26.89,["grille",color,null,color],pale,h);
    block(37.55,20.02,43.69,25.84,29.24,[color,"grille",color,color],roof,h);
    block(41.83,27.08,48.67,32.47,26.91,[pale,pale,"grille",color],roof,h-.2);
    block(31.6,31.26,59.27,36.55,[22.02,22.02,21.22,21.22],
      [null,"stair",course(row(repeat("marinaLow",4),"lobby",repeat("marinaLow",4)),...repeat(repeat("marina",9),5)),units(2)],concrete);
    block(30.02,36.55,59.92,38.59,7.77,[null,"lobby",bays("marinaLow",9,2),"lobby"],pale);
    block(38.39,38.59,51.58,40.38,6.58,[null,"lobby",bays("lobby",4,2),"lobby"],concrete);
    block(38.8,40.38,50.9,41.04,6.25,[null,pale,bays("lobby",3),pale],roof);
    block(52.51,14.72,56.18,31.26,21.07,[null,units(6),null,null],pale);
    bar(-6.5,8.36,30.64,8.69,h,h+.81,color,pale);
    bar(-6.54,8.46,-6.21,25.81,h,h+.81,color,pale);
    bar(-6.46,25.51,27.56,25.84,h,h+.81,color,pale);
    annex("34009_118176");
    block(36.66,-30.31,52.51,14.72,h,[units(5),null,null,units(14,true)],felt);
    block(40.64,-33.36,52.51,-30.31,h,[units(4),color,null,"stair"],felt);
    block(52.51,-33.36,56.18,14.72,21.07,[bays("stair",1,6),bays("marina",15,6),null,null],pale);
    wall([52.51,-30.31],[52.51,14.72],21.07,h,bays("marina",15));
    bar(52.2,-33.49,52.58,14.64,h,h+.77,color,pale);
    bar(36.58,-30.37,36.86,14.69,h,h+.84,color,pale);
    deck(36.66,-32.93,56.18,14.61,1,3.51,17.81,4,1.77,14,pale,edge,false,true);
    block(52.53,-33.29,56.16,14.66,[23.35,21.08,21.08,23.35],pale,concrete,21.07);
  },
  regency({block,bar,deck,wall,annex}) {
    // A long apartment bar with an offset return overlooking the lower sun deck.
    const pale="#f2ddd0",trim="#f2ede6",rail="#f2eee9",h=22.47,low=4.45;
    const stack=n=>bays("regencyGlass",n,6);
    const end=n=>bays("regencyEnd",n,6);
    block(-11.8,-37.4,7.74,45.08,low,[bays("park",5),bays("park",16),bays("park",5),bays("park",16)],concrete);
    block(-11.8,-37.4,7.74,45.08,h,[end(5),null,end(5),stack(23)],roof,low);
    wall([7.74,-37.4],[7.74,27.72],low,h,stack(18));
    wall([7.74,38.91],[7.74,45.08],low,h,end(2));
    deck(-11.8,-35.05,7.74,26.32,1,low,18.22,5,1.97,17,trim,rail,true,true);
    deck(-11.8,-35.05,7.74,35.62,3,low,18.22,5,2.06,20,trim,rail,true,true);
    block(7.74,27.72,41.51,38.91,low,[bays("park",8),"lobby",bays("park",8),null],concrete);
    block(7.74,27.72,41.51,38.91,22.6,[stack(10),end(3),stack(10),null],roof,low);
    deck(9.84,27.72,41.37,38.91,0,low,18.22,5,1.61,9,trim,rail,false,true);
    deck(9.84,27.72,41.37,38.91,2,low,18.22,5,1.79,9,trim,rail,false,true);
    block(-13.86,35.79,-11.8,45.09,22.63,[pale,null,bays("stair",1,7),bays("regencyEnd",2,7)],roof);
    block(7.74,38.91,9.76,45.08,22.6,[null,bays("regencyEnd",2,7),pale,null],roof);
    block(-1.53,25.4,4.72,34.36,26.68,[pale,"grille",pale,pale],concrete,h);
    block(2.26,-35.22,6.33,-31.32,26.64,["grille",pale,pale,pale],concrete,h);
    block(-5.79,-1.79,3.54,2.77,23.05,"#aba8a1",white,h);
    for(const y of [-27.4,-10.93,6.52,23.89]){
      bar(-12.12,y,-11.74,y+.3,low,22.62,pale);
      bar(7.69,y,8.06,y+.3,low,22.62,pale);
    }
    annex("34009_159229");
    block(7.74,-23.65,42.89,27.72,low,[bays("park",9),bays("park",13),null,null],"#d7d1bf");
    for(const y of [-23.65,25.95])bar(9.85,y,43.04,y+.16,low,low+.83,trim);
    bar(42.77,-23.62,43.03,25.94,low,low+.88,pale);
    bar(18.78,-9.08,31.63,12.69,low,low+.13,trim);
    bar(19.47,-8.4,30.94,12,low+.13,low+.163,"#4d9faa");
  },
  pointe({block,bar,deck,gable,plane}) {
    const green="#527d70",cream="#ebdabb", eave=15.05,h=17.76,low=3.01;
    // The roof is flat at the top, with a much shallower hip at each edge.
    function hip(x,y,X,Y,a,b,A,B) {
      const lower=corners(x,y,X,Y).map(v=>[...v,eave]);
      const curb=corners(a-.25,b-.25,A+.25,B+.25).map(v=>[...v,16.17]);
      const upper=corners(a,b,A,B).map(v=>[...v,h]);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        plane([lower[i],lower[j],curb[j],curb[i]],green,0);
        plane([curb[i],curb[j],upper[j],upper[i]],"#739487",0);
      }
      plane(upper,"#afb4a8",0);
    }
    const glazing=n=>bays("pointe",n,4),side=n=>bays("pointeSide",n,4);
    // Four residential levels over a raised parking podium. The shorter
    // ranges face one another across the open court on the southeast.
    block(-21.61,-40.89,28.81,29.94,low,[bays("pointeArch",11),bays("pointeArch",15),
      bays("pointeArch",11),bays("pointeArch",15)],"#dbceb6");
    block(-19.63,-40.89,-.2,29.94,eave,[side(4),side(15),side(4),glazing(15)],cream,low);
    deck(-19.63,-39.4,-.2,28.4,3,low,12.15,3,2.07,15,white,white,false,true);
    hip(-19.87,-41.02,.04,30.08,-12.45,-36.32,-4.96,25.14);
    for (const y of [-35.03,-19.41,-3.74,11.95,25.07]) {
      gable(-21.6,y-1.69,-15.18,y+1.69,eave,16.06,[cream,cream,cream,cream],green,true,ivory,1.25,eave);
    }
    for (const [a,b,lip] of [[-37.37,-18.27,0],[7.4,26.45,2]]) {
      block(-.2,a,16.3,b,eave,[glazing(5),null,glazing(5),null],cream,low);
      deck(.16,a,16.04,b,lip,low,12.15,3,2.09,4,white,white,false,true);
      hip(-2.64,a-.23,25.89,b+.23,.18,a+5.72,24.19,b-5.73);
    }
    for (const [a,b] of [[-40.89,-12.49],[1.63,29.94]]) {
      block(16.3,a,26.76,b,eave,[side(3),glazing(6),side(3),side(6)],cream,low);
      deck(21.07,a,26.76,b,1,low,12.15,3,1.92,6,white,white,false,true);
      hip(16.3,a-.1,28.84,b+.14,20.38,a+4.24,25.96,b-4.49);
    }
    for (const y of [-17.8,1.56]) {
      block(-.2,y,3.49,y+5.51,eave,[side(1),side(1),side(1),null],cream,low);
      gable(-3.46,y-.31,4.1,y+5.87,eave,17.53,[cream,cream,cream,cream],green,true,cream,2.69,eave);
    }
    // Keep the low, hipped entrance distinct from the roof of either end pavilion.
    gable(16.31,-11.93,28.64,1.44,6.28,9.75,[bays("pointeSide",3),bays("pointeArch",3),bays("pointeSide",3),bays("pointeArch",3)],
      green,true,ivory,4.99,low);
    bar(5.53,-8.35,13.03,-1.25,low,low+.035,white);
    bar(5.86,-8.03,12.69,-1.57,low+.035,low+.063,"#629dae");
    for(const x of [-16.6,24.42]) for(const y of [-39.52,28.43])
      bar(x-.18,y-.18,x+.18,y+.18,0,eave,ivory);
  },
  lollipop({block,bar,deck}) {
    const floor=["popPink","popBlue","popGold","popGreen","popPink","popGold","popBlue"];
    const rooms=n=>course(...[0,2,1].map(j=>Array.from({length:n},(_,i)=>floor[(i+j)%floor.length])));
    // Two three-storey galleries face one another across the pool. The low
    // office and terrace close only the north end of the Atlantic frontage.
    block(-18.2,4.12,7.95,13.1,8.61,[rooms(7),null,bays("walk",7,3),bays("stair",2,3)],roof);
    block(7.95,-10.78,19.02,13.1,8.61,[bays("walk",3,3),bays("walk",6,3),bays("walk",3,3),rooms(6)],roof);
    deck(-18.2,4.12,7.95,13.1,0,0,8.65,3,1.59,7,white,white);
    deck(7.95,-10.78,19.02,4.11,3,0,8.65,3,1.36,4,white,white);
    block(-17.05,-11.56,-8.55,2.4,3.33,["lobby",bays("popBlue",3),white,bays("walk",3)],concrete);
    bar(-6.7,-7.4,4.97,.7,.03,.16,white);
    bar(-6.37,-7.07,4.64,.37,.16,.19,"#54abc2");
    for(const x of [-15.9,-11.1]) bar(x,-11.21,x+.15,-11.06,3.33,6.23,steel);
    block(-17.21,-11.36,-9.61,-11.02,7.58,["popSign",brass,"popSign",brass],brass,5.05);
  },
  freshAir({gable,deck,block,bar}) {
    const paint="#e8dbac", cap="#576b77", room=n=>bays("fresh",n,3);
    const facade=course(row(repeat("fresh",3),"freshDoor",repeat("fresh",3)),repeat("fresh",7),repeat("fresh",7));
    gable(-11.57,-3.27,11.57,9.36,9.34,13.24,[room(7),room(4),facade,room(4)],cap,true,paint,1.69);
    // The two transverse ridges run continuously across the main roof.
    for(const x of [-4.93,4.93])
      gable(x-1.97,-2.87,x+1.97,9.51,11.79,13.12,["freshLoft",paint,"freshLoft",paint],slate,false,ivory,0,9.31);
    gable(-3.28,9.36,3.28,13.32,9.28,11.29,[null,room(1),bays("fresh",2,3),room(1)],cap,false,"freshPeak");
    for(const x of [-11.56,3.37])deck(x,-3.27,x+8.19,9.36,2,.63,9.39,3,1.9,3,ivory,white);
    deck(-11.47,-3.27,11.47,9.36,0,.63,9.33,3,1.73,7,ivory,white);
    block(-2,13.32,2,13.75,2.88,[null,ivory,"freshDoor",ivory],slate);
    for(let i=0;i<4;i++)bar(-1.88,13.76+i*.29,1.88,14.05+i*.29,0,.64-.16*i,concrete);
  },
  russo({block,bar,awning}) {
    const blue="#1d5993", upper=repeat("fresh",3);
    block(-15.89,-9.05,-6.39,14.08,6.27,[null,bays("walk",6,2),bays("walk",3,2),
      course(row("service","service","deliSide","deliSide","deliSide","deliSide"),repeat("fresh",6))],felt);
    block(-15.89,-14.19,-6.39,-9.05,[5.71,5.71,7.66,7.66],
      [course(["deli"],upper),bays("walk",1,2),white,course(["deliSide"],["fresh"])],slate);
    block(-6.39,-13.83,-2.6,.44,3.56,["deliSide",bays("service",4),white,null],roof);
    block(-6.39,.44,-2.69,4.13,6.27,[white,"walk",white,null],felt);
    block(-2.55,-1.76,5.56,6.46,3.02,[bays("service",2),white,null,white],roof);
    block(-6.34,7.19,-2.56,13.51,3.08,[white,null,white,null],roof);
    block(-2.55,6.46,5.56,14.06,[3.81,3.81,5.86,5.86],[white,"walk","walk",white],slate);
    awning(-15.92,-14.19,-6.36,-9.05,0,2.94,1.36,.52,blue,white);
    awning(-15.89,-14.19,-6.39,1.94,3,2.95,1.19,.55,blue);
    block(-15.78,-14.36,-6.47,-14.22,4.03,["deliSign",white,white,white],blue,2.97);
    bar(-15.95,-14.28,-6.35,-14.16,4.07,4.16,white);
  },
  inlet({gable,block,bar,deck,plane,wall}) {
    const green="#406c62", trim="#f5f1e4", windows=n=>bays("inletWindow",n);
    gable(-24.44,-17.47,-11.09,5.62,4.71,8.09,[windows(4),green,null,windows(7)],green);
    gable(-24.44,5.62,-2.35,17.74,4.84,10.36,[green,windows(3),windows(6),windows(3)],green,false,"inletEnd",3.46);
    block(-11.09,-17.47,5.69,5.62,7.19,[bays("inletWindow",5,2),bays("inletWindow",6,2),green,green],felt);
    gable(-11.05,-8.54,5.75,-2.92,7.21,9.08,green,green,true,trim,0,7.12);
    gable(-8.87,.11,24.83,5.94,6.07,7.78,[windows(9),windows(2),windows(9),green],green,true,trim,0,3.63);
    block(5.69,-17.47,24.83,5.94,3.56,[windows(5),null,windows(5),null],concrete);
    deck(5.76,-17.47,24.83,.1,0,0,3.56,1,1.72,5,trim,trim,false,true);
    deck(6.1,.11,24.78,5.94,0,3.63,6.11,1,2.03,5,white,trim);
    // Cut back the two corners at the end of the terrace on Walnut.
    const rim=[[24.83,-19.13],[28.28,-19.13],[33.09,-14.27],[33.09,-7.91],[24.83,.01]];
    plane(rim.map(p=>[...p,3.62]),concrete,0);
    wall([24.83,.01],[24.83,5.94],-5,0,concrete);
    wall([24.83,.01],[24.83,5.94],0,3.63,windows(2));
    wall([24.83,-17.47],rim[0],-5,3.62,green);
    for(let i=0;i<rim.length-1;i++){
      const a=rim[i], b=rim[i+1];
      wall(a,b,-5,0,concrete);
      wall(a,b,0,3.62,windows(i===3?3:2));
      wall(a,b,4.48,4.56,white);
      bar(a[0]-.06,a[1]-.06,a[0]+.06,a[1]+.06,3.62,4.55,white);
    }
    block(-24.64,-9.49,-24.46,-1.29,4.69,[trim,trim,trim,"inletName"],green,3.31);
  },
  owen({block,bar,awning}) {
    const buff="#c9b18c", iron="#283331";
    block(-8.49,-6.78,15.75,7.15,[3.28,4.49,4.49,3.28],
      [bays("pubStone",6),"owenFront",bays("pubStone",6),bays("service",3)],felt);
    block(3.17,-8.98,15.66,-6.78,3.11,[bays("pubStone",3),"pubStone",null,buff],slate);
    for(const x of [-3.5,3.8,10.5])bar(x,2.52,x+1.02,3.75,3.47,4.75,steel);
    awning(11.9,-6.51,15.75,6.84,1,3.07,.9,.33,iron,buff);
    block(15.77,-2.69,15.97,3.1,5.21,[iron,"owenName",iron,iron],iron,3.36);
    for(const y of [-6.78,-2.75,3.1,7.02])bar(15.76,y,15.96,y+.18,0,3.21,buff);
  },
  samuel({gable,block,awning,bar}) {
    const green="#3e7663", blue="#2f5981", windows=n=>bays("pancake",n);
    block(-10.38,-20.91,11.29,3.85,3.45,[bays("service",5),windows(6),windows(6),bays("service",6)],roof);
    gable(-4.83,-21.09,10.29,-13,3.51,4.87,ivory,green,true,ivory,0,3.39);
    gable(-10.45,1.5,11.38,5.93,3.37,4.72,[green,ivory,windows(6),ivory],green,true,green,0,3.07);
    gable(8.91,-8.9,11.84,2.97,3.53,4.72,[ivory,green,ivory,green],green,false,green,0,3.39);
    block(-10.38,3.85,11.29,5.93,3.07,[null,"pancake",windows(6),"service"],null);
    awning(-10.32,3.85,11.28,5.93,2,3.22,1.25,.66,green);
    awning(2.4,3.85,8.31,5.94,2,3.26,1.68,.72,blue);
    block(-6.26,5.99,7.47,6.14,4.49,[ivory,green,"samuelName",green],green,3.26);
    for(const x of [-10.19,-6.7,-3.25,.18,3.66,7.17,10.92])bar(x,6.92,x+.1,7.02,0,2.51,white);
  },
  starlite({block,bar,drum,awning}) {
    const chrome="#afbdc3", blue="#416780", window=n=>bays("diner",n);
    block(-5.43,-38.35,10.14,-9.83,5.25,[window(4),window(7),window(4),bays("service",7)],steel);
    block(-5.36,-31.77,3.65,-14.17,8.29,[bays("dinerHigh",3),bays("dinerHigh",5),bays("dinerHigh",3),bays("service",5)],felt,5.25);
    block(-1.77,-25.14,2.14,-19.31,9.01,bays("grille",2),steel,8.29);
    block(1.84,-43.32,8.39,-38.35,4.69,[window(2),"diner",null,"diner"],chrome);
    block(-2.71,-9.83,8.04,-5.78,4.74,[null,"diner",window(3),"diner"],chrome);
    drum(9.83,-23.29,0,6.98,3.51,3.51,12,"dinerEntry",null);
    drum(9.83,-23.29,6.98,7.39,3.71,0,12,blue);
    for(const z of [3.45,4.22,6.8])drum(9.83,-23.29,z,z+.15,3.59,3.59,12,chrome,chrome);
    for(const [y,Y] of [[-38.28,-26.8],[-19.73,-9.87]])awning(0,y,10.14,Y,1,3.84,1.05,.59,blue,chrome);
    block(13.33,-26.13,13.51,-20.53,6.32,[chrome,"starName",chrome,chrome],blue,4.52);
    bar(-5.52,-38.42,10.24,-38.27,4.93,5.26,chrome);
  },
  cabana({block,deck,bar,wall,plane}) {
    const blue="#91c7d5", navy="#1d3d5b", face=n=>bays("cabanaRoom",n,3), rear=n=>bays("walk",n,3);
    // The U-shaped court is open between the two wings, with a separate
    // lower deck following the angled edge of the Boardwalk.
    block(-14.58,-38.79,13.98,-30.2,8.71,[rear(8),face(2),face(8),rear(2)],roof);
    block(-14.58,-30.2,-5.88,9.47,8.71,[null,face(10),null,rear(10)],roof);
    block(5.53,-30.2,13.98,5.72,8.71,[null,face(9),rear(2),face(9)],roof);
    deck(-14.58,-30.17,-5.88,9.41,1,0,8.73,3,1.43,10,white,navy);
    deck(5.53,-30.15,13.98,5.7,3,0,8.73,3,1.62,9,white,navy);
    deck(5.53,-30.15,13.98,5.7,1,0,8.73,3,1.15,9,blue,navy);
    block(-14.58,9.47,11.65,29.56,8.72,[face(7),face(6),null,rear(6)],roof);
    deck(-14.58,9.47,11.65,29.56,1,0,8.74,3,1.76,6,white,navy);
    const a=[-14.58,34.47], b=[11.65,29.56], c=[15,35.73], d=[-14.58,41.45];
    plane([[-14.58,29.56,8.72],[...b,8.72],[...a,8.72]],roof,0);
    wall(b,a,5.94,8.72,bays("cabanaRoom",7));
    wall(a,[-14.58,29.56],5.94,8.72,blue);
    plane([[...a,5.94],[...b,5.94],[...c,5.94]],concrete,0);
    plane([[...b,5.94],[15,29.56,5.94],[...c,5.94]],concrete,0);
    plane([[...a,5.94],[...c,5.94],[...d,5.94]],concrete,0);
    for(const [u,v,n] of [[b,[15,29.56],1],[[15,29.56],c,2],[c,d,8],[d,[-14.58,29.56],3]]) {
      wall(u,v,-5,0,concrete);
      wall(u,v,0,5.94,bays("cabanaRoom",n,2));
    }
    block(14.14,-37.61,14.37,-30.32,11.71,[navy,"cabanaName",navy,navy],blue,8.56);
    for(const y of [-36.4,-31.73])bar(13.99,y,14.16,y+.18,0,8.57,navy);
    bar(-3.35,-19.73,2.74,-6.5,.01,.12,white);
    bar(-3.09,-19.47,2.48,-6.76,.12,.15,"#54a8bb");
  },
  sturdy({gable,block,bar}) {
    const wall=n=>bays("bank",n), cap="#596779";
    gable(-8.45,-11.42,16.24,4.23,3.59,7.35,[wall(6),wall(4),wall(6),wall(4)],cap,true,limestone);
    gable(6.12,-11.39,14.95,5.68,3.66,7.74,[brick,wall(4),"bankDoor",wall(4)],cap,false,"bankPeak");
    gable(5.96,-18.4,13.67,-11.42,3.72,6.45,null,cap,false,limestone,0,3.48);
    for(const x of [6.12,9.55,13.14])for(const y of [-18.15,-12.28])
      bar(x,y,x+.34,y+.34,0,3.77,brick);
    bar(5.93,-18.45,13.73,-11.47,3.32,3.53,ivory);
    block(6.62,5.71,14.44,5.87,4.47,[ivory,ivory,"bankName",ivory],ivory,3.52);
  },
  wawa({block,bar,awning}) {
    const red="#b4322c", trim="#e9dbbf", edge="#676e73";
    const front=course(row("wawaEnd",repeat("storePane",3),"storeDoor","storeDoor",repeat("storePane",3),"wawaEnd"));
    block(-36.03,-1.09,4.91,8.87,5.36,[front,bays("wawaEnd",3),bays("service",10),bays("wawaEnd",3)],felt);
    for(const y of [-1.17,8.74])bar(-36.13,y,5.04,y+.2,5.17,6.04,trim,edge);
    for(const x of [-36.13,4.82])bar(x,-.97,x+.22,8.74,5.15,6.04,trim,edge);
    awning(-35.91,-1.11,4.84,8.87,0,4.48,1.46,.93,edge,red);
    block(-20.15,-1.34,-11.1,-1.19,6.21,["storeName",trim,trim,trim],edge,4.41);
    for(const x of [-35.66,-27.49,-19.36,-11.22,-3.06,4.48])
      bar(x,-2.48,x+.22,-2.23,0,3.49,trim);
  }
};

export function buildLandmarks() {
  const atlas=atlasPlanner(), models=[], aliases=new Map(), views=new Map();
  for (const key of Object.keys(sites)) {
    const target=structure(key,atlas), {model}=target;
    designs[key](target);
    const [id]=model.ids;
    for (const linked of model.ids) aliases.set(linked,id);
    for (const [,part] of model.sections) {
      aliases.set(part,part);
      views.set(part,part==="34009_124380" ? model.view+PI/2 : model.view);
    }
    // These two wings have their own duplicate fragments as well as their
    // own flood history. Keep their record even in the combined illustration.
    if (key==="bay") aliases.set("vector-4712","34009_118176");
    if (key==="regency") aliases.set("vector-3824","34009_159229");
    models.push(model);
  }
  return {models,aliases,views,tiles:atlas.tiles};
}
