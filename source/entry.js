// This script runs before the embedded scene data or the module graph is read.
const entry = (() => {
  const get=id=>document.getElementById(id);
  const screen=get('entry'), bar=get('entry-progress'), world=get('world');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const spiral=get('assets/street/spiral.png').textContent;
  get('entry-spin').style.maskImage='url("data:image/png;base64,'+spiral+'")';
  let step='loading', timer;
  function setStep(value){screen.dataset.step=step=value}
  function report(value,label){
    if(step!=='loading')return;
    bar.value=Math.max(bar.value,Math.round(value));
    get('entry-percent').textContent=bar.value+'%';
    get('entry-detail').textContent=label;
  }
  function enter(){
    if(step!=='intro')return;
    clearTimeout(timer);
    setStep('playing');
    window.removeEventListener('keydown',input,true);
    world.inert=false;
    world.focus({preventScroll:true});
    screen.inert=true;
    setTimeout(()=>screen.remove(),reduced.matches?0:350);
  }
  function input(e){
    if(step==='error'||e.ctrlKey||e.metaKey||e.altKey)return;
    if(step==='intro' && !e.repeat){
      if(/^(Digit[123]|Arrow(Up|Down|Left|Right)|Key[WASDFHM])$/.test(e.code)){
        enter();return;
      }
      if(['Escape','Enter','Space'].includes(e.code)){enter();e.preventDefault()}
    }
    e.stopImmediatePropagation();
  }
  function ready(){
    if(step!=='loading')return;
    report(100,'Ready');
    window.removeEventListener('error',fail);
    setStep('ready');
    // Give the completed scene one paint before crossfading to the controls.
    timer=setTimeout(()=>{
      setStep('intro');
      if(new URLSearchParams(location.search).get('ui')==='0'){enter();return}
      get('loading').inert=true;
      get('intro').hidden=false;
      get('intro-skip').focus({preventScroll:true});
      timer=setTimeout(enter,5200);
    },reduced.matches?0:300);
  }
  function fail(){
    if(step!=='loading')return;
    setStep('error');
    get('entry-title').textContent='Old Town could not load';
    get('entry-detail').textContent='Use a WebGL 2 browser and retry.';
    bar.hidden=true;
    get('entry-retry').hidden=false;
    get('entry-retry').focus();
  }
  get('entry-retry').onclick=()=>location.reload();
  get('intro-skip').onclick=enter;
  window.addEventListener('keydown',input,true);
  window.addEventListener('error',fail);
  return {report,ready,fail,get playing(){return step==='playing'}};
})();
