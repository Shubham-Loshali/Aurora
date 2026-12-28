'use strict';

let applyDisplayEffect;

(() => {
  const root=byId('effects'), world=byId('fxWorld'), canvas=byId('fxCanvas');
  const dock=byId('fxDock'), panel=byId('fxPanel'), signal=byId('signal');
  const names={
    particle:'Particle wave',hole:'Black hole',spiral:'Galaxy',rain:'Rain',bolt:'Lightning',aurora:'Northern lights',
    spectrum:'Spectrum',ring:'Pulse ring',scope:'Oscilloscope',embers:'Embers',warp:'Starfield',liquid:'Liquid',
    meteor:'Meteor shower',tunnel:'Neon tunnel',ripple:'Ripples',plasma:'Plasma',matrix:'Matrix rain',sphere:'Particle sphere',
    flies:'Fireflies',dna:'Double helix',edge:'Edge equalizer',smoke:'Smoke',waves:'Waves',orbit:'Orbits',grid:'Synth grid',snow:'Snow'
  };
  const ambient=new Set(['hole','spiral','rain','aurora','embers','warp','liquid','meteor','ripple','matrix','flies','smoke','snow']);
  const colours=['#ffad32','#fff8ea','#439af5','#6de2a6','#ef4141','#bc86ff','#ff68ac'];
  const hues=[36,0,211,151,0,268,333];
  const initial={hole:0,spiral:2,liquid:0,bolt:2,rain:2,waves:1,particle:5,aurora:3,ring:6,scope:3,
    embers:0,warp:1,meteor:2,tunnel:5,ripple:2,plasma:5,matrix:3,sphere:2,flies:0,dna:2,edge:5,
    smoke:5,orbit:0,grid:6,snow:1,spectrum:2};
  let needsPaint=true, paused=false;
  const sliders=[
    ['intensity','Intensity',0,100,82],['bass','Bass response',0,100,68],
    ['speed','Speed',0,25,8],['density','Particles',0,100,74]
  ];
  const saved=storedJson('effectsStudio',{}) || {};
  let kind=typeof saved.kind==='string' && Object.hasOwn(names,saved.kind)?saved.kind:'particle';
  const presets={};
  for(const key of Object.keys(names)) {
    const stored=saved.presets?.[key] || {};
    presets[key]={colour:Number.isInteger(stored.colour) && colours[stored.colour]?stored.colour:initial[key]};
    for(const [id,,min,max,value] of sliders)
      presets[key][id]=Number.isInteger(stored[id])?Math.min(max,Math.max(min,stored[id])):value;
  }
  let time=0, last=0, frame=0, idle=0, full=false, energy=0, lastSample=0;
  const sync=byId('fxSync'), sourceLabel=signal.querySelector('span'), rim=byId('fxRim');
  sync.checked=saved.sync!==false;
  let applied=saved.keep===true;
  let sample=[0,0,0,0], pendingWaveform='', waveform=null, bands=null;
  const current=()=>presets[kind];
  let effectRevision=0;
  function publishEffect() {
    displayEffect=world.hidden ? null : {
      revision:++effectRevision, kind, settings:current(), sync:sync.checked, paused, rim:rim.checked
    };
    publishSceneDisplay();
  }
  function persist() {
    save('effectsStudio',JSON.stringify({kind,presets,sync:sync.checked,keep:applied}));
    publishEffect();
  }
  function resetSignal() {
    sample=[0,0,0,0];
    pendingWaveform='';
    lastSample=energy=0;
    waveform=bands=null;
    needsPaint=true;
  }
  sync.onchange=()=>{
    resetSignal();
    byId('fx-bass').disabled=!sync.checked;
    appearance();
    persist();
  };
  const setPanel=show=>{
    panel.hidden=!show;
    byId('fxTune').setAttribute('aria-expanded',String(show));
  };
  function wake() {
    root.classList.remove('quiet');
    clearTimeout(idle);
    if(root.hidden || !full)return;
    idle=setTimeout(()=>{
      if(root.matches(':has(:active)') || root.matches(':has(:focus-visible)')) return;
      root.classList.add('quiet');
    },1800);
  }
  function toggleFull(on) {
    full=on;
    host.postMessage(on || fullscreen?'studioFull':'studioWindow');
    byId('fxFull').setAttribute('aria-pressed',String(on));
    root.classList.toggle('immersive',on);
    byId('fxFull').ariaLabel=on?'Exit immersive':'Immersive';
    wake();
  }
  function appearance() {
    const p=current(), tint=colours[p.colour];
    const hue=hues[p.colour]-hues[initial[kind]];
    const filter=p.colour===1?'saturate(0)': 'hue-rotate('+hue+'deg)';
    world.style.filter=filter+' brightness('+(.28+p.intensity*.0088)+')';
    world.style.setProperty('--rim',tint);
    needsPaint=true;
    if(companionView)return;
    for(const [i,button] of Array.from(byId('fxColors').children).entries())
      button.setAttribute('aria-pressed',String(i===p.colour));
    syncEffectsDesktopGlow();
  }
  function syncEffectsDesktopGlow() {
    desktopEffectTint=root.hidden ? null : colours[current().colour];
    desktopEffectMotion=root.hidden ? null : sync.checked?'music':'flow';
    syncDesktopGlow();
  }
  function select(key) {
    kind=key;
    bands=null;
    root.dataset.fx=world.dataset.fx=key;
    byId('fx-density').parentElement.hidden=['aurora','ring','scope','tunnel','ripple','plasma','matrix','dna','smoke','orbit','grid'].includes(key);
    byId('fxName').textContent=names[key];
    for(const button of dock.children) button.setAttribute('aria-pressed',String(button.dataset.kind===key));
    for(const [id] of sliders) {
      const input=byId('fx-'+id);
      input.value=current()[id];
      labelValue(id,input);
    }
    appearance();
    persist();
    wake();
  }
  function labelValue(id,input) {
    fillRange(input);
    input.nextElementSibling.value=id==='speed'?(input.value/10).toFixed(1)+'×':input.value+'%';
  }
  function buildControls() {
    for(const [id,name,min,max] of sliders) {
      const label=document.createElement('label'), control=document.createElement('input'), out=document.createElement('output');
      control.type='range';control.id='fx-'+id;control.min=min;control.max=max;
      control.setAttribute('aria-label',name);
      control.oninput=()=>{
        needsPaint=true;
        current()[id]=control.valueAsNumber;
        labelValue(id,control);
        if(id==='intensity') appearance();
        persist();
      };
      label.append(name,control,out);
      byId('fxSliders').append(label);
    }
    colours.forEach((tint,i)=>{
      const button=linkButton('',['Gold','Pearl','Blue','Mint','Red','Violet','Pink'][i],()=>{
        current().colour=i;appearance();persist();
      });
      button.style.setProperty('--tint',tint);
      byId('fxColors').append(button);
    });
    byId('fx-bass').disabled=!sync.checked;
  }

  // Flow along a smoothly varying surface with narrow highlights at the folds.
  function liquid(ctx,w,h,t,e) {
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    const columns=w>400?155:60, rows=w>400?160:64;
    for(let i=0;i<rows;i++) {
      const z=i/rows, depth=z-.5;
      const silk=ctx.createLinearGradient(0,0,w,0);
      const hot=Math.sin(z*16+t*.38)>.35;
      const stops=hot?['#a34516','#ffb862','#fff0c9','#723519','#e39947']:
        ['#354d9e','#529ce6','#a8dcff','#4763be','#172259'];
      stops.forEach((colour,j)=>silk.addColorStop(j/4,colour));
      ctx.strokeStyle=silk;
      const glint=Math.pow(.5+.5*Math.cos(z*38+t*.73),10);
      ctx.globalAlpha=.065+.24*glint+.055*Math.cos(z*19+t)+.07*e;
      ctx.lineWidth=Math.max(1.1,h/rows)*(1.1+glint*.4);
      ctx.beginPath();
      for(let j=0;j<=columns;j++) {
        const u=j/columns;
        const a=6.3*u+z*4+t*.64;
        const fold=.5*Math.sin(2.4*a-z*3+t*.23)+Math.cos(4.8*u-z*6-t*.42);
        const y=.54+depth*.79+.19*Math.sin(a)+(.092+.052*e)*fold+.038*Math.sin(u*12+z*13+t)+.11*(.5-u);
        ctx.lineTo(u*w,h*y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function bolt(ctx,w,h,t,e) {
    ctx.save();
    const mainPath=new Path2D(), forks=new Path2D(), twigs=new Path2D();
    const random=rng(439);
    // Recursive displacement keeps every fork anchored while its tip drifts.
    function arc(path,x,y,u,v,depth,spread) {
      if(!depth) {path.lineTo(u,v);return;}
      const phase=random()*6.28;
      const dx=spread*(.69*Math.sin(t*2.7+phase)+random()-.5);
      const midX=(x+u)/2+dx, midY=(y+v)/2+spread*(random()-.5)*.67;
      arc(path,x,y,midX,midY,depth-1,spread*.52);
      if(depth===5 && path===mainPath || depth===3 && path===forks) {
        const child=path===mainPath?forks:twigs;
        const length=w*(path===mainPath ? .19 : .048);
        child.moveTo(midX,midY);
        arc(child,midX,midY,midX+length*(random()<.5?-1:1),midY+length*random(),depth-1,length*.21);
      }
      arc(path,midX,midY,u,v,depth-1,spread*.52);
    }
    mainPath.moveTo(w*.65,-8);
    arc(mainPath,w*.65,-8,w*.28,h+8,9,w*.122);
    ctx.lineJoin='round';ctx.lineCap='round';ctx.globalCompositeOperation='lighter';
    const bloom=ctx.createRadialGradient(w*.45,h*.45,0,w*.45,h*.45,h*.64);
    bloom.addColorStop(0,'#214899');bloom.addColorStop(1,'transparent');
    ctx.fillStyle=bloom;ctx.globalAlpha=.35+.4*e;ctx.fillRect(0,0,w,h);
    for(const [path,scale] of [[twigs,.19],[forks,.46],[mainPath,1]]) {
      for(const [width,opacity] of [[32,.036],[14,.09],[6,.22],[2,.48],[1,.96]]) {
        ctx.strokeStyle=width===1?'#f2fcff':'#338aff';
        ctx.globalAlpha=opacity*(.7+.3*e)*Math.sqrt(scale);
        ctx.lineWidth=Math.max(.45,width*w/920*scale)*(1+e*.48);
        ctx.stroke(path);
      }
    }
    ctx.restore();
  }
  function halo(ctx,w,h,t,e) {
    const size=Math.max(w/1.6,h);
    ctx.save();
    ctx.translate(w/2-.12*size,h/2-.067*size);
    ctx.globalCompositeOperation='lighter';
    const ring=ctx.createRadialGradient(0,0,size*.19,0,0,size*.44);
    ring.addColorStop(0,'transparent');ring.addColorStop(.11,'#ffb244');
    ring.addColorStop(.42,'#f46710');ring.addColorStop(1,'transparent');
    ctx.globalAlpha=.09+.57*e+.04*Math.cos(t*2);
    ctx.fillStyle=ring;ctx.fillRect(-size*.45,-size*.45,size*.9,size*.9);
    ctx.rotate(-.28);
    ctx.beginPath();ctx.rect(-size,-size,2*size,2*size);ctx.moveTo(-size*.207,0);ctx.arc(0,0,size*.207,Math.PI,2*Math.PI);ctx.clip("evenodd");
    for(let i=0;i<52;i++) {
      const [a,b,c]=visualSeeds[i], radius=size*(.28+.46*a);
      ctx.beginPath();
      ctx.ellipse(0,0,radius,radius*(.17+c*.05),0,t*(1.3-a)+b*6.28,t*(1.3-a)+b*6.28+.18+c*.32);
      ctx.strokeStyle='#ffab4a';ctx.globalAlpha=.09+e*.25;ctx.lineWidth=.5+c;ctx.stroke();
    }
    ctx.restore();
  }
  function dust(ctx,w,h,t,e,p) {
    const size=Math.max(w/1.6,h);
    ctx.save();ctx.globalCompositeOperation='lighter';
    ctx.fillStyle=['hole','liquid'].includes(kind)?'#ffc774':'#b2dfff';
    for(let i=0;i<p.density*12;i++) {
      const [a,b,c]=visualSeeds[i];
      let x=w*a, y=h*((b+t*(.01+.04*c))%1);
      if(kind==='hole') {
        const angle=t*(.17+1.6*(1-a)**2)+b*6.28;
        const r=size*(.24+.83*a);
        const u=r*Math.cos(angle),v=r*Math.sin(angle)*(.15+.27*c);
        y=h/2-size*.067+v*.961-u*.276;
        x=w/2-size*.12+u*.961+v*.276;
        if(y>h/2+size*.18 || (v<0 && u*u+v*v<size*size*.049)) continue;
      }
      ctx.globalAlpha=(.12+.42*c+.38*e)*(.62+.38*Math.sin(t*3+a*104));
      const d=.5+c*c*1.6+e;
      ctx.fillRect(x,y,d,d);
    }
    ctx.restore();
  }
  function render(ctx,w,h,key,t,e,p,thumbnail=false) {
    ctx.clearRect(0,0,w,h);
    const audio=!thumbnail && sync.checked && !reduceStars.matches ? {waveform,bands} : null;
    if(drawAuroraField(ctx,w,h,key,t,e,p.density,thumbnail,audio))return;
    if(key==='hole') halo(ctx,w,h,t,e);
    else if(key==='bolt') bolt(ctx,w,h,t,e);
    else if(key==='liquid') liquid(ctx,w,h,t,e);
    else drawStudioField(ctx,w,h,['#809fff','#8dcfff','#aabbff','#c8e1ff'],key,e*.6,e,t,audio?.waveform);
    if(!thumbnail) dust(ctx,w,h,t,e,p);
  }
  function buildDock() {
    for(const [key,name] of Object.entries(names)) {
      const button=linkButton('',name,()=>{
        applied=true;
        select(key);
      });
      const art=document.createElement('div'), thumb=document.createElement('canvas');
      thumb.width=240;thumb.height=120;art.append(thumb);
      button.dataset.kind=key;
      button.append(art,name);dock.append(button);
      render(thumb.getContext('2d'),240,120,key,1,.34,presets[key],true);
    }
  }
  let lastRatio=0;
  function animate(now) {
    if(world.hidden || document.hidden) {frame=0;return;}
    frame=requestAnimationFrame(animate);
    if(now-last<1000/50)return;
    const dt=Math.min(.08,(now-last)/1000);last=now;
    const p=current(), [volume,bass,beat,connected]=sample;
    const live=connected && now-lastSample<180;
    const level=live?Math.min(1,Math.sqrt(volume)*1.35):0;
    const reactive=sync.checked && !reduceStars.matches;
    const running=!active || lighting.playing;
    const idlePulse=reactive && !lighting.playing ? lighting.heartbeatPulse(now) : 0;
    const audioPulse=reactive && live && running ?
      level*.46+(Math.sqrt(bass)*1.2+beat*.85)*p.bass/70 : 0;
    const target=Math.min(1,Math.max(audioPulse,idlePulse*p.bass/70));
    signal.classList.toggle('available',!!live);
    signal.style.setProperty('--volume',Math.round(level*100)+'%');
    const moving=!paused && !reduceStars.matches && (!reactive || running || !!lighting.heartbeat);
    if(!paused) {
      if(!running && (energy || waveform)) needsPaint=true;
      if(!live || !running || !reactive) waveform=bands=null;
      else if(pendingWaveform) {
        waveform=decodeWaveform(pendingWaveform);
        bands=['spectrum','edge','ring','particle'].includes(kind) ? frequencyBands(waveform) : null;
      } else if(!volume) waveform=bands=null;
      pendingWaveform='';
      energy+= (target-energy)*-Math.expm1(-dt*(target>energy?38:9));
      if(!reactive || (!running && !lighting.heartbeat) || energy<.002) energy=0;
      if(moving) time+=dt*p.speed*.1*(reactive ? .18+energy*1.65 : 1);
      world.style.setProperty('--bloom',Math.round(10+energy*28)+'px');
    }
    if(!moving && !needsPaint && canvas.width===Math.round(canvas.clientWidth*lastRatio) && canvas.height===Math.round(canvas.clientHeight*lastRatio))return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    const ratio=Math.min(devicePixelRatio,1.5,1920/w);
    lastRatio=ratio;needsPaint=false;
    if (canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)) {
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);
    render(ctx,w,h,kind,time,reduceStars.matches?0:energy*p.intensity*.01,p);
  }
  function enter() {
    if(!root.hidden)return;
    if(!sidebar.hidden)showSidebar(false);
    if(!library.hidden)showLibrary(false);
    if(!equalizerPanel.hidden)showEqualizer(false);
    byId('openEffects').setAttribute('aria-expanded','true');

    if(innerHeight<610)setPanel(false);
    root.hidden=false;document.body.classList.add('effects-open');
    updateEffect();
    dock.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  function updateEffect() {
    const visible=!root.hidden || applied;
    const wasVisible=!world.hidden;
    world.hidden=!visible;
    syncEffectsDesktopGlow();
    if(!visible) {
      if(!wasVisible)return;
      cancelAnimationFrame(frame);frame=0;
      host.postMessage('studioOff');
      publishEffect();
      return;
    }
    if(!wasVisible) {
      resetSignal();
      appearance();
      resumePreview();
    }
    signal.title=sourceLabel.textContent=active?'Player audio':'System audio';
    host.postMessage(root.hidden?'studioBackground':'studioOn');
    publishEffect();
  }
  root.addEventListener('trackchange',()=>{
    resetSignal();
    updateEffect();
  });
  function leave() {
    if(root.hidden)return;
    if(full) toggleFull(false);
    clearTimeout(idle);
    byId('openEffects').setAttribute('aria-expanded','false');
    root.hidden=true;document.body.classList.remove('effects-open');
    updateEffect();
    (active?byId('openEffects'):input).focus();
  }
  host.addEventListener('message',event=>{
    if(world.hidden || !event.data?.studioAudio) return;
    sample=event.data.studioAudio;
    lastSample=performance.now();
    if(paused || !sync.checked || reduceStars.matches || (active && !lighting.playing)) return;
    pendingWaveform=event.data.waveform || '';
  });
  document.addEventListener('visibilitychange',resumePreview);
  if(companionView) {
    applyDisplayEffect=effect=>{
      if(effect?.revision===effectRevision || (!effect && world.hidden))return;
      world.hidden=!effect;
      if(!effect) {
        cancelAnimationFrame(frame);
        frame=effectRevision=0;
        resetSignal();
        return;
      }
      effectRevision=effect.revision;
      kind=world.dataset.fx=effect.kind;
      presets[kind]=effect.settings;
      sync.checked=effect.sync;
      paused=effect.paused;
      world.classList.toggle('rim',effect.rim);
      bands=null;
      appearance();
      resumePreview();
    };
    return;
  }
  buildControls();
  buildDock();
  rim.checked=load('studioRim')!=='off';
  world.classList.toggle('rim',rim.checked);
  rim.onchange=()=>{
    world.classList.toggle('rim',rim.checked);
    save('studioRim',rim.checked?'on':'off');
    publishEffect();
  };
  byId('fxGlow').checked=desktopSwitch.checked;
  byId('fxGlow').onchange=()=>{
    desktopSwitch.checked=byId('fxGlow').checked;
    desktopSwitch.onchange();
  };
  byId('fxMusic').onclick=leave;
  byId('fxClear').onclick=()=>{
    applied=false;
    persist();
    leave();
  };
  byId('openEffects').onclick=()=>root.hidden?enter():leave();
  byId('fxTune').onclick=()=>setPanel(panel.hidden);
  byId('fxPause').onclick=event=>{
    paused=!paused;
    publishEffect();
    needsPaint=true;
    const button=event.currentTarget;
    button.title=button.ariaLabel=paused?'Resume effect':'Pause effect';
    button.setAttribute('aria-pressed',String(paused));
  };
  const tabs=Array.from(byId('fxTabs').children);
  tabs.forEach((tab,index)=>tab.onclick=()=>{
    for(const item of tabs)item.setAttribute('aria-pressed',String(tab===item));
    for(const item of dock.children)item.hidden=index!==0 && ambient.has(item.dataset.kind)!==(index===1);
    dock.scrollTop=0;
  });
  byId('fxFull').onclick=()=>toggleFull(!full);
  world.ondblclick=()=>toggleFull(false);
  for(const event of ['pointermove','pointerdown','pointerup','focusin','wheel']) root.addEventListener(event,wake);
  document.addEventListener('keydown',event=>{
    if(root.hidden || (displayOpen && event.key==='Escape'))return;
    wake();
    if(['Escape','F11','F2'].includes(event.key)) {
      event.preventDefault();
      if(event.repeat)return;
      if(event.key==='F2')setPanel(panel.hidden);
      else if(event.key==='Escape') { if(full)toggleFull(false); else leave(); }
      else toggleFull(!full);
    }
  });
  function resumePreview() {
    if(!world.hidden && !document.hidden && !frame) frame=requestAnimationFrame(animate);
  }
  select(kind);
  if(applied) updateEffect();
})();
