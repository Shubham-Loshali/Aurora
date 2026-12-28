'use strict';
const lighting = (() => {
  const canvas = document.querySelector('canvas'), fallback = document.querySelector('#fallback');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const defaults = {enabled:true,motion:'music',palette:'violet',first:'#4833ff',second:'#ed3bff',thickness:18,spread:72,brightness:90};
  const options = {...defaults};
  const palettes = {
    aurora:['#04ff80','#03dbf2','#194cfc','#ab1fff'],
    violet:['#584df7','#6341fa','#b447fa','#f653f0'],
    ember:['#ffae21','#ff6619','#fc304f','#fa277f']
  };
  const state = {level:0, bass:0, playing:false, preview:false, heartbeat:null, setHeartbeat, heartbeatPulse, sceneColors:null, start, stop, options, defaults, colors, manualColors, palettes};
  function manualColors() {
    const custom=[options.first,options.first,options.second,options.second];
    return options.palette==='single' ? Array(4).fill(options.first) : palettes[options.palette] || custom;
  }
  function colors() { return state.sceneColors || manualColors(); }
  let gl, program, resolution, time, beat, fade, rim, spread, thickness, density, palette, colorKey='';
  let frame = 0, previous = 0, phase = 0, energy = 0, opacity = 0;
  const vertex = 'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}';
  const fragment = `
    precision highp float;
    uniform vec2 size;
    uniform float t, energy, opacity, rim, thickness, density;
    uniform vec3 colors[4];
    uniform float softness;
    void main(){
      vec2 center=gl_FragCoord.xy-.5*size;
      float angle=atan(center.y/size.y,center.x/size.x);
      float distance=cos(angle+t-.86);
      float sweep=smoothstep(-.12,.55,distance);
      float shoulder=smoothstep(-.05,.76,cos(angle+t*1.19+.94));
      float strength=max(sweep,.27*shoulder);
      float ripple=.5+.5*sin(5.*angle+1.8*t+.6*sin(3.*angle-t));

      // Follow the glass around each corner. The broad bloom falls off from
      // the same moving inner contour as the thin saturated edge.
      float radius=6.*density;
      vec2 edge=abs(center)-(.5*size-radius);
      float signedDepth=radius-length(max(edge,0.))-min(max(edge.x,edge.y),0.);
      float depth=max(0.,signedDepth);
      float width=thickness*density*(.065+strength*(.07+.19*ripple+.25*energy));
      float core=1.-smoothstep(max(0.,width-.9*density),width+1.25*density,depth);
      float away=max(0.,depth-width*.67)/density;
      float nearBloom=.40*exp(-away/mix(1.7,5.7,softness));
      float farBloom=.23*exp(-away/mix(6.,20.,softness));
      float body=strength*(.86+.14*ripple+.34*energy);

      float hue=.5+.5*sin(.46*t+.72*sin(angle-.27*t)+.54*distance);
      vec3 color=mix(colors[0],colors[1],smoothstep(0.,.38,hue));
      color=mix(color,colors[2],smoothstep(.32,.72,hue));
      color=mix(color,colors[3],smoothstep(.64,1.,hue));
      vec3 ambient=vec3(.013,.024,.046)*exp(-depth/(5.3*density));
      vec3 light=ambient+color*body*(.48*core+nearBloom+farBloom);
      light/=max(1.,max(light.r,max(light.g,light.b))/.98);
      light*=opacity*smoothstep(-density,.6*density,signedDepth);
      light*=1.-smoothstep(.79,1.,depth/rim);
      gl_FragColor=vec4(light,1.);
    }`;
  function compile(source,type) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function setup() {
    gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
    if (!gl) return;
    try {
      program=gl.createProgram();
      gl.attachShader(program,compile(vertex,gl.VERTEX_SHADER));
      gl.attachShader(program,compile(fragment,gl.FRAGMENT_SHADER));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('link failed');
      gl.useProgram(program);
      const buffer=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const p=gl.getAttribLocation(program,'p');
      gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
      [resolution,time,beat,fade,rim]=['size','t','energy','opacity','rim'].map(name=>gl.getUniformLocation(program,name));
      spread=gl.getUniformLocation(program,'softness'); palette=gl.getUniformLocation(program,'colors[0]'); colorKey='';
      thickness=gl.getUniformLocation(program,'thickness');
      density=gl.getUniformLocation(program,'density');
      gl.enable(gl.SCISSOR_TEST);
    } catch { gl=null; }
  }
  function strip(x,y,w,h) { gl.scissor(x,y,w,h); gl.drawArrays(gl.TRIANGLES,0,3); }
  function setHeartbeat(phase,period,hits) {
    state.heartbeat = Number.isFinite(phase) && period > 0 ? {phase,period,hits,received:performance.now()} : null;
  }
  function heartbeatPulse(now) {
    const idle=state.heartbeat;
    if(!idle)return 0;
    const phaseSeconds=(idle.phase + Math.max(0,now-idle.received)/1000)%idle.period;
    return idle.hits.reduce((pulse,[onset,strength])=>{
      const age=(phaseSeconds-onset+idle.period)%idle.period;
      return Math.max(pulse,strength*Math.exp(-age/.086));
    },0);
  }
  function draw(now) {
    if (!stage.clientWidth) {
      frame=requestAnimationFrame(draw);
      return;
    }
    const dt=previous ? Math.min(.08,(now-previous)/1000) : 0;
    previous=now;
    const idle=state.playing ? null : state.heartbeat;
    const running=state.preview || state.playing || !!idle;
    const pulsing=idle && options.motion!=='still';
    const target=idle ? (pulsing ? heartbeatPulse(now) : 0) :
      running && options.motion==='music' ? (state.playing ? state.level : Math.pow(1-(now%530)/530,5)*.72) : 0;
    energy+=(target-energy)*(-Math.expm1(-dt/(target > energy ? .012 : .045)));
    opacity+=((running?1:0)-opacity)*(-Math.expm1(-dt/(running ? .24 : .43)));
    if (!reduced.matches && options.motion!=='still') phase+=dt*(.67+.48*energy);
    const baseline=reduced.matches ? .66 : .32;
    const pulseBrightness=pulsing || (state.playing && options.motion==='music') ?
      baseline+(1-baseline)*energy : 1;
    const light=options.enabled ? opacity*options.brightness/100*pulseBrightness : 0;
    const scale=Math.max(.65,Math.min(1.7,stage.clientHeight/714));
    const band=(options.thickness*.55+options.spread*.73+18)*scale;
    const stops=colors();
    const key=stops.join(',');
    if (colorKey!==key) {
      if(gl && !gl.isContextLost()) gl.uniform3fv(palette,stops.flatMap(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255)));
      colorKey=key;
    }
    if (gl && !gl.isContextLost()) {
      fallback.style.opacity=0;
      canvas.hidden=false;
      const ratio=Math.min(devicePixelRatio,1.5);
      const w=Math.round(canvas.clientWidth*ratio), h=Math.round(canvas.clientHeight*ratio);
      if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
      const b=Math.max(1,Math.min(Math.floor(h/2),Math.ceil(band*ratio)));
      gl.viewport(0,0,w,h); gl.uniform2f(resolution,w,h);
      gl.uniform1f(time,phase); gl.uniform1f(beat,energy); gl.uniform1f(fade,light); gl.uniform1f(rim,b);
      gl.uniform1f(spread,options.spread/100);
      gl.uniform1f(thickness,options.thickness); gl.uniform1f(density,scale*ratio);
      gl.scissor(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT);
      strip(0,0,w,b);strip(0,h-b,w,b);strip(0,b,b,h-2*b);strip(w-b,b,b,h-2*b);
    } else {
      canvas.hidden=true;
      const stops=colors();
      fallback.style.setProperty('--sweep','conic-gradient(from '+(22+phase*57.3)+'deg,transparent, '+stops[0]+' 13%, '+stops[3]+' 30%,transparent 49%)');
      fallback.style.setProperty('--thin',options.thickness*.29*scale+'px');
      fallback.style.opacity=light*(.76+.24*energy);
      fallback.style.filter='drop-shadow(0 0 '+(options.spread*.13*scale)+'px '+stops[2]+')';
    }
    frame=requestAnimationFrame(draw);
  }
  function start() { stop(); if (!program) setup(); frame=requestAnimationFrame(draw); }
  function stop() {
    cancelAnimationFrame(frame); frame=0; previous=0; energy=0; opacity=0;
    state.level=0; state.bass=0; state.playing=false; fallback.style.opacity=0;
  }
  canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
  canvas.addEventListener('webglcontextrestored',setup);
  return state;
})();
