/* Device geometry adapted from the user-provided CNC_Smart_Cooling_Nhom14_Light.html.
 * Drawing only: no MQTT, thermal simulation, thresholds, commands or microphone. */
(function () {
'use strict';
// Lấy khung vẽ mô hình CNC và bộ vẽ 2D của trình duyệt.
const canvas=document.getElementById('machine-canvas'),ctx=canvas.getContext('2d',{alpha:false});
if(!ctx){canvas.replaceWith(document.createTextNode('Trình duyệt không hỗ trợ hình minh họa CNC.'));return;}
const cameraPresets={
 chip:{yaw:3.28,pitch:.17,zoom:2.50,target:[.43,2.55,-1.34]},
 fan:{yaw:1.16,pitch:.17,zoom:3.36,target:[1.17,1.79,.43]},
 machine:{yaw:.39,pitch:.32,zoom:9.8,target:[.12,1.43,.20]}
};
let selectedFocus='machine';
let {yaw,pitch,zoom,target}=cameraPresets.machine;
let W=900,H=500,dpr=1;
const fan={x:1.42,y:1.81,z:.37,halfDepth:.125,halfWidth:.455,radius:.365};
const fanPoint=(x,r,angle)=>v(x,fan.y+r*Math.cos(angle),fan.z+r*Math.sin(angle));
let temperature=null,pwm=0,live=false,clock=0,rotorAngle=0;
let boost=false, alarm=false, heatLevel=0, machiningTime=0, load=50;
let headOffset=[0,.30,.40];
const cutTrace=[];
let raf=0,lastDraw=0,dirty=true,visible=true;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const v=(x,y,z)=>[x,y,z],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],normalize=a=>mul(a,1/(Math.hypot(...a)||1)),lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));
let cam, right,up,forward,mesh=[],lines=[],glows=[],texts=[];
// Tính góc nhìn khi người dùng xoay hoặc thu/phóng máy.
function updateCamera(){cam=add(target,[zoom*Math.cos(pitch)*Math.sin(yaw),zoom*Math.sin(pitch),zoom*Math.cos(pitch)*Math.cos(yaw)]);forward=normalize(sub(target,cam));right=normalize(cross(forward,[0,1,0]));up=normalize(cross(right,forward));}
// Chiếu điểm mô hình 3D thành tọa độ trên màn hình.
function project(p){const d=sub(p,cam),depth=dot(d,forward),f=Math.min(W*.99,H*1.34);return {x:W/2+dot(d,right)*f/Math.max(depth,.25),y:H*.54-dot(d,up)*f/Math.max(depth,.25),d:depth,s:f/Math.max(depth,.25)}}
function face(points,color,stroke='#314c5b',alpha=1){mesh.push({points,color,stroke,alpha,depth:points.reduce((s,p)=>s+project(p).d,0)/points.length});}
// Dựng các khối thân, khung và bàn máy CNC.
function box(x,y,z,w,h,d,colors){let pts=[[x-w/2,y-h/2,z-d/2],[x+w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z-d/2],[x-w/2,y+h/2,z-d/2],[x-w/2,y-h/2,z+d/2],[x+w/2,y-h/2,z+d/2],[x+w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z+d/2]];const faces=[[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]];let shades=Array.isArray(colors)?colors:[colors,colors,colors,colors,colors,colors];faces.forEach((f,i)=>face(f.map(j=>pts[j]),shades[i],undefined,1));}
function line(a,b,color='#7dded7',width=1,alpha=1,dash=[]){lines.push({a,b,color,width,alpha,dash,depth:(project(a).d+project(b).d)/2})}
function polyLine(points,color,width=1,alpha=1){for(let i=0;i<points.length-1;i++)line(points[i],points[i+1],color,width,alpha)}
function arc(cx,cy,cz,rx,rz,start=0,end=Math.PI*2,color='#5ac2cf',width=1.5,alpha=1){let pts=[];for(let j=0;j<=50;j++){let a=start+(end-start)*j/50;pts.push(v(cx+rx*Math.cos(a),cy,cz+rz*Math.sin(a)))}polyLine(pts,color,width,alpha)}
function worldText(p,text,color='#d5eff2',fontSize=11){texts.push({p,text,color,fontSize})}
function glow(p,r,color,opacity=.35){if(!live)return;glows.push({p,r,color,opacity,depth:project(p).d})}
function lineDraw(obj){let a=project(obj.a),b=project(obj.b);if(a.d<0||b.d<0)return;ctx.save();ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=obj.color;ctx.globalAlpha=obj.alpha;ctx.lineWidth=obj.width;ctx.setLineDash(obj.dash);ctx.stroke();ctx.restore()}
function drawGlow(obj){let p=project(obj.p);if(p.d<=0)return;let r=Math.max(2,obj.r*p.s),gr=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,r);gr.addColorStop(0,obj.color);gr.addColorStop(1,'transparent');ctx.globalAlpha=obj.opacity;ctx.fillStyle=gr;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}
function pathParticle(points,t,color='#74f8e0',size=3.1){let q=t*(points.length-1),i=Math.min(points.length-2,Math.floor(q)),p=lerp(points[i],points[i+1],q-i);let at=project(p);if(at.d<=0)return;glow(p,.12,color,.55);ctx.beginPath();ctx.arc(at.x,at.y,Math.max(2,size*at.s/42),0,Math.PI*2);ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=12;ctx.fill();ctx.shadowBlur=0}
function heatTint(color, amount){
 const warm=alarm?[255,88,58]:[255,150,64];
 const channels=warm.map((end,i)=>Math.round(parseInt(color.slice(1+i*2,3+i*2),16)*(1-amount)+end*amount));
 return 'rgb('+channels.join(',')+')';
}
function cylinderY(x,y,z,r,h,n=14,colors=null){
 const base=colors||['#abbcc3','#e9f3f5','#a1b4bd','#7393a2','#eff6f6'];
 const spindle=x===.43 && z===.37 && h>=.025;
 const shades=spindle && heatLevel>0 ? base.map(color=>heatTint(color,Math.max(0,heatLevel-(Math.abs(y-1.75)/1.2))*.86)) : base;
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

function sleeve(points,r){
 const colors=['#17232c','#344652','#293a46','#16222b','#243440','#455b68'];
 for(let k=1;k<points.length;k++){
   const a=points[k-1],b=points[k],axis=normalize(sub(b,a));
   const side=normalize(cross(axis,Math.abs(axis[1])>.94?[1,0,0]:[0,1,0])),up=cross(axis,side);
   for(let i=0;i<6;i++){
     const angle=i*Math.PI/3,next=(i+1)*Math.PI/3;
     const offset=t=>add(mul(side,Math.cos(t)*r),mul(up,Math.sin(t)*r));
     face([add(a,offset(angle)),add(a,offset(next)),add(b,offset(next)),add(b,offset(angle))],colors[i],colors[i]);
   }
 }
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
 const headStart={m:mesh.length,l:lines.length,g:glows.length};
 // Z motor and its mounting plate move with the complete carriage.
 box(.405,2.59,-.12,1.08,.13,.74,silver);
 for(const x of [.08,.73])for(const z of [-.40,.16])bolt(x,2.68,z,.043);
 box(.43,2.955,-.12,.67,.59,.67,['#131e28','#26343f','#111b24','#303e49','#3d4d58','#141e26']);
 for(let i=-2;i<=2;i++)box(.43,2.955+i*.075,.224,.65,.018,.018,'#51616a');
 // Shaft, flexible coupling and a single coaxial lead screw.
 rod(v(.43,2.37,-.12),v(.43,2.68,-.12),.035,'#d2e0e4',10);
 cylinderY(.43,2.40,-.12,.087,.20,14,['#8b9ea8','#e0e9ec','#9aaeb9','#647a86','#f0f4f5']);
 for(let i=0;i<4;i++)arc(.43,2.33+i*.039,-.12,.089,.089,0,Math.PI*2,'#526d7c',1,.85);
 rod(v(.43,1.25,-.12),v(.43,2.29,-.12),.043,'#a7bcc6',10);
 const thread=[];
 for(let i=0;i<=180;i++){
   const t=i/180,a=t*Math.PI*2*19;
   thread.push(v(.43+.049*Math.cos(a),1.25+t*1.04,-.12+.049*Math.sin(a)));
 }
 polyLine(thread,'#4c6675',1,.86);
 box(.43,1.61,-.12,.22,.18,.20,['#8a6631','#c69a50','#805d2a','#ab803c','#dec078','#6c4d24']);

 // Carriage plate and Z-axis vertical slide.
 box(.39,1.87,-.36,1.21,1.55,.36,['#738c9a','#a5b7bf','#58717f','#94a9b3','#d0dcdf','#4b6470']);
 for(const xx of [.04,.77]){rod(v(xx,1.24,-.12),v(xx,2.45,-.12),.046,'#d2e0e4',8)}
 box(.40,1.78,-.08,1.08,.86,.22,['#849daa','#bdcbd1','#6d8995','#a1b4bd','#e0e9ea','#69818e']);
 for(const xx of [.02,.77])for(const yy of [1.43,2.04])bolt(xx,yy,.052,.040);
 // Spindle: accurate vertical metallic cylinder hanging in front of the Z carriage.
 for(let band=0;band<24;band++)cylinderY(.43,1.11+(band+.5)*1.12/24,.37,.355,1.12/24,18,['#95a9b2','#d8e5e8','#a8bbc3','#617988','#eff8f8']);
 cylinderY(.43,2.27,.37,.285,.075,18,['#6e8793','#d1dce0','#819da7','#516d79','#e8f1f2']);
 cylinderY(.43,1.09,.37,.295,.15,16,['#778e9a','#cad8dc','#8ba3af','#536d7d','#d8e5e6']);
 cylinderY(.43,.955,.37,.147,.19,12,['#36444d','#82939a','#475d6a','#1b2d39','#a6bdc5']);
 rod(v(.43,.86,.37),v(.43,.64,.37),.028,'#c6d8dc',10);
 // Spindle clamp collar, bolts, transparent hot area.
 box(.43,1.39,.39,.85,.24,.78,['#707f8b','#a7b6bf','#637b87','#8dabb7','#c5d5da','#4e6978']);
 for(const xx of [.035,.82])bolt(xx,1.532,.79,.040);
 if(heatLevel>0){
   const color=alarm?'#ff6145':'#ff9d53';
   glow(v(.46,1.61,.71),.57+heatLevel*.38,color,.24+heatLevel*.24);
   glow(v(.36,1.12,.43),.46,color,heatLevel*.18);
 }
 const headEnd={m:mesh.length,l:lines.length,g:glows.length};
 // Realistic substrate, clamps and wing screws on aluminum working surface.
 box(.35,.79,.83,1.95,.27,1.24,['#b98854','#d7b07e','#aa7948','#bb925b','#f0ca8d','#8a603e']);
 for(let i=0;i<8;i++)line(v(-.55+i*.235,.935,.26),v(-.59+i*.235,.935,1.42),'#f8d9a4',.65,.28);
 for(const [xx,zz] of [[-1.07,.28],[1.53,.29],[-1.10,1.47],[1.56,1.45]]){
   box(xx,.79,zz,.37,.10,.26,silver);rod(v(xx,.70,zz),v(xx,1.05,zz),.034,'#a5bec6',8);
   bolt(xx,1.07,zz,.08);rod(v(xx-.18,1.065,zz),v(xx+.18,1.065,zz),.027,'#d5e4e6',8);
 }
 const equipmentStart={m:mesh.length,l:lines.length,g:glows.length};
 // Small black DS18B20 contact probe pressed on the visible side of the spindle housing.
 box(.64,1.75,.065,.105,.31,.09,['#1a222b','#303b42','#141c26','#41505a','#72828a','#121b23']);
 box(.64,1.75,.009,.074,.23,.026,'#171f26');

 // Flexible leads connect the moving head to the fixed controller below.
 // The open intake faces +X. The motor supports are on the -X exhaust side, toward the spindle.
 const intakeX=fan.x+fan.halfDepth, exhaustX=fan.x-fan.halfDepth;
 // Metal L bracket bolted on the side of the spindle clamp. No freestanding fan pedestal.
 box(.99,1.34,.39,.79,.095,.20,silver);
 // Two vertical rails connect the housing corners to the spindle-clamp shelf.
 for(const z of [fan.z-.36,fan.z+.36]){
   box(fan.x-.145,1.79,z,.065,.84,.095,silver);
   box(1.04,1.40,z,.58,.08,.095,silver);
   for(const y of [fan.y-.36,fan.y+.36]){
     rod(v(fan.x-.205,y,z),v(fan.x-.09,y,z),.032,'#c6d5db',8);
   }
 }
 for(const xx of [.88,1.23])bolt(xx,1.40,.40,.044);
 // Open square housing with a circular bore through both faces.
 const rim=(x,a)=>fanPoint(x,fan.halfWidth/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),a);
 for(let j=0;j<40;j++){
   const a=j*Math.PI/20,b=(j+1)*Math.PI/20;
   const outerA=rim(intakeX,a),outerB=rim(intakeX,b);
   const innerA=fanPoint(intakeX,fan.radius,a),innerB=fanPoint(intakeX,fan.radius,b);
   const exitOuterA=rim(exhaustX,a),exitOuterB=rim(exhaustX,b);
   const exitInnerA=fanPoint(exhaustX,fan.radius,a),exitInnerB=fanPoint(exhaustX,fan.radius,b);
   face([outerA,outerB,innerB,innerA],'#26343e','#2b3944');
   face([exitOuterA,exitOuterB,exitInnerB,exitInnerA],'#19252e','#24313b');
   face([outerA,outerB,exitOuterB,exitOuterA],'#1a252e','#1a252e');
   face([innerA,innerB,exitInnerB,exitInnerA],'#3b4d59','#405460');
 }
 for(const y of [fan.y-.36,fan.y+.36])for(const z of [fan.z-.36,fan.z+.36]){
   rod(v(intakeX,y,z),v(intakeX+.018,y,z),.038,'#b9c5cb',8);
 }
 // The supports sit behind the rotor when viewed from the intake.
 for(let j=0;j<4;j++){
   const a=Math.PI/4+j*Math.PI/2;
   face([fanPoint(exhaustX-.008,.10,a-.21),fanPoint(exhaustX-.008,.39,a-.12),
     fanPoint(exhaustX-.008,.39,a+.12),fanPoint(exhaustX-.008,.10,a+.21)],'#344651','#263944');
 }
 rod(v(exhaustX-.02,fan.y,fan.z),v(fan.x+.044,fan.y,fan.z),.105,'#72858e',16);
 face(Array.from({length:20},(_,i)=>fanPoint(fan.x+.045,.105,i*Math.PI/10)),'#a7bbc4','#647b88');
 for(let j=0;j<7;j++){
   const a=rotorAngle+j*Math.PI*2/7;
   const profile=[[.097,-.26,.014],[.24,-.36,.045],[.331,-.17,.052],[.338,.30,-.018],[.21,.45,-.029],[.101,.43,-.013]];
   face(profile.map(([r,t,dx])=>fanPoint(fan.x+dx,r,a+t)),j%2?'#697e88':'#8fa5af','#3b505b');
 }
 const equipmentEnd={m:mesh.length,l:lines.length,g:glows.length};
 // ESP32 mounts on a fixed plate bolted to the back of the gantry beam.
 const bx=.43, by=2.55, bz=-1.34;

 // Low profile black backing/insulator sits flush against the stepper housing.
 // A small air-gap, four standoffs and corner screws make the attachment clear.
 box(bx,by,-1.28,.72,.58,.058,['#101820','#263540','#101820','#2b3b46','#3b4a53','#0c141b']);
 for(const xx of [bx-.260,bx+.260]) for(const yy of [by-.204,by+.204]){
   rod(v(xx,yy,-1.28),v(xx,yy,-1.391),.020,'#9aaeb8',8);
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
 const move=p=>add(p,headOffset);
 function moveParts(start,end){
   for(let i=start.m;i<end.m;i++){mesh[i].points=mesh[i].points.map(move);mesh[i].depth=mesh[i].points.reduce((s,p)=>s+project(p).d,0)/mesh[i].points.length;}
   for(let i=start.l;i<end.l;i++){lines[i].a=move(lines[i].a);lines[i].b=move(lines[i].b);lines[i].depth=(project(lines[i].a).d+project(lines[i].b).d)/2;}
   for(let i=start.g;i<end.g;i++)glows[i].p=move(glows[i].p);
 }
 moveParts(headStart,headEnd);
 moveParts(equipmentStart,equipmentEnd);


 // Short cable route stays immediately behind the moving Z carriage.
 const connector=v(bx+.27,by+.10,bz-.04);
 const anchor=v(.88,2.65,-1.32);
 sleeve([connector,v(.83,2.65,-1.40),anchor],.034);
 box(.85,2.65,-1.385,.045,.095,.105,['#27333b','#667782','#27333b','#667782','#88969e','#18212a']);
 const end=move(v(.68,2.40,-.47));
 const flex=[];
 for(let i=0;i<=32;i++){
   const t=i/32,bend=Math.sin(Math.PI*t);
   flex.push(v(anchor[0]+(end[0]-anchor[0])*t+.09*bend,
     anchor[1]+(end[1]-anchor[1])*t+.15*bend,
     anchor[2]+(end[2]-anchor[2])*t));
 }
 sleeve(flex,.043);
 for(let i=0;i<flex.length-1;i+=2){
   const point=flex[i];
   box(point[0],point[1],point[2],.052,.092,.11,['#17232c','#354552','#17232c','#354552','#596b76','#111b22']);
 }
 const junction=move(v(.85,2.28,-.18));
 sleeve([end,move(v(.78,2.36,-.35)),junction],.034);
 box(junction[0],junction[1],junction[2],.17,.13,.14,['#192630','#3c4c58','#192630','#3c4c58','#627581','#101b24']);
 sleeve([junction,move(v(.80,2.14,-.10)),move(v(.64,1.98,.045)),move(v(.64,1.93,.045))],.026);
 sleeve([junction,move(v(1.14,2.29,.01)),move(v(1.40,2.27,.05))],.032);
 for(const point of [move(v(.80,2.14,-.10)),move(v(1.14,2.29,.01))]){
   box(point[0],point[1],point[2],.075,.055,.075,'#72838d');
 }
 // Short colored tails only at the sensor connector.
 tracedCable([move(v(.64,1.93,.045)),move(v(.64,1.90,.045))],['#1b2933','#d95652','#eec54c']);
 for(let i=1;i<cutTrace.length;i++)line(cutTrace[i-1],cutTrace[i],'#77502e',2.3,.9);
 return [];
}

function seeHeat(){
 const heatProject=p=>project(add(p,headOffset));
 if(heatLevel<.02)return;
 const color=alarm?'#ff7657':'#ffaf72';
 for(let i=0;i<4;i++){
   const phase=(clock*.39+i*.21)%1;
   const height=1.89+phase*.93;
   const x=.19+i*.17;
   const a=heatProject(v(x,height,.80)), b=heatProject(v(x+.09,height+.19,.83)), c=heatProject(v(x-.035,height+.36,.84));
   const fade=Math.sin(Math.PI*phase);
   ctx.save();ctx.globalAlpha=heatLevel*(.12+fade*.55);
   ctx.strokeStyle=color;ctx.shadowColor=color;ctx.shadowBlur=7;ctx.lineWidth=1.15+i*.22;
   ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(b.x,b.y,c.x,c.y);ctx.stroke();ctx.restore();
 }
}
function seeAir(){
 if(!live||pwm<=0||selectedFocus==='chip')return;
 const power=pwm/100;
 const flowCount=boost?9:4;
 for(let i=0;i<flowCount;i++){
   const y=fan.y+(i/(flowCount-1)-.5)*.47, z=fan.z+((i%3)-1)*.11;
   const path=[v(fan.x+.53,y,z),v(fan.x+fan.halfDepth,y,z),v(fan.x-fan.halfDepth,y,z),
     v(1.01,y-.015,z+.08),v(.73,y-.06,z+.18)];
   const stroke=boost?'#73e3ff':'#4fc3e5';
   for(let j=0;j<path.length;j++)path[j]=add(path[j],headOffset);
   for(let j=1;j<path.length;j++)lineDraw({a:path[j-1],b:path[j],color:stroke,width:boost?2.0:1.05,alpha:boost?.35:.13*power,dash:[]});
   const phase=(clock*(boost?1.45:.49)+i*.19)%1;
   const tail=Math.max(0,phase-(boost?.26:.11));
   for(let segment=0;segment<12;segment++){
     const t=tail+(phase-tail)*segment/12, u=tail+(phase-tail)*(segment+1)/12;
     const sample=t=>{
       const index=Math.min(3,Math.floor(t*4));return lerp(path[index],path[index+1],t*4-index);
     };
     lineDraw({a:sample(t),b:sample(u),color:stroke,width:boost?2.6:1.4,alpha:(segment+1)/12*(boost?.97:.46*power),dash:[]});
   }
 }
 if(boost){
   for(const radius of [.272,.360]){
     const ring=Array.from({length:37},(_,i)=>{
       return add(fanPoint(fan.x+fan.halfDepth+.008,radius,i*Math.PI/18),headOffset);
     });
     for(let i=1;i<ring.length;i++)lineDraw({a:ring[i-1],b:ring[i],color:'#73e3ff',width:2.3,alpha:.65,dash:[]});
   }
 }
}
function drawDust(){
 if(!live||motion.matches||selectedFocus==='chip')return;
 const tip=add(v(.43,.64,.37),headOffset);
 for(let i=0;i<18;i++){
   const t=(machiningTime*1.4+i*.057)%1,a=i*2.399;
   const particle=project(add(tip,[(Math.cos(a)*t*.33),Math.sin(t*Math.PI)*.18-t*.04,Math.sin(a)*t*.29]));
   ctx.save();ctx.globalAlpha=(1-t)*.7;ctx.fillStyle=i%2?'#edc895':'#bc8c59';
   ctx.fillRect(particle.x,particle.y,1.5+(load/250),1.3);ctx.restore();
 }
}
function draw(){
 if(selectedFocus==='fan')target=add(cameraPresets.fan.target,headOffset);
 updateCamera();
 const bg=ctx.createLinearGradient(0,0,0,H);
 bg.addColorStop(0,'#243440'); bg.addColorStop(1,'#111b25');
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 const halo=ctx.createRadialGradient(W*.50,H*.58,0,W*.50,H*.58,Math.max(W*.49,H*.66));
 halo.addColorStop(0,'#698aa138');halo.addColorStop(1,'#698aa100');ctx.fillStyle=halo;ctx.fillRect(0,0,W,H);
 mesh=[];lines=[];glows=[];texts=[];material();const floor=lines.splice(0,48);floor.sort((a,b)=>b.depth-a.depth);for(const l of floor)lineDraw(l);
 mesh.sort((a,b)=>b.depth-a.depth);for(const f of mesh){const points=f.points.map(project);if(points.some(p=>p.d<.1))continue;ctx.save();ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let j=1;j<points.length;j++)ctx.lineTo(points[j].x,points[j].y);ctx.closePath();ctx.fillStyle=f.color;ctx.globalAlpha=f.alpha;ctx.fill();ctx.strokeStyle=f.stroke||'#2d5361';ctx.lineWidth=.65;ctx.globalAlpha=f.alpha*.64;ctx.stroke();ctx.restore();}
 lines.sort((a,b)=>b.depth-a.depth);for(const l of lines)lineDraw(l);glows.sort((a,b)=>b.depth-a.depth);for(const g of glows)drawGlow(g);
 seeHeat();seeAir();drawDust();canvas.dataset.drawn='true';canvas.dataset.rotorAngle=String(rotorAngle);
 canvas.dataset.yaw=String(yaw);canvas.dataset.pitch=String(pitch);canvas.dataset.zoom=String(zoom);
}
// Chỉ quay quạt khi dữ liệu sống, PWM dương và trang đang hiển thị.
function animate(){return live&&pwm>0&&visible&&!document.hidden&&!motion.matches;}
function request(){if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(frame);}
// Tốc độ quay minh họa theo PWM thực; không phải phép đo RPM.
function frame(now){raf=0;if(!visible||document.hidden)return;const active=animate();if(dirty||now-lastDraw>=40){const dt=lastDraw?Math.min(.1,(now-lastDraw)/1000):0;if(active){rotorAngle+=dt*(boost?4.8:1.35)*(pwm/100)*Math.PI*2;clock+=dt;
 machiningTime+=dt*(.25+Math.min(load,250)/190);
 headOffset=[Math.sin(machiningTime)*.65,.30,.45+Math.sin(machiningTime*2)*.25];
 const tip=add(v(.43,.64,.37),headOffset);
 cutTrace.push([tip[0],.944,tip[2]]);if(cutTrace.length>700)cutTrace.shift();}draw();lastDraw=now;dirty=false;}if(active)request();}
// Cập nhật kích thước canvas theo ô mô hình đang hiển thị.
function resize(){const r=canvas.getBoundingClientRect();W=r.width;H=r.height;dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);dirty=true;request();}
new ResizeObserver(resize).observe(canvas);
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible){dirty=true;lastDraw=0;request();}else{cancelAnimationFrame(raf);raf=0;}}).observe(canvas);
const previewRoot=document.getElementById('cnc-thermal-preview')||canvas.parentElement;
const focusButtons=previewRoot.querySelectorAll('[data-focus]');
const pointers=new Map();
let wheelArmed=false;
function setView(next){
 yaw=next.yaw % (2*Math.PI);
 pitch=Math.max(-1.25,Math.min(1.40,next.pitch));
 zoom=Math.max(2.25,Math.min(21,next.zoom));
 dirty=true;request();
}
function selectFocus(focus){
 selectedFocus=focus;
 target=cameraPresets[focus].target;
 for(const button of focusButtons)button.setAttribute('aria-pressed',String(button.dataset.focus===focus));
 setView(cameraPresets[focus]);
}
const cameraSteps={
 in:()=>setView({yaw,pitch,zoom:zoom/1.2}),
 out:()=>setView({yaw,pitch,zoom:zoom*1.2})
};
for(const button of focusButtons)button.addEventListener('click',()=>{
 selectFocus(button.dataset.focus);
});
for(const button of previewRoot.querySelectorAll('[data-view]'))button.addEventListener('click',()=>{
 cameraSteps[button.dataset.view]();
});
function pointerGap(){
 const [a,b]=pointers.values();
 return a&&b ? Math.hypot(a.x-b.x,a.y-b.y) : 0;
}
canvas.addEventListener('pointerdown',event=>{
 canvas.focus({preventScroll:true});
 if((event.pointerType==='mouse' && event.button!==0)||pointers.size>=2)return;
 pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
 canvas.setPointerCapture(event.pointerId);
 canvas.dataset.dragging='true';
 wheelArmed=true;
});
canvas.addEventListener('pointermove',event=>{
 const previous=pointers.get(event.pointerId);
 if(!previous)return;
 const oldGap=pointerGap();
 pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
 const newGap=pointerGap();
 if(pointers.size===2){
   if(oldGap>2&&newGap>2)setView({yaw,pitch,zoom:zoom*oldGap/newGap});
   return;
 }
 setView({yaw:yaw-(event.clientX-previous.x)*.009,pitch:pitch+(event.clientY-previous.y)*.007,zoom});
});
function releasePointer(event){
 if(!pointers.delete(event.pointerId))return;
 if(!pointers.size){canvas.dataset.dragging='false';}
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,releasePointer);
canvas.addEventListener('keydown',event=>{
 const views={
   ArrowLeft:{yaw:yaw-.15,pitch,zoom},ArrowRight:{yaw:yaw+.15,pitch,zoom},
   ArrowUp:{yaw,pitch:pitch+.09,zoom},ArrowDown:{yaw,pitch:pitch-.09,zoom}
 };
 if(event.key==='Home')selectFocus('machine');
 else if(event.key==='+'||event.key==='=')cameraSteps.in();
 else if(event.key==='-')cameraSteps.out();
 else if(Object.hasOwn(views,event.key))setView(views[event.key]);
 else return;
 event.preventDefault();
});
canvas.addEventListener('pointerleave',()=>{if(!pointers.size)wheelArmed=false;});
canvas.addEventListener('wheel',event=>{
 if(!wheelArmed&&!event.ctrlKey)return;
 event.preventDefault();
 const scale=event.deltaMode===1?16:event.deltaMode===2?H:1;
 const delta=Math.max(-120,Math.min(120,event.deltaY*scale));
 setView({yaw,pitch,zoom:zoom*Math.exp(delta*.0021)});
},{passive:false});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else{dirty=true;lastDraw=0;request();}});
motion.addEventListener('change',()=>{dirty=true;request();});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(raf);raf=0;visible=false;});
window.CncMachine={update({live:online,pwm:raw,temperature:reading,boosting,overheat,heat}){
 load=Number.isFinite(heat)?heat:0;
 const nextLive=online===true;
 const nextTemp=nextLive&&Number.isFinite(reading)?reading:null;
 const nextPwm=nextLive&&Number.isInteger(raw)&&raw>=0&&raw<=255?raw/255*100:0;
 const nextBoost=nextLive&&boosting===true&&raw===255;
 const nextAlarm=nextLive&&overheat===true;
 dirty=dirty||live!==nextLive||temperature!==nextTemp||pwm!==nextPwm||boost!==nextBoost||alarm!==nextAlarm;
 live=nextLive;temperature=nextTemp;pwm=nextPwm;boost=nextBoost;alarm=nextAlarm;
 heatLevel=temperature===null?0:temperature<50&&!alarm?Math.max(0,(temperature-47)/3)*.22:
   Math.min(1,.36+Math.max(0,temperature-50)*.064);
 canvas.dataset.live=String(live);
 canvas.dataset.pwmRaw=String(nextPwm/100*255);
 canvas.dataset.rotating=String(live&&pwm>0&&!motion.matches);
 canvas.dataset.boost=String(boost);
 canvas.dataset.heat=alarm?'alarm':temperature!==null&&temperature>=50?'warning':'normal';
 if(dirty||animate())request();
}};
resize();
})();
