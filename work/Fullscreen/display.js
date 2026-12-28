'use strict';

if (companionView) {
  let frame, track, appliedTrack;
  let receivedAt = 0, lastBeat = 0;
  function displayTime() {
    const age = (performance.now() - receivedAt) / 1000;
    return frame ? frame.Time + (frame.Playing ? Math.min(age, .18) : 0) : 0;
  }

  function applyDisplayFrame() {
    if (!frame) return;
    const newVideo = (currentVideo?.id || '') !== frame.Id;
    const settingsChanged = newVideo || !active || sceneStyle.value !== frame.Style ||
      scenePalette.value !== frame.Palette || sceneClock !== frame.Clock;
    if (newVideo) {
      currentVideo = frame.Id ? {id:frame.Id} : null;
      resetTrackScene();
    }
    active = true;
    lyricsMode = true;
    sceneStyle.value = frame.Style;
    scenePalette.value = frame.Palette;
    sceneMotion = frame.Motion;
    sceneClock = frame.Clock;
    starsEnabled.checked = frame.Stars;
    const prefsChanged = Object.keys(frame.Prefs).some(key=>prefs[key] !== frame.Prefs[key]);
    Object.assign(prefs, frame.Prefs);
    if (lighting.playing !== frame.Playing) setTransport(frame.Playing);
    lighting.playing = frame.Playing;
    lighting.level = frame.Level;
    lighting.bass = frame.Bass;
    applyDisplayEffect(frame.Effect);
    lyricOffset = frame.Offset;
    lyricAlignment = frame.Alignment;
    unalignedText = lyricAlignment ? track?.Plain || '' : '';

    if (settingsChanged) syncLyricView();
    else if (prefsChanged) updateSceneColors();
    else if (stars.hidden === frame.Stars) updateStars();

    if (track && track.Revision === frame.Revision && appliedTrack !== track.Revision) {
      appliedTrack = track.Revision;
      showLyricTrack(track.Source, track.Message, track.Plain);
    }
    byId('lyricSource').textContent = frame.Transcribed ? 'Automatic transcript' : 'Video captions';
    byId('lyricSource').hidden = !frame.Caption;
    respondToBeat(frame.Level);
    if (frame.Beat && frame.Beat !== lastBeat) {
      lastBeat = frame.Beat;
      sceneHit(performance.now(), Math.max(.5, frame.Level));
    }
    renderLyrics(displayTime());
    ensureSceneLoop();
  }

  player = {getCurrentTime:displayTime};
  host.addEventListener('message', ({data}) => {
    if (typeof data !== 'string') return;
    if (data.startsWith('sceneTrack:')) {
      track = JSON.parse(data.slice('sceneTrack:'.length));
      applyDisplayFrame();
    } else if (data.startsWith('sceneFrame:')) {
      frame = JSON.parse(data.slice('sceneFrame:'.length));
      receivedAt = performance.now();
      applyDisplayFrame();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' && event.key !== 'F11') return;
    event.preventDefault();
    if (!event.repeat) host.postMessage(event.key === 'Escape' ? 'exitRenderer' : 'fullscreenRenderer');
  });
  host.postMessage('rendererReady');
}
