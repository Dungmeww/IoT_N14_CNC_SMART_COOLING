/* Device geometry adapted from the user-provided CNC_Smart_Cooling_Nhom14_Light.html.
 * Drawing only: no MQTT, thermal simulation, thresholds, commands or microphone. */
(function () {
'use strict';
const canvas=document.getElementById('machine-canvas'),ctx=canvas.getContext('2d',{alpha:false});
if(!ctx){canvas.replaceWith(document.createTextNode('Trình duyệt không hỗ trợ hình minh họa CNC.'));return;}
let W=900,H=500,dpr=1,yaw=.61,pitch=.39,zoom=10.7,target=[.15,1.30,.20];
let temperature=null,pwm=0,live=false,clock=0,rotorAngle=0,dragging=false,lastX=0,lastY=0;
let raf=0,lastDraw=0,dirty=true,visible=true;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const v=(x,y,z)=>[x,y,z],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],normalize=a=>mul(a,1/(Math.hypot(...a)||1)),lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));
let cam, right,up,forward,mesh=[],lines=[],glows=[],texts=[];
function updateCamera(){cam=add(target,[zoom*Math.cos(pitch)*Math.sin(yaw),zoom*Math.sin(pitch),zoom*Math.cos(pitch)*Math.cos(yaw)]);forward=normalize(sub(target,cam));right=normalize(cross(forward,[0,1,0]));up=normalize(cross(right,forward));}
function project(p){const d=sub(p,cam),depth=dot(d,forward),f=Math.min(W*.99,H*1.34);return {x:W/2+dot(d,right)*f/Math.max(depth,.25),y:H*.525-dot(d,up)*f/Math.max(depth,.25),d:depth,s:f/Math.max(depth,.25)}}
function face(points,color,stroke='#314c5b',alpha=1){mesh.push({points,color,stroke,alpha,depth:points.reduce((s,p)=>s+project(p).d,0)/points.length});}
function box(x,y,z,w,h,d,colors){let pts=[[x-w/2,y-h/2,z-d/2],[x+w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z-d/2],[x-w/2,y+h/2,z-d/2],[x-w/2,y-h/2,z+d/2],[x+w/2,y-h/2,z+d/2],[x+w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z+d/2]];const faces=[[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]];let shades=Array.isArray(colors)?colors:[colors,colors,colors,colors,colors,colors];faces.forEach((f,i)=>face(f.map(j=>pts[j]),shades[i],undefined,1));}
function line(a,b,color='#7dded7',width=1,alpha=1,dash=[]){lines.push({a,b,color,width,alpha,dash,depth:(project(a).d+project(b).d)/2})}
function polyLine(points,color,width=1,alpha=1){for(let i=0;i<points.length-1;i++)line(points[i],points[i+1],color,width,alpha)}
function arc(cx,cy,cz,rx,rz,start=0,end=Math.PI*2,color='#5ac2cf',width=1.5,alpha=1){let pts=[];for(let j=0;j<=50;j++){let a=start+(end-start)*j/50;pts.push(v(cx+rx*Math.cos(a),cy,cz+rz*Math.sin(a)))}polyLine(pts,color,width,alpha)}
function worldText(p,text,color='#d5eff2',fontSize=11){texts.push({p,text,color,fontSize})}
function glow(p,r,color,opacity=.35){if(!live)return;glows.push({p,r,color,opacity,depth:project(p).d})}
function lineDraw(obj){let a=project(obj.a),b=project(obj.b);if(a.d<0||b.d<0)return;ctx.save();ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=obj.color;ctx.globalAlpha=obj.alpha;ctx.lineWidth=obj.width;ctx.setLineDash(obj.dash);ctx.stroke();ctx.restore()}
function drawGlow(obj){let p=project(obj.p);if(p.d<=0)return;let r=Math.max(2,obj.r*p.s),gr=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,r);gr.addColorStop(0,obj.color);gr.addColorStop(1,'transparent');ctx.globalAlpha=obj.opacity;ctx.fillStyle=gr;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}
function pathParticle(points,t,color='#74f8e0',size=3.1){let q=t*(points.length-1),i=Math.min(points.length-2,Math.floor(q)),p=lerp(points[i],points[i+1],q-i);let at=project(p);if(at.d<=0)return;glow(p,.12,color,.55);ctx.beginPath();ctx.arc(at.x,at.y,Math.max(2,size*at.s/42),0,Math.PI*2);ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=12;ctx.fill();ctx.shadowBlur=0}
function cylinderY(x,y,z,r,h,n=14,colors=null){
 const shades=colors||['#abbcc3','#e9f3f5','#a1b4bd','#7393a2','#eff6f6'];
 const rimTop=[],rimBottom=[];
 for(let i=0;i<=n;i++){let a=i*2*Math.PI/n;rimTop.push(v(x+r*Math.cos(a),y+h/2,z+r*Math.sin(a)));rimBottom.push(v(x+r*Math.cos(a),y-h/2,z+r*Math.sin(a)));}
 for(let i=0;i<n;i++){const light=.5+.5*Math.cos(i*2*Math.PI/n-.9);const col=light>.8?shades[1]:light>.58?shades[0]:light>.35?shades[2]:shades[3];face([rimBottom[i],rimBottom[i+1],rimTop[i+1],rimTop[i]],col,'#4c616a')}
 face(rimTop.slice(0,n),shades[4],'#7b929b');face([...rimBottom.slice(0,n)].reverse(),shades[3],'#536876');
}
function rod(a,b,r,color='#9cb3bc',n=10){
 let ax=normalize(sub(b,a)), axis=Math.abs(dot(ax,[0,1,0]))>.94?[1,0,0]:[0,1,0],p=normalize(cross(ax,axis)),q=normalize(cross(ax,p));
 for(let i=0;i<n;i++){const t=i*2*Math.PI/n,u=(i+1)*2*Math.PI/n,aa=add(a,add(mul(p,r*Math.cos(t)),mul(q,r*Math.sin(t)))),bb=add(a,add(mul(p,r*Math.cos(u)),mul(q,r*Math.sin(u)))),cc=add(b,add(mul(p,r*Math.cos(u)),mul(q,r*Math.sin(u)))),dd=add(b,add(mul(p,r*Math.cos(t)),mul(q,r*Math.sin(t))));face([aa,bb,cc,dd],i%3===0?'#e5eff0':i%3===1?color:'#718c99','#778e9a')}
}
function bolt(x,y,z,r=.055){cylinderY(x,y,z,r,.072,8,['#9eaeb7','#ebf0f1','#94a3aa','#76808a','#d9dfe2']);line(v(x-r*.6,y+.041,z),v(x+r*.6,y+.041,z),'#3a4c52',1.4)}
function tracedCable(points,colors=['#121c25','#df5152','#efbb50'],step=.042){
 for(let j=0;j<colors.length;j++){const shift=(j-1)*.045;polyLine(points.map(p=>v(p[0]+shift,p[1]+shift*.3,p[2]+shift*.3)),colors[j],j===0?3.8:2.1,.94)}
}
function material(){
 // A compact CNC 3018/3020-inspired miniature machine. World scale is deliberately schematic.
 for(let x=-6;x<=6;x+=.5)line(v(x,-.075,-5),v(x,-.075,5),'#a7afb5',.7,.18);
 for(let z=-5;z<=5;z+=.5)line(v(-6,-.075,z),v(6,-.075,z),'#a7afb5',.7,.18);
 arc(0,-.06,.3,4.35,3.25,0,Math.PI*2,'#a7afb5',1,.16);
 const coal=['#111a22','#26323c','#202c36','#111b25','#384650','#0b141d'];
 const graphite=['#1c2630','#303b46','#18242e','#283540','#485562','#0a111a'];
 const silver=['#9baeb7','#cbd7dc','#849ca9','#b3c7d0','#e3ecef','#677d89'];
 // Black aluminum extrusions make up the wide lower perimeter.
 box(0,.20,.20,6.35,.38,4.12,coal);
 box(0,.29,2.16,6.2,.30,.34,graphite);
 box(0,.30,-1.77,6.2,.35,.29,graphite);
 for(const xx of [-3.03,3.03]){box(xx,.31,.20,.26,.38,4.0,coal);for(const zz of [-1.50,1.86])bolt(xx,.53,zz,.059)}
 // Aluminum Y rails, machine sides, black support feet.
 for(const xx of [-2.65,2.65]){rod(v(xx,.56,-1.42),v(xx,.56,1.70),.083,'#93a9b4');for(const zz of [-1.52,1.77])box(xx,.13,zz,.46,.22,.42,'#0d1720')}
 // Bed: polished aluminum T-slot table with grooves, side lips and front screws.
 box(0,.52,.46,5.42,.20,2.85,silver);
 for(let zz=-.83;zz<=1.75;zz+=.345){box(0,.645,zz,5.25,.026,.038,'#536e7c');line(v(-2.61,.654,zz+.045),v(2.61,.654,zz+.045),'#f5ffff',1.35,.78)}
 for(let x=-2.38;x<2.5;x+=.46){box(x,.52,1.906,.13,.13,.12,['#344b57','#5b717d','#344b57','#557484','#95a5ae','#294351'])}
 // Back gantry: large black steel side plates, lateral rails and threaded X screw.
 for(const xx of [-2.76,2.76]){
   box(xx,1.48,-.98,.35,2.40,.58,graphite);
   box(xx,1.04,-.59,.56,.28,.85,coal);
   for(const yy of [.56,1.44,2.30])bolt(xx,yy,-.67,.060);
   box(xx,2.50,-1.00,.51,.23,.76,coal);
 }
 box(0,2.55,-1.02,5.65,.32,.40,coal);
 rod(v(-2.54,2.24,-.73),v(2.54,2.24,-.73),.089,'#bbcfd6',12);
 rod(v(-2.54,1.51,-.73),v(2.54,1.51,-.73),.089,'#c2d5db',12);
 rod(v(-2.54,1.87,-1.00),v(2.54,1.87,-1.00),.043,'#a5b8c2',9);
 for(let x=-2.42;x<=2.42;x+=.09){const t=x*48;line(v(x,1.87+.048*Math.cos(t),-1+.048*Math.sin(t)),v(x+.046,1.87+.048*Math.cos(t+2),-1+.048*Math.sin(t+2)),'#5c7680',1.25,.65)}
 // X-axis stepper motor at top and its mount.
 box(.43,2.57,-.60,.82,.19,.7,silver);
 box(.43,2.91,-.66,.67,.59,.71,['#131e28','#26343f','#111b24','#303e49','#3d4d58','#141e26']);
 for(let i=-2;i<=2;i++)box(.43,2.91+i*.075,-.287,.65,.018,.018,'#51616a');
 // Cable chain (an arc from the machine's right side toward the top of carriage).
 const chain=[];for(let i=0;i<=18;i++){const t=i/18;chain.push(v(2.53-2.06*t,2.43+.62*Math.sin(t*Math.PI),-1.17-.08*Math.sin(t*Math.PI)))}
 polyLine(chain,'#182631',11,.96);polyLine(chain,'#758795',1.0,.80);
 for(let i=0;i<chain.length-1;i++){const q=chain[i];box(q[0],q[1],q[2],.11,.14,.20,['#131d26','#2d3d48','#1e2a35','#2c3c48','#475661','#121d25'])}
 // Carriage plate and Z-axis vertical slide.
 box(.39,1.87,-.36,1.21,1.55,.36,['#738c9a','#a5b7bf','#58717f','#94a9b3','#d0dcdf','#4b6470']);
 for(const xx of [.04,.77]){rod(v(xx,1.24,-.12),v(xx,2.45,-.12),.046,'#d2e0e4',8)}
 box(.40,1.78,-.08,1.08,.86,.22,['#849daa','#bdcbd1','#6d8995','#a1b4bd','#e0e9ea','#69818e']);
 for(const xx of [.02,.77])for(const yy of [1.43,2.04])bolt(xx,yy,.052,.040);
 // Spindle: accurate vertical metallic cylinder hanging in front of the Z carriage.
 cylinderY(.43,1.67,.37,.355,1.12,18,['#95a9b2','#d8e5e8','#a8bbc3','#617988','#eff8f8']);
 cylinderY(.43,2.27,.37,.285,.075,18,['#6e8793','#d1dce0','#819da7','#516d79','#e8f1f2']);
 cylinderY(.43,1.09,.37,.295,.15,16,['#778e9a','#cad8dc','#8ba3af','#536d7d','#d8e5e6']);
 cylinderY(.43,.955,.37,.147,.19,12,['#36444d','#82939a','#475d6a','#1b2d39','#a6bdc5']);
 rod(v(.43,.86,.37),v(.43,.64,.37),.028,'#c6d8dc',10);
 // Spindle clamp collar, bolts, transparent hot area.
 box(.43,1.39,.39,.85,.24,.78,['#707f8b','#a7b6bf','#637b87','#8dabb7','#c5d5da','#4e6978']);
 for(const xx of [.035,.82])bolt(xx,1.532,.79,.040);
 glow(v(.43,1.64,.37),.50,temperature>=60?'#ff5969':temperature>=50?'#f7af49':'#5ed4de',temperature>=60?.39:.10);
 // Realistic substrate, clamps and wing screws on aluminum working surface.
 box(.35,.79,.83,1.95,.27,1.24,['#b98854','#d7b07e','#aa7948','#bb925b','#f0ca8d','#8a603e']);
 for(let i=0;i<8;i++)line(v(-.55+i*.235,.935,.26),v(-.59+i*.235,.935,1.42),'#f8d9a4',.65,.28);
 for(const [xx,zz] of [[-1.07,.28],[1.53,.29],[-1.10,1.47],[1.56,1.45]]){
   box(xx,.79,zz,.37,.10,.26,silver);rod(v(xx,.70,zz),v(xx,1.05,zz),.034,'#a5bec6',8);
   bolt(xx,1.07,zz,.08);rod(v(xx-.18,1.065,zz),v(xx+.18,1.065,zz),.027,'#d5e4e6',8);
 }
 // Small black DS18B20 contact probe pressed on the visible side of the spindle housing.
 box(.70,1.75,.685,.105,.31,.09,['#1a222b','#303b42','#141c26','#41505a','#72828a','#121b23']);
 box(.70,1.75,.743,.074,.23,.026,'#171f26');
 glow(v(.70,1.75,.77),.115,'#17d1b8',.42);
 const senseWire=[v(.69,1.92,.76),v(.72,2.27,.79),v(.90,2.58,.39),v(.80,2.80,-.30),v(.68,2.99,-.89),v(.60,2.94,-1.19)];
 tracedCable(senseWire,['#1b2933','#d95652','#eec54c']);
 // Fan is installed on spindle's RIGHT, air projected along -X onto motor.
 // Frame plane is Y-Z, so the fan actually looks toward the spindle (not toward the viewer).
 const fanX=1.42,fy=1.81,fz=.37;
 // Metal L bracket bolted on the side of the spindle clamp. No freestanding fan pedestal.
 box(.99,1.34,.39,.79,.095,.20,silver);
 box(1.35,1.55,.42,.14,.42,.24,silver);
 for(const xx of [.88,1.23])bolt(xx,1.40,.40,.044);
 box(fanX,fy,fz,.25,.91,.91,['#101820','#1c2831','#0a141d','#26343d','#37464f','#0a1017']);
 for(const yy of [fy-.36,fy+.36])for(const zz of [fz-.36,fz+.36]){
   rod(v(fanX+.141,yy,zz),v(fanX+.165,yy,zz),.043,'#ced6da',8);
 }
 // Fan inner cage, circular rotor in the plane YZ.
 const bladeRot=rotorAngle,fR=.365;
 for(let j=0;j<44;j++){const a=j*2*Math.PI/44,b=(j+1)*2*Math.PI/44;
   line(v(fanX+.148,fy+fR*Math.sin(a),fz+fR*Math.cos(a)),v(fanX+.148,fy+fR*Math.sin(b),fz+fR*Math.cos(b)),'#5a707b',1.1,.96);
 }
 for(let j=0;j<7;j++){
   let a=bladeRot+j*Math.PI*2/7;
   const points=[[.095,a-.36],[.32,a-.25],[.335,a+.24],[.12,a+.57]].map(([r,t])=>v(fanX+.159,fy+r*Math.cos(t),fz+r*Math.sin(t)));
   face(points,j%2?'#5d727d':'#9babaf','#26343b',.96);
 }
 rod(v(fanX+.17,fy,fz),v(fanX+.193,fy,fz),.105,'#e4eeec',12);
 // Fan rear guard and power wire, taken upward to the controller.
 for(let j=0;j<4;j++){
   let t=j*Math.PI/2;line(v(fanX+.175,fy,fz),v(fanX+.18,fy+.35*Math.sin(t),fz+.35*Math.cos(t)),'#718996',1.35,.83);
 }
 const fanWire=[v(1.40,2.27,.51),v(1.67,2.57,.28),v(1.46,2.77,-.32),v(1.01,3.04,-.91),v(.60,3.05,-1.18)];
 tracedCable(fanWire,['#101820','#e65c54','#eebc50']);
 // Blue airflow is directed from fan on the right into the motor on the left.
 for(let k=0;live&&pwm>0&&k<3;k++){
   const zz=.16+k*.18,yy=1.65+k*.14;
   let a=[v(1.28,yy,zz),v(1.07,yy,zz-.045),v(.84,yy,zz-.065)];
   polyLine(a,temperature>=60?'#ec6a74':'#20bcdb',1.8+pwm/55,.36+.44*pwm/100);
   const t=(clock*(pwm/100)*1.7+k*.26)%1,pt=lerp(a[0],a[2],t);
   glow(pt,.13,'#40dcff',.33);
   let h=a[2],tip=.075;line(v(h[0]+tip,h[1]+tip*.5,h[2]),h,'#36ccea',1.7,.87);line(v(h[0]+tip,h[1]-tip*.5,h[2]),h,'#36ccea',1.7,.87);
 }
 // ESP32 is SCREW-MOUNTED DIRECTLY TO THE BACK FACE OF THE LARGE BLACK
 // STEPPER-MOTOR BLOCK on the X-axis carriage. It is NOT floating to the right.
 // The block is at (.43,2.91,-.66) and its rear surface is z=-1.015.
 const bx=.43, by=2.91, bz=-1.105;
 // Low profile black backing/insulator sits flush against the stepper housing.
 // A small air-gap, four standoffs and corner screws make the attachment clear.
 box(bx,by,-1.045,.640,.515,.058,['#101820','#263540','#101820','#2b3b46','#3b4a53','#0c141b']);
 for(const xx of [bx-.260,bx+.260]) for(const yy of [by-.204,by+.204]){
   rod(v(xx,yy,-1.045),v(xx,yy,-1.156),.020,'#9aaeb8',8);
 }
 // PCB is vertical and parallel to the BLACK block's rear face (XY plane).
 box(bx,by,bz,.620,.490,.052,['#11a98c','#187e70','#0a866f','#139e83','#29d1ac','#087e69']);
 // Two rows of GOLD header pins run vertically down the visible rear plane.
 for(let j=0;j<8;j++){
   const yy=by-.162+j*.046;
   box(bx-.242,yy,bz-.033,.028,.027,.025,'#e6bb63');
   box(bx+.242,yy,bz-.033,.028,.027,.025,'#e6bb63');
 }
 // MCU, silver USB socket and auxiliary modules, all sitting ON the PCB.
 box(bx-.018,by-.017,bz-.052,.186,.172,.047,['#121b25','#283641','#101820','#283a43','#344752','#070e15']);
 box(bx+.186,by+.100,bz-.055,.110,.070,.064,['#b5c3c9','#e1e9ed','#9eb1bb','#adbec5','#ebf3f4','#8298a4']);
 box(bx-.174,by+.102,bz-.051,.065,.069,.031,'#1c2c34');
 box(bx+.156,by-.098,bz-.052,.080,.090,.033,'#172730');
 // Four silvery screws (frontmost face), attached exactly to the black block.
 for(const xx of [bx-.264,bx+.264])for(const yy of [by-.199,by+.199]){
   box(xx,yy,bz-.046,.034,.034,.016,'#d9e4e8');
   line(v(xx-.012,yy,bz-.062),v(xx+.012,yy,bz-.062),'#384952',.8);
 }
 // ESP32 antenna is at the top edge, with traces visible to the viewer.
 for(let j=0;j<4;j++){
   const yy=by+.146-j*.018;
   line(v(bx-.128,yy,bz-.086),v(bx+.080,yy,bz-.086),'#56a99f',.8,.82);
 }
 glow(v(bx-.179,by-.121,bz-.078),.105,'#2befc9',.48);
 return [];
}

function drawDetailInset(){
 if(W<720)return;
 const cx=W-125,cy=H*.325,r=Math.min(105,H*.17);
 ctx.save();ctx.shadowColor='#315d6b45';ctx.shadowBlur=22;
 ctx.beginPath();ctx.arc(cx,cy,r+4,0,Math.PI*2);ctx.fillStyle='#dffbfa';ctx.fill();ctx.shadowBlur=0;
 ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.clip();
 let bg=ctx.createLinearGradient(cx-r,cy-r,cx+r,cy+r);bg.addColorStop(0,'#edf4f8');bg.addColorStop(1,'#d1e0e9');ctx.fillStyle=bg;ctx.fillRect(cx-r,cy-r,r*2,r*2);
 // Zoomed head: DS18B20 firmly on motor surface and 12V fan blowing from the right.
 let metal=ctx.createLinearGradient(cx-r*.75,0,cx+r*.10,0);metal.addColorStop(0,'#708d9d');metal.addColorStop(.25,'#f5f9f8');metal.addColorStop(.55,'#bacdd3');metal.addColorStop(.88,'#849fac');metal.addColorStop(1,'#6d8693');
 ctx.fillStyle=metal;ctx.beginPath();ctx.roundRect(cx-r*.68,cy-r*.80,r*.91,r*1.70,14);ctx.fill();
 ctx.fillStyle='#e4eff1';ctx.beginPath();ctx.ellipse(cx-r*.22,cy-r*.80,r*.455,r*.13,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#5b7482';ctx.beginPath();ctx.ellipse(cx-r*.23,cy+r*.87,r*.47,r*.11,0,0,Math.PI*2);ctx.fill();
 // black DS18B20 probe on spindle face.
 ctx.fillStyle='#1c2930';ctx.beginPath();ctx.roundRect(cx-r*.37,cy+r*.07,r*.21,r*.51,4);ctx.fill();
 ctx.fillStyle='#41e2cc';ctx.fillRect(cx-r*.33,cy+r*.11,3,7);
 // sensor 3-color wires.
 for(const [color,ox] of [['#f36153',0],['#efc75a',5],['#111a20',-5]]){ctx.strokeStyle=color;ctx.lineWidth=2.8;ctx.beginPath();ctx.moveTo(cx-r*.26+ox,cy+r*.57);ctx.bezierCurveTo(cx-r*.1+ox,cy+r*.86,cx+r*.12+ox,cy+r*.77,cx+r*.35+ox,cy+r*1.1);ctx.stroke()}
 // cooling fan at right, spinner linked to PWM value.
 ctx.fillStyle='#0b161f';ctx.beginPath();ctx.roundRect(cx+r*.17,cy-r*.47,r*.77,r*.95,6);ctx.fill();
 ctx.strokeStyle='#80909a';ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx+r*.55,cy,r*.38,0,Math.PI*2);ctx.stroke();
 for(let i=0;i<6;i++){let a=rotorAngle+i*Math.PI/3;ctx.beginPath();ctx.ellipse(cx+r*.55+Math.cos(a)*r*.16,cy+Math.sin(a)*r*.16,r*.24,r*.08,a+.7,0,Math.PI*2);ctx.fillStyle='#93adb9';ctx.fill()}
 ctx.beginPath();ctx.arc(cx+r*.55,cy,r*.11,0,Math.PI*2);ctx.fillStyle='#c5d3d7';ctx.fill();
 // Airflow indication pointing toward the motor.
 ctx.strokeStyle=temperature>=60?'#ff878c':'#28d3ed';ctx.lineWidth=2.7;ctx.lineCap='round';
 for(let i=0;live&&pwm>0&&i<2;i++){let y=cy+r*(.05+i*.16);ctx.beginPath();ctx.moveTo(cx+r*.18,y);ctx.lineTo(cx-r*.04,y);ctx.lineTo(cx+r*.035,y-r*.055);ctx.moveTo(cx-r*.04,y);ctx.lineTo(cx+r*.035,y+r*.055);ctx.stroke()}
 ctx.restore();
 ctx.beginPath();ctx.arc(cx,cy,r+2,0,Math.PI*2);ctx.strokeStyle='#65a8bd';ctx.lineWidth=2.5;ctx.stroke();
 ctx.fillStyle='#33556d';ctx.font='800 10px "Be Vietnam Pro",sans-serif';ctx.textAlign='center';ctx.fillText('PHÓNG TO: QUẠT + DS18B20',cx,cy+r+21);
 // leader to the modeled spindle, stops before the inset circle.
 const sp=project(v(.89,1.75,.78));ctx.strokeStyle='#269faa';ctx.lineWidth=1.7;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(sp.x,sp.y);ctx.lineTo(cx-r-24,cy+r*.55);ctx.lineTo(cx-r*.77,cy+r*.55);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle='#11a8ae';ctx.beginPath();ctx.arc(sp.x,sp.y,4,0,Math.PI*2);ctx.fill();
}

function labels(){
 const marks=Math.cos(yaw)>-.25 ? [
  {p:v(.70,1.75,.77),text:'DS18B20 · ds1',dx:-126,dy:24},
  {p:v(1.42,2.29,.37),text:'Quạt sát spindle',dx:36,dy:-32}
 ] : [{p:v(.43,2.91,-1.19),text:'ESP32 phía sau trục X',dx:30,dy:-25}];
 if(W<580)return;
 for(const m of marks){const q=project(m.p);if(q.d<0)continue;const x=Math.max(14,Math.min(W-185,q.x+m.dx)),y=Math.max(52,Math.min(H-35,q.y+m.dy));ctx.save();ctx.strokeStyle='#2c8190';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(x+10,y+9);ctx.stroke();ctx.textAlign='left';ctx.font='600 13px Segoe UI';const width=ctx.measureText(m.text).width+18;ctx.fillStyle='#ffffffed';ctx.beginPath();ctx.roundRect(x,y-11,width,26,5);ctx.fill();ctx.fillStyle='#22495c';ctx.fillText(m.text,x+9,y+7);ctx.restore();}
}
function draw(){
 updateCamera();ctx.fillStyle='#f1f2f3';ctx.fillRect(0,0,W,H);
 mesh=[];lines=[];glows=[];texts=[];material();const floor=lines.splice(0,48);floor.sort((a,b)=>b.depth-a.depth);for(const l of floor)lineDraw(l);
 mesh.sort((a,b)=>b.depth-a.depth);for(const f of mesh){const points=f.points.map(project);if(points.some(p=>p.d<.1))continue;ctx.save();ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let j=1;j<points.length;j++)ctx.lineTo(points[j].x,points[j].y);ctx.closePath();ctx.fillStyle=f.color;ctx.globalAlpha=f.alpha;ctx.fill();ctx.strokeStyle=f.stroke||'#2d5361';ctx.lineWidth=.65;ctx.globalAlpha=f.alpha*.64;ctx.stroke();ctx.restore();}
 lines.sort((a,b)=>b.depth-a.depth);for(const l of lines)lineDraw(l);glows.sort((a,b)=>b.depth-a.depth);for(const g of glows)drawGlow(g);
 drawDetailInset();labels();canvas.dataset.drawn='true';canvas.dataset.rotorAngle=String(rotorAngle);
}
function animate(){return live&&pwm>0&&visible&&!document.hidden&&!motion.matches;}
function request(){if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(frame);}
function frame(now){raf=0;if(!visible||document.hidden)return;const active=animate();if(dirty||now-lastDraw>=70){const dt=lastDraw?Math.min(.1,(now-lastDraw)/1000):0;if(active){rotorAngle+=dt*(pwm/100)*(Math.PI*2/1.8);clock+=dt;}draw();lastDraw=now;dirty=false;}if(active)request();}
function resize(){const r=canvas.getBoundingClientRect();W=r.width;H=r.height;dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);dirty=true;request();}
new ResizeObserver(resize).observe(canvas);
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible){dirty=true;lastDraw=0;request();}else{cancelAnimationFrame(raf);raf=0;}}).observe(canvas);
canvas.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{if(!dragging)return;yaw-=(e.clientX-lastX)*.008;pitch=Math.max(-.12,Math.min(1.32,pitch+(e.clientY-lastY)*.005));lastX=e.clientX;lastY=e.clientY;dirty=true;request();});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{dragging=false;});
canvas.addEventListener('wheel',e=>{if(document.activeElement!==canvas)return;e.preventDefault();zoom=Math.min(22,Math.max(6.2,zoom+e.deltaY*.009));dirty=true;request();},{passive:false});
canvas.addEventListener('keydown',e=>{if(e.key==='Home'){yaw=.61;pitch=.39;zoom=10.7;}else if(e.key==='ArrowLeft')yaw-=.15;else if(e.key==='ArrowRight')yaw+=.15;else if(e.key==='ArrowUp')pitch=Math.min(1.32,pitch+.08);else if(e.key==='ArrowDown')pitch=Math.max(-.12,pitch-.08);else if(['+','='].includes(e.key))zoom=Math.max(6.2,zoom-.8);else if(e.key==='-')zoom=Math.min(22,zoom+.8);else return;e.preventDefault();dirty=true;request();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else{dirty=true;lastDraw=0;request();}});
motion.addEventListener('change',()=>{dirty=true;request();});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(raf);raf=0;visible=false;});
window.CncMachine={update(data){const nextLive=data.live===true,nextTemp=nextLive&&Number.isFinite(data.temperature)?data.temperature:null,nextPwm=nextLive&&Number.isInteger(data.pwm)&&data.pwm>=0&&data.pwm<=255?data.pwm/255*100:0;if(live!==nextLive||temperature!==nextTemp||pwm!==nextPwm)dirty=true;live=nextLive;temperature=nextTemp;pwm=nextPwm;canvas.dataset.live=String(live);canvas.dataset.pwmRaw=String(nextPwm/100*255);canvas.dataset.rotating=String(live&&pwm>0&&!motion.matches);if(dirty||animate())request();}};
resize();
})();
