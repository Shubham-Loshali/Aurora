'use strict';

const foundLyrics = new Map();
let lyricLookup = null, lyricAlignment = null;
let unalignedText = '';

// Seconds the lyrics lag behind the video (positive = show lyrics later). Saved per video.
let lyricOffset = 0;
function savedLyricOffsets() {
  const stored = storedJson('lyricOffsets', {});
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
}
function updateOffsetLabel() {
  const label = byId('lyricOffsetValue');
  if (label) label.textContent = (lyricOffset > 0 ? '+' : '') + lyricOffset.toFixed(1) + 's';
}
function nudgeLyrics(delta) {
  if (!currentVideo) return;
  lyricOffset = Math.max(-60, Math.min(60, Math.round((lyricOffset + delta) * 10) / 10));
  const offsets = savedLyricOffsets();
  offsets[currentVideo.id] = lyricOffset;
  const keys = Object.keys(offsets);
  for (const key of keys.slice(0, Math.max(0, keys.length - 100))) delete offsets[key];
  save('lyricOffsets', JSON.stringify(offsets));
  updateOffsetLabel();
  shownLine = shownWord = -2;
  renderLyrics(player?.getCurrentTime?.() || 0);
}
byId('lyricSooner').onclick = () => nudgeLyrics(-.5);
byId('lyricLater').onclick = () => nudgeLyrics(.5);

function resetAutoLyrics() {
  lyricLookup?.controller.abort();
  lyricLookup = lyricAlignment = null;
  unalignedText = '';
  lyricOffset = 0;
  updateOffsetLabel();
}

function lyricPlaybackPosition(seconds) {
  seconds = Math.max(0, seconds - lyricOffset);
  if (!lyricAlignment) return seconds;
  const segment = lyricAlignment[indexAt(lyricAlignment, seconds)];
  return segment && seconds < segment.until
    ? segment.reference + (seconds - segment.time) * segment.rate : -1;
}

function showTimingAvailability(position) {
  const hasTiming = position >= 0;
  if (lyricLines.hidden !== !hasTiming) {
    lyricLines.hidden = !hasTiming;
    lyricMessage.hidden = hasTiming;
    lyricMessage.textContent = hasTiming ? '' : 'Waiting for the next synced line…';
    byId('lyricPlain').hidden = hasTiming || !unalignedText;
  }
}
function normalizedSongText(value) {
  return value.normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g,'')
    .replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu,' ').trim();
}

function videoTitleParts(title, channel) {
  const clean = value => value
    .replace(/^\s*(?:official\s+(?:(?:music|lyric)\s+)?(?:video|audio)|lyrical video|full\s+(?:video\s+)?song)\s*[:–—-]\s*/i,'')
    .replace(/\s*[\[(][^\])]*(?:official|music video|lyric|visuali[sz]er|4k|hd|audio|remaster)[^\])]*[\])]\s*/ig,' ')
    .replace(/\s+(?:full video song|official music video|official video|official audio|lyrics? video|lyrical video)\b.*$/i,'')
    .replace(/^\s*["“']|["”']\s*$/g,'').trim().slice(0,120);
  const [heading, firstCredit] = title.split('|',2);
  const head = heading.trim();
  const quoted = head.match(/^[“"]([^”"]{2,100})[”"]/);
  const parts = head.split(/\s+[-–—]\s+/).map(clean).filter(Boolean);
  const cleanChannel = channel.replace(/\s*-\s*Topic$/i,'').replace(/VEVO$/i,'').trim();
  if (quoted) return [{title:quoted[1],artist:cleanChannel}];
  if (parts.length === 2) {
    const artist = normalizedSongText(cleanChannel);
    const secondIsArtist = !!artist && normalizedSongText(parts[1]).includes(artist);
    const first = {title:parts[1],artist:parts[0]}, second = {title:parts[0],artist:parts[1]};
    return secondIsArtist ? [second, first] : [first, second];
  }
  const credit = /\b(?:official|music video|lyrical)\b/i.test(head) ? (firstCredit || '').trim() : '';
  const name = clean(head);
  return [{title:credit ? name.replace(/\s+(?:full\s+)?video song$|\s+song$/i,'') : name,artist:cleanChannel,credit}];
}

function candidateScore(record, hint, seconds) {
  if (!record || record.instrumental || typeof record.trackName !== 'string' ||
      (!record.syncedLyrics && !record.plainLyrics)) return 0;
  const track = normalizedSongText(record.trackName);
  const title = normalizedSongText(hint.title);
  const artist = normalizedSongText(typeof record.artistName === 'string' ? record.artistName : '');
  if (!track || !title) return 0;
  const exact = track.replaceAll(' ','') === title.replaceAll(' ','');
  const variant = track.startsWith(title + ' ') || title.startsWith(track + ' ');
  if (!exact && (!variant || Math.min(track.length,title.length) < 8)) return 0;
  const sameArtist = artist && [hint.artist, hint.credit].some(value => {
    const expected = normalizedSongText(value || '');
    return expected.length >= 2 && (` ${artist} `.includes(` ${expected} `) || ` ${expected} `.includes(` ${artist} `));
  });
  const difference = Math.abs(Number(record.duration) - seconds);
  // A loose title match needs independent evidence to avoid fetching the wrong song.
  if (!exact && !sameArtist && !(difference <= 3)) return 0;
  if (exact && !sameArtist && !(difference <= 7) && title.split(' ').length < 3) return 0;
  return (exact ? 55 : 26) + (sameArtist ? 39 : 0) +
    (difference <= 3 ? 28 : difference <= 7 ? 17 : 0) +
    (record.syncedLyrics ? 3 : 0) - (Number.isFinite(difference) ? Math.min(difference, 120) * .25 : 30);
}

async function requestLyricCatalog(path, signal) {
  const response = await fetch(path, {signal, cache:'no-store'});
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Lyrics service unavailable');
  return response.json();
}

function lyricsForRecord(record, seconds, alignment = null) {
  if (!record) return null;
  const source = typeof record.syncedLyrics === 'string' ? record.syncedLyrics : '';
  const timed = source.length <= 128 * 1024 ? parseLrc(source) : [];
  const difference = Math.abs(Number(record.duration) - seconds);
  const limit = Math.min(6, Math.max(3, seconds * .025));
  const plain = (typeof record.plainLyrics === 'string' && record.plainLyrics
    ? record.plainLyrics : timed.map(line=>line.text).join('\n')).trim().slice(0,48 * 1024);
  if (timed.some(line=>line.text) && (alignment ||
      (difference <= limit && timed[timed.length-1].time <= seconds + 5))) {
    return {source, alignment, plain};
  }
  return plain ? {plain} : null;
}

async function findAutomaticLyrics(id, hints, seconds, signal) {
  let attempted = 0, failures = 0;
  const lookup = async path => {
    attempted++;
    try { return await requestLyricCatalog(path, signal); }
    catch (error) {
      if (signal.aborted) throw error;
      failures++;
      return null;
    }
  };
  const edit = knownLyricEdits[id];
  if (edit && Math.abs(seconds-edit.duration) <= 3) {
    const record = await lookup('/lyrics/record/' + edit.record);
    if (edit.cueTimes && record?.id === edit.record && typeof record.syncedLyrics === 'string') {
      const cues = parseLrc(record.syncedLyrics);
      if (cues.length === edit.cueTimes.length && cues.every(cue=>!cue.words.length)) {
        return {source:timedLyricSource(cues.map((cue,index)=>({time:edit.cueTimes[index],text:cue.text})))};
      }
    }
    const aligned = lyricsForRecord(record, seconds, edit.alignment);
    if (aligned?.source) return aligned;
  }
  let bestTimed, bestPlain;
  for (const hint of hints) {
    if (!normalizedSongText(hint.title)) continue;
    const artist = (hint.credit || hint.artist || '').split(/[,;&]/)[0].trim();
    const params = new URLSearchParams({track:hint.title});
    for (const queryArtist of [...new Set([artist, ''])]) {
      if (queryArtist) params.set('artist', queryArtist); else params.delete('artist');
      const records = await lookup('/lyrics/search?' + params);
      for (const record of Array.isArray(records) ? records : []) {
        const score = candidateScore(record,hint,seconds);
        if (!score) continue;
        const result = lyricsForRecord(record, seconds);
        if (result?.source && score > (bestTimed?.score || 0)) bestTimed = {result, score};
        if (result?.plain && score > (bestPlain?.score || 0)) bestPlain = {result:{plain:result.plain}, score};
      }
      if (bestTimed?.score >= 83) return bestTimed.result;
    }
  }
  if (bestTimed) return bestTimed.result;
  const [alternate, captions] = await Promise.all([
    findAlternateLyrics(hints[0], seconds, lookup),
    lookup('/catalog/captions?' + new URLSearchParams({id})).then(captionLyrics)
  ]);
  if (alternate?.source) return alternate;
  if (captions) return captions;
  if (bestPlain || alternate) return bestPlain?.result || alternate;
  if (attempted === failures) throw new Error('Lyrics sources unavailable');
  return null;
}

function timedLyricSource(cues) {
  return cues.filter(cue=>Number.isFinite(cue.time) && cue.time >= 0)
    .sort((first,second)=>first.time-second.time)
    .map(({time,text})=>{
      const milliseconds = Math.round(time*1000);
      return '[' + Math.floor(milliseconds/60000) + ':' + ((milliseconds%60000)/1000).toFixed(3).padStart(6,'0') + ']' +
        text.replace(/\s+/g,' ').trim();
    }).join('\n');
}

function captionLyrics(body) {
  const cues = [];
  for (const event of Array.isArray(body?.events) ? body.events : []) {
    if (!Array.isArray(event?.segs)) continue;
    const text = event.segs.map(segment=>typeof segment?.utf8 === 'string' ? segment.utf8 : '').join('').trim();
    if (!text || /^\[[^\]]+\]$/.test(text)) continue;
    const start = Number(event.tStartMs), length = Number(event.dDurationMs);
    if (!Number.isFinite(start) || start < 0) continue;
    cues.push({time:start/1000, end:length>0 ? (start+length)/1000 : NaN, text});
  }
  if (cues.length<3) return null;
  cues.sort((a,b)=>a.time-b.time);
  const timed=[];
  cues.forEach((cue,i)=>{
    timed.push(cue);
    if (Number.isFinite(cue.end) && cue.end < (cues[i+1]?.time ?? Infinity))
      timed.push({time:cue.end,text:''});
  });
  return {source:timedLyricSource(timed),caption:true};
}

async function findAlternateLyrics(hint, seconds, lookup) {
  if (!hint?.title || !(hint.credit || hint.artist)) return null;
  const query = (hint.title + ' ' + (hint.credit || hint.artist)).slice(0,160);
  const result = await lookup('/catalog/lyrics?' + new URLSearchParams({q:query}));
  const candidates = (Array.isArray(result?.hits) ? result.hits : []).filter(hit=>
    typeof hit?.isrc === 'string' && /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(hit.isrc));
  const tolerance = Math.min(6, Math.max(3, seconds * .025));
  const ranked = candidates.map(hit=>({hit, score:candidateScore({
    trackName:hit.title, artistName:hit.artist, duration:hit.duration, plainLyrics:true
  }, hint, seconds)})).filter(({hit,score})=>score>0 && Math.abs(hit.duration-seconds)<=tolerance)
    .sort((a,b)=>b.score-a.score);
  for (const isrc of [...new Set(ranked.map(({hit})=>hit.isrc))].slice(0,3)) {
    const match = ranked.find(({hit})=>hit.isrc===isrc).hit;
    const document = await lookup('/catalog/ttml?' + new URLSearchParams({id:isrc}));
    const lyrics = timedDocumentLyrics(document, match.duration, seconds);
    if (lyrics?.source) return lyrics;
  }
  return null;
}

function timedDocumentLyrics(document, referenceSeconds, seconds) {
  if (typeof document?.xml !== 'string' || document.xml.length>600000) return null;
  const xml = new DOMParser().parseFromString(document.xml,'application/xml');
  const readTime = value => value && /^\d+(?::\d+){0,2}(?:\.\d+)?s?$/.test(value)
    ? value.replace(/s$/,'').split(':').reduce((sum,part)=>sum*60+Number(part),0) : NaN;
  const cues = Array.from(xml.getElementsByTagNameNS('*','p')).map(line=>({
    time:readTime(line.getAttribute('begin')), text:line.textContent.trim()
  })).filter(line=>line.text);
  return lyricsForRecord({duration:referenceSeconds, syncedLyrics:timedLyricSource(cues),
    plainLyrics:cues.map(line=>line.text).join('\n')}, seconds);
}

function applyAutomaticLyrics(result) {
  const savedOffset = currentVideo ? savedLyricOffsets()[currentVideo.id] : undefined;
  lyricOffset = Number.isFinite(savedOffset) ? savedOffset : Number(result?.offset) || 0;
  updateOffsetLabel();
  lyricAlignment = result?.alignment || null;
  unalignedText = '';
  const status = result?.source ? '' : 'No synced lyrics could be verified for this recording.';
  showLyricTrack(result?.source, status);
  byId('lyricSource').textContent = result?.transcribed ? 'Automatic transcript' : 'Video captions';
  byId('lyricSource').hidden = !(result?.caption || result?.transcribed);
  if (result?.source && !explicitPlayerView) {
    lyricsMode = true;
    syncLyricView();
  }
}

// A pasted YouTube link only gives a messy video title. Ask YouTube Music which clean song
// (title + artist + duration) it corresponds to, so the lyric lookup uses canonical metadata.
async function resolveCanonicalSong(id, hints, fullTitle, seconds, signal) {
  const first = hints[0];
  if (knownLyricEdits[id] || !first?.title || first.fromCatalog) return {hints, lyricSeconds: seconds};
  try {
    const query = (first.title + ' ' + (first.credit || first.artist || '')).trim().slice(0,160);
    const rows = await searchCatalog(query, 'song', signal);
    const full = normalizedSongText(fullTitle);
    const row = rows.find(candidate => {
      const name = normalizedSongText(candidate.lookupTitle);
      return candidate.seconds && name.length >= 3 && ` ${full} `.includes(` ${name} `) &&
        Math.abs(candidate.seconds - seconds) <= 25;
    });
    if (!row) return {hints, lyricSeconds: seconds};
    return {
      hints: [{title:row.lookupTitle, artist:row.lookupArtist, fromCatalog:true}, ...hints],
      lyricSeconds: row.seconds
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return {hints, lyricSeconds: seconds};
  }
}

async function findVideoLyrics(id, hints, fullTitle, seconds, signal, allowTranscription=true) {
  const published = async queryHints => {
    try { return await findAutomaticLyrics(id,queryHints,seconds,signal); }
    catch (error) {
      if (signal.aborted) throw error;
      return null;
    }
  };
  const direct = await published(hints);
  if (direct?.source) return direct;
  const {hints:resolved} = await resolveCanonicalSong(id,hints,fullTitle,seconds,signal);
  if (resolved !== hints && !hints.some(hint=>hint.title===resolved[0].title && hint.artist===resolved[0].artist)) {
    // Canonical song metadata helps discovery. Check the actual playing duration.
    const exact = await published([resolved[0]]);
    if (exact?.source) return exact;
  }
  const aligned = await findAlignedVideoLyrics(id,resolved,fullTitle,seconds,signal);
  if (aligned) return aligned;
  try {
    const doc = await requestLyricCatalog('/catalog/auto-captions?'+new URLSearchParams({id}),signal);
    const captions = captionLyrics(doc);
    if (captions) return captions;
  } catch (error) { if (signal.aborted) throw error; }
  return (allowTranscription && await transcribeRecording(id,seconds,signal)) || direct;
}

function lookUpPlayerLyrics(seconds) {
  if (!active || !currentVideo || lyricLookup || lyricTrack.length > 0) return;
  const details = player?.getVideoData?.();
  if (!details?.title || !Number.isFinite(seconds) || seconds < 5) return;
  const id = currentVideo.id;
  const cached = foundLyrics.get(id) || cachedTranscript(id,seconds);
  const request = {controller:new AbortController()};
  lyricLookup = request;
  if (cached && Math.abs(seconds-cached.duration) <= 2) {
    applyAutomaticLyrics(cached.value);
    return;
  }
  const hints = videoTitleParts(currentVideo.videoTitle || details.title, details.author || '');
  if (currentVideo.lookupTitle && currentVideo.lookupArtist)
    hints.unshift({title:currentVideo.lookupTitle, artist:currentVideo.lookupArtist});
  const signal = request.controller.signal;
  findVideoLyrics(id,hints,currentVideo.videoTitle || details.title,seconds,signal).then(result => {
    if (lyricLookup !== request) return;
    if (result?.source) rememberFoundLyrics(id,seconds,result);
    applyAutomaticLyrics(result);
  }).catch(() => {
    if (lyricLookup === request)
      showLyricTrack(null, 'Lyrics service unavailable right now.');
  });
}

function cachedTranscript(id, seconds) {
  const cache = storedJson('localTranscripts:v1',{});
  const hit = cache?.[id];
  if (hit && Date.now()-hit.created < 7*86400000 && Math.abs(seconds-hit.duration)<=2 &&
      hit.value?.transcribed && typeof hit.value.source==='string' && hit.value.source.length<=128*1024) return hit;
  return null;
}

function rememberFoundLyrics(id, duration, value) {
  if (value?.transcribed) {
    const stored = storedJson('localTranscripts:v1',{});
    const cache = typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    delete cache[id];
    cache[id]={created:Date.now(),duration,value};
    for (const old of Object.keys(cache).slice(0,-24)) delete cache[old];
    save('localTranscripts:v1',JSON.stringify(cache));
  }
  foundLyrics.delete(id);
  foundLyrics.set(id,{duration,value});
  if (foundLyrics.size > 24) foundLyrics.delete(foundLyrics.keys().next().value);
}

// These video intervals were measured against the corresponding official audio releases.
const knownLyricEdits = {
  // These uploads have different lead-ins and their drift varies by line.
  // Times include the empty cues that clear the stage during instrumental gaps.
  y4wXi4v3vgU: {
    duration:207,
    record:31328438,
    cueTimes:[
      12.10,17.62,24.22,30.87,37.03,42.35,48.07,53.77,
      60.46,63.92,70.47,72.49,75.93,83.68,87.19,95.27,
      99.07,107.00,110.30,118.56,122.13,130.30,133.20,141.97,
      145.20,152.75,156.98,164.28,168.57,175.70,179.88,186.86,
      191.05,196.23
    ]
  },
  '_-6xEuBYq6I': {
    duration:207,
    record:30217738,
    cueTimes:[
      9.27,18.55,28.58,37.58,46.97,57.13,65.85,75.06,
      84.24,92.61,102.69,111.64,120.45,129.74,138.79,147.96,
      156.26,166.36,175.73,184.92,193.72,200.70
    ]
  },
  hoNb6HuNmU0: {
    duration:239,
    record:12634206,
    alignment:[
      {time:0, until:113.5, reference:.38, rate:1},
      {time:113.5, until:223.77, reference:131.15, rate:1},
      {time:223.77, until:242, reference:241.42, rate:0}
    ]
  },
  'TmRgK-pXH9c': {
    duration:407,
    record:31421083,
    alignment:[
      {time:0, until:20, reference:0, rate:0},
      {time:20, until:324, reference:8.38, rate:1},
      {time:365, until:386.5, reference:94.62, rate:1},
      {time:390, until:404, reference:314, rate:1}
    ]
  },
  VdyBtGaspss: {
    duration:241,
    record:7444025,
    alignment:[
      {time:0, until:43.4, reference:7.92, rate:1.0414},
      {time:46, until:52.25, reference:19.95, rate:1.04},
      {time:52.5, until:112.25, reference:53.63, rate:1.0417},
      {time:112.25, until:193.25, reference:106.89, rate:1.0416},
      {time:206.75, until:210.25, reference:282.16, rate:1.04},
      {time:221, until:228.25, reference:291.45, rate:1.04},
      {time:229.5, until:242, reference:9.12, rate:1}
    ]
  },
  xvT1jH8B9AM: {
    duration:288,
    record:36672851,
    alignment:[
      {time:0, until:11.95, reference:0, rate:0},
      {time:11.95, until:149.5, reference:0, rate:1},
      {time:152.5, until:166.4, reference:137.83, rate:1},
      {time:166.4, until:219.75, reference:161.52, rate:1},
      {time:237.5, until:290, reference:217.55, rate:1}
    ]
  }
};
