// Offline demonstration only. The pass lasts for this page load, independently
// of the saved record pickup. Keys match the original model directories.
const plans={
  free:{rank:0,name:'Free'},
  pro:{rank:1,name:'Plus',caption:'02 / High definition at dusk'},
  ultra:{rank:2,name:'Pro',caption:'03 / Daylight, ad-free'}
};
const durationUs=10_000_000;
// Round after conversion so a fractional millisecond never loses a digit to floating-point noise.
const nowUs=()=>Math.round(performance.now()*1000);

export function createAccess(loadCity,resetInput){
  const el=id=>document.getElementById(id);
  const sheet=el('passes'),confirm=el('pass-confirm'),cancel=el('pass-cancel');
  const image=el('pass-image'),note=el('access-note');
  const tryPlan=el('pass-trial'),lead=el('pass-lead'),intro=lead.textContent;
  const clock=el('trial'),seconds=el('trial-seconds'),fraction=el('trial-fraction'),bar=el('trial-progress');
  const used=new Set();
  const options=[...sheet.querySelectorAll('input[name="pass"]')];
  const shortcuts=[...el('city-modes').querySelectorAll('button')];
  const prices=Object.fromEntries(options.map(input=>[
    input.value,input.closest('label').querySelector('.pass-rate b').textContent
  ]));
  let level=0,chosen,granted,noticeTimer,home='free',trial=null;
  const owned=key=>plans[key].rank<=level;
  const allowed=key=>owned(key)||trial?.key===key;
  function locks(){
    for(const button of shortcuts){
      const key=button.dataset.cityTier;
      button.toggleAttribute('data-locked',!allowed(key));
      if(allowed(key)){
        button.removeAttribute('aria-haspopup');
        button.title=trial?.key===key?plans[key].name+' trial':'Switch to '+plans[key].name;
      }else{
        button.setAttribute('aria-haspopup','dialog');
        button.title=plans[key].name+(used.has(key)?'':' · 10s free trial')+' · '+prices[key]+' / month (demo)';
      }
    }
  }
  function showNote(text,ok=false){
    clearTimeout(noticeTimer);
    note.textContent=text;
    note.toggleAttribute('data-ok',ok);
    note.hidden=false;
    if(!trial)noticeTimer=setTimeout(()=>note.hidden=true,2600);
  }
  function choose(key){
    chosen=key;
    const {name,caption}=plans[key];
    for(const input of options)input.checked=input.value===key;
    image.src='data:image/png;base64,'+el('plan-'+key).textContent;
    el('pass-name').textContent=name;
    el('pass-caption').textContent=caption;
    tryPlan.hidden=owned(key);
    tryPlan.disabled=used.has(key);
    tryPlan.textContent=tryPlan.disabled?name+' trial used':'Try '+name+' free for 10s';
    confirm.textContent=owned(key)?'Use '+name+' · Already unlocked':
      'Unlock '+name+' · '+prices[key]+' / month';
  }
  function showPlans(key,expired=false){
    resetInput();
    note.hidden=true;
    choose(key);
    lead.textContent=expired?plans[key].name+' trial ended. You’re back on '+plans[home].name+'.':intro;
    cancel.textContent='Stay on '+plans[home].name;
    sheet.showModal();
    sheet.scrollTop=0;
    options.find(r=>r.checked).focus({preventScroll:true});
  }
  function stopTrial(){
    clearTimeout(trial.timeout);
    trial=null;
    clock.hidden=true;
    note.hidden=true;
    delete document.documentElement.dataset.trial;
    locks();
  }
  function request(key){
    if(sheet.open || !Object.hasOwn(plans,key) || trial?.key===key)return;
    if(trial)stopTrial();
    if(owned(key)){loadCity(key);return}
    // Cancel a pending switch or return from another preview before choosing a plan.
    loadCity(home);
    showPlans(key);
  }
  function tick(now=nowUs()){
    if(!trial?.deadline)return;
    const left=Math.max(0,trial.deadline-now);
    const whole=String(Math.floor(left/1e6)).padStart(2,'0');
    if(seconds.textContent!==whole)seconds.textContent=whole;
    fraction.textContent=String(left%1e6).padStart(6,'0');
    bar.style.transform='scaleX('+left/durationUs+')';
    clock.toggleAttribute('data-urgent',left<=3_000_000);
    if(!left){
      const key=trial.key;
      stopTrial();
      showPlans(key,true);
      loadCity(home);
    }
  }
  function update(key,ready){
    if(!trial)return;
    const now=nowUs();
    if(!trial.deadline){
      if(key!==trial.key || !ready || document.hidden)return;
      // The model load and transition do not use up any of the trial.
      used.add(key);
      trial.deadline=now+durationUs;
      trial.timeout=setTimeout(tick,durationUs/1000);
      note.hidden=true;
      el('trial-label').textContent=plans[key].name+' trial';
      clock.hidden=false;
    }
    tick(now);
  }
  document.addEventListener('visibilitychange',()=>tick());
  for(const input of options)input.onchange=()=>{
    lead.textContent=intro;
    choose(input.value);
  };
  function close(){
    sheet.close();
    el('world').focus({preventScroll:true});
  }
  cancel.onclick=el('pass-close').onclick=close;
  sheet.oncancel=e=>{e.preventDefault();close()};
  sheet.onclick=e=>{
    if(e.target!==sheet)return;
    const rect=sheet.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)close();
  };
  tryPlan.onclick=()=>{
    if(!sheet.open || owned(chosen) || used.has(chosen))return;
    close();
    trial={key:chosen,deadline:0};
    document.documentElement.dataset.trial=chosen;
    locks();
    showNote('Loading '+plans[chosen].name+' trial…');
    loadCity(chosen);
  };
  confirm.onclick=()=>{
    if(!sheet.open)return;
    if(!owned(chosen)){
      level=plans[chosen].rank;
      granted=chosen;
      locks();
      showNote('Loading '+plans[chosen].name+'…');
    }
    close();
    loadCity(chosen);
  };
  // Native dialog keyboard interaction stays available while gameplay is suspended.
  window.addEventListener('keydown',e=>{
    if(sheet.open)e.stopImmediatePropagation();
  },true);
  locks();
  return {
    request,allowed,owned,update,get open(){return sheet.open},
    activated(key){
      if(owned(key))home=key;
      if(key!==granted)return;
      granted=null;
      showNote(plans[key].name+' unlocked for this session',true);
    },
    failed(key){
      if(trial?.key===key)stopTrial();
      showNote('Could not load '+plans[key].name+'. Please try again.');
    }
  };
}
