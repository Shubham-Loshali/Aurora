# Aurora

Aurora is a Windows desktop music player with synchronized lyrics, visual scenes, and audio-reactive edge lighting.

## Effects Studio

Choose **Effects** during playback or from the home screen to browse 26 presets. Filter by Ambient or Audio reactive, then adjust intensity, bass response, speed, colour, and particle density where available. Aurora saves these settings per effect.

**Auto Sync** is on by default. Effects follow Aurora's playback, or Windows audio from other apps on the home screen. Spectrum and Edge equalizer show frequency levels, and Oscilloscope traces the audio waveform. Turn Auto Sync off for steady animation. Pause freezes the effect while the song continues. Press **F11** for immersive mode, **F2** to toggle the tuning panel, or **Esc** to go back.

Select an effect and close the panel with **×**. It keeps running behind the home screen, Lyrics and Video. Choose **Clear effect** in Effects to remove it.

## Run Aurora

Download **Aurora-Windows-x64.zip** from [Releases](https://github.com/Shubham-Loshali/Aurora/releases) and extract the entire folder. Open **Aurora Auto Sync.exe** or **Aurora.exe** inside it. Aurora requires Windows 11 x64 and the Microsoft Edge WebView2 Runtime.

To build from source, run `powershell -ExecutionPolicy Bypass -File work/Fullscreen/Build.ps1` from the repository root. The executable and WebView2 libraries are written to `work/Fullscreen/build`.

Search by title or artist, or paste a YouTube link. Choose **Lyrics → Scene** to try Marquee (cover art and a moving neon border), Orbit (a floating lyric path), Echo (layered type), or Waveform (audio-reactive bars). Marquee is the default for tracks without a saved scene. Classic, Kinetic, Director, Constellation, Artwork, Chat, and Ambient are also available. **Lyrics display** opens a separate fullscreen window with the selected effect behind the lyrics. Press **Esc** to close that window. **F2** opens Lighting, and **F11** switches between fullscreen and windowed playback.

Under **Lighting**, **Desktop edge glow** shows a click-through glow around each Windows display, including the main display when Aurora is fullscreen or minimized. The desktop glow follows Aurora during playback, then follows other Windows audio or the idle beat. Turn on **Preview lighting** to see color and brightness changes on the desktop in silence. The **Desktop glow** switch in Effects controls the same overlay.

Playback and lyric lookup use online services. Aurora can match the audio of an alternate edit to a reference recording with timed lyrics. This fallback requires accessible audio from both recordings and reliable timing from a lyrics provider. Aurora saves timing maps locally for repeat plays.

To enable audio matching in a local build, run `work/Fullscreen/Install-AudioTool.ps1` and keep the installed `tools` folder beside the executable. For recordings without a published timing match, run `work/Fullscreen/Install-Transcription.ps1` to install the multilingual local transcription engine and model in the same release folder. The packaged player includes both tools. It labels generated words as **Automatic transcript** and caches successful transcripts on this device for seven days. First-time transcription runs during playback and can take several minutes. The audio fallback handles recordings up to 12 minutes long.


