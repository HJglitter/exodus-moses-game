import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {Sky} from 'three/addons/objects/Sky.js';
import {Water} from 'three/addons/objects/Water.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {SMAAPass} from 'three/addons/postprocessing/SMAAPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createMusic} from './music.js';

const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const lerpA=(a,b,t)=>{const d=((b-a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;return a+d*t};
const isTouch=matchMedia('(pointer:coarse)').matches||('ontouchstart' in window);
if(isTouch)document.body.classList.add('touch');
let rs=11;const rnd=()=>{rs=(rs*16807)%2147483647;return(rs-1)/2147483646};
const pick=a=>a[Math.floor(Math.random()*a.length)];
const layer=(id,on)=>$(id).classList.toggle('on',on);

/* ================= 배경음악 ================= */
const MUS=createMusic();
function paintMus(){for(const b of document.querySelectorAll('.musBtn'))b.textContent=MUS.on?'음악 켜짐 (M)':'음악 꺼짐 (M)'}
paintMus();
addEventListener('pointerdown',()=>MUS.start());addEventListener('keydown',()=>MUS.start());
for(const b of document.querySelectorAll('.musBtn'))b.addEventListener('click',e=>{e.stopPropagation();MUS.start();MUS.toggle();paintMus()});

/* ================= 품질 ================= */
let Q='high';
try{Q=localStorage.getItem('moses_q2')||Q}catch(_){}
function paintQ(){for(const b of document.querySelectorAll('#qual button'))b.classList.toggle('on',b.dataset.q===Q)}
paintQ();
for(const b of document.querySelectorAll('#qual button'))b.onclick=()=>{Q=b.dataset.q;try{localStorage.setItem('moses_q2',Q)}catch(_){}paintQ();applyQuality()};

/* ================= 렌더러 ================= */
const canvas=$('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.62;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(58,1,.08,3000);
camera.position.set(-70,4,-40);
const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
let gtao=null;
const bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.22,.5,.92);composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade=new ShaderPass({uniforms:{tDiffuse:{value:null},vig:{value:.9},warm:{value:.04}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform sampler2D tDiffuse;uniform float vig,warm;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);vec2 d=vUv-.5;float v=1.-dot(d,d)*vig;c.rgb*=clamp(v,0.,1.);c.r+=warm*.6;c.b-=warm*.5;float l=dot(c.rgb,vec3(.299,.587,.114));c.rgb=mix(vec3(l),c.rgb,1.08);c.rgb=(c.rgb-.5)*1.05+.5;gl_FragColor=vec4(clamp(c.rgb,0.,1.),c.a);}'});
composer.addPass(grade);
let smaa=null;
const perf={pr:Math.min(devicePixelRatio,2),max:1,acc:0,n:0,good:0,fps:60};
function maxPR(){return Q==='high'?Math.min(devicePixelRatio,2):Math.min(devicePixelRatio,1.5)}
function onResize(){const w=innerWidth,h=innerHeight;perf.max=maxPR();perf.pr=Math.min(perf.pr||1,perf.max);const pr=perf.pr;renderer.setPixelRatio(pr);renderer.setSize(w,h,false);composer.setPixelRatio(pr);composer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();if(gtao)gtao.setSize(w*pr,h*pr)}
addEventListener('resize',onResize);

/* ================= 하늘, 빛 ================= */
const sky=new Sky();sky.scale.setScalar(10000);scene.add(sky);
const su=sky.material.uniforms;su.turbidity.value=8;su.rayleigh.value=1.4;su.mieCoefficient.value=.006;su.mieDirectionalG.value=.86;
const sunDir=new THREE.Vector3();
const sun=new THREE.DirectionalLight(0xfff0dc,3.2);sun.castShadow=true;
const hemi=new THREE.HemisphereLight(0xbcd4ff,0x8a6a42,.35);scene.add(hemi);
scene.add(sun);scene.add(sun.target);
const pmrem=new THREE.PMREMGenerator(renderer);const envScene=new THREE.Scene();const envSky=new Sky();envSky.scale.setScalar(10000);envScene.add(envSky);
let envRT=null;
scene.fog=new THREE.FogExp2(0xe8d3ae,.0035);
const TIMES={
 day:{el:42,az:150,sun:0xfff1dc,si:3.2,fog:0xdccfb8,fd:.003,exp:.48,hs:.35,tb:5},
 dusk:{el:6,az:255,sun:0xffa060,si:2.4,fog:0xc98a62,fd:.004,exp:.75,hs:.22,tb:10},
 night:{el:-4,az:250,sun:0x8aa4ff,si:.35,fog:0x1a2238,fd:.006,exp:1.2,hs:.12,tb:4},
 morning:{el:16,az:100,sun:0xffe6c4,si:2.8,fog:0xe8d8bc,fd:.003,exp:.55,hs:.3,tb:5},
 harsh:{el:60,az:180,sun:0xffffff,si:3.6,fog:0xead8b8,fd:.0035,exp:.55,hs:.38,tb:9}};
let curTime='';
function setTime(k){if(curTime===k)return;curTime=k;const T=TIMES[k];
 const phi=THREE.MathUtils.degToRad(90-T.el),th=THREE.MathUtils.degToRad(T.az);sunDir.setFromSphericalCoords(1,phi,th);
 su.sunPosition.value.copy(sunDir);su.turbidity.value=T.tb;envSky.material.uniforms.sunPosition.value.copy(sunDir);envSky.material.uniforms.turbidity.value=T.tb;
 envSky.material.uniforms.rayleigh.value=su.rayleigh.value;envSky.material.uniforms.mieCoefficient.value=su.mieCoefficient.value;
 sun.color.setHex(T.sun);sun.intensity=T.si;hemi.intensity=T.hs;scene.fog.color.setHex(T.fog);scene.fog.density=T.fd;renderer.toneMappingExposure=T.exp;
 if(envRT)envRT.dispose();envRT=pmrem.fromScene(envScene,0,.1,1000);scene.environment=envRT.texture;
 if(water)water.material.uniforms.sunDirection.value.copy(sunDir).normalize(),water.material.uniforms.sunColor.value.setHex(T.sun);
 if(nightLights)nightLights.visible=k==='night'||k==='dusk';
}

/* ================= 에셋 로드 ================= */
const manager=new THREE.LoadingManager();
manager.onProgress=(u,l,t)=>{$('loadF').style.width=(l/t*100)+'%';$('loadT').textContent=`3D 세계를 불러오는 중... ${Math.round(l/t*100)}%`};
const tl=new THREE.TextureLoader(manager);
const TX={};
function tex(name,srgb,rep=1){const t=tl.load('tex/'+name);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.repeat.set(rep,rep);return t}
['sand_c','mud_c','stone_c','band_c','cloth_c','bark_c'].forEach(n=>TX[n]=tex(n+'.jpg',true));
['sand_n','mud_n','stone_n','cloth_n','bark_n'].forEach(n=>TX[n]=tex(n+'.jpg',false));
TX.water=tex('waternormals.jpg',false);TX.frond=tex('frond.png',true);TX.reed=tex('reed.png',true);
let XBOT=null,XLO=null;
{const gl=new GLTFLoader(manager);gl.load('models/xbot.json',g=>{XBOT=g},undefined,e=>fail('사람 모델 파일을 읽지 못했어요.'));gl.load('models/xbot_lo.json',g=>{XLO=g},undefined,()=>{})}
manager.onLoad=()=>{if(!XBOT)return;if(!XLO)XLO=XBOT;try{build();$('loadT').textContent='준비 완료';$('bStart').disabled=$('bSkip').disabled=false;startTitleCam()}catch(e){console.error(e);fail(e.message)}};
manager.onError=u=>console.warn('load error',u);
function fail(m){$('errT').textContent=m||'';layer('err',true)}

/* ================= 재질 ================= */
const M={};
function stdMat(o){return new THREE.MeshStandardMaterial(o)}
function makeMats(){
 M.sand=stdMat({map:TX.sand_c,normalMap:TX.sand_n,normalScale:new THREE.Vector2(.8,.8),roughness:1,color:0xffffff});
 M.mud=stdMat({map:TX.mud_c,normalMap:TX.mud_n,roughness:.95,color:0xf2e2cc});
 M.mudD=stdMat({map:TX.mud_c,normalMap:TX.mud_n,roughness:.95,color:0xc9b296});
 M.stone=stdMat({map:TX.stone_c,normalMap:TX.stone_n,roughness:.85,color:0xffffff});
 M.limewash=stdMat({map:TX.stone_c,normalMap:TX.stone_n,roughness:.8,color:0xfff8ee});
 M.band=stdMat({map:TX.band_c,roughness:.8});
 M.wood=stdMat({map:TX.bark_c,normalMap:TX.bark_n,color:0x9a7a58,roughness:.85});
 M.bark=stdMat({map:TX.bark_c,normalMap:TX.bark_n,roughness:.9});
 M.frond=stdMat({map:TX.frond,alphaTest:.45,side:THREE.DoubleSide,roughness:.75,color:0xd8e6c0});
 M.reed=stdMat({map:TX.reed,alphaTest:.4,side:THREE.DoubleSide,roughness:.8});
 M.wet=stdMat({map:TX.mud_c,normalMap:TX.mud_n,color:0x6a4a30,roughness:.28});
 M.brick=stdMat({map:TX.mud_c,normalMap:TX.mud_n,color:0xc0703f,roughness:.9});
 M.straw=stdMat({map:TX.bark_c,color:0xe8cf80,roughness:1});
 M.gold=stdMat({color:0xd8a640,metalness:.9,roughness:.32});
 M.dark=stdMat({color:0x1a120c,roughness:1});
 M.blue=stdMat({map:TX.stone_c,color:0x2f5fa8,roughness:.7});
 M.red=stdMat({map:TX.stone_c,color:0xa8442e,roughness:.7});
 M.pot=stdMat({color:0x9a5a34,roughness:.75});
 M.rock=stdMat({map:TX.stone_c,normalMap:TX.stone_n,color:0xb8a080,roughness:.95});
}
const clothCache={};
function cloth(c,sheen=.6){const k=c+'_'+sheen;return clothCache[k]||(clothCache[k]=new THREE.MeshPhysicalMaterial({map:TX.cloth_c,normalMap:TX.cloth_n,normalScale:new THREE.Vector2(.6,.6),color:c,roughness:.92,sheen,sheenRoughness:.7,sheenColor:new THREE.Color(c).multiplyScalar(.6),side:THREE.DoubleSide}))}
const skinCache={};
function skin(c){return skinCache[c]||(skinCache[c]=new THREE.MeshPhysicalMaterial({color:c,roughness:.5,sheen:.35,sheenColor:new THREE.Color(0xff9c78),sheenRoughness:.45,clearcoat:.08,clearcoatRoughness:.6}))}

/* ================= 충돌 ================= */
const colliders=[],occluders=[];
const B={x0:-56,x1:118,z0:-94,z1:92};
function resolve(p,r){for(const c of colliders){if(c.off)continue;const nx=clamp(p.x,c.x0,c.x1),nz=clamp(p.z,c.z0,c.z1);const dx=p.x-nx,dz=p.z-nz,d2=dx*dx+dz*dz;if(d2<r*r){if(d2>1e-8){const d=Math.sqrt(d2);p.x=nx+dx/d*r;p.z=nz+dz/d*r}else{const l=p.x-c.x0,rr=c.x1-p.x,t=p.z-c.z0,b=c.z1-p.z,m=Math.min(l,rr,t,b);if(m===l)p.x=c.x0-r;else if(m===rr)p.x=c.x1+r;else if(m===t)p.z=c.z0-r;else p.z=c.z1+r}}}p.x=clamp(p.x,B.x0,B.x1);p.z=clamp(p.z,B.z0,B.z1)}

/* ================= 지오메트리 도우미 ================= */
function boxUV(g,w,h,d,s){const uv=g.attributes.uv;const dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];for(let f=0;f<6;f++)for(let i=0;i<4;i++){const k=f*4+i;uv.setXY(k,uv.getX(k)*dims[f][0]/s,uv.getY(k)*dims[f][1]/s)}uv.needsUpdate=true;return g}
function box(w,h,d,mat,x,y,z,o={}){const g=boxUV(new THREE.BoxGeometry(w,h,d),w,h,d,o.s||3);if(o.taper){const p=g.attributes.position;for(let i=0;i<p.count;i++)if(p.getY(i)>0){p.setX(i,p.getX(i)*o.taper);p.setZ(i,p.getZ(i)*(o.taperZ||o.taper))}g.computeVertexNormals()}
 const m=new THREE.Mesh(g,mat);m.position.set(x,y+h/2,z);if(o.ry)m.rotation.y=o.ry;m.castShadow=o.shadow!==false;m.receiveShadow=true;scene.add(m);
 if(o.col!==false&&!o.ry){colliders.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2})}
 if(o.occ!==false&&w*h*d>6)occluders.push(m);return m}
function cyl(r1,r2,h,mat,x,y,z,o={}){const m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,o.seg||16,1,o.open||false),mat);m.position.set(x,y+h/2,z);m.castShadow=o.shadow!==false;m.receiveShadow=true;scene.add(m);if(o.col!==false){const r=Math.max(r1,r2)*.9;colliders.push({x0:x-r,x1:x+r,z0:z-r,z1:z+r})}return m}
const groundH=(x,z)=>{let h=0;if(x<-56){const t=clamp((-56-x)/6,0,1);h=-2.2*t*t*(3-2*t)}
 const ox=Math.max(0,x-122,B.x0-24-x),oz=Math.max(0,z-100,-102-z);const out=Math.hypot(ox,oz);
 if(out>0&&x>-56){const f=clamp(out/30,0,1);h+=f*(4+3*Math.sin(x*.05)*Math.cos(z*.04)+2*Math.sin(x*.11+z*.07))}return h};

/* ================= 월드 ================= */
let water=null,nightLights=null;const flags=[],smokes=[],dust=[];
function build(){
 makeMats();
 // 땅
 const gg=new THREE.PlaneGeometry(900,900,180,180);gg.rotateX(-Math.PI/2);const gp=gg.attributes.position;
 for(let i=0;i<gp.count;i++)gp.setY(i,groundH(gp.getX(i),gp.getZ(i)));gg.computeVertexNormals();
 const uv=gg.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*900/7,uv.getY(i)*900/7);
 const ground=new THREE.Mesh(gg,M.sand);ground.receiveShadow=true;ground.userData.keep=true;scene.add(ground);
 // 강
 const wg=new THREE.PlaneGeometry(120,900);
 water=new Water(wg,{textureWidth:Q==='high'?512:256,textureHeight:Q==='high'?512:256,waterNormals:TX.water,sunDirection:new THREE.Vector3(),sunColor:0xffffff,waterColor:0x1f4a5a,distortionScale:2.2,fog:true});
 water.rotation.x=-Math.PI/2;water.position.set(-118,-.45,0);scene.add(water);
 {const wob=water.onBeforeRender;let wf=0;water.onBeforeRender=function(...a){wf++;const near=camera.position.x<-30;if(wf%(near?2:5)===0)wob.apply(this,a)}}
 const bankMat=stdMat({map:TX.mud_c,normalMap:TX.mud_n,color:0x8a7050,roughness:.6});
 const bank=new THREE.Mesh(new THREE.PlaneGeometry(10,900),bankMat);bank.rotation.x=-Math.PI/2;bank.rotation.y=-.2;bank.position.set(-60,-1.0,0);bank.receiveShadow=true;scene.add(bank);
 // 갈대 (인스턴스)
 const rg=new THREE.PlaneGeometry(1.1,2.2);rg.translate(0,1.1,0);const RN=900;const reeds=new THREE.InstancedMesh(rg,M.reed,RN*2);const dm=new THREE.Object3D();let ri=0;
 for(let i=0;i<RN;i++){let z=-94+rnd()*188,x=-55-rnd()*7.5;if(i<160){z=-72+rnd()*22;x=-56-rnd()*10;if(Math.hypot(x+59.5,z+63)<2.2)x-=3}const s=.7+rnd()*.7;for(let k=0;k<2;k++){dm.position.set(x,groundH(x,z)-.1,z);dm.rotation.set(0,rnd()*Math.PI+k*Math.PI/2,0);dm.scale.set(s,s*(.8+rnd()*.5),s);dm.updateMatrix();reeds.setMatrixAt(ri++,dm.matrix)}}
 reeds.castShadow=true;scene.add(reeds);
 // 길
 const road=stdMat({map:TX.stone_c,normalMap:TX.stone_n,color:0xcab89a,roughness:.95});
 const flat=(w,d,mat,x,z,y=.015,s=4)=>{const g=new THREE.PlaneGeometry(w,d);const u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,u.getX(i)*w/s,u.getY(i)*d/s);const m=new THREE.Mesh(g,mat);m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);return m};
 flat(7,62,road,-20,29);flat(150,6,road,10,0);flat(36,6,road,101,0,.02);
 // 야자수
 const frondGeo=new THREE.PlaneGeometry(1.1,4.2,1,8);{const p=frondGeo.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i)+2.1;p.setY(i,0);p.setZ(i,y);p.setY(i,-Math.pow(y/4.2,2)*1.9)}frondGeo.computeVertexNormals()}
 const palm=(x,z,h=7+rnd()*4)=>{const g=new THREE.Group();const lean=(rnd()-.5)*1.6,lean2=(rnd()-.5)*1.6;
  const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(lean*.3,h*.35,lean2*.3),new THREE.Vector3(lean*.8,h*.7,lean2*.8),new THREE.Vector3(lean,h,lean2)]);
  const t=new THREE.Mesh(new THREE.TubeGeometry(curve,10,.2,8),M.bark);t.castShadow=true;g.add(t);
  const top=curve.getPoint(1);for(let i=0;i<13;i++){const f=new THREE.Mesh(frondGeo,M.frond);f.position.copy(top);f.rotation.y=i/13*Math.PI*2+rnd()*.3;f.rotateX(-.25+rnd()*.3);f.castShadow=true;g.add(f)}
  const nut=new THREE.Mesh(new THREE.SphereGeometry(.35,8,6),stdMat({color:0x6b4a20,roughness:.7}));nut.position.copy(top).y-=.3;g.add(nut);
  g.position.set(x,groundH(x,z),z);scene.add(g);colliders.push({x0:x-.35,x1:x+.35,z0:z-.35,z1:z+.35})};
 for(let z=-88;z<90;z+=7)palm(-50.5+rnd()*4,z+rnd()*3);
 [[-41,57],[0,57],[-46,10],[4,9],[77,10],[77,-12],[100,12],[106,-14],[-36,-60],[-46,-68],[-30,-8],[110,20],[96,-22]].forEach(p=>palm(p[0],p[1]));
 for(let i=0;i<14;i++){const x=-140-rnd()*80,z=-150+rnd()*300;palm(x,z,8+rnd()*4)}
 buildPalace(road);buildCity();buildSite();buildWalls();buildDesert();
 // 밤 조명 (등잔)
 nightLights=new THREE.Group();[[-27,62],[-13,62],[24,11],[44,36],[-43,-56.5]].forEach(([x,z])=>{const l=new THREE.PointLight(0xff9a40,6,14,2);l.position.set(x,2.4,z);nightLights.add(l);const f=new THREE.Mesh(new THREE.SphereGeometry(.12,8,6),new THREE.MeshBasicMaterial({color:0xffc070}));f.position.copy(l.position);nightLights.add(f)});scene.add(nightLights);nightLights.visible=false;
 // 먼지 입자
 const dg=new THREE.BufferGeometry();const DN=500;const dp=new Float32Array(DN*3);for(let i=0;i<DN;i++){dp[i*3]=(rnd()-.5)*60;dp[i*3+1]=rnd()*8;dp[i*3+2]=(rnd()-.5)*60}dg.setAttribute('position',new THREE.BufferAttribute(dp,3));
 const dtex=new THREE.CanvasTexture((()=>{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d');const gr=x.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'rgba(255,240,210,.9)');gr.addColorStop(1,'rgba(255,240,210,0)');x.fillStyle=gr;x.fillRect(0,0,32,32);return c})());
 const dpts=new THREE.Points(dg,new THREE.PointsMaterial({size:.12,map:dtex,transparent:true,opacity:.55,depthWrite:false}));scene.add(dpts);dust.push(dpts);
 // 목적지 표시
 beacon=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,7,32,1,true),new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{t:{value:0}},vertexShader:'varying float vy;void main(){vy=position.y/7.+.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float t;varying float vy;void main(){gl_FragColor=vec4(1.,.82,.35,(1.-vy)*(.45+.1*sin(t*3.)));}'}));
 beacon.position.y=3.5;scene.add(beacon);
 // 정적 물체 합치기
 {const skip=new Set([water,beacon,nightLights,sky,...flags,...smokes,...dust]);const r=mergeStatic(skip);if(/debug/.test(location.search))console.log('merged',r)}
 // 캐릭터 준비
 prepXbot();
 PL=makeChar(LOOK.moses,1,{hi:true,seed:7});player=PL.root;player.position.set(-20,0,59);player.rotation.y=Math.PI;scene.add(player);player.visible=false;
 buildNPCs();buildProActors();buildMapBase();
 setTime('day');applyQuality();onResize();setupInput();
 clock=new THREE.Clock();requestAnimationFrame(loop);
 if(/debug/.test(location.search))window.__d={THREE,cam,player,renderer,scene,npcs,G,PA,startMission,watchers,perf};
}
function buildPalace(road){
 // 본전
 box(44,11,16,M.limewash,-20,0,85,{s:4});box(46,1.4,17.5,M.stone,-20,11,85,{col:false,s:4});
 const bandG=new THREE.PlaneGeometry(44,2.4);const bu=bandG.attributes.uv;for(let i=0;i<bu.count;i++)bu.setX(i,bu.getX(i)*44/9);const bm=new THREE.Mesh(bandG,M.band);bm.position.set(-20,8.6,76.95);scene.add(bm);
 box(10,6,.4,M.dark,-20,0,76.9,{col:false,occ:false});
 // 탑문 (사다리꼴)
 for(const x of[-31,-9]){box(9,15,6,M.limewash,x,0,66,{taper:.82,taperZ:.75,s:4});box(8.3,1.2,5.2,M.stone,x,15,66,{col:false});
  const b2=new THREE.Mesh(new THREE.PlaneGeometry(7.6,2.2),M.band);b2.position.set(x,11.6,62.65);b2.rotation.x=-.06;scene.add(b2);
  const rel=new THREE.Mesh(new THREE.PlaneGeometry(5,6),stdMat({map:TX.band_c,color:0xd8c6a0,roughness:.85}));rel.position.set(x,5.2,62.82);rel.rotation.x=-.07;scene.add(rel)}
 box(8,1.6,6,M.stone,-20,12.6,66,{col:false});
 box(1,5,14,M.limewash,-35.5,0,71.5);box(1,5,14,M.limewash,-4.5,0,71.5);
 // 파피루스 기둥
 const prof=[];for(let i=0;i<=12;i++){const t=i/12;let r=.75+.18*Math.sin(t*Math.PI*.9)-(t>.85?.15:0);prof.push(new THREE.Vector2(r,t*8))}prof.push(new THREE.Vector2(1.25,8.6),new THREE.Vector2(1.1,9),new THREE.Vector2(0,9));
 const colG=new THREE.LatheGeometry(prof,20);const cu=colG.attributes.uv;for(let i=0;i<cu.count;i++)cu.setXY(i,cu.getX(i)*2,cu.getY(i)*3);
 for(const x of[-26,-22,-18,-14])for(const z of[72.5,76]){const c=new THREE.Mesh(colG,M.limewash);c.position.set(x,0,z);c.castShadow=c.receiveShadow=true;scene.add(c);colliders.push({x0:x-.8,x1:x+.8,z0:z-.8,z1:z+.8});const r1=new THREE.Mesh(new THREE.CylinderGeometry(.97,.97,.35,20),M.blue);r1.position.set(x,6.4,z);scene.add(r1);const r2=new THREE.Mesh(new THREE.CylinderGeometry(.97,.97,.2,20),M.red);r2.position.set(x,6.05,z);scene.add(r2)}
 box(14,.8,6,M.stone,-20,9,74.2,{col:false,occ:false});
 // 오벨리스크
 for(const x of[-40,0]){const o=box(1.6,14,1.6,M.stone,x,0,58,{taper:.6,s:2});const tp=new THREE.Mesh(new THREE.ConeGeometry(.7,1.3,4),M.gold);tp.position.set(x,14.6,58);tp.rotation.y=Math.PI/4;scene.add(tp);box(3,1,3,M.stone,x,0,58,{col:false})}
 // 깃대와 깃발
 for(const x of[-28.5,-11.5]){cyl(.12,.16,18,M.wood,x,0,62.6,{col:false});const fg=new THREE.PlaneGeometry(2.2,4.2,10,4);const f=new THREE.Mesh(fg,cloth(x<-20?0x2f5fa8:0xb5402c,.3));f.position.set(x+1.15,15.4,62.6);scene.add(f);flags.push(f)}
 // 스핑크스 대신 누워 있는 사자상 (단순 석상)
 for(const x of[-27,-13]){const g=new THREE.Group();const b=new THREE.Mesh(new THREE.CapsuleGeometry(.9,2.6,4,10),M.stone);b.rotation.x=Math.PI/2;b.position.y=1;g.add(b);const h=new THREE.Mesh(new THREE.SphereGeometry(.85,14,10),M.stone);h.position.set(0,1.9,1.9);g.add(h);const base=new THREE.Mesh(new THREE.BoxGeometry(2.4,.5,5),M.stone);base.position.y=.25;g.add(base);g.position.set(x,0,52);g.traverse(o=>{o.castShadow=o.receiveShadow=true});scene.add(g);colliders.push({x0:x-1.2,x1:x+1.2,z0:49.5,z1:54.5})}
 // 계단
 box(16,.3,3,M.stone,-20,0,63.4,{col:false,occ:false});
}
function buildCity(){
 const house=(x,z,w,d,h)=>{const mat=rnd()<.5?M.mud:M.mudD;box(w,h,d,mat,x,0,z,{s:3.5});box(w+.25,.45,d+.25,mat,x,h,z,{col:false,s:3.5});
  for(let i=0;i<Math.floor(w/1.3);i++){const b=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.7,6),M.wood);b.rotation.x=Math.PI/2;b.position.set(x-w/2+.6+i*1.3,h-.3,z+d/2+.2);b.castShadow=true;scene.add(b)}
  const dx=x+(rnd()-.5)*(w-2.4);box(1.3,2.2,.15,M.dark,dx,0,z+d/2+.02,{col:false,occ:false,shadow:false});box(1.7,.25,.35,M.wood,dx,2.2,z+d/2+.1,{col:false,occ:false});
  if(rnd()<.6)box(.8,.8,.12,M.dark,x-w/4,h-1.8,z+d/2+.02,{col:false,occ:false,shadow:false});
  if(rnd()<.5){const p=cyl(.3,.22,.7,M.pot,x+w/2+.5,0,z+d/2-.6,{col:false,seg:10})}
  if(rnd()<.35){box(3,.08,2,cloth(pick([0xb5402c,0xe0c890,0x2f5fa8]),.2),x,h+1.8,z-d/4,{col:false,occ:false});for(const a of[-1.3,1.3])cyl(.05,.05,1.8,M.wood,x+a,h,z-d/4+.8,{col:false})}};
 for(const gx of[8,20,32,44,56,68])for(const gz of[18,30,42,54]){if(gx===32&&gz===30)continue;house(gx+(rnd()-.5)*2,gz+(rnd()-.5)*2,6.5+rnd()*2,6.5+rnd()*2,3.6+rnd()*2.4)}
 [[-42,20],[-42,34],[-31,22],[-31,40],[-44,46],[-40,-62]].forEach(p=>house(p[0],p[1],6+rnd()*2,6+rnd()*2,3.4+rnd()*1.8));
 // 시장
 [[27,27,0xb5402c],[36,27,0x2f5fa8],[27,34,0xd9a441],[36,34,0x6e7a3a]].forEach(([x,z,c])=>{box(3,.9,1.6,M.wood,x,0,z,{s:1.5});box(3.6,.08,2.6,cloth(c,.3),x,2.45,z,{col:false,occ:false});for(const dx of[-1.6,1.6])cyl(.06,.06,2.45,M.wood,x+dx,0,z+1.1,{col:false});
  for(let i=0;i<5;i++){const f=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),stdMat({color:pick([0xb03020,0xe0a020,0x5d8a2a,0x6a3a8a]),roughness:.5}));f.position.set(x-1+i*.5,1.02,z+(rnd()-.5)*.6);f.castShadow=true;scene.add(f)}
  cyl(.35,.28,.6,M.pot,x-1.9,0,z-.6,{col:false,seg:10})});
}
function buildSite(){
 // 계단식 국고성
 for(let i=0;i<6;i++){const s=30-i*4.6;box(s,2.4,i===5?s*.55:s,i%2?M.stone:M.limewash,15,i*2.4,-65-(i===5?s*.22:0),{col:i===0,s:3})}
 const ramp=box(4,.6,16,M.mudD,15,0,-44,{col:false,occ:false});ramp.rotation.x=.32;ramp.position.y=2.6;colliders.push({x0:13,x1:17,z0:-50,z1:-40});
 // 비계
 for(const p of[[2,-48],[28,-48],[2,-82],[28,-82],[8,-49],[22,-49]])cyl(.1,.12,10,M.wood,p[0],0,p[1],{col:false});
 for(const z of[-48.5])for(const y of[3,6,9]){const b=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,26,6),M.wood);b.rotation.z=Math.PI/2;b.position.set(15,y,z);b.castShadow=true;scene.add(b)}
 // 벽돌 더미 (인스턴스)
 const bricks=[];const pile=(x,z,w,d,ly)=>{for(let l=0;l<ly;l++)for(let i=0;i<w;i++)for(let j=0;j<d;j++)bricks.push([x+(i-(w-1)/2)*.42+(l%2)*.08,.06+l*.13,z+(j-(d-1)/2)*.23,(rnd()-.5)*.08]);colliders.push({x0:x-w*.21-.1,x1:x+w*.21+.1,z0:z-d*.12-.1,z1:z+d*.12+.1})};
 [[32,-34,7,5,6],[36,-44,6,5,5],[54,-30,9,6,7],[54,-46,9,6,7],[-2,-60,7,4,4],[40,-66,7,5,5],[8,-38,6,4,3],[-14,-25,6,5,4],[26,-30,5,4,3],[-20,-40,6,4,5]].forEach(a=>pile(...a));
 const bg=new THREE.BoxGeometry(.4,.12,.21);const bu=bg.attributes.uv;for(let i=0;i<bu.count;i++)bu.setXY(i,bu.getX(i)*.3+rnd()*.7,bu.getY(i)*.15+rnd()*.8);
 const bim=new THREE.InstancedMesh(bg,M.brick,bricks.length);const dm=new THREE.Object3D();bricks.forEach((b,i)=>{dm.position.set(b[0],b[1],b[2]);dm.rotation.y=b[3];dm.updateMatrix();bim.setMatrixAt(i,dm.matrix)});bim.castShadow=bim.receiveShadow=true;scene.add(bim);
 // 말리는 벽돌 (바닥에 줄지어)
 const dry=new THREE.InstancedMesh(bg,stdMat({map:TX.mud_c,color:0xa8805a,roughness:.95}),360);let k=0;for(let i=0;i<24;i++)for(let j=0;j<15;j++){dm.position.set(-30+i*.5,.06,-30+j*.32);dm.rotation.y=0;dm.updateMatrix();dry.setMatrixAt(k++,dm.matrix)}dry.receiveShadow=true;scene.add(dry);
 // 진흙 구덩이
 const pit=new THREE.Mesh(new THREE.CircleGeometry(4.5,32),M.wet);pit.rotation.x=-Math.PI/2;pit.position.set(-12,.03,-45);pit.receiveShadow=true;scene.add(pit);
 const pit2=new THREE.Mesh(new THREE.RingGeometry(4.5,5.1,32),M.mudD);pit2.rotation.x=-Math.PI/2;pit2.position.set(-12,.05,-45);scene.add(pit2);
 // 가마
 for(const [x,z] of[[40,-16],[46,-19]]){const k=new THREE.Mesh(new THREE.CylinderGeometry(1.5,2.2,3.4,18,1),M.mudD);k.position.set(x,1.7,z);k.castShadow=k.receiveShadow=true;scene.add(k);colliders.push({x0:x-2,x1:x+2,z0:z-2,z1:z+2});occluders.push(k);
  box(1,1,.3,stdMat({color:0xff7a2a,emissive:0xff5a10,emissiveIntensity:2.2}),x,.2,z+2.0,{col:false,occ:false,shadow:false});const fl=new THREE.PointLight(0xff7020,4,8,2);fl.position.set(x,1,z+2.6);scene.add(fl);
  for(let i=0;i<7;i++){const s=new THREE.Mesh(new THREE.SphereGeometry(.6,8,6),new THREE.MeshStandardMaterial({color:0x8a8178,transparent:true,opacity:.35,depthWrite:false,roughness:1}));s.userData={x,z,t:i/7};scene.add(s);smokes.push(s)}}
 // 짚 더미
 for(const [x,z] of[[-6,-36],[-9,-32],[-4,-33]]){const c=cyl(0,1.7,2.1,M.straw,x,0,z,{seg:14})}
 // 우물
 cyl(1.3,1.35,.9,M.stone,-4,0,-14,{seg:20});const wtr=new THREE.Mesh(new THREE.CircleGeometry(1.05,20),stdMat({color:0x1a3040,roughness:.1}));wtr.rotation.x=-Math.PI/2;wtr.position.set(-4,.75,-14);scene.add(wtr);
 cyl(.08,.08,2.6,M.wood,-5.2,0,-14,{col:false});cyl(.08,.08,2.6,M.wood,-2.8,0,-14,{col:false});{const b=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,2.8,6),M.wood);b.rotation.z=Math.PI/2;b.position.set(-4,2.6,-14);scene.add(b)}
 for(let i=0;i<4;i++)cyl(.3,.22,.65,M.pot,-1.5+i*.7,0,-16.2,{col:false,seg:10});
 // 천막
 const tent=(x,z,c)=>{box(4.4,.06,3.2,cloth(c,.3),x,2.6,z,{col:false,occ:false});for(const dx of[-2,2])for(const dz of[-1.4,1.4])cyl(.06,.06,2.6,M.wood,x+dx,0,z+dz,{col:false})};tent(6,-30,0xe9dcc0);tent(-20,-18,0xb5402c);
 // 감독관의 은밀한 벽 뒤
 box(12,3.2,1,M.mudD,62,0,-31.5,{s:3});box(12,3.2,1,M.mudD,62,0,-44.5,{s:3});box(1,3.2,14,M.mudD,68.5,0,-38,{s:3});
 // 돌덩이
 for(const [x,z] of[[48,-60],[60,-70],[-24,-70],[30,-88]]){const r=new THREE.Mesh(new THREE.BoxGeometry(2.2,1.2,1.4),M.stone);r.position.set(x,.6,z);r.rotation.y=rnd()*3;r.castShadow=r.receiveShadow=true;scene.add(r);colliders.push({x0:x-1.2,x1:x+1.2,z0:z-1.2,z1:z+1.2})}
}
function buildWalls(){
 const wall=(len,z)=>{box(2.4,6,len,M.mudD,85,0,z,{s:3.5});for(let i=0;i<len/2;i++)box(2.4,.8,1,M.mudD,85,6,z-len/2+.5+i*2,{col:false,occ:false})};
 wall(89,-50.5);wall(87,48.5);
 box(5,9,4,M.mud,85,0,-7,{s:3.5});box(5,9,4,M.mud,85,0,7,{s:3.5});box(5,1.8,18,M.mudD,85,7.2,0,{col:false});
 G.gateBlock={x0:84,x1:86,z0:-5,z1:5};colliders.push(G.gateBlock);
}
function buildDesert(){
 for(const [x,z,s] of[[-200,-90,40],[-245,0,30],[-195,80,22]]){const p=new THREE.Mesh(new THREE.ConeGeometry(s,s*1.27,4),M.limewash);p.position.set(x,s*.63-1.5,z);p.rotation.y=Math.PI/4;p.castShadow=true;scene.add(p)}
 for(const [x,z] of[[95,-10],[104,8],[110,-6],[114,14]]){const r=new THREE.Mesh(new THREE.DodecahedronGeometry(1.3,1),M.rock);r.position.set(x,.5,z);r.scale.y=.7;r.castShadow=r.receiveShadow=true;scene.add(r);colliders.push({x0:x-1.1,x1:x+1.1,z0:z-1.1,z1:z+1.1})}
}

/* ================= 사람 모델 (Xbot + 옷) ================= */
let BIND={},ROBES={},BSCALE=1,BINV=new THREE.Matrix4();
function skinned(root){const a=[];root.traverse(x=>{if(x.isSkinnedMesh)a.push(x)});return a.sort((p,q)=>q.geometry.attributes.position.count-p.geometry.attributes.position.count)}
function prepModel(X){
 const surf=skinned(X.scene)[0];const sk=surf.skeleton;
 const pos=n=>{const i=sk.bones.findIndex(b=>b.name==='mixamorig'+n);if(i<0)return null;const m=new THREE.Matrix4().copy(sk.boneInverses[i]).invert();return new THREE.Vector3().setFromMatrixPosition(m)};
 BIND={};for(const n of['Hips','Spine','Spine1','Spine2','Neck','Head','LeftUpLeg','LeftLeg','LeftFoot','LeftArm','LeftShoulder'])BIND[n]=pos(n);BSCALE=BIND.Hips.y/1.04;for(const k in BIND)if(BIND[k])BIND[k].divideScalar(BSCALE);BINV=surf.bindMatrixInverse.clone();
 // 애니메이션 가볍게: 회전 + 엉덩이 위치만 남김 (크기·위치 트랙 제거 → CPU 절약, 체형 변형 가능)
 X.anims={};for(const a of X.animations){a.tracks=a.tracks.filter(t=>t.name.endsWith('.quaternion')||/Hips\.position$/.test(t.name));X.anims[a.name]=a}
 X.R={BIND,ROBES:{}};for(const t of['long','mid','kilt','dress'])X.R.ROBES[t]=robeGeo(t,sk);
}
function prepXbot(){prepModel(XBOT);if(XLO!==XBOT)prepModel(XLO)}
function robeGeo(type,sk){
 const b=BIND,hipsY=b.Hips.y,sp1=b.Spine1.y,sp2=b.Spine2.y,neck=b.Neck.y,knee=b.LeftLeg.y,foot=b.LeftFoot.y,legX=b.LeftUpLeg.x;
 let P;
 const u=.01;if(type==='kilt')P=[[knee+14*u,24,20],[hipsY-8*u,21,17],[hipsY+4*u,17.5,14],[hipsY+12*u,16.5,13]].map(r=>[r[0],r[1],r[2],0]);
 else{const bot=type==='mid'?knee-10*u:foot+4*u;P=[[bot,type==='dress'?30:27,24],[knee,22,18],[hipsY-8*u,20.5,16.5],[hipsY+6*u,17.5,14],[sp1,19,16,2.5],[sp2+4*u,21,16,3],[neck-6*u,21.5,14,2],[neck-1*u,12.5,11,1.5],[neck+3*u,9,9,1.5]]}
 P=P.map(r=>[r[0],r[1]*u,r[2]*u,(r[3]||0)*u]);
 const RAD=26,rows=[];for(let i=0;i<P.length-1;i++){const n=i<P.length-3?4:2;for(let k=0;k<n;k++){const t=k/n;rows.push([lerp(P[i][0],P[i+1][0],t),lerp(P[i][1],P[i+1][1],t),lerp(P[i][2],P[i+1][2],t),lerp(P[i][3],P[i+1][3],t)])}}rows.push(P[P.length-1]);
 const idx=n=>sk.bones.findIndex(x=>x.name==='mixamorig'+n);
 const I={h:idx('Hips'),s:idx('Spine'),s1:idx('Spine1'),s2:idx('Spine2'),n:idx('Neck'),L:idx('LeftUpLeg'),R:idx('RightUpLeg')};
 const chain=[[hipsY,I.h],[b.Spine.y,I.s],[sp1,I.s1],[sp2,I.s2],[neck,I.n]];
 const pos=[],uv=[],si=[],sw=[],ind=[];const H=rows[rows.length-1][0]-rows[0][0];
 rows.forEach((r,ri)=>{for(let j=0;j<=RAD;j++){const a=j/RAD*Math.PI*2;const lx=Math.sin(a)*r[1],x=b.Hips.x+lx,z=Math.cos(a)*r[2]+b.Hips.z-.016+r[3];const y=r[0];pos.push(x,y,z);uv.push(j/RAD*3,(y-rows[0][0])/H*4);
  let ws={};const add=(k,w)=>{ws[k]=(ws[k]||0)+w};
  if(y>=hipsY){for(let c=0;c<chain.length-1;c++){if(y<=chain[c+1][0]||c===chain.length-2){const t=clamp((y-chain[c][0])/(chain[c+1][0]-chain[c][0]),0,1);add(chain[c][1],1-t);add(chain[c+1][1],t);break}}}
  else{const side=lx/(r[1])*(b.LeftUpLeg.x>b.Hips.x?1:-1);const leg=Math.pow(clamp((hipsY-y)/(hipsY-knee),0,1.3),.9)*clamp((Math.abs(side)-.05)/.55,0,1)*(type==='kilt'?.75:.62);add(side>0?I.L:I.R,leg);add(I.h,1-leg)}
  const e=Object.entries(ws).sort((a,b)=>b[1]-a[1]).slice(0,4);let tot=e.reduce((s,v)=>s+v[1],0);while(e.length<4)e.push([0,0]);e.forEach(([k,w])=>{si.push(+k);sw.push(w/tot)})}});
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<RAD;j++){const a=i*(RAD+1)+j,c=a+RAD+1;ind.push(a,c,a+1,a+1,c,c+1)}
 {const v=new THREE.Vector3();for(let q=0;q<pos.length;q+=3){v.set(pos[q],pos[q+1],pos[q+2]).multiplyScalar(BSCALE).applyMatrix4(BINV);pos[q]=v.x;pos[q+1]=v.y;pos[q+2]=v.z}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sw,4));g.setIndex(ind);g.computeVertexNormals();return g}
function boneDir(bone){const c=bone.children.find(x=>x.isBone);return c?c.position.clone():new THREE.Vector3(0,10,0)}
function attachTube(bone,r0,r1,frac,mat,start=0){const d=boneDir(bone);const L=d.length();const g=new THREE.CylinderGeometry(r1,r0,L*(frac-start),14,1,true);g.translate(0,L*(frac+start)/2,0);const m=new THREE.Mesh(g,mat);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());m.castShadow=true;bone.add(m);return m}

/* ================= 캐릭터 개성 ================= */
const hashS=str=>{let h=2166136261;for(const c of String(str))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
function prng(seed){let a=seed>>>0||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function persona(o,seed){const r=prng(seed+1);const c=new THREE.Color(o.skin);const hsl={};c.getHSL(hsl);c.setHSL(hsl.h+(r()-.5)*.02,hsl.s*(.9+r()*.2),hsl.l*(.9+r()*.2));
 const old=o.beard&&new THREE.Color(o.beard).getHSL({}).l>.5;
 const bstyle=o.bstyle||(o.beard?(old?'long':pick2(r,['full','full','short','trim'])):null);
 return{skin:c.getHex(),height:.95+r()*.1,shoulder:o.shoulder||(o.fem?.94:.97+r()*.1),belly:o.belly||(o.fem?1:.96+r()*.12),head:.97+r()*.06,
  nose:(o.fem?.82:.95)+r()*.3,hook:o.fem?r()*.2:r()*.7,brow:o.brow||(o.fem?.32:.45+r()*.25),browTilt:o.browTilt!=null?o.browTilt:(r()-.5)*.35,
  browC:old?0xb8b0a0:(o.beard||0x15100c),iris:pick2(r,[0x3a2414,0x2a1a10,0x4a3018,0x3d3020,0x251810]),eyeY:7.4+r()*.5,eyeX:3.15+r()*.35,
  lips:o.fem?1.1:.85+r()*.25,bstyle,old,mouthW:.9+r()*.25}}
function pick2(r,a){return a[Math.floor(r()*a.length)]}
const FM={};
function faceMats(){if(FM.dark)return FM;FM.dark=new THREE.MeshStandardMaterial({color:0x080504,roughness:.35});
 FM.white=new THREE.MeshPhysicalMaterial({color:0xcfc4b6,roughness:.2,clearcoat:1,clearcoatRoughness:.05});FM.iris={};FM.hair={};FM.lip={};return FM}
const irisM=c=>FM.iris[c]||(FM.iris[c]=new THREE.MeshPhysicalMaterial({color:c,roughness:.25,clearcoat:1,clearcoatRoughness:.03}));
const hairM=c=>FM.hair[c]||(FM.hair[c]=new THREE.MeshStandardMaterial({color:c,roughness:.95,map:TX.cloth_c,side:THREE.DoubleSide}));
const lipM=(sk,fem)=>{const k=sk+'_'+fem;return FM.lip[k]||(FM.lip[k]=new THREE.MeshPhysicalMaterial({color:new THREE.Color(sk).lerp(new THREE.Color(fem?0x9a3a32:0x7a4030),fem?.5:.35).multiplyScalar(.82),roughness:.45,clearcoat:.4,clearcoatRoughness:.3}))};
function normGeo(g){g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);
 if(!g.attributes.normal)g.computeVertexNormals();if(!g.attributes.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));return g}
const _q=new THREE.Quaternion(),_e=new THREE.Euler(),_v=new THREE.Vector3(),_s=new THREE.Vector3(),_mx=new THREE.Matrix4();
function TG(g,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0){_mx.compose(_v.set(x,y,z),_q.setFromEuler(_e.set(rx,ry,rz)),_s.set(sx,sy,sz));g.applyMatrix4(_mx);return g}
function addFace(bones,o,P,sm){faceMats();const H=bones.Head;const parts=new Map();const put=(mat,g)=>{if(!parts.has(mat))parts.set(mat,[]);parts.get(mat).push(normGeo(g))};
 const S=(r,w=12,h=8,...a)=>new THREE.SphereGeometry(r,w,h,...a);const PI=Math.PI;
 const ey=P.eyeY,ez=12.35,ns=P.nose;
 for(const s of[-1,1]){const ex=s*P.eyeX;
  // 귀, 광대
  put(sm,TG(S(2.4,10,8),s*8.85,6.6,1.2,.42,1.25,.85,0,s*.25,0));
  // 눈 (흰자, 홍채, 동공, 눈꺼풀)
  put(FM.white,TG(S(1.5,16,12),ex,ey,ez));
  put(irisM(P.iris),TG(S(.86,14,8),ex,ey-.05,ez+1.18,1,1,.42));
  put(FM.dark,TG(S(.38,10,6),ex,ey,ez+1.47,1,1,.35));
  put(sm,TG(S(1.68,16,8,0,PI*2,0,PI*.47),ex,ey+.05,ez,1.06,1,1,-.18));
  put(sm,TG(S(1.64,16,6,0,PI*2,PI*.64,PI*.36),ex,ey,ez,1.05,1,1,.12));
  if(o.kohl){put(FM.dark,TG(new THREE.TorusGeometry(1,.11,5,22),ex,ey+.03,ez+1.14,1.45,.78,1,-.12));put(FM.dark,TG(new THREE.CapsuleGeometry(.12,1.3,3,6),ex+s*2.0,ey+.12,ez+.55,1,1,1,0,s*.5,s*(PI/2-.18)))}
  // 눈썹
  const t=P.browTilt;const crv=new THREE.QuadraticBezierCurve3(new THREE.Vector3(s*1.05,ey+2.0+t*.6,13.95),new THREE.Vector3(s*3.1,ey+2.75,13.75),new THREE.Vector3(s*5.4,ey+2.15-t*.4,12.65));
  const bg=new THREE.TubeGeometry(crv,14,P.brow,6,false);const pb=bg.attributes.position;for(let i=0;i<pb.count;i++)pb.setY(i,ey+(pb.getY(i)-ey)); put(hairM(P.browC),TG(bg,0,0,0,1,.75,1));
  // 콧볼
  put(sm,TG(S(.88*ns,10,8),s*1.15*ns,3.45-P.hook*.2,13.85,1,.78,1));
  if(o.ear)put(M.gold,TG(new THREE.TorusGeometry(.75,.2,6,14),s*9.1,3.7,1.4,1,1,1,0,PI/2,0));
 }
 // 이마 뼈와 턱
 put(sm,TG(new THREE.CapsuleGeometry(1.2,6.4,4,10),0,ey+2.3,12.75,1,1,.75,0,0,PI/2));
 put(sm,TG(S(2.6,12,8),0,-3.5,11.2,1.15,.85,.72));
 // 코
 put(sm,TG(new THREE.CapsuleGeometry(.72*ns,3.9*ns,4,10),0,6.1,13.85+.35*ns,1,1,1,-.36-P.hook*.12));
 put(sm,TG(S(1.12*ns,12,10),0,3.75-P.hook*.35,14.75+.35*ns+P.hook*.25,1,.92,1));
 // 입
 const lw=P.mouthW;
 put(lipM(P.skin,o.fem),TG(new THREE.CapsuleGeometry(.38*P.lips,2.5*lw,4,10),0,1.0,13.3,1,1,.75,0,0,PI/2));
 put(lipM(P.skin,o.fem),TG(new THREE.CapsuleGeometry(.47*P.lips,2.1*lw,4,10),0,.12,13.05,1,1,.78,0,0,PI/2));
 put(FM.dark,TG(new THREE.CapsuleGeometry(.09,3.1*lw,3,6),0,.58,13.42,1,1,1,0,0,PI/2));
 // 수염
 if(P.bstyle&&o.beard){const hm=hairM(o.beard);const st=P.bstyle;
  if(st!=='goatee'){const rr=st==='trim'?8.5:8.9,sc=st==='trim'?1.06:1.13;
   put(hm,TG(S(rr,26,12,-.35,3.84,PI*.6,PI*.4),0,1.2,4.4,1.04,st==='short'?.95:1.05,sc));
   for(const s of[-1,1])put(hm,TG(S(rr,8,6,PI/2+s*1.25-(s<0?.6:0),.6,PI*.33,PI*.3),0,1.2,4.4,1.05,1.05,sc*.97));
   if(st==='long'||st==='full')put(hm,TG(new THREE.ConeGeometry(st==='long'?4.2:3.2,st==='long'?10:5,14,1,true),0,st==='long'?-11:-8.4,9.6,1,1,.75,PI));}
  else put(hm,TG(S(3,12,8,0,PI*2,PI*.45,PI*.55),0,-2.2,11.6,1,1.4,.8));
  const mc=new THREE.QuadraticBezierCurve3(new THREE.Vector3(-2.7*lw,.55,13.05),new THREE.Vector3(0,1.75,14.2),new THREE.Vector3(2.7*lw,.55,13.05));put(hm,TG(new THREE.TubeGeometry(mc,12,.5,6,false),0,0,0,1,.8,1))}
 const face=new THREE.Group();face.name='face';
 for(const[mat,gs]of parts){const mesh=new THREE.Mesh(mergeGeometries(gs),mat);mesh.userData.noShadow=mat!==sm&&!(mat.color&&gs.length>2&&mat.side===THREE.DoubleSide);mesh.castShadow=false;face.add(mesh)}
 H.add(face)}
// 뼈마다 같은 재질의 장식을 하나로 합쳐 그리기 횟수 줄이기
function mergeKids(root){root.traverse(b=>{if(!b.isBone)return;const groups=new Map();for(const c of b.children){if(!c.isMesh||c.isSkinnedMesh||c.children.length||Array.isArray(c.material))continue;if(!groups.has(c.material))groups.set(c.material,[]);groups.get(c.material).push(c)}
 for(const[mat,a]of groups){if(a.length<2)continue;const gs=a.map(c=>{c.updateMatrix();const g=normGeo(c.geometry.clone());g.applyMatrix4(c.matrix);if(c.matrix.determinant()<0)flipTri(g);return g});const mm=new THREE.Mesh(mergeGeometries(gs),mat);mm.castShadow=a.some(c=>c.castShadow);for(const c of a)b.remove(c);b.add(mm)}})}
function flipTri(g){const p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv;for(const at of[p,n,u]){if(!at)continue;const k=at.itemSize;for(let i=0;i<at.count;i+=3)for(let j=0;j<k;j++){const a=at.array[(i+1)*k+j];at.array[(i+1)*k+j]=at.array[(i+2)*k+j];at.array[(i+2)*k+j]=a}}}
// 움직이지 않는 건물·소품을 구역별·재질별로 합치기 (그리기 2,000번 → 수십 번)
function mergeStatic(skip){scene.updateMatrixWorld(true);const cells=new Map();const rm=[];const bb=new THREE.Box3(),ctr=new THREE.Vector3();
 const walk=o=>{if(skip.has(o))return;if(o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&!o.userData.keep&&o.material&&!Array.isArray(o.material)&&!o.material.isShaderMaterial&&o.geometry.attributes.position){
   bb.setFromObject(o);bb.getCenter(ctr);const key=o.material.uuid+'|'+o.castShadow+'|'+o.receiveShadow+'|'+Math.floor(ctr.x/45)+','+Math.floor(ctr.z/45);
   if(!cells.has(key))cells.set(key,{mat:o.material,cs:o.castShadow,rs:o.receiveShadow,gs:[]});const g=normGeo(o.geometry.clone());g.applyMatrix4(o.matrixWorld);if(o.matrixWorld.determinant()<0)flipTri(g);cells.get(key).gs.push(g);rm.push(o);return}
  for(const c of o.children.slice())walk(c)};
 for(const c of scene.children.slice())walk(c);
 for(const o of rm)o.parent.remove(o);
 for(const c of cells.values()){const m=new THREE.Mesh(mergeGeometries(c.gs),c.mat);m.castShadow=c.cs;m.receiveShadow=c.rs;m.matrixAutoUpdate=false;m.updateMatrix();scene.add(m)}
 scene.traverse(o=>{if(!skip.has(o)&&o!==scene&&!o.isLight&&(o.isGroup||o.isInstancedMesh)){o.updateMatrix();o.matrixAutoUpdate=false}});
 return rm.length+'→'+cells.size}
const LOOK={
 moses:{beard:0x1e140c,bstyle:'trim',kohl:true,brow:.58,browTilt:.12,skin:0xb07a52,robe:'long',rc:0xf3ede0,sash:0xb8352a,collar:true,hat:'nemes',hc:0xf3ede0,stripe:0x2f5fa8,sleeve:.42},
 princess:{kohl:true,ear:true,skin:0xc48e62,robe:'dress',rc:0xffffff,sash:0xd8a640,collar:true,hat:'wig',band:true,sleeve:.3,fem:true},
 maid:{kohl:true,ear:true,skin:0xb98457,robe:'dress',rc:0xf0e6d2,sash:0x2d8a8a,hat:'wig',sleeve:.25,fem:true},
 guard:{skin:0x9c6640,robe:'kilt',rc:0xf1e8d6,sash:0xa8442e,hat:'nemes',hc:0xe8dcc0,stripe:0x2f5fa8,prop:'spear'},
 soldier:{skin:0x8e5a38,robe:'kilt',rc:0xece0c8,sash:0x8e1f1f,hat:'nemes',hc:0x9e2a22,stripe:0x1a1a1a,prop:'spear',vest:0x6a4a2a},
 overseer:{brow:.75,browTilt:-.25,shoulder:1.1,skin:0x9c6640,robe:'kilt',rc:0xe2d2a6,sash:0x6a2a18,hat:'wig',prop:'whip'},
 scribe:{kohl:true,belly:1.12,skin:0xa36c44,robe:'long',rc:0xf6efdc,sash:0x2f5fa8,hat:'wig',prop:'tablet',sleeve:.3},
 merchant:{belly:1.22,beard:0x1a120c,bstyle:'goatee',skin:0xa36c44,robe:'long',rc:0x2f6f73,sash:0xd8a640,hat:'wig',sleeve:.6},
 lady:{kohl:true,ear:true,skin:0xc48e62,robe:'dress',rc:0xe9dcc0,sash:0xb5402c,hat:'wig',band:true,sleeve:.25,fem:true},
 heb:(i,ex={})=>({skin:[0x9a6a44,0x8c5e3a,0xa37350][i%3],robe:'mid',rc:[0x8b6b45,0x7d5a3a,0x6e5a3f,0x8a7650,0x5e4a36][i%5],sash:0x4a3220,hat:'cloth',hc:[0xcbb68a,0xb9a272,0xd4c49c,0x9c8a6a][i%4],beard:0x2a1d12,sleeve:.75,...ex}),
 hebw:(i,ex={})=>({skin:0xa37350,robe:'long',rc:[0x6b4f8a,0x7d5a3a,0x5e6b3a,0x8a3a2a][i%4],sash:0x3d2f55,hat:'scarf',hc:[0x8a3a2a,0xcbb68a,0x3d5a6b,0xd8c8a8][i%4],sleeve:.9,fem:true,...ex})
};
const stripeTex={};
function stripes(a,b){const k=a+'_'+b;if(stripeTex[k])return stripeTex[k];const c=document.createElement('canvas');c.width=64;c.height=256;const x=c.getContext('2d');x.fillStyle='#'+new THREE.Color(a).getHexString();x.fillRect(0,0,64,256);x.fillStyle='#'+new THREE.Color(b).getHexString();for(let i=0;i<256;i+=24)x.fillRect(0,i,64,9);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;return stripeTex[k]=t}
function makeChar(o,scale=1,opt={}){
 const X=opt.hi?XBOT:XLO,ROBES=X.R.ROBES,BIND=X.R.BIND;const P=persona(o,opt.seed||0);
 const root=new THREE.Group();const m=SkeletonUtils.clone(X.scene);root.add(m);
 const bones={};m.traverse(x=>{if(x.isBone)bones[x.name.replace('mixamorig','')]=x});
 const [surf,joints]=skinned(m);
 const sm=skin(P.skin);surf.material=sm;joints.material=sm;surf.castShadow=joints.castShadow=true;surf.receiveShadow=true;
 const rc=cloth(o.rc,o.robe==='kilt'?.4:.7);
 const robe=new THREE.SkinnedMesh(ROBES[o.robe],rc);robe.castShadow=robe.receiveShadow=true;robe.frustumCulled=false;surf.parent.add(robe);robe.position.copy(surf.position);robe.quaternion.copy(surf.quaternion);robe.scale.copy(surf.scale);robe.bind(surf.skeleton,surf.bindMatrix);
 surf.frustumCulled=joints.frustumCulled=false;
 // 허리띠
 const belt=new THREE.Mesh(new THREE.TorusGeometry(1,.09,6,24),cloth(o.sash,.3));belt.rotation.x=Math.PI/2;belt.scale.set(17.5,13.2,1);belt.position.set(0,6,BIND.Hips.z*.2-BIND.Hips.z);bones.Hips.add(belt);
 if(o.robe==='kilt'){belt.scale.set(17,13.6,1);belt.position.y=10}
 // 소매
 if(o.sleeve){for(const s of['Left','Right']){attachTube(bones[s+'Arm'],6.6,6.2,1,rc,-.08);if(o.sleeve>.5)attachTube(bones[s+'ForeArm'],5.6,6.8,o.sleeve,rc)}
  for(const s of['Left','Right']){const sh=new THREE.Mesh(new THREE.SphereGeometry(8.5,12,8),rc);sh.scale.set(1,.85,1);bones[s+'Arm'].add(sh)}}
 if(o.vest){const v=new THREE.Mesh(new THREE.CylinderGeometry(15,14,26,16,1,true),cloth(o.vest,.2));v.scale.z=.78;v.position.set(0,13,2);bones.Spine1.add(v)}
 if(o.collar){const c=new THREE.Mesh(new THREE.TorusGeometry(10,2.6,8,24,Math.PI*1.3),M.gold);c.rotation.set(Math.PI/2+.25,0,-Math.PI*.65+Math.PI);c.position.set(0,2,3);c.scale.set(1.1,.9,1);bones.Neck.add(c)}
 // 머리
 const H=bones.Head,hc=new THREE.Vector3(0,10.4,2);
 if(o.hat==='nemes'){const mat=new THREE.MeshPhysicalMaterial({map:stripes(o.hc,o.stripe),roughness:.85,sheen:.4,sheenColor:new THREE.Color(o.hc),side:THREE.DoubleSide});
  const cap=new THREE.Mesh(new THREE.SphereGeometry(11.8,20,12,0,Math.PI*2,0,Math.PI*.5),mat);cap.position.copy(hc).add(new THREE.Vector3(0,.5,-1));cap.scale.set(1.08,1,1.05);H.add(cap);
  const back=new THREE.Mesh(new THREE.CylinderGeometry(12.5,15,16,16,1,true,Math.PI*.5,Math.PI),mat);back.position.set(0,1.5,1);H.add(back);
  for(const s of[-1,1]){const lap=new THREE.Mesh(new THREE.BoxGeometry(5,16,1.6),mat);lap.position.set(s*11.5,-1,6);lap.rotation.z=s*.12;H.add(lap)}
  const band=new THREE.Mesh(new THREE.TorusGeometry(11.9,.8,6,28),M.gold);band.rotation.x=Math.PI/2;band.position.copy(hc).add(new THREE.Vector3(0,1,-.6));H.add(band)}
 else if(o.hat==='wig'){const mat=stdMat({color:0x120c08,roughness:.6,map:TX.cloth_c});const cap=new THREE.Mesh(new THREE.SphereGeometry(11.6,20,12,0,Math.PI*2,0,Math.PI*.52),mat);cap.position.copy(hc).add(new THREE.Vector3(0,.4,-.8));H.add(cap);
  const bob=new THREE.Mesh(new THREE.CylinderGeometry(11.8,13,13,20,1,true,Math.PI*.31,Math.PI*1.38),mat);bob.position.set(0,3,1.2);H.add(bob);
  if(o.band){const band=new THREE.Mesh(new THREE.TorusGeometry(11.8,.7,6,28),M.gold);band.rotation.x=Math.PI/2;band.position.copy(hc).add(new THREE.Vector3(0,1.5,-.4));H.add(band)}}
 else if(o.hat==='cloth'||o.hat==='scarf'){const mat=cloth(o.hc,.5);const cap=new THREE.Mesh(new THREE.SphereGeometry(12.2,20,12,0,Math.PI*2,0,Math.PI*.55),mat);cap.position.copy(hc).add(new THREE.Vector3(0,.3,-1));H.add(cap);
  const dr=new THREE.Mesh(new THREE.CylinderGeometry(12.4,o.hat==='scarf'?17:16,o.hat==='scarf'?22:18,18,1,true,Math.PI*.36,Math.PI*1.28),mat);dr.position.set(0,o.hat==='scarf'?0:1.5,0);H.add(dr);
  if(o.hat==='cloth'){const cord=new THREE.Mesh(new THREE.TorusGeometry(12.3,.9,6,28),stdMat({color:0x1e1610,roughness:.8}));cord.rotation.x=Math.PI/2;cord.position.copy(hc).add(new THREE.Vector3(0,3,-1));H.add(cord)}}
 addFace(bones,o,P,sm);
 // 소품
 const RH=bones.RightHand,LH=bones.LeftHand;
 if(o.prop==='spear'){const sp=new THREE.Group();const pole=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.4,230,8),M.wood);sp.add(pole);const tip=new THREE.Mesh(new THREE.ConeGeometry(3,18,8),stdMat({color:0xb8b0a0,metalness:.85,roughness:.35}));tip.position.y=124;sp.add(tip);sp.position.set(0,8,2);sp.rotation.z=Math.PI/2;sp.rotation.x=.15;RH.add(sp)}
 if(o.prop==='whip'){const w=new THREE.Mesh(new THREE.CylinderGeometry(.8,.4,70,6),stdMat({color:0x3a2414,roughness:.7}));w.position.set(0,35,4);RH.add(w)}
 if(o.prop==='tablet'){const t=new THREE.Mesh(new THREE.BoxGeometry(22,30,2),stdMat({color:0xd8c28e,roughness:.9,map:TX.band_c}));t.position.set(4,12,6);LH.add(t)}
 if(o.prop==='staff'){const st=new THREE.Mesh(new THREE.CylinderGeometry(1.6,1.6,180,8),M.wood);st.position.set(0,0,3);st.rotation.z=Math.PI/2;RH.add(st)}
 if(o.brick){const b=new THREE.Mesh(new THREE.BoxGeometry(42,12,22),M.brick);b.position.set(0,21,2);H.add(b)}
 if(o.baby){const bb=new THREE.Mesh(new THREE.CapsuleGeometry(9,22,6,12),cloth(0xf2ead8,.5));bb.position.set(0,6,14);bb.rotation.z=Math.PI/2;bones.Spine2.add(bb)}
 m.traverse(x=>{if(x.isMesh&&!x.userData.noShadow)x.castShadow=true});
 // 체형 개성: 키, 어깨, 배, 머리 크기
 root.scale.setScalar(scale*(o.fem?.95:1)*P.height);
 for(const s of['Left','Right']){const sh=bones[s+'Shoulder'];if(sh)sh.position.x*=P.shoulder}
 if(bones.Spine&&bones.Spine1){bones.Spine.scale.set(P.belly*.5+.5,1,P.belly);bones.Spine1.scale.set(1/(P.belly*.5+.5),1,1/P.belly)}
 H.scale.setScalar(P.head);
 mergeKids(m);
 const mixer=new THREE.AnimationMixer(m);const acts={};for(const k in X.anims){acts[k]=mixer.clipAction(X.anims[k]);}
 const C={root,m,bones,mixer,acts,cur:null,o,face:H.getObjectByName('face')};playAnim(C,'idle',0);return C}
function playAnim(C,name,fade=.3,ts=1){const a=C.acts[name];if(!a)return;a.timeScale=ts;if(C.cur===name)return;const prev=C.cur&&C.acts[C.cur];a.reset().play();if(prev)a.crossFadeFrom(prev,fade,true);C.cur=name}

/* ================= 상태와 UI ================= */
const VERSES={
 '1:7':{t:'이스라엘 자손은 생육하고 불어나 번성하고 매우 강해져서 온 땅에 가득하게 되었어요.',n:'야곱의 가족 70명이 요셉 때 애굽에 내려온 뒤, 하나님이 아브라함에게 하신 약속대로 큰 민족이 되었어요.'},
 '1:11':{t:'애굽 사람들은 감독들을 세워 이스라엘 자손에게 무거운 짐을 지웠고, 그들은 바로를 위해 비돔과 라암셋을 국고성으로 건축했어요.',n:'국고성은 곡식과 물자를 저장하던 도시예요. 이 게임의 공사장이 바로 라암셋 건축 현장이에요.'},
 '1:14':{t:'애굽 사람들은 흙 이기기와 벽돌 굽기와 들의 여러 가지 일로 이스라엘 자손의 삶을 괴롭게 했어요. 그 모든 일이 엄했어요.',n:'진흙에 짚을 섞어 발로 이기고, 틀에 넣어 햇볕에 말리거나 가마에 구웠어요.'},
 '1:17':{t:'산파들은 하나님을 두려워하여 애굽 왕의 명령을 따르지 않고 남자아이들을 살렸어요.',n:'산파 십브라와 부아는 왕보다 하나님을 더 두려워했고, 하나님은 그들의 집안을 번성하게 하셨어요(1:20–21).'},
 '1:22':{t:'바로는 모든 백성에게 "히브리 사내아이가 태어나면 나일강에 던지고, 딸이면 살려 두라"고 명령했어요.',n:'산파를 통한 명령이 실패하자 바로는 온 백성에게 명령을 내렸어요.'},
 '2:2':{t:'그 여자가 임신하여 아들을 낳았는데, 그 아이가 잘생긴 것을 보고 석 달 동안 숨겨 길렀어요.',n:'모세의 부모는 레위 지파의 아므람과 요게벳이에요(6:20). 히브리서 11:23은 부모가 믿음으로 왕의 명령을 두려워하지 않았다고 말해요.'},
 '2:3':{t:'더 숨길 수 없게 되자 갈대 상자를 가져다가 역청과 나무 진을 칠하고, 아기를 거기 담아 나일강 가 갈대 사이에 두었어요.',n:'"상자"로 번역된 말은 노아의 "방주"와 같은 단어(테바)예요. 물에서 생명을 지키는 상자라는 뜻이 겹쳐요.'},
 '2:6':{t:'바로의 딸이 상자를 열어 보니 아기가 울고 있었어요. 그를 불쌍히 여기며 "이 아이는 히브리 사람의 아이로구나" 했어요.',n:'바로의 명령을 내린 집안의 딸이, 그 명령에서 아기를 구해 냈어요.'},
 '2:10':{t:'아이가 자라자 어머니는 그를 바로의 딸에게 데려갔고, 그는 공주의 아들이 되었어요. 공주는 "내가 그를 물에서 건져 내었다" 하며 이름을 모세라 했어요.',n:'모세(모셰)는 히브리어로 "건져 내다"(마샤)와 소리가 비슷해요.'},
 '2:11':{t:'모세가 장성한 뒤 형제들에게 나가 그들이 고되게 일하는 것을 보았고, 한 애굽 사람이 자기 형제인 히브리 사람을 치는 것을 보았어요.',n:'사도행전 7:23은 이때 모세가 마흔 살이었다고 말해요.'},
 '2:12':{t:'모세는 좌우를 살펴 아무도 없는 것을 보고, 그 애굽 사람을 쳐 죽여 모래 속에 감추었어요.',n:'사도행전 7:25: 모세는 형제들이 "하나님이 자기 손으로 그들을 구원하시려는 것"을 깨달을 줄 알았지만, 그들은 깨닫지 못했어요.'},
 '2:13–14':{t:'이튿날 다투는 두 히브리 사람에게 "어찌하여 동포를 치느냐" 하자, 그는 "누가 너를 우리를 다스리는 자와 재판관으로 세웠느냐, 애굽 사람을 죽인 것처럼 나도 죽이려느냐" 했어요.',n:'모세는 두려워하며 "일이 탄로 났구나" 생각했어요.'},
 '2:15':{t:'바로가 이 일을 듣고 모세를 죽이려 하자, 모세는 바로를 피해 미디안 땅에 머물며 한 우물 곁에 앉았어요.',n:'히브리서 11:24–27은 모세가 믿음으로 바로 공주의 아들이라 불리기를 거절하고, 하나님의 백성과 함께 고난받기를 택했다고 말해요.'}
};
const VTOTAL=Object.keys(VERSES).length;
const G={stage:'title',talked:new Set(),trust:30,verses:[],fails:0,t0:0,lock:true,dlg:false,stam:100,tired:false,soldierSpeed:4.7,time:0};
let objTarget=null,beacon,clock,PL,player,gameOn=false;
function toast(h){const d=document.createElement('div');d.className='toast';d.innerHTML=h;$('toasts').appendChild(d);setTimeout(()=>d.remove(),4800)}
let banT=null;function banner(k,t,s=''){$('banK').textContent=k;$('banT').textContent=t;$('banS').textContent=s;$('ban').classList.add('on');clearTimeout(banT);banT=setTimeout(()=>$('ban').classList.remove('on'),3800)}
function addVerse(k){if(G.verses.includes(k))return;G.verses.push(k);toast(`<b>말씀 카드</b> · 출애굽기 ${k}`)}
function addTrust(v){G.trust=clamp(G.trust+v,0,100);$('trF').style.width=G.trust+'%';$('trV').textContent=G.trust;if(v)toast(`백성 신뢰도 ${v>0?'+':''}${v}`)}
function setObj(t,d,target){$('objT').textContent=t;$('objD').textContent=d;objTarget=target||null}
async function fade(lines,ref,mid,hold){$('fadeT').innerHTML=lines.map(l=>`<p>${l}</p>`).join('');$('fadeR').textContent=ref||'';$('fade').classList.add('on');await sleep(1000);if(mid)mid();await sleep(hold||(1000+lines.length*1300));$('fade').classList.remove('on');await sleep(900)}
let dq=[],dRes=null,curLine=null,dTyping=null;
function talk(lines){$('hint').style.opacity=0;return new Promise(res=>{dq=lines.slice();dRes=res;G.dlg=true;$('dlg').classList.add('on');nextLine()})}
function nextLine(){$('dCh').innerHTML='';if(!dq.length){$('dlg').classList.remove('on');curLine=null;setTimeout(()=>{G.dlg=false},60);const r=dRes;dRes=null;r&&r();return}
 curLine=dq.shift();$('dName').textContent=curLine.n;$('dName').className=curLine.n==='모세'?'mo':curLine.k||'';$('dHint').style.display=curLine.c?'none':'';
 const el=$('dText'),text=curLine.t;let i=0;el.textContent='';if(dTyping)clearInterval(dTyping.t);dTyping={t:setInterval(()=>{i++;el.textContent=text.slice(0,i);if(i>=text.length)endTyping()},18),text}}
function endTyping(){if(!dTyping)return;clearInterval(dTyping.t);$('dText').textContent=dTyping.text;dTyping=null;if(curLine&&curLine.c)$('dCh').innerHTML=curLine.c.map((c,i)=>`<button data-i="${i}"><span>${i+1}</span>${c.t}</button>`).join('')}
function advance(){if(dTyping){endTyping();return}if(curLine&&curLine.c)return;nextLine()}
function choose(i){const c=curLine&&curLine.c&&curLine.c[i];if(!c||dTyping)return;if(c.trust)addTrust(c.trust);dq=(c.r||[]).concat(dq);curLine.c=null;nextLine()}
$('dlg').addEventListener('click',e=>{const b=e.target.closest('button');if(b){choose(+b.dataset.i);return}advance()});
function openPanel(k){if(!gameOn)return;if(document.pointerLockElement)document.exitPointerLock();const m=$('mBody');
 if(k==='verses')m.innerHTML=`<h3>말씀 카드 (${G.verses.length}/${VTOTAL})</h3><p style="margin:0 0 12px;font-size:14px;color:#b9ae98">구절은 쉬운 말로 풀어 썼어요. 성경에서 직접 찾아 읽어 보세요.</p>`+(G.verses.length?G.verses.map(v=>`<div class="vc"><b>출애굽기 ${v}</b><p>${VERSES[v].t}</p><div class="note">${VERSES[v].n}</div></div>`).join(''):'<p>아직 모은 카드가 없어요.</p>')+'<button class="btn" id="mClose">닫기</button>';
 else m.innerHTML=`<h3>조작법</h3><div class="keys"><kbd>화면 드래그</kbd><span>360도 시점 돌리기 (클릭하면 마우스 고정, Esc로 해제)</span><kbd>휠 / 두 손가락</kbd><span>확대 · 축소</span><kbd>W A S D</kbd><span>이동</span><kbd>Shift</kbd><span>전력 질주</span><kbd>Ctrl</kbd><span>천천히 걷기</span><kbd>E / Space</kbd><span>대화, 행동, 대화 넘기기</span><kbd>1 · 2</kbd><span>선택지 고르기</span><kbd>B / H / M</kbd><span>말씀 카드 / 조작법 / 음악 켜고 끄기</span><kbd>모바일</kbd><span>조이스틱으로 이동, 화면 아무 곳이나 드래그하면 360도 시점, 행동 버튼</span></div><p style="font-size:14px;color:#b9ae98">노란 빛기둥과 지도의 별이 다음 목적지예요. 머리 위에 금빛 표식이 있는 사람과 이야기해 보세요.</p><button class="btn" id="mClose">닫기</button>`;
 $('modal').classList.add('on');$('mClose').onclick=closePanel}
function closePanel(){$('modal').classList.remove('on')}
$('modal').addEventListener('click',e=>{if(e.target.id==='modal')closePanel()});
$('bVer').onclick=()=>openPanel('verses');$('bHelp').onclick=()=>openPanel('help');

/* ================= NPC ================= */
const npcs=[];let N={};
const markGeo=new THREE.OctahedronGeometry(.16,0),markMat=new THREE.MeshStandardMaterial({color:0xffc84a,emissive:0xffa020,emissiveIntensity:1.6,metalness:.3,roughness:.3});
const eyeMat=new THREE.MeshBasicMaterial({color:0xff3020});
function addNPC(d){const C=makeChar(d.look,d.scale||1,{seed:hashS(d.id)});C.root.position.set(d.pos[0],0,d.pos[1]);C.root.rotation.y=d.face||0;scene.add(C.root);
 const n=Object.assign({wp:0,wait:0,busy:false,ry:d.face||0},d,{C});
 n.mk=new THREE.Mesh(markGeo,markMat);n.mk.position.y=2.25;n.mk.visible=false;C.root.add(n.mk);
 n.eye=new THREE.Mesh(new THREE.SphereGeometry(.11,10,8),eyeMat);n.eye.position.y=2.2;n.eye.visible=false;C.root.add(n.eye);
 if(d.anim==='stomp')playAnim(C,'walk',0,.6);else if(d.anim==='kneel')playAnim(C,'sad_pose',0);else if(d.anim==='fight')playAnim(C,'headShake',0);
 npcs.push(n);return n}
function removeNPC(n){scene.remove(n.C.root);const i=npcs.indexOf(n);if(i>=0)npcs.splice(i,1)}
function amb(n){return talk([{n:n.name,t:pick(n.lines),k:n.kind}])}
function buildNPCs(){
 N.pr=addNPC({id:'pr',name:'바로의 딸',look:LOOK.princess,pos:[-15,65],face:-2.4,kind:'',talk:async n=>{
  if(G.stage==='explore')await talk([{n:n.name,t:'모세야, 나의 아들. 오늘도 성 남쪽 공사장에 나가 보려느냐?'},{n:n.name,t:'네가 히브리 사람에게서 났다는 것을 나는 잊은 적이 없단다. 그래도 너는 내가 물에서 건져 낸 내 아들이야.',c:[{t:'제 형제들이 어떻게 사는지 직접 보고 싶습니다.',r:[{n:n.name,t:'너는 마음이 따뜻한 아이로구나. 해가 지기 전에 돌아오너라.'}]},{t:'잠시 바람을 쐬고 오겠습니다, 어머니.',r:[{n:n.name,t:'그래, 먼지가 많으니 조심하거라.'}]}]}]);
  else if(G.stage==='nextday')await talk([{n:n.name,t:'모세야, 오늘 아침 궁전이 어쩐지 어수선하구나. 무슨 일이 있는 게냐?'},{n:'모세',t:'...아닙니다, 어머니.'}]);
  else await talk([{n:n.name,t:'모세야, 얼굴빛이 어둡구나. 무슨 일이 있느냐?'}])}});
 const gl=['왕자님, 오늘도 해가 뜨겁습니다.','공사장엔 먼지가 많으니 조심하십시오.','바로께서 벽돌 수를 하나도 줄이지 말라 하셨습니다.','라암셋 성이 완성되면 온 애굽이 놀랄 겁니다.','히브리 사람들이 너무 많아져서 바로께서 걱정이 크시답니다.'];
 addNPC({id:'g1',name:'궁전 경비병',look:LOOK.guard,pos:[-28,61.5],face:Math.PI,lines:gl,talk:amb});
 addNPC({id:'g2',name:'궁전 경비병',look:LOOK.guard,pos:[-12,61.5],face:Math.PI,lines:gl,talk:amb});
 addNPC({id:'g3',name:'순찰 경비병',look:LOOK.guard,pos:[0,2],path:[[0,2],[70,2]],speed:1.4,pause:3,lines:gl,talk:amb});
 N.gate=addNPC({id:'gate',name:'성문 경비병',look:LOOK.guard,pos:[81,3],face:-Math.PI/2,lines:['성 밖은 광야입니다, 왕자님. 오늘은 성문을 지나실 수 없습니다.'],talk:amb});
 addNPC({id:'mer',name:'애굽 상인',look:LOOK.merchant,pos:[31.5,30.5],face:Math.PI,lines:['나일강에서 잡은 생선 있습니다, 왕자님!','대추야자 한 바구니 어떠십니까?','요즘 히브리 사람들이 너무 많아졌다고들 수군대더군요.'],talk:amb});
 addNPC({id:'lady',name:'애굽 여인',look:LOOK.lady,pos:[14,24],path:[[14,24],[14,48],[50,48],[50,24]],speed:1.2,lines:['어머, 왕자님이시네요!','나일강 물이 올해도 넉넉히 불어나야 할 텐데요.'],talk:amb});
 addNPC({id:'scr',name:'애굽 서기관',look:LOOK.scribe,pos:[8,-42],face:0,lines:['오늘 벽돌 수는 이천사백 개. 어제보다 모자랍니다.','짚이 모자라면 벽돌도 모자라지요. 바로께서 아시면 큰일입니다.'],talk:amb});
 addNPC({id:'ov2',name:'애굽 감독관',look:LOOK.overseer,pos:[22,-44],face:-.4,lines:['노예들은 채찍이 있어야 움직이지요, 왕자님.','저 히브리 사람들은 괴롭힐수록 더 불어난단 말입니다. (출 1:12)'],talk:amb});
 const hl=['(말없이 고개를 숙인다)','쉿... 감독관이 보고 있어요.','하나님께서 우리 부르짖음을 들으실까요...','벽돌, 또 벽돌... 끝이 없어요.','우리 조상 요셉이 이 나라를 구했다는 걸 아무도 기억하지 않아요.'];
 for(let i=0;i<4;i++)addNPC({id:'c'+i,name:'벽돌 나르는 사람',look:LOOK.heb(i,{brick:true}),pos:[32-i*3,-37-i*2],path:[[31-i,-37],[16+i*.6,-47.5]],speed:1.1+i*.1,pause:1.2,kind:'he',lines:hl,talk:amb});
 for(let i=0;i<3;i++)addNPC({id:'s'+i,name:'흙 이기는 사람',look:LOOK.heb(i+2),pos:[-12+Math.cos(i*2.1)*2.4,-45+Math.sin(i*2.1)*2.4],face:i*2,anim:'stomp',kind:'he',lines:hl,talk:amb});
 for(let i=0;i<3;i++)addNPC({id:'m'+i,name:'벽돌 빚는 사람',look:LOOK.heb(i+1),pos:[-26+i*3,-27],face:Math.PI,anim:'kneelwork',kind:'he',lines:hl,talk:amb});
 N.h1=addNPC({id:'h1',name:'벽돌 굽는 노인',look:LOOK.heb(1,{beard:0xcfc6b4,hc:0xe0d6bd}),pos:[37,-13.5],face:.8,kind:'he',quest:true,talk:async n=>{
  if(G.talked.has('h1'))return talk([{n:n.name,t:'해가 지기 전에 가마 불을 한 번 더 지펴야 합니다.',k:'he'}]);
  await talk([{n:n.name,t:'왕자님께서 이런 흙먼지 속엔 어쩐 일이십니까?',k:'he'},{n:n.name,t:'우리 조상 야곱의 자손 일흔 명이 요셉 때 이 땅에 내려왔지요. 그땐 귀한 손님이었는데, 요셉을 모르는 왕이 서고부터 우리는 종이 되었습니다.',k:'he'},{n:n.name,t:'지금은 바로를 위해 비돔과 라암셋, 곡식을 쌓아 둘 국고성을 짓느라 날마다 벽돌을 굽습니다.',k:'he',c:[{t:'몸은 괜찮으시오? 잠시라도 쉬시오.',trust:8,r:[{n:n.name,t:'감독관이 보면 큰일 납니다. 그래도 그 말씀, 오래 잊지 못할 겁니다.',k:'he'}]},{t:'정해진 벽돌 수는 채우고 있소?',trust:0,r:[{n:n.name,t:'예... 채우지 못하면 매를 맞으니까요.',k:'he'}]}]}]);
  addVerse('1:11');doneHeb('h1')}});
 N.h2=addNPC({id:'h2',name:'짚 나르는 청년',look:LOOK.heb(3,{beard:null,hc:0x9c8a5c}),pos:[-7,-29],path:[[-7,-29],[-10,-40]],speed:1,pause:2.5,kind:'he',quest:true,talk:async n=>{
  if(G.talked.has('h2'))return talk([{n:n.name,t:'짚을 더 날라야 해요. 짚이 없으면 벽돌이 금방 부서지거든요.',k:'he'}]);
  await talk([{n:n.name,t:'진흙에 이 짚을 섞어서 발로 이겨야 벽돌이 단단해져요. 하루 종일 이 일만 해요.',k:'he'},{n:n.name,t:'왕자님... 그런데 이런 말씀 드려도 될지 모르겠지만, 소문이 하나 있어요.',k:'he'},{n:n.name,t:'왕자님이 사실은 우리 히브리 사람이라고요. 레위 집안 아므람과 요게벳의 아들이라고요.',k:'he',c:[{t:'그 소문은 사실이다. 나는 너희의 형제다.',trust:12,r:[{n:n.name,t:'정말이군요! 하나님께서 우리를 잊지 않으셨나 봐요.',k:'he'}]},{t:'그런 말은 함부로 하지 마라.',trust:-4,r:[{n:n.name,t:'...예, 송구합니다.',k:'he'}]}]}]);
  addVerse('1:14');doneHeb('h2')}});
 N.h3=addNPC({id:'h3',name:'물 긷는 여인',look:LOOK.hebw(0),pos:[-1.6,-12.2],face:-1.2,kind:'he',quest:true,talk:async n=>{
  if(G.talked.has('h3'))return talk([{n:n.name,t:'물이 더 필요하시면 언제든 오세요.',k:'he'}]);
  await talk([{n:n.name,t:'목이 마르시지요? 이 물이라도 드세요.',k:'he'},{n:n.name,t:'우리 어머니들이 아이를 낳을 때, 산파 십브라와 부아는 바로의 명령을 어기고 사내아이들을 살렸대요. 하나님을 더 두려워했으니까요.',k:'he'},{n:n.name,t:'그러자 바로는 사내아이를 나일강에 던지라고 온 백성에게 명령했지요. 그 시절을 살아남은 아이들이 지금 저기서 벽돌을 나르고 있어요.',k:'he',c:[{t:'나도 그렇게 살아남은 아이 중 하나요.',trust:10,r:[{n:n.name,t:'...그러셨군요. 그렇다면 하나님께서 당신을 지키신 거예요. 분명 뜻이 있으실 거예요.',k:'he'}]},{t:'물 고맙소. 시원하구려.',trust:3,r:[{n:n.name,t:'더 필요하시면 언제든 오세요.',k:'he'}]}]}]);
  addVerse('1:17');doneHeb('h3')}});
 N.ov=addNPC({id:'ov',name:'애굽 감독관',look:LOOK.overseer,pos:[62.4,-38],face:Math.PI/2,talk:async n=>{if(G.stage!=='mission')return talk([{n:n.name,t:'왕자님께서 이 구석까지 웬일이십니까?'}]);await rescue()}});
 N.sl=addNPC({id:'sl',name:'히브리 노예',look:LOOK.heb(0,{hc:0x8a7a5a}),pos:[64.4,-38],face:-Math.PI/2,kind:'he',anim:'kneelwork',talk:async n=>talk([{n:n.name,t:G.stage==='mission'?'...살려 주세요...':'(벽돌을 고르고 있다)',k:'he'}])});
 N.w1=addNPC({id:'w1',name:'공사장 경비병',look:LOOK.guard,pos:[40,-25],path:[[40,-25],[52,-38],[48,-52],[36,-40]],speed:1.5,pause:1.5,watcher:true,lines:['저쪽 벽 뒤 말입니까? 감독관이 일 처리하는 소리겠지요.','오늘따라 노예들이 굼뜨군요.'],talk:amb});
 N.w2=addNPC({id:'w2',name:'망보는 경비병',look:LOOK.guard,pos:[44,-56],face:0,anim:'look',watcher:true,lines:['저는 이 자리에서 망을 보라는 명령을 받았습니다.'],talk:amb});
}
function doneHeb(id){G.talked.add(id);N[id].quest=false;const c=G.talked.size;if(c<3)setObj('히브리 형제들 살펴보기',`공사장의 히브리 사람들과 이야기하세요 (${c}/3). 금빛 표식이 있는 사람을 찾아보세요.`,nextHeb());else startMission()}
function nextHeb(){for(const k of['h3','h2','h1'])if(!G.talked.has(k))return N[k];return null}

/* ================= 프롤로그 (3D 영화 장면) ================= */
const PA={};
function buildProActors(){
 let pk=0;const add=(look,pos,face,anim,sc=1)=>{const C=makeChar(look,sc,{hi:true,seed:100+(pk++)*7});C.root.position.set(pos[0],0,pos[1]);C.root.rotation.y=face;C.root.visible=false;scene.add(C.root);if(anim)playAnim(C,anim,0);return C};
 PA.mother=add(LOOK.hebw(1,{baby:true}),[-56.6,-61],-Math.PI/2,'sad_pose');
 PA.amram=add(LOOK.heb(2),[-41.5,-58.2],Math.PI*.9,'idle');
 PA.motherH=add(LOOK.hebw(1,{baby:true}),[-40,-58.4],Math.PI,'idle');
 PA.miriam=add(LOOK.hebw(3,{hc:0xb5402c}),[-50,-54],-2.3,'sneak_pose',.78);
 PA.princess=add(LOOK.princess,[-55.5,-67],-1.9,'idle');
 PA.maid1=add(LOOK.maid,[-53.5,-69],-1.7,'idle');PA.maid2=add(LOOK.maid,[-53,-66],-1.6,'idle');
 PA.child=add(LOOK.moses,[-18.6,71],Math.PI,'idle',.6);
 PA.pr2=add(LOOK.princess,[-20,72.5],Math.PI,'idle');PA.nurse=add(LOOK.hebw(1),[-21.8,71.4],Math.PI*.85,'idle');
 PA.mid1=add(LOOK.hebw(2),[25.4,8.6],Math.PI*.95,'idle');PA.mid2=add(LOOK.hebw(0),[26.6,8.4],Math.PI*1.1,'agree');
 PA.herald=add(LOOK.soldier,[-20,57],Math.PI,'agree');
 PA.young=add(LOOK.moses,[-20,56],Math.PI,'idle');
 const bk=new THREE.Group();const bm=stdMat({map:TX.bark_c,normalMap:TX.bark_n,color:0xb08a50,roughness:.8});
 const body=new THREE.Mesh(new THREE.SphereGeometry(.5,20,12,0,Math.PI*2,Math.PI*.45,Math.PI*.55),bm);body.scale.set(1.5,.7,.9);bk.add(body);
 const rim=new THREE.Mesh(new THREE.TorusGeometry(.5,.06,8,24),bm);rim.rotation.x=Math.PI/2;rim.scale.set(1.5,.9,1);rim.position.y=.08;bk.add(rim);
 const blanket=new THREE.Mesh(new THREE.SphereGeometry(.42,16,8,0,Math.PI*2,0,Math.PI*.5),cloth(0xf2ead8,.5));blanket.scale.set(1.45,.25,.85);blanket.position.y=.05;bk.add(blanket);
 bk.traverse(o=>{o.castShadow=true});bk.position.set(-59.5,-.5,-63);bk.visible=false;scene.add(bk);PA.basket=bk;
}
const PRO=[
 {ref:'출애굽기 1:1–7',title:'애굽에 내려온 야곱의 가족',time:'morning',show:[],cam:[[-62,26,-10],[-40,18,30]],look:[[0,0,-30],[-10,4,50]],
  t:'요셉이 총리로 있던 시절, 야곱과 그의 아들들의 가족 70명이 기근을 피해 애굽에 내려왔어요. 요셉과 그 세대는 모두 죽었지만, 이스라엘 자손은 생육하고 번성하여 온 땅에 가득해졌어요.',v:'1:7'},
 {ref:'출애굽기 1:8–14',title:'요셉을 알지 못하는 새 왕',time:'dusk',show:[],cam:[[44,13,-8],[28,8,-26]],look:[[15,4,-55],[14,2,-50]],
  t:'요셉을 알지 못하는 새 왕이 일어났어요. 그는 이스라엘 자손이 너무 많고 강해 전쟁이 나면 적과 손잡을까 두려워했어요. 그래서 감독들을 세워 무거운 짐을 지우고, 국고성 비돔과 라암셋을 짓게 했어요. 그러나 괴롭힐수록 그들은 더 불어났고, 애굽 사람들은 흙 이기기와 벽돌 굽기로 그들의 삶을 더욱 괴롭게 했어요.',v:'1:11'},
 {ref:'출애굽기 1:15–21',title:'하나님을 두려워한 산파들',time:'night',show:['mid1','mid2'],cam:[[23.5,1.7,4.2],[24.8,1.6,5.2]],look:[[26,1.5,8.6],[26,1.4,8.5]],
  t:'바로는 히브리 산파 십브라와 부아를 불러 "아들이면 죽이고 딸이면 살려 두라"고 명령했어요. 하지만 산파들은 하나님을 두려워하여 왕의 명령을 따르지 않고 남자아이들을 살렸어요. 하나님은 산파들에게 은혜를 베풀어 그들의 집안을 번성하게 하셨어요.',v:'1:17'},
 {ref:'출애굽기 1:22',title:'바로의 명령',time:'harsh',show:['herald'],cam:[[-20,1.5,47],[-20,2.4,50]],look:[[-20,1.8,57],[-20,4,62]],
  t:'그러자 바로는 온 백성에게 명령을 내렸어요. "히브리 사람에게서 사내아이가 태어나거든 나일강에 던지고, 딸이거든 살려 두라." 히브리 집집마다 두려움이 가득했어요.',v:'1:22'},
 {ref:'출애굽기 2:1–2',title:'레위 집안에 태어난 아기',time:'night',show:['amram','motherH'],cam:[[-38.5,1.6,-53],[-39.6,1.5,-54.4]],look:[[-40.8,1.4,-58.3],[-40.6,1.3,-58.3]],
  t:'레위 집안의 한 남자 아므람이 같은 레위 집안의 여자 요게벳과 결혼했어요(6:20). 요게벳은 아들을 낳았는데, 아이가 잘생긴 것을 보고 석 달 동안 숨겨 길렀어요. 히브리서 11:23은 이것이 왕의 명령을 두려워하지 않은 부모의 믿음이었다고 말해요.',v:'2:2'},
 {ref:'출애굽기 2:3',title:'갈대 상자',time:'dusk',show:['mother','basket'],cam:[[-57.2,1.1,-65.5],[-57.6,.8,-64.2]],look:[[-58.4,.6,-61.6],[-59.5,-.3,-63]],
  t:'더 숨길 수 없게 되자 요게벳은 갈대 상자를 가져다 역청과 나무 진을 칠하고, 아기를 거기 담아 나일강 가 갈대 사이에 두었어요. 바로가 아기들을 던지라고 한 바로 그 강이었어요.',v:'2:3'},
 {ref:'출애굽기 2:4',title:'멀리서 지켜보는 누나',time:'morning',show:['miriam','basket'],cam:[[-46.5,1.5,-50],[-48,1.3,-51.5]],look:[[-50,1.1,-54],[-56,.2,-60]],
  t:'아기의 누나 미리암은 멀리 서서 아기가 어떻게 되는지 지켜보았어요.'},
 {ref:'출애굽기 2:5–6',title:'바로의 딸',time:'morning',show:['princess','maid1','maid2','basket','miriam'],cam:[[-50,1.6,-72],[-52.5,1.5,-70]],look:[[-56,1.2,-66],[-58.5,.3,-64]],
  t:'그때 바로의 딸이 목욕하러 나일강에 내려왔어요. 시녀들은 강가를 거닐고 있었지요. 공주는 갈대 사이의 상자를 보고 시녀를 보내 가져오게 했어요. 상자를 열자 아기가 울고 있었어요. 공주는 그를 불쌍히 여기며 말했어요. "이 아이는 히브리 사람의 아이로구나."',v:'2:6'},
 {ref:'출애굽기 2:7–9',title:'유모가 된 어머니',time:'morning',show:['princess','maid1','maid2','miriam','mother'],cam:[[-52,1.7,-61],[-51.5,1.6,-63]],look:[[-55.5,1.3,-65],[-55,1.2,-64]],
  t:'미리암이 다가가 물었어요. "제가 가서 히브리 여인 중에서 아기에게 젖을 먹일 유모를 불러 올까요?" 공주가 "가라" 하자, 미리암은 아기의 친어머니를 불러왔어요. 공주는 삯을 줄 테니 아기를 길러 달라고 했고, 요게벳은 자기 아들을 품에 안고 집으로 돌아갔어요.'},
 {ref:'출애굽기 2:10',title:'물에서 건져 낸 아이',time:'day',show:['child','pr2','nurse'],cam:[[-17,1.4,65.5],[-18.6,1.3,66.5]],look:[[-20,1.2,72],[-19.6,1.1,71.6]],
  t:'아이가 자라자 어머니는 그를 바로의 딸에게 데려갔고, 그는 공주의 아들이 되었어요. 공주는 "내가 그를 물에서 건져 내었다" 하여 이름을 모세라 지었어요.',v:'2:10'},
 {ref:'사도행전 7:22 · 히브리서 11:24–26',title:'애굽의 왕자',time:'dusk',show:['young'],cam:[[-20,1.8,51],[-14,22,36]],look:[[-20,1.6,56],[15,2,-50]],
  t:'모세는 애굽 사람의 모든 학문을 배웠고, 말과 행동에 능한 사람이 되었어요. 왕궁의 부와 영광이 그의 것이었지만, 그의 마음은 벽돌을 굽는 자기 동족에게 있었어요. 그리고 마흔 살이 되었을 때, 그는 형제들을 돌보러 나가기로 마음먹었어요(행 7:23).'}
];
let pi=0,cineT=0,ctw=null,cine=null;
function startTitleCam(){MUS.set('title');cine={cam:[[-70,6,-30],[-62,10,20]],look:[[-20,4,-60],[0,6,40]],dur:60};cineT=0;setTime('dusk')}
function showPro(){const s=PRO[pi];layer('cine',true);document.body.classList.add('cine');
 for(const k in PA){const v=s.show.includes(k);if(PA[k].root)PA[k].root.visible=v;else PA[k].visible=v}
 setTime(s.time);cine={cam:s.cam,look:s.look,dur:20};cineT=0;
 $('cRef').textContent=s.ref;$('cTitle').textContent=s.title;$('cNum').textContent=`${pi+1} / ${PRO.length}`;$('cPrev').disabled=pi===0;$('cNext').textContent=pi===PRO.length-1?'모세로 플레이':'다음';
 if(ctw)clearInterval(ctw.t);const el=$('cText');el.textContent='';let i=0;ctw={t:setInterval(()=>{i++;el.textContent=s.t.slice(0,i);if(i>=s.t.length){clearInterval(ctw.t);ctw=null}},26),s:s.t};
 if(s.v&&!G.verses.includes(s.v))G.verses.push(s.v)}
function cFinish(){if(ctw){clearInterval(ctw.t);$('cText').textContent=ctw.s;ctw=null;return true}return false}
$('cText').onclick=cFinish;
$('cNext').onclick=()=>{if(cFinish())return;if(pi<PRO.length-1){pi++;showPro()}else endPro()};
$('cPrev').onclick=()=>{if(pi>0){pi--;showPro()}};
$('cSkip').onclick=()=>{cFinish();for(const s of PRO)if(s.v&&!G.verses.includes(s.v))G.verses.push(s.v);endPro()};
addEventListener('keydown',e=>{if(!$('cine').classList.contains('on'))return;if(['ArrowRight','Space','Enter','KeyE'].includes(e.code)){e.preventDefault();$('cNext').click()}if(e.code==='ArrowLeft')$('cPrev').click()});
$('bStart').onclick=()=>{layer('title',false);pi=0;showPro()};
$('bSkip').onclick=()=>{layer('title',false);for(const s of PRO)if(s.v)G.verses.includes(s.v)||G.verses.push(s.v);endPro()};
function endPro(){layer('cine',false);document.body.classList.remove('cine');for(const k in PA){const o=PA[k].root||PA[k];o.visible=false;scene.remove(o)}cine=null;startGame()}

/* ================= 스토리 ================= */
async function startGame(){
 G.stage='intro';G.lock=true;player.visible=true;MUS.set('explore');cam.yaw=0;cam.pitch=.22;
 await fade(['40년 후','애굽, 바로의 궁전 앞'],'사도행전 7:23 · 출애굽기 2:11',()=>{setTime('day')},2600);
 layer('hud',true);gameOn=true;G.t0=performance.now();
 setObj('애굽, 바로의 궁전 앞','',null);
 await talk([{n:'모세',t:'나는 애굽의 왕자로 자랐다. 하지만 내 몸에는 레위 사람의 피가 흐른다.'},{n:'모세',t:'어머니 요게벳의 노래, 누나 미리암의 이야기... 나는 히브리 사람이다.'},{n:'모세',t:'성 남쪽 라암셋 공사장에서 내 형제들이 어떻게 지내는지, 오늘은 직접 보아야겠다.'}]);
 G.stage='explore';G.lock=false;
 setObj('히브리 형제들 살펴보기','성 남쪽 공사장에서 일하는 히브리 사람 3명과 이야기하세요 (0/3). 금빛 표식이 있는 사람을 찾아보세요.',N.h3);
 toast(isTouch?'<b>팁</b> · 화면 아무 곳이나 드래그하면 360도로 둘러볼 수 있어요. 두 손가락으로 벌리면 확대돼요':'<b>팁</b> · 화면을 드래그하거나 클릭하면 마우스로 360도 시점을 돌릴 수 있어요');
 setTimeout(()=>{$('hint').style.opacity=0},15000);
}
function startMission(){
 G.stage='mission';setTime('dusk');MUS.set('tension');N.ov.anim='beat';N.sl.anim='kneel';playAnim(N.sl.C,'sad_pose');N.ov.quest=true;
 banner('새 미션','이스라엘 백성을 구해주세요!','출애굽기 2:11');addVerse('2:11');
 setTimeout(()=>toast('멀리서 비명 소리가 들려요. "살려 주세요!"'),1400);
 setObj('이스라엘 백성을 구해주세요!','공사장 동쪽, 벽돌 벽 뒤에서 비명 소리가 들려요. 가 보세요.',N.ov);
}
function watchers(){const S=N.ov?N.ov.C.root.position:{x:62.4,z:-38};const out=[];for(const n of npcs){if(!n.watcher)continue;const p=n.C.root.position,dx=S.x-p.x,dz=S.z-p.z,d=Math.hypot(dx,dz);if(d>26)continue;const r=n.C.root.rotation.y;if((Math.sin(r)*dx+Math.cos(r)*dz)/d>.25)out.push(n)}return out}
async function rescue(){
 if(watchers().length){toast('경비병이 이쪽을 보고 있어요. 고개를 돌릴 때까지 기다리세요.');return}
 G.lock=true;N.ov.anim=null;playAnim(N.ov.C,'idle');
 await talk([{n:'모세',t:'멈춰라! 그 사람에게서 손을 떼어라!'},{n:'애굽 감독관',t:'왕자님? 이 히브리 노예가 벽돌 수를 채우지 못해서 버릇을 고치는 중입니다.'},{n:'모세',t:'그는 노예이기 전에... 내 형제다.'}]);
 await fade(['모세는 좌우를 살펴 아무도 없는 것을 보고','그 애굽 사람을 쳐서 모래 속에 감추었어요.'],'출애굽기 2:12',()=>{removeNPC(N.ov);N.ov=null;N.sl.anim=null;playAnim(N.sl.C,'idle')});
 addVerse('2:12');addTrust(15);
 await talk([{n:'히브리 노예',t:'왕자님... 어째서 저 같은 사람을...',k:'he'},{n:'모세',t:'어서 집으로 돌아가시오. 오늘 일은 아무에게도 말하지 마시오.'},{n:'히브리 노예',t:'이 은혜는 잊지 않겠습니다!',k:'he'},{n:'모세',t:'(이제 형제들도 알게 되겠지. 하나님이 나를 통해 그들을 구원하시려 한다는 것을...)'}]);
 banner('미션 완료','이스라엘 백성을 구했어요','사도행전 7:24–25');MUS.set('explore');
 await sleep(2600);
 await fade(['그날 밤, 모세는 잠을 이루지 못했어요.','아무도 보지 못했을 거야...','다음 날 아침'],'',()=>{
  setTime('morning');removeNPC(N.sl);player.position.set(-20,0,58);player.rotation.y=Math.PI;cam.yaw=0;
  N.f1=addNPC({id:'f1',name:'다투는 히브리 사람',look:LOOK.heb(2,{rc:0x6b5a3a}),pos:[19.2,-25],face:Math.PI/2,anim:'fight',kind:'he',talk:fightTalk});
  N.f2=addNPC({id:'f2',name:'다투는 히브리 사람',look:LOOK.heb(1,{rc:0x8a6a45,hc:0x7a6a4a}),pos:[20.6,-25],face:-Math.PI/2,anim:'fight',kind:'he',talk:fightTalk});
  playAnim(N.f2.C,'agree',0);N.f1.quest=true});
 G.stage='nextday';G.lock=false;
 setObj('다시 공사장으로','형제들이 걱정되어 다시 공사장에 나가 봐요. 무슨 소란이 들려요.',N.f1);
}
async function fightTalk(){
 if(G.stage!=='nextday')return;G.lock=true;N.f1.anim=N.f2.anim=null;N.f1.quest=false;playAnim(N.f1.C,'idle');playAnim(N.f2.C,'idle');
 await talk([{n:'모세',t:'그만두시오!',c:[{t:'너는 어찌하여 네 동포를 치느냐?'},{t:'같은 히브리 형제끼리 왜 싸우는 거요?'}]},
  {n:'다투는 히브리 사람',t:'누가 너를 우리를 다스리는 자와 재판관으로 세웠느냐?',k:'he'},
  {n:'다투는 히브리 사람',t:'네가 어제 애굽 사람을 죽인 것처럼, 나도 죽이려느냐?',k:'he'},
  {n:'모세',t:'...일이 탄로 났구나. 아무도 보지 않았다고 생각했는데.'},
  {n:'모세',t:'(형제들은 내가 자기들을 구하러 왔다는 것을 깨닫지 못하는구나.)'},
  {n:'히브리 청년',t:'왕자님! 큰일 났어요. 바로가 이 일을 듣고 왕자님을 죽이라고 병사들을 보냈대요!',k:'he'}]);
 addVerse('2:13–14');N.f1.talk=N.f2.talk=null;startChase();
}
let soldiers=[],checkpoint={x:20,z:-23};
function spawnSoldiers(){for(const s of soldiers)removeNPC(s);soldiers=[];const px=player.position.x,pz=player.position.z;
 [[-14,-2],[-16,-7],[0,-30],[-8,22],[14,38]].forEach(([dx,dz],i)=>{const s=addNPC({id:'sd'+i,name:'바로의 병사',look:LOOK.soldier,pos:[clamp(px+dx,B.x0+2,80),clamp(pz+dz,B.z0+2,B.z1-2)],face:0});s.soldier=true;s.delay=1+i*.5;soldiers.push(s)})}
function startChase(){
 G.stage='chase';MUS.set('chase');G.stam=100;G.tired=false;checkpoint={x:player.position.x,z:player.position.z};
 G.gateBlock.off=true;N.gate.C.root.position.set(80,0,12);N.gate.talk=null;
 banner('추격 미션','미디안으로 도망치세요!','출애굽기 2:15');
 setObj('미디안으로 도망치세요!','바로의 병사들에게 잡히지 말고 동쪽 성문을 빠져나가 광야로 가세요. Shift로 전력 질주하면 체력이 줄어요.',{x:104,z:0});
 $('stam').style.display='block';spawnSoldiers();G.lock=false;
}
async function caught(){G.lock=true;G.fails++;
 await fade(['병사들에게 붙잡힐 뻔했어요!','숨을 고르고 다시 도망쳐 보세요.'],'',()=>{player.position.set(checkpoint.x,0,checkpoint.z);G.stam=100;G.tired=false;G.soldierSpeed*=.9;spawnSoldiers()},1800);
 if(G.fails>=2)toast('병사들이 조금 지쳤어요. 이번엔 해낼 수 있어요!');G.lock=false}
async function escape(){
 G.lock=true;G.stage='end';MUS.set('end');$('stam').style.display='none';
 await fade(['모세는 바로의 낯을 피해 광야로 도망쳤어요.','그리고 미디안 땅에 이르러','한 우물 곁에 앉았어요.'],'출애굽기 2:15',()=>{addVerse('2:15');layer('hud',false)},4200);
 gameOn=false;if(document.pointerLockElement)document.exitPointerLock();
 $('eTrust').textContent=G.trust;$('eVer').textContent=G.verses.length+'/'+VTOTAL;$('eTime').textContent=Math.max(1,Math.round((performance.now()-G.t0)/60000))+'분';
 $('eNote').innerHTML=`<div class="vc"><b>이 장의 성경 이야기</b><p>모세는 자기 힘으로 형제들을 구하려 했지만, 형제들은 그를 지도자로 받아들이지 않았어요(행 7:25–28). 하나님은 왕자 모세가 아니라, 광야에서 40년 동안 양을 치며 낮아진 모세를 부르실 거예요(행 7:30). 그동안에도 이스라엘 자손의 부르짖음은 하나님께 상달되었고, 하나님은 아브라함과 이삭과 야곱에게 하신 언약을 기억하셨어요(출 2:23–25).</p></div>`;
 $('eList').innerHTML=G.verses.map(v=>`<div class="vc"><b>출애굽기 ${v}</b><p>${VERSES[v].t}</p><div class="note">${VERSES[v].n}</div></div>`).join('');
 layer('end',true);
}
$('bAgain').onclick=()=>location.reload();

/* ================= 입력 ================= */
const keys={},joy={id:null,x:0,y:0};let runBtn=false;const cam={yaw:0,pitch:.22,dist:4.2,cx:0,cy:0,cz:0,init:false};
function interact(){if(G.lock||G.dlg||!gameOn||$('modal').classList.contains('on'))return;const n=nearest();if(!n)return;
 n.busy=true;const p=player.position,q=n.C.root.position;const a=Math.atan2(p.x-q.x,p.z-q.z);if(!n.soldier&&!['kneel','beat','fight','kneelwork','stomp'].includes(n.anim))n.ry=a;player.rotation.y=a+Math.PI;
 if(n.C.cur==='idle'||n.C.cur==='walk')playAnim(n.C,pick(['agree','headShake','idle']));
 Promise.resolve(n.talk(n)).finally(()=>{n.busy=false;if(!n.anim&&!n.path)playAnim(n.C,'idle')})}
function nearest(){let best=null,bd=2.6;const p=player.position;for(const n of npcs){if(!n.talk)continue;const q=n.C.root.position,d=Math.hypot(p.x-q.x,p.z-q.z);if(d<bd){bd=d;best=n}}return best}
function setupInput(){
 addEventListener('keydown',e=>{if(!gameOn)return;keys[e.code]=true;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();if(e.repeat)return;
  if(e.code==='Escape'){closePanel();return}
  if(G.dlg&&/^Digit[1-3]$/.test(e.code)){choose(+e.code.slice(5)-1);return}
  if(e.code==='KeyE'||e.code==='Space'||e.code==='Enter'){if(G.dlg)advance();else interact()}
  if(e.code==='KeyM'){MUS.toggle();paintMus()}
  if(e.code==='KeyB')openPanel('verses');if(e.code==='KeyH')openPanel('help')});
 addEventListener('keyup',e=>{keys[e.code]=false});addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
 let drag=null;
 canvas.addEventListener('click',()=>{if(!gameOn||isTouch||G.dlg)return;try{const r=canvas.requestPointerLock();if(r&&r.catch)r.catch(()=>{})}catch(_){}});
 addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){cam.yaw-=e.movementX*.0026;cam.pitch=clamp(cam.pitch+e.movementY*.0022,-.5,1.25)}});
 const tp=new Map();let pinch=0;
 canvas.addEventListener('pointerdown',e=>{if(document.pointerLockElement)return;tp.set(e.pointerId,{x:e.clientX,y:e.clientY});if(tp.size===2){const[a,b2]=[...tp.values()];pinch=Math.hypot(a.x-b2.x,a.y-b2.y);drag=null;return}drag={id:e.pointerId,x:e.clientX,y:e.clientY,k:e.pointerType==='mouse'?.005:.0095};try{canvas.setPointerCapture(e.pointerId)}catch(_){}});
 canvas.addEventListener('pointermove',e=>{if(tp.has(e.pointerId))tp.set(e.pointerId,{x:e.clientX,y:e.clientY});if(tp.size===2&&pinch){const[a,b2]=[...tp.values()];const d=Math.hypot(a.x-b2.x,a.y-b2.y);cam.dist=clamp(cam.dist*pinch/d,2.2,9);pinch=d;return}
  if(!drag||drag.id!==e.pointerId)return;cam.yaw-=(e.clientX-drag.x)*drag.k;cam.pitch=clamp(cam.pitch+(e.clientY-drag.y)*drag.k*.8,-.5,1.25);drag.x=e.clientX;drag.y=e.clientY});
 const up=e=>{tp.delete(e.pointerId);if(tp.size<2)pinch=0;if(drag&&drag.id===e.pointerId)drag=null};canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
 canvas.addEventListener('wheel',e=>{cam.dist=clamp(cam.dist+e.deltaY*.004,2.2,9);e.preventDefault()},{passive:false});
 const J=$('joy'),K=$('knob');
 const jm=e=>{const r=J.getBoundingClientRect();let dx=(e.clientX-r.left-r.width/2)/50,dy=(e.clientY-r.top-r.height/2)/50;const l=Math.hypot(dx,dy);if(l>1){dx/=l;dy/=l}joy.x=dx;joy.y=dy;K.style.transform=`translate(${dx*40}px,${dy*40}px)`};
 J.addEventListener('pointerdown',e=>{joy.id=e.pointerId;try{J.setPointerCapture(e.pointerId)}catch(_){}jm(e)});
 J.addEventListener('pointermove',e=>{if(e.pointerId===joy.id)jm(e)});
 const je=e=>{if(e.pointerId!==joy.id)return;joy.id=null;joy.x=joy.y=0;K.style.transform=''};J.addEventListener('pointerup',je);J.addEventListener('pointercancel',je);
 $('bAct').addEventListener('pointerdown',e=>{e.preventDefault();if(G.dlg)advance();else interact()});
 $('bRun').addEventListener('pointerdown',e=>{e.preventDefault();runBtn=!runBtn;$('bRun').classList.toggle('on',runBtn)});
}

/* ================= 미니맵 (회전형) ================= */
let mapBase;const MS=2.2;
function buildMapBase(){mapBase=document.createElement('canvas');const W=(B.x1-B.x0+80)*MS,H=(B.z1-B.z0+80)*MS;mapBase.width=W;mapBase.height=H;const x=mapBase.getContext('2d');
 const X=v=>(v-B.x0+40)*MS,Z=v=>(B.z1+40-v)*MS;x.fillStyle='#b89a68';x.fillRect(0,0,W,H);x.fillStyle='#2c5a78';x.fillRect(0,0,X(-57),H);
 x.fillStyle='#cdb88f';x.fillRect(X(-23.5),Z(60),7*MS,62*MS);x.fillRect(X(-65),Z(3),190*MS,6*MS);
 x.fillStyle='#6e5234';for(const c of colliders){if(c===G.gateBlock)continue;x.fillRect(X(c.x0),Z(c.z1),Math.max(1.5,(c.x1-c.x0)*MS),Math.max(1.5,(c.z1-c.z0)*MS))}
 mapBase.X=X;mapBase.Z=Z}
function drawMap(){const c=$('map'),x=c.getContext('2d'),W=c.width,R=W/2,S=1.6;const p=player.position;x.save();x.fillStyle='#000';x.fillRect(0,0,W,W);x.translate(R,R);x.rotate(cam.yaw);x.scale(S,S);x.translate(-mapBase.X(p.x),-mapBase.Z(p.z));x.drawImage(mapBase,0,0);
 for(const n of npcs){const q=n.C.root.position;x.fillStyle=n.soldier||(n.watcher&&G.stage==='mission')?'#ff3b2b':n.kind==='he'?'#9fd45a':'#6fa8ff';x.beginPath();x.arc(mapBase.X(q.x),mapBase.Z(q.z),n.soldier?3.4:2.4,0,7);x.fill()}
 const t=tgtPos();x.restore();
 if(t){const dx=(mapBase.X(t.x)-mapBase.X(p.x))*S,dz=(mapBase.Z(t.z)-mapBase.Z(p.z))*S;const c1=Math.cos(cam.yaw),s1=Math.sin(cam.yaw);let rx=dx*c1-dz*s1,rz=dx*s1+dz*c1;const L=Math.hypot(rx,rz);if(L>R-14){rx*=(R-14)/L;rz*=(R-14)/L}x.fillStyle='#ffcf4a';x.strokeStyle='#000';x.lineWidth=2;star(x,R+rx,R+rz,10)}
 x.save();x.translate(R,R);x.rotate(cam.yaw-player.rotation.y+Math.PI);x.fillStyle='#fff';x.strokeStyle='#000';x.lineWidth=2;x.beginPath();x.moveTo(0,-11);x.lineTo(8,9);x.lineTo(0,5);x.lineTo(-8,9);x.closePath();x.fill();x.stroke();x.restore()}
function star(x,cx,cy,r){x.beginPath();for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,rr=i%2?r*.45:r;x.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr)}x.closePath();x.fill();x.stroke()}
function tgtPos(){if(!objTarget)return null;if(objTarget.C)return objTarget.C.root.position;return objTarget}

/* ================= 품질 ================= */
function applyQuality(){if(!composer)return;const hi=Q==='high';
 if(hi&&!gtao){gtao=new GTAOPass(scene,camera,innerWidth,innerHeight);gtao.blendIntensity=.85;composer.insertPass(gtao,1);gtao.updateGtaoMaterial({radius:.6,distanceExponent:1.5,thickness:1.2,scale:1})}
 if(gtao)gtao.enabled=hi;bloom.enabled=hi;
 if(!smaa){smaa=new SMAAPass(innerWidth,innerHeight);composer.addPass(smaa)}
 sun.shadow.mapSize.set(hi?4096:1536,hi?4096:1536);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
 const sc=sun.shadow.camera;const S=hi?38:28;sc.left=-S;sc.right=S;sc.top=S;sc.bottom=-S;sc.near=1;sc.far=260;sc.updateProjectionMatrix();sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;
 onResize()}

/* ================= 업데이트 ================= */
const tmpV=new THREE.Vector3(),ray=new THREE.Raycaster();
function update(dt){
 G.time+=dt;const t=G.time;
 if(water)water.material.uniforms.time.value+=dt*.6;
 for(const f of flags){const p=f.geometry.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i)+1.1;p.setZ(i,Math.sin(x*2.4-t*4)*.22*x/2.2)}p.needsUpdate=true;f.geometry.computeVertexNormals()}
 for(const s of smokes){s.userData.t=(s.userData.t+dt*.18)%1;const k=s.userData.t;s.position.set(s.userData.x+Math.sin(k*5)*.6+k*2,3.6+k*9,s.userData.z);s.scale.setScalar(.6+k*2.6);s.material.opacity=.35*(1-k)}
 beacon.material.uniforms.t.value=t;
 // 시네마틱 카메라
 if(cine){cineT=Math.min(1,cineT+dt/cine.dur);const e=cineT*cineT*(3-2*cineT);const a=cine.cam,l=cine.look;camera.position.set(lerp(a[0][0],a[1][0],e),lerp(a[0][1],a[1][1],e),lerp(a[0][2],a[1][2],e));camera.lookAt(lerp(l[0][0],l[1][0],e),lerp(l[0][1],l[1][1],e),lerp(l[0][2],l[1][2],e));
  for(const k in PA){const C=PA[k];if(C.mixer&&C.root.visible)C.mixer.update(dt)}
  if(PA.basket&&PA.basket.visible){PA.basket.position.y=-.47+Math.sin(t*1.3)*.03;PA.basket.rotation.z=Math.sin(t*.9)*.04}}
 // 플레이어
 const pp=player.position;let spd=0;
 if(gameOn){
  let ix=0,iz=0;const free=!G.lock&&!G.dlg&&!$('modal').classList.contains('on');
  if(free){if(keys.KeyW||keys.ArrowUp)iz+=1;if(keys.KeyS||keys.ArrowDown)iz-=1;if(keys.KeyD||keys.ArrowRight)ix+=1;if(keys.KeyA||keys.ArrowLeft)ix-=1;ix+=joy.x;iz-=joy.y}
  const il=Math.hypot(ix,iz);if(il>1){ix/=il;iz/=il}
  const fx=-Math.sin(cam.yaw),fz=-Math.cos(cam.yaw);const mx=fx*iz-fz*ix,mz=fz*iz+fx*ix;const mv=Math.hypot(mx,mz);
  const chase=G.stage==='chase';const sprint=(keys.ShiftLeft||keys.ShiftRight||runBtn)&&!(chase&&G.tired);const slow=keys.ControlLeft||keys.ControlRight;
  if(mv>.05){spd=(slow?1.6:sprint?6.6:4.1)*Math.min(1,mv);if(chase){if(sprint&&!slow){G.stam-=15*dt;if(G.stam<=0){G.stam=0;G.tired=true}}else G.stam+=9*dt}
   pp.x+=mx/mv*spd*dt;pp.z+=mz/mv*spd*dt;player.rotation.y=lerpA(player.rotation.y,Math.atan2(mx,mz),Math.min(1,dt*10));
   if(spd<2.2)playAnim(PL,'walk',.25,spd/1.5);else playAnim(PL,'run',.25,spd/4.6)}
  else{playAnim(PL,'idle',.3);if(chase)G.stam+=14*dt}
  if(chase){G.stam=Math.min(100,G.stam);if(G.tired&&G.stam>35)G.tired=false;$('stF').style.width=G.stam+'%';$('stF').style.background=G.tired?'#c0392b':''}
  for(const n of npcs){if(n.soldier)continue;const q=n.C.root.position,dx=pp.x-q.x,dz=pp.z-q.z,d=Math.hypot(dx,dz);if(d<.6&&d>1e-4){pp.x=q.x+dx/d*.6;pp.z=q.z+dz/d*.6}}
  resolve(pp,.35);
 }
 PL.mixer.update(dt);if(PL.acts[PL.cur])PL.acts[PL.cur].timeScale=PL.cur==='idle'?1:PL.acts[PL.cur].timeScale;
 // NPC
 const camP=camera.position;
 for(const n of npcs){const g=n.C.root,q=g.position;let moving=0;const far=Math.hypot(camP.x-q.x,camP.z-q.z);
  if(n.soldier){if(G.stage==='chase'&&!G.lock){if(n.delay>0)n.delay-=dt;else{const dx=pp.x-q.x,dz=pp.z-q.z,d=Math.hypot(dx,dz);if(d<.95){caught();break}const s=G.soldierSpeed;q.x+=dx/d*s*dt;q.z+=dz/d*s*dt;resolve(q,.35);n.ry=Math.atan2(dx,dz);moving=s}}}
  else if(n.path&&!n.busy){const w=n.path[n.wp],dx=w[0]-q.x,dz=w[1]-q.z,d=Math.hypot(dx,dz);if(d<.25){n.wp=(n.wp+1)%n.path.length;n.wait=n.pause||0}else if(n.wait>0)n.wait-=dt;else{const st=Math.min(d,n.speed*dt);q.x+=dx/d*st;q.z+=dz/d*st;n.ry=Math.atan2(dx,dz);moving=n.speed}}
  if(n.anim==='look'&&!n.busy)n.ry=Math.PI/4+1.4+Math.sin(t*.5)*1.6;
  g.rotation.y=lerpA(g.rotation.y,n.ry,Math.min(1,dt*6));
  if(moving)playAnim(n.C,moving>2.5?'run':'walk',.3,moving>2.5?moving/4.6:moving/1.5);else if(n.path&&!n.busy&&!n.anim)playAnim(n.C,'idle',.3);
  g.visible=far<95;g.matrixWorldAutoUpdate=g.visible;n.acc=(n.acc||0)+dt;let upd=false;
  if(g.visible&&(far<28||n.soldier||n.busy||n.acc>(far<55?1/24:1/12))){n.C.mixer.update(n.acc);n.acc=0;upd=true}
  if(n.C.face)n.C.face.visible=far<22;
  // 포즈 덧입히기 (애니메이션을 갱신한 프레임에만)
  const b=n.C.bones;
  if(!upd){}
  else if(n.anim==='beat'){b.RightArm.rotation.z+=-.4;b.RightArm.rotation.x+=-1.2-Math.max(0,Math.sin(t*7))*1.3;b.RightForeArm.rotation.x+=-.5;b.Spine1.rotation.x+=.15}
  else if(n.anim==='kneel'||n.anim==='kneelwork'){g.position.y=-.5;b.LeftUpLeg.rotation.x+=-1.35;b.RightUpLeg.rotation.x+=-1.35;b.LeftLeg.rotation.x+=1.9;b.RightLeg.rotation.x+=1.9;b.Spine.rotation.x+=.35;
   if(n.anim==='kneelwork'){b.LeftArm.rotation.x+=-.6+Math.sin(t*2.2+q.x)*.25;b.RightArm.rotation.x+=-.6+Math.cos(t*2.2+q.x)*.25}else{b.LeftArm.rotation.x+=-1.4;b.RightArm.rotation.x+=-1.4;b.Head.rotation.x+=.4}}
  else if(n.anim==='fight'&&n.C.cur!=='agree'&&n.C.cur!=='headShake'){}
  if(n.anim==='fight'&&n.C.acts[n.C.cur]&&n.C.acts[n.C.cur].time>n.C.acts[n.C.cur].getClip().duration*.95)playAnim(n.C,n.C.cur==='agree'?'headShake':'agree',.3);
  n.mk.visible=!!n.quest&&!G.dlg;n.mk.position.y=2.2+Math.sin(t*3)*.06;n.mk.rotation.y=t*2;
 }
 // 미션: 보는 눈
 if(G.stage==='mission'&&N.ov){const W=watchers();for(const n of npcs)if(n.watcher)n.eye.visible=W.includes(n);const d=Math.hypot(pp.x-62.4,pp.z+38);
  if(d<22){$('eye').style.display='flex';$('eye').classList.toggle('bad',W.length>0);$('eyeT').textContent=W.length?'경비병이 보고 있어요':'아무도 보지 않아요';
   if(!G.nearMs){G.nearMs=true;setObj('이스라엘 백성을 구해주세요!','좌우를 살피세요. 경비병 머리 위 붉은 점이 사라지면 감독관에게 다가가 E를 누르세요. (출 2:12)',N.ov)}}else $('eye').style.display='none'}
 else{$('eye').style.display='none';for(const n of npcs)n.eye.visible=false}
 if(G.stage==='chase'&&!G.lock&&pp.x>100)escape();
 // 상호작용 안내
 const pr=$('prompt');const nn=(!G.lock&&!G.dlg&&gameOn)?nearest():null;
 if(nn){const isMs=nn===N.ov&&G.stage==='mission';const bad=isMs&&watchers().length>0;pr.className=bad?'warn':'';pr.innerHTML=`<b>${isTouch?'행동':'E'}</b>`+(isMs?(bad?'지금은 보는 눈이 있어요':'감독관을 막아서기'):`${nn.name}에게 말 걸기`);pr.style.display='block'}else pr.style.display='none';
 const tp=gameOn&&G.stage!=='end'?tgtPos():null;beacon.visible=!!tp&&Math.hypot(tp.x-pp.x,tp.z-pp.z)>7;if(tp){beacon.position.x=tp.x;beacon.position.z=tp.z}
 // 플레이 카메라 (어깨 너머)
 if(!cine&&gameOn){const cp=Math.cos(cam.pitch);const rx=Math.cos(cam.yaw),rz=-Math.sin(cam.yaw);
  const tx=pp.x+rx*.45,ty=1.55,tz=pp.z+rz*.45;const want=tmpV.set(tx+Math.sin(cam.yaw)*cp*cam.dist,ty+Math.sin(cam.pitch)*cam.dist,tz+Math.cos(cam.yaw)*cp*cam.dist);
  const from=new THREE.Vector3(tx,ty,tz);const dir=want.clone().sub(from);const L=dir.length();dir.normalize();ray.set(from,dir);ray.far=L;const hit=ray.intersectObjects(occluders,false)[0];if(hit)want.copy(from).addScaledVector(dir,Math.max(.6,hit.distance-.25));
  want.y=Math.max(want.y,groundH(want.x,want.z)+.3);
  if(!cam.init){camera.position.copy(want);cam.init=true}else camera.position.lerp(want,1-Math.pow(.0005,dt));camera.lookAt(tx,ty,tz);
  const fov=spd>5?65:58;if(Math.abs(camera.fov-fov)>.05){camera.fov=lerp(camera.fov,fov,Math.min(1,dt*3));camera.updateProjectionMatrix()}}
 // 그림자와 먼지는 카메라를 따라
 const fc=gameOn?pp:camera.position;const sx=Math.round(fc.x/2)*2,sz=Math.round(fc.z/2)*2;sun.position.set(sx+sunDir.x*120,Math.max(8,sunDir.y*120),sz+sunDir.z*120);sun.target.position.set(sx,0,sz);
 if(dust[0]){dust[0].position.set(fc.x,0,fc.z);dust[0].rotation.y=t*.02}
 if(gameOn)drawMap();
}
renderer.info.autoReset=false;
function adapt(raw){if(document.hidden)return;perf.acc+=raw;perf.n++;if(perf.acc<1)return;const fps=perf.n/perf.acc;perf.fps=fps;perf.acc=0;perf.n=0;
 if(fps<45&&perf.pr>1){perf.pr=Math.max(1,perf.pr-.15);perf.good=0;onResize()}
 else if(fps<30&&perf.pr<=1&&gtao&&gtao.enabled){gtao.enabled=false}
 else if(fps>58&&perf.pr<perf.max){if(++perf.good>=3){perf.pr=Math.min(perf.max,perf.pr+.1);perf.good=0;onResize()}}else perf.good=0}
function loop(){requestAnimationFrame(loop);const raw=clock.getDelta();const dt=Math.min(raw,.05);adapt(raw);renderer.info.reset();try{update(dt)}catch(e){console.error(e)}if(window.__camO){const o=window.__camO;camera.position.set(...o.p);camera.lookAt(...o.l)}renderer.shadowMap.needsUpdate=true;composer.render()}
