'use strict';

let searchRequest;

function cancelSongSearch() {
  searchRequest?.abort();
  searchRequest = null;
  byId('searchButton').textContent = 'Play';
}
function catalogRuns(field) {
  return Array.isArray(field?.runs) ? field.runs.filter(run=>typeof run?.text === 'string') : [];
}
function catalogText(field) {
  return typeof field?.simpleText === 'string' ? field.simpleText : catalogRuns(field).map(run=>run.text).join('');
}

function readSearchRows(body, kind, limit = 6) {
  const sections = body?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
  if (!Array.isArray(sections)) return [];
  const seen = new Set();
  const tracks = [];
  for (const section of sections) {
    const items = section?.musicShelfRenderer?.contents;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const row = item?.musicResponsiveListItemRenderer;
      const id = row?.playlistItemData?.videoId;
      if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id) || seen.has(id) || !Array.isArray(row.flexColumns)) continue;
      const [title, metadata] = row.flexColumns.map(column=>column?.musicResponsiveListItemFlexColumnRenderer?.text);
      const name = catalogText(title);
      if (!name) continue;
      const details = catalogRuns(metadata).map(run=>run.text).join('').split(' • ');
      const credits = catalogRuns(metadata).filter(run=>
        run.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ARTIST');
      const artist = credits.map(run=>run.text).join(' & ') || details[0] || '';
      const album = catalogRuns(metadata).find(run=>
        run.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ALBUM')?.text || '';
      const duration = details.find(detail=>/^\d{1,3}:\d\d(?::\d\d)?$/.test(detail));
      seen.add(id);
      tracks.push({id, start:0, lookupTitle:name, lookupArtist:artist, album, kind,
        seconds:duration ? duration.split(':').reduce((sum,part)=>sum*60+Number(part),0) : 0});
      if (tracks.length === limit) return tracks;
    }
  }
  return tracks;
}

async function searchCatalog(query, kind, signal, {resolveDurations = true} = {}) {
  const url = '/catalog/search?' + new URLSearchParams({q:query,kind});
  let response = await fetch(url, {signal});
  if (response.status === 503 && !signal.aborted) {
    await new Promise(resolve=>setTimeout(resolve, 500));
    response = await fetch(url, {signal});
  }
  if (!response.ok) throw new Error('Search unavailable');
  const rows = readSearchRows(await response.json(), kind);
  if (!resolveDurations) return rows;
  await Promise.all(rows.filter(row=>!row.seconds).map(async row=>{
    try {
      const response = await fetch('/catalog/video?' + new URLSearchParams({id:row.id}), {signal});
      if (!response.ok) return;
      const meta = await response.json();
      const duration = Number(meta?.seconds);
      if (Number.isFinite(duration) && duration > 0) row.seconds = duration;
      if (kind==='video' && typeof meta?.title === 'string') row.videoTitle = meta.title;
    } catch { /* Keep the playable result when duration metadata cannot be loaded. */ }
  }));
  return rows;
}

async function relatedSongs(seed, signal) {
  const hint = videoTitleParts(seed.title || '', seed.artist || '')[0];
  const artist = (seed.lookupArtist || hint.artist || '').split(/\s+&\s+|[,;]/)[0].trim();
  const credit = normalizedSongText(artist);
  if (!credit) return [];
  const params = new URLSearchParams({q:artist.slice(0,160), kind:'song'});
  const response = await fetch('/catalog/search?' + params, {signal});
  if (!response.ok) throw new Error('Music search unavailable');
  const rows = readSearchRows(await response.json(), 'song', 50);
  const played = [seed, ...recent, ...queue];
  const ids = new Set(played.flatMap(track => [track.id, track.fallback?.id]));
  const titles = new Set(played.map(track => normalizedSongText(track.lookupTitle ||
    videoTitleParts(track.title || '', track.artist || '')[0].title)));
  return rows.filter(track => !ids.has(track.id) && !titles.has(normalizedSongText(track.lookupTitle)) &&
    (' ' + normalizedSongText(track.lookupArtist) + ' ').includes(' ' + credit + ' ')).slice(0,15);
}
function rankedSearchTracks(query, rows, preferredKind) {
  const wanted = normalizedSongText(query);
  if (!wanted) return [];
  const words = wanted.split(' ');
  const compactQuery = words.join('');
  const seen = new Set();
  return rows.map((track, index)=>{
    const title = normalizedSongText(track.lookupTitle);
    const artist = normalizedSongText(track.lookupArtist);
    const terms = new Set((title + ' ' + artist + ' ' + normalizedSongText(track.album || '')).split(' '));
    // Catalog titles sometimes split a compound word, e.g. "Down Hearted".
    const titleWords = title.split(' ');
    for (let i=1; i<titleWords.length; i++) terms.add(titleWords[i-1] + titleWords[i]);
    if (!track.seconds || !words.every(word=>terms.has(word))) return null;
    const compactTitle = titleWords.join('');
    const titleMatch = compactQuery === compactTitle ? 40 :
      (' ' + wanted + ' ').includes(' ' + title + ' ') || (compactTitle.length >= 6 && compactQuery.includes(compactTitle)) ? 30 :
      title.startsWith(wanted + ' ') ? 21 : 0;
    const preference = track.kind === preferredKind ? 17 : 0;
    const alternate = /\b(?:remix|cover|nightcore|slowed|live|karaoke|instrumental)\b/.test(title) &&
      !/\b(?:remix|cover|nightcore|slowed|live|karaoke|instrumental)\b/.test(wanted);
    return {track, score:titleMatch + preference - (alternate ? 20 : 0) - index*.1};
  }).filter(Boolean).sort((first,second)=>second.score-first.score).map(match=>match.track).filter(track=>{
    if (seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

async function firstTrackWithLyrics(tracks, signal, lookup = findAutomaticLyrics) {
  let checked = 0;
  for (const track of tracks) {
    if (signal.aborted) return null;
    try {
      const hints = [{title:track.lookupTitle, artist:track.lookupArtist},
        ...videoTitleParts(track.videoTitle || track.lookupTitle, track.lookupArtist)];
      const lyrics = await lookup(track.id, hints.filter((hint,index)=>index===0 ||
        hint.title!==hints[0].title || (hint.credit && hint.credit!==hints[0].artist)), track.seconds, signal);
      checked++;
      if (!signal.aborted && lyrics?.source && (!lyrics.caption || track.kind === "video")) return {track, lyrics};
    } catch (error) {
      if (signal.aborted) return null;
    }
  }
  if (tracks.length && !checked) throw new Error('Lyrics sources unavailable');
  return null;
}

// "Song" results on YouTube Music are audio-only uploads (the player shows just album art).
// Lyrics are looked up from that clean metadata, but we look for the matching music video to play.
function pairWithVideo(audio, rows) {
  const alternate = /\b(?:remix|cover|nightcore|slowed|reverb|live|karaoke|instrumental|reaction|8d|sped up)\b/i;
  const cleanName = title => normalizedSongText(title.replace(/\s*\(from\s+[^)]+\)\s*$/i,''));
  const name = cleanName(audio.lookupTitle);
  const artist = normalizedSongText((audio.lookupArtist || '').split(/\s+&\s+|[,;]/)[0]);
  if (!name) return null;
  let best = null;
  for (const candidate of rows) {
    if (candidate.kind !== 'video' || candidate.id === audio.id || !candidate.seconds) continue;
    const videoTitle = candidate.videoTitle || candidate.lookupTitle;
    const titles = [candidate.lookupTitle, ...videoTitleParts(videoTitle, candidate.lookupArtist || '').map(hint=>hint.title)];
    if (!titles.some(title=>cleanName(title)===name)) continue;
    const credits = normalizedSongText((candidate.lookupArtist || '') + ' ' + videoTitle);
    if (artist && !(' ' + credits + ' ').includes(' ' + artist + ' ')) continue;
    if (alternate.test(videoTitle) && !alternate.test(audio.lookupTitle)) continue;
    const gap = candidate.seconds - audio.seconds;
    if (Math.abs(gap) > 45) continue;
    if (!best || Math.abs(gap) < Math.abs(best.gap)) best = {candidate, gap};
  }
  return best;
}

async function videoWithLyrics(audio, lyrics, rows, signal) {
  if (audio.kind === 'video') return {track:audio, lyrics};
  const pair = pairWithVideo(audio, rows);
  if (!pair) return {track:audio, lyrics};
  const candidate = {...pair.candidate, lookupTitle:audio.lookupTitle, lookupArtist:audio.lookupArtist,
    album:audio.album, fallback:{...audio, fallback:null}};
  try {
    const direct = await firstTrackWithLyrics([candidate],signal);
    const matched = direct || {track:candidate, lyrics:await alignPlaybackLyrics(candidate,audio,lyrics,signal)};
    if (matched.lyrics?.source) {
      rememberFoundLyrics(audio.id, audio.seconds, lyrics);
      return matched;
    }
  } catch (error) {
    if (signal.aborted) throw error;
  }
  return {track:audio, lyrics};
}

async function searchSongs(value) {
  cancelSongSearch();
  const original = value.trim().slice(0,160);
  const wantsVideo = /\b(?:official\s+(?:music\s+)?video|music video|lyric(?:al)? video)\s*$/i.test(original);
  const query = wantsVideo ? original.replace(/\s*\b(?:official\s+(?:music\s+)?video|music video|lyric(?:al)? video)\s*$/i,'').trim() : original;
  if (!query) { note.textContent = 'Enter a song name or artist.'; return; }
  const request = new AbortController();
  searchRequest = request;
  note.textContent = 'Finding a version with synced lyrics…';
  byId('searchButton').textContent = 'Searching…';
  try {
    const responses = await Promise.allSettled(['song','video'].map(kind=>searchCatalog(query,kind,request.signal)));
    if (searchRequest !== request) return;
    if (responses.every(result=>result.status==='rejected')) throw new Error('Music search unavailable');
    const rows = responses.flatMap(result=>result.status==='fulfilled' ? result.value : []);
    const candidates = rankedSearchTracks(query, rows, wantsVideo ? 'video' : 'song').slice(0,6);
    if (!candidates.length) { note.textContent = 'No matching song found. Try the title and artist.'; return; }
    let match;
    try { match = await firstTrackWithLyrics(candidates, request.signal); }
    catch (error) { if (request.signal.aborted) throw error; }
    if (!match && !request.signal.aborted) {
      const videos = candidates.filter(track=>track.kind==='video').slice(0,2);
      match = await firstTrackWithLyrics(videos,request.signal,(id,hints,seconds,signal)=>{
        const video = videos.find(track=>track.id===id);
        return findVideoLyrics(id,hints,video.videoTitle || video.lookupTitle,seconds,signal,false);
      });
    }
    if (searchRequest !== request) return;
    if (!match) {
      // Start the closest catalog result while its recording is transcribed in the player.
      startVideo(candidates[0],true,true);
      return;
    }
    const playable = await videoWithLyrics(match.track, match.lyrics, rows, request.signal);
    if (searchRequest !== request) return;
    rememberFoundLyrics(playable.track.id, playable.track.seconds, playable.lyrics);
    startVideo(playable.track, true, true);
  } catch {
    if (searchRequest === request) note.textContent = 'Search or lyrics could not load. Try again.';
  } finally {
    if (searchRequest === request) cancelSongSearch();
  }
}

input.addEventListener('input', cancelSongSearch);
