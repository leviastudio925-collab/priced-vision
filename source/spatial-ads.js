import * as T from 'three';

const blue = '#1022ca';
const paper = '#e9e9de';
const dark = '#15141c';
const titleHeight = 32;

// A half-mask, mirrored around the centre of the broadcast icon.
const skull = [
  '      #####', '    #######', '  #########', ' ##########', ' ##########',
  '###########', '###########', '###########', '##     ####', '##      ###',
  '##      ###', '##     ####', ' ######### ', '  #######  ', '   #####   ',
  '  #########', '  ## ######', '     # # # '
];

function skullImage(c, open) {
  c.save();
  c.translate(174, 60);
  c.scale(10, 10);
  c.fillStyle = paper;
  for (const flip of [1, -1]) {
    c.save();
    c.scale(flip, 1);
    skull.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '#') c.fillRect(x - 11, y, 1, 1);
      }
    });
    c.fillRect(-7, 17, 1, open ? 5 : 3);
    c.fillRect(-6, open ? 21 : 19, 6, 2);
    for (let x = -6; x < 0; x += 2) c.fillRect(x, open ? 20 : 18, 1, 1);
    c.restore();
  }
  c.restore();
}

function label(c, text, x, y, size, color = paper, align = 'left') {
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px "Courier New", monospace';
  c.textAlign = align;
  c.fillText(text, x, y);
}

function windowArt(title, width, height, draw, ink = blue) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  c.fillStyle = ink;
  c.fillRect(0, 0, width, height);
  c.strokeStyle = paper;
  c.lineWidth = 3;
  c.strokeRect(5, 5, width - 10, height - 10);
  c.fillStyle = paper;
  c.fillRect(5, 5, width - 10, titleHeight);
  label(c, title, 12, 29, 24, ink);
  label(c, '×', width - 21, 31, 31, ink, 'center');
  draw(c, width, height);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function artwork(images) {
  const warning = [false,true].map(open =>
    windowArt('VIRUS DETECTED', 348, 458, c => {
      skullImage(c, open);
      label(c, 'ACCESS TO FILE', 174, 342, 33, paper, 'center');
      label(c, 'WAS DENIED', 174, 379, 33, paper, 'center');
      c.fillStyle = paper;
      c.fillRect(19, 399, 310, 36);
      label(c, 'NIGHTSHIFT.FM', 174, 426, 26, blue, 'center');
    })
  );
  const loading = [];
  for (let n = 0; n <= 10; n++) {
    loading.push(windowArt('LOADING', 476, 174, c => {
      label(c, 'SIDE_A.EXE', 16, 101, 59);
      c.strokeRect(19, 116, 436, 40);
      for (let i = 0; i < 10; i++) {
        c.fillStyle = i < n ? paper : '#8292fc';
        c.fillRect(26 + 43*i, 122, 35, 28);
      }
    }));
  }
  const shutdown = Array.from({length:12}, (_,n) =>
    windowArt('ERROR', 392, 232, c => {
      label(c, 'SYSTEM', 196, 105, 54, paper, 'center');
      label(c, 'SHUTDOWN', 196, 160, 54, paper, 'center');
      for (let i = 0; i < 12; i++) {
        c.fillStyle = i <= n ? paper : '#596be2';
        c.fillRect(20+i*30, 180, 23, 31);
      }
    })
  );
  function advert(title, image) {
    return windowArt(title, 440, 283, (c, w, h) => {
      const scale = Math.min((w-30)/image.width,(h-62)/image.height);
      const iw = image.width*scale, ih = image.height*scale;
      c.filter = 'grayscale(1) contrast(1.4)';
      c.drawImage(image, (w-iw)/2, (h+titleHeight-ih)/2, iw, ih);
    }, dark);
  }
  return {warning, loading, shutdown,
    diner:[advert('NEON DINER', images['sign-diner'])],
    arcade:[advert('GAME HUB', images['sign-party'])]};
}

// Fixed poses in street space. Keep the central walking path clear at eye level.
const placements = [
  // artwork, x, elevation, z, width, yaw, pitch, roll
  ['warning', 19.3, 8.7, 10.8, 3.75, 2.44, .08, -.064],
  ['loading', 9.6, 6.15, -3.4, 5.35, 1.17, -.28, .065],
  ['arcade', -9, 3.35, -10.6, 4.6, .85, -.04, -.09],
  ['shutdown', -8.5, 16.6, 13.7, 5.45, 2.22, .1, .05],
  ['diner', -42, 4.7, 8.8, 5.4, 2.55, -.12, -.12],
  ['loading', -62, 7.5, -9.2, 6.3, .91, -.17, .1],
  ['warning', -95, 5.2, 9.7, 3.8, 2.56, -.1, -.04],
  ['arcade', -116, 6.7, -9.7, 5.7, -.84, -.22, .04],
  ['shutdown', 44, 4.9, -10.2, 4.6, -.78, .07, -.08],
  ['diner', 69, 6.9, 8.9, 5.3, -2.55, .08, .06],
  ['loading', 92, 4.6, -9.5, 5.9, -.75, .08, -.11],
  ['arcade', 119, 7.3, 9.9, 5.6, -2.12, -.14, -.09]
];

// Detached pixels and a broken trace sit on different depth planes from the window.
function signalTrail(pivot,width,height) {
  const vertices=[];
  const cell=width*.058;
  for(let row=0;row<3;row++){
    for(let col=row%2;col<7;col+=2){
      const x=col*cell, y=row*cell, z=(col%3)*cell*.42;
      vertices.push(x,y,z, x+cell,y,z, x,y+cell,z, x,y+cell,z, x+cell,y,z, x+cell,y+cell,z);
    }
  }
  const grid=new T.BufferGeometry();
  grid.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  const checks=new T.Mesh(grid,new T.MeshBasicMaterial({
    color:blue,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true
  }));
  checks.position.set(width*.19,-height*.5-cell*4.5,.51);
  checks.renderOrder=7;
  const curve=new T.CatmullRomCurve3([
    new T.Vector3(-width*.72,-height*.38,-.91),
    new T.Vector3(-width*.31,-height*.63,.17),
    new T.Vector3(width*.14,-height*.6,.49),
    new T.Vector3(width*.71,-height*.08,-.35),
    new T.Vector3(width*.64,height*.4,-.96)
  ]);
  const trace=new T.Line(new T.BufferGeometry().setFromPoints(curve.getPoints(62)),
    new T.LineDashedMaterial({color:paper,dashSize:.09,gapSize:.088,transparent:true,depthWrite:false}));
  trace.computeLineDistances();
  trace.renderOrder=5;
  pivot.add(checks,trace);
  return (t,opacity)=>{
    checks.position.y=-height*.5-cell*4.5+Math.sin(t*1.3)*.16;
    checks.material.opacity=opacity*.93;
    trace.position.y=.28*Math.sin(t*1.68);
    trace.material.opacity=opacity*(.39+.25*Math.cos(t*1.8));
  };
}

export function spatialAds(root, images) {
  const maps = artwork(images);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const time = {value:0};
  const items = new Map();
  placements.forEach(([type,x,y,z,width,yaw,pitch,roll],index) => {
    const frames = maps[type];
    const map = frames[0];
    const height = width*map.image.height/map.image.width;
    const pivot = new T.Group();
    pivot.name = 'Airborne transmission / '+type;
    pivot.position.set(x,y,z);
    pivot.rotation.set(pitch,yaw,roll,'YXZ');
    root.add(pivot);
    const material = new T.MeshBasicMaterial({
      map,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.broadcastTime = time;
      shader.uniforms.channel = {value:index};
      shader.fragmentShader = 'uniform float broadcastTime, channel;\n'+shader.fragmentShader.replace(
        '#include <map_fragment>', `
          vec2 uv = vMapUv;
          if (!gl_FrontFacing) uv.x=1.-uv.x;
          float t = broadcastTime + channel*1.75;
          float glitch = smoothstep(.86,.98,fract(t*.52));
          float row = floor(uv.y*43.);
          float tear = sin(row*57.+floor(t*17.))*glitch;
          uv.x += tear*.038*step(.64,fract(row*.318));
          vec3 ink = texture2D(map,uv).rgb;
          ink.b = texture2D(map,uv+vec2(.012*tear,0.)).b;
          float roll = 1.-smoothstep(.0,.073,abs(uv.y-fract(t*.24)));
          diffuseColor.rgb *= ink*(.88+.12*roll);
        `
      );
    };
    const face = new T.Mesh(new T.PlaneGeometry(width,height),material);
    face.name = 'Spatial ad / '+type;
    face.renderOrder=6;
    pivot.add(face);
    const trail=type==='warning'||type==='loading' ? signalTrail(pivot,width,height) : null;
    items.set(face,{frames,pivot,y,roll,index,trail,closed:false});
  });
  return {
    faces:[...items.keys()],
    closeAction(hit) {
      const item=items.get(hit.object);
      if(!item)return;
      const side = hit.normal.z < 0 ? 1-hit.uv.x : hit.uv.x;
      const image=hit.object.material.map.image;
      if((1-side)*image.width>51 || (1-hit.uv.y)*image.height>49)return;
      return () => {item.closed=true;item.pivot.visible=false};
    },
    update(ms,enabled,camera) {
      time.value=reduced.matches?0:ms*.001;
      for(const [face,item] of items){
        const {frames,pivot,y,roll,index,closed}=item;
        const distance=camera.position.distanceTo(pivot.position);
        pivot.visible=enabled && !closed && distance<60 && distance>1.75;
        if(!pivot.visible)continue;
        const t=time.value+index*1.75;
        const frame=frames.length===2 ? Number(t%2.4<.58) : Math.floor(t*3.5)%frames.length;
        face.material.map=frames[frame];
        face.material.opacity=.97*T.MathUtils.smoothstep(distance,1.75,4)*(1-T.MathUtils.smoothstep(distance,34,60));
        pivot.position.y=y+.09*Math.sin(t*1.05);
        pivot.rotation.z=roll+.013*Math.sin(t*.76);
        item.trail?.(t,face.material.opacity);
      }
    }
  };
}
