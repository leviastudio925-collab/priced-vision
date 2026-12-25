import * as T from 'three';

// These are the asset keys for Ordinary, Plus and Pro, in display order.
const ranks={free:0,pro:1,ultra:2};

const fragmentShader=`
  varying vec2 v;
  uniform sampler2D beforeImage,afterImage,sceneDepth;
  uniform mat4 previousClip,fromClip;
  uniform float progress,aspect;
  uniform bool upgrade,digital,daylight,quiet;

  float hash(vec2 p){
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }

  void main(){
    float t=progress;
    vec4 clip=vec4(v*2.-1.,texture2D(sceneDepth,v).x*2.-1.,1.);
    vec4 eye=fromClip*clip;
    float distanceToEye=1./max(.001,eye.w);

    // Reproject the old view when the player looks around or keeps walking.
    // Anything outside the old frustum is already part of the new street.
    vec4 old=previousClip*eye;
    vec2 prev=.5+.5*old.xy/max(.00001,old.w);
    vec2 border=min(prev,1.-prev);
    float valid=step(.00001,old.w)*smoothstep(-.012,0.,min(border.x,border.y));

    if(quiet){
      gl_FragColor=vec4(mix(texture2D(afterImage,v).rgb,texture2D(beforeImage,prev).rgb,
                         valid*(1.-smoothstep(0.,1.,t))),1.);
      return;
    }

    // A signal travelling out from the sightline hits nearby surfaces first.
    // For dusk/daylight, use a broader light front from the sky to the pavement.
    float p=mix(t,smoothstep(0.,1.,t),.42);
    vec2 axis=vec2(aspect,1.);
    float radius=length((v-vec2(.51,.48))*axis)/length(vec2(.51,.52)*axis);
    float range=smoothstep(3.,80.,distanceToEye);
    float skyEdge=.60*(1.-v.y)+.40*v.x;
    float order=digital?.85*radius+.15*range:.92*skyEdge+.08*(1.-range);
    if(!upgrade)order=1.-order;
    float fade=smoothstep(0.,.10,p)*(1.-smoothstep(.89,1.,p));
    float noise=hash(floor(v*vec2(104.*aspect,104.)));
    float row=hash(vec2(floor(v.y*141.),floor(p*22.)));
    float glitch=digital?fade:0.;
    order+=glitch*((noise-.5)*.027+(row-.5)*.024);
    float width=digital?.118:.34;
    float gap=p*(1.+2.*width)-width-order;
    float mixIn=smoothstep(-width,width,gap);
    // Leave a little of the global dissolve underneath the moving front.
    mixIn=mix(mixIn,smoothstep(0.,1.,t),digital?.11:.28);
    float crest=1.-smoothstep(0.,width*1.05,abs(gap));
    float signal=glitch*crest;
    float signDir=upgrade?1.:-1.;
    vec2 slip=vec2((row-.5)*(.012+.061*step(.83,noise)),0.)*signal*signDir;
    vec2 split=vec2(.0048*signal,0.);
    vec3 outgoing=texture2D(beforeImage,prev+slip).rgb;
    vec3 incoming=texture2D(afterImage,v-slip*.28).rgb;
    if(signal>.005){
      outgoing.r=texture2D(beforeImage,prev+slip+split).r;
      outgoing.b=texture2D(beforeImage,prev+slip-split).b;
      incoming.b=texture2D(afterImage,v-slip*.28+split).b;
    }
    vec3 c=mix(incoming,outgoing,valid*(1.-mixIn));
    if(digital){
      float edge=1.-smoothstep(.001,.011,abs(gap));
      float dust=step(.84,noise)*(.34+.56*row);
      float rows=.5+.5*cos(v.y*1450.);
      c+=vec3(.12,.47,1.)*glitch*(edge*.39+crest*(.055+dust*.29+rows*.048));
      c+=vec3(.35,.77,.98)*glitch*step(.97,row)*crest*.25;
    }
    if(daylight){
      float light=fade*exp(-gap*gap*(digital?28.:11.));
      vec3 tint=upgrade?vec3(1.,.76,.45):vec3(.31,.52,1.);
      c+=tint*(1.-c)*light*(.11+.19*v.y);
    }
    // Both textures contain the final display colours, including Free's dots.
    gl_FragColor=vec4(c,1.);
  }`;

export function createTierTransition(renderer,depth){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const size=new T.Vector2(),view=new T.Matrix4();
  const uniforms={
    beforeImage:{value:null},afterImage:{value:null},sceneDepth:{value:depth},
    previousClip:{value:new T.Matrix4()},fromClip:{value:new T.Matrix4()},
    aspect:{value:1},progress:{value:0},quiet:{value:false},
    upgrade:{value:false},digital:{value:false},daylight:{value:false}
  };
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader
  }));
  screen.name='Old Town / tier transition';
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  let current=null;

  function capture(camera){
    // Copy the completed back buffer while it is valid, before changing DPR.
    // No readPixels, image encoding, or second live city is needed.
    renderer.getDrawingBufferSize(size);
    const texture=new T.FramebufferTexture(size.x,size.y);
    texture.minFilter=texture.magFilter=T.LinearFilter;
    renderer.copyFramebufferToTexture(texture);
    return {texture,clip:new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)};
  }
  function clear(){
    if(!current)return;
    uniforms.beforeImage.value.dispose();
    uniforms.afterImage.value?.dispose();
    uniforms.beforeImage.value=uniforms.afterImage.value=null;
    current=null;
  }
  function begin(snapshot,from,to){
    clear();
    const a=ranks[from],b=ranks[to];
    uniforms.beforeImage.value=snapshot.texture;
    uniforms.upgrade.value=a<b;
    uniforms.digital.value=Math.min(a,b)===0;
    uniforms.daylight.value=Math.max(a,b)===2;
    uniforms.quiet.value=reduced.matches;
    current={snapshot,elapsed:0,last:null,lastLive:0,live:to!=='ultra',duration:reduced.matches?190:
      Math.abs(a-b)===2?1480:uniforms.digital.value?1060:1280};
  }

  function render(camera,drawWorld){
    if(!current){drawWorld();return}
    camera.updateMatrixWorld();
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    renderer.getDrawingBufferSize(size);
    const tex=uniforms.afterImage.value;
    // With a stationary camera the transition itself can run at display speed,
    // even when the high-detail model takes a long time to draw.
    const resized=tex&&(tex.image.width!==size.x||tex.image.height!==size.y);
    // Keep the projections moving as either evening tier comes into view.
    const refresh=current.live&&current.elapsed-current.lastLive>70;
    const redraw=!tex||resized||refresh||!view.equals(current.view);
    if(redraw){
      drawWorld();
      current.lastLive=current.elapsed;
      if(!tex||resized){
        tex?.dispose();
        uniforms.afterImage.value=capture(camera).texture;
      }else renderer.copyFramebufferToTexture(tex);
      current.view??=new T.Matrix4();
      current.view.copy(view);
      uniforms.aspect.value=camera.aspect;
      uniforms.fromClip.value.copy(camera.projectionMatrixInverse);
      uniforms.previousClip.value.multiplyMatrices(current.snapshot.clip,camera.matrixWorld);
    }
    // Start timing on the first composited frame. A newly compiled city
    // shader must not use up the whole animation on slower GPUs.
    const now=performance.now();
    if(current.last!==null)current.elapsed+=Math.min(current.elapsed===0?85:160,now-current.last);
    current.last=now;
    if(current.elapsed>=current.duration){
      clear();
      if(!redraw)drawWorld();
      return;
    }
    uniforms.progress.value=current.elapsed/current.duration;
    renderer.setRenderTarget(null);
    renderer.render(screen,ortho);
  }
  return {capture,begin,render,get active(){return current!==null}};
}
