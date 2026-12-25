import { MathUtils, Vector3 } from 'three';

// The main street is a flat, continuous corridor in all three city meshes.
const street = {left:-140, right:140, near:-14, far:8, eyeHeight:2.45};
const movement = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);

export function createWalkMode(camera, orbit, canvas, cancelFlight, canStand) {
  const keys = new Set(), pad = new Set();
  const stick = {x:0, y:0};
  const returning = {position:camera.position.clone(), target:orbit.target.clone()};
  const location = camera.position.clone().set(27,street.eyeHeight,-6);
  let active=false, yaw=2.23, pitch=.15, last=0, drag=null, finger=null;

  const normalFov=camera.fov;
  let focus=null, restoring=false;
  const aim=new Vector3();
  function leaveFocus(){
    if(!focus)return false;
    focus=null;restoring=true;return true;
  }
  function inspect(mesh){
    if(!mesh)return leaveFocus();
    if(!active)return false;
    focus=mesh;restoring=false;return true;
  }
  function updateLens(dt){
    if(!focus&&!restoring)return;
    if(focus&&!focus.parent.visible)leaveFocus();
    let targetYaw=yaw,targetPitch=pitch,targetFov=normalFov;
    if(focus){
      focus.getWorldPosition(aim).sub(camera.position);
      targetYaw=Math.atan2(-aim.x,-aim.z);
      targetPitch=Math.atan2(aim.y,Math.hypot(aim.x,aim.z));
      const {width,height}=focus.geometry.parameters;
      targetFov=MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(.68*Math.max(height,width/camera.aspect)/aim.length())),15,normalFov);
    }
    const blend=1-Math.exp(-dt*9);
    const delta=targetYaw-camera.rotation.y;
    camera.rotation.set(camera.rotation.x+(targetPitch-camera.rotation.x)*blend,
      camera.rotation.y+Math.atan2(Math.sin(delta),Math.cos(delta))*blend,0,'YXZ');
    camera.fov+=(targetFov-camera.fov)*blend;camera.updateProjectionMatrix();
    if(restoring && Math.abs(camera.fov-normalFov)<.03 && Math.abs(Math.sin(delta/2))<.001 && Math.abs(targetPitch-camera.rotation.x)<.001){
      restoring=false;camera.fov=normalFov;camera.updateProjectionMatrix();camera.rotation.set(pitch,yaw,0,'YXZ');
    }
  }
  let vx=0,vz=0,rise=0,jumpY=0;
  function resetInput() {
    keys.clear();pad.clear();vx=0;vz=0;rise=0;jumpY=0;
    drag=null; finger=null; stick.x=stick.y=0;
  }
  function setActive(next) {
    if (next===active) return;
    cancelFlight();
    resetInput();
    if (next) {
      returning.position.copy(camera.position); returning.target.copy(orbit.target);
      // Flush pending orbit damping before changing camera ownership.
      orbit.enableDamping=false; orbit.update(); orbit.enableDamping=true;
      orbit.enabled=false;
      camera.position.copy(location); camera.rotation.set(pitch,yaw,0,'YXZ');
      last=0;
    } else {
      location.copy(camera.position);
      camera.position.copy(returning.position); orbit.target.copy(returning.target);
      orbit.enabled=true; orbit.update();
    }
    focus=null;restoring=false;camera.fov=normalFov;camera.updateProjectionMatrix();
    active=next;
  }
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey || e.altKey || e.metaKey || e.isComposing)return;
    if(e.code==='KeyF' && !e.repeat){setActive(!active);return}
    if(!active)return;
    if(e.code==='Space' && e.target instanceof HTMLButtonElement)return;
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)jump();return}
    if(e.key==='Escape'){if(!leaveFocus())setActive(false);return}
    if(movement.has(e.code)){leaveFocus();keys.add(e.code);e.preventDefault()}
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',resetInput);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)resetInput()});
  canvas.addEventListener('pointerdown',e=>{
    if(!active || e.button!==0)return;
    const point={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(e.pointerType==='touch' && e.clientX<canvas.clientWidth/2){
      if(finger)return;
      finger=point;
    }else{
      if(drag)return;
      drag=point;
    }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(finger?.id===e.pointerId){
      const x=(e.clientX-finger.x)/42, y=(e.clientY-finger.y)/42;
      const length=Math.max(1,Math.hypot(x,y));
      stick.x=x/length;stick.y=y/length;
      return;
    }
    if(drag?.id!==e.pointerId)return;
    if(focus){drag.x=e.clientX;drag.y=e.clientY;return}
    yaw-=(e.clientX-drag.x)*.004;
    pitch=MathUtils.clamp(pitch-(e.clientY-drag.y)*.004,-1.36,1.36);
    drag.x=e.clientX; drag.y=e.clientY;
    camera.rotation.set(pitch,yaw,0,'YXZ');
  });
  canvas.addEventListener('lostpointercapture',e=>{
    if(drag?.id===e.pointerId)drag=null;
    if(finger?.id===e.pointerId){finger=null;stick.x=stick.y=0}
  });
  function update(ms) {
    if(!active)return false;
    const dt=last?MathUtils.clamp((ms-last)/1000,0,.1):0; last=ms;
    if(Math.hypot(stick.x,stick.y)>.1)leaveFocus();
    updateLens(dt);
    const down=(a,b)=>Number(keys.has(a)||keys.has(b)||pad.has(b));
    const x=stick.x+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
    const f=-stick.y+down('KeyW','ArrowUp')-down('KeyS','ArrowDown');
    const speed=(down('ShiftLeft','ShiftRight')?15:6)/Math.max(1,Math.hypot(x,f));
    const blend=1-Math.exp(-dt*12);
    vx+=((x*Math.cos(yaw)-f*Math.sin(yaw))*speed-vx)*blend;
    vz+=((-x*Math.sin(yaw)-f*Math.cos(yaw))*speed-vz)*blend;
    if(rise!==0||jumpY>0){
      rise-=15*dt;jumpY=Math.max(0,jumpY+rise*dt);
      if(jumpY===0)rise=0;
    }
    camera.position.y=street.eyeHeight+jumpY;
    const nextX=MathUtils.clamp(camera.position.x+vx*dt,street.left,street.right);
    const nextZ=MathUtils.clamp(camera.position.z+vz*dt,street.near,street.far);
    if(canStand(nextX,camera.position.z))camera.position.x=nextX;
    if(canStand(camera.position.x,nextZ))camera.position.z=nextZ;
    return true;
  }
  function jump(){if(active && jumpY===0)rise=5.8}
  function steer(code,down){
    if(down && active){leaveFocus();pad.add(code)}
    else pad.delete(code);
  }
  return {update, inspect, resetInput, steer, jump, enter:()=>setActive(true), exit:()=>setActive(false)};
}
