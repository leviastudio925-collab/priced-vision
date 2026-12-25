import * as T from 'three';
import {Reflector} from 'vendor/objects/Reflector.js';

// Only illuminated exhibits are needed in the wet asphalt reflection.
export function wetStreet(scene,camera){
  const shader=Reflector.ReflectorShader;
  const surface=new Reflector(new T.PlaneGeometry(286,26),{
    textureWidth:640,textureHeight:384,multisample:0,clipBias:.003,
    shader:{...shader,vertexShader:shader.vertexShader
      .replace('void main()', 'varying vec2 street; void main()')
      .replace('vUv =','street=position.xy; vUv ='),
    fragmentShader:`
      uniform bool plus;
      uniform sampler2D tDiffuse;varying vec4 vUv;varying vec2 street;
      float hash(vec2 p){return fract(sin(dot(p,vec2(37.1,17.7)))*43758.545);}
      void main(){
        vec2 uv=vUv.xy/vUv.w;
        float grit=hash(floor(street*vec2(80.,55.)));
        float ripple=sin(street.y*96.+sin(street.x*3.1))*0.0007;
        uv.x+=ripple+(grit-.5)*.0014;
        vec3 reflection=texture2D(tDiffuse,uv).rgb*.40;
        reflection+=texture2D(tDiffuse,uv+vec2(.0025,.002)).rgb*.21;
        reflection+=texture2D(tDiffuse,uv-vec2(.0025,.002)).rgb*.21;
        reflection+=texture2D(tDiffuse,uv+vec2(-.004,.005)).rgb*.18;
        float wet=.34+.08*sin(street.x*.6+street.y*2.4)+.04*sin(street.y*7.);
        if(plus){
          float patchiness=hash(floor(street*vec2(22.,36.)));
          wet *= .69+.21*patchiness+.1*sin(street.x*2.55+street.y);
        }
        gl_FragColor=vec4(vec3(.011,.012,.020)*(0.83+.30*grit)+reflection*wet,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }
  });
  surface.material.uniforms.plus={value:false};
  surface.name='Wet asphalt';surface.position.set(0,.45,-3);surface.rotation.x=-Math.PI/2;
  surface.getReflectionCamera(camera).name="Reflection camera";surface.getReflectionCamera(camera).layers.set(1);scene.add(surface);return surface;
}

export function displayPass(renderer, signals){
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const time = {value:0};
  const inverseProjection = {value:new T.Matrix4()};
  const cameraWorld = {value:new T.Matrix4()};
  for (const signal of signals) {
    signal.wrapS = signal.wrapT = T.MirroredRepeatWrapping;
    signal.minFilter = T.LinearMipmapLinearFilter;
    signal.needsUpdate = true;
  }
  const source=new T.WebGLRenderTarget(1,1);
  source.depthTexture = new T.DepthTexture(1,1);
  const glow=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const geometry=new T.PlaneGeometry(2,2);
  const vertexShader='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const step={value:new T.Vector2()},strength={value:1};
  function quad(uniforms,fragmentShader){
    return new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false}));
  }
  const blur=quad({frame:{value:source.texture},stepUV:step},`
    varying vec2 v;uniform sampler2D frame;uniform vec2 stepUV;
    void main(){vec3 sum=vec3(0.);float wt=0.;
    for(int x=-2;x<=2;x++){for(int y=-2;y<=2;y++){
      vec2 p=vec2(float(x),float(y));float w=exp(-dot(p,p)*.32);
      vec3 c=texture2D(frame,v+p*stepUV*4.).rgb;
      sum+=max(vec3(0.),c-.18)*w;wt+=w;}}
    gl_FragColor=vec4(sum/wt,1.);}`);
  const finish=quad({
    bands:{value:signals[0]}, fragments:{value:signals[1]},
    sceneDepth:{value:source.depthTexture}, time, inverseProjection, cameraWorld,
    frame:{value:source.texture},glow:{value:glow.texture},amount:strength,stepUV:step},`
    varying vec2 v;uniform sampler2D frame,glow;uniform vec2 stepUV;uniform float amount;
    uniform sampler2D bands, fragments, sceneDepth;
    uniform mat4 inverseProjection, cameraWorld;
    uniform float time;

    float peak(vec3 a) { return max(a.r,max(a.g,a.b)); }
    float paperNoise(vec2 p) {
      return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715))));
    }

    // Print on a fixed, rotated screen. Work in display space so dark ink
    // and pale paper keep the same apparent contrast as the camera moves.
    vec3 printScreen(vec3 rgb) {
      float value = dot(rgb,vec3(.27,.63,.10));
      vec2 pixel = gl_FragCoord.xy;
      vec2 lattice = mat2(.8,-.6,.6,.8)*pixel/3.45;
      float distanceToDot = length(fract(lattice)-.5);
      float radius = .11+.36*sqrt(max(0.,value));
      float dotMask = 1.-smoothstep(radius-.13,radius+.13,distanceToDot);
      float shade = dotMask-3.14159*radius*radius;
      float paper = paperNoise(pixel+floor(time*11.)*vec2(7.,19.))-.5;
      float printWeight = .063+.075*smoothstep(.04,.44,value);
      // Leave the small type on tickets and projected signs legible.
      printWeight *= 1.-.65*smoothstep(.055,.26,fwidth(value));
      printWeight *= 1.-smoothstep(.60,.94,value);
      vec3 ink = mix(rgb,vec3(value),.12);
      ink = ink*vec3(.955,.952,.946)+vec3(.023,.026,.061)*(1.-value);
      return clamp(ink+shade*printWeight+paper*.036,0.,1.);
    }

    vec3 damagedSignal(vec3 original) {
      float depth = texture2D(sceneDepth,v).r;
      vec4 eye = inverseProjection * vec4(v*2.-1.,depth*2.-1.,1.);
      vec3 world = (cameraWorld * vec4(eye.xyz/eye.w,1.)).xyz;
      vec3 ray = normalize(world-cameraWorld[3].xyz);
      float floorMask = (1.-smoothstep(.49,.61,world.y))*smoothstep(.025,.17,-ray.y);
      float skyMask = step(.999998,depth)*smoothstep(.06,.45,ray.y);

      // Project the packed signal into the street plane and the space above the roofs.
      vec2 groundUV = world.xz * vec2(.093,.125);
      vec2 skyUV = ray.xz / max(.08,ray.y)*.46 + cameraWorld[3].xz*.013;
      vec2 plane = mix(groundUV,skyUV,skyMask);
      float tick = floor(time*3.);
      // An occasional strip of the street slips sideways in coarse horizontal rows.
      float phase = mod(time+1.1,6.8);
      float farField = smoothstep(7.,22.,length(eye.xyz/eye.w));
      float slip = smoothstep(3.1,3.32,phase)*(1.-smoothstep(3.53,3.97,phase))*farField;
      float row = floor(v.y*54.);
      float band = 1.-smoothstep(.08,.25,abs(v.y-(.47+.14*sin(time*1.6))));
      float offset = slip*band*(paperNoise(vec2(row,floor(time*12.)))-.45);
      vec3 grain = texture2D(fragments,plane + vec2(.015*tick,0.)).rgb;
      vec2 cut = vec2(floor(v.x*20.)/20.,v.y);
      vec3 ribbon = texture2D(bands,cut*vec2(.86,1.25)+vec2(.053*tick,.025*time)).rgb;
      float line = texture2D(bands,vec2(.38+.07*sin(tick),v.y*.8+.021*tick)).g;
      float tear = smoothstep(.28,.66,peak(ribbon)+line*.32);
      float pull = (.004+.032*slip)*tear;
      vec2 uv = v;
      uv.x += (ribbon.r-ribbon.b+line-.23)*pull + offset*.057;
      vec2 shift = vec2(stepUV.x*(.6+tear*1.1)+abs(offset)*.011,0.);
      vec3 split = vec3(texture2D(frame,uv+shift).r,texture2D(frame,uv).g,texture2D(frame,uv-shift).b);
      vec3 color = mix(original,split,.34+.58*slip);
      // Restrict the blue/ivory separation to damaged pixels in the sky and wet asphalt.
      vec3 cobalt = vec3(.006,.031,.79);
      vec3 paper = vec3(.84,.83,.73);
      float density = peak(grain);
      float field = max(floorMask*.64,skyMask*.9);
      float coverage = smoothstep(.18,.56,density)*field;
      float white = smoothstep(.69,.92,dot(grain,vec3(.28,.57,.15)));
      float relief = 1.-smoothstep(.08,.46,peak(original));
      color += mix(cobalt,paper,white)*coverage*relief*(.18+.16*slip);
      color += mix(cobalt,ribbon*ribbon,.23)*tear*relief*(.013+.19*slip*band);
      return color;
    }
    vec3 viewAt(vec2 uv) {
      float depth=texture2D(sceneDepth,uv).r;
      vec4 pos=inverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
      return pos.xyz/pos.w;
    }
    // Small, stable contact shadows at the pavement, window reveals and
    // shop fittings. Reconstruct positions from the existing depth attachment.
    float ambientVisibility(){
      vec3 eye=viewAt(v);
      vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
      if(eye.z < -95.)return 1.;
      vec2 dir=vec2(.95,.31225);
      float radius=clamp(.53/(-eye.z*stepUV.y),3.,36.);
      float blocked=0.;
      for(int i=0;i<14;i++){
        dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        float t=(float(i)+1.)/14.;
        vec2 offset=round(dir*(1.+t*t*radius))*stepUV;
        vec3 d=viewAt(v+offset)-eye;
        float d2=dot(d,d);
        float facing=max(0.,dot(n,d)*inversesqrt(.0001+d2)-.085);
        blocked+=facing/(1.+d2*1.44);
      }
      return 1.-min(.52,blocked*.117)*(1.-smoothstep(53.,95.,-eye.z));
    }
    void main(){vec3 c=texture2D(frame,v).rgb;
    if(amount>.9) c=damagedSignal(c);
    if(amount==0.)c*=ambientVisibility();
    else c+=texture2D(glow,v).rgb*.58*amount;
    float line=.5+.5*cos(gl_FragCoord.y*3.14159);
    if(amount>.9) c*=1.-.09*amount*line;
    vec2 offset=(v-.5)*2.;c*=1.-.11*amount*dot(offset,offset);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    if(amount>.9) gl_FragColor.rgb=printScreen(gl_FragColor.rgb);
    }`);
  const size=new T.Vector2();
  return {
    depth:source.depthTexture,
    resize(){renderer.getDrawingBufferSize(size);source.setSize(size.x,size.y);glow.setSize(Math.max(1,size.x>>2),Math.max(1,size.y>>2));step.value.set(1/size.x,1/size.y)},
    tier(key){
      strength.value=key==='free'?1:key==='pro'?.34:0;
      const samples=key==='free'?0:Math.min(renderer.capabilities.maxSamples,key==='ultra'?4:2);
      if(source.samples!==samples){source.dispose();source.samples=samples}
    },
    render(scene,camera){
      renderer.setRenderTarget(source);
      renderer.render(scene,camera);
      inverseProjection.value.copy(camera.projectionMatrixInverse);
      cameraWorld.value.copy(camera.matrixWorld);
      time.value=reduceMotion.matches?0:performance.now()*.001;
      if(strength.value>0){renderer.setRenderTarget(glow);renderer.render(blur,ortho)}
      renderer.setRenderTarget(null);renderer.render(finish,ortho)}
  };
}
