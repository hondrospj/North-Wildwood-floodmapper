// Hand-drawn wall materials for the interactive 3D map and exports.
// City Hall uses feet here to match the 2024 municipal roof plan.
const PI=Math.PI, F=41.4, D=47, H=32;
let seed=19;
function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function brickFace(p,side,width,height) {
 const w=side?D:F*2;
 p.scale(width/w,height/H);
 function box(x,y,a,b,col){p.fillStyle=col;p.fillRect(x,y,a,b)}
 function line(x,y,u,v,c,t=.1){p.beginPath();p.strokeStyle=c;p.lineWidth=t;p.moveTo(x,y);p.lineTo(u,v);p.stroke()}
 function poly(points,color){p.fillStyle=color;p.beginPath();points.forEach(([a,b])=>p.lineTo(a,b));p.closePath();p.fill()}
 function grad(x,y,x2,y2,...colors){let g=p.createLinearGradient(x,y,x2,y2);colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g}
 function arch(x,y,r,bot,c){p.fillStyle=c;p.beginPath();p.moveTo(x-r,bot);p.arc(x,y,r,PI,2*PI);p.lineTo(x+r,bot);p.fill()}
 // Local texture coordinates run down from the parapet.
 const bricks=['#a25946','#a65a44','#944837','#a15242','#994c39','#994938','#a5523f','#934639','#b26348','#994530','#af5b41'];
 box(0,0,w,H,'#b38671');
 for(let i=0;i<146;i++)for(let j=-1;j<w/.675+1;j++){
  const xx=(j+(i%2)*.5)*.675,yy=i*.226;
  box(xx,yy,.654,.201,bricks[Math.floor(rand()*bricks.length)])
 }
 box(0,0,w,H,grad(0,0,0,H,'#ffc17b20','#7d3a1600','#250c0924'));
 box(0,27,w,5,'#32161660');box(0,27,w,1.8,grad(0,27,0,28.8,'#210e0bcc','#29151400'));
 box(0,H-1.2,w,1.2,grad(0,H-1.2,0,H,'#17151900','#1f111460'));
 for(let i=0;i<21;i++){
  const q=1.05+(i%2)*.7;
  box(0,5.61+i*1.03,q,.1,'#692e25');box(w-q,5.61+i*1.03,q,.1,'#692e25');
 }
 function glass(x,t,a,b){
  box(x-a/2-.22,t-.2,a+.44,b+.4,'#562e27');
  box(x-a/2-.09,t-.08,a+.18,b+.2,'#eee8d9');
  box(x-a/2+.085,t+.1,a-.17,b-.22,grad(x-a/2,t,x+a/2,t+b,'#172738','#456273','#7796a6','#334855','#1d3240'));
  box(x-a/2+.085,t+.1,a-.17,.42,'#0f162558');
  box(x-a/2+.15,t+.55,a-.3,(.4+rand()*.64),'#c2cccd26');
  poly([[x-a/2+.1,t+b*.68],[x+.12,t+b*.53],[x+a/2-.1,t+b*.68],[x+a/2-.1,t+b-.11],[x-a/2+.1,t+b-.11]],'#15272b69');
  box(x-a/2,t+b*.49,a,.13,'#ecebe0');box(x-a/2,t+b*.49+.135,a,.056,'#463123');
  box(x-a/2-.35,t-.48,a+.7,.37,'#e6d3b6');box(x-a/2-.46,t+b+.03,a+.92,.24,'#f4ecd9');box(x-a/2-.44,t+b+.27,a+.93,.14,'#5e3122');
  box(x-a/2+.085,t+.1,.13,b-.14,'#00000033');
 }
 function pilaster(x,front){
  box(x-.92,6,2.55,20.9,grad(x-.84,6,x+1.64,6,'#3216138c','#35151687','#40180c00'));
  if(!front){
   box(x-.64,6,.13,20.7,'#ffdab772');box(x+.56,6,.13,20.7,'#652f22');box(x-.95,5.84,1.9,.42,'#eee2cb');return
  }
  box(x-.81,6,1.62,20.5,grad(x-.81,6,x+.81,6,'#afa79b','#fff8e7','#f4eddb','#cfceca','#a69f92'));
  for(const [y,W,h,c] of [[5.55,2.68,.33,'#f7f1dd'],[5.89,2.3,.23,'#d2ccbd'],[6.13,1.99,.47,'#eee6d6'],[6.68,1.87,.12,'#ffffe8'],[25.86,1.9,.22,'#ebe1cc'],[26.08,2.2,.27,'#ddd6c8'],[26.35,2.54,.38,'#fff5de']])box(x-W/2,y,W,h,c);
 }
 if(!side){
  const c=F;
  for(let d of [-1,1]){
   for(let a of [13,22.4,31.8]){let x=c+d*a;glass(x,7.13,3.84,6.4);glass(x,18.62,3.84,6.6)}
   for(let x of [6.28,8.46,17.75,27.17,36.66])pilaster(c+d*x,true)
  }
  glass(c-1.44,7.1,2.68,6.39);glass(c+1.44,7.1,2.68,6.39);
  box(c-.13,6.85,.26,6.8,'#f7edda');
  arch(c,20.7,4.37,27.3,'#552b20');
  for(let j=0;j<15;j++){
   const a=PI+j*PI/15+.012,b=a+PI/15-.022;
   const xy=(t,r)=>[c+Math.cos(t)*r,20.7+Math.sin(t)*r];
   poly([xy(a,3.16),xy(b,3.16),xy(b,4.25),xy(a,4.25)],j%2?'#f5dfbd':'#e6cba5');
  }
  arch(c,20.7,3.33,27,'#f9f0dd');arch(c,20.7,3.03,26.9,'#23404b');
  for(let j=0;j<=6;j++)line(c,20.7,c+Math.cos(j*PI/6)*3.14,20.7-Math.sin(j*PI/6)*3.14,'#f9f3db',.13);
  box(c-3.15,20.53,6.3,.29,'#fff8e9');
  for(let a of [-1,1]){
   const x=c+a*1.48;
   box(x-1.41,20.84,2.82,5.84,'#e9e3d5');
   box(x-1.23,21.06,2.46,3.75,grad(x-1.23,21.06,x+1.21,24.82,'#1a343c','#486170','#21303a'));
   box(x-1.23,25,2.46,1.46,'#9aa6a7');box(c+a*.38-.09,23.47,.18,.85,'#d3ad61')
  }
  poly([[c-.56,16.22],[c+.56,16.22],[c+.44,17.62],[c-.44,17.62]],'#fff5d8');
  for(let d of [-1,1])for(let i=0;i<3;i++){let x=c+d*(13+9.4*i);box(x-2,25.66,4,.59,'#3f5142');box(x-1.81,25.36,3.62,.33,'#718047')}
 }else{
  for(let j=0;j<5;j++){
   const xx=w*(j+1)/6;
   glass(xx,7.1,3.65,6.4);
   if(side<0&&j===1){
    box(xx-2.14,18,4.28,9.5,'#e5d7bd');box(xx-1.86,18.4,3.72,8.99,'#b8c4c5');
    box(xx-1.4,19.2,2.8,3.2,'#5d7c86');box(xx+1.27,23.7,.18,.57,'#695f50')
   }else glass(xx,18.63,3.65,6.63)
  }
  for(let j=.5;j<=5.6;j++)pilaster(w*j/6,false);
 }
 for(let [y,h,c] of [[5.22,.46,'#d1c5af'],[5.15,.24,'#fcf1dc'],[5.65,.15,'#f4ead5'],[26.56,.45,'#ebddc4'],[26.51,.18,'#fff8ea'],[27,.2,'#cabfae'],[0,.58,'#e1ded5'],[0,.18,'#fff7e8']])box(0,y,w,h,c);
 box(0,5.85,w,1.04,grad(0,5.85,0,6.9,'#3f201652','#2b140900'));


}

// Render into a tile-local grid. Cut-outs, cast shadows, recessed doors,
// mullions, transoms, jambs and trim are all placed before mipmapping.
function pattern(p,key) {
  const warm="#f8f0dd", snow="#fffdf5", smoke="#263f51", stone="#d6c6a9", cream="#ede7d9";
  const brick="#a95f4d", brown="#673925", tan="#d9b78a", iron="#284050", ink="#182c38";
  const box=(x,y,w,h,color)=>{p.fillStyle=color;p.fillRect(x,y,w,h);};
  function line(x,y,X,Y,width,color) {
    p.beginPath();p.moveTo(x,y);p.lineTo(X,Y);p.strokeStyle=color;p.lineWidth=width;p.stroke();
  }
  function ramp(x,y,X,Y,...colors) {
    const g=p.createLinearGradient(x,y,X,Y);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function letters(str,x,y,size,width,color) {
    p.fillStyle=color;p.font="bold "+size+"px sans-serif";p.textBaseline="middle";p.textAlign="center";
    p.fillText(str,x,y,width);
  }
  function field(c,kind="stucco") {
    box(0,0,100,100,c);
    if(kind==="brick"){
      for(let i=0;i<38;i++){
        const y=i*2.7;
        for(let x=-(i%2)*5.5;x<100;x+=11) {
          box(x+.16,y+.14,10.66,2.43,rand()<.51?"#350c0817":"#fff1c112");
          box(x,y,10.8,.29,"#fff9dc4c");
          box(x,y,.3,2.64,"#fff9dc52");
        }
      }
    }
    if(kind==="board")for(let y=0;y<100;y+=4.8){
      box(0,y,100,1,"#4136264c");box(0,y+1,100,.64,"#fff9e86e");
    }
    box(0,0,100,100,ramp(0,0,0,100,"#36302331","#00000000","#fff6da09","#413e321a"));
  }
  function shadow(y=0,h=11) {
    box(0,y,100,h,ramp(0,y,0,y+h,"#0e101763","#1c253400"));
  }
  function band(y,h,c) { box(0,y,100,h,c);shadow(y+h,Math.min(5,h+1)); }
  function pane(x,y,w,h,n=1,m=1,trim=snow,sill=true,reflection=true) {
    box(x-2.2,y-2.2,w+4.8,h+5.5,"#28171380");
    box(x-1.6,y-1.6,w+3.2,h+3.2,trim);
    box(x,y,w,h,ramp(x,y,x+w*.58,y+h,ink,"#476b80","#78929a","#3d5666",ink));
    if(reflection){
      p.fillStyle="#b1d3db39";p.beginPath();p.moveTo(x,y+h*.24);p.lineTo(x+w,y+h*.03);
      p.lineTo(x+w,y+h*.42);p.lineTo(x,y+h*.69);p.fill();
      box(x,y,w,h*.11,"#10172b42");
      box(x,y,w*.05,h,"#12263554");
    }
    for(let i=1;i<n;i++){
      const a=x+w*i/n;
      box(a-.42,y,1.72,h,"#1b272cd4");box(a-.92,y,1.68,h,trim);
    }
    for(let i=1;i<m;i++)box(x,y+h*i/m-.75,w,1.5,trim);
    if (sill) {
      box(x-3.7,y+h+1.2,w+7.4,2.43,warm);
      box(x-3.7,y+h+3.63,w+7.4,1.13,"#24140977");
    }
  }
  function door(x,y,w,h,c,single=false) {
    box(x-1.3,y-1.3,w+2.6,h+1.3,"#21150e93");
    box(x,y,w,h,c);
    const q=single?1:2;
    for(let i=0;i<q;i++) {
      const a=x+w*i/q,t=w/q;
      pane(a+t*.12,y+h*.068,t*.76,h*.606,1,1,c,false);
      box(a+t*.1,y+h*.765,t*.8,h*.174,"#17120e33");
      box(a+t*.14,y+h*.793,t*.72,h*.125,"#fffeea18");
      const u=a+(i===0 ? .91 : .09)*t;
      box(u-.7,y+h*.52,1.4,h*.18,"#ead4a9");
    }
    box(x-2,y+h-1,w+4,1.4,"#c0b9aa");
  }
  function arch(x,y,w,h,c,inner,grids=true) {
    function fill(a,b,W,H,col) {
      const r=W/2;
      p.fillStyle=col;p.beginPath();p.moveTo(a,b+H);p.lineTo(a,b+r);
      p.arc(a+r,b+r,r,PI,2*PI);p.lineTo(a+W,b+H);p.fill();
    }
    fill(x-2,y-2,w+4,h+4,"#3a2f2577");
    fill(x,y,w,h,c);
    fill(x+3,y+3,w-6,h-6,inner);
    if(grids) {
      box(x+w/2-1,y+2,2,h-4,c);
      box(x+2,y+w/2,w-4,1.7,c);
      box(x+2,y+h*.71,w-4,1.5,c);
    }
  }
  function vent(x,y,w,h,c) {
    box(x,y,w,h,iron);
    for(let k=1;k<10;k++)box(x+1,y+h*k/10,w-2,h*.042,c);
  }
  function shop(c,mullion=warm) {
    field(c);
    pane(4,23,58,64,3,1,mullion,false);
    door(66,23,31,77,mullion);
    box(1,37,97,1.6,mullion);band(17,3,mullion);shadow(20,16);
    box(0,91,63,9,"#212c3c66");
  }
  const rooms = {
    popBlue:    ["#fffdf3","#58b9d2",snow,"motel"],
    popGold:    ["#fffdf3","#f1b434",snow,"motel"],
    popPink:    ["#fffdf3","#e56880",snow,"motel"],
    popGreen:   ["#fffdf3","#62b798",snow,"motel"],
    cabanaRoom: ["#a6d5df","#184161",snow,"motel"],
    walk:       ["#e2ddd0","#8fa7ac",snow,"rear"],
    ocean:      ["#d4b79a","#507893",snow,"slider"],
    aloha:      ["#f4f3ea","#ab443c","#324555","motel"],
    athens:     ["#eeeddf","#347e91",snow,"motel"],
    american:   ["#f7f3e8","#bd322f",snow,"louver"],
    condor:     ["#f5edcc","#1d9d9f","#fbf2d5","glassBlock"],
    matador:    ["#f8f2e8","#a82b28",snow,"slider"],
    florentine: ["#d7a280","#6094ae",cream,"brick"],
    island:     ["#f5d46e","#508684",snow,"rear"],
    montego:    ["#f4cb5f","#397f80",snow,"slider"],
    condo:      ["#d6c4a8","#96836e",snow,"condo"],
    condoRear:  ["#d2bda2","#d4c8b3",snow,"rear"]
  };
  if(Object.hasOwn(rooms,key)) {
    const [c,accent,trim,kind]=rooms[key];
    field(c,kind==="brick"?"brick":"stucco");
    if(kind==="rear") {
      pane(22,22,56,46,2,1,trim);
      box(20,72,60,2,"#685d5642");
      if(key==="walk")vent(35,76,30,14,"#cbccc6");
    } else if(kind==="slider"||kind==="condo") {
      const w=kind==="condo"?80:87;
      pane((100-w)/2,12,w,81,key==="matador"?3:4,1,trim,false);
      box(7,13,7,78,"#e5e4cd44");box(83,13,7,78,"#e5e4cd44");
      box(0,91,100,6,accent);
      box(2,4,96,2,accent);
    } else {
      door(6,16,25,81,accent,true);
      if(kind==="louver")vent(9,77,19,16,"#d85448");
      pane(36,17,57,56,kind==="glassBlock"?2:3,1,trim,false);
      box(35,54,59,1.67,trim);
      if(kind==="glassBlock") {
        for(let j=0;j<6;j++)for(let i=0;i<4;i++) {
          const a=36+i*14.3,b=76+j*3.6;
          box(a,b,13.52,3.03,i%2===j%2?"#9ac9bf":"#87b6b1");
        }
      } else {
        box(36,76,57,21,"#1a294124");vent(61,79,28,14,"#cfd4ce");
      }
      box(1,14,2,85,trim);
      box(0,0,100,4.2,accent);
    }
    shadow(1,20);band(97.2,2.8,trim);
    return;
  }
  switch(key) {
    case "popSign":
      field("#ffdb45");band(2,6,"#bd3734");band(91,7,"#bd3734");
      letters("Lollipop",50,36,38,88,"#b52336");box(12,58,76,29,"#b52336");
      letters("M O T E L",50,73,21,65,snow);break;
    case "fresh":case "freshDoor":case "freshLoft":case "freshPeak":
      field("#eadfb9","board");band(0,4,snow);
      if(key==="freshDoor")door(19,18,62,82,"#465f68");
      else if(key==="freshPeak")pane(41,54,18,36,2,2,snow);
      else if(key==="freshLoft")pane(32,18,36,61,2,1,snow);
      else {pane(24,17,52,60,2,2);box(20,11,60,4,snow);box(10,16,9,62,"#456568");box(81,16,9,62,"#456568");}
      break;
    case "deli":
      field(snow,"board");pane(4,25,31,61,2);door(39,24,19,76,iron);pane(62,25,34,61,2);band(16,5,"#3266a0");break;
    case "deliSide":
      field(snow,"board");pane(8,29,84,52,3);band(8,10,"#2c5791");band(84,4,"#b64335");break;
    case "deliSign":
      field(snow);letters("RUSSO’S  MARKET",50,33,46,95,"#20528d");
      letters("MEATS   •   GROCERIES   •   COLD CUTS",50,76,24,87,"#b03027");break;
    case "inletWindow":
      field("#eae9d9","board");pane(6,16,88,60,3,2,"#36685a");band(84,6,"#406d5f");break;
    case "inletName":case "inletEnd":
      field("#275f52","board");band(5,3,snow);band(91,3,snow);
      letters("THE  INLET",50,key==="inletEnd"?74:50,44,82,snow);break;
    case "pubStone":case "owenFront":
      field("#baa68b","brick");band(0,7,iron);band(81,3,stone);
      if(key==="owenFront"){pane(3,30,36,45,3,1,iron);pane(61,30,36,45,3,1,iron);door(42,31,16,69,iron);}
      else pane(9,26,82,49,3,1,iron);
      break;
    case "owenName":
      field("#ad9b7b","brick");p.beginPath();p.ellipse(50,50,48,48,0,0,2*PI);
      p.fillStyle="#171e1d";p.fill();p.strokeStyle="#efd393";p.lineWidth=2;p.stroke();
      letters("Owen’s Pub",50,42,32,77,"#f4d48c");letters("NORTH WILDWOOD",50,72,11,56,snow);break;
    case "pancake":
      field("#e9e3cd","board");pane(7,23,86,57,3,1,"#355747");band(84,4,"#3d6a57");shadow(0,24);break;
    case "samuelName":
      field("#fbf6e2");band(1,5,"#395c48");band(94,5,"#395c48");
      letters("SAMUEL’S",50,32,41,70,"#a7312f");letters("PANCAKE HOUSE",50,73,31,83,"#284f49");break;
    case "diner":case "dinerEntry":case "dinerHigh":
      field("#819eaf");band(0,8,smoke);band(84,5,snow);
      if(key==="dinerEntry"){door(7,51,86,49,smoke,true);pane(6,12,88,29,1,2);}
      else pane(4,19,92,56,key==="diner"?3:2,1,"#d0d9d7");
      band(92,4,smoke);break;
    case "starName":
      field("#184452");band(4,2,"#73dacc");band(94,2,"#73dacc");
      letters("STARLITE",50,40,35,88,snow);letters("D I N E R",50,74,21,69,"#f5cf66");break;
    case "cabanaName":
      field("#17354e");band(1,4,"#b3e1eb");band(95,4,"#b3e1eb");
      letters("H O T E L",50,26,17,57,snow);letters("Cabana",50,61,44,88,"#bce7ed");break;
    case "bank":case "bankDoor":case "bankPeak":case "bankName":
      field("#aa6951","brick");
      if(key==="bankPeak"){arch(40,33,20,41,warm,smoke);band(93,7,warm);}
      if(key==="bank") {pane(24,19,52,59,2,3);box(20,12,60,4,warm);}
      if(key==="bankDoor"){pane(5,23,22,54,2,2);door(33,20,34,80,iron);pane(73,23,22,54,2,2);}
      if(key==="bankName"){field(warm);letters("STURDY SAVINGS BANK",50,52,40,94,"#19466a");}
      break;
    case "wawaEnd":case "storePane":case "storeDoor":
      field("#e7d7ba");box(0,76,100,24,"#99755e");band(72,4,stone);band(19,4,"#b6382e");
      if(key==="storePane")pane(4,37,92,38,3,1,iron,false);
      if(key==="storeDoor")door(14,37,72,63,iron);
      if(key==="wawaEnd")pane(27,42,46,26,2,1,iron);
      shadow(27,18);break;
    case "storeName":
      field("#f3e5cd");letters("Wawa",50,52,69,84,"#b22327");break;
    case "tankPanel":
      box(0,0,100,100,ramp(0,0,0,100,"#b5d2dd","#a5c8d6","#90b9c9"));
      box(0,0,1.4,100,"#4f859655");
      break;
    case "marina":
      field("#e5e0d1");band(0,6,"#c7c5b9");pane(16,15,68,56,3,1,"#f2efdf");
      vent(32,77,36,12,"#b1b1a6");box(1,0,4,100,"#c8c4b3");break;
    case "marinaLow":
      field("#d4ceb9","brick");pane(13,17,74,62,3,2,cream);band(1,7,"#f9f4e9");break;
    case "regencyGlass":
      field("#e4b8a1");pane(7,12,86,84,3,1,"#f7f3e9",false);
      box(8,15,23,78,"#e0e2da30");band(0,6,"#fff6e8");shadow(6,17);break;
    case "regencyEnd":
      field("#deae96");pane(20,19,60,55,2,1,"#fdede2");band(0,6,"#fff6e8");break;
    case "pointe":
      field("#e9d8bb","board");pane(8,16,56,80,3,1,snow,false);pane(72,16,21,53,1,2,snow);
      band(0,5,snow);shadow(5,17);break;
    case "pointeSide":
      field("#e9d8bb","board");pane(24,18,52,56,2,2,snow);band(0,4,snow);break;
    case "pointeArch":
      field("#ead8b6");arch(8,12,84,91,snow,"#3b4444",false);
      box(0,88,11,12,cream);box(89,88,11,12,cream);band(1,7,snow);break;

    case "hallBack": field(brick,"brick");pane(32,20,36,51,1,2);break;
    case "civic": case "police": case "policeDoor":
      field("#ae6b54","brick");
      band(4,3,cream);band(22,2,stone);
      if(key==="policeDoor")door(14,42,72,58,iron);
      else pane(17,36,66,34,3,1,warm);
      if(key==="police"){box(4,18,92,11,"#223f68");letters("POLICE",50,24,8,85,snow);}
      box(0,92,100,8,"#654b3e51");break;
    case "rec":
      field("#b0735a","brick");band(8,4,stone);band(33,2,stone);
      box(1,10,6,90,"#73433361");pane(16,45,72,28,3,2,cream);
      band(87,3,stone);break;
    case "recHigh":
      field("#aa6049","brick");band(4,6,warm);pane(6,34,88,33,4,1,cream);break;
    case "center":case "centerDoor":case "centerWindow":
      field("#a65f43","brick");band(9,3,cream);band(33,3,stone);
      box(0,18,100,10,"#8c4e3d");
      letters(key==="center"?"NORTH WILDWOOD":key==="centerDoor"?"COMMUNITY":"CENTER",50,23,7,95,warm);
      if(key==="centerDoor")door(7,48,86,52,smoke);
      else pane(8,44,84,39,3,2,cream);
      break;
    case "macePier":case "class":case "gymWall":case "academy":case "academySide": {
      const school=key.startsWith("academy");
      field(school?"#c7a782":"#d5bb92","brick");
      if(key==="macePier") {
        box(26,0,48,100,"#9f835e62");box(32,0,35,100,"#dec8a4");
        pane(36,25,26,45,1,2,cream);band(88,4,warm);
      } else if(key==="gymWall"){
        pane(12,19,76,25,3,2,cream);band(8,3,cream);band(86,2,cream);
      } else {
        box(4,11,92,5,stone);pane(9,18,82,54,school?3:2,2,warm);
        box(5,77,90,2,"#88694d65");
        if(school)vent(54,68,28,12,cream);
        band(92,4,"#e4d7bc");
      }
      break;
    }
    case "maceGate":case "academyGate":{
      const academy=key==="academyGate";
      field(academy?"#d1ae8a":"#d8bb92","brick");
      for(const x of [4,86]) { box(x,3,10,96,cream);box(x+9,4,1,93,"#7f6655"); }
      band(3,3,warm);band(65,2,cream);
      pane(24,13,52,19,3,2,cream);
      pane(24,39,52,18,3,2,cream);
      box(13,65,74,31,cream);
      letters(academy?"WILDWOOD CATHOLIC":"MARGARET MACE",50,69.5,4.8,68,iron);
      door(22,75,56,22,academy?"#193955":"#385159");
      box(0,97,100,3,stone);
      if(academy){box(48,5,4,10,snow);box(42,8,16,2,snow);}
      break;
    }
    case "bell":case "orthodoxBell":case "steeple":
      field(key==="bell"?tan:snow);
      arch(22,13,56,73,warm,ink,false);
      vent(27,41,46,41,key==="orthodoxBell"?"#75a594":"#ab9e8e");
      band(4,4,cream);band(89,4,cream);break;
    case "towerBack":field("#efcf93","board");band(2,3,brown);break;
    case "keeper":case "keeperPair":case "keeperDoor":case "tower":
      field("#f2d596","board");
      for(const x of [0,96])box(x,0,4,100,brown);
      band(0,4,brown);band(96,4,brown);
      if(key==="keeperDoor")door(26,16,48,81,brown,true);
      else {
        const w=key==="keeperPair"?47:34;
        box(50-w/2-4,13,w+8,66,brown);
        pane(50-w/2,17,w,56,key==="keeperPair"?4:2,4,warm,false);
        box(46-w/2,44,w+8,3,brown);box(43-w/2,76,w+14,4,brown);
        if(key==="keeperPair")box(48,15,4,62,brown);
      }
      break;
    case "gable":
      field("#eecb89","board");band(94,6,brown);box(48,0,4,99,brown);
      line(13,99,50,23,3,brown);line(87,99,50,23,3,brown);
      box(26,79,48,4,brown);break;
    case "lantern":
      field(ink);pane(6,6,88,88,2,2,"#273038",false,false);
      box(13,6,12,87,"#b7e4f53f");box(62,39,12,25,"#ffe7a569");break;

    case "fireDoor":case "historicBay":case "modernBay":case "whiteBay": {
      const modern=key==="modernBay", old=key==="historicBay";
      const color=old?"#92342b":modern?"#ece7db":key==="fireDoor"?"#ab3832":"#f5f0df";
      const y=modern?33:old?8:19;
      field(old?"#9c5039":"#b2775c","brick");
      box(5,y-4,90,4,warm);box(6,y,88,100-y,"#311d1c");box(9,y+2,82,98-y,color);
      for(let i=0;i<7;i++)box(9,y+3+(95-y)*i/7,82,.85,"#43292359");
      pane(13,y+2+(96-y)*.34,74,(96-y)*.275,4,2,color,false);
      band(96,4,"#665d55");
      if(modern){band(4,3,snow);pane(23,12,54,10,4,1,cream,false);}
      break;
    }
    case "fireRear":case "fireSide":case "station":case "fireEntry":case "fireUpper":
      field(key==="fireUpper"?"#9f523e":"#ae6c55","brick");
      if(key==="station") {
        pane(6,43,88,31,4,1,cream);
        letters("FIRE",50,24,9,78,warm);
      } else if(key==="fireEntry")door(24,42,52,58,"#972e2c");
      else if(key==="fireRear") {vent(30,20,40,18,cream);band(81,4,stone);}
      else if(key==="fireUpper"){
        box(10,18,80,5,cream);pane(14,25,72,46,3,2,cream);
      } else pane(14,39,72,30,3,1,cream);
      band(6,3,stone);break;
    case "orthodox":
      field("#f4f3e9");arch(25,20,50,54,warm,"#3f686c");
      box(2,5,5,95,"#d5d9ce");band(5,4,cream);band(82,3,stone);break;
    case "greekEntry":case "portico": {
      field(snow);
      const n=key==="greekEntry"?3:1;
      for(let j=0;j<n;j++) {
        const x=j*100/n,w=100/n;
        arch(x+w*.105,17,w*.79,86,cream,"#22453d",false);
        door(x+w*.21,55,w*.58,46,"#73513e");
      }
      band(0,7,"#4a8378");break;
    }
    case "methodist":case "simeon":case "chapel":case "churchDoor":case "methodistGate":
      field(key.startsWith("methodist")?"#ad5947":key==="simeon"?"#765b50":"#eeeadd",key.startsWith("methodist")?"brick":"board");
      if (key==="churchDoor"||key==="methodistGate") {
        door(33,39,34,61,"#743e2c");
        pane(34,25,32,10,3,1,warm,false);box(27,19,46,4,cream);
        for(const x of [9,78])pane(x,24,13,51,1,3,warm);
      } else {
        arch(27,14,46,64,cream,ramp(27,14,73,74,"#35506b","#46768c","#ab7256","#202f40"));
        band(86,3,stone);
      }
      break;
    case "parish":
      field("#efeee2","board");pane(24,19,52,49,2,2,snow);band(90,4,stone);break;
    case "pub":
      field("#d9d9d0","board");
      for(const x of [13,76])vent(x,18,11,56,"#425344");
      pane(27,16,46,58,2,2,warm);
      band(0,3,cream);break;
    case "irish": case "pubShop": case "tavern": case "pubEntry": {
      const irish=key==="irish"||key==="tavern";
      const c=irish?"#195039":"#683527";
      field(irish?"#e2d7bb":"#85715b","board");
      if(key==="tavern"||key==="pubEntry"){
        door(25,31,50,68,c);
        box(10,9,80,20,c);letters(irish?"KEENAN’S":"ANGLESEA PUB",50,19,10.5,73,"#ffe4a5");
      } else {
        pane(11,27,78,48,4,2,c);
        for(let i=0;i<3;i++)box(5+i*32,80,26,14,"#43332268");
      }
      for(const x of [0,95])box(x,0,5,100,c);
      band(0,6,c);band(94,6,c);break;
    }
    case "lobby":shop("#d7ccb2",cream);break;
    case "shop":shop("#e7cca7",iron);break;
    case "stair":field("#e1dccc");pane(30,19,40,58,2,3,cream);break;
    case "grille":field("#9a9c97");vent(9,15,82,70,"#adb0ad");break;
    case "park":
      field("#e6e2d6");box(6,13,88,87,ramp(0,13,0,100,"#192633","#25313a","#545b59"));
      box(0,90,100,10,"#aaa59d");shadow(13,21);break;
    case "hotel":
      field("#eed488");pane(7,18,86,62,4,3,"#eeede6");band(4,6,snow);break;
    case "service":
      field("#c8b69f","brick");band(8,3,"#eae1d2");vent(34,28,32,18,stone);
      box(0,85,100,15,"#76675338");break;
    case "arcade":
      field("#22536f");
      for(const y of [4,89])band(y,5,"#eaaa46");
      for(const y of [12,83])for(let i=0;i<32;i++)box(1+i*3.12,y,.94,3,"#fff2a9");
      letters("GATEWAY 26",50,39,34,91,"#ffdf68");
      box(8,61,84,16,cream);letters("ARCADE",50,69,13,67,"#89382b");
      break;
    case "marketWall":case "marketEntry":
      field("#d0b99e","brick");
      if(key==="marketEntry")door(5,49,90,52,iron);
      else pane(5,48,90,36,4,1,iron,false);
      band(14,4,stone);band(42,3,cream);break;
    case "market":
      field("#c1ab8c","brick");box(28,8,44,83,"#925346");
      letters("ACME",50,50,42,40,warm);band(0,5,stone);break;
    default:throw new Error("Unknown North Wildwood wall pattern "+key);
  }
}

let cached;
export function landmarkMaterial(tiles,width,height) {
  if (cached) return cached;
  const canvas=document.createElement("canvas");
  canvas.width=width; canvas.height=height;
  const p=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  p.fillStyle="#cac4b9";p.fillRect(0,0,width,height);
  seed=19;
  for(const [id,x,y,w,h] of tiles) {
    p.save();p.translate(x,y);p.beginPath();p.rect(0,0,w,h);p.clip();
    if(id==="hall"||id==="hallL"||id==="hallR") {
      brickFace(p,id==="hall"?0:id==="hallL"?-1:1,w,h);
    } else {
      p.scale(w/100,h/100);
      pattern(p,id);
    }
    p.restore();
    // Extend the edge pixels into the mipmap gutters. Drawing the atlas
    // onto itself four times per wall can copy all 2048² pixels each time.
    const stride=w+8;
    const tile=p.getImageData(x-4,y-4,stride,h+8);
    const pixels=new Uint32Array(tile.data.buffer);
    for(let row=4;row<h+4;row++){
      const left=row*stride, right=left+stride;
      pixels.fill(pixels[left+4],left,left+4);
      pixels.fill(pixels[right-5],right-4,right);
    }
    for(let row=0;row<4;row++){
      pixels.copyWithin(row*stride,4*stride,5*stride);
      pixels.copyWithin((h+4+row)*stride,(h+3)*stride,(h+4)*stride);
    }
    p.putImageData(tile,x-4,y-4);
  }
  cached=canvas;
  return canvas;
}
