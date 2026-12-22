const opt=new URLSearchParams(location.search),oldView=opt.has('original'),legacy=oldView&&!opt.has('depth');
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {WalkController} from './walk/walk-controller.js';
const $=id=>document.getElementById(id);
async function start(){
 const prior=opt.has('prior');
 const geomUrl=(oldView||prior||opt.has('a'))?'../singer-04b/geometry.bin':'geometry.bin';
 const data=await new Response((await fetch(geomUrl)).body.pipeThrough(new DecompressionStream('gzip'))).json();
 if(!oldView&&!opt.has('a')){
  const cuts=await fetch(prior?'../singer-06g-gemini/delta.json':'delta.json').then(r=>r.json());
  for(const [key,ranges] of Object.entries(cuts))
   data.indices[key]=data.indices[key].filter((_,i)=>!ranges.some(([a,b])=>i>=a&&i<b));
 }
 const before=false;const first={rooms:data.rooms.filter(r=>!r.level)};
 const stage=$('stage'),canvas=$('view'),scene=new T.Scene(),render=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
 render.setPixelRatio(Math.min(1.7,devicePixelRatio));render.outputColorSpace=T.SRGBColorSpace;
 scene.background=new T.Color(0xf1eee6);
 render.shadowMap.enabled=true;render.shadowMap.type=T.PCFSoftShadowMap;
 const sky=new T.HemisphereLight(0xfffaf1,0xe6e1d8,1.93);
 const sun=new T.DirectionalLight(0xfff8ee,2.18);
 sun.position.set(29,27,-4);sun.target.position.set(12,0,9);sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:1,far:65});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(1536,1536);sun.shadow.normalBias=.046;sun.shadow.bias=-.00115;
 scene.add(sky,sun,sun.target);
 const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({opacity:.115}));ground.rotation.x=-Math.PI/2;ground.position.y=-1.26;ground.receiveShadow=true;scene.add(ground);

 const colors={ashlar:0xe0d5c2,plaster:0xe8dece,floor:0xc2b59f,stone:0xc3b49f,wood:0x264746,oak:0x634938,recess:0x916d50,trim:0xf5ebd6,joint:0xb8a991,arch:0x75624b,brick:0xb88470,tread:0x9caeac,edge:0x395456};
 const vertices=new T.Float32BufferAttribute(data.vertices.flatMap(([x,z,y])=>[x,y,z]),3);
 const levels=[new T.Group(),new T.Group(),new T.Group()],planes=[0,1].map(()=>new T.Plane(new T.Vector3(0,-1,0),100));
 render.localClippingEnabled=true;
 scene.add(...levels);
 for(const [key,indices] of Object.entries(data.indices)){
  let [n,part,m]=key.split('/'),cap=m.startsWith('cut');
  const g=new T.BufferGeometry();g.setAttribute('position',vertices);g.setIndex(indices);
  const geo=g.toNonIndexed();
  // ARCH-001. Local terminal, springing and rail only. Coordinates in inches.
  if(!before && n==='0' && part==='post'){
   let a=geo.attributes.position;
   for(let j=0;j<a.count;j++){
    const x=a.getX(j)/.0254,y=a.getZ(j)/.0254;
    if(x<818||x>834||y<416.99||y>=490)continue;
    const end=Math.abs(y-422)<.001;
    const t=end||y<421?410:y-7*Math.min(1,(490-y)/58);
    a.setZ(j,t*.0254);
   }
  }
  geo.computeVertexNormals();
  if(!oldView&&!opt.has('a')&&part==='wall'&&m==='ashlar'){
   const pos=geo.attributes.position,nrm=geo.attributes.normal;
   for(let j=0;j<pos.count;j+=3){
    const cx=(pos.getX(j)+pos.getX(j+1)+pos.getX(j+2))/3/.0254,cy=(pos.getY(j)+pos.getY(j+1)+pos.getY(j+2))/3/.0254,cz=(pos.getZ(j)+pos.getZ(j+1)+pos.getZ(j+2))/3/.0254;
    const nz=nrm.getZ(j),nx=nrm.getX(j);
    const eastSpandrel=nz<-.5&&cy>105&&((Math.abs(cz+32)<.1&&Math.abs(cx-526)<34)||(Math.abs(cz)<.1&&Math.abs(cx-764)<34));
    const southSpandrel=n==='1'&&nx>.5&&cy>110&&Math.abs(cx-896)<.1&&Math.abs(cz-162)<34;
    if(eastSpandrel||southSpandrel)for(let k=0;k<3;k++)nrm.setXYZ(j+k,-nrm.getX(j+k),-nrm.getY(j+k),-nrm.getZ(j+k));
   }
  }
  const mat=new T.MeshStandardMaterial({color:cap?(m==='cutbrick'?0x7d4236:0x344c50):(colors[m]??0xffffff),side:T.DoubleSide,flatShading:true,roughness:.94,clippingPlanes:cap||['stair','trace'].includes(part)?[]:[planes[n]],clipShadows:true});
  if(m==='glass'){mat.color.setHex(0xb7d2d6);mat.transparent=true;mat.opacity=.14;mat.depthWrite=false}
  const obj=new T.Mesh(geo,mat);obj.userData={part,cap,deckBrick:part==='deck'&&m==='brick'};obj.castShadow=!cap&&m!=="glass";obj.receiveShadow=true;
  levels[n==='0'?0:2].add(obj);
 }

const [roof,catalog,extra,bayPatch]=await Promise.all([
 fetch('../singer-05b/roof.json').then(r=>r.json()),
 fetch(oldView||opt.has('a')?'../singer-06/attic.json':prior?'../singer-06g-gemini/attic.json':'attic.json').then(r=>r.json()),
 fetch(oldView?'../singer-06/attic.bin':opt.has('a')?'../singer-06a/attic.bin':prior?'../singer-06g-gemini/attic.bin':'attic.bin').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()),
 (!oldView&&!prior&&!opt.has('a'))?fetch('bay_roof_patch.json').then(r=>r.json()):Promise.resolve(null)
]);
if(bayPatch){
 bayPatch.replace_trim_indices.forEach((idx,i)=>{if(roof.trim&&roof.trim[idx])roof.trim[idx]=bayPatch.trim[i]});
 bayPatch.replace_edge_indices.forEach((idx,i)=>{if(roof.edges&&roof.edges[idx])roof.edges[idx]=bayPatch.edges[i]});
 const fpList=roof.reviewFootprints||roof.uncutFootprints;
 if(fpList&&fpList[bayPatch.replace_footprint_index])fpList[bayPatch.replace_footprint_index]=bayPatch.footprint;
}
const V=([x,y,z])=>new T.Vector3(x,z,y),group=()=>{let g=new T.Group;scene.add(g);return g},sur=group(),edges=group(),zones=group(),detail=group(),westAxesG=group();
levels[2].position.y=data.dy;
const k1=roof.masonry[0],brick=[];
for(const g of levels)for(const obj of [...g.children]){
 obj.visible=!obj.userData.cap&&obj.userData.part!='trace';
 if(!obj.visible||obj.userData.part!='stack')continue;
 let a=obj.geometry.attributes.position,arr=[];
 for(let i=0;i<a.count;i+=3)if([i,i+1,i+2].every(j=>a.getX(j)>k1[0]-.001&&a.getX(j)<k1[2]+.001&&a.getZ(j)>k1[1]-.001&&a.getZ(j)<k1[3]+.001))arr.push(i,i+1,i+2);
 if(arr.length){let geo=new T.BufferGeometry;geo.setAttribute('position',a);geo.setIndex(arr);let m=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide,color:0xe32c58,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));g.add(m);brick.push(m)}
}
const palette=['#2c81b7','#6bbad4','#a6b0a1','#7e9990','#cb7442','#efb96b','#8393a8','#a6acc3','#677783','#b5ada4','#a88f85','#a4ab91','#958a80','#857469','#bf407e','#704ab8'];
let tags=[],mid=(vs)=>vs.reduce((s,v)=>s.add(v),new T.Vector3).divideScalar(vs.length);
function label(v,s,kind,cls=''){let el=document.createElement('span');el.textContent=s;if(cls)el.className=cls;$('labels').append(el);tags.push({el,v,kind})}
const blends=new Map();
for(let [i,f] of roof.faces.entries()){
 const vs=f.xyz.map(V),tri=T.ShapeUtils.triangulateShape(f.xyz.map(([x,y])=>new T.Vector2(x,y)),[]).flat();
 let geo=new T.BufferGeometry().setFromPoints(vs);geo.setIndex(tri);
 if(tri.length!==3*(vs.length-2))throw Error('Triangulation '+f.id);
 geo.setAttribute('uv',new T.Float32BufferAttribute(f.xyz.flatMap(([x,y])=>[x,y]),2));geo.computeVertexNormals();
 if(!before && /^[FR]/.test(f.id)){
  vs.forEach((v,j)=>{
   const key=Number(f.id.slice(1).split('.')[0])+':'+v.toArray().join('/');
   if(!blends.has(key))blends.set(key,[]);
   blends.get(key).push([geo.attributes.normal,j]);
  });
 }
 let obj=new T.Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.95,flatShading:before,polygonOffset:legacy,polygonOffsetFactor:1,polygonOffsetUnits:1}));
 obj.userData={id:f.id,color:palette[i]||({G:'#497b74',E:'#ca8741',W:'#9074ac',S:'#b35d65'}[f.id[0]])||'#0ba48b'};if(!catalog.replace.includes(f.id))sur.add(obj);
 if(!f.id.startsWith("F"))label(mid(vs),f.id,'roof')
}
for(const group of blends.values()){
 if(group.length<2)continue;
 const normal=new T.Vector3();
 for(const [a,i] of group)normal.add(new T.Vector3().fromBufferAttribute(a,i));
 normal.normalize();for(const [a,i] of group)a.setXYZ(i,normal.x,normal.y,normal.z);
}
const hideTrim=new Set(bayPatch?.hide_trim_indices||[]);for(let ti=0;ti<(roof.trim||[]).length;ti++){if(hideTrim.has(ti))continue;const t=roof.trim[ti];
 const g=new T.BufferGeometry().setFromPoints(t.map(V));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
 const lip=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.95}));lip.userData.color='#778380';sur.add(lip);
}
const parts={},mapColors=[0xa14f46,0xca8050,0xe5bd73,0xbbc79a,0x6ab5ab,0x277f84];
const tones={hood1_trim:colors.trim,hood2_trim:colors.trim,hood1_arch:colors.arch,hood2_arch:colors.arch,support:colors.trim,scroll:colors.arch,soffit:colors.trim,pot:0x53463f,wall:0xe0d5c2,dormer:0xe0d5c2,cheek:0xcebfaa,hood:0x839299,trim:0xf5ebd6,reveal:0xc2b59f,frame:0x4b514c,glass:0x96b6bb,dark:0x53463f,brick:0xb88470,cap:0xd19c81,step:0x96795a,floor:0xc8b79c,ceiling:0xebe2d3,rail:0x615040,bead:0xe5d6b7,sash:0x354845};
const family=(id)=>id.startsWith('map')?'map':({floor:'slab',ceiling:'slab',brick:'shafts',cap:'shafts',pot:'shafts',step:'step',rail:'step'}[id]||'gable');
const familyGroup=(id)=>parts[family(id)]??=group();
for(const [id,faces] of Object.entries(extra.mesh)){
 const isRoof=id.startsWith('roof:'),isMap=id.startsWith('map'),arr=[];
 for(const face of faces){
  for(let i=1;i<face.length-1;i++)for(const p of [face[0],face[i],face[i+1]])arr.push(p[0],p[2],p[1])
 }
 const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(arr,3));geom.computeVertexNormals();
 const mat=isMap?new T.MeshBasicMaterial({side:T.DoubleSide,color:mapColors[+id[3]]}):new T.MeshStandardMaterial({side:T.DoubleSide,color:id==='bay_cornice'?0xf5ebd6:(tones[id]??0x839299),roughness:id==='bay_cornice'?.90:.94,flatShading:id!=='bay_cornice'});
 if(id==='glass'){mat.transparent=true;mat.opacity=.47;mat.depthWrite=false}
 const obj=new T.Mesh(geom,mat);obj.receiveShadow=!isMap;obj.castShadow=!isMap&&id!=='glass';
 if(isRoof){
  const k=id.slice(5),i=roof.faces.findIndex(f=>f.id===k);
  obj.userData={id:k,color:i>=0?palette[i]:({G:'#497b74',E:'#ca8741',W:'#9074ac',S:'#b35d65'}[k[0]])||'#477868'};
  sur.add(obj);
  if(i<0)label(mid(faces.flat().map(V)),k,'roof')
 }else if(id==='soffit'){
   obj.userData={low:true,color:'#ece2cb'};sur.add(obj)
 }else if(['support','scroll'].includes(id)){
   obj.userData.part='porch';levels[0].add(obj)
 }else if(['hood1_trim','hood1_arch','bay_cornice'].includes(id)){
   obj.userData.part='ornament';levels[0].add(obj)
 }else if(['hood2_trim','hood2_arch'].includes(id)){
   obj.userData.part='ornament';levels[2].add(obj)
 }else familyGroup(id).add(obj)
}
const unitY=new T.Vector3(0,1,0),tmp=new T.Object3D();
for(const name of new Set(extra.bars.map(t=>t[0]))){
 const rows=extra.bars.filter(t=>t[0]===name);
 const inst=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,8),new T.MeshStandardMaterial({color:tones[name],roughness:.96}),rows.length);
 rows.forEach(([,a,b,r],i)=>{
  let A=V(a),B=V(b);tmp.position.lerpVectors(A,B,.5);
  tmp.scale.set(r,A.distanceTo(B),r);tmp.quaternion.setFromUnitVectors(unitY,B.sub(A).normalize());
  tmp.updateMatrix();inst.setMatrixAt(i,tmp.matrix)
 });
 inst.castShadow=name!=='sash';inst.receiveShadow=true;familyGroup(name).add(inst)
}
const lower=new Set(['R12','R13','R14']);
for(const o of sur.children)o.userData.low=o.userData.id?lower.has(o.userData.id)||/^[WSEG]/.test(o.userData.id):true;
const guide=new T.HemisphereLight(0xfffaf0,0xf4eddf,1.15);scene.add(guide);
const sections=[new T.Plane(new T.Vector3(0,0,-1),5.28),new T.Plane(new T.Vector3(-1,0,0),6.40)];
const pad=document.createElement('div');pad.className='legend';stage.append(pad);
pad.innerHTML=mapColors.map((c,i)=>'<span><b style="background:#'+c.toString(16).padStart(6,'0')+'"></b>'+['<1','1–1,5','1,5–1,8','1,8–2','2–2,2','≥2,2 м'][i]+'</span>').join('');

function stroke(g,points,color,dash=false,xray=false){
 let l=new T.Line(new T.BufferGeometry().setFromPoints(points),dash?new T.LineDashedMaterial({color,dashSize:.18,gapSize:.10,depthTest:!xray}):new T.LineBasicMaterial({color,depthTest:!xray}));
 l.computeLineDistances();l.renderOrder=xray?15:3;g.add(l);return l
}
function rod(g,a,b,r,color,xray=false){
 let m=new T.MeshBasicMaterial({color,depthTest:!xray});
 let l=new T.Mesh(new T.CylinderGeometry(r,r,a.distanceTo(b),10),m);
 l.position.copy(mid([a,b]));l.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());
 if(xray)l.renderOrder=16;g.add(l);return l
}

// Live 3D vertical axes overlay for West facade (Scheme A: 11.84910 / 14.28750 / 16.72590 m)
{
 const yFront=19.64; // clear of bay roof overhang (19.5834)
 rod(westAxesG,V([14.2875,yFront,0.0]),V([14.2875,yFront,13.65]),.022,0x0b7a4b,true);
 rod(westAxesG,V([11.8491,18.28,0.0]),V([11.8491,18.28,8.55]),.016,0x0057b8,true);
 rod(westAxesG,V([16.7259,18.28,0.0]),V([16.7259,18.28,8.55]),.016,0x0057b8,true);
 // Horizontal spacing tie bar at Z=8.15 m
 stroke(westAxesG,[V([11.8491,18.30,8.15]),V([16.7259,18.30,8.15])],0x0b7a4b,false,true);
 label(V([14.2875,yFront,13.68]),'X = 14,2875 м (0,0 мм)','axis','axis');
 label(V([13.0683,18.30,8.15]),'2438,4 мм (8′-0″)','axis','axis');
 label(V([15.5067,18.30,8.15]),'2438,4 мм (8′-0″)','axis','axis');
 label(V([11.8491,18.28,0.35]),'11,8491 м','axis','axisSide');
 label(V([16.7259,18.28,0.35]),'16,7259 м','axis','axisSide');
 westAxesG.visible=false;
}

// Trim the diagnostic edge strokes at the four external necks as well.
function segments(A,B){
 let intervals=[[0,1]];
 for(const {shaft:[x,y,u,v]} of catalog.stacks){
  let s=0,t=1;
  for(let [a,b,L,H] of [[A.x,B.x,x,u],[A.z,B.z,y,v]]){
   if(Math.abs(a-b)<1e-8){if(a<L||a>H)t=-1;continue}
   let p=(L-a)/(b-a),q=(H-a)/(b-a);s=Math.max(s,Math.min(p,q));t=Math.min(t,Math.max(p,q))
  }
  if(t>s)intervals=intervals.flatMap(([l,r])=>[[l,Math.min(r,s)],[Math.max(l,t),r]]).filter(([a,b])=>b>a+1e-7)
 }
 return intervals.map(xs=>xs.map(t=>A.clone().lerp(B,t)))
}
for(let e of roof.edges)for(const ends of segments(...e.ends.map(V)))stroke(edges,ends,({ridge:0x15353f,valley:0x00725e,fold:0xb22d36})[e.kind]||0x525354,e.kind=='valley');
let {B,C}=roof.nodes,b=V(B),c=V(C),bc=group();for(const [u,v] of segments(b,c))rod(bc,u,v,.045,0xffd600);
const at=t=>b.clone().lerp(c,t),a1=at((k1[1]-B[1])/(C[1]-B[1])),a2=at((k1[2]-B[0])/(C[0]-B[0]));
const cutMark=rod(detail,a1,a2,.036,0xe51a42,true);cutMark.renderOrder=18;
const ring=z=>[[k1[0],k1[1]],[k1[2],k1[1]],[k1[2],k1[3]],[k1[0],k1[3]],[k1[0],k1[1]]].map(([x,y])=>V([x,y,z]));
for(let z of [8.2296,B[2]])stroke(detail,ring(z),0xbd1242,true,true);
ring(8.2296).slice(0,4).forEach((p,i)=>stroke(detail,[p,ring(B[2])[i]],0xbd1242,true,true));
label(mid(ring(8.23)),'К1 · кладка','k');label(mid([a1,a2]).add(new T.Vector3(0,.35,0)),'393 мм в плане','k');
(roof.reviewFootprints||roof.uncutFootprints).forEach((v,i)=>{let p=v.map(([x,y])=>V([x,y,data.dy]));stroke(zones,[...p,p[0]],0xb32819,true,true);label(i?mid(p):p[3],['Галерея · G1/G2','Запад · W','Юг · S','Вход · E1/E2'][i],'zone')});

const cams={north:'Север',south:'Юг',east:'Восток',west:'Запад',sw:'ЮЗ',se:'ЮВ',nw:'СЗ',ne:'СВ',top:'Сверху',join:'Узел BC',k:'Кладка К1',jj:'J1 и J2',eg:'Щипец В',wg:'Щипец З'};
const dirs={north:[-1,0,0],south:[1,0,0],east:[0,0,-1],west:[0,0,1],sw:[1,.88,1],se:[1,.88,-1],nw:[-1,.88,1],ne:[-1,.88,-1],top:[0,1,0],join:[.24,1,.1],jj:[.28,1,.4],k:[.85,.56,-1],eg:[.17,.25,-1],wg:[-.18,.25,1]};
const close={
 post:['Стойка',[1,.16,.29],[20.96,2.4,10.75],5.4,4.6],
 entry:['Вход',[1,1.05,.44],[20.9,3.55,9.94],6.9,7],
 gallery:['Галерея',[-1,1.13,-1],[4.3,3.45,4.3],14.8,17],
 wb:['Эркер З',[-.53,.81,1],[14.2875,3.6,18.55],5,5],
 sb:['Эркер Ю',[1,.73,-.51],[23.25,3.6,4.1],5,5],
 sn:['Карниз Ю',[1,.15,.23],[22.75,8.85,8.74],3.7,4.6],
 nn:['Карниз С',[-1,.14,.25],[.08,8.95,16.58],3.7,4.6],
 ee:['Карниз В',[.35,.17,-1],[16.98,8.92,-.9],3.7,4.6],
 ww:['Карниз З',[.26,.14,1],[18.88,8.9,18.15],3.7,4.6]
};
for(const [id,[label,dir]] of Object.entries(close)){cams[id]=label;dirs[id]=dir}
const atticCams={
 loft:['Чердак',5,[1,1.56,1],[11.3,9,8.5],25,34],plan:['План',9,[0,1,0],[11.3,9,8.5],23,27],
 heat:['Высоты',10,[0,1,0],[11.3,9,8.5],24,28],stair:['Подъём',5,[.18,.38,1],[5.22,6.6,9.1],6.65,7.3],
 long:['Разрез X',11,[0,0,1],[11.3,7,5.28],18,27],cross:['Разрез Y',12,[1,0,0],[6.4,7,8.6],18,23],
 inside:['Вдоль конька',14,[0,0,1],[8.65,10.1844,5.73],0,0,[13.8,10.5,5.83]],
 hall:['На запад',14,[0,0,1],[14.12,10.1844,8.2],0,0,[13.83,10.6,17.8]],
 fromStair:['С площадки',14,[0,0,1],[7.49,10.1844,8.85],0,0,[10.6,9.97,7.8]],
 pots:['Оголовки',0,[.84,.47,1],[13.46,12.76,5.17],5.2,7.5],
 window:['Окна и щипцы',0,[-1,.16,-.22],[1.55,10.7,9.18],10.6,17.5],
 westG:['Западный щипец',0,[-.14,.13,1],[13.55,10.69,18.1],8.3,13.2],
 shaft:['Дымоходы',8,[.8,.63,1],[10.7,7,9],20,22],
 floorOnly:['Плита',6,[.65,1.55,1],[11.3,8.4,8.5],25,34],gableOnly:['Стены',7,[.92,.6,1],[11.3,10,8.5],22,33]
};
for(let [k,[name,m,d]] of Object.entries(atticCams)){cams[k]=name;dirs[k]=d}

// Dedicated first-person interior presets for affected West rooms (Dining Room L1 & Bedroom L2)
const roomCams={
 westIntL1:['Интерьер · 1 эт. (Dining Room + эркер)',[15.45,1.72,13.35],[14.85,1.72,18.16],68],
 westIntL2:['Интерьер · 2 эт. (Bedroom + 2-O112 / 2-O115)',[15.45,5.98,13.35],[14.95,6.05,18.16],68]
};
const orthoJoins=new Set(['westOrtho','westAxes']);

const joins={
 pedimentEast2O077:['Сандрик В · 2-O077 (унифицированный, крупно)',[0,.02,-1],[13.36,8.20,-.88],3.4,3.2],
 pedimentSouth2O129:['Сандрик Ю · 2-O129 (эталон, крупно)',[1,.02,0],[22.84,8.02,4.115],3.4,3.2],
 corniceWest:['Карниз З · западный эркер (крупно)',[-.52,.16,1],[14.2875,3.55,18.70],3.2,3.6],
 corniceSouth:['Карниз Ю · южный эркер (крупно)',[1,.16,-.52],[23.40,3.55,4.13],3.2,3.6],
 westOrtho:['Запад · строго ортографический фасад',[0,0,1],[14.2875,7.05,18.161],15.6,11.6],
 westAxes:['Запад · фасад с вертикальными осями',[0,0,1],[14.2875,7.05,18.161],15.6,11.6],
 west34:['Запад · фасад в перспективе 3/4',[-.44,.14,1],[14.2875,7.05,18.161],16.2,13.4],
 bayClose:['Запад · эркер крупным планом',[-.26,.14,1],[14.2875,2.45,18.70],4.7,5.8],
 westIntL1:['Интерьер · 1 эт. (Dining Room + эркер)',[0,0,1],[14.85,1.72,18.16],4,4],
 westIntL2:['Интерьер · 2 эт. (Bedroom + 2-O112)',[0,0,1],[14.95,6.05,18.16],4,4],
 w1Inside:['Запад · W-1 изнутри чердака',[.06,.02,-1],[14.2875,10.04,17.8816],2.35,2.7],

 w1Front:['Запад · новое окно W-1 (крупно)',[0,.02,1],[14.2875,10.08,18.161],3.4,3.4],
 w1ThreeQ:['Запад · новое окно W-1 (3/4)',[-.55,.12,1],[14.2875,10.15,18.161],4.2,4.4],
 w1Ensemble:['Запад · фронтон целиком',[0,.02,1],[14.2875,9.60,18.161],7.8,8.8],

 hoodEastG:['Сандрик В · 2-O077 (крупно)',[-.06,.04,-1],[13.36,8.02,-.88],3.9,3.6],
 hoodEastG34:['Сандрик В · 2-O077 (3/4)',[.55,.16,-1],[13.36,8.12,-.88],4.1,4.0],
 hoodSouthR:['Сандрик Ю · 2-O129 (крупно)',[1,.04,-.06],[22.84,7.96,4.115],3.9,3.6],
 hoodSouthR34:['Сандрик Ю · 2-O129 (3/4)',[1,.16,.52],[22.84,8.02,4.115],4.1,4.0],
 hoodEastCap:['Сандрик В · 2-O081 (карниз)',[.18,.08,-1],[19.41,6.92,-.08],3.6,3.8],
 hoodEastF1:['Сандрик В · 1-O008 (1 эт.)',[.18,.08,-1],[13.36,2.85,-.88],3.6,3.8],

 dnOwner:['DN · ракурс владельца',[-1,-.09,.03],[4.0,9.72,9.56],4.3,3.8],
 dnFront:['DN · фасад ровно',[-1,.04,0],[4.0,10.35,9.56],3.65,3.9],
 dnRight:['DN · правый стык R10',[-1,.26,.46],[4.0,9.82,9.72],2.75,3.7],
 dnTop:['DN · ендова сверху',[-.58,.82,0],[4.6,10.2,9.56],4.2,4.8],

 porchF:['Крыльцо · запад',[.015,.035,1],[4.318,2.77,18.1],4.6,4.6],
 porchS:['Крыльцо · опоры',[.72,-.16,1],[4.318,3.06,17.92],3.7,5.25],
 porchU:['Крыльцо · снизу',[-.88,-.45,1],[4.27,3.06,18],3.4,4.4],
 porchN:['Галерея · угол',[-1,-.28,-.85],[.29,3.79,.29],2,2.65],
 porchR:['Веранда · угол',[1,-.27,.63],[20.87,3.79,17.45],2,2.65],
 bigW:['Запад · вершина',[.28,.14,1],[14.2875,12.79,18.2],1.6,2.65],
 bigE:['Восток · вершина',[-.21,.08,-1],[13.36,12.79,-.85],1.6,2.65],
 bigN:['Север · вершина',[-1,.1,.25],[2.244,12.79,5.486],1.6,2.65],
 bigNW:['Северо-запад · вершина',[-1,.12,-.12],[-.042,12.79,13.2588],1.6,2.65],
 bigS:['Юг · вершина',[1,.16,.13],[22.8,12.79,4.2],1.6,2.65],
 smallN:['Ендова · север',[-1,.07,0],[3.61,10.43,9.293],3.85,4],
 smallW:['Запад · слуховое',[.25,.04,1],[3.17,10.56,16.28],2.65,3],
 smallE:['Восток · слуховое',[-.25,.12,-1],[5.75,10.56,2.35],3.7,4],
 smallS:['Юг · слуховое',[1,.15,.13],[18.28,10.3,9.439],3.4,3.6],
 potK:['К1 · оголовки',[-.12,.1,-1],[13.66,13.94,5.21],1.4,2],
 dnJoint:['Север · стык',[-1,.29,-.46],[3.6,9.78,9.18],2.65,3.8],
 dnSill:['Север · отлив',[-1,.38,-.16],[3.55,9.40,8.94],.98,1.56],
 dnSide:['Север · сбоку',[-1,.55,.49],[3.6,9.93,9.18],3.54,4.2],
 dsJoint:['Юг · стык',[1,.57,.45],[18.26,9.7,9.26],4.7,5.6],
 dnInside:['Север · внутри',[1,.04,.05],[3.73,10.06,9.29],1.85,2.4],
 swDetail:['ЮЗ · скат',[1,.57,.53],[18,9.58,13],7.8,13],
 westEdge:['Запад',[-.7,.74,.6],[12.35,10.8,17.74],7,9],
 eastEdge:['Восток',[.58,.76,-.28],[13.36,10.58,-.38],8,10],
 north1:['Север I',[-.45,.65,-1],[2.22,10.7,3.98],6,7],
 north2:['Север II',[-.7,.81,1],[.05,10.55,13.4],7.7,10],
 southEdge:['Юг',[.5,.72,-.9],[22.38,10.4,4.2],8,10],
 shallow:['Вдоль ската',[.68,.82,.31],[16.4,10.4,13],9,12],
 flare:['Выгиб',[.98,.16,.35],[22.42,8.85,8.2],3.7,6],
 dw:['Слуховые З',[-.1,.55,1],[5.6,10,16],6,9],
 de:['Слуховые В',[.3,.51,-1],[12.9,10,1],11,20],
 dn:['Слуховое С',[-1,.61,.09],[3,10.5,9.48],6.8,9],
 stacks:['Трубы',[.19,1,.6],[12,12,8.25],14,18]
};
const joint=$('joint');
for(let [id,[name,dir,point,h,w]] of Object.entries(joins)){
 close[id]=joins[id];cams[id]=name;dirs[id]=dir;
 joint.add(new Option(name,id));
}
joint.onchange=()=>{if(joint.value)preset(joint.value)};
const sheets={north:5,south:4,east:6,west:3},opts={color:false,lines:false,wire:false,ids:false,holes:false,axes:false},buttons={},stageImg=$('sheet');
let key='west34',mode=0,cam,ctl,width,height,span,spanX,walk,savedView=null;
const active=(e,v)=>{e.classList.toggle('on',v);e.setAttribute('aria-pressed',v)};
function updateCompass(activeCam){
 activeCam.updateMatrixWorld();
 const basis=activeCam.matrixWorld.elements;
 $('needle').style.transform='rotate('+Math.atan2(-basis[0],-basis[2])+'rad)';
}
function draw(){
 if(!cam||walk?.active)return;
 if(!legacy&&cam.isPerspectiveCamera){
  const d=cam.position.distanceTo(ctl.target);
  cam.near=d>19?Math.max(.05,Math.min(3,d-18)):Math.max(.018,Math.min(.25,d*.04));cam.updateProjectionMatrix()
 }
 render.render(scene,cam);
 updateCompass(cam);
 const pos=v=>{let q=v.clone().project(cam);return [(1+q.x)*width/2,(1-q.y)*height/2,q.z]};
 let used=[];tags.sort((a,b)=>Number(b.el.textContent.startsWith('J'))-Number(a.el.textContent.startsWith('J')));
 for(let {el,v,kind} of tags){
  let [x,y,z]=pos(v);
  if(key==='jj'&&kind==='roof'&&!['J1','J2','R01','R05','R04','R07'].includes(el.textContent)){el.hidden=true;continue}
  const vis=kind==='axis'?opts.axes:kind==='k'?detail.visible:kind==='zone'?zones.visible:opts.ids&&sur.visible;
  el.hidden=!vis||Math.abs(z)>1||x<0||x>width||y<0||y>height;
  if(!el.hidden){
   if(kind==='roof'&&used.some(([u,w])=>Math.abs(u-x)<40&&Math.abs(w-y)<22)){el.hidden=true;continue}
   used.push([x,y]);el.style.left=x+'px';el.style.top=y+'px'
  }
 }
 if(mode===4){let {origin:[u,v],ppm}=roof.sources[sheets[key]-1],s=height*cam.zoom/(cam.top-cam.bottom)/ppm,[x,y]=pos(new T.Vector3);
 Object.assign(stageImg.style,{width:1600*s+'px',left:x-u*s+'px',top:y-v*s+'px'})}
}
function resize(){
 width=stage.clientWidth;height=stage.clientHeight;let ar=width/height;
 render.setSize(width,height,false);
 if(walk)walk.resize(width,height);
 if(cam.isOrthographicCamera){let h=Math.max(span,spanX/ar)/2;Object.assign(cam,{top:h,bottom:-h,left:-h*ar,right:h*ar})}else cam.aspect=ar;
 cam.updateProjectionMatrix();if(!walk?.active)draw()
}
const peaks={north:'Север · +109 / +27 мм',south:'Юг · +22 мм',west:'Запад · единая ось X = 14,2875 м (Схема A)',east:'Восток · +979 мм, локально +14 мм'};
function update(){
 let diag=opts.color,focus=key==='k';
 levels.forEach(l=>{l.visible=[0,2,3,4,8,11,12,13,15].includes(mode);for(let o of l.children)if(o.userData.part)o.visible=!o.userData.cap&&o.userData.part!=='trace'&&(mode!==8||o.userData.part==='stack'||o.userData.deckBrick)});
 sur.visible=[0,1,3,4,11,12,13,14].includes(mode);ground.visible=[0,2,3,13].includes(mode);
 for(const o of sur.children)o.visible=mode!==13||o.userData.low;
 parts.slab.visible=![1,7,8].includes(mode);
 parts.shafts.visible=![1,6,7].includes(mode);
 parts.gable.visible=![1,6,8,9,10].includes(mode);
 parts.map.visible=mode===10;pad.hidden=mode!==10;
 parts.step.visible=![1,6,7,8].includes(mode);
 if(mode===15)for(const g of Object.values(parts))g.visible=false;
 guide.visible=mode===14||mode===5||Boolean(roomCams[key]);
 if(key==='stair'&&mode===5){parts.shafts.visible=parts.gable.visible=false}
 for(const s of parts.slab.children)s.material.clippingPlanes=key==='stair'&&mode===5?[new T.Plane(new T.Vector3(0,0,-1),9.38)]:[];render.clippingPlanes=[11,12].includes(mode)?[sections[mode-11]]:[];
 westAxesG.visible=Boolean(opts.axes);
 brick.forEach(m=>m.visible=diag||focus);
 edges.visible=mode!==13&&sur.visible&&(opts.lines||opts.wire);bc.visible=mode!==13&&sur.visible&&(diag||opts.lines);
 detail.visible=focus&&sur.visible&&mode!==1;zones.visible=opts.holes;
 for(let o of sur.children){
  let m=o.material;m.color.set(diag?o.userData.color:'#839299');m.wireframe=opts.wire;m.transparent=mode===3;m.opacity=m.transparent?.32:1;m.depthWrite=!m.transparent;m.needsUpdate=true;o.castShadow=!m.transparent;o.receiveShadow=false;
 }
 render.shadowMap.enabled=![4,9,10,11,12,14].includes(mode)&&!focus&&!roomCams[key];
 for(let id in opts)active($(id),opts[id]);
 $('mode').selectedIndex=mode;$('blend').hidden=mode!==4;stageImg.hidden=mode!==4;
 $('stamp').textContent=(oldView?'06':(opt.has('a')?'06A':prior?'06G-GEMINI':'06H-GEMINI'))+'   /   '+cams[key]+(mode===4?'   ·   HABS 0'+sheets[key]:focus?'   ·   проекция К1 на BC':key==='westAxes'?'   ·   Схема A':key==='join'||key==='jj'?'   ·   BC 1,5827 м   /   ΔX 927,1 мм':'   ·   визуальная приёмка');
 $('info').textContent=mode===4?'Вершина по горизонтали, модель минус лист. '+peaks[key]+'.':focus?'Красный отрезок 393 мм — перекрытие в плане. Показан предполагаемый вертикальный выход К1.':opts.holes?'Пунктиром показаны контуры контрольных зон на отметке второго этажа.':'Единая центральная ось западного фасада X = 14,2875 м (0,0 мм): вершина, W-Q, W-1, 2-O112 и эркер 1 эт. с кровлей W1–W5.';
 if(close[key]&&!opts.holes)$('info').textContent=({
  pedimentEast2O077:'ARCH-012 · Сандрик 2-O077 (восток): перенесён эталонный орнамент с центральным кольцом и fleur-de-lis (OWNER_APPROVED_DESIGN_MODIFICATION).',
  pedimentSouth2O129:'ARCH-012 · Сандрик 2-O129 (юг): эталонный орнамент с центральным кольцом и fleur-de-lis (сохранён без изменений).',
  corniceWest:'ARCH-011 · Карниз западного эркера (preview_r4: 478 треуг., подрезка W1/W5 −152,2 мм).',
  corniceSouth:'ARCH-011 · Карниз южного эркера (preview_r6: 370 треуг., S1–S5 без изменений).',
  westOrtho:'ARCH-007-R3 · Строго ортографический западный фасад (0% перспективы). Оси 11,8491 / 14,2875 / 16,7259 м, шаг 2438,4 мм.',
  westAxes:'ARCH-007-R3 · Строго ортографический фасад с вертикальными осями. Отклонение центральной оси 0,00 мм.',
  west34:'ARCH-007-R3 · Западный фасад в перспективе 3/4. Проверьте вертикаль эркер → 2-O112 → W-1 → W-Q → вершина.',
  bayClose:'ARCH-007-R3 · Эркер 1-го этажа, плита пола, симметричные щёки (254 мм) и кровля W1–W5 перенесены на −114,3 мм на ось 14,2875 м.',
  westIntL1:'ARCH-007-R3 · Интерьер столовой (1 эт.): эркер по оси 14,2875 м, простенок до перегородки 497..511″ равен 622,3 мм. Перегородка и камин не затронуты.',
  westIntL2:'ARCH-007-R3 · Интерьер спальни (2 эт.): окна 2-O112 (14,2875 м) и 2-O115 (16,7259 м), зазор до перегородки 749,3 мм. Перегородка не затронута.',
  post:'ARCH-001 · Пристенное завершение аркады.',
  entry:'ARCH-002 · Покрытие за зубчатым парапетом.',
  gallery:'Два пологих ската с общим ребром.',
  wb:'Западный эркер · W1–W5 на оси X = 14,2875 м (Схема A).',
  sb:'Южный эркер · S1–S5.'
 })[key]||'ARCH-003 · Профили востока и запада сняты с листов.';
 if(key==='stair'&&mode===5)$('info').textContent='Локальный разрез. На плане показаны 16 подъёмов. Высота у выхода 1,83 м.';else if(mode>=5)$('info').textContent=({5:'Открытое пространство чердака. Пять щипцов, семь слуховых конструкций.',6:'Отметка +8,5344 м. Вырезы под четыре массива кладки и лестницу.',7:'Реконструкция по листам 3–6.',8:'Пять каминов на каждом этаже, четыре продолжения кладки.',9:'Внутренний контур 294,84 м².',10:'Высота от пола до оболочки.',11:'Продольный срез · Y = 5,28 м.',12:'Поперечный срез · X = 6,40 м.',13:'Верхняя оболочка скрыта. Вспомогательные покрытия (в т. ч. кровля эркера W1–W5) показаны.',15:'Архитектура двух этажей с согласованным западным фасадом (Схема A) и принятыми ARCH-005.',14:'Уровень глаз 1,65 м. Поверните камеру для осмотра чердака.'})[mode];
 if(joins[key]&&!['westOrtho','westAxes','west34','bayClose','westIntL1','westIntL2'].includes(key))$('info').textContent=(/^w1/.test(key)?'ARCH-007 · ':/^hood/.test(key)?'ARCH-005 · ':/^porch/.test(key)?'ARCH-008 · ':/^big/.test(key)?'ARCH-009 · ':key==='potK'?'ARCH-010 · ':/^(dn|ds|small)/.test(key)?'ARCH-006 · ':'ARCH-004 · ')+cams[key]+'. Проверьте край при вращении и в каркасном режиме.';
 $('key').innerHTML=(diag?['R01','R02','R05','R06','J1','J2','BC','К1','Карнизы'].map((k,i)=>'<i style="background:'+([...palette.slice(0,2),...palette.slice(4,6),palette[14],palette[15],'#ffd600','#e32c58','#0ba48b'][i])+'"></i>'+k+'　').join(''):'')+(opts.lines?'<br>Коньки — тёмные, ендовы — пунктир, изломы — красные.':'')+(opts.axes?'<br><i style="background:#0b7a4b"></i>Центральная ось 14,2875 м　<i style="background:#0057b8"></i>Боковые оси 11,8491 / 16,7259 м':'');
 draw()
}
function preset(k,reset=true){
 if(walk?.active)walk.exit();
 if(reset&&atticCams[k]){mode=atticCams[k][1];for(let t in opts)opts[t]=false}
 else if(reset&&mode>=5)mode=0;
 if(reset&&mode===4&&!sheets[k])mode=0;
 if(reset&&['join','jj','k','eg','wg'].includes(k)){mode=k==='k'?3:1;Object.assign(opts,{color:true,lines:true,holes:false,ids:k==='jj',wire:false,axes:false})}
 joint.value=joins[k]?k:'';key=k;
 let ortho=!!sheets[k]||k==='top'||k==='join'||orthoJoins.has(k),target=new T.Vector3(11.45,mode===1?9:6,8.65);
 span=18;spanX=sheets[k]&&['north','south'].includes(k)?24:28;
 if(k==='top'){span=23;spanX=28}
 if(k==='join'||k==='jj'){target=mid([b,c]);span=k==='join'?8:11;spanX=12}
 if(k==='k'){target.set(13.55,12.47,5.3);span=5.1;spanX=6}
 if(k==='eg'||k==='wg'){target.set(k==='eg'?13.36:14.2875,10,k==='eg'?-1.39:18.68);span=11;spanX=13}
 if(!ortho&&cams[k].length===2){span=34;spanX=35}
 if(close[k]){
  if(reset){mode=0;for(let t in opts)opts[t]=false;if(k==='westAxes')opts.axes=true}
  const [,,pt,h,w]=close[k];target.set(...pt);span=h;spanX=w;
 }
 const spec=atticCams[k],eye=spec?.[6],rc=roomCams[k];
 if(spec){target.set(...(eye||spec[3]));span=spec[4];spanX=spec[5];ortho=['plan','heat','long','cross'].includes(k)}
 ctl?.dispose();cam=ortho?new T.OrthographicCamera(-1,1,1,-1,.01,200):new T.PerspectiveCamera(36,1,.05,300);
 if(['top','plan','heat'].includes(k))cam.up.set(0,0,-1);
 let dist=ortho?65:Math.max(span,spanX*stage.clientHeight/stage.clientWidth)*1.58;
 cam.position.copy(target).addScaledVector(new T.Vector3(...dirs[k]).normalize(),dist);
 if(eye){
  cam.position.set(...spec[3]);cam.fov=75;cam.near=.018;cam.updateProjectionMatrix();
  target.sub(cam.position).normalize().multiplyScalar(.055).add(cam.position)
 }else if(rc){
  cam.position.set(...rc[1]);target.set(...rc[2]);cam.fov=rc[3];cam.near=.02;cam.updateProjectionMatrix();
  target.sub(cam.position).normalize().multiplyScalar(.12).add(cam.position)
 }
 cam.lookAt(target);
 ctl=new OrbitControls(cam,canvas);ctl.target.copy(target);ctl.enableRotate=!sheets[k]&&!orthoJoins.has(k)&&!['top','plan','heat','long','cross'].includes(k);ctl.minDistance=(eye||rc)?.025:.5;ctl.maxDistance=200;ctl.minZoom=.35;ctl.maxZoom=16;ctl.update();
 ctl.addEventListener('change',draw);
 for(let id in buttons)active(buttons[id],id===key);
 if(mode===4)stageImg.src='../singer-03r/'+sheets[k]+'.png';
 resize();update()
}
function button(parent,id,name,fn){let e=document.createElement('button');e.textContent=name;e.id=id;e.onclick=fn;$(parent).append(e);return e}
for(let k of [...Object.keys(cams).slice(0,9),...Object.keys(atticCams),...Object.keys(cams).slice(9).filter(id=>!atticCams[id]&&!joins[id])])buttons[k]=button('cams',k,cams[k],()=>preset(k));
for(let [k,s] of Object.entries({axes:'Оси З',color:'Цвет',lines:'Рёбра',wire:'Каркас',ids:'Метки',holes:'Примыкания'}))button('toggles',k,s,()=>{opts[k]=!opts[k];update()});
$('mode').onchange=()=>{mode=$('mode').selectedIndex;if(mode>=5){for(let k in opts)opts[k]=false;preset(['loft','floorOnly','gableOnly','shaft','plan','heat','long','cross','sw','inside','sw'][mode-5],false)}else if(mode===4){for(let k in opts)opts[k]=false;preset(sheets[key]?key:'west',false)}else preset(key==='k'||atticCams[key]?'sw':key,false)};
$('alpha').oninput=e=>stageImg.style.opacity=e.target.value/100;
$('home').onclick=()=>preset(key,false);$('full').onclick=()=>{stage.classList.toggle('big');preset(key,false)};
for(let [id,f] of [['plus',1.22],['minus',1/1.22]])$(id).onclick=()=>{if(cam.isOrthographicCamera){cam.zoom=T.MathUtils.clamp(cam.zoom*f,.35,16);cam.updateProjectionMatrix()}else cam.position.sub(ctl.target).divideScalar(f).add(ctl.target);ctl.update();draw()};
stageImg.onerror=()=>{$('info').textContent='Лист HABS недоступен.'};
walk=new WalkController({
 canvas,
 collisionSources:{levels,parts,ground,sur},
 onRender:(walkCam)=>{render.render(scene,walkCam);updateCompass(walkCam)},
 onEnter:()=>{
  savedView={key,mode,opts:{...opts}};
  if(ctl)ctl.enabled=false;
  mode=0;for(let k in opts)opts[k]=false;
  update();
  guide.visible=true;
  $('labels').hidden=true;stageImg.hidden=true;
  $('walkBar').hidden=false;
  $('walkToggle').textContent='Обзор';active($('walkToggle'),true);
  $('stamp').textContent='WALK-07B   /   Прогулка от 1-го лица (свободный сенсорный обзор)';
  $('info').textContent='Прогулка (глаза 1,70 м): на ПК — WASD/стрелки, Shift, мышь, E (дверь); на смартфоне — левый джойстик (ходьба), палец по правой части экрана (свободный обзор), «Бег», чувствительность 25–200%.';
 },
 onExit:()=>{
  $('labels').hidden=false;
  $('walkBar').hidden=true;
  $('doorAction').hidden=true;
  $('walkToggle').textContent='Прогулка';active($('walkToggle'),false);
  if(savedView){
   const sv=savedView;savedView=null;
   mode=sv.mode;Object.assign(opts,sv.opts);
   preset(sv.key,false);
  }else if(ctl){ctl.enabled=true;draw()}
 },
 onStateChange:(st)=>{
  active($('spawnOut'),st.spawnId==='outside');
  active($('spawnHall'),st.spawnId==='hall');
  const da=$('doorAction');
  if(da){da.hidden=!(st.active&&st.doorInRange);da.textContent=st.doorOpen?'Закрыть (E)':'Открыть (E)'}
 }
});
$('walkToggle').onclick=()=>walk.toggle();
$('walkExit').onclick=()=>walk.exit();
$('spawnOut').onclick=()=>walk.setSpawn('outside');
$('spawnHall').onclick=()=>walk.setSpawn('hall');
$('doorAction').onclick=()=>walk.interact();
$('lookSens').oninput=(e)=>{const v=walk.touch.setSensitivityPct(e.target.value);$('lookSensVal').textContent=v+'%'};
window.__walk=walk;
new ResizeObserver(resize).observe(stage);preset('pedimentEast2O077');$('wait').hidden=true;
document.documentElement.dataset.ready='true';
}
start().catch(e=>{console.error(e);$('wait').textContent='Не удалось загрузить модель. Проверьте WebGL и доступ к сети.'});
