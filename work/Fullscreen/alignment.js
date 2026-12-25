'use strict';

const alignmentCacheKey = 'verifiedAudioTiming:v1';
const audioDurationLimit = 720;

function validTimingMap(map, duration) {
  return Array.isArray(map) && map.length > 0 && map.length <= 32 &&
    map.every((segment,index)=>segment && ['time','until','reference','rate'].every(key=>Number.isFinite(segment[key])) &&
      segment.time >= 0 && segment.until > segment.time && segment.until <= duration + 2 &&
      segment.reference >= 0 && segment.rate >= .9 && segment.rate <= 1.1 &&
      (!index || segment.time >= map[index-1].until-.001));
}

async function alignmentAudio(id, signal) {
  const response = await fetch('/catalog/alignment-audio?' + new URLSearchParams({id}),{signal});
  if (!response.ok) return null;
  const bytes = await response.arrayBuffer();
  if (signal.aborted) return null;
  const decoder = new OfflineAudioContext(1,1,12000);
  const audio = await decoder.decodeAudioData(bytes);
  return audio.duration <= audioDurationLimit + 4 ? audio.getChannelData(0) : null;
}

async function measureAudioTiming(target, reference, signal) {
  const workerCode = await fetch('/alignment-worker.js',{signal});
  if (!workerCode.ok) return null;
  const source = await workerCode.blob();
  if (signal.aborted) return null;
  const url = URL.createObjectURL(source);
  let worker;
  try {
    worker = new Worker(url);
    return await new Promise(resolve=>{
      const done = result => {
        clearTimeout(timeout);
        signal.removeEventListener('abort',cancel);
        resolve(result);
      };
      const cancel = () => done(null);
      const timeout = setTimeout(cancel,24000);
      signal.addEventListener('abort',cancel,{once:true});
      worker.onmessage = event => done(event.data);
      worker.onerror = cancel;
      worker.postMessage({target:target.buffer,reference:reference.buffer},[target.buffer,reference.buffer]);
    });
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

async function alignPlaybackLyrics(target, reference, lyrics, signal) {
  if (!target || !reference || target.id===reference.id || !lyrics?.source ||
      lyrics.alignment || lyrics.offset || signal.aborted ||
      [target.seconds,reference.seconds].some(seconds=>!Number.isFinite(seconds) || seconds<18 || seconds>audioDurationLimit))
    return null;
  const key = target.id + '~' + reference.id;
  const stored = storedJson(alignmentCacheKey,{});
  const cache = stored && typeof stored==='object' && !Array.isArray(stored) ? stored : {};
  const cached = cache[key];
  if (cached && Math.abs(target.seconds-cached.duration)<=1.5 &&
      Math.abs(reference.seconds-cached.reference)<=1.5 && validTimingMap(cached.map,target.seconds))
    return {...lyrics,alignment:cached.map};

  try {
    const [targetAudio, referenceAudio] = await Promise.all([
      alignmentAudio(target.id,signal), alignmentAudio(reference.id,signal)
    ]);
    if (!targetAudio || !referenceAudio || signal.aborted) return null;
    const map = await measureAudioTiming(targetAudio,referenceAudio,signal);
    if (!validTimingMap(map,target.seconds) || signal.aborted) return null;
    cache[key]={duration:target.seconds,reference:reference.seconds,map};
    for (const old of Object.keys(cache).slice(0,-40)) delete cache[old];
    save(alignmentCacheKey,JSON.stringify(cache));
    return {...lyrics,alignment:map};
  } catch {
    return null;
  }
}

async function alignmentReferenceTracks(id, hints, title, seconds, signal) {
  const first = hints[0];
  if (!first?.title || seconds>audioDurationLimit) return [];
  const clean = value => normalizedSongText(value.replace(/\s*\((?:from|bonus track)\b[^)]*\)\s*$/ig,''));
  const targetNames = new Set(hints.map(hint=>clean(hint.title)));
  const full = ' ' + clean(title) + ' ';
  // Use shorter promo titles only for discovery. Verify candidates against the audio.
  const shortTitle = first.title.replace(/\s+(?:full\s+)?(?:video\s+)?song\s+.+$/i,'').trim();
  const artist = (first.credit || first.artist || '').split(/[,;&]/)[0].trim();
  const matches = new Map();
  for (const query of [...new Set([shortTitle,(first.title+' '+artist).trim(),first.title])]) {
    try {
      const tracks = await searchCatalog(query.slice(0,160),'song',signal);
      for (const track of tracks) {
        const name = clean(track.lookupTitle);
        if (track.id!==id && track.seconds>=18 && track.seconds<=audioDurationLimit &&
            name && (name===clean(shortTitle) || targetNames.has(name) ||
              (name.length>=4 && full.includes(' '+name+' '))))
          matches.set(track.id,track);
        if (matches.size===3) return [...matches.values()];
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return [...matches.values()];
}

async function findAlignedVideoLyrics(id, hints, title, seconds, signal) {
  const references = await alignmentReferenceTracks(id,hints,title,seconds,signal);
  for (const reference of references) {
    if (signal.aborted) return null;
    let timed;
    try {
      timed = await findAutomaticLyrics(reference.id,
        [{title:reference.lookupTitle,artist:reference.lookupArtist}],reference.seconds,signal);
    } catch (error) {
      if (signal.aborted) throw error;
      continue;
    }
    if (!timed?.source || timed.alignment) continue;
    if (currentVideo?.id===id && !lyricTrack.length) lyricMessage.textContent='Matching lyrics to this video’s audio…';
    const match = await alignPlaybackLyrics({id,seconds},reference,timed,signal);
    if (match) return match;
  }
  return null;
}
