
const indices={"assets/free/chunks.json": ["city-0.glb", "city-1.glb", "city-2.glb", "city-3.glb", "city-4.glb", "city-5.glb", "city-6.glb", "city-7.glb", "city-8.glb", "city-9.glb", "city-10.glb", "city-11.glb", "city-12.glb", "city-13.glb"], "assets/pro/chunks.json": ["city-0.glb", "city-1.glb", "city-2.glb", "city-3.glb", "city-4.glb", "city-5.glb", "city-6.glb", "city-7.glb", "city-8.glb", "city-9.glb", "city-10.glb", "city-11.glb", "city-12.glb", "city-13.glb"], "assets/ultra/chunks.json": ["city-0.glb", "city-1.glb", "city-2.glb", "city-3.glb", "city-4.glb", "city-5.glb", "city-6.glb", "city-7.glb", "city-8.glb", "city-9.glb", "city-10.glb", "city-11.glb", "city-12.glb", "city-13.glb"]};
import {wetStreet,displayPass} from 'display.js';
import {buildStreet} from 'street.js';
import {buildDistrict} from 'district.js';
import * as T from 'three';
import {createWalkMode} from 'walk.js';
import {createTierInterface} from 'tier-interface.js';
import {createHUD} from 'hud.js';
import {createAccess} from 'access.js';
import {createTierTransition} from 'tier-transition.js';
import {createSignProjection} from 'project-signs.js';
import {OrbitControls} from 'vendor/controls/OrbitControls.js';
import {GLTFLoader} from 'vendor/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'vendor/libs/meshopt_decoder.module.js';

// The diagnostic print is sampled in wall space. Its red and green channels
// carry separate text and progress masks for the moving dropout.
function diagnosticPrint() {
  const canvas=document.createElement('canvas');
  canvas.width=832;
  canvas.height=640;
  const c=canvas.getContext('2d');
  c.fillStyle='#f00';
  c.font='bold 31px monospace';
  c.fillText('NIGHTSHIFT  /  FM 07',38,61);
  c.font='23px monospace';
  c.fillText('BROADCAST RELAY  ...........  OFFLINE',38,99);
  c.fillText('CARRIER LOST     ...........  0x0007',38,134);
  c.fillRect(38,172,739,49);
  c.clearRect(43,177,729,39);
  c.fillStyle='#0f0';
  for(let i=0;i<26;i++)c.fillRect(48+i*28,182,23,29);
  c.fillStyle='#f00';
  c.font='bold 32px monospace';
  c.fillText('RESTORING SIGNAL',38,268);
  c.font='24px monospace';
  const lines=[
    'READING SIDE A        [ OK ]',
    'SYNCING AUDIO         [ OK ]',
    'STREET DISPLAY        [ ERR ]',
    'VIDEO MEMORY          [ ERR ]',
    'RETRYING CONNECTION ...'
  ];
  lines.forEach((line,i)=>c.fillText(line,38,375+i*39));
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=4;
  return map;
}

function buildingSignals(textures) {
  const clock = {value: 0};
  const enabled = {value: false};
  const diagnostic = {value:diagnosticPrint()};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const installed = new WeakSet();
  function apply(material, backing = false) {
    if (!material.isMeshStandardMaterial || installed.has(material)) return;
    installed.add(material);
    const blank = !material.map && !material.emissiveMap;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        facadeTime:clock, facadeEnabled:enabled, diagnostic,
        facadeA:{value:textures[2]}, facadeB:{value:textures[3]},
        unprinted:{value:blank}, behindSign:{value:backing}
      });
      shader.vertexShader = 'varying vec3 facadeWorld;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n facadeWorld = (modelMatrix * vec4(transformed,1.)).xyz;'
      );
      shader.fragmentShader = `
        varying vec3 facadeWorld;
        uniform sampler2D facadeA, facadeB, diagnostic;
        uniform float facadeTime;
        uniform bool facadeEnabled, unprinted, behindSign;
        float sectionSeed(vec2 p) {
          return fract(sin(dot(p,vec2(13.71,57.13)))*4375.31);
        }
        vec3 blueFault(vec3 light, vec2 local, float seed, vec3 signal, float facing) {
          // Moving scan with short held frames. Adjacent floors drop out at different times.
          float clock = facadeTime/(5.3+seed*1.9)+seed*3.7;
          float head = fract(clock);
          float row = floor(local.y*95.);
          float tick = floor(facadeTime*7.);
          float jitter = sectionSeed(vec2(row+seed*105.,tick));
          float block = sectionSeed(floor(local*vec2(7.,19.))+floor(clock));
          float distanceToHead = abs(fract(local.y-head+.5+(jitter-.5)*.045)-.5);
          float sweep = 1.-smoothstep(.094,.132,distanceToHead+(block-.5)*.074);
          float broken = step(.78,jitter)*step(.46,block);
          float peak = max(signal.r,max(signal.g,signal.b));
          float residue = smoothstep(.28,.81,peak);
          float coverage = max(sweep*(.95-.74*broken),residue*(.22+.53*broken));
          // A second, wider dropout briefly resolves a whole facade into two inks.
          float beat = mod(facadeTime+.26*seed,8.73);
          float pulse = smoothstep(4.77,5.03,beat)*(1.-smoothstep(5.39,5.85,beat));
          coverage = max(coverage,pulse*(.99-.08*broken));
          // Use the original relief for the two inks, so windows and trim survive the dropout.
          float luminance = dot(light,vec3(.26,.63,.11));
          float exposed = smoothstep(.078,.13,luminance+.063*residue);
          float sliver = step(.964,jitter)*step(.65,block);
          vec3 cobalt = vec3(.002,.008,.88)*(.58+.21*block+.12*jitter+.09*pulse);
          vec3 ivory = vec3(.81,.82,.76);
          vec3 printColor = mix(cobalt,ivory,max(exposed,sliver));
          // Keep the projector's backing dim so that the ad on its front stays readable.
          float distanceFade = 1.-smoothstep(45.,122.,distance(cameraPosition,facadeWorld));
          float layer = behindSign ? .065 : .96;
          vec3 color = mix(light,printColor,coverage*layer*mix(.11,1.,distanceFade));
          vec2 printUV = vec2(facing<0. ? 1.-local.x : local.x,local.y);
          printUV.x += (jitter-.5)*broken*sweep*.059;
          vec2 stencil = texture2D(diagnostic,printUV).rg;
          float letters = stencil.r+stencil.g*step(printUV.x,fract(facadeTime*.37+seed));
          float reveal = smoothstep(3.25,3.73,beat)*(1.-smoothstep(5.55,6.16,beat));
          float contrast = smoothstep(.10,.48,dot(color,vec3(.26,.63,.11)));
          float section = step(.39,seed)*step(facadeWorld.y,27.);
          return mix(color,mix(ivory,cobalt,contrast),letters*section*reveal*layer*distanceFade);
        }
      ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 facingNormal = normalize(cross(dFdx(facadeWorld),dFdy(facadeWorld)));
        vec3 wallNormal = abs(facingNormal);
        if (facadeEnabled && wallNormal.y < .36 && facadeWorld.y > 1.25) {
          // The exported blocks share materials. Anchor each bay to its wall, independent of view.
          bool side = wallNormal.x > wallNormal.z;
          float along = side ? facadeWorld.z : facadeWorld.x;
          float depthAxis = side ? facadeWorld.x : facadeWorld.z;
          vec2 tile = vec2(along/13.,(facadeWorld.y-1.25)/10.);
          float seed = sectionSeed(floor(tile)+vec2(floor(depthAxis*.2),side ? 7. : 0.));
          vec2 local = fract(tile);
          float cycle = facadeTime/(4.5+seed*5.)+seed*8.;
          float phase = fract(cycle);
          float flash = smoothstep(.0,.007,phase)*(1.-smoothstep(.021,.053,phase));
          float stripe = abs(local.y-(.2+.6*fract(seed*7.+floor(cycle)*.37)));
          float band = 1.-smoothstep(.08,.21,stripe);
          vec2 uv = local*vec2(.84,.82)+vec2(.08,.09);
          uv.x += flash*band*.09*sin(floor(uv.y*85.)+seed);
          vec3 pixels = mix(texture2D(facadeA,uv).rgb,texture2D(facadeB,uv).rgb,step(.5,seed));
          vec2 interior = smoothstep(vec2(.015),vec2(.075),min(local,1.-local));
          float border = interior.x*interior.y;
          float quiet = unprinted ? .035 : 0.;
          outgoingLight = blueFault(outgoingLight,local,seed,pixels,side ? -facingNormal.x : facingNormal.z);
          outgoingLight += pixels*pixels*border*(quiet+flash*(.07+.28*band));
        }
        #include <opaque_fragment>
      `);
    };
    material.customProgramCacheKey = () => 'habitat-facade-v2';
  }
  return {
    apply,
    update(ms, free) {
      enabled.value = free;
      clock.value = reduced.matches ? 0 : ms*.001;
    }
  };
}

async function start(){
entry.report(18,'Preparing WebGL');
document.querySelector('#world').tabIndex=-1;
const renderer=new T.WebGLRenderer({canvas:document.querySelector('#world'),antialias:true,powerPreference:'high-performance'});
const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,1,.075,900);
camera.name="Player camera";
const ctrl=new OrbitControls(camera,renderer.domElement);ctrl.enableDamping=true;ctrl.maxPolarAngle=Math.PI*.485;ctrl.minDistance=1.3;ctrl.maxDistance=440;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

const urls = new Map();
function bytes(key) {
    return Uint8Array.from(atob(document.getElementById(key).textContent), c=>c.charCodeAt(0));
}
loader.manager.setURLModifier(key=>{
    if (!document.getElementById(key)) return key;
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(new Blob([bytes(key)], {type:key.endsWith('.png')?'image/png':'image/jpeg'})));
    return urls.get(key);
});
function loadEmbedded(path) {
    return loader.parseAsync(bytes(path).buffer, path.substring(0,path.lastIndexOf('/')+1));
}
const sky=new T.HemisphereLight(0xcce2f9,0x5a6674,1.4),sun=new T.DirectionalLight(0xffe1ba,2.15);sun.position.set(-60,105,48);scene.add(sky,sun);
const floor=new T.Mesh(new T.PlaneGeometry(1300,1300),new T.MeshStandardMaterial({color:0x29363c,roughness:.8}));floor.rotation.x=-Math.PI/2;floor.position.y=-.09;scene.add(floor);
const roadDetails=new T.Group();scene.add(roadDetails);
const groundColor=floor.material.color.clone();
function roadPatch(x,z,w,d,color,height){
 const patch=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({color}));
 patch.rotation.x=-Math.PI/2;patch.position.set(x,height,z);roadDetails.add(patch)
}
// The imported roadway is 0.43 scene units above the model origin.
roadPatch(0,-3,284,25,0x35414c,.445);
for(const z of [-14.5,8.5])roadPatch(0,z,284,.08,0x494250,.455);
for(let x=-136;x<142;x+=8)roadPatch(x,-2,1.6,.065,0x3a3541,.46);
for(const x of [-42,26,96])for(let z=-13;z<9;z+=2)roadPatch(x,z,2.6,.31,0x43414c,.46);
const wet=wetStreet(scene,camera);
let signalCount=0;
const signals = await Promise.all([19,24,14,21].map(async id=>{
  const signal=await new T.TextureLoader(loader.manager).loadAsync('assets/street/signal-'+id+'.jpg');
  entry.report(18+(++signalCount),'Loading signal textures');
  return signal;
}));
const display=displayPass(renderer,signals);
const transition=createTierTransition(renderer,display.depth);
const facades=buildingSignals(signals);
const config={free:{ratio:.70,fog:0x14121d},pro:{ratio:1.15,fog:0x434f77},ultra:{ratio:1.8,fog:0xcddfee}};
let tier='free',city=null,tween=null,busy=false,wanted='free',staged=null;
// While previewing, keep the previous model off-scene for a prompt return.
let standby=null;
let walk;
const previousPosition=new T.Vector3();
function selectTier(key){
 if(entry.playing)access.request(key);
}
const street=await buildStreet(scene,camera,renderer.domElement,loader.manager,selectTier,
  mesh=>walk?.inspect(mesh),(done,total)=>entry.report(22+12*done/total,'Street signs / '+done+' of '+total));
entry.report(35,'Preparing the streets');
const district=buildDistrict(scene,sun,renderer);
scene.traverse(object=>{
 if(!object.isMesh)return;
 if(object.name==='Cladding and wall returns')facades.apply(object.material,true);
 if(object.name==='Shop'||object.name==='Shutter and transom windows')facades.apply(object.material);
});
const projectSigns=createSignProjection(camera,renderer.domElement,street.popupSigns);
function resize(){
 const c=renderer.domElement, area=Math.max(1,c.clientWidth*c.clientHeight);
 const ratio=tier==='ultra'?Math.max(1.28,devicePixelRatio):devicePixelRatio;
 renderer.setPixelRatio(Math.min(ratio,config[tier].ratio,Math.sqrt(4100000/area)));
 renderer.setSize(c.clientWidth,c.clientHeight,false);
 camera.aspect=c.clientWidth/c.clientHeight;camera.updateProjectionMatrix();display.resize()
}
new ResizeObserver(resize).observe(renderer.domElement);
function styleTier(key){
 tier=key;display.tier(key);const cfg=config[key];const clean=key==='ultra';
 scene.background=new T.Color(cfg.fog);scene.fog=new T.FogExp2(cfg.fog,key==='free'?.0075:clean?.0053:.008);
 street.setTier(key);district.setTier(key,camera.position);cityModes.setTier(key);
 access.activated(key);
 wet.visible=!clean;roadDetails.visible=key==='free';
 wet.material.uniforms.plus.value=key==='pro';
 floor.material.color.copy(groundColor);if(clean)floor.material.color.set(0xa9b4ad);
 sun.intensity=clean?4.15:key==='pro'?1.22:.55;
 sun.color.set(clean?0xffebcc:key==='pro'?0xa0caff:0xddabd7);
 sky.color.set(clean?0xd7ebff:0x99b8f2);sky.intensity=clean?1.49:key==='pro'?1.28:.78;
 sky.groundColor.set(clean?0xbca792:key==='pro'?0x816587:0x5a6674);
 resize();
}
function release(group){const resources=new Set();group.traverse(o=>{if(!o.isMesh)return;resources.add(o.geometry);for(const m of [].concat(o.material)){resources.add(m);for(const value of Object.values(m))if(value?.isTexture)resources.add(value)}});resources.forEach(r=>r.dispose());}
function lightBuilding(material,key){
 if(key==='free')facades.apply(material);
 material.roughness=Math.max(.65,material.roughness);
 if(key!=='free'){
   material.metalness=Math.min(.36,material.metalness);
   if(key==='ultra'){
     material.emissive.set(0);material.emissiveIntensity=0;
     if(material.name==='Screens'){material.color.set(0x000000)}
     return;
   }
 }
 // These fixtures are authored into the GLB. Pick out the cornices and shop entrances at night.
 if(material.name==='LightWhite'||material.name==='LightBlue'){
   material.emissive.set(material.name==='LightBlue'?0x5797df:0xffc79b);
   material.emissiveIntensity=key==='free'?.53:.30;
 }
}
async function loadCity(key){
 if(!access.allowed(key))return;
 wanted=key;
 if(staged){
   if(key===staged.key)return;
   staged.snapshot?.texture.dispose();
   scene.remove(staged.group);
   if(staged.group!==standby?.group)release(staged.group);
   staged=null;
 }
 if(city)cityModes.pending(key);
 if(busy)return;
 if(city && key===tier){
   if(standby && access.owned(key)){
     release(standby.group);standby=null;
     access.activated(key);
   }
   return;
 }
 if(key===standby?.key){
   staged={...standby,snapshot:null};
   return;
 }
 busy=true;const group=new T.Group();group.scale.setScalar(100);scene.add(group);group.visible=!city;
 try{const files=indices['assets/'+key+'/chunks.json'];for(let i=0;i<files.length;i++){
 const gltf=await loadEmbedded('assets/'+key+'/'+files[i]);
 group.add(gltf.scene);
 gltf.scene.updateWorldMatrix(true,true);
 gltf.scene.traverse(o=>{
   if(!o.isMesh)return;
   for(const m of [].concat(o.material))lightBuilding(m,key);
   if(key!=='free')district.finishMesh(o,key==='pro'?street.plusAds:null);
 });
 if(!city)entry.report(38+58*(i+1)/files.length,'City blocks / '+(i+1)+' of '+files.length);
 if(wanted!==key){scene.remove(group);release(group);return}
 }
 if(city)staged={key,group,snapshot:null};
 else {city=group;group.visible=true;styleTier(key)}
 }catch(e){
   scene.remove(group);release(group);
   if(wanted===key)cityModes.pending(tier);
   if(!city)entry.fail();
   else if(wanted===key){
     access.failed(key);
     if(standby)wanted=standby.key;
   }
   console.error(e);
 }finally{busy=false;if(wanted!==key)loadCity(wanted)}
}
walk=createWalkMode(camera,ctrl,renderer.domElement,()=>{tween=null},
 (x,z)=>street.canStand(x,z)&&district.canStand(x,z));
const access=createAccess(loadCity,()=>hud.reset());
const cityModes=createTierInterface(selectTier);
const hud=createHUD(street,walk,renderer.domElement);
function fly(target,offset){walk.exit();tween={time:performance.now(),from:camera.position.clone(),old:ctrl.target.clone(),to:target.clone().add(offset),target};}
ctrl.addEventListener('start',()=>tween=null);
window.addEventListener('keydown',event=>{
 if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return;
 const quality={Digit1:'free',Digit2:'pro',Digit3:'ultra'}[event.code];
 if(quality)selectTier(quality);
 if(event.code==='KeyO')fly(new T.Vector3(0,4,-34),new T.Vector3(115,133,144));

});
camera.position.set(30,12,6);ctrl.target.set(5,8,-4);ctrl.update();styleTier(tier);walk.enter();
let firstFrame=true;
function drawWorld(){display.render(scene,camera)}
function frame(ms){
 // Keep the original view live during decoding. Commit only after its final
 // frame has been presented, so resizing the canvas never reveals a blank.
 if(staged?.snapshot){
   const {key,group,snapshot}=staged;staged=null;
   transition.begin(snapshot,tier,key);
   scene.remove(city);
   if(!access.owned(key) && access.owned(tier))standby={key:tier,group:city};
   else release(city);
   if(standby && access.owned(key)){
     if(group===standby.group)scene.add(group);
     else release(standby.group);
     standby=null;
   }
   city=group;city.visible=true;styleTier(key);
 }
 if(tween){let k=Math.min(1,(ms-tween.time)/650);k=k*k*(3-2*k);camera.position.lerpVectors(tween.from,tween.to,k);ctrl.target.lerpVectors(tween.old,tween.target,k);if(k>=1)tween=null}
 previousPosition.copy(camera.position);
 const active=walk.update(ms);
 if(!active)ctrl.update();
 const moved=active?Math.hypot(camera.position.x-previousPosition.x,camera.position.z-previousPosition.z):0;
 const playing=entry.playing && Boolean(city);
 hud.update(ms,active,playing);
 cityModes.update(ms,active && playing && !access.open && hud.showAds(),moved,projectSigns);
 facades.update(ms,tier==='free');
 street.update(ms);
 transition.render(camera,drawWorld);
 access.update(tier, !transition.active);
 if(city && firstFrame){
   firstFrame=false;
   entry.ready();
 }
 if(staged)staged.snapshot=transition.capture(camera);
}
renderer.setAnimationLoop(frame);
entry.report(38,'Loading city blocks');
await loadCity(tier);
}
start().catch(error=>{entry.fail();console.error(error)});
