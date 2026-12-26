# Aurora

Aurora is a Windows desktop music player with synchronized lyrics, visual scenes, and audio-reactive edge lighting.

## Effects Studio

Choose **Effects** next to Lighting and Queue in the top-right corner. The effects panel previews the selected effect behind the search box. Click **Effects** again or press **Esc** to close it. Play sound in another Windows app. Aurora reads output levels, bass and beats through Windows loopback, excluding Aurora itself. The green status dot indicates a connection. The meter shows incoming audio. No microphone is needed.

Browse 26 effects in the right panel. Filter by Ambient or Audio reactive and click a preview to switch. Aurora saves intensity, bass response, speed, colour and supported particle settings per effect. The pause button freezes the preview. Edge lighting controls the window border and Desktop glow controls the monitor edges independently. Black hole and Rain layer animated details over artwork.

Spectrum, Oscilloscope and Edge equalizer are stylized animations driven by audio levels, bass and beats. They do not measure individual frequencies or display raw samples.

**F11** or the expand button toggles immersive mode. **Esc** restores the window. In immersive mode, controls fade after inactivity and reappear on pointer movement. **F2** toggles the tuning panel.

## Run Aurora

Open **dist/Aurora/Aurora.exe** with the WebView2 files beside it, or build Aurora from source using the instructions below. Requires Windows 11 x64 and the Microsoft Edge WebView2 Runtime.

Search by title or artist, or paste a YouTube link. Choose Video or Lyrics. The lyrics scenes are Classic, Kinetic, Director, Constellation, Artwork, Chat, and Ambient. Director switches between stacked type and a lyric path. Timed words follow the playhead, and untimed phrases appear together. **Lyrics display** opens a separate synced window. **F2** opens Lighting, and **F11** switches between fullscreen and windowed playback.

Under **Lighting**, **Desktop edge glow** extends the lighting to your Windows desktop while Aurora runs, including when minimized. It follows Aurora during playback and other Windows audio when Aurora pauses or stops. Other apps receive only click-through light around the edges of each monitor.

Playback and lyric lookup use online services. Aurora can match the audio of an alternate edit to a reference recording with timed lyrics. This fallback requires accessible audio from both recordings and reliable timing from a lyrics provider. Aurora saves timing maps locally for repeat plays.

To enable audio matching in a local build, run `work/Fullscreen/Install-AudioTool.ps1` and keep the installed `tools` folder beside the executable. For recordings without a published timing match, run `work/Fullscreen/Install-Transcription.ps1` to install the multilingual local transcription engine and model in the same release folder. The packaged player includes both tools. It labels generated words as **Automatic transcript** and caches successful transcripts on this device for seven days. First-time transcription runs during playback and can take several minutes. The audio fallback handles recordings up to 12 minutes long.


