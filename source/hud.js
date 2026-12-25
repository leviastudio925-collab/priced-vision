const byId = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const directionKeys = { KeyW:'ArrowUp', KeyA:'ArrowLeft', KeyS:'ArrowDown', KeyD:'ArrowRight' };

function gallery(works) {
  const stage=byId('stage'), projector=byId('projector');
  const slide=byId('slide'), echo=byId('echo');
  let index=0, drag=null, lastTurn=-Infinity;
  const buttons=works.map(({title},i)=>{
    const btn=document.createElement('button');
    btn.setAttribute('aria-label',title);
    btn.title=title;
    btn.onclick=()=>show(i);
    byId('works-index').append(btn);
    return btn;
  });
  function show(n) {
    index=(n+works.length)%works.length;
    const {title,artwork,caption,accent}=works[index];
    slide.setAttribute('aria-label',title+' — '+caption);
    byId('slide-name').textContent=title+', '+(index+1)+' of '+works.length;
    projector.style.setProperty('--accent',accent);
    // The same canvas textures are used by the facade projectors in the street.
    for(const plane of [slide,echo]){
      plane.width=artwork.width;plane.height=artwork.height;
      plane.getContext('2d').drawImage(artwork,0,0);
    }
    const label=(index+1)+'. '+title.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()).replace('Vr ','VR ');
    buttons.forEach((b,i)=>{
      if(index===i)b.setAttribute('aria-current','true');
      else b.removeAttribute('aria-current');
      b.textContent=i===index?label:'';
    });
    projector.classList.remove('tune');
    void projector.offsetWidth;
    projector.classList.add('tune');
  }
  const step=delta=>show(index+delta);
  byId('prev').onclick=()=>step(-1);
  byId('next').onclick=()=>step(1);
  stage.onpointerdown=e=>{
    if(e.isPrimary){stage.setPointerCapture(e.pointerId);drag=e.clientX}
  };
  stage.onpointermove=e=>{
    if(reduced.matches || !e.isPrimary)return;
    projector.style.setProperty('--turn', (e.clientX/innerWidth-.5)*11+'deg');
    projector.style.setProperty('--tilt', (.5-e.clientY/innerHeight)*7+'deg');
  };
  stage.onpointerup=e=>{
    if(e.isPrimary && drag!==null && Math.abs(e.clientX-drag)>38)step(e.clientX<drag?1:-1);
    drag=null;
  };
  stage.onpointercancel=()=>drag=null;
  stage.addEventListener('wheel',e=>{
    const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    if(!e.ctrlKey && Math.abs(d)>3 && e.timeStamp-lastTurn>370){
      step(Math.sign(d));lastTurn=e.timeStamp;
    }
  },{passive:true});
  return {open:()=>show(index),step};
}

function mixer(music) {
  const button=byId('sound'), notice=byId('now-playing');
  const ctx=button.querySelector('canvas').getContext('2d');
  ctx.fillStyle=getComputedStyle(button).getPropertyValue('--ink').trim();
  const spectrum=new Uint8Array(24);
  let state,timeout,drawn=0;
  button.onclick=()=>music.toggle();
  return function update(ms){
    const active=music.playing;
    if(active!==state){
      state=active;
      button.setAttribute('aria-pressed',String(active));
      button.setAttribute('aria-label',active?'Mute music':'Play music');
      clearTimeout(timeout);
      notice.hidden=!active;
      if(active)timeout=setTimeout(()=>notice.hidden=true,3000);
      drawn=-Infinity;
    }else if(!active || reduced.matches || ms-drawn<55)return;
    drawn=ms;
    if(active)music.levels(spectrum);
    ctx.clearRect(0,0,40,36);
    for(let i=0;i<4;i++){
      let height=8;
      if(active){
        const peak=Math.max(...spectrum.subarray(i*3+1,i*3+4));
        height=reduced.matches?[14,32,21,26][i]:10+Math.round(peak/255*24);
      }
      ctx.fillRect(2+i*10,34-height,6,height);
    }
  };
}

function bindWalk(walk) {
  const pads=new Map();
  for(const btn of byId('walk-controls').querySelectorAll('button')){
    const code=btn.dataset.key;
    pads.set(code,btn);
    btn.onpointerdown=e=>{
      if(e.button!==0)return;
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('pressed');
      if(code==='Space')walk.jump();else walk.steer(code,true);
    };
    btn.onlostpointercapture=()=>{
      walk.steer(code,false);
      btn.classList.remove('pressed');
    };
    btn.onclick=e=>{
      if(e.detail)return;
      if(code==='Space')walk.jump();
      else{walk.steer(code,true);setTimeout(()=>walk.steer(code,false),180)}
    };
  }
  byId('resume-walk').onclick=walk.enter;
  function light(e){
    const btn=pads.get(directionKeys[e.code]||e.code);
    if(btn)btn.classList.toggle('pressed',e.type==='keydown');
  }
  window.addEventListener('keyup',light);
  window.addEventListener('keydown',light);
  function clear(){
    walk.resetInput();
    for(const btn of pads.values())btn.classList.remove('pressed');
  }
  window.addEventListener('blur',clear);
  return clear;
}

function bindMenu(button,go){
  const label=button.textContent.toUpperCase();
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  button.setAttribute('aria-label',label);
  let timer;
  function reveal(){
    if(reduced.matches)return;
    clearInterval(timer);
    let i=-2;
    timer=setInterval(()=>{
      button.textContent=Array.from(label,(c,n)=>n<i?c:chars[Math.floor(Math.random()*chars.length)]).join('');
      if(i++>=label.length)clearInterval(timer);
    },32);
  }
  button.onpointerenter=reveal;
  button.onclick=()=>{reveal();go(button.dataset.page)};
}

export function createHUD(street,walk,world){
  const root=document.documentElement, hud=byId('hud');
  const works=gallery(street.works), volume=mixer(street.music), reset=bindWalk(walk);
  const main=[...byId('topmenu').querySelectorAll('button')];
  const mission=byId('mission'), original=mission.textContent;
  let page='explore', collected, previousWalk, start=0, frames=0;
  function go(next){
    if(next===page)return;
    reset();
    page=root.dataset.view=hud.dataset.page=next;
    world.inert=page!=='explore';
    byId('works').hidden=page!=='works';
    byId('about').hidden=page!=='about';
    if(page!=='explore')byId('street-ads').hidden=true;
    for(const b of main){
      if(b.dataset.page===page)b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
    }
    if(page==='works')works.open();
    if(page==='about')byId('about').scrollTop=0;
    if(page==='explore')world.focus({preventScroll:true});
    else if(!hud.contains(document.activeElement)||!document.activeElement.offsetWidth)
      main.find(b=>b.dataset.page===page).focus({preventScroll:true});
  }
  function visible(show){
    if(!show){
      go('explore');
      reset();
      byId('street-ads').hidden=true;
      world.focus({preventScroll:true});
    }
    hud.hidden=!show;
  }
  const toggle=()=>visible(hud.hidden);
  window.habitat={...window.habitat,setUIVisible:visible,isUIVisible:()=>!hud.hidden,toggleUI:toggle};
  visible(new URLSearchParams(location.search).get('ui')!=='0');
  for(const b of main)bindMenu(b,go);
  for(const b of hud.querySelectorAll('.about-links button'))b.onclick=()=>go(b.dataset.page);
  byId('hide-ui').onclick=toggle;
  hud.addEventListener('click',e=>{
    if(e.detail)e.target.closest('button')?.blur();
  });
  let lastTap;
  world.addEventListener('pointerup',e=>{
    if(!hud.hidden || e.pointerType!=='touch')return;
    if(lastTap && e.timeStamp-lastTap.timeStamp<350 &&
      Math.hypot(e.clientX-lastTap.clientX,e.clientY-lastTap.clientY)<32){
      visible(true);lastTap=null;
    }else lastTap=e;
  });
  // Capture navigation before gameplay handlers so browsing a poster never moves the player.
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    const key=e.code;
    const handled=()=>{
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if(key==='KeyH' || key==='KeyM' || (key==='Escape' && hud.hidden)){
      handled();
      if(!e.repeat){if(key==='KeyM')street.music.toggle();else toggle()}
      return;
    }
    if(page==='explore')return;
    if(key==='Escape'){handled();go('explore');return}
    if(page==='works' && ['ArrowLeft','ArrowRight'].includes(key)){
      handled();if(!e.repeat)works.step(key==='ArrowRight'?1:-1);
      return;
    }
    // Leave native keyboard navigation, scrolling and button activation intact.
    e.stopImmediatePropagation();
  },true);

  function update(ms,walking,loaded){
    if(hud.inert && loaded)hud.inert=false;
    if(previousWalk!==walking){
      previousWalk=walking;
      byId('walk-controls').hidden=!walking;
      byId('resume-walk').hidden=walking;
    }
    if(collected!==street.collected){
      collected=street.collected;
      byId('order-status').textContent=collected?'Record collected':'Pickup on hold';
      mission.textContent=collected?'You picked up After Hours. Return to bus stop 04 and click the slip to reserve it again.':original;
    }
    volume(ms);
    frames++;
    if(ms-start>=800){
      const avg=(ms-start)/frames;
      const fps=Math.round(1000/avg)+' FPS';
      byId('telemetry').textContent=innerWidth<=760?'WebGL 2 / '+fps:
        'Offline, Engine: WebGL 2, Frame: '+avg.toFixed(1)+' ms, '+fps;
      start=ms;frames=0;
    }
  }
  return {update,reset,showAds:()=>page==='explore'&&!hud.hidden};
}
