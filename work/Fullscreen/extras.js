'use strict';

const library = byId('library');
const lyricStage = byId('lyricStage');
const lyricMessage = byId('lyricMessage');
const lyricLines = byId('lyricLines');
const heartbeatVolume = byId('heartbeatVolume');
const starsEnabled = byId('starsEnabled');
let currentVideo = null;
let past = [];
let lyricsMode = load('playerView') === 'lyrics';
let explicitPlayerView = load('playerView');
let lyricTrack = [];
let shownLine = -2, shownWord = -2, seekPreviewUntil = 0;
let lyricTimer, sceneRevision = 0, sceneTrackState = {}, sceneSeekPosition = 0;

function storedJson(key, fallback) {
  try { return JSON.parse(load(key)) ?? fallback; }
  catch { return fallback; }
}
function storedLinks(key) {
  const entries = storedJson(key, []);
  if (!Array.isArray(entries)) return [];
  return entries.filter(entry => typeof entry?.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(entry.id) &&
    Number.isFinite(entry.start) && entry.start >= 0 &&
    ['title','artist','lookupTitle','lookupArtist','videoTitle','album'].every(key =>
      entry[key] == null || typeof entry[key] === 'string')).slice(0,40);
}
const queue = storedLinks('upNext');
const recent = storedLinks('recentLinks');
const relatedPlay = byId('relatedPlay');
relatedPlay.checked = load('relatedAutoplay') !== 'off';
let relatedRequest = null, relatedTracks = [], relatedStatus = '', waitingForNext = null;
let relatedLoading = false;

function resetRelated(keepList = false) {
  relatedRequest?.abort();
  relatedRequest = null;
  relatedLoading = false;
  if (!keepList) relatedTracks = [];
  renderRelated();
  relatedStatus = '';
  waitingForNext = null;
}
function renderRelated() {
  const list = byId('relatedList');
  list.replaceChildren();
  for (const track of relatedTracks) {
    const row = document.createElement('li');
    const label = linkLabel(track);
    const add = linkButton(label, 'Add ' + label + ' to queue', () => {
      if (enqueue(track)) {
        (list.querySelector('button') || byId('queueItems').querySelector('.link-title'))?.focus();
      }
    });
    add.className = 'related-add';
    const icon = document.createElement('span');
    icon.textContent = '+';
    icon.setAttribute('aria-hidden', 'true');
    add.prepend(icon);
    row.append(add);
    list.append(row);
  }
}
function refreshRelated() {
  const hint = byId('relatedHint');
  if ((!relatedPlay.checked && waitingForNext !== 'skip') || !currentVideo || companionView) {
    resetRelated();
    hint.textContent = relatedPlay.checked ? 'After your queue, play another song by the current artist.' : 'Playback stops when your queue ends.';
    return;
  }
  hint.textContent = relatedTracks.length ? 'Click a suggestion to add it to Up Next.' :
    relatedStatus || 'Waiting for track information…';
  if (relatedTracks.length || relatedRequest || !(currentVideo.lookupArtist || currentVideo.artist)) return;
  const request = new AbortController();
  relatedRequest = request;
  relatedLoading = true;
  hint.textContent = relatedStatus = 'Finding a related song…';
  relatedSongs(currentVideo, request.signal).then(tracks => {
    if (relatedRequest !== request) return;
    relatedTracks = tracks.filter(track => !queue.some(entry => entry.id === track.id));
    renderRelated();
    relatedStatus = relatedTracks.length ? '' : 'No new song found for this artist.';
  }, () => {
    if (relatedRequest === request) relatedStatus = 'Related songs could not load.';
  }).finally(() => {
    if (relatedRequest !== request) return;
    relatedLoading = false;
    refreshRelated();
    if (waitingForNext) advanceTrack(waitingForNext);
  });
}
function advanceTrack(reason) {
  if (playFromQueue()) return;
  if (relatedTracks.length) {
    startVideo(relatedTracks.shift(), true, false, true);
    return;
  }
  if (relatedLoading) {
    waitingForNext = reason;
    if (reason === 'skip') note.textContent = 'Finding the next song…';
    return;
  }
  waitingForNext = null;
  if (reason === 'skip') {
    const alternate = recent.find(track => track.id !== currentVideo.id);
    if (alternate) startVideo(alternate);
    else note.textContent = relatedStatus || 'Add another song to the queue to skip.';
    return;
  }
  home(relatedStatus);
}
function nextTrack() {
  if (queue.length) { playFromQueue(); return; }
  if (!currentVideo) return;
  if (relatedRequest && !relatedLoading && !relatedTracks.length) resetRelated();
  waitingForNext = 'skip';
  refreshRelated();
  advanceTrack('skip');
}
function finishTrack() {
  advanceTrack(waitingForNext === 'skip' ? 'skip' : 'ended');
}
relatedPlay.onchange = () => {
  save('relatedAutoplay', relatedPlay.checked ? 'on' : 'off');
  if (waitingForNext === 'ended' && !relatedPlay.checked) home();
  refreshRelated();
};
const cachedLyrics = storedJson('timedLyrics', {});
const lyricFiles = cachedLyrics && typeof cachedLyrics === 'object' && !Array.isArray(cachedLyrics) ? cachedLyrics : {};

function updateHeartbeatVolume(commit) {
  fillRange(heartbeatVolume);
  heartbeatVolume.title = heartbeatVolume.value + '%';
  heartbeatVolume.setAttribute('aria-valuetext', heartbeatVolume.title);
  if (commit) {
    save('heartbeatVolume', heartbeatVolume.value);
    host.postMessage('heartbeatVolume:' + heartbeatVolume.value);
  }
}
heartbeatVolume.value = load('heartbeatVolume') ?? '100';
heartbeatVolume.oninput = () => updateHeartbeatVolume(false);
heartbeatVolume.onchange = () => updateHeartbeatVolume(true);
updateHeartbeatVolume(true);
sendIdleBeatStyle();
sendHeartbeatPreference();

function syncPanelLayout() {
  document.body.classList.toggle('panel', !sidebar.hidden || !library.hidden || !equalizerPanel.hidden);
}
function showLibrary(show) {
  if (show && !byId('effects').hidden) byId('fxMusic').click();
  if (show && !sidebar.hidden) showSidebar(false);
  if (show && !equalizerPanel.hidden) showEqualizer(false);
  library.hidden = !show;
  byId('libraryButton').setAttribute('aria-expanded', String(show));
  syncPanelLayout();
}
byId('libraryButton').onclick = () => {
  showLibrary(library.hidden);
  if (!library.hidden) byId('queueLink').focus();
};
byId('closeLibrary').onclick = () => {
  showLibrary(false);
  byId('libraryButton').focus();
};

function linkLabel(entry) {
  return entry.lookupTitle || entry.title || 'YouTube · ' + entry.id;
}
function linkButton(label, tooltip, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.title = tooltip;
  button.setAttribute('aria-label', tooltip);
  button.onclick = action;
  return button;
}
function renderLinks(listId, entries, upcoming) {
  const list = byId(listId);
  list.replaceChildren();
  if (entries.length === 0) {
    const item = document.createElement('li');
    item.className = 'empty';
    item.textContent = upcoming ? 'Queue is empty.' : 'Played links will appear here.';
    list.append(item);
  }
  entries.forEach((entry, index) => {
    const item = document.createElement('li');
    const label = linkLabel(entry);
    const play = linkButton(label, 'Play ' + label, () => {
      if (upcoming) playFromQueue(index);
      else startVideo(entry);
    });
    play.className = 'link-title';
    if (entry.lookupArtist || entry.artist) {
      const credit = document.createElement('small');
      credit.textContent = entry.lookupArtist || entry.artist;
      play.append(credit);
    }
    const action = upcoming ? linkButton('×', 'Remove ' + label, () => {
      queue.splice(index, 1);
      storeQueue();
    }) : linkButton('+', 'Queue ' + label, () => enqueue(entry));
    item.append(play, action);
    list.append(item);
  });
}
function storeQueue() {
  save('upNext', JSON.stringify(queue));
  renderLinks('queueItems', queue, true);
  byId('queueCount').textContent = queue.length;
  refreshRelated();
}
function enqueue(entry) {
  if (queue.length >= 40) {
    byId('queueMessage').textContent = 'Queue is full.';
    return false;
  }
  relatedTracks = relatedTracks.filter(track => track.id !== entry.id);
  renderRelated();
  queue.push(entry);
  if (waitingForNext) {
    playFromQueue();
    byId('queueMessage').textContent = '';
    return true;
  }
  storeQueue();
  byId('queueMessage').textContent = '';
  return true;
}
function playFromQueue(index = 0) {
  const [entry] = queue.splice(index, 1);
  if (!entry) return false;
  storeQueue();
  startVideo(entry);
  return true;
}
function previousTrack() {
  if (!currentVideo) return;
  while (past.length && past[past.length - 1].id === currentVideo.id) past.pop();
  const previous = past.pop() || recent.find(track => track.id !== currentVideo.id);
  if (!previous) {
    nextTrack();
    return;
  }
  if (currentVideo && queue.length < 40) {
    queue.unshift(currentVideo);
    storeQueue();
  }
  startVideo(previous, false);
}
byId('previousTrack').onclick = previousTrack;
byId('nextTrack').onclick = nextTrack;
function rememberCurrent() {
  if (!currentVideo) return;
  past.push(currentVideo);
  if (past.length > 40) past.shift();
}
function recordRecent(details) {
  if (!currentVideo || !details.title) return;
  const entry = {...currentVideo, title:(currentVideo.lookupTitle || details.title).slice(0,250),
    artist:(currentVideo.lookupArtist || details.author || '').slice(0,150)};
  currentVideo = entry;
  refreshRelated();
  if (recent[0]?.id === entry.id && recent[0].start === entry.start && recent[0].title === entry.title) return;
  const previous = recent.findIndex(item => item.id === entry.id);
  if (previous >= 0) recent.splice(previous, 1);
  recent.unshift(entry);
  recent.splice(20);
  save('recentLinks', JSON.stringify(recent));
  renderLinks('recentItems', recent, false);
}
const queueInput = byId('queueLink'), queueSubmit = byId('queueSubmit');
const queueMessage = byId('queueMessage'), queueSearchResults = byId('queueSearchResults');
let queueSearchRequest;

function resetQueueSearch() {
  queueSearchRequest?.abort();
  queueSearchRequest = null;
  queueSearchResults.replaceChildren();
  queueSearchResults.hidden = true;
  queueMessage.textContent = '';
}
function renderQueueMatches(tracks) {
  for (const track of tracks) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'queue-match';
    label.textContent = track.lookupTitle;
    if (track.lookupArtist) {
      const artist = document.createElement('small');
      artist.textContent = track.lookupArtist;
      label.append(artist);
    }
    const credit = track.lookupArtist ? ' by ' + track.lookupArtist : '';
    const add = linkButton('Add', 'Add ' + track.lookupTitle + credit + ' to queue', () => {
      if (enqueue(track)) queueMessage.textContent = 'Added ' + track.lookupTitle + '.';
    });
    item.append(label, add);
    queueSearchResults.append(item);
  }
  queueSearchResults.hidden = !tracks.length;
  queueMessage.textContent = tracks.length ? 'Search results' : 'No songs found. Try the title with the artist name.';
}
queueInput.oninput = () => {
  resetQueueSearch();
  queueSubmit.textContent = parseLink(queueInput.value) ? 'Add' : 'Search';
};
byId('queueForm').onsubmit = async event => {
  event.preventDefault();
  resetQueueSearch();
  const query = queueInput.value.trim();
  const entry = parseLink(query);
  if (entry) {
    if (enqueue(entry)) {
      queueInput.value = '';
      queueSubmit.textContent = 'Search';
    }
    return;
  }
  if (!query || /^(?:https?:\/\/|www\.)/i.test(query)) {
    queueMessage.textContent = 'Enter a song name or a link to a specific YouTube video.';
    return;
  }

  const request = new AbortController();
  queueSearchRequest = request;
  queueMessage.textContent = 'Searching…';
  const options = {resolveDurations:false};
  try {
    let tracks = await searchCatalog(query.slice(0,160), 'song', request.signal, options);
    if (queueSearchRequest !== request) return;
    if (!tracks.length) tracks = await searchCatalog(query.slice(0,160), 'video', request.signal, options);
    if (queueSearchRequest === request) renderQueueMatches(tracks);
  } catch {
    if (queueSearchRequest === request) queueMessage.textContent = 'Couldn’t search songs. Try again.';
  } finally {
    if (queueSearchRequest === request) queueSearchRequest = null;
  }
};
renderLinks('queueItems', queue, true);
byId('queueCount').textContent = queue.length;
refreshRelated();
renderLinks('recentItems', recent, false);

function parseLrc(source) {
  const offset = Number(source.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] || 0) / 1000;
  const marks = [];
  const stamp = '(\\d{1,4}):([0-5]\\d)(?:[.:](\\d{1,3}))?';
  const linePattern = new RegExp('^\\[' + stamp + '\\]');
  const wordPattern = new RegExp('<' + stamp + '>', 'g');
  const seconds = match => +match[1] * 60 + +match[2] + Number('0.' + (match[3] || '0'));
  for (const line of source.split(/\r?\n/)) {
    let rest = line.trim();
    const timestamps = [];
    for (let match; (match = linePattern.exec(rest));) {
      timestamps.push(seconds(match));
      rest = rest.slice(match[0].length);
    }
    if (!timestamps.length) continue;
    const markers = Array.from(rest.matchAll(wordPattern));
    const text = rest.replace(wordPattern, '').trim();
    for (const time of timestamps) {
      const lead = markers.length ? rest.slice(0, markers[0].index) : '';
      const words = markers.map((marker, index) => ({
        time: Math.max(0, seconds(marker) + time - timestamps[0] - offset),
        text: rest.slice(marker.index + marker[0].length, markers[index + 1]?.index)
      })).filter(word => word.text);
      marks.push({time: Math.max(0, time - offset), text, lead, words});
    }
  }
  return marks.sort((a,b) => a.time - b.time);
}
function indexAt(items, time) {
  let low = 0, high = items.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (items[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}
function showLyricTrack(source, message = 'Finding lyrics…', plain = '') {
  byId('lyricSource').hidden = true;
  const validSource = typeof source === 'string' && source.length <= 128 * 1024 ? source : null;
  lyricTrack = validSource ? parseLrc(validSource) : [];
  sceneTrackState = {Revision:++sceneRevision, Source:validSource, Message:message, Plain:plain};
  shownLine = shownWord = -2;
  seekPreviewUntil = 0;
  lyricLines.hidden = lyricTrack.length === 0;
  lyricMessage.hidden = lyricTrack.length > 0;
  lyricMessage.textContent = message;
  const plainText = byId('lyricPlain');
  plainText.textContent = plain;
  plainText.hidden = !plain || lyricTrack.length > 0;
  plainText.scrollTop = 0;
  renderLyrics(player?.getCurrentTime?.() || 0);
  syncConstellation();
  publishSceneDisplay();
}
function renderLyrics(position) {
  if ((!lyricsMode && !displayOpen) || !lyricTrack.length) return;
  position = lyricPlaybackPosition(position);
  showTimingAvailability(position);
  const index = indexAt(lyricTrack, position);
  const line = lyricTrack[index];
  const current = byId('lyricCurrent');
  const wordIndex = line ? indexAt(line.words, position) : -1;
  const lineChanged = shownLine !== index;
  if (lineChanged) {
    shownLine = index;
    shownWord = -2;
    byId('lyricPrevious').textContent = lyricTrack[index - 1]?.text || '';
    byId('lyricNext').textContent = lyricTrack[index + 1]?.text || '';
    current.replaceChildren();
    if (line?.words.length) {
      current.append(line.lead);
      for (const word of line.words) {
        const span = document.createElement('span');
        span.className = 'verse-word';
        span.textContent = word.text;
        current.append(span);
      }
    } else current.textContent = line?.text || '';
  }
  const wordChanged = shownWord !== wordIndex;
  if (wordChanged) {
    current.querySelector('.active')?.classList.remove('active');
    if (wordIndex >= 0) current.children[wordIndex]?.classList.add('active');
    shownWord = wordIndex;
  }
  if (lineChanged || wordChanged) {
    animateSceneVerse(lineChanged, wordChanged, wordIndex);
    publishSceneDisplay();
  }
}
function syncLyricView() {
  lyricStage.hidden = !active || !lyricsMode;
  document.querySelector('.view-switch').hidden = localPlayback;
  document.body.classList.toggle('lyric-mode', !lyricStage.hidden);
  byId('videoMode').setAttribute('aria-pressed', String(!lyricsMode));
  byId('lyricsMode').setAttribute('aria-pressed', String(lyricsMode));
  clearInterval(lyricTimer);
  syncScene();
  if (active && (!lyricStage.hidden || displayOpen)) {
    renderLyrics(player?.getCurrentTime?.() || 0);
    lyricTimer = setInterval(() => {
      if (performance.now() >= seekPreviewUntil)
        renderLyrics(player?.getCurrentTime?.() || 0);
      publishSceneDisplay();
    }, 75);
  }
}
function previewLyricSeek(position) {
  sceneSeekPosition = position;
  seekPreviewUntil = performance.now() + 350;
  renderLyrics(position);
}
function choosePlayerView(mode) {
  explicitPlayerView = mode;
  save('playerView', mode);
  lyricsMode = mode === 'lyrics';
  syncLyricView();
}
byId('videoMode').onclick = () => choosePlayerView('video');
byId('lyricsMode').onclick = () => choosePlayerView('lyrics');

const stars = byId('stars');
const starPoints = [[10,27],[27,12],[83,20],[91,38],[17,72],[32,85],[72,79],[88,67]];
const starElements = starPoints.map(([x,y]) => {
  const star = document.createElement('span');
  star.className = 'star';
  star.style.setProperty('--star-x', x + '%');
  star.style.setProperty('--star-y', y + '%');
  stars.append(star);
  return star;
});
const reduceStars = matchMedia('(prefers-reduced-motion: reduce)');
let lastStarBeat = 0, starBeatReady = true, starIndex = 0;
function updateStars() {
  stars.hidden = !starsEnabled.checked;
  const palette = lighting.colors();
  starElements.forEach((star,index) => {
    star.style.setProperty('--star-color', palette[index % palette.length]);
  });
}
function respondToBeat(level) {
  if (level < .27) starBeatReady = true;
  const now = performance.now();
  if (level < .43 || !starBeatReady || now - lastStarBeat < 125 ||
      lyricStage.hidden || (stars.hidden && constellation.hidden) || reduceStars.matches || !lighting.playing) return;
  starBeatReady = false;
  lastStarBeat = now;
  pulseConstellation(now);
  if (stars.hidden) return;
  const star = starElements[starIndex++ % starElements.length];
  star.animate([
    {opacity:.2, transform:'translate(-50%,-50%) scale(1)'},
    {opacity:.97, transform:'translate(-50%,-50%) scale(1.65)', offset:.16},
    {opacity:.2, transform:'translate(-50%,-50%) scale(1)'}
  ], {duration:460, easing:'ease-out'});
}
starsEnabled.checked = load('starsEnabled') !== 'off';
starsEnabled.onchange = () => {
  save('starsEnabled', starsEnabled.checked ? 'on' : 'off');
  updateStars();
  syncConstellation();
  publishSceneDisplay();
};
updateStars();
showSidebar(!companionView);
