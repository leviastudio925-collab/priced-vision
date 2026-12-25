import * as T from 'three';

// All projections use the same six prints. A black atlas and additive light
// leave the material of the receiving surface visible between the letters.
function printAtlas(images){
  const canvas=document.createElement('canvas'),w=640,h=384;
  canvas.width=3*w;canvas.height=2*h;
  const c=canvas.getContext('2d');
  c.fillStyle='black';c.fillRect(0,0,canvas.width,canvas.height);
  function cell(id,draw){
    c.save();c.translate(id%3*w,Math.floor(id/3)*h);
    c.beginPath();c.rect(0,0,w,h);c.clip();
    draw();c.restore();
  }
  function label(text,x,y,size,color,width){
    c.font='900 '+size+'px Arial,sans-serif';c.fillStyle=color;
    c.fillText(text,x,y,width);
  }
  function sign(name,x,y,width,height){
    c.shadowColor='#ac76ff';c.shadowBlur=19;
    c.drawImage(images[name],x,y,width,height);
  }
  cell(0,()=>sign('sign-zone',46,60,548,264));
  cell(1,()=>{
    // Use the record sleeve motif as the alley's recurring signal.
    c.save();c.filter='brightness(2.6)';c.shadowColor='#3cb9ff';c.shadowBlur=12;
    c.drawImage(images.smiles,169,42,458,451,28,50,277,275);c.restore();
    c.transform(1,0,-.12,1,24,0);
    label('DOUBLE',312,178,72,'#80ebff',271);
    label('SMILE',312,258,91,'#b0d5ff',271);
    c.fillStyle='#729eff';c.fillRect(316,111,259,5);
    label('NIGHTSHIFT   /   07',316,299,24,'#82aaff',258);
  });
  cell(2,()=>{
    c.drawImage(images.magenta,42,13,556,361);
    label('NIGHT SIGNAL',82,109,29,'#ff9cdb',299);
  });
  cell(3,()=>{
    c.drawImage(images.spiral,135,0,530,533,45,44,288,289);
    label('ORBITAL',348,168,63,'#e6fa77',240);
    label('FM 07',348,251,82,'#d3fc65',235);
    c.fillStyle='#c4e74f';c.fillRect(350,272,227,7);
  });
  cell(4,()=>sign('sign-diner',109,32,422,320));
  cell(5,()=>sign('sign-party',41,80,558,222));
  const atlas=new T.CanvasTexture(canvas);
  atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4;
  return atlas;
}

const signalShader=`
  uniform sampler2D ghostAtlas;
  uniform float ghostTime;
  float ghostHash(float x){return fract(sin(x*12.82)*14937.41);}
  vec3 readInk(vec2 uv,float id){
    vec2 sampleUV;
    if(id<0.){
      vec2 size=vec2(512.,928.),centre=vec2(256.,620.);
      vec2 p=uv*size-centre;
      float angle=.16*max(ghostTime,0.)*(1.-smoothstep(208.,238.,length(p)));
      vec2 record=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p;
      sampleUV=clamp((record+centre)/size,.001,.999);
    }else{
      vec2 tile=vec2(mod(id,3.),1.-floor(id/3.));
      sampleUV=(tile+clamp(uv,.019,.981))/vec2(3.,2.);
    }
    return texture2D(ghostAtlas,sampleUV).rgb;
  }
  vec3 transmission(vec2 uv,float id,float seed,float gain){
    // Stagger short dropouts. Only a narrow group of rows loses sync at once.
    float t=max(ghostTime,0.)+seed*1.137;
    float cycle=t/(3.35+ghostHash(seed)*1.81);
    float phase=fract(cycle);
    float glitch=step(0.,ghostTime)*smoothstep(.015,.036,phase)*(1.-smoothstep(.074,.13,phase));
    float row=ghostHash(floor(uv.y*52.)+floor(19.*t)*.123+seed);
    float line=.23+.53*ghostHash(floor(cycle)+seed);
    float strip=1.-smoothstep(.048,.155,abs(uv.y-line));
    float tear=glitch*(strip+.18*step(.87,row));
    float roll=1.-smoothstep(.0,.075,abs(fract(uv.y-t*.25)-.5));
    float scan=uv.y*96.;
    float raster=cos(scan*6.28318)*(1.-smoothstep(.22,.57,fwidth(scan)));
    float shift=.0035+.017*tear;
    vec2 q=uv+vec2((row-.47)*tear*.135,0.);
    vec3 ink=readInk(q,id);
    vec3 split=readInk(q+vec2(shift,0.),id);
    ink.r=split.r;
    // A second, desynchronised print hangs slightly above the live one.
    vec2 trail=vec2(.028+.007*sin(t*1.31)+.039*glitch,.022+.005*sin(t*.72));
    vec3 echo=readInk(uv-trail-vec2(tear*.047,0.),id);
    float energy=max(echo.r,max(echo.g,echo.b));
    vec3 tint=mod(id,2.)<.5?vec3(.056,.84,1.):vec3(.77,.13,1.);
    vec3 light=ink*(.83+.17*raster+.31*roll-.37*tear+.055*sin(t*1.48));
    light+=tint*energy*(.27+.38*glitch+.14*roll);
    light+=vec3(.05,.55,1.)*tear*step(.65,row)*.14;
    vec2 edge=smoothstep(vec2(.0),vec2(.063),min(uv,1.-uv));
    return light*gain*edge.x*edge.y;
  }
`;

// World-space coordinates measured on the packed Plus mesh. The light falls
// on the shutter slats, glass, and building returns without a new solid panel.
// x, y, z, width, height, atlas cell, exposure
const walls=[
  [9.8,6.43,21.9,9.3,5.7,0,.72],
  [-47.,8.4,20.4,16.4,9.4,2,.49],
  [86.45,15.1,23.5,11.7,7.25,1,.56],
  [-32.2,11.2,-26.7,12.,5.35,1,.78],
  [-90.6,13.9,-24.3,13.8,10.7,4,.52],
  [50.7,4.33,-25.4,6.47,4.96,5,.72]
];
const wallShader=`
  uniform vec4 printBox[${walls.length}],printSettings[${walls.length}];
  vec3 castPrint(vec3 p,vec3 n){
    if(n.z<.28 || p.y<1.8 || p.y>20. || abs(p.z)>33.)return vec3(0.);
    for(int i=0;i<${walls.length};i++){
      vec4 box=printBox[i],config=printSettings[i];
      vec2 uv=(p.xy-box.xy)/box.zw;
      float dz=abs(p.z-config.x);
      if(dz>3.35 || max(abs(uv.x),abs(uv.y))>.5)continue;
      uv.x*=-sign(p.z);
      float falloff=1.-smoothstep(1.3,3.35,dz);
      return transmission(uv+.5,config.y,config.z,n.z*config.w*falloff);
    }
    return vec3(0.);
  }
`;

// A small illuminated poster and a low seat at the bend east of the record shop.
function cornerStop(parent,images,clock){
  const stop=new T.Group();stop.name='Night Drive / corner lightbox';
  stop.position.set(10.1,.758,-24.65);stop.rotation.y=.43;parent.add(stop);
  stop.scale.setScalar(.94);

  // One instanced draw for the folded metal frame, plinth and timber seat.
  const steel=0x344051,edge=0x718297;
  const parts=[
    [0,.14,0,3.48,.28,1.14,steel],[0,.43,0,2.8,.36,.68,steel],
    [0,3.28,0,3.10,5.48,.48,steel],[0,6.03,0,3.23,.10,.63,edge],
    [0,.67,0,3.16,.09,.57,edge]
  ];
  for(const side of [-1,1]){
    parts.push([side*1.55,3.34,0,.065,5.36,.54,edge],
      [-3.85+side*1.52,.34,.27,.18,.68,1.07,steel]);
  }
  for(let i=0;i<6;i++)parts.push([-3.85,.71,-.25+i*.207,4.13,.13,.18,0xb37554]);
  for(let i=0;i<3;i++)parts.push([-3.85,1.12+i*.22,-.32,4.13,.19,.12,0xbb805d]);
  for(const x of [-5.37,-2.33])parts.push([x,.94,-.42,.14,1.42,.14,steel]);
  const frame=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.63}),parts.length);
  parts.forEach(([x,y,z,w,h,d,color],i)=>{
    frame.setMatrixAt(i,new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
    frame.setColorAt(i,new T.Color(color));
  });
  stop.add(frame);

  const poster=document.createElement('canvas');
  poster.width=512;poster.height=928;
  const c=poster.getContext('2d');
  const dusk=c.createLinearGradient(0,0,0,928);
  dusk.addColorStop(0,'#101730');dusk.addColorStop(.34,'#573284');dusk.addColorStop(.73,'#211547');dusk.addColorStop(1,'#10152c');
  c.fillStyle=dusk;c.fillRect(0,0,512,928);
  c.fillStyle='#b6ffff';c.font='bold 26px monospace';c.fillText('NIGHTSHIFT',32,53);
  c.fillStyle='#ff8ca8';c.fillText('FM  07',380,53);
  c.fillRect(34,77,444,3);
  // Recolour the supplied spiral as a record, preserving its LED pattern.
  c.save();
  c.filter='hue-rotate(126deg) brightness(1.4)';
  c.drawImage(images.spiral,135,0,530,533,49,101,414,414);
  c.restore();
  c.fillStyle='#ff6791';c.beginPath();c.arc(256,308,52,0,2*Math.PI);c.fill();
  c.fillStyle='#2a1449';c.beginPath();c.arc(256,308,11,0,2*Math.PI);c.fill();
  c.save();c.translate(20,0);c.transform(1,-.074,-.15,1,96,0);
  c.font='900 143px Arial';
  for(const [word,y] of [['NIGHT',651],['DRIVE',780]]){
    c.fillStyle='#ff4e89';c.fillText(word,16,y+8,434);
    c.fillStyle='#fff2da';c.fillText(word,9,y,434);
  }
  c.restore();
  for(let i=0;i<61;i++){
    const h=8+Math.abs(Math.sin(i*.33)*Math.cos(i*.72))*65;
    c.fillStyle=i%8<4?'#85edf9':'#e591fe';c.fillRect(44+7*i,861-h/2,4,h);
  }
  const art=new T.CanvasTexture(poster);art.colorSpace=T.SRGBColorSpace;art.anisotropy=4;
  const screen=new T.ShaderMaterial({
    uniforms:{ghostAtlas:{value:art},ghostTime:clock},
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:signalShader+`
      varying vec2 st;
      void main(){
        vec3 light=transmission(st,-1.,15.,.83);
        gl_FragColor=vec4(light+vec3(.009,.012,.038),1.);
        #include <colorspace_fragment>
      }`
  });
  const face=new T.PlaneGeometry(2.92,5.15);
  for(const side of [-1,1]){
    const panel=new T.Mesh(face,screen);
    panel.position.set(0,3.35,side*.247);
    if(side<0)panel.rotation.y=Math.PI;
    stop.add(panel);
  }

  const pool=new T.Mesh(new T.PlaneGeometry(15,9),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;
      void main(){
        vec2 p=(st-.5)*vec2(15.,-9.)-vec2(1.5,0.);
        float glow=pow(max(0.,1.-length(p/vec2(5.8,4.4))),2.);
        vec2 foot=max(abs(p)-vec2(1.63,.45),0.);
        vec2 seat=max(abs(p+vec2(3.85,-.27))-vec2(1.72,.38),0.);
        float shade=.74*exp(-5.*dot(foot,foot))+.46*exp(-3.*dot(seat,seat));
        float opacity=min(.96,shade+.42*glow);
        vec3 light=vec3(.21,.11,.64)*.42*glow*(1.-shade);
        gl_FragColor=vec4(light/max(opacity,.001),opacity);
        #include <colorspace_fragment>
      }`
  }));
  pool.rotation.x=-Math.PI/2;pool.position.set(-1.5,.016,0);stop.add(pool);
}

export function createPlusAds(parent,images){
  const group=new T.Group();group.name='Plus / street projections';group.visible=false;
  parent.add(group);
  const shared={ghostTime:{value:0},ghostAtlas:{value:null}};
  cornerStop(group,images,shared.ghostTime);
  const wallUniforms={
    printBox:{value:walls.map(([x,y,z,w,h])=>new T.Vector4(x,y,w,h))},
    printSettings:{value:walls.map(([x,y,z,w,h,id,power],i)=>new T.Vector4(z,id,i+1,power))}
  };
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Project onto the asphalt between its reflector and the painted road lines.
  // Back-face culling keeps these out of the mirror camera under the road.
  const patches=[
    [18.15,.30,1.67,5.1,8.4,1,.54],
    [-29.6,-8.,-.33,8.5,6.5,3,.39],
    [-79.5,2.,1.53,7.,9.5,4,.45],
    [64.,.85,-1.63,6.5,9.2,2,.38],
    [113.,-6.2,-1.48,7.7,8.8,0,.44]
  ];
  for(const [i,[x,z,yaw,w,d,id,gain]] of patches.entries()){
    const ink=new T.ShaderMaterial({
      uniforms:{...shared,art:{value:id},seed:{value:i+8},gain:{value:gain}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 st; varying float dist;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          st=uv;dist=-eye.z;gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:signalShader+`
        varying vec2 st; varying float dist;
        uniform float art,seed,gain;
        void main(){
          vec2 uv=st;
          float grain=ghostHash(dot(floor(st*vec2(366.,512.)),vec2(31.,79.)));
          uv.x+=.0028*sin(uv.y*74.+uv.x*7.)+.002*(grain-.5);
          float fade=smoothstep(1.,3.,dist)*(1.-smoothstep(23.,45.,dist));
          vec3 light=transmission(uv,art,seed,gain*fade*(.77+.4*grain));
          gl_FragColor=vec4(light,1.);
          #include <colorspace_fragment>
        }`
    });
    const plane=new T.Mesh(new T.PlaneGeometry(w,d),ink);
    plane.name='Asphalt / projected print '+(i+1);
    plane.rotation.set(-Math.PI/2,yaw,0,'YXZ');plane.position.set(x,.464,z);
    plane.renderOrder=1;group.add(plane);
  }
  // The wet street only mirrors layer 1. Feed it the same moving prints at
  // their wall positions without drawing all the high-detail buildings twice.
  for(const [index,[x,y,z,w,h,id,power]] of walls.entries()){
    const reflected=new T.Mesh(new T.PlaneGeometry(w,h),new T.ShaderMaterial({
      uniforms:{...shared,art:{value:id},seed:{value:index+1},gain:{value:power*.68}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 st;
        void main(){
          st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:signalShader+`
        varying vec2 st;uniform float art,seed,gain;
        void main(){
          gl_FragColor=vec4(transmission(st,art,seed,gain),1.);
          #include <colorspace_fragment>
        }`
    }));
    reflected.name='Plus / reflected print '+(index+1);
    reflected.rotation.y=z>0?Math.PI:0;reflected.position.set(x,y,z);
    reflected.layers.set(1);group.add(reflected);
  }
  return {
    apply(shader){
      Object.assign(shader.uniforms,shared,wallUniforms);
      shader.fragmentShader=signalShader+wallShader+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`outgoingLight+=castPrint(p,n);
        #include <opaque_fragment>`);
    },
    setTier(tier){
      group.visible=tier==='pro'; // internal asset key for Plus
      if(group.visible&&!shared.ghostAtlas.value)shared.ghostAtlas.value=printAtlas(images);
    },
    update(ms){
      if(group.visible)shared.ghostTime.value=reduced.matches?-1:ms*.001;
    }
  };
}
