import * as T from 'three';
import {mergeGeometries} from 'vendor/utils/BufferGeometryUtils.js';

// Permanent street, shared by Plus (pro) and Pro (ultra). All distances are in world units.
function randomStream(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// A seamless multiscale noise texture. The fine channel is used for aggregate, the
// broad one for water marks. Mipmaps keep distant surfaces quiet while walking.
function grainMap(){
  const random=randomStream(129),n=512,data=new Uint8Array(n*n*4);
  const waves=[4,8,16,32,64].map(size=>{
    const values=Float32Array.from({length:size*size},random);
    return (x,y)=>{
      x*=size/n;y*=size/n;
      const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
      const row=r=>T.MathUtils.lerp(values[r*size+i],values[r*size+(i+1)%size],u);
      return T.MathUtils.lerp(row(j),row((j+1)%size),v);
    };
  });
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4;
    data[i]=random()*255;
    data[i+1]=waves.reduce((s,f)=>s+f(x,y),0)*51;
    data[i+2]=waves[0](x,y)*255;
    data[i+3]=255;
  }
  const t=new T.DataTexture(data,n,n);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
}

// The building export has one untextured material for stone, shutters, metal,
// neon tubing and appliances. Split by connected surfaces without extra draw calls.
function classifySurfaces(mesh){
  const g=mesh.geometry;
  if(g.hasAttribute('finish'))return;
  const pos=g.attributes.position,indices=g.index.array,n=pos.count;
  const parents=new Int32Array(n),bounds=new Float32Array(6*n),tags=new Uint8Array(n);
  function find(i){
    while(i!==parents[i])i=parents[i]=parents[parents[i]];
    return i;
  }
  for(let i=0;i<n;i++)parents[i]=i;
  for(let i=0;i<indices.length;i+=3){
    const p=find(indices[i]);
    parents[find(indices[i+1])]=p;
    parents[find(indices[i+2])]=p;
  }
  const v=new T.Vector3();
  for(let i=0;i<n;i++){
    const j=find(i),k=j*6;
    parents[i]=j;
    v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    if(!tags[j]){
      tags[j]=1;
      bounds[k]=bounds[k+3]=v.x;
      bounds[k+1]=bounds[k+4]=v.y;
      bounds[k+2]=bounds[k+5]=v.z;
    }else{
      bounds[k]=Math.min(bounds[k],v.x);bounds[k+3]=Math.max(bounds[k+3],v.x);
      bounds[k+1]=Math.min(bounds[k+1],v.y);bounds[k+4]=Math.max(bounds[k+4],v.y);
      bounds[k+2]=Math.min(bounds[k+2],v.z);bounds[k+5]=Math.max(bounds[k+5],v.z);
    }
  }
  for(let i=0;i<n;i++){
    if(!tags[i])continue;
    const k=i*6,w=bounds[k+3]-bounds[k],h=bounds[k+4]-bounds[k+1],d=bounds[k+5]-bounds[k+2];
    const x=bounds[k]+w*.5,y=bounds[k+1]+h*.5,z=bounds[k+2]+d*.5;
    const span=Math.max(w,d),thin=Math.min(w,d);
    if(z>19&&z<20.5&&x>-.5&&x<24&&y>14.85&&y<19.3&&d<1.8)tags[i]=5; // laundry letters
    else if(z>16&&z<17&&x>7&&x<21&&y>11.2&&y<14)tags[i]=6;
    else if(z>21&&z<25&&x>13&&x<32&&y<8.6&&w<3.1&&h<3.2)tags[i]=7;
    else if(h<.6 || span<.56 || (thin<.7&&h<1.3&&span<4))tags[i]=2; // rails
    else if(h>2.25&&span>2.2&&thin<.14&&y<13)tags[i]=3; // broad recessed glazing
    else if(h<1.5||span<2.1)tags[i]=4; // trim
  }
  for(let i=0;i<n;i++)tags[i]=tags[parents[i]];
  g.setAttribute('finish',new T.BufferAttribute(tags,1));
}

function surfaceShader(material,uniforms,road=false,plusAds=null){
  material.customProgramCacheKey=()=>road?'district-road-v1':plusAds?'district-wall-ads':'district-wall-v1';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=`varying vec3 posW;
      `+(road?'':'attribute float finish; varying float part;\n')+shader.vertexShader.replace(
      '#include <worldpos_vertex>',`#include <worldpos_vertex>
      posW=(modelMatrix*vec4(transformed,1.)).xyz;`+(road?'':'part=finish;'));
    shader.fragmentShader=`
      varying vec3 posW;
      uniform bool day;
      uniform sampler2D grain;
      float rand2(vec2 p){return fract(sin(dot(p,vec2(45.3,179.3)))*43758.545);}
      float stripe(float coord,float width){
        float aa=max(fwidth(coord)*.65,.002);
        return 1.-smoothstep(width-aa,width+aa,abs(coord));
      }
    `+(road?'':'varying float part;\n')+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
        vec3 p=posW;
        vec3 n=abs(normalize(cross(dFdx(p),dFdy(p))));
        vec2 st=n.y>.68?p.xz:vec2(n.x>n.z?p.z:p.x,p.y);
        vec3 grit=texture2D(grain,st*.135).rgb-.5;
        vec3 stain=texture2D(grain,st*vec2(.05,.021)).rgb-.5;
        vec3 extraLight=vec3(0.);
      `+(road?streetFinish:wallFinish)).replace('#include <opaque_fragment>',`
        outgoingLight+=extraLight;
        #include <opaque_fragment>`);
    plusAds?.apply(shader);
  };
}

const wallFinish=`
  // Colour by block. The original roof silhouettes and shop lettering remain intact.
  float block=floor((p.x+53.)/30.);
  float tint=rand2(vec2(block,sign(p.z)));
  vec3 wall=mix(vec3(.27,.35,.34),vec3(.68,.49,.31),tint);
  if(p.z>0.&&p.x>1.&&p.x<34.)wall=vec3(.19,.49,.48);
  if(p.z>0.&&p.x<1.&&p.x>-23.)wall=vec3(.66,.37,.19);
  if(p.z<0.&&p.x<0.&&p.x>-50.)wall=vec3(.45,.39,.30);
  vec3 trim=mix(vec3(.68,.62,.48),vec3(.38,.46,.5),tint);
  vec3 metal=vec3(.095,.128,.143);
  vec3 color=wall;
  if(part<1.5){
    vec2 brick=st/vec2(.77,.34);
    brick.x+=.5*mod(floor(brick.y),2.);
    float joint=max(stripe(fract(brick.x)-.5,.019),stripe(fract(brick.y)-.5,.046));
    if(n.y<.25 && p.y<16.){
      color*=.80+.31*rand2(floor(brick+.5));
      color=mix(color,trim,joint*.38);
    }
    if(p.y<1.62)color=metal;
  }else if(part<2.5){
    color=mix(metal,trim,.25+.25*n.y);
  }else if(part<3.5){
    vec2 pane=st/vec2(1.94,3.28);
    float bars=max(stripe(fract(pane.x)-.5,.026),stripe(fract(pane.y)-.5,.022));
    float room=rand2(floor(pane+.5));
    color=mix(vec3(.032,.088,.119)*(.83+.5*room),metal,bars);
    // Project the opposite roofline into the glazing. The reflection moves
    // across the panes with the eye, while the mullions stay still.
    vec3 look=normalize(p-cameraPosition);
    vec3 reflected=reflect(look,n);
    vec3 opposite=p+reflected*min(86.,39./max(.22,abs(dot(n,look))));
    float along=n.z>.5?opposite.x:opposite.z;
    float height=11.+rand2(vec2(floor(along/19.),0.))*19.;
    vec2 lit=vec2(along,opposite.y)/vec2(3.,3.6);
    vec2 aperture=abs(fract(lit)-.5);
    float openings=step(max(aperture.x,aperture.y),.32);
    float sky=smoothstep(height-.07,height+.07,opposite.y);
    float silver=.38+.48*pow(1.-abs(dot(look,n)),3.);
    vec3 view=mix(vec3(.085,.12,.14)*(1.-openings*.61),vec3(.51,.71,.94),sky);
    if(day)extraLight=(1.-bars)*view*silver*(.72+.43*room);
    else extraLight=(1.-bars)*(room>.42?vec3(.62,.29,.094)*(.15+room*.58):view*.26);
  }else if(part<4.5)color=trim;
  else if(part<5.5){
    color=vec3(.72,.07,.028);
    if(!day)extraLight=vec3(.82,.125,.042)*(.52+.51*n.z);
  }else if(part<6.5)color=metal;
  else{
    vec2 center=vec2(15.46+4.54*round((p.x-15.46)/4.54),p.y>4.7?6.3:2.99);
    float radial=length(p.xy-center);
    color=radial<.89?vec3(.028,.069,.084):radial<1.14?metal:trim;
    if(radial<.89)extraLight=vec3(.065,.13,.17)*max(0.,center.x-p.x);
  }
  color*=clamp(.61+.21*(p.y-.7),.54,1.);
  color*=1.+.22*grit.r+.36*grit.g+.28*stain.g+.12*stain.b;
  if(!day){
    float s=mod(p.x+9.,11.)-5.5;
    float warmth=exp(-.098*s*s-.15*pow(abs(p.y-3.7),2.));
    extraLight+=color*vec3(.84,.35,.105)*warmth;
  }
  diffuseColor.rgb=color;
`;

const streetFinish=`
  float z=p.z+2.65;
  float across=abs(z);
  bool walkway=across>11.83;
  float gritLevel=1.+.60*grit.r+.67*grit.g+.38*stain.g+.17*stain.b;
  if(walkway){
    vec2 slab=st/vec2(1.66,1.17);
    float join=max(stripe(fract(slab.x)-.5,.009),stripe(fract(slab.y)-.5,.013));
    vec3 cement=vec3(.49,.46,.40)*(.89+.14*rand2(floor(slab+.5)));
    if(across<12.3)cement=vec3(.61,.58,.52);
    if(n.y<.5)cement=vec3(.30,.28,.25);
    diffuseColor.rgb=cement*(1.-.5*join)*gritLevel;
    if(!day){
      float lamp=mod(p.x+107.+(z<0.?28.:0.)+28.,56.)-28.;
      extraLight=vec3(.32,.175,.067)*exp(-.13*lamp*lamp-.12*(across-12.)*(across-12.));
    }
  }else{
    float stripeZ=fract(z/1.8)-.5;
    float crosswalk=min(abs(p.x-26.),min(abs(p.x+42.),abs(p.x-96.)));
    float zebra=stripe(crosswalk,1.93)*stripe(stripeZ,.206);
    float edge=stripe(across-10.96,.085);
    float lane=stripe(across-5.55,.085)*stripe(mod(p.x,9.)-4.5,1.75);
    float stop=stripe(crosswalk-3.25,.185)*step(.55,across)*step(across,10.96);
    float center=stripe(across-.185,.065);
    float mark=max(zebra,max(stop,step(2.45,crosswalk)*max(edge,max(center,lane))));
    float wear=smoothstep(-.28,-.05,grit.r*.56+grit.g+stain.g*.6);
    float tire=sin((across-1.29)*1.31);
    vec3 asphalt=vec3(.116,.128,.143)*(1.+.095*tire)*gritLevel;
    asphalt*=.75+.25*smoothstep(0.,.25,11.85-across);
    float seam=stripe(mod(p.x+stain.b*.27,28.2)-14.1,.023);
    asphalt*=1.-.42*seam;
    vec3 paint=(center>.02&&crosswalk>2.4?vec3(.94,.55,.11):vec3(.82,.81,.73));
    if(!day){
      if(mark*wear<.25)discard;
      paint*=.74;
    }
    diffuseColor.rgb=mix(asphalt,paint*gritLevel,mark*wear*.86);
  }
`;

function paving(parent,uniforms){
  const road=new T.MeshStandardMaterial({roughness:.96});
  surfaceShader(road,uniforms,true);
  function lay(name,x,y,z,w,h,d){
    const slab=new T.Mesh(new T.BoxGeometry(w,h,d),road);
    slab.name=name;slab.position.set(x,y-h*.5,z);slab.receiveShadow=true;parent.add(slab);
  }
  lay('Asphalt and lane paint',0,.48,-2.65,326,.56,23.7);
  for(const side of [-1,1]){
    lay('Pavement',0,.758,-2.65+side*51.85,326,.85,80);
  }
}

// A second and third row of buildings replaces the LOD's flat skyline cards.
// Windows are evaluated in world space, so they never follow the camera.
function skyline(parent,uniforms){
  const random=randomStream(28273);
  const sky=new T.Mesh(new T.SphereGeometry(710,40,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`varying vec3 ray;void main(){
      ray=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader:`varying vec3 ray;uniform bool day;uniform sampler2D grain;
    void main(){
      vec3 d=normalize(ray);
      float h=max(d.y,0.);
      float sun=max(dot(d,normalize(vec3(.67,1.,-.89))),0.);
      vec2 uv=d.xz/(h+.038)*vec2(.038,.052);
      float wisp=texture2D(grain,uv).g*.73+texture2D(grain,uv*3.7).g*.27;
      float cloud=smoothstep(.49,.67,wisp)*smoothstep(.06,.25,h);
      vec3 horizon=day?vec3(.69,.79,.89):vec3(.41,.153,.168);
      vec3 zenith=day?vec3(.085,.35,.73):vec3(.009,.018,.075);
      vec3 c=mix(horizon,zenith,1.-exp(-h*3.1));
      c=mix(c,day?vec3(1.,.98,.93):vec3(.16,.106,.19),.72*cloud);
      if(day)c+=vec3(1.,.81,.53)*(.4*pow(sun,12.)+1.1*pow(sun,630.));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }));
  sky.name='Atmosphere';sky.frustumCulled=false;sky.renderOrder=4;parent.add(sky);
  const blocks=[],roof=[];
  function row(side,pos,start,end,turn,high){
    let b=start;
    while(b<end){
      const span=11+random()*17,depth=13+random()*12;
      const h=high?31+random()**2*51:13+random()**1.4*27;
      const a=side*(pos+random()*7+depth/2);
      const x=turn?a:b+span/2,z=turn?b+span/2:a;
      const w=turn?depth:span,d=turn?span:depth;
      blocks.push([x,h/2,z,w,h,d]);
      if(random()>.3)roof.push([x,h+1.03,z,w*.52,2.06,d*.58]);
      if(random()>.66)roof.push([x+.33*w,h+3.06,z,.17,6.12,.17]);
      b+=span+random()*5;
    }
  }
  for(const side of [-1,1]){
    row(side,side===1?45:54,-175,155,false,false);
    row(side,96,-217,210,false,true);
    row(side,159,-65,73,true,false);
    row(side,206,-135,127,true,true);
    blocks.push([side*246,17.5,0,28,35,260]);
  }
  const material=new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...uniforms},fog:true,
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec3 wp;varying vec3 norm;varying float id;
      void main(){
        wp=(instanceMatrix*vec4(position,1.)).xyz;norm=normal;
        id=float(gl_InstanceID);
        vec4 mvPosition=viewMatrix*vec4(wp,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <common>
      #include <fog_pars_fragment>
      uniform bool day;
      varying vec3 wp;varying vec3 norm;varying float id;
      float hash(vec2 p){return fract(sin(dot(p,vec2(23.17,74.526)))*54634.34);}
      void main(){
        float building=floor(id+.5);
        float style=hash(vec2(building,9.));
        vec2 uv=vec2(abs(norm.x)>.5?wp.z:wp.x,wp.y)/vec2(2.+style*1.31,3.75);
        vec2 cell=fract(uv);
        float room=hash(floor(uv)+building);
        vec2 margin=style>.60?vec2(.055,.14):vec2(.17,.21);
        vec2 windowMask=smoothstep(margin-fwidth(uv),margin+fwidth(uv),min(cell,1.-cell));
        float glass=windowMask.x*windowMask.y;
        float sun=max(0.,dot(norm,vec3(.6,.8,-.73)));
        vec3 wall=mix(vec3(.16,.24,.32),vec3(.72,.57,.44),style)*(.46+.74*sun);
        vec3 sky=vec3(.17,.29,.43)*(.38+.46*room+min(.28,wp.y*.005));
        vec2 line=smoothstep(vec2(.015),vec2(.015)+fwidth(uv),abs(cell-.5));
        if(day){
          sky*=.5+.5*line.x;
          sky+=vec3(.14,.125,.10)*step(.65,room)*smoothstep(.56,.60,cell.y);
          wall*=.84+.16*smoothstep(.0,.075,cell.y);
        }
        if(!day){
          wall=wall*vec3(.16,.2,.31);
          sky=room<.68?vec3(.017,.034,.079):
             mix(vec3(.7,.31,.105),vec3(.38,.63,.88),step(.87,room))*(.46+.48*room);
        }
        vec3 c=mix(wall,sky,glass*step(abs(norm.y),.1));
        gl_FragColor=vec4(c*smoothstep(-5.,24.,wp.y),1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  batch(parent,'Old Town skyline',blocks,material,false);
  batch(parent,'Rooftop details',roof,new T.MeshStandardMaterial({color:0x40515b}),false);
}

function batch(parent,name,data,mat,shadow=true,geometry=new T.BoxGeometry()){
  const group=new T.InstancedMesh(geometry,mat,data.length),m=new T.Object3D();
  group.name=name;
  data.forEach(([x,y,z,w,h,d,rx=0,ry=0,rz=0,color],i)=>{
    m.position.set(x,y,z);m.rotation.set(rx,ry,rz);
    m.scale.set(w,h,d);m.updateMatrix();group.setMatrixAt(i,m.matrix);
    if(color)group.setColorAt(i,color);
  });
  group.castShadow=group.receiveShadow=shadow;parent.add(group);
  return group;
}

export function buildDistrict(scene,sun,renderer){
  const uniforms={day:{value:false},grain:{value:null}};
  const group=new T.Group();group.name='Old Town / permanent street';
  group.visible=false;scene.add(group);
  const installed=new WeakSet();
  let parking;
  function finishMesh(mesh,plusAds){
    const mat=mesh.material;
    // This export's fallback boxes are placeholder screens, flat background
    // cards and a grey road. None are the detailed shop meshes.
    if(mat.name==='fallback Material'){mesh.visible=false;return}
    mesh.castShadow=mesh.receiveShadow=true;
    if(mat.name!=='KB3D_CBD_BDSmallBanners')return;
    classifySurfaces(mesh);
    if(!installed.has(mat)){
      installed.add(mat);mat.metalness=.08;mat.roughness=.75;
      surfaceShader(mat,uniforms,false,plusAds);
    }
  }
  function build(){
    uniforms.grain.value=grainMap();
    paving(group,uniforms);
    skyline(group,uniforms);
    plantStreet(group);
    streetFurniture(group);
    scene.getObjectByName('Nightshift district').traverse(o=>{
      if(o.isMesh && o.geometry.type==='BoxGeometry')o.castShadow=o.receiveShadow=true;
    });
    const maxSize=renderer.capabilities.maxTextureSize;
    sun.shadow.mapSize.set(Math.min(maxSize,4096),Math.min(maxSize,4096));
    Object.assign(sun.shadow.camera,{left:-161,right:161,top:122,bottom:-122,near:1,far:440});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.056;sun.shadow.bias=-.000062;sun.shadow.radius=1.6;
    renderer.shadowMap.type=T.PCFShadowMap;
    renderer.shadowMap.autoUpdate=false;
    group.traverse(o=>{if(o.isMesh)o.layers.enable(1)});
  }
  function setTier(key,position){
    const free=key==='free',day=key==='ultra';
    if(!free&&!uniforms.grain.value)build();
    if(day&&!parking)parking=parkedCars(group);
    parking?.show(day,position);
    group.visible=!free;uniforms.day.value=day;
    if(free)sun.position.set(-60,105,48);
    else sun.position.set(107,160,-142);
    // Static city: render one shadow map on entry, reuse it throughout the walk.
    sun.castShadow=renderer.shadowMap.enabled=renderer.shadowMap.needsUpdate=day;
  }
  function canStand(x,z){return !parking || parking.clear(x,z)}
  return {finishMesh,setTier,canStand};
}

// Leaf sprays have cut-out silhouettes in both the colour and the shadow pass.
// All the leaves, branches, and grates on the avenue take three instanced draws.
function foliageMap(){
  const r=randomStream(4858),canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const c=canvas.getContext('2d');
  for(let i=0;i<14;i++){
    const angle=i*2.4+r()*.42,reach=59+51*r(),dx=Math.cos(angle),dy=Math.sin(angle);
    c.strokeStyle='#897b58';c.lineWidth=1.8;
    c.beginPath();c.moveTo(128,128);c.lineTo(128+dx*reach,128+dy*reach);c.stroke();
    for(let j=0;j<8;j++){
      const length=reach*(.16+.12*j);
      c.save();c.translate(128+dx*length,128+dy*length);c.rotate(angle+(j%2?1:-1)*(.44+.65*r()));
      const s=.61+r()*.67;c.scale(s,s);
      const tone=Math.floor(132+123*r());
      c.fillStyle='rgb('+tone+','+tone+','+(tone*.9)+')';
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(8,-11,24,0);c.quadraticCurveTo(9,12,0,0);c.fill();
      c.restore();
    }
  }
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;return t;
}

function plantStreet(group){
  const r=randomStream(7214),wood=[],leaves=[],grates=[];
  const up=new T.Vector3(0,1,0),q=new T.Quaternion(),euler=new T.Euler();
  function limb(a,b,width){
    const delta=b.clone().sub(a),length=delta.length();
    const mid=b.clone().add(a).multiplyScalar(.5);
    euler.setFromQuaternion(q.setFromUnitVectors(up,delta.normalize()));
    wood.push([...mid.toArray(),width,length+.045,width,euler.x,euler.y,euler.z]);
  }
  function tree(x,z,scale){
    const base=new T.Vector3(x,.75,z);
    const fork=new T.Vector3(x+.39*(r()-.5),.75+3.3*scale,z+.4*(r()-.5));
    const tone=r();
    const color=new T.Color(0x7b9e39).lerp(new T.Color(0xc4bc54),tone**3);
    limb(base,fork,.33*scale);
    grates.push([x,.77,z,2.26,.033,2.26]);
    for(let j=0;j<10;j++){
      const angle=j*2.4+r()*.67,spread=(j<6?1.86:1.12)*scale;
      const ax=Math.cos(angle),az=Math.sin(angle);
      const top=fork.clone().add(new T.Vector3(spread*ax,(2.1+j*.305+r())*scale,spread*az));
      const elbow=fork.clone().lerp(top,.52);
      elbow.x+=.54*ax;elbow.z+=.44*az;
      limb(fork,elbow,.165*scale);limb(elbow,top,.10*scale);
      for(let k=0;k<4;k++){
        const yaw=r()*6.283;
        const tip=top.clone().add(new T.Vector3(Math.cos(yaw)*1.05*scale,r()*1.32*scale,Math.sin(yaw)*1.05*scale));
        limb(top,tip,.06*scale);
        for(let t=0;t<14;t++){
          const a=r()*6.283,l=Math.sqrt(r())*scale*1.34,dy=(r()-.5)*2*scale;
          const pos=tip.clone().add(new T.Vector3(l*Math.cos(a),dy,l*Math.sin(a)));
          const size=scale*(1.34+r()*.94);
          const tint=color.clone().multiplyScalar((.63+r()*.92)*(.47+(pos.y-fork.y)/8));
          leaves.push([...pos.toArray(),size,size,1,r()*Math.PI,r()*Math.PI,r()*Math.PI,tint]);
        }
      }
    }
  }
  for(const x of [-130,-109,-86,-67,-49,-35,-18,22,43,64,90,113,136])tree(x,11.4,(.74+r()*.44)*(x===22?.85:1));
  for(const x of [-124,-95,-71,-39,-14,19,37,58,81,106,130])tree(x,-16.7,.76+r()*.45);
  const cutout=new T.MeshLambertMaterial({map:foliageMap(),side:T.DoubleSide,alphaTest:.36});
  batch(group,'Plane trees / crown',leaves,cutout,true,new T.PlaneGeometry());
  batch(group,'Plane trees / branches',wood,new T.MeshStandardMaterial({color:0x645044}),true,new T.CylinderGeometry(.61,1,1,8));
  batch(group,'Cast iron tree grates',grates,new T.MeshStandardMaterial({color:0x353b3b}));
}

function streetFurniture(parent){
  const timber=[],iron=[],paint=[];
  for(const [x,z] of [[11,11.2],[-9,11.2],[-63,11.2],[94,11.2],[-41,-16.4],[25,-16.4],[89,-16.4]]){
    const side=Math.sign(z);
    for(let i=0;i<6;i++)timber.push([x,1.35,z+(i-2.5)*.163,3.8,.106,.142]);
    for(let i=0;i<4;i++)timber.push([x,1.55+i*.195,z+side*(.49+i*.032),3.8,.165,.108,-side*.145]);
    for(const dx of [-1.45,1.45]){
      iron.push([x+dx,1.25,z,.13,.15,1.1],[x+dx,1.,z-.38,.14,.54,.14],
        [x+dx,1.,z+.38,.14,.54,.14],[x+dx,1.72,z+.62*side,.12,1.12,.12,side*.15]);
    }
  }
  for(const z of [-15.12,9.95])for(const center of [-42,26,96]){
    for(const dx of [-3.5,-2.35,2.35,3.5]){
      iron.push([center+dx,1.37,z,.15,1.3,.15]);
      paint.push([center+dx,1.85,z,.16,.135,.16]);
    }
  }
  const metal=new T.MeshStandardMaterial({color:0x34444a,metalness:.32,roughness:.53});
  batch(parent,'Bench supports and bollards',iron,metal);
  batch(parent,'Bench slats',timber,new T.MeshStandardMaterial({color:0xa56840}));
  batch(parent,'Reflector bands',paint,new T.MeshStandardMaterial({color:0xf7c552}));
  // Painted fascia on the existing laundry frame, facing the street.
  const plate=document.createElement('canvas');plate.width=1536;plate.height=310;
  const c=plate.getContext('2d');
  c.fillStyle='#17373b';c.fillRect(0,0,1536,310);
  c.lineWidth=6;c.strokeStyle='#9ab9a7';c.strokeRect(18,18,1500,274);
  c.fillStyle='#fff2c4';c.font='bold 117px Arial';c.textAlign='center';
  c.fillText('SELF SERVICE',572,157);c.font='bold 59px Arial';c.fillText('W A S H    /    D R Y    /    F O L D',569,246);
  c.fillStyle='#e26240';c.fillRect(1081,32,422,246);c.fillStyle='#fff2c4';c.font='bold 129px Arial';c.fillText('24 h',1292,200);
  const map=new T.CanvasTexture(plate);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const fascia=new T.Mesh(new T.PlaneGeometry(11.78,2.37),new T.MeshBasicMaterial({map}));
  fascia.name='Laundromat / enamel fascia';fascia.rotation.y=Math.PI;fascia.position.set(14.07,12.68,16.4);parent.add(fascia);
}

// Period saloons and wagons. Bake each car to one mesh so parking does not
// multiply draw calls by the number of trim details and wheels.
function parkedCars(parent){
  const metal=0xd1cdc0,rubber=0x171c21,glass=0x234051;
  const surface=new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.22});
  surface.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(vColor.b>vColor.r*2. && vColor.g>vColor.r*1.6){
        vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float skyline=.18+.14*sin(floor(atan(reflected.z,reflected.x)*4.)*3.72);
        float sky=smoothstep(skyline-.005,skyline+.005,reflected.y);
        outgoingLight+=mix(vec3(.016,.019,.021),vec3(.21,.34,.45),sky)*(.8+.2*reflected.y);
      }
      #include <opaque_fragment>`);
  };
  function body(paint,wagon){
    const parts=[];
    function add(g,color,x=0,y=0,z=0,angle=0){
      g.rotateZ(angle);g.translate(x,y,z);
      const c=new T.Color(color),colors=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<colors.length;i+=3)c.toArray(colors,i);
      g.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(g);
    }
    function box(color,x,y,z,w,h,d,angle){
      add(new T.BoxGeometry(w,h,d),color,x,y,z,angle);
    }
    function section(color,bottom,top){
      const g=new T.BoxGeometry(2,2,2),v=g.attributes.position;
      for(let i=0;i<v.count;i++){
        const [left,right,y,radius]=v.getY(i)<0?bottom:top;
        v.setXYZ(i,v.getX(i)<0?left:right,y,v.getZ(i)*radius);
      }
      g.computeVertexNormals();add(g,color);
    }
    section(paint,[-2.70,2.69,.35,1.02],[-2.82,2.76,.94,1.13]);
    section(paint,[-2.82,2.76,.94,1.13],[-2.71,2.72,1.15,1.06]);
    const rear=wagon?-2.60:-1.91,back=wagon?-2.39:-1.46;
    section(glass,[rear,1.65,1.15,1.045],[back,.95,1.91,.926]);
    section(wagon?metal:paint,[back-.04,1.,1.91,.97],[back+.08,.88,1.993,.90]);
    for(const side of [-1,1]){
      function post(x1,x2,width){
        const g=new T.BoxGeometry(width,1,1),v=g.attributes.position;
        for(let i=0;i<v.count;i++){
          const t=v.getY(i)+.5;
          v.setXYZ(i,v.getX(i)+x1+(x2-x1)*t,1.14+t*.79,v.getZ(i)*.058+side*(1.049-t*.124));
        }
        g.computeVertexNormals();add(g,paint);
      }
      post(rear,back,.14);post(1.65,.95,.096);post(-.25,-.26,.114);
      if(wagon)post(-1.65,-1.52,.094);
      box(metal,0,.77,1.117*side,5.49,.059,.045);
      box(metal,-.04,1.158,1.057*side,5.33,.036,.046);
      box(paint,1.35,1.28,1.215*side,.21,.14,.38);
      box(metal,2.75*side,.56,0,.22,.18,2.27);
      box(rubber,2.792*side,.902,0,.085,.31,2.06);
      box(0xa72b1d,-2.85,.92,.76*side,.05,.245,.465);
      box(0xffefbd,2.85,.92,.76*side,.05,.245,.465);
      box(metal,side*2.88,.668,0,.055,.162,.56);
      for(const x of [-1.57,.05])box(metal,x,1.013,side*1.12,.22,.045,.051);
      for(const x of [-1.82,1.78]){
        for(const [radius,depth,z,color] of [[.49,.26,1.046,rubber],[.31,.05,1.19,metal],[.205,.07,1.21,0x59616a],[.11,.078,1.229,metal]]){
          const tire=new T.CylinderGeometry(radius,radius,depth,24).rotateX(Math.PI/2);
          add(tire,color,x,.49,z*side);
        }
      }
    }
    const g=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());return g;
  }
  const cars=[];
  const shadeCanvas=document.createElement('canvas');shadeCanvas.width=shadeCanvas.height=64;
  const c=shadeCanvas.getContext('2d'),gradient=c.createRadialGradient(32,32,13,32,32,32);
  gradient.addColorStop(0,'rgba(12,18,28,.83)');gradient.addColorStop(1,'rgba(12,18,28,0)');
  c.fillStyle=gradient;c.fillRect(0,0,64,64);
  const shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadeCanvas),transparent:true,depthWrite:false});
  for(const [x,z,paint,wagon] of [[3.6,7.45,0xb94024,true],[-54,7.45,0x346478,false],
    [-98,7.45,0xe5c589,false],[69,7.45,0x425967,true],[-5,-12.52,0xddb75a,false],
    [-82,-12.52,0x466356,true],[52,-12.52,0xdfd6b9,true],[108,-12.52,0x90352f,false]]){
    const car=new T.Mesh(body(paint,wagon),surface);
    car.name='Parked '+(wagon?'wagon':'saloon');car.castShadow=car.receiveShadow=true;
    car.position.set(x,.485,z);car.rotation.y=z>0?Math.PI:0;
    const shadow=new T.Mesh(new T.PlaneGeometry(7.84,3.56),shade);
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.009;car.add(shadow);
    parent.add(car);cars.push(car);
  }
  const overlaps=(car,x,z)=>Math.abs(x-car.position.x)<3.15&&Math.abs(z-car.position.z)<1.59;
  return {
    show(active,pos){
      // An upgrade made on a parking space must not trap the player.
      for(const car of cars)car.visible=active&&!overlaps(car,pos.x,pos.z);
    },
    clear(x,z){return !cars.some(car=>car.visible&&overlaps(car,x,z))}
  };
}
