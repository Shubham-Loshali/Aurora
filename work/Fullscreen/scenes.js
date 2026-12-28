'use strict';

const sceneStyle = byId('sceneStyle'), scenePalette = byId('scenePalette');
const artwork = byId('sceneArtwork'), clock = byId('sceneClock');
const constellation = byId('constellation');
const constellationWords = byId('constellationWords');
const lyricEcho = byId('lyricEcho');
const lyricWaveform = byId('lyricWaveform');
const waveformPaint = lyricWaveform.getContext('2d');
const themeColors = {
  marquee:['#922647','#e24872','#fa745e','#ffd0bf'],
  orbit:['#283078','#6d62da','#e16ce0','#f5cdff'],
  echo:['#293b92','#5479e2','#82aef8','#d9e9ff'],
  waveform:['#095849','#28c8a1','#69eed1','#c9fff3'],
  kinetic:['#a77240','#d09a58','#e0ab70','#f3d6a2'],
  constellation:['#5961d1','#73a6f6','#9487ee','#c1ccff'],
  artwork:['#a45873','#ce726b','#d6ab7f','#f7d09a'],
  chat:['#643cad','#7d59c4','#9875d4','#cfadf4'],
  ambient:['#3c4f9e','#675cbc','#756dd4','#aea5f2']
};
const sceneCache = new Map();
const storedScenes = storedJson('trackScenes', {});
const trackScenes = storedScenes && typeof storedScenes === 'object' && !Array.isArray(storedScenes) ? storedScenes : {};
let sceneClock = load('sceneClock') === 'on';
let artworkColors = null, artworkId = null;
let displayOpen = false, lastDisplayFrame = '', lastDisplayRevision = -1;
let displayEffect = null;
let ambientTimer, clockTimer, constellationBeat = -Infinity, artworkAnim = null;
let lyricEntrance = null;
let mappedLine = null;
let mapGeometry = null, mapActive = -1, mapActiveAt = -Infinity, mapDrawnAt = 0;
let synthLine = null, synthTimes = null, synthIndex = -1, popKey = '';

function resetTrackScene() {
  const pref = trackScenes[currentVideo?.id];
  sceneStyle.value = Array.from(sceneStyle.options).some(option => option.value === pref?.style) ? pref.style : 'marquee';
  scenePalette.value = pref && ['theme','lighting','violet','aurora','ember'].includes(pref.palette) ? pref.palette : 'theme';
  artworkColors = null;
  artworkId = null;
  artwork.removeAttribute('src');
  artwork.hidden = true;
  lastDisplayFrame = '';
  constellationBeat = -Infinity;
  mappedLine = null;
  mapGeometry = null; mapActive = -1;
  synthLine = synthTimes = null; synthIndex = -1; popKey = '';
  artworkAnim?.cancel(); artworkAnim = null;
  ghostAnim?.cancel(); ghostAnim = null; ghostKey = -9; popLast = '';
  skyGhost = null; shooters.length = 0;
}
function rememberScene() {
  if (!currentVideo) return;
  const id = currentVideo.id;
  delete trackScenes[id];
  trackScenes[id] = {style:sceneStyle.value, palette:scenePalette.value};
  for (const oldId of Object.keys(trackScenes).slice(0,-100)) delete trackScenes[oldId];
  save('trackScenes', JSON.stringify(trackScenes));
}

function updateSceneColors() {
  lighting.sceneColors = !active || !lyricsMode ? null : scenePalette.value === 'theme'
    ? artworkColors || themeColors[sceneStyle.value] || null
    : lighting.palettes[scenePalette.value] || null;
  const colors = lighting.colors();
  syncDesktopGlow();
  stage.style.setProperty('--glass-light', colors[3]);
  stage.style.setProperty('--glass-shade', colors[1]);
  lyricStage.style.setProperty('--scene-accent', colors[3]);
  lyricStage.style.setProperty('--scene-secondary', colors[1]);
  updateStars();
  queueConstellation();
  publishSceneDisplay();
}

function syncScene() {
  if (lyricStage.dataset.style !== sceneStyle.value || lyricStage.hidden) {
    artworkAnim?.cancel();
    artworkAnim = null;
    lyricEntrance?.cancel();
    lyricEntrance = null;
  }
  lyricStage.dataset.style = sceneStyle.value;
  const shown = active && lyricsMode;
  const ambient = shown && sceneStyle.value === 'ambient';
  byId('sceneClockButton').hidden = !ambient;
  updateSceneClock();
  clearInterval(clockTimer);
  if (ambient && sceneClock) clockTimer = setInterval(updateSceneClock, 1000);
  showAmbientControls();
  if (shown) loadSceneArtwork();
  else artwork.hidden = true;
  updateSceneColors();
  syncConstellation();
  syncWordPop();
  updateDirector();
  syncLyricEcho();
}

function selectScene() {
  const changed = lyricStage.dataset.style !== sceneStyle.value;
  rememberScene();
  syncScene();
  if (changed && shownLine >= 0 && !lyricLines.hidden) animateSceneVerse(true, true, shownWord);
}
sceneStyle.onchange = selectScene;
scenePalette.onchange = selectScene;

function updateSceneClock() {
  const now = new Date();
  clock.hidden = !sceneClock || sceneStyle.value !== 'ambient' || lyricStage.hidden;
  clock.textContent = now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
  byId('sceneClockButton').setAttribute('aria-pressed', String(sceneClock));
}
byId('sceneClockButton').onclick = () => {
  sceneClock = !sceneClock;
  save('sceneClock', sceneClock ? 'on' : 'off');
  syncScene();
};
function showAmbientControls() {
  document.body.classList.remove('ambient-quiet');
  clearTimeout(ambientTimer);
  if (lyricStage.hidden || sceneStyle.value !== 'ambient') return;
  ambientTimer = setTimeout(() => {
    if (sidebar.hidden && library.hidden && equalizerPanel.hidden) document.body.classList.add('ambient-quiet');
  }, 2850);
}
document.addEventListener('pointermove', showAmbientControls, {passive:true});
document.addEventListener('keydown', showAmbientControls);

// The cover is always loaded while lyrics are shown so every scene can take its colors from it;
// only scenes that feature the cover make the image visible.
function showArtworkImage() {
  artwork.hidden = lyricStage.hidden || !['artwork','director','marquee','orbit'].includes(sceneStyle.value) || !artwork.complete || !artwork.naturalWidth;
  if (artwork.hidden) { artworkAnim?.cancel(); artworkAnim = null; }
  else if (!artworkAnim) artworkCamera();
}
function loadSceneArtwork() {
  const id = currentVideo?.id;
  if (!id) return;
  if (artworkId === id) {
    showArtworkImage();
    return;
  }
  artworkId = id;
  artworkColors = sceneCache.get(id) || null;
  artwork.hidden = true;
  artwork.onload = () => {
    if (artworkId !== id || !currentVideo || currentVideo.id !== id) return;
    showArtworkImage();
    artworkColors = artworkColors || colorsFromImage(artwork);
    if (artworkColors) {
      sceneCache.set(id, artworkColors);
      if (sceneCache.size > 24) sceneCache.delete(sceneCache.keys().next().value);
    }
    updateSceneColors();
  };
  artwork.onerror = () => { artwork.hidden = true; };
  artwork.src = '/artwork/' + id + '.jpg';
}

function colorsFromImage(image) {
  const bitmap = document.createElement('canvas');
  bitmap.width = 48;
  bitmap.height = 32;
  const context = bitmap.getContext('2d', {willReadFrequently:true});
  context.drawImage(image, 0, 0, bitmap.width, bitmap.height);
  let pixels;
  try { pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data; }
  catch { return null; }
  const bins = Array.from({length:24}, () => ({weight:0, r:0, g:0, b:0}));
  for (let i=0; i<pixels.length; i+=4) {
    const [r,g,b] = pixels.subarray(i,i+3);
    const max = Math.max(r,g,b), delta = max-Math.min(r,g,b);
    if (max < 45 || delta < 19) continue;
    const hue = max === r ? (g-b)/delta : max === g ? 2+(b-r)/delta : 4+(r-g)/delta;
    const bin = bins[Math.floor(((hue+6)%6)*4)];
    const weight = delta * (.4 + max/255);
    bin.weight += weight;
    bin.r += r*weight; bin.g += g*weight; bin.b += b*weight;
  }
  const primary = bins.reduce((best,bin) => bin.weight>best.weight ? bin : best);
  if (!primary.weight) return null;
  const index = bins.indexOf(primary);
  const secondary = bins.reduce((best,bin,i) => {
    const distance = Math.min(Math.abs(index-i), 24-Math.abs(index-i));
    return distance >= 3 && bin.weight > best.weight ? bin : best;
  }, {weight:0});
  const rgb = bin => [bin.r,bin.g,bin.b].map(value => value/bin.weight);
  const first = rgb(primary), second = secondary.weight >= primary.weight*.15 ? rgb(secondary) : first;
  const hex = (color, lightness) => {
    const boost = Math.min(1.7, 235/Math.max(...color));
    return '#' + color.map(value => Math.round(Math.min(255,value*boost*(1-lightness)+255*lightness)).toString(16).padStart(2,'0')).join('');
  };
  return [hex(first,.02),hex(first,.2),hex(second,.08),hex(second,.34)];
}

// ---- Word timing -------------------------------------------------------------------------
// Most synced lyrics only carry a timestamp per line. For those lines the scenes estimate when
// each word is sung (spread over the line, weighted by word length) so the word effects work
// for every song. Lines with real per-word timing keep using it.
function currentSceneLine() { return lyricLines.hidden ? null : lyricTrack[shownLine] || null; }
function sceneWordTexts(line) {
  return line.words.length
    ? line.words.map(word => word.text.trim()).filter(Boolean)
    : line.text.split(/\s+/u).filter(Boolean);
}
function syntheticWordTimes(line) {
  const tokens = line.text.split(/\s+/u).filter(Boolean);
  const next = lyricTrack[shownLine + 1]?.time;
  const gap = Number.isFinite(next) ? next - line.time : 4;
  const span = Math.max(.8, Math.min(gap * .88, tokens.length * 1.1 + 1));
  const weights = tokens.map(token => token.length + 1.5);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let spent = 0;
  return weights.map(weight => {
    const time = line.time + span * spent / total;
    spent += weight;
    return time;
  });
}
function sceneActiveWord(line) {
  if (!line) return -1;
  if (line.words.length) return shownWord;
  if (synthLine !== line) { synthLine = line; synthTimes = null; synthIndex = -1; }
  return synthIndex;
}
function sceneWordsWanted() {
  return !lyricStage.hidden && ['constellation','kinetic','artwork','orbit'].includes(sceneStyle.value);
}
function tickSyntheticWords() {
  if (!sceneWordsWanted() || !active || !player?.getCurrentTime) return;
  const line = currentSceneLine();
  if (!line || line.words.length) return;
  sceneActiveWord(line);
  const position = lyricPlaybackPosition(player.getCurrentTime() || 0);
  if (position < 0) return;
  synthTimes = synthTimes || syntheticWordTimes(line);
  let index = -1;
  while (index + 1 < synthTimes.length && synthTimes[index + 1] <= position) index++;
  if (index === synthIndex) return;
  synthIndex = index;
  syncConstellationWords();
  syncWordPop();
  if (sceneStyle.value === 'orbit') updateDirector();
  queueConstellation();
}
setInterval(tickSyntheticWords, 70);

// ---- Scene engine ------------------------------------------------------------------------
// One animation loop drives every scene. It smooths the music level, finds beats on its own
// (so every scene can react, not only Constellation) and publishes --beat / --energy on the
// stage so the CSS of each scene can pulse with the music. Idle with no music: nothing runs.
const engine = {beat:0, energy:0, avg:0, prev:0, lastHit:-Infinity, lastLevel:-1, lastLevelAt:0,
  kick:-Infinity, loop:0, last:0, drawn:0, sky:0, bass:0, nextShooter:0, cssBeat:-1, cssEnergy:-1, wasPlaying:null};
const motionLevels = {calm:.55, normal:1, wild:1.55};
let sceneMotion = Object.hasOwn(motionLevels, load('sceneMotion')) ? load('sceneMotion') : 'normal';
const motionScale = () => motionLevels[sceneMotion];
{
  const label = document.createElement('label'), select = document.createElement('select');
  label.className = 'scene-select';
  select.id = 'sceneMotion';
  select.title = 'How lively the scene animations are';
  for (const [value, text] of [['calm','Calm'],['normal','Normal'],['wild','Wild']]) select.append(new Option(text, value));
  select.value = sceneMotion;
  select.onchange = () => { sceneMotion = select.value; save('sceneMotion', sceneMotion); ensureSceneLoop(); };
  label.append('Motion ', select);
  (scenePalette.closest('label') || scenePalette).after(label);
}
function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashText(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}
function rgba(hex, alpha) {
  const value = parseInt(hex.slice(1, 7), 16);
  return 'rgba(' + (value >> 16) + ',' + (value >> 8 & 255) + ',' + (value & 255) + ',' + alpha + ')';
}
function fieldMode() {
  if (lyricStage.hidden) return '';
  return {constellation:'galaxy', ambient:'bokeh', artwork:'motes'}[sceneStyle.value] || '';
}
function ensureSceneLoop() {
  if (!engine.loop && !lyricStage.hidden) engine.loop = requestAnimationFrame(sceneTick);
}
function sceneHit(now, strength) {
  if (now - engine.lastHit < 110) return;
  engine.lastHit = now;
  engine.beat = Math.max(engine.beat, Math.min(1, .55 + strength * .45));
  if (fieldMode() === 'galaxy' && strength > .75 && Math.random() < .2 * motionScale()) launchShooter();
  ensureSceneLoop();
}
function sceneTick(now) {
  engine.loop = 0;
  if (lyricStage.hidden) return;
  const dt = Math.min(.1, (now - (engine.last || now)) / 1000);
  engine.last = now;
  const calm = reduceStars.matches, playing = !!lighting.playing;
  const level = lighting.level || 0;
  if (level !== engine.lastLevel) { engine.lastLevel = level; engine.lastLevelAt = now; }
  if (playing && !calm && now - engine.lastLevelAt < 1500) {
    engine.avg += (level - engine.avg) * Math.min(1, dt * 1.6);
    if (level > Math.max(.3, engine.avg * 1.3) && level >= engine.prev) sceneHit(now, level);
    engine.prev = level;
    engine.energy += (level - engine.energy) * Math.min(1, dt * (level > engine.energy ? 18 : 5));
  } else {
    // No level coming in: breathe gently instead of freezing.
    const target = playing && !calm ? .28 + .08 * Math.sin(now / 900) : 0;
    engine.energy += (target - engine.energy) * Math.min(1, dt * 3);
    engine.prev = 0;
  }
  engine.beat = engine.beat > .004 ? engine.beat * Math.exp(-dt * 4.6) : 0;
  if (playing && !calm) engine.sky += dt * (1 + engine.energy * 1.4);
  const bassTarget = playing && !calm ? lighting.bass : 0;
  engine.bass += (bassTarget - engine.bass) * -Math.expm1(-dt / (bassTarget > engine.bass ? .038 : .19));
  if (sceneStyle.value === 'waveform') {
    const impact = calm ? 0 : Math.min(1, engine.bass * motionScale());
    drawWaveform(impact, calm ? 0 : engine.energy, engine.sky);
  }

  const beat = calm ? 0 : +(engine.beat * motionScale()).toFixed(3);
  const energy = calm ? 0 : +engine.energy.toFixed(2);
  if (beat !== engine.cssBeat) { engine.cssBeat = beat; lyricStage.style.setProperty('--beat', beat); }
  if (energy !== engine.cssEnergy) { engine.cssEnergy = energy; lyricStage.style.setProperty('--energy', energy); }

  if (playing !== engine.wasPlaying) {
    engine.wasPlaying = playing;
    for (const animation of [artworkAnim, ghostAnim]) if (animation) playing ? animation.play() : animation.pause();
  }
  if (playing && !calm && fieldMode() === 'galaxy') {
    if (!engine.nextShooter) engine.nextShooter = now + 2500;
    if (now >= engine.nextShooter) {
      launchShooter();
      engine.nextShooter = now + (5500 + Math.random() * 7500) / motionScale();
    }
  }
  if (!constellation.hidden && now - engine.drawn >= 30) {
    drawField(now, Math.min(.1, (now - engine.drawn) / 1000));
    engine.drawn = now;
  }
  if ((playing && !calm) || engine.beat > 0 || engine.energy > .01 || engine.bass > .01 || shooters.length ||
      now - engine.kick < 1800 || now - mapActiveAt < 800) ensureSceneLoop();
}
setInterval(() => { if (!lyricStage.hidden) ensureSceneLoop(); }, 250);

function drawWaveform(bass, energy, phase) {
  const width = lyricWaveform.clientWidth, height = lyricWaveform.clientHeight;
  if (!waveformPaint || !width || !height) return;
  const density = Math.min(devicePixelRatio, 1.5);
  const pixelsWide = Math.round(width * density), pixelsHigh = Math.round(height * density);
  if (lyricWaveform.width !== pixelsWide || lyricWaveform.height !== pixelsHigh) {
    lyricWaveform.width = pixelsWide;
    lyricWaveform.height = pixelsHigh;
  }
  const paint = waveformPaint;
  paint.setTransform(density,0,0,density,0,0);
  paint.clearRect(0,0,width,height);
  const colors = lighting.colors();
  const middle = height * .5;
  const amplitude = height * (.06 + .39 * bass + .05 * energy);
  const fill = paint.createLinearGradient(0,0,0,height);
  fill.addColorStop(0, rgba(colors[1], .56));
  fill.addColorStop(.5, rgba(colors[3], .08));
  fill.addColorStop(1, rgba(colors[1], .56));
  for (const direction of [-1,1]) {
    paint.beginPath();
    paint.moveTo(0,middle);
    // The envelope tapers both ends. Closely spaced samples preserve the rounded peaks.
    for (let i=1; i<=100; i++) {
      const x = i / 100;
      const envelope = Math.sin(Math.PI * x) ** 1.25;
      const wave = .57 + .31 * Math.sin(x * 20 - phase * 2.5 + direction * .38) +
        .12 * Math.sin(x * 36 + phase * 1.3);
      paint.lineTo(x * width, middle + direction * amplitude * envelope * wave);
    }
    paint.strokeStyle = rgba(colors[3], .38 + bass * .5);
    paint.lineWidth = 1.4 + bass;
    paint.stroke();
    paint.fillStyle = fill;
    paint.fill();
  }
}

// ---- Sky field (canvas) ------------------------------------------------------------------
// Constellation: a living galaxy (Milky Way band, three parallax star layers, shooting stars).
// Ambient: soft bokeh. Artwork: dust motes drifting over the cover.
const starLayers = (() => {
  const random = rng(7);
  return [[150,.5,.5],[90,.85,1],[42,1.3,1.7]].map(([count,size,speed]) => ({
    size, speed,
    stars:Array.from({length:count}, () => ({x:random(), y:random(), s:.35+random()*.65, t:random()*6.28, k:random()}))
  }));
})();
const particleSets = (() => {
  const random = rng(29);
  const make = (count, build) => Array.from({length:count}, () => ({x:random(), y:random(), t:random()*6.28, ...build()}));
  return {
    bokeh:make(26, () => ({r:16+random()*54, v:.006+random()*.014, f:.2+random()*.5, sw:.02+random()*.04, a:.07+random()*.13, c:1+Math.floor(random()*3)})),
    glow:make(7, () => ({r:34+random()*60, v:.005+random()*.01, f:.15+random()*.3, sw:.04, a:.06+random()*.07, c:1+Math.floor(random()*3)})),
    motes:make(54, () => ({r:.8+random()*2.4, v:.012+random()*.03, f:.4+random()*1.2, sw:.01+random()*.03, a:.25+random()*.55, c:2+Math.floor(random()*2)}))
  };
})();
const shooters = [];
let galaxyImage = null, fieldKey = '', skyGhost = null;

function launchShooter() {
  if (shooters.length >= 2 || reduceStars.matches || fieldMode() !== 'galaxy') return;
  shooters.push({x:.05+Math.random()*.6, y:Math.random()*.32, vx:.7+Math.random()*.4, vy:.2+Math.random()*.2,
    t:0, life:.8+Math.random()*.5});
  ensureSceneLoop();
}
function buildGalaxy(w, h, colors) {
  const scale = Math.min(Math.min(2, devicePixelRatio), 1.5), W = Math.round(w*1.5), H = Math.round(h*1.5);
  const image = document.createElement('canvas');
  image.width = Math.round(W*scale);
  image.height = Math.round(H*scale);
  image.logicalWidth = W;
  image.logicalHeight = H;
  const paint = image.getContext('2d');
  paint.scale(scale, scale);
  paint.translate(W/2, H/2);
  paint.rotate(-.42);
  const haze = (length, thickness, color, alpha) => {
    paint.save();
    paint.scale(1, thickness/length);
    const gradient = paint.createRadialGradient(0, 0, 0, 0, 0, length);
    gradient.addColorStop(0, rgba(color, alpha));
    gradient.addColorStop(.55, rgba(color, alpha*.35));
    gradient.addColorStop(1, rgba(color, 0));
    paint.fillStyle = gradient;
    paint.beginPath();
    paint.arc(0, 0, length, 0, 2*Math.PI);
    paint.fill();
    paint.restore();
  };
  haze(W*.62, H*.36, colors[2], .34);
  haze(W*.5, H*.22, colors[1], .3);
  haze(W*.36, H*.11, '#fff1dc', .16);
  const random = rng(11);
  for (let i=0; i<15; i++) {
    const x = (random()-.5)*W*.8, y = (random()-.5)*H*.18, radius = H*(.07+random()*.13);
    const gradient = paint.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, rgba(colors[[0,3,2][i%3]], .1+random()*.1));
    gradient.addColorStop(1, rgba(colors[1], 0));
    paint.fillStyle = gradient;
    paint.fillRect(x-radius, y-radius, radius*2, radius*2);
  }
  for (let i=0; i<2600; i++) {
    const x = (random()-.5)*W*.95, y = (random()+random()+random()-1.5)*H*.2, size = .5+random()*1.1;
    paint.fillStyle = 'rgba(255,250,240,' + (.07+random()*.5).toFixed(2) + ')';
    paint.fillRect(x, y, size, size);
  }
  paint.globalCompositeOperation = 'destination-out';
  for (let i=0; i<6; i++) {
    const x = (random()-.5)*W*.7, y = (random()-.5)*H*.1, radius = H*(.05+random()*.07);
    const gradient = paint.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,.34)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    paint.fillStyle = gradient;
    paint.fillRect(x-radius, y-radius, radius*2, radius*2);
  }
  return image;
}
function drawGalaxy(paint, w, h, now, colors, beat, energy, dt) {
  const key = w + 'x' + h + colors.join('');
  if (fieldKey !== key) { galaxyImage = buildGalaxy(w, h, colors); fieldKey = key; }
  const sky = engine.sky;
  const kickLeft = Math.max(0, 1 - (now - engine.kick) / 1600), kick = kickLeft * kickLeft;
  paint.save();
  paint.translate(w/2 + Math.sin(sky*.05)*w*.025 - kick*w*.035, h/2 + Math.cos(sky*.04)*h*.02);
  paint.rotate(Math.sin(sky*.018)*.04);
  paint.globalAlpha = Math.min(1, .78 + beat*.1 + energy*.12);
  paint.drawImage(galaxyImage, -galaxyImage.logicalWidth/2, -galaxyImage.logicalHeight/2, galaxyImage.logicalWidth, galaxyImage.logicalHeight);
  paint.restore();

  const tints = ['#ffffff', colors[3], colors[1], '#ffe9c7'];
  starLayers.forEach((layer, index) => {
    const shift = sky*layer.speed*.004 + kick*layer.speed*.07;
    for (const star of layer.stars) {
      const x = ((star.x + shift) % 1) * w, y = star.y * h * .97;
      const alpha = Math.min(1, (.25 + .5*star.s) * (.55 + .45*Math.sin(sky*(1.1+star.s) + star.t)) * (1 + beat*.55*(index+1)/3));
      const tint = tints[star.k < .6 ? 0 : star.k < .82 ? 1 : star.k < .93 ? 2 : 3];
      const radius = layer.size * star.s * (1 + beat*.3);
      paint.globalAlpha = alpha;
      paint.fillStyle = tint;
      paint.beginPath();
      paint.arc(x, y, radius, 0, 2*Math.PI);
      paint.fill();
      if (index === 2 && star.k > .7 && alpha > .55) {
        paint.strokeStyle = tint;
        paint.lineWidth = .8;
        paint.globalAlpha = alpha*.5;
        paint.beginPath();
        paint.moveTo(x-radius*4.5, y); paint.lineTo(x+radius*4.5, y);
        paint.moveTo(x, y-radius*4.5); paint.lineTo(x, y+radius*4.5);
        paint.stroke();
      }
    }
  });

  for (let i=shooters.length-1; i>=0; i--) {
    const shooter = shooters[i];
    shooter.t += dt;
    if (shooter.t >= shooter.life) { shooters.splice(i, 1); continue; }
    shooter.x += shooter.vx*dt;
    shooter.y += shooter.vy*dt;
    const alpha = Math.sin(Math.PI*shooter.t/shooter.life);
    const px = shooter.x*w, py = shooter.y*h, tx = px - shooter.vx*w*.2, ty = py - shooter.vy*h*.2;
    const tail = paint.createLinearGradient(px, py, tx, ty);
    tail.addColorStop(0, 'rgba(255,255,255,' + alpha.toFixed(2) + ')');
    tail.addColorStop(1, rgba(colors[3], 0));
    paint.globalAlpha = 1;
    paint.strokeStyle = tail;
    paint.lineWidth = 1.8;
    paint.lineCap = 'round';
    paint.beginPath();
    paint.moveTo(px, py); paint.lineTo(tx, ty);
    paint.stroke();
    paint.fillStyle = '#fff';
    paint.globalAlpha = alpha;
    paint.beginPath();
    paint.arc(px, py, 1.9, 0, 2*Math.PI);
    paint.fill();
  }
  drawConstellationShape(paint, w, h, now, colors, beat);
}
function drawParticles(paint, w, h, colors, mode, beat, energy) {
  const sets = mode === 'bokeh' ? [particleSets.bokeh] : [particleSets.glow, particleSets.motes];
  const sky = engine.sky;
  paint.globalCompositeOperation = 'lighter';
  for (const set of sets) for (const particle of set) {
    const y = (((particle.y - sky*particle.v*(1 + energy*1.5)) % 1) + 1) % 1 * h;
    const x = (particle.x + Math.sin(sky*particle.f + particle.t)*particle.sw) * w;
    const alpha = Math.min(1, particle.a * (.65 + .35*Math.sin(sky*particle.f*1.7 + particle.t)) * (1 + beat*.9));
    const radius = particle.r * (1 + beat*.18);
    if (radius > 6) {
      const gradient = paint.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, rgba(colors[particle.c], alpha*.45));
      gradient.addColorStop(.7, rgba(colors[particle.c], alpha*.7));
      gradient.addColorStop(1, rgba(colors[particle.c], 0));
      paint.fillStyle = gradient;
      paint.beginPath();
      paint.arc(x, y, radius, 0, 2*Math.PI);
      paint.fill();
    } else {
      paint.globalAlpha = alpha;
      paint.fillStyle = colors[particle.c];
      paint.beginPath();
      paint.arc(x, y, radius, 0, 2*Math.PI);
      paint.fill();
    }
  }
  paint.globalAlpha = 1;
  paint.globalCompositeOperation = 'source-over';
}
function drawField(now, dt) {
  const mode = fieldMode();
  if (!mode) return;
  const w = constellation.clientWidth, h = constellation.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(2, devicePixelRatio);
  if (constellation.width !== Math.round(w*ratio) || constellation.height !== Math.round(h*ratio)) {
    constellation.width = Math.round(w*ratio);
    constellation.height = Math.round(h*ratio);
    mapGeometry = null;
  }
  const paint = constellation.getContext('2d');
  if (!paint) return;
  paint.setTransform(ratio, 0, 0, ratio, 0, 0);
  paint.clearRect(0, 0, w, h);
  const colors = lighting.colors(), calm = reduceStars.matches;
  const beat = calm ? 0 : engine.beat * motionScale(), energy = calm ? 0 : engine.energy;
  if (mode === 'galaxy') drawGalaxy(paint, w, h, now, colors, beat, energy, dt);
  else drawParticles(paint, w, h, colors, mode, beat, energy);
  paint.shadowBlur = 0;
  paint.globalAlpha = 1;
  paint.globalCompositeOperation = 'source-over';
}

// ---- Constellation -----------------------------------------------------------------------
// Every word of the current line becomes a star. The sung word is large and glowing, finished
// words shrink to dim labels, and lines draw themselves from star to star as the line is sung.
// The shape is different for every lyric line (arc, wave, zigzag, rising, falling, W).
const shapePatterns = [
  (t) => .78 - Math.sin(Math.PI*t)*.62,
  (t) => .5 + Math.sin(t*Math.PI*2)*.34,
  (t, random, i) => i % 2 ? .22 + random()*.14 : .64 + random()*.14,
  (t) => .82 - t*.64,
  (t) => .18 + t*.64,
  (t, random, i) => [.72,.26,.62,.22,.74,.34,.66,.28][i % 8]
];
function shapeFor(count, index) {
  const text = (lyricTrack[index]?.text || '') + '|' + index;
  const seed = hashText(text);
  let pattern = seed % shapePatterns.length;
  if (index > 0 && pattern === hashText((lyricTrack[index - 1]?.text || '') + '|' + (index - 1)) % shapePatterns.length)
    pattern = (pattern + 1) % shapePatterns.length;
  const random = rng(seed ^ 0x9e3779b9), flip = random() < .5;
  if (count === 1) return [{x:50, y:38}];
  const gaps = Array.from({length:count - 1}, () => .75 + random()*.5);
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  const span = 80 + random()*8, start = (100 - span)/2 + (random() - .5)*4;
  let spent = 0;
  const xs = [start, ...gaps.map(gap => start + span*(spent += gap)/total)];
  return xs.map((x, i) => {
    let fraction = shapePatterns[pattern](i/(count - 1), random, i) + (random() - .5)*.1;
    if (flip) fraction = 1 - fraction;
    return {x, y:18 + Math.max(0, Math.min(1, fraction))*52};
  });
}
function syncConstellation() {
  const mode = fieldMode();
  constellation.hidden = !mode;
  if (mode !== 'galaxy') {
    constellationWords.hidden = true;
    lyricStage.classList.remove('mapped-lyrics');
  } else syncConstellationWords();
  queueConstellation();
}
function constellationGroups(line) {
  const real = !!line?.words.length;
  const parts = real
    ? [{text:line.lead,word:-1}, ...line.words.map((entry,word)=>({text:entry.text,word}))]
    : [{text:line?.text || '',word:-1}];
  let counter = 0;
  const tokens = parts.flatMap(part=>part.text.trim().split(/\s+/u).filter(Boolean)
    .map(text=>({text,word:real ? part.word : counter++})));
  const limit = tokens.length <= 6 ? 6 : 8;
  const count = Math.min(tokens.length,limit);
  return Array.from({length:count},(_,i)=>tokens.slice(Math.floor(i*tokens.length/count),Math.floor((i+1)*tokens.length/count)));
}
function syncConstellationWords() {
  if (fieldMode() !== 'galaxy') return;
  const line = currentSceneLine();
  if (mappedLine !== line || (!constellationWords.childElementCount && line?.text)) {
    if (mapGeometry?.length > 1 && constellationWords.childElementCount) skyGhost = {points:mapGeometry.slice(), at:performance.now()};
    if (mappedLine) { engine.kick = performance.now(); if (lighting.playing && Math.random() < .5) launchShooter(); }
    mappedLine = line;
    mapGeometry = null;
    mapActive = -1;
    const groups = constellationGroups(line);
    const shape = shapeFor(groups.length, Math.max(0, shownLine));
    const entries = [];
    let previousSide = '', previousY = -99;
    for (const [index,group] of groups.entries()) {
      const node = document.createElement('span');
      const word = document.createElement('span');
      word.className = 'map-word';
      word.textContent = group.map(token=>token.text).join(' ');
      const point = document.createElement('i');
      point.className = 'map-point';
      const {x, y} = shape[index];
      let side = y > 44 ? 'up' : 'down';
      if (side === previousSide && Math.abs(y - previousY) < 12) side = side === 'up' ? 'down' : 'up';
      previousSide = side; previousY = y;
      node.className = 'map-node';
      node.dataset.timing = group.map(token=>token.word).join(',');
      node.dataset.side = side;
      node.style.left = x + '%';
      node.style.top = y + '%';
      node.style.setProperty('--node-delay', (index*23) + 'ms');
      node.append(word,point);
      entries.push(node);
    }
    constellationWords.replaceChildren(...entries);
  }
  constellationWords.hidden = !line?.text || !constellationWords.childElementCount;
  lyricStage.classList.toggle('mapped-lyrics', !constellationWords.hidden);
  const word = sceneActiveWord(line);
  const nodes = Array.from(constellationWords.children);
  const index = word >= 0 ? nodes.findIndex(node=>node.dataset.timing.split(',').includes(String(word))) : -1;
  if (index !== mapActive) { mapActive = index; mapActiveAt = performance.now(); }
  nodes.forEach((node,i)=>{
    node.classList.toggle('map-active', i === index);
    node.classList.toggle('map-sung', index >= 0 && i < index);
    node.classList.toggle('map-next', index >= 0 && i > index);
  });
  constellationWords.classList.toggle('has-active', index >= 0);
}
function queueConstellation() { ensureSceneLoop(); }
function readMapGeometry(rect) {
  return Array.from(constellationWords.querySelectorAll('.map-point'), point=>{
    const bounds = point.getBoundingClientRect();
    return [bounds.left+bounds.width/2-rect.left, bounds.top+bounds.height/2-rect.top];
  });
}
function drawConstellationShape(paint, w, h, now, colors, beat) {
  if (!mapGeometry || mapGeometry.length !== constellationWords.childElementCount)
    mapGeometry = constellationWords.hidden ? [] : readMapGeometry(constellation.getBoundingClientRect());
  const points = mapGeometry, calm = reduceStars.matches;

  // The previous line's constellation fades out slowly instead of vanishing.
  if (skyGhost) {
    const age = (now - skyGhost.at) / 1700;
    if (age >= 1) skyGhost = null;
    else {
      paint.strokeStyle = colors[1];
      paint.lineWidth = 1;
      paint.globalAlpha = .26*(1 - age);
      paint.beginPath();
      skyGhost.points.forEach(([x,y],i)=>{ i ? paint.lineTo(x,y) : paint.moveTo(x,y); });
      paint.stroke();
      paint.fillStyle = colors[3];
      for (const [x,y] of skyGhost.points) {
        paint.beginPath();
        paint.arc(x, y, 2.4, 0, 2*Math.PI);
        paint.fill();
      }
    }
  }

  const grow = calm ? 1 : 1 - Math.pow(1 - Math.min(1,(now-mapActiveAt)/300),3);
  paint.lineCap = 'round';
  for (let i=0; i<points.length-1; i++) {
    const [x1,y1] = points[i], [x2,y2] = points[i+1];
    let alpha = .42, width = 1.1, dash = [], reach = 1, lit = false;
    if (mapActive >= 0) {
      if (i+1 < mapActive) { alpha = .8; width = 1.5; lit = true; }
      else if (i+1 === mapActive) { alpha = .95; width = 1.8; reach = grow; lit = true; }
      else { alpha = .2; width = 1; dash = [2,6]; }
    }
    paint.setLineDash(dash);
    paint.strokeStyle = lit ? colors[3] : colors[1];
    paint.globalAlpha = Math.min(1,alpha + (lit ? beat*.18 : 0));
    paint.lineWidth = width;
    paint.shadowColor = colors[3];
    paint.shadowBlur = lit ? 9 : 0;
    paint.beginPath();
    paint.moveTo(x1,y1);
    paint.lineTo(x1+(x2-x1)*reach, y1+(y2-y1)*reach);
    paint.stroke();
  }
  paint.setLineDash([]);

  paint.shadowColor = colors[3];
  points.forEach(([x,y],i)=>{
    if (i === mapActive) {
      const radius = 46 + beat*14;
      const halo = paint.createRadialGradient(x,y,0,x,y,radius);
      halo.addColorStop(0, colors[3] + 'aa');
      halo.addColorStop(1, colors[3] + '00');
      paint.shadowBlur = 0;
      paint.globalAlpha = 1;
      paint.fillStyle = halo;
      paint.beginPath();
      paint.arc(x,y,radius,0,2*Math.PI);
      paint.fill();
      const age = (now - mapActiveAt) / 650;
      if (!calm && age < 1) {
        paint.strokeStyle = colors[3];
        paint.globalAlpha = .75*(1 - age);
        paint.lineWidth = 1.6;
        paint.beginPath();
        paint.arc(x, y, 8 + 54*(1 - Math.pow(1 - age, 3)), 0, 2*Math.PI);
        paint.stroke();
      }
      paintSceneStar(paint,x,y,8.5+beat*3,1,'#ffffff');
      paint.strokeStyle = colors[3];
      paint.globalAlpha = .55;
      paint.lineWidth = 1;
      paint.shadowBlur = 0;
      paint.beginPath();
      paint.moveTo(x-20-beat*8,y); paint.lineTo(x+20+beat*8,y);
      paint.moveTo(x,y-20-beat*8); paint.lineTo(x,y+20+beat*8);
      paint.stroke();
    } else if (mapActive >= 0 && i < mapActive) paintSceneStar(paint,x,y,3.6+beat,.95,colors[3]);
    else paintSceneStar(paint,x,y,mapActive >= 0 ? 2.6 : 3.8,mapActive >= 0 ? .55 : .85,colors[3]);
  });
}
function paintSceneStar(paint,x,y,r,opacity,color) {
  paint.fillStyle = color;
  paint.globalAlpha = opacity;
  paint.shadowBlur = r*2.4;
  paint.beginPath();
  paint.moveTo(x,y-r);
  paint.quadraticCurveTo(x+.7,y-.7,x+r,y);
  paint.quadraticCurveTo(x+.7,y+.7,x,y+r);
  paint.quadraticCurveTo(x-.7,y+.7,x-r,y);
  paint.quadraticCurveTo(x-.7,y-.7,x,y-r);
  paint.fill();
}
new ResizeObserver(() => { mapGeometry = null; fieldKey = ''; queueConstellation(); }).observe(lyricStage);
function pulseConstellation(now) {
  constellationBeat = now;
  sceneHit(now, 1);
}

// ---- Word pop (Kinetic and Artwork scenes) ----------------------------------------------
// One big word at a time, the previous word small above it, the next word as a small chip below,
// and an emoji sticker when the word has one. Every word picks its own entrance (slam, drop,
// flip, glitch, letter cascade...) so no two words move the same way twice in a row.
const wordEmoji = new Map();
for (const [emoji, words] of [
  ['❤️','heart love lover loved loving dil pyaar pyar ishq mohabbat'],
  ['💔','broken breakup heartbreak hurt pain dard'],
  ['😢','cry crying tears tear aansu rona'],
  ['🔥','fire burn burning flame flames aag'],
  ['⭐','star stars tara taare sitara sitare'],
  ['🌙','moon moonlight night tonight chand chaand raat'],
  ['☀️','sun sunshine sunrise suraj dhoop'],
  ['🌧️','rain rainy barish baarish'],
  ['🌊','ocean sea wave waves'],
  ['💨','wind hawa'],
  ['🚗','car cars drive driving drove road'],
  ['✈️','fly flying plane'],
  ['🕊️','free freedom'],
  ['👀','eyes eye look nazar nazrein aankhein aankhen'],
  ['💋','lips kiss kisses'],
  ['💃','dance dancing nach naach'],
  ['🎵','song music sing singing gaana'],
  ['🎤','mic microphone'],
  ['👑','crown king queen'],
  ['💎','diamond diamonds'],
  ['💰','money cash gold rich'],
  ['🌹','rose roses flower flowers phool'],
  ['🌅','morning subah'],
  ['🌌','sky galaxy aasman'],
  ['🌍','world duniya'],
  ['🏠','home ghar'],
  ['😊','smile smiling khushi hasna'],
  ['😈','devil'],
  ['😇','angel'],
  ['💭','dream dreams sapna sapne khwab'],
  ['⏳','time waqt'],
  ['🥂','drink drinks wine'],
  ['👻','ghost'],
  ['🌈','rainbow'],
  ['🦋','butterfly'],
  ['👧','girl ladki'],
  ['👦','boy ladka'],
  ['👶','baby'],
  ['🎶','melody dhun'],
  ['🤍','white pure'],
  ['🖤','black dark']
]) for (const word of words.split(' ')) wordEmoji.set(word, emoji);
function emojiForWord(text) {
  const key = normalizedSongText(text).replace(/ /g,'');
  if (!key) return '';
  return wordEmoji.get(key) || wordEmoji.get(key.replace(/(?:ing|ed|es|s)$/,'')) ||
    wordEmoji.get(key.replace(/ing$/,'e')) || '';
}
function displayWord(text) {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’]+$/gu,'') || text;
}
const wordPop = document.createElement('div');
const popPrev = document.createElement('span'), popMain = document.createElement('span');
const popWord = document.createElement('b'), popEmoji = document.createElement('i');
const popNext = document.createElement('span');
wordPop.id = 'wordPop';
wordPop.hidden = true;
wordPop.setAttribute('aria-hidden','true');
popPrev.className = 'wp-prev';
popMain.className = 'wp-main';
popEmoji.className = 'wp-emoji';
popNext.className = 'wp-next';
popMain.append(popWord,popEmoji);
wordPop.append(popPrev,popMain,popNext);
lyricStage.prepend(wordPop);

// Kinetic backdrop: the whole line as huge outlined type drifting slowly behind the word.
const wordGhost = document.createElement('div'), ghostText = document.createElement('span');
wordGhost.id = 'wordGhost';
wordGhost.hidden = true;
wordGhost.setAttribute('aria-hidden','true');
wordGhost.append(ghostText);
lyricStage.prepend(wordGhost);

const popFx = {
  rise:t => ({ms:380, f:[
    {transform:'translateY(16px) scale(.76) rotate(' + (t-3) + 'deg)', opacity:0},
    {transform:'translateY(-3px) scale(1.07) rotate(' + t + 'deg)', opacity:1, offset:.6},
    {transform:'translateY(0) scale(1) rotate(' + t + 'deg)', opacity:1}]}),
  slam:t => ({ms:480, impact:true, f:[
    {transform:'scale(2.7) rotate(' + (t+7) + 'deg)', opacity:0, filter:'blur(14px)'},
    {transform:'scale(.9) rotate(' + t + 'deg)', opacity:1, filter:'blur(0)', offset:.5},
    {transform:'scale(1.05) rotate(' + t + 'deg)', opacity:1, offset:.74},
    {transform:'scale(1) rotate(' + t + 'deg)', opacity:1, filter:'blur(0)'}]}),
  drop:t => ({ms:600, impact:true, f:[
    {transform:'translateY(-150px) scale(.9) rotate(' + (t-6) + 'deg)', opacity:0},
    {transform:'translateY(0) scale(1.04,.94) rotate(' + t + 'deg)', opacity:1, offset:.46},
    {transform:'translateY(-24px) scale(.98,1.03) rotate(' + t + 'deg)', opacity:1, offset:.68},
    {transform:'translateY(0) scale(1) rotate(' + t + 'deg)', opacity:1}]}),
  flip:t => ({ms:520, f:[
    {transform:'perspective(700px) rotateX(-88deg) translateY(24px) rotate(' + t + 'deg)', opacity:0},
    {transform:'perspective(700px) rotateX(14deg) rotate(' + t + 'deg)', opacity:1, offset:.7},
    {transform:'perspective(700px) rotateX(0) rotate(' + t + 'deg)', opacity:1}]}),
  zoom:t => ({ms:420, f:[
    {transform:'scale(.2) rotate(' + (t-10) + 'deg)', opacity:0, filter:'blur(10px)'},
    {transform:'scale(1.14) rotate(' + t + 'deg)', opacity:1, filter:'blur(0)', offset:.62},
    {transform:'scale(1) rotate(' + t + 'deg)', opacity:1, filter:'blur(0)'}]}),
  swing:t => ({ms:560, f:[
    {transform:'translateX(-120px) rotate(' + (t-24) + 'deg)', opacity:0},
    {transform:'translateX(8px) rotate(' + (t+6) + 'deg)', opacity:1, offset:.6},
    {transform:'translateX(-3px) rotate(' + (t-2) + 'deg)', opacity:1, offset:.8},
    {transform:'translateX(0) rotate(' + t + 'deg)', opacity:1}]}),
  slideL:t => ({ms:400, f:[
    {transform:'translateX(-170px) skewX(18deg) rotate(' + t + 'deg)', opacity:0},
    {transform:'translateX(10px) skewX(-4deg) rotate(' + t + 'deg)', opacity:1, offset:.7},
    {transform:'translateX(0) skewX(0) rotate(' + t + 'deg)', opacity:1}]}),
  slideR:t => ({ms:400, f:[
    {transform:'translateX(170px) skewX(-18deg) rotate(' + t + 'deg)', opacity:0},
    {transform:'translateX(-10px) skewX(4deg) rotate(' + t + 'deg)', opacity:1, offset:.7},
    {transform:'translateX(0) skewX(0) rotate(' + t + 'deg)', opacity:1}]}),
  clip:t => ({ms:420, f:[
    {transform:'rotate(' + t + 'deg)', opacity:1, clipPath:'inset(-30% 100% -30% -10%)'},
    {transform:'rotate(' + t + 'deg)', opacity:1, clipPath:'inset(-30% -10% -30% -10%)'}]}),
  glitch:t => ({ms:380, glitch:true, f:[
    {transform:'translate(-16px,0) skewX(16deg) rotate(' + t + 'deg)', opacity:.15},
    {transform:'translate(11px,-4px) skewX(-11deg) rotate(' + t + 'deg)', opacity:1, offset:.18},
    {transform:'translate(-7px,3px) skewX(7deg) rotate(' + t + 'deg)', opacity:.8, offset:.34},
    {transform:'translate(5px,0) skewX(-4deg) rotate(' + t + 'deg)', opacity:1, offset:.52},
    {transform:'translate(0,0) skewX(0) rotate(' + t + 'deg)', opacity:1}]}),
  cascade:t => ({ms:240, letters:i => ({ms:360, delay:i*34, f:[
    {transform:'translateY(-.7em) rotate(' + (i%2 ? 14 : -14) + 'deg)', opacity:0},
    {transform:'translateY(.06em) rotate(0)', opacity:1, offset:.68},
    {transform:'translateY(0) rotate(0)', opacity:1}]}),
    f:[{transform:'rotate(' + t + 'deg)', opacity:1},{transform:'rotate(' + t + 'deg)', opacity:1}]}),
  wave:t => ({ms:240, letters:i => ({ms:440, delay:i*38, f:[
    {transform:'scale(0)', opacity:0},
    {transform:'translateY(-.18em) scale(1.35)', opacity:1, offset:.55},
    {transform:'translateY(0) scale(1)', opacity:1}]}),
    f:[{transform:'rotate(' + t + 'deg)', opacity:1},{transform:'rotate(' + t + 'deg)', opacity:1}]})
};
let popLast = '', ghostKey = -9, ghostAnim = null;
function pickPopFx(raw, text, index, count, emoji) {
  const random = rng(hashText(text + '|' + shownLine*31 + '|' + index*17));
  const shout = /[!?]$/.test(raw.trim()) || (text.length >= 4 && text === text.toUpperCase() && text !== text.toLowerCase());
  const pool = (index === count - 1 && count > 2) || shout || emoji ? ['slam','slam','drop','glitch','flip','zoom']
    : text.length <= 3 ? ['rise','slideL','slideR','zoom','drop','swing']
    : text.length >= 8 ? ['cascade','wave','clip','swing','flip','slideL','slideR']
    : ['rise','swing','slideL','slideR','flip','zoom','drop','clip','glitch','wave','cascade'];
  let name = pool[Math.floor(random()*pool.length)];
  if (name === popLast) name = pool[(pool.indexOf(name) + 1) % pool.length];
  if ((name === 'cascade' || name === 'wave') && text.length < 3) name = 'rise';
  popLast = name;
  return name;
}
function popImpact() {
  const scale = motionScale();
  wordPop.animate([
    {translate:'0 0'}, {translate:(-8*scale) + 'px ' + (5*scale) + 'px'}, {translate:(7*scale) + 'px ' + (-4*scale) + 'px'},
    {translate:(-4*scale) + 'px ' + (3*scale) + 'px'}, {translate:'0 0'}
  ], {duration:300});
  const ring = document.createElement('i');
  ring.className = 'wp-ring';
  wordPop.append(ring);
  ring.animate([{transform:'translate(-50%,-50%) scale(.2)', opacity:.7},{transform:'translate(-50%,-50%) scale(1.35)', opacity:0}],
    {duration:560, easing:'cubic-bezier(.1,.7,.3,1)'}).finished.then(() => ring.remove(), () => ring.remove());
}
function popBurst(emoji, important) {
  if (wordPop.querySelectorAll('.wp-bit').length > 30) return;
  const scale = motionScale();
  const count = Math.round((emoji ? 7 : important ? 9 : 4) * scale);
  const symbols = ['✦','✧','●','◆','★'];
  for (let i=0; i<count; i++) {
    const bit = document.createElement('i');
    bit.className = 'wp-bit';
    bit.textContent = emoji || symbols[i % symbols.length];
    bit.style.fontSize = (emoji ? 22 + Math.random()*20 : 9 + Math.random()*13) + 'px';
    const angle = Math.random()*Math.PI*2, distance = 90 + Math.random()*170;
    const dx = Math.cos(angle)*distance, dy = Math.sin(angle)*distance*.7 - (emoji ? 60 : 0);
    const spin = (Math.random() - .5)*220, size = .7 + Math.random()*.7;
    wordPop.append(bit);
    bit.animate([
      {transform:'translate(-50%,-50%) scale(0)', opacity:1},
      {transform:'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(' + size + ') rotate(' + spin + 'deg)', opacity:1, offset:.55},
      {transform:'translate(calc(-50% + ' + dx*1.15 + 'px),calc(-50% + ' + (dy*1.15 + 46) + 'px)) scale(' + size*.8 + ') rotate(' + spin*1.3 + 'deg)', opacity:0}
    ], {duration:640 + Math.random()*320, easing:'cubic-bezier(.15,.8,.3,1)'})
      .finished.then(() => bit.remove(), () => bit.remove());
  }
}
function playPop(name, tilt, text, emoji, important) {
  const fx = popFx[name](tilt);
  popMain.animate(fx.f, {duration:fx.ms, easing:'cubic-bezier(.2,.8,.28,1)'});
  if (fx.letters) {
    popWord.textContent = '';
    [...text].forEach((character, i) => {
      const span = document.createElement('span');
      const spec = fx.letters(i);
      span.className = 'wp-ch';
      span.textContent = character === ' ' ? '\u00a0' : character;
      popWord.append(span);
      span.animate(spec.f, {duration:spec.ms, delay:spec.delay, easing:'cubic-bezier(.2,.8,.28,1)', fill:'backwards'});
    });
  }
  if (fx.glitch) popWord.animate([
    {textShadow:'-7px 0 #ff2d6f,7px 0 #22e6ff'}, {textShadow:'5px 0 #ff2d6f,-5px 0 #22e6ff', offset:.4}, {textShadow:'0 0 0 transparent'}
  ], {duration:fx.ms});
  if (fx.impact && motionScale() > .6) popImpact();
  popBurst(emoji, important || !!fx.impact);
}

function syncWordPop() {
  const line = currentSceneLine();
  const texts = line ? sceneWordTexts(line) : [];
  const enabled = !lyricStage.hidden && ['kinetic','artwork'].includes(sceneStyle.value) && texts.length > 0;
  lyricStage.classList.toggle('word-lyrics', enabled);
  wordPop.hidden = !enabled;
  const ghostOn = enabled && sceneStyle.value === 'kinetic';
  wordGhost.hidden = !ghostOn;
  if (!ghostOn) ghostKey = -9;
  else if (ghostKey !== shownLine) {
    ghostKey = shownLine;
    ghostText.textContent = (line.text || texts.join(' ')).toUpperCase();
    ghostAnim?.cancel();
    ghostAnim = null;
    if (!reduceStars.matches) {
      const next = lyricTrack[shownLine + 1]?.time;
      const gap = Number.isFinite(next) ? (next - line.time)*1000 : 5000;
      ghostAnim = ghostText.animate([{transform:'translateX(4%)'},{transform:'translateX(-32%)'}],
        {duration:Math.max(3500, Math.min(10000, gap + 500)), easing:'linear', fill:'forwards'});
      if (!lighting.playing) ghostAnim.pause();
    }
  }
  if (!enabled) { popKey = ''; return; }
  const index = sceneActiveWord(line);
  const key = shownLine + ':' + index + ':' + sceneStyle.value;
  if (key === popKey) return;
  popKey = key;
  wordPop.classList.toggle('idle', index < 0);
  if (index < 0 || index >= texts.length) return;
  const raw = texts[index], text = displayWord(raw);
  const emoji = emojiForWord(text);
  const tilt = [-3,2,-2,3,0,-1.5,2.5][(shownLine + index) % 7];
  const colors = lighting.colors();
  const tint = [colors[3], colors[1], colors[2], colors[3]][(shownLine + index) % 4];
  wordPop.style.setProperty('--wp-color', tint);
  popWord.textContent = text;
  popEmoji.textContent = emoji;
  popEmoji.hidden = !emoji;
  popPrev.textContent = index > 0 ? displayWord(texts[index - 1]) : '';
  const next = index + 1 < texts.length ? displayWord(texts[index + 1]) : '';
  popNext.textContent = next ? [emojiForWord(next), next].filter(Boolean).join(' ') : '';
  popNext.hidden = !next;
  popMain.style.setProperty('--wp-fit', text.length > 13 ? .5 : text.length > 9 ? .68 : text.length > 6 ? .84 : 1);
  popMain.style.transform = 'rotate(' + tilt + 'deg)';
  if (reduceStars.matches) return;
  const name = pickPopFx(raw, text, index, texts.length, emoji);
  playPop(name, tilt, text, emoji, index === texts.length - 1 && texts.length > 2);
  if (popPrev.textContent) popPrev.animate([
    {transform:'translateY(46px) scale(2.2) rotate(0deg)', opacity:.9},
    {transform:'translateY(0) scale(1) rotate(-3deg)', opacity:.62}
  ], {duration:340, easing:'cubic-bezier(.2,.8,.28,1)'});
  if (!popNext.hidden) popNext.animate([
    {transform:'translateY(12px) scale(.9) rotate(-2.5deg)', opacity:0},
    {transform:'translateY(0) scale(1) rotate(-2.5deg)', opacity:1}
  ], {duration:300, easing:'ease-out', delay:120, fill:'backwards'});
  if (emoji) popEmoji.animate([
    {transform:'scale(0) rotate(-24deg)'},
    {transform:'scale(1.25) rotate(8deg)', offset:.6},
    {transform:'scale(1) rotate(0)'}
  ], {duration:420, easing:'ease-out', delay:70, fill:'backwards'});
}

// ---- Artwork camera ----------------------------------------------------------------------
// Every lyric line gets its own slow camera move over the cover (zoom in or out, pan, tilt of
// the color wash) lasting about as long as the line.
function artworkCamera() {
  artworkAnim?.cancel();
  artworkAnim = null;
  if (artwork.hidden || !['artwork','marquee'].includes(sceneStyle.value) || reduceStars.matches) return;
  const line = currentSceneLine();
  const random = rng(hashText((line?.text || '') + '|' + shownLine));
  const next = lyricTrack[shownLine + 1]?.time;
  const gap = line && Number.isFinite(next) ? next - line.time : 6;
  const z0 = 1.13 + random()*.06;
  const z1 = random() < .55 ? z0 + .09 + random()*.05 : Math.max(1.1, z0 - .07);
  const frame = (zoom, x, y) => ({transform:'scale(' + zoom + ') translate(' + x + '%,' + y + '%)'});
  artworkAnim = artwork.animate([
    frame(z0, (random() - .5)*5, (random() - .5)*4),
    frame(z1, (random() - .5)*5, (random() - .5)*4)
  ], {duration:Math.max(3000, Math.min(9500, gap*1000 + 600)), easing:'cubic-bezier(.25,.1,.3,1)', fill:'forwards'});
  if (!lighting.playing) artworkAnim.pause();
  lyricStage.style.setProperty('--wash', Math.round(100 + random()*160) + 'deg');
}

function syncLyricEcho() {
  const text = !lyricStage.hidden && sceneStyle.value === 'echo' ? currentSceneLine()?.text || '' : '';
  lyricEcho.hidden = !text;
  if (lyricEcho.dataset.line !== text) lyricEcho.dataset.line = text;
}

const sceneEntrances = {
  marquee: [
    [{clipPath:'inset(0 100% 0 0)', translate:'0 .15em'}, {clipPath:'inset(0)', translate:'0 0'}],
    [{opacity:0, transform:'scale(.92)'}, {opacity:1, transform:'scale(1)'}]
  ],
  echo: [[{opacity:0, translate:'0 .38em'}, {opacity:1, translate:'0 0'}]],
  waveform: [[{opacity:0, clipPath:'inset(48% 0)'}, {opacity:1, clipPath:'inset(0)'}]]
};

function animateSceneVerse(lineChanged, wordChanged, wordIndex) {
  if (lyricStage.hidden) return;
  updateDirector();
  syncConstellationWords();
  syncWordPop();
  queueConstellation();
  if (lineChanged) syncLyricEcho();
  if (reduceStars.matches) return;
  const current = byId('lyricCurrent'), style = sceneStyle.value;
  const entrances = sceneEntrances[style];
  if (entrances) {
    if (lineChanged && currentSceneLine()?.text) {
      lyricEntrance?.cancel();
      lyricEntrance = current.animate(entrances[shownLine % entrances.length], {
        duration:400, easing:'cubic-bezier(.2,.75,.22,1)'
      });
      if (style === 'marquee') artworkCamera();
      if (style === 'echo') lyricEcho.animate([
        {opacity:.2, scale:'.97'}, {opacity:1, scale:'1'}
      ], {duration:550, easing:'ease-out'});
    }
    if (!lineChanged && wordChanged && wordIndex >= 0) {
      current.children[wordIndex]?.animate([{translate:'0 .08em'}, {translate:'0 -.09em'}, {translate:'0 0'}],
        {duration:280, easing:'ease-out'});
    }
  }
  if (lineChanged && style === 'artwork') {
    artworkCamera();
    artwork.animate([{filter:'saturate(1.75) brightness(1.05)'},{filter:'saturate(1.35) brightness(.75)'}], {duration:520, easing:'ease-out'});
  }
  if ((style === 'kinetic' || style === 'artwork') && !lyricStage.classList.contains('word-lyrics')) {
    const target = wordIndex >= 0 ? current.children[wordIndex] : lineChanged ? current : null;
    if (target) target.animate([
      {transform:'translateY(9px) scale(.88)', opacity:.45},
      {transform:'translateY(-2px) scale(1.08)', opacity:1, offset:.59},
      {transform:'translateY(0) scale(1)', opacity:1}
    ], {duration:360,easing:'cubic-bezier(.2,.8,.28,1)'});
  }
  if (!lineChanged) return;
  if (style === 'chat') {
    current.animate([
      {transform:'translate(10px,36px) scale(.5)', opacity:0},
      {transform:'translate(0,-5px) scale(1.06)', opacity:1, offset:.6},
      {transform:'translate(0,0) scale(1)', opacity:1}
    ], {duration:520, easing:'cubic-bezier(.2,.9,.3,1)'});
    byId('lyricPrevious').animate([{transform:'translateY(40px)', opacity:.95},{transform:'translateY(0)', opacity:.5}], {duration:440, easing:'ease-out'});
    byId('lyricNext').animate([{opacity:0},{opacity:.62}], {duration:360, delay:160, fill:'backwards'});
    const line = currentSceneLine();
    const emoji = line ? sceneWordTexts(line).map(emojiForWord).find(Boolean) : '';
    if (emoji) {
      const reaction = document.createElement('i');
      reaction.className = 'chat-react';
      reaction.textContent = emoji;
      current.append(reaction);
      reaction.animate([
        {transform:'scale(0) rotate(-30deg)', opacity:0},
        {transform:'scale(1.4) rotate(10deg)', opacity:1, offset:.6},
        {transform:'scale(1) rotate(0)', opacity:1}
      ], {duration:480, delay:260, easing:'ease-out', fill:'backwards'});
    }
  } else if (style === 'classic') {
    current.animate([{transform:'translateY(12px)', opacity:0, filter:'blur(7px)'},{transform:'translateY(0)', opacity:1, filter:'blur(0)'}],
      {duration:460, easing:'cubic-bezier(.2,.8,.3,1)'});
  } else if (style === 'ambient') {
    current.animate([{transform:'translateY(14px) scale(.97)', opacity:0, filter:'blur(10px)'},{transform:'translateY(0) scale(1)', opacity:1, filter:'blur(0)'}],
      {duration:900, easing:'cubic-bezier(.2,.7,.3,1)'});
  }
}

byId('ambientDisplayButton').onclick = () => {
  if (!displayOpen) host.postMessage('openSceneDisplay');
  else host.postMessage('closeSceneDisplay');
};
function publishSceneDisplay() {
  if (!displayOpen || companionView) return;
  if (lastDisplayRevision !== sceneRevision) {
    lastDisplayRevision = sceneRevision;
    host.postMessage('sceneDisplayTrack:' + JSON.stringify(sceneTrackState));
  }
  const line = lyricTrack[shownLine];
  const word = shownWord >= 0 && line ? line.words[shownWord] : null;
  const before = word ? line.lead + line.words.slice(0,shownWord).map(part=>part.text).join('') : '';
  const after = word ? line.words.slice(shownWord+1).map(part=>part.text).join('') : '';
  const groups = sceneStyle.value==='constellation' ? constellationGroups(line) : [];
  const payload = JSON.stringify({
    Title: byId('title').textContent.slice(0, 250),
    Artist: byId('artist').textContent.slice(0, 150),
    Previous: (lyricTrack[shownLine - 1]?.text || '').slice(0, 390),
    Current: (line?.text || (!lyricMessage.hidden ? lyricMessage.textContent : '')).slice(0, 650),
    Next: (lyricTrack[shownLine + 1]?.text || '').slice(0, 390),
    Before:before.slice(0,260), ActiveWord:(word?.text || '').slice(0,140), After:after.slice(0,260),
    Clock:sceneClock && sceneStyle.value==='ambient',
    Stars:starsEnabled.checked, Style:sceneStyle.value,
    Id:currentVideo?.id || '', Revision:sceneRevision, Palette:scenePalette.value, Motion:sceneMotion,
    Time:performance.now() < seekPreviewUntil ? sceneSeekPosition : (player?.getCurrentTime?.() || 0),
    Offset:lyricOffset, Alignment:lyricAlignment, Caption:!byId('lyricSource').hidden, Transcribed:byId('lyricSource').textContent==='Automatic transcript',
    Playing:lighting.playing, Level:Math.round(lighting.level*1000)/1000, Bass:Math.round(lighting.bass*1000)/1000,
    Beat:lastStarBeat, Prefs:prefs, Effect:displayEffect,
    MapWords:groups.map(group=>group.map(token=>token.text).join(' ').slice(0,100)),
    MapActive:shownWord>=0 ? groups.findIndex(group=>group.some(token=>token.word===shownWord)) : -1,
    Glow:prefs.enabled ? prefs.brightness / 100 : 0
  });
  if (lastDisplayFrame === payload) return;
  lastDisplayFrame = payload;
  host.postMessage('sceneDisplayFrame:' + payload);
}
host.addEventListener('message', event => {
  if (event.data!=='sceneDisplayOpen' && event.data!=='sceneDisplayClosed') return;
  displayOpen = event.data==='sceneDisplayOpen';
  lastDisplayRevision = -1;
  lastDisplayFrame = '';
  byId('ambientDisplayButton').setAttribute('aria-pressed', String(displayOpen));
  byId('ambientDisplayButton').textContent = displayOpen ? 'Close display' : 'Lyrics display';
  syncLyricView();
});
