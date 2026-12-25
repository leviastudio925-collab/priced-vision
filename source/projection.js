import * as T from 'three';

// Center, street-facing normal and usable width/height measured on cyber.glb at world scale.
// The packed LODs merge mesh names, so all three tiers use the source model's wall coordinates.
export const facadeSlots = {
  72: [-141.20,40.00,-10.20,Math.PI/2,31.0,19.0],
  87: [-126.65,13.20,-18.30,0,17.7,7.8],
  88: [-100.80,5.75,-19.10,0,14.0,6.1],
  89: [-74.60,10.80,-20.00,0,12.8,16.4],
  90: [-48.50,10.25,-21.30,0,21.4,10.5],
  92: [-29.00,23.60,-25.00,0,19.8,10.6],
  94: [-13.50,11.95,-35.65,Math.PI/2,21.3,8.9],
  103:[30.65,18.65,-20.70,0,17.7,14.1],
  104:[61.25,7.00,-19.20,0,22.1,12.8],
  113:[24.40,7.65,-27.05,-Math.PI/2,10.5,6.7],
  122:[75.00,14.60,14.60,Math.PI,12.8,11.0],
  124:[31.20,17.15,17.10,Math.PI,18.4,9.9],
  125:[24.60,8.90,14.80,Math.PI,14.4,5.4],
  126:[-4.60,10.30,19.20,Math.PI,14.4,7.8],
  127:[-26.70,5.55,17.10,Math.PI,13.0,9.7],
  128:[-37.00,15.40,18.70,Math.PI,12.0,7.8],
  129:[-58.65,8.15,18.10,Math.PI,26.9,11.1],
  130:[-97.45,10.70,14.70,Math.PI,26.9,16.4],
  132:[-24.30,20.50,20.40,Math.PI,16.4,4.8]
};

const vertexShader = `
  #include <fog_pars_vertex>
  varying vec2 panelUv;
  varying float eyeDepth;
  void main(){
    panelUv=uv;
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    eyeDepth=-mvPosition.z;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;

const fragmentShader = `
  #include <common>
  #include <fog_pars_fragment>
  varying vec2 panelUv;
  uniform sampler2D picture;
  uniform vec4 tile;
  uniform float clock,seed,noiseLevel,echo;
  uniform vec3 tint;
  float hash(float n){ return fract(sin(n*12.9898)*4375.5453); }
  vec3 readPanel(vec2 uv){
    return texture2D(picture,tile.xy+clamp(uv,.002,.998)*tile.zw).rgb;
  }
  void main(){
    vec2 uv=panelUv;
    float t=clock+seed*2.37;
    float cycle=floor(t*.94), phase=fract(t*.94);
    float burst=(1.-smoothstep(.10,.31,phase))*step(.22,hash(cycle+seed));
    float bandY=hash(cycle+seed+13.);
    float band=1.-smoothstep(.030,.095,abs(uv.y-bandY));
    float slice=floor(uv.y*33.);
    float tear=burst*band*noiseLevel;
    uv.x+=(hash(slice+floor(t*14.)+seed)-.46)*.13*tear;
    float split=(.0013+.012*tear)*noiseLevel;
    vec3 c=vec3(readPanel(uv+vec2(split,0)).r,readPanel(uv).g,readPanel(uv-vec2(split,0)).b);
    float energy=max(c.r,max(c.g,c.b));
    float row=uv.y*124.;
    float raster=cos(row*6.28318)*(1.-smoothstep(.20,.75,fwidth(row)));
    float sweep=1.-smoothstep(.0,.058,abs(fract(uv.y-t*.18)-.5));
    // Plus keeps a faint, misregistered second exposure on the fixed displays.
    if(noiseLevel>0. && noiseLevel<1.){
      raster*=.42;
      if(echo>.5){
        vec2 drift=vec2(.014+.006*sin(t*1.2)+.021*burst,.009+.003*cos(t*.67));
        vec3 delayed=readPanel(uv-drift);
        float level=max(delayed.r,max(delayed.g,delayed.b));
        vec3 ghost=mix(delayed,vec3(.18,.71,1.)*level,.69);
        gl_FragColor=vec4(ghost,(.11+.12*burst+.08*sweep)*smoothstep(.028,.26,level));
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
      }
    }
    if(noiseLevel==0.){
      if(echo>.5) discard;
      raster=0.;
      sweep=0.;
    }
    float carrier=.94+.20*raster+noiseLevel*(.32*sweep-.27*tear);
    if(echo>.5){
      c=mix(c,tint*energy,.46);
      gl_FragColor=vec4(c*(.8+.55*sweep),(.16+.16*tear)*smoothstep(.035,.55,energy));
    }else{
      c*=carrier*1.22;
      c+=tint*(.035*sweep+.13*tear)*(.10+smoothstep(.008,.14,energy));
      gl_FragColor=vec4(c,.17+.79*smoothstep(.004,.21,energy));
    }
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function projectionSystem(){
  const clock={value:0},noiseLevel={value:1};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const thinRail=new T.MeshStandardMaterial({color:0x48505b,metalness:.48,roughness:.63});
  const kit=new Map();
  function mesh(parent,name,geometry,material,x,y,z){
    const object=new T.Mesh(geometry,material);
    object.name=name;object.position.set(x,y,z);parent.add(object);return object;
  }
  function paint(color){
    if(!kit.has(color))kit.set(color,new T.MeshBasicMaterial({color}));
    return kit.get(color);
  }
  // A continuous ribbed receiving surface stays legible through the dark parts of the projection.
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(512,256);
  for(let y=0;y<256;y++)for(let x=0;x<512;x++){
    const seam=x%128<2||y%64<2;
    const grain=Math.sin(x*127.1+y*311.7)*43758.54;
    const v=seam?24:50+(grain-Math.floor(grain))*12+(y%4===0?6:0)+5*Math.sin(x*.063+y*.012);
    const i=4*(x+y*512);pixels.data.set([v,v+4,v+10,255],i);
  }
  ctx.putImageData(pixels,0,0);
  const wallMap=new T.CanvasTexture(canvas);wallMap.colorSpace=T.SRGBColorSpace;
  const wallMaterial=new T.MeshStandardMaterial({map:wallMap,roughness:.92});
  const volumeCanvas=document.createElement('canvas');volumeCanvas.width=128;volumeCanvas.height=128;
  const vc=volumeCanvas.getContext('2d'),wash=vc.createRadialGradient(64,64,8,64,64,64);
  wash.addColorStop(0,'rgba(255,255,255,.8)');wash.addColorStop(.62,'rgba(255,255,255,.4)');wash.addColorStop(1,'rgba(255,255,255,0)');
  vc.fillStyle=wash;vc.fillRect(0,0,128,128);
  const falloff=new T.CanvasTexture(volumeCanvas);
  const occupiedBays=new Set([88,89,90,103,104,113,122,125,126,127,129,130]);
  function lowerFacade(wall,id,width,bottom){
    const h=bottom-.7;
    if(h<.65 || !occupiedBays.has(id))return;
    const y=-facadeSlots[id][5]/2-h/2;
    mesh(wall,'Street-level building bay',new T.BoxGeometry(width+.50,h,5.8),wallMaterial,0,y,-2.97);
    const plate=document.createElement('canvas');plate.width=640;plate.height=192;
    const c=plate.getContext('2d'),cy=Math.floor(plate.height*.24);
    c.fillStyle='#28303b';c.fillRect(0,0,640,192);
    c.fillStyle='#141d28';c.fillRect(4,cy,632,145);
    c.fillStyle='#33404b';c.fillRect(18,cy+6,384,132);
    for(let i=0;i<132;i+=7){
      c.fillStyle='#202835';c.fillRect(18,cy+7+i,384,2);
      c.fillStyle='#52606a';c.fillRect(18,cy+9+i,384,1);
    }
    for(let i=0;i<3;i++){
      const x=424+i*65;
      const light=c.createLinearGradient(0,cy+8,0,182);
      light.addColorStop(0,id%2?'#977659':'#698196');light.addColorStop(.24,'#52606a');light.addColorStop(1,'#18202c');
      c.fillStyle=light;c.fillRect(x,cy+8,58,127);
      c.fillStyle='#35404b';c.fillRect(x,125,58,4);
    }
    c.fillStyle='#a1a6aa';c.font='bold 14px monospace';c.fillText('SERVICE   /   '+id,19,28);
    c.fillStyle='#b4b1a4';c.fillRect(426,cy-5,184,2);
    const map=new T.CanvasTexture(plate);map.colorSpace=T.SRGBColorSpace;
    mesh(wall,'Shutter and transom windows',new T.PlaneGeometry(width,h),new T.MeshStandardMaterial({map,roughness:.86}),0,y,-.052);
  }
  function mount(parent,id){
    const [x,y,z,angle,width,height]=facadeSlots[id];
    const wall=new T.Group();wall.name='Building facade / Box'+String(id).padStart(3,'0');
    wall.position.set(x,y,z);wall.rotation.y=angle;parent.add(wall);
    // Deep masonry returns bridge the source sign face and the inset shop wall.
    mesh(wall,'Cladding and wall returns',new T.BoxGeometry(width+.52,height+.49,5.8),wallMaterial,0,0,-2.85);
    mesh(wall,'Facade sill',new T.BoxGeometry(width+.65,.15,.55),thinRail,0,-height*.5-.06,-.09);
    lowerFacade(wall,id,width,y-height*.5);
    return wall;
  }
  function install(wall,name,width,height,map,color,seed,options={}){
    const panel=new T.Group();panel.name=name+' / projector';
    panel.position.set(options.x||0,options.y||0,options.z??.10);wall.add(panel);
    const uvTile={value:new T.Vector4(0,0,1,1)},picture={value:map};
    const geometry=new T.PlaneGeometry(width,height);
    function layer(ghost,depth,surface=geometry,source=picture,label=name){
      const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),clock,noiseLevel,picture:source,tile:uvTile,
        seed:{value:seed},echo:{value:+ghost},tint:{value:new T.Color(color)}};
      const material=new T.ShaderMaterial({uniforms,vertexShader,
        fragmentShader,transparent:true,depthWrite:false,fog:true,blending:ghost?T.AdditiveBlending:T.NormalBlending});
      const face=mesh(panel,ghost?'Phosphor afterimage':label,surface,material,0,0,depth);
      face.renderOrder=ghost?3:2;return face;
    }
    const halo=mesh(panel,'Light spill on masonry',new T.PlaneGeometry(width*1.16,height*1.24),
      new T.MeshBasicMaterial({map:falloff,color,transparent:true,opacity:.17,blending:T.AdditiveBlending,depthWrite:false}),0,0,.012);
    halo.renderOrder=1;
    const face=layer(false,.054);
    layer(true,options.shallow ? .098 : .24);
    let sideFace;
    if(options.returnMap){
      const span=5.65,cladding=wall.getObjectByName('Cladding and wall returns');
      sideFace=layer(false,-span*.5,new T.PlaneGeometry(span,height),{value:options.returnMap},name+' / corner return');
      sideFace.position.x=-cladding.geometry.parameters.width*.5-.04;
      sideFace.rotation.y=-Math.PI/2;
    }
    const railWidth=Math.min(width*.73,7.4);
    mesh(panel,'Projector rail',new T.BoxGeometry(railWidth,.09,.25),thinRail,0,-height*.5+.01,.085);
    mesh(panel,'Emitter slit',new T.PlaneGeometry(railWidth*.9,.028),paint(color),0,-height*.5+.02,.213);
    if(options.bounce){
      const bounce=new T.PointLight(color,options.bounce,24,2);
      bounce.position.set(width*.24,-height*.35,2.5);panel.add(bounce);
    }
    if(!options.shallow){
      // The fan has real depth: the aperture is in front of the projected image.
      const fan=new T.BufferGeometry(),base=railWidth*.48,top=width*.49;
      fan.setAttribute('position',new T.Float32BufferAttribute([
        -base,-height*.5,.225,base,-height*.5,.225,top,height*.49,.48,-top,height*.49,.48
      ],3));
      fan.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
      fan.setIndex([0,1,2,0,2,3]);
      const veil=new T.ShaderMaterial({vertexShader,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{clock,tint:{value:new T.Color(color)},seed:{value:seed}},
        fragmentShader:`varying vec2 panelUv; varying float eyeDepth;uniform vec3 tint;uniform float clock,seed;
          void main(){
            vec2 p=panelUv;
            float grain=pow(.5+.5*cos((p.x*23.+p.y*.85)*6.283),8.);
            float pulse=.5+.5*sin(clock*.9+seed);
            float edge=1.-smoothstep(0.,.014,min(p.x,1.-p.x));
            float power=(.027+.045*grain+.073*edge)*(.77+.23*pulse)*(1.-p.y*p.y);
            gl_FragColor=vec4(tint,power*(1.-smoothstep(30.,75.,eyeDepth)));
            #include <colorspace_fragment>
          }`});
      const fanMesh=mesh(panel,'Projected light volume',fan,veil,0,0,0);fanMesh.renderOrder=4;
    }
    return {panel,face,sideFace,setMap(value){picture.value=value},setFrame(col,row,cols,rows){
      uvTile.value.set(col/cols,row/rows,1/cols,1/rows)
    }};
  }
  return {mount,install,update(ms){clock.value=reduced.matches||noiseLevel.value===0?0:ms*.001},
    setTier(tier){noiseLevel.value=tier==='free'?1:tier==='pro'?.46:0}};
}
