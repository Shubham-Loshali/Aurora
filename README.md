# Aurora

Aurora is a Windows music player built around the relationship between sound, lyrics, and light. It combines YouTube playback and local audio with synchronized lyric scenes, music visualizers, and a glow that can extend to the edges of the Windows desktop.

During playback, Aurora uses two signals to keep the experience in sync. The track's position determines which lyric line or word to display. The audio signal drives the motion and intensity of visual effects. A separate fullscreen Lyrics Display can follow the same track while the main window keeps the playback controls.

## Screenshots

### Synced lyrics and live spectrum

![Aurora showing the current lyric over a waveform and a live frequency spectrum](docs/screenshots/synced-lyrics.png)

*The Waveform scene shows the current and next lyric lines while Spectrum responds to the audio.*

### Effects Studio

![Aurora Effects Studio with Black Hole selected and Auto Sync enabled](docs/screenshots/effects-studio.png)

*The Black Hole preset runs behind the search screen. The panel shows the available presets and controls for Auto Sync, intensity, bass response, and color.*

## How Aurora works

1. **Start playback.** Search by song or artist, paste a YouTube link, or open a local audio file. The queue keeps upcoming tracks in order. The equalizer adjusts local audio and idle beats.
2. **Follow the lyrics.** Aurora looks for timed lyrics for the recording. When it finds a match, it highlights the line or word at the current playback position and updates it after a seek. Scenes such as Marquee, Orbit, and Constellation change how those cues are displayed.
3. **React to the audio.** Auto Sync uses audio levels, bass, and beats to animate the selected effect. Spectrum shows frequency levels, and Oscilloscope traces the waveform. On the home screen, effects can follow audio from other Windows apps or the built-in idle beat.
4. **Extend the lighting to the desktop.** Desktop edge glow draws a click-through border around each Windows display, even when Aurora is fullscreen or minimized. The border can pulse with playback or the idle beat. Preview lighting shows color and brightness changes in silence.
