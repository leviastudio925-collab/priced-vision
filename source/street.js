import * as T from 'three';
import {facadeSlots,projectionSystem} from 'projection.js';
import {spatialAds} from 'spatial-ads.js';
import {createPlusAds} from 'plus-ads.js';

const saveKey = 'habitat.night-records.pickup.v1';
const ink = '#111822', paper = '#f2e9d2', mint = '#ceef80', coral = '#ff784f';
const names = ['magenta','amber','violet','smiles','green','arrows','spiral','sign-party','sign-diner','sign-zone','noise','title-strip'];
const clamp=T.MathUtils.clamp;

function canvasArt(width,height,draw){
  const c=document.createElement('canvas');c.width=width;c.height=height;
  draw(c.getContext('2d'),width,height);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
function rect(ctx,x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function type(ctx,value,x,y,px,color,bold=true){
  ctx.fillStyle=color;ctx.font=(bold?'bold ':'')+px+'px Arial,sans-serif';ctx.fillText(value,x,y,ctx.canvas.width-x-18);
}
function art(ctx,image,x,y,w,h){
  const scale=Math.min(w/image.width,h/image.height);
  const sw=image.width*scale,sh=image.height*scale;
  ctx.drawImage(image,x+(w-sw)/2,y+(h-sh)/2,sw,sh);
}
function barcode(ctx,x,y,h,color){
  let shift=0;
  for(let i=0;i<54;i++){const width=1+(i*13%7)%4;rect(ctx,x+shift,y,width,h,color);shift+=width+2}
}
function plaque(text,small,bg=ink,fg=paper){
  return canvasArt(640,180,(c,w,h)=>{
    rect(c,0,0,w,h,bg);type(c,small,22,38,24,fg);rect(c,22,52,w-44,2,fg);type(c,text,20,143,71,fg);
  });
}
function cornerPrint(symbol,edition,caption,accent){
  return canvasArt(450,600,(c,w,h)=>{
    rect(c,0,0,w,h,'#11101b');
    type(c,'OLD TOWN    /    '+edition,23,44,24,accent);
    rect(c,22,61,w-44,3,accent);art(c,symbol,12,102,w-24,286);
    type(c,edition,19,475,93,accent);type(c,caption,23,525,29,accent);
    barcode(c,24,553,22,accent);
  });
}
function model(parent,name,x,y,z,geometry,material){
  const m=new T.Mesh(geometry,material);m.name=name;m.position.set(x,y,z);parent.add(m);return m;
}
const mats=new Map();
function solid(color){
  if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.82}));
  return mats.get(color);
}
function box(parent,name,x,y,z,w,h,d,color){
  return model(parent,name,x,y,z,new T.BoxGeometry(w,h,d),solid(color));
}
function print(parent,name,x,y,z,w,h,map){
  return model(parent,name,x,y,z,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
function cluster(parent,name,x,z,angle){
  const g=new T.Group();g.name=name;g.position.set(x,0,z);g.rotation.y=angle;parent.add(g);return g;
}

// Broken elliptical traces share one point cloud across all the streetlights.
// Local coordinates make the rear arcs pass behind the pole when the player moves.
function lampTraces(){
  const positions=[],samples=[];
  for(let arc=0;arc<6;arc++){
    const radius=2.3+arc*.44;
    const count=100+arc*18;
    for(let i=0;i<count;i++){
      const u=i/count;
      const theta=u*Math.PI*2+arc*1.71;
      const x=radius*Math.cos(theta),z=radius*.69*Math.sin(theta);
      const y=x*(arc%2 ? .28 : -.34)+z*.38+(arc-2.5)*.25;
      positions.push(x,y,z);
      samples.push(u,arc,i%39===3?1:0);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('sampleData',new T.Float32BufferAttribute(samples,3));
  const clock={value:0};
  let startTime;
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock,intensity:{value:0}},
    vertexShader:`
      attribute vec3 sampleData;
      uniform float clock,intensity;
      varying float opacity,mark;
      void main(){
        float arc=sampleData.y;
        float speed=mod(arc,2.)==0. ? .114 : -.083;
        float trail=fract(sampleData.x+clock*speed+arc*.37);
        vec3 p=position;
        p.y+=sin(clock*.92+arc+p.x*.41)*.24;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float distanceFade=smoothstep(1.8,5.,-eye.z)*(1.-smoothstep(31.,55.,-eye.z));
        opacity=intensity*distanceFade*smoothstep(.0,.04,trail)*(1.-smoothstep(.16,.57,trail));
        mark=sampleData.z;
        gl_PointSize=clamp(29./max(1.,-eye.z),1.1,2.5)+mark*3.;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying float opacity,mark;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        if(mark>.5 && min(p.x,p.y)>.13)discard;
        gl_FragColor=vec4(.83,.88,1.,opacity*.81);
        #include <colorspace_fragment>
      }`
  });
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const lamps=[];
  const cobalt=new T.Color(0x1726e8);
  const warm=new T.Color(0xffb8a4),white=new T.Color(0xfff6e6);
  return {
    attach(lamp,pole,arm,bulb,index){
      const ink=material.clone();
      ink.uniforms.clock=clock;
      const trace=new T.Points(geometry,ink);
      trace.name='Lamp signal traces';
      trace.position.set(0,6.85,1.64);
      trace.renderOrder=5;
      lamp.add(trace);
      // The base street materials are shared by all lamps. Tint just the active one.
      const enamel=pole.material.clone(),fixture=arm.material.clone();
      pole.material=enamel;arm.material=fixture;
      lamps.push({trace,enamel,fixture,glass:bulb.material,index});
    },
    restart(){startTime=undefined},
    update(ms,enabled,daytime){
      if(startTime===undefined)startTime=ms;
      const seconds=reduced.matches?0:(ms-startTime)*.001+.7;
      clock.value=seconds;
      for(const {trace,enamel,fixture,glass,index} of lamps){
        // Start at the corner lamp visible from the bus stop, then stagger the other lamps.
        const t=(seconds+(index-4)*3.075+16.4)%8.2;
        const envelope=enabled&&!reduced.matches
          ? T.MathUtils.smoothstep(t,.38,.95)*(1-T.MathUtils.smoothstep(t,2.38,3.24)) : 0;
        trace.visible=envelope>.01;
        trace.material.uniforms.intensity.value=envelope;
        trace.scale.setScalar(.82+.18*envelope);
        trace.rotation.y=index*.92+seconds*.19;
        enamel.emissive.copy(cobalt).multiplyScalar(envelope);
        fixture.emissive.copy(enamel.emissive);
        if(daytime)glass.color.set(0xb5bfbd);else glass.color.copy(warm).lerp(white,envelope);
      }
    }
  };
}

function shopMusic(){
  let audio,volume,timer,meter,beat=0,playing=false,muted=false,radio=false;
  const melody=[62,0,69,65,0,67,64,0,60,0,67,64,0,65,62,0];
  function note(midi,time,length,level,wave){
    const osc=audio.createOscillator(),gain=audio.createGain();
    osc.type=wave;osc.frequency.value=440*2**((midi-69)/12);
    gain.gain.setValueAtTime(.0001,time);gain.gain.exponentialRampToValueAtTime(level,time+.025);gain.gain.exponentialRampToValueAtTime(.0001,time+length);
    osc.connect(gain);gain.connect(volume);osc.start(time);osc.stop(time+length+.015);
    osc.onended=()=>{osc.disconnect();gain.disconnect()};
  }
  function tick(){
    if(!playing||audio.state!=='running')return;
    const t=audio.currentTime+.025,n=melody[beat%melody.length];
    if(n)note(n,t,.41,.20,'triangle');
    if(beat%4===0)note(beat%16<8?38:36,t,.7,.18,'sine');
    beat++;
  }
  return {
    get playing(){return playing && audio.state==='running'},
    levels(buffer){meter?.getByteFrequencyData(buffer)},
    toggle(){
      if(playing){muted=true;radio=false;this.stop()}
      else{muted=false;radio=true;this.play()}
    },
    play(){
      if(muted || (playing && audio.state==='running'))return;
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      if(!audio){
        audio=new Audio();volume=audio.createGain();volume.gain.value=.18;
        meter=audio.createAnalyser();meter.fftSize=1024;meter.smoothingTimeConstant=.73;
        volume.connect(meter);meter.connect(audio.destination);
      }
      audio.resume().catch(()=>this.stop());if(playing)return;
      playing=true;beat=0;volume.gain.setTargetAtTime(.18,audio.currentTime,.03);
      tick();timer=setInterval(tick,245);
    },
    update(distance){if(playing && !radio)volume.gain.setTargetAtTime(.34*clamp(1-distance/50,0,1),audio.currentTime,.1)},
    stop(){playing=false;clearInterval(timer);if(volume)volume.gain.setTargetAtTime(0,audio.currentTime,.03)}
  };
}

// Printed sleeves behind the glass. The shop can still be found and used
// when all promotional projections have disappeared.
function recordWindow(shop){
  const map=canvasArt(1868,712,(c,w,h)=>{
    const palette=['#da563e','#f1b455','#36344c','#96b6a6','#204656','#ebdab8'];
    const titles=['MONO','SUNDOWN','LOOP','BLUE','STEREO','RELAY'];
    function cover(x,y,size,i){
      c.save();c.translate(x,y);c.scale(size/100,size/100);
      rect(c,0,0,100,100,palette[i%6]);c.fillStyle=palette[(i+3)%6];
      if(i%3===0){
        c.beginPath();c.arc(47,49,37,0,Math.PI*2);c.fill();
        c.fillStyle=palette[(i+1)%6];c.beginPath();c.arc(47,49,10,0,Math.PI*2);c.fill();
      }else if(i%3===1){
        c.save();c.beginPath();c.rect(0,0,100,100);c.clip();
        c.rotate(-.55);for(let k=-6;k<=6;k++)c.fillRect(k*14,0,7,150);c.restore();
      }else{
        for(let k=0;k<7;k++)c.fillRect(10+k*12,15+Math.sin(k+i)*12,10,40+k*3);
      }
      rect(c,0,78,100,22,'#171b24');c.fillStyle='#f9ecce';c.font='bold 14px Arial';c.fillText(titles[i%6],6,94);
      c.restore();
    }
    const light=c.createLinearGradient(0,0,0,h);
    light.addColorStop(0,'#bd8152');light.addColorStop(.43,'#4f362b');light.addColorStop(1,'#1c2531');
    c.fillStyle=light;c.fillRect(0,0,w,h);
    for(let i=0;i<4;i++){
      const x=277+450*i;
      rect(c,x-156,23,312,10,'#ffebbd');
      const halo=c.createRadialGradient(x,27,0,x,27,260);
      halo.addColorStop(0,'#ffe6a880');halo.addColorStop(1,'#f6c38400');
      c.fillStyle=halo;c.fillRect(0,0,w,h);
    }
    [93,326,767,1000,1233].forEach((x,i)=>cover(x,83,187,[3,0,1,5,2][i]));
    for(let row=0;row<2;row++){
      const y=row?290:474;
      rect(c,15,y+132,1795,14,'#291c1a');
      for(let i=0;i<15;i++)cover(46+i*110,y+18,98,i+row*7);
    }
    for(const x of [0,607,1203,1837])rect(c,x,0,18,h,'#192831');
    c.fillStyle='rgba(180,228,245,.102)';
    for(const x of [-80,489,624,1182]){
      c.beginPath();c.moveTo(x,0);c.lineTo(x+78,0);c.lineTo(x+412,h);c.lineTo(x+326,h);c.fill();
    }
  });
  return print(shop,'Record shop / window display',-1.67,2.06,.366,9.29,3.54,map);
}

export async function buildStreet(scene,camera,canvas,manager,changeTier,inspectPoster,textureProgress){
  const loader=new T.TextureLoader(manager);
  let decoded=0;
  const textures=Object.fromEntries(await Promise.all(names.map(async name=>{
    const t=await loader.loadAsync('assets/street/'+name+(name==='title-strip'?'.jpg':'.png'));t.colorSpace=T.SRGBColorSpace;
    textureProgress(++decoded,names.length);
    return [name,t];
  })));
  const images=Object.fromEntries(Object.entries(textures).map(([k,t])=>[k,t.image]));
  let collected=false,tier='free',lastPhase=-1;
  try{collected=localStorage.getItem(saveKey)==='1'}catch{}
  const root=cluster(scene,'Nightshift district',0,0,0);
  const interact=[],posters=[],channels=[],popupSigns=[],works=[];
  const music=shopMusic(),projection=projectionSystem();
  const floating=spatialAds(root,images);
  const plusAds=createPlusAds(root,images);
  posters.push(...floating.faces);
  popupSigns.push(...floating.faces);
  // Keep projected light separate from the permanent wall, including on quality changes.
  const exhibits=[
    [127,'spiral','#e3ff62','ORBITAL','FREQUENCY STUDIES'],
    [90,'party','#ffaf68','GAME HUB','LATE NIGHT ARCADE'],
    [103,'green','#5dff98','OPEN CIRCUIT','DIGITAL EXCHANGE'],
    [129,'magenta','#ff4199','NIGHT SIGNAL','AFTER DARK BROADCAST'],
    [125,'violet','#ae94ff','NIGHT DRIVE','STEREO TRANSMISSION'],
    [89,'arrows','#ff8653','TRANSFER','EASTBOUND SERVICE'],
    [94,'smiles','#85a9ff','DOUBLE SMILE','INDEPENDENT SOUND'],
    [128,'zone','#bb9aff','VR ZONE','VIRTUAL ENTERTAINMENT'],
    [88,'diner','#ffb77a','NEON DINER','ALL NIGHT SERVICE'],
    [92,'amber','#ffa454','RETROFUTURISM','OPEN ARCHIVE'],
    [124,'magenta','#ff559f','NIGHT SIGNAL','BROADCAST STATION'],
    [104,'spiral','#deff5f','ORBITAL','OPTICAL RESEARCH'],
    [130,'party','#fe9d66','GAME HUB','LATE NIGHT ARCADE'],
    [87,'green','#65ff9c','OPEN CIRCUIT','DIGITAL EXCHANGE'],
    [113,'desktop','#85bfff','DESKTOP','NETWORK ACCESS'],
    [72,'noise','#90a5ff','INTERFERENCE','SIGNAL MONITOR'],
    [122,'smiles','#77aaff','DOUBLE SMILE','INDEPENDENT SOUND']
  ];
  for(const [i,[slot,name,accent,title,caption]] of exhibits.entries()){
    const wall=projection.mount(root,slot),[, , , ,sw,sh]=facadeSlots[slot];
    if(name==='desktop')continue;
    const w=sw-.38,h=sh-.42;
    const map=canvasArt(Math.min(1700,Math.round(640*w/h)),640,(c,width,height)=>{
      rect(c,0,0,width,height,'#080910');
      const signArt=images['sign-'+name];
      if(signArt){
        art(c,signArt,width*.05,height*.09,width*.90,height*.80);
      }else if(name==='spiral'||name==='arrows'||name==='smiles'){
        // Keep the center of the symbol clear, with marginal type anchored to the architecture.
        const field=height*.80;
        art(c,images[name],-.02*width,height*.07,width*1.04,field);
        type(c,title,20,height*.95,Math.min(57,width*.10),accent);
      }else{
        art(c,images[name],0,height*.06,width,height*.85);
      }
      const gap=Math.max(12,width*.023);
      c.font='bold 17px monospace';c.fillStyle=accent;
      c.fillText('NS–'+String(slot).padStart(3,'0'),gap,27);
      c.textAlign='right';c.fillText(caption,width-gap,27,Math.max(width*.60,60));c.textAlign='left';
      rect(c,gap,height-12,width*.12,2,accent);rect(c,width-gap-width*.055,height-12,width*.055,2,accent);
    });
    if(name!=='noise' && !works.some(work=>work.name===name)){
      works.push({name,title,caption,accent,artwork:map.image});
    }
    const returnMap=slot===127?cornerPrint(images.spiral,'FM 07','ORBITAL RADIO',accent):null;
    const channel=projection.install(wall,'Broadcast',w,h,map,accent,i+1,{returnMap,bounce:[127,90,125,103].includes(slot)?78:0});
    channels.push(channel);posters.push(channel.face);
    channel.slot=slot;
    if(images['sign-'+name])popupSigns.push(channel.face);
    if(channel.sideFace)posters.push(channel.sideFace);
  }
  // Pools of light tie the street furniture to the ground without shadow maps.
  const glow=canvasArt(128,128,(c,w,h)=>{
    const grad=c.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0,'rgba(250,190,110,.46)');grad.addColorStop(.5,'rgba(244,165,105,.17)');grad.addColorStop(1,'rgba(244,165,105,0)');
    c.fillStyle=grad;c.fillRect(0,0,w,h);
  });
  const traces=lampTraces();
  const lamps=[];
  const lampGlow=new T.SpriteMaterial({map:glow,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.86});
  const poolMat=new T.MeshBasicMaterial({map:glow,transparent:true,depthWrite:false});
  for(let i=0;i<9;i++){
    const lamp=cluster(root,'Streetlight',-107+i*28,i%2?-13:8.5,i%2?0:Math.PI);
    lamps.push(lamp);
    box(lamp,'Lamp foot',0,.70,0,.45,.52,.45,'#54606a');
    const pole=box(lamp,'Pole',0,3.8,0,.14,6.75,.14,'#394b56');
    const arm=box(lamp,'Arm',0,7.13,.81,.16,.12,1.76,'#495a61');
    const bulb=model(lamp,'Lamp',0,7.03,1.7,new T.BoxGeometry(.72,.15,1.2),new T.MeshBasicMaterial({color:0xffb8a4}));
    const halo=new T.Sprite(lampGlow);halo.position.set(0,6.95,1.7);halo.scale.set(4.3,3,1);lamp.add(halo);
    traces.attach(lamp,pole,arm,bulb,i);
    const pool=model(lamp,'Light pool',0,.471,2.0,new T.PlaneGeometry(9,13),poolMat);pool.rotation.x=-Math.PI/2;
  }
  // A physical ticket at the bus stop is the first thing visible from the spawn.
  const stop=cluster(root,'Old Town bus stop',18.5,4.9,1.74);
  box(stop,'Bus stop post',0,2.15,-.13,.22,4.3,.22,'#475a59');
  box(stop,'Bus stop frame',0,2.48,0,2.95,3.45,.16,'#22313d');
  const tickets=[false,true].map(done=>canvasArt(680,790,(c,w,h)=>{
    rect(c,0,0,w,h,paper);rect(c,0,0,w,108,ink);
    type(c,'OLD TOWN',35,76,53,paper);type(c,'BUS STOP   /   04',381,69,29,mint);
    type(c,'Nightshift Records',35,214,65,ink);type(c,'RESERVED RECORD / PICKUP SLIP',38,278,31,ink);
    rect(c,35,318,610,4,ink);rect(c,36,347,234,150,'#101523');art(c,images.smiles,36,347,234,150);
    type(c,'Look for the',296,393,36,ink,false);type(c,'two smiley faces.',296,448,40,ink);
    type(c,'Pick up your record at the shop.',36,558,37,ink);barcode(c,38,599,52,ink);
    type(c,done?'COLLECTED':'ON HOLD',400,646,35,done?'#ad4431':'#455947');
    rect(c,0,689,w,101,done?coral:mint);type(c,done?'RETURN SLIP TO PLAY AGAIN':'↑   FOLLOW MAIN STREET',34,755,37,ink);
  }));
  const ticket=print(stop,'Pickup slip',0,2.48,.095,2.82,3.31,tickets[0]);

  const signal=projection.mount(root,126);
  const signalMaps=[false,true].map(address=>canvasArt(1440,620,(c,w,h)=>{
    rect(c,0,0,w,h,'#e45948');
    c.save();c.beginPath();c.rect(0,0,w,h);c.clip();
    c.fillStyle='#251e28';c.beginPath();c.ellipse(1043,282,326,326,0,0,Math.PI*2);c.fill();
    for(let r=58;r<325;r+=5){c.beginPath();c.arc(1043,282,r,0,Math.PI*2);c.strokeStyle=r%2?'#45313b':'#392932';c.lineWidth=1.3;c.stroke()}
    c.beginPath();c.arc(1043,282,90,0,Math.PI*2);c.fillStyle='#f3dcb7';c.fill();
    c.beginPath();c.arc(1043,282,9,0,Math.PI*2);c.fillStyle=ink;c.fill();c.restore();
    type(c,'NIGHTSHIFT RECORDS     /     OLD TOWN',33,51,30,ink);
    rect(c,31,68,620,3,ink);type(c,'AFTER',24,245,174,ink);type(c,'HOURS',24,397,174,ink);
    type(c,address?'07 OLD STREET':'DOUBLE SMILE PRESSING',34,484,42,ink);
    rect(c,0,545,w,75,'#211e27');art(c,images.smiles,19,548,94,67);
    type(c,address?'PICKUP WINDOW ON THE LEFT':'LOOK FOR THE TWO SMILEY FACES',124,596,34,paper);
    type(c,'SIDE A   /   33 RPM',1090,592,28,paper);
  }));
  const keyScreen=projection.install(signal,'Double smile broadcast',14.03,7.35,signalMaps[0],coral,21,{
    bounce:155,returnMap:cornerPrint(images.smiles,'SIDE A','NIGHTSHIFT RECORDS',coral)
  });
  posters.push(keyScreen.face,keyScreen.sideFace);
  const terminal=box(stop,'Ticket terminal',0,.83,0,2.95,.63,.16,'#22313d');
  const tuner=print(stop,'Plus access button',0,.83,.10,2.8,.53,plaque('VIEW PLUS','QUIETER STREETS',mint,ink));
  interact.push({mesh:tuner,run:()=>changeTier('pro')});

  const shop=cluster(root,'07 Old Street - Nightshift Records',-28,-14.8,.02);
  box(shop,'Shop',0,3.05,-1.2,13.4,6.1,2.4,'#233237');
  box(shop,'Store sign',0,4.89,.12,13.15,1.73,.25,'#593c31');
  const fascia=canvasArt(1500,220,(c,w,h)=>{rect(c,0,0,w,h,'#ece2c4');type(c,'NIGHTSHIFT',32,158,138,ink);type(c,'RECORDS',893,151,80,ink);rect(c,1324,0,176,h,coral);type(c,'07',1345,154,108,ink)});
  popupSigns.push(print(shop,'Storefront and address',0,4.9,.26,12.93,1.69,fascia));
  box(shop,'Awning',0,3.94,.63,13.5,.24,1.6,'#af6e50');
  box(shop,'Display window',-1.67,2.06,.08,9.34,3.56,.17,'#172b32');
  for(const x of [-6.22,-3.26,-.28,2.89])box(shop,'Window mullion',x,2.08,.29,.08,3.57,.09,'#718579');
  const shelfColors=['#c88156','#d7bd79','#6f9b9b','#b25f63','#688d74','#da9968'];
  for(let i=0;i<30;i++){
    const row=Math.floor(i/15),x=-5.93+i%15*.55,y=1.16+row*.92;
    box(shop,'Display sleeve',x,y,.21,.45,.61,.07,shelfColors[(i*7+row)%6]);
  }
  for(const y of [.82,1.74])box(shop,'Wooden shelf',-2.0,y,.30,8.5,.09,.17,'#865b44');
  const decal=canvasArt(480,290,(c,w,h)=>{rect(c,0,0,w,h,ink);art(c,images.smiles,0,0,w,h)});
  print(shop,'Double smile decal',2.01,3.12,.40,1.15,.70,decal);
  const cover=canvasArt(480,480,(c,w,h)=>{rect(c,0,0,w,h,'#171b2a');type(c,'Nightshift Records',22,56,37,paper);art(c,images.smiles,-10,65,500,310);rect(c,0,380,w,100,mint);type(c,'PICK UP RECORD',18,448,43,ink)});
  box(shop,'Pickup rack',4.63,1.05,.53,2.7,1.73,.93,'#685548');
  const sleeve=print(shop,'Reserved record',4.62,2.25,1.03,1.69,1.69,cover);
  const receipt=print(shop,'Pickup receipt',4.63,1.63,1.02,2.48,.71,plaque('COLLECTED','NOW PLAYING   /   07',paper,ink));
  const promo=projection.install(shop,'Window promotion',8.65,2.99,canvasArt(1050,360,(c,w,h)=>{
    rect(c,0,0,w,h,'#171326');art(c,images.smiles,0,0,404,h);type(c,'AFTER HOURS',388,160,80,paper);type(c,'NEW RELEASE    /    SIDE A',395,228,37,'#bbabc9');rect(c,390,272,615,4,coral);
  }), '#a599ee',22,{x:-1.6,y:2.26,z:.40,shallow:true});
  posters.push(promo.face);
  // Physical selector sits next to the rack, accessible in every quality tier.
  const selectors=[];
  for(const [i,key] of ['free','pro','ultra'].entries()){
    const label={free:'FREE',pro:'PLUS',ultra:'PRO'}[key];
    const off=plaque(label,'TAP TO SWITCH',ink,paper),on=plaque(label,'CURRENT SETTING',mint,ink);
    const panel=print(shop,'Quality '+label,3.50+i*1.16,.89,1.03,1.10,.41,off);
    selectors.push({panel,key,off,on});interact.push({mesh:panel,run:()=>changeTier(key)});
  }
  function sync(){
    ticket.material.map=tickets[+collected];sleeve.visible=!collected;receipt.visible=collected;
  }
  function setCollected(next){
    collected=next;try{localStorage.setItem(saveKey,next?'1':'0')}catch{}
    sync();if(next)music.play();else music.stop();
  }
  interact.push({mesh:sleeve,run:()=>{if(!collected)setCollected(true)}},{mesh:receipt,run:()=>music.play()},{mesh:ticket,run:()=>{if(collected)setCollected(false)}});
  sync();
  const ray=new T.Raycaster(),point=new T.Vector2(),location=new T.Vector3();
  function pick(x,y){
    const bounds=canvas.getBoundingClientRect();
    point.set(2*(x-bounds.left)/bounds.width-1,1-2*(y-bounds.top)/bounds.height);
    ray.setFromCamera(point,camera);ray.far=6.4;
    const visible=interact.filter(a=>a.mesh.visible && a.mesh.parent.visible);
    const hit=ray.intersectObjects(visible.map(a=>a.mesh),false)[0];
    if(hit)return visible.find(a=>a.mesh===hit.object);
    ray.far=24;
    const exhibit=ray.intersectObjects(posters.filter(p=>p.parent.visible),false)[0];
    if(exhibit){
      const close=floating.closeAction(exhibit);
      return {mesh:exhibit.object,close,run:close || (()=>inspectPoster(exhibit.object))};
    }
  }
  let tap;
  canvas.addEventListener('pointerdown',e=>{
    tap=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null;
    if(collected)music.play();
  });
  canvas.addEventListener('pointermove',e=>{
    if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap=null;
    if(e.pointerType==='mouse')canvas.style.cursor=pick(e.clientX,e.clientY)?'pointer':'';
  });
  canvas.addEventListener('pointercancel',()=>tap=null);
  canvas.addEventListener('pointerup',e=>{
    if(tap?.id!==e.pointerId)return;
    tap=null;
    const target=pick(e.clientX,e.clientY);
    if(!inspectPoster(null) || target?.close)target?.run();
  });
  window.addEventListener('keydown',e=>{
    if(collected)music.play();
    if(e.code==='KeyE'&&!e.repeat){const r=canvas.getBoundingClientRect();pick(r.left+r.width/2,r.top+r.height/2)?.run()}
  });
  // The final advertising panel plays a four-second excerpt of the supplied title reel.
  const filmPanel=projection.install(projection.mount(root,132),'Pixel title channel',16.0,4.35,textures['title-strip'],'#c6abff',23);
  filmPanel.setFrame(0,3,5,4);channels.push(filmPanel);posters.push(filmPanel.face);
  // The packed asset names predate the current Free / Plus / Pro labels.
  const plusSlots=new Set([127,90,88,103]);
  const stock=recordWindow(shop);
  const mounts=root.children.filter(o=>o.name.startsWith('Building facade /'));
  function setTier(value){
    tier=value;
    projection.setTier(tier);
    plusAds.setTier(tier);
    traces.restart();
    const broadcast=tier==='free', daytime=tier==='ultra';
    for(const wall of mounts)wall.visible=broadcast;
    for(const channel of channels){
      const enabled=broadcast || (!daytime && plusSlots.has(channel.slot));
      channel.panel.visible=channel.panel.parent.visible=enabled;
    }
    keyScreen.panel.visible=signal.visible=!daytime;
    promo.panel.visible=broadcast;
    terminal.visible=tuner.visible=broadcast;
    stock.visible=!broadcast;
    lamps[3].position.x=broadcast?-23:-18.7;
    stop.scale.setScalar(broadcast?1:.74);
    stop.position.y=broadcast?0:.42;
    poolMat.visible=!daytime;
    lampGlow.visible=tier==='pro';
    for(const s of selectors)s.panel.material.map=s.key===tier?s.on:s.off;
  }
  function update(ms){
    projection.update(ms);
    plusAds.update(ms);
    floating.update(ms,tier==='free',camera);
    traces.update(ms,tier==='free',tier==='ultra');
    const phase=tier==='free'?Math.floor(ms/2800)%2:0;
    if(phase!==lastPhase){lastPhase=phase;keyScreen.setMap(signalMaps[phase])}
    if(tier==='free'){const frame=Math.floor(ms/200)%20;filmPanel.setFrame(frame%5,3-Math.floor(frame/5),5,4)}
    if(collected)music.update(camera.position.distanceTo(sleeve.getWorldPosition(location)));
  }
  // Test the player's footprint against each object's local ground rectangle.
  const obstacles=[
    [stop,-1.48,1.48,-.15,.12],
    [shop,-6.7,6.7,-2.4,.30],
    [shop,3.25,6.04,.12,1.06,shop.getObjectByName('Pickup rack')]
  ];
  function canStand(x,z){
    for(const [obj,x0,x1,z0,z1,fixture] of obstacles){
      if (!obj.visible || fixture?.visible === false) continue;
      const dx=x-obj.position.x,dz=z-obj.position.z;
      const co=Math.cos(obj.rotation.y),si=Math.sin(obj.rotation.y);
      const lx=(co*dx-si*dz)/obj.scale.x,lz=(si*dx+co*dz)/obj.scale.z;
      if(lx>x0-.30 && lx<x1+.30 && lz>z0-.30 && lz<z1+.30)return false;
    }
    if(tier!=='free' && lamps.some(l=>Math.hypot(x-l.position.x,z-l.position.z)<.45))return false;
    return true;
  }
  root.traverse(o=>{if(o.isMesh)o.layers.enable(1)});
  return {setTier,update,canStand,popupSigns,plusAds,works,music,get collected(){return collected}};
}
