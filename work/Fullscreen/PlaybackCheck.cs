using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;

namespace Prism
{
    internal static class PlaybackCheck
    {
        private static PlayerWindow w;
        private static StreamWriter log;
        private static async Task<string> Eval(string expression)
        { return await w.Web.CoreWebView2.ExecuteScriptAsync(expression); }
        private static async Task<bool> Wait(string expression, int timeout)
        {
            var clock=Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds<timeout) {
                if (w.Web.CoreWebView2!=null && await Eval(expression)=="true") return true;
                await Task.Delay(80);
            }
            return false;
        }
        internal static void Detail(string message) { log.WriteLine(message); }
        private static void Check(string name,bool value)
        { log.WriteLine(name+" = "+value); if (!value) throw new Exception(name); }
        public static int Run(Application app,string[] args)
        {
            string folder=Path.GetFullPath(args[0]);
            bool captionOnly = args.Length > 1 && args[1] == "--caption";
            bool displayOnly = args.Length > 1 && args[1] == "--display";
            bool idleLightOnly = args.Length > 1 && args[1] == "--idle-light";
            bool lyricsOnly = args.Length > 1 && args[1] == "--lyrics";
            bool syncOnly = args.Length > 1 && args[1] == "--synced-lyrics";
            bool globalSyncOnly = args.Length > 1 && args[1] == "--global-sync";
            bool searchOnly = args.Length > 1 && args[1] == "--search";
            bool playbackOnly = args.Length > 1 && args[1] == "--playback";
            log=new StreamWriter(Path.Combine(folder,captionOnly?"caption-check.txt":"cinema-check.txt")) { AutoFlush=true };
            if(Array.IndexOf(args,"--rim")>=0) {
                using(log) {
                    try { CheckDesktopRim(folder); return 0; }
                    catch(Exception ex) { log.WriteLine(ex); return 1; }
                }
            }
            int result=1;
            w=new PlayerWindow(Path.Combine(folder,"cinema-check-profile"));
            EventHandler rendered = null;
            rendered=async delegate {
                w.ContentRendered-=rendered;
                try {
                    Check("Studio ready",await Wait("document.readyState==='complete' && !!lighting.colors() && !form.hidden",18000));
                    if (Array.IndexOf(args,"--desktop-controls")>=0)
                    {
                        await CheckDesktopControls();
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--studio")>=0)
                    {
                        await CheckEffectsStudio(folder);
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--tray")>=0)
                    {
                        await CheckTrayPlayback();
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--equalizer")>=0)
                    {
                        await CheckEqualizer(folder);
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--desktop-music")>=0)
                    {
                        await Eval("if(heartbeatToggle.checked) heartbeatToggle.click(); input.value='Tum Hi Ho'; form.requestSubmit();");
                        Check("A searched song reaches active Aurora playback",await Wait("player?.getPlayerState?.()===1 && lyricTrack.length>5",45000));
                        w.WindowState=WindowState.Minimized;
                        Check("Real Aurora music drives desktop light while minimized",
                            await WaitGlow(()=>w.DesktopLight.PlayerOwns && w.DesktopLight.VisibleWindows>0 && w.DesktopLight.Energy>.025,15000));
                        await Eval("player.pauseVideo()");
                        Check("Pausing a real video releases Aurora priority",await WaitGlow(()=>!w.DesktopLight.PlayerOwns,3500));
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--desktop-director")>=0)
                    {
                        await CheckDesktopDirector(folder);
                        result=0;
                        return;
                    }
                    if (Array.IndexOf(args,"--reel-scenes")>=0)
                    {
                        await CheckReelScenes(folder);
                        result=0;
                        return;
                    }
                    if (idleLightOnly)
                    {
                        await CheckHeartbeatLighting();
                        result=0;
                        return;
                    }
                    if (displayOnly)
                    {
                        await CheckSharedDisplay(folder);
                        result=0;
                        return;
                    }
                    if (captionOnly)
                    {
                        await CheckCaption(folder);
                        result=0;
                        return;
                    }
                    await Eval("['lightingPanel','playbackVolume','upNext','recentLinks','timedLyrics','starsEnabled','heartbeatVolume','trackScenes','sceneClock','playerView'].forEach(key=>localStorage.removeItem(key)); location.reload()");
                    Check("Clean link screen opens with Lighting",await Wait("!sidebar.hidden && !document.querySelector('.brand,img:not([hidden])') && byId('tile').hidden && lighting.preview",6500));
                    if (searchOnly)
                    {
                        await CheckMusicSearch();
                        await CheckReferenceScene(folder);
                        await CheckAutomaticLyrics();
                        result=0;
                        return;
                    }
                    if (args.Length > 1 && args[1]=="--local-lyrics")
                    {
                        await CheckLocalTranscript();
                        result=0;
                        return;
                    }
                    if (args.Length > 1 && args[1]=="--excerpt")
                    {
                        await CheckShortVideo();
                        result=0;
                        return;
                    }
                    if (globalSyncOnly)
                    {
                        await CheckGlobalAudioSync();
                        result=0;
                        return;
                    }
                    if (syncOnly)
                    {
                        await CheckKhairiyat();
                        result=0;
                        return;
                    }
                    if (lyricsOnly)
                    {
                        await CheckAutomaticLyrics();
                        result=0;
                        return;
                    }
                    await Eval("byId('thickness').value='24';byId('thickness').dispatchEvent(new Event('input'));byId('done').click();location.reload()");
                    Check("Lighting reopens with saved settings",await Wait("prefs.thickness===24 && !sidebar.hidden",5000));
                    await CheckIdleHeartbeat();
                    CheckBeatEnvelope();
                    if (!playbackOnly) await CheckScheduledBeats();
                    await Eval("byId('palette').value='violet';byId('palette').dispatchEvent(new Event('input'));byId('done').click();input.value='https://youtu.be/M7lc1UVf-VE';input.dispatchEvent(new Event('paste'));");
                    Check("Paste opens compact windowed playback",await Wait("active && !byId('tile').hidden && sidebar.hidden && !fullscreen",3000) && !w.Full);
                    bool live=await Wait("player?.getPlayerState?.()===1 && player.getCurrentTime()>.25",45000);
                    log.WriteLine("Live video playing = "+live+"; message = "+await Eval("note.textContent"));
                    if(live){
                        await Eval("byId('videoMode').click();window.firstFrame=picture.querySelector('iframe');window.before=player.getCurrentTime();");
                        Check("YouTube transport controls and keyboard shortcuts are hidden",await Eval("['controls','disablekb'].every((p,i)=>new URL(firstFrame.src).searchParams.get(p)===String(i))")=="true");
                        Check("Collapsed panel centers the larger 16:9 video",await Eval("picture.clientWidth>Math.min(500,innerWidth*.5) && picture.clientWidth<=860 && Math.abs(picture.clientWidth/picture.clientHeight-16/9)<.02 && Math.abs(picture.getBoundingClientRect().left+picture.clientWidth/2-innerWidth/2)<2")=="true");
                        Check("Volume controls ready",await Wait("!volume.disabled && !mute.disabled",3000));
                        await Eval("volume.value=64; volume.dispatchEvent(new Event('input'));");
                        Check("Volume slider controls live playback",await Wait("player.getVolume()===64 && !player.isMuted()",2500));
                        await Eval("mute.click()");
                        Check("Mute control works",await Wait("player.isMuted() && mute.getAttribute('aria-pressed')==='true'",2500));
                        await Eval("mute.click()");
                        Check("Unmute restores the selected volume",await Wait("!player.isMuted() && player.getVolume()===64",2500));
                        await Eval("player.setVolume(78)");
                        Check("In-video volume also updates Aurora controls",await Wait("volume.value==='78' && JSON.parse(load('playbackVolume')).level===78",3500));
                        Check("Timeline displays actual duration",await Wait("!seek.disabled && duration.textContent!=='—' && Number(seek.max)>30",3000));
                        await Eval("seek.value=18;seek.dispatchEvent(new Event('input'));seek.dispatchEvent(new Event('change'));");
                        Check("Timeline seeks without reloading the video",await Wait("player.getCurrentTime()>=17.5 && picture.querySelector('iframe')===firstFrame",4500));
                        log.WriteLine("Video CSS dimensions = "+await Eval("[picture.clientWidth,picture.clientHeight,innerWidth,innerHeight]"));
                        if (!playbackOnly)
                        {
                            Check("Live playback triggers audio onsets",await Wait("lighting.playing && lighting.level>.15",12000));
                            Check("Video audio turns the heartbeat off", !w.HeartbeatPlaying);
                        }
                        else log.WriteLine("Browser audio capture checks excluded from this run.");
                        await Task.Delay(900);
                        using(var file=File.Create(Path.Combine(folder,"aurora-ui-playing.png")))
                            await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                        await Eval("byId('settingsHome').click()");
                        Check("Right panel opens beside video without restarting it",await Wait("!sidebar.hidden && sidebar.getBoundingClientRect().left>picture.getBoundingClientRect().right && picture.querySelector('iframe')===firstFrame && player.getPlayerState()===1",2200));
                        await Eval("byId('settingsHome').click();");
                        Check("The same Lighting button closes the panel",await Eval("sidebar.hidden && byId('settingsHome').getAttribute('aria-expanded')==='false'")=="true");
                        await Eval("byId('settingsHome').click();");
                        w.WindowState = WindowState.Normal;
                        double normalWidth = w.Width, normalHeight = w.Height;
                        w.Width = w.MinWidth; w.Height = w.MinHeight;
                        await Task.Delay(350);
                        log.WriteLine("Minimum window geometry: "+await Eval("({vw:innerWidth,vh:innerHeight,mode:document.body.className,tile:picture.clientHeight, controls:byId('heartbeat').getBoundingClientRect().bottom, volume:volume.getBoundingClientRect().right, panel:sidebar.getBoundingClientRect().left, deck:[main.clientHeight,main.scrollHeight,main.scrollTop], items:Array.from(document.querySelector('.stack').children).filter(el=>el.getBoundingClientRect().height).map(el=>[el.id||el.className, Math.round(el.getBoundingClientRect().top), Math.round(el.getBoundingClientRect().height), Math.round(el.getBoundingClientRect().width)])})"));
                        Check("Player and controls fit in minimum-size window",await Wait("innerWidth<700 && picture.clientHeight>=200 && volume.getBoundingClientRect().right<sidebar.getBoundingClientRect().left && byId('heartbeat').getBoundingClientRect().bottom<innerHeight",2600));
                        w.Width = normalWidth; w.Height = normalHeight;
                        SendMediaKey(14);
                        Check("Pause control",await Wait("player.getPlayerState()===2 && !lighting.playing",3000));
                        if (!playbackOnly)
                        {
                            for (int i=0; i<25 && !w.HeartbeatPlaying; i++) await Task.Delay(100);
                            Check("Heartbeat comes back when paused", w.HeartbeatPlaying);
                        }
                        SendMediaKey(14);
                        await Eval("byId('expand').click()");
                        Check("Fullscreen keeps the enlarged video inside the player area",await Wait("picture.clientWidth>Math.min(500,innerWidth*.5) && picture.clientWidth<=860 && Math.abs(picture.clientWidth/picture.clientHeight-16/9)<.02 && fullscreen && expand.title.startsWith('Restore window') && picture.querySelector('iframe')===firstFrame && innerWidth>=screen.width-2",3500) && w.Full);
                        await Eval("byId('expand').click();byId('done').click();byId('settingsHome').click()");
                        Check("Restore and adjust panel during playback",await Wait("!fullscreen && !sidebar.hidden && player.getCurrentTime()>before+.1",3500) && !w.Full);
                        await CheckLyrics(folder);
                        await CheckQueue();
                        await Eval("byId('back').click()");
                        Check("New link",await Wait("!active && !form.hidden && !sidebar.hidden && document.activeElement===input",2200));
                        await CheckAutomaticLyrics();
                    }
                    result=live?0:2;
                } catch(Exception e){log.WriteLine(e.ToString());}
                finally{log.Dispose();w.ExitPlayer();app.Shutdown(result);}
            };
            w.ContentRendered+=rendered;
            return app.Run(w);
        }

        private static async Task CheckTrayPlayback()
        {
            await Eval(@"if (heartbeatToggle.checked) heartbeatToggle.click();
                active=true; showPlayback(true); setTransport(true);
                host.postMessage('windowed');
                window.trayAudio = new AudioContext();
                const gain = trayAudio.createGain(), tone = trayAudio.createOscillator();
                gain.gain.value=.05; tone.frequency.value=92;
                tone.connect(gain); gain.connect(trayAudio.destination);
                tone.start(); trayAudio.resume();");
            var browser = w.Web.CoreWebView2;
            Check("The player has a running audio session",await WaitGlow(() => browser.IsDocumentPlayingAudio,5000));
            w.Close();
            Check("Closing the main window hides it without closing the browser",await WaitGlow(
                () => !w.IsVisible && w.Web.CoreWebView2==browser,3000));
            await Eval("window.hiddenAudioTime=trayAudio.currentTime;");
            await Task.Delay(800);
            Check("Audio keeps running while the main window is hidden",browser.IsDocumentPlayingAudio &&
                await Eval("trayAudio.state==='running' && trayAudio.currentTime>hiddenAudioTime+.5")== "true");
            w.RestoreFromTray();
            Check("Restoring the window keeps the same playback session",w.IsVisible && w.Web.CoreWebView2==browser &&
                await Eval("active && trayAudio.state==='running' && trayAudio.currentTime>hiddenAudioTime+.5")== "true");
            bool closed = false;
            w.Closed += delegate { closed=true; };
            w.ExitPlayer();
            Check("Quit Aurora closes the player completely",closed);
        }

        private static void SendMediaKey(int command)
        {
            IntPtr hwnd = new WindowInteropHelper(w).Handle;
            SendMessage(hwnd, 0x0319, hwnd, new IntPtr(command << 16));
        }

        private static async Task CheckEffectsStudio(string folder)
        {
            await Eval("byId('equalizerButton').click(); byId('openEffects').click();");
            Check("Effects opens alongside the home search and closes the EQ panel",await Wait(
                "!byId('effects').hidden && equalizerPanel.hidden && byId('fxDock').children.length===26 && input.getBoundingClientRect().right<byId('effects').getBoundingClientRect().left",4000));
            await Eval("if (byId('fxGlow').checked) byId('fxGlow').click();");
            Check("Windows output metering connects with desktop glow turned off",await Wait(
                "byId('signal').classList.contains('available') && !byId('fxGlow').checked",5000) && w.DesktopLight.SystemConnected);
            foreach (string effect in new[]{"particle","hole","spiral","rain","bolt","aurora","spectrum","ring","scope","embers","warp",
                "liquid","meteor","tunnel","ripple","plasma","matrix","sphere","flies","dna","edge","smoke","waves","orbit","grid","snow"})
            {
                await Eval("byId('fxDock').querySelector('[data-kind="+effect+"]').click();");
                await Task.Delay(100);
                Check("Renders "+effect,await Wait(
                    "byId('effects').dataset.fx==='"+effect+"' && (()=>{const c=byId('fxCanvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((alpha,i)=>i%4===3 && alpha>0)})()",2500));
            }
            await Eval("byId('fxTabs').children[1].click();");
            Check("Ambient filtering shows the ambient half of the collection",await Eval(
                "byId('fxDock').querySelectorAll('button:not([hidden])').length===13 && byId('fxDock').firstElementChild.hidden")=="true");
            await Eval("byId('fxTabs').children[2].click();");
            Check("Audio reactive filtering shows the other 13 effects",await Eval(
                "byId('fxDock').querySelectorAll('button:not([hidden])').length===13 && !byId('fxDock').firstElementChild.hidden")=="true");
            await Eval(@"byId('fxTabs').children[0].click(); byId('fxDock').querySelector('[data-kind=hole]').click();
                if (byId('fxPanel').hidden) byId('fxTune').click();
                byId('fx-speed').value=14; byId('fx-speed').dispatchEvent(new Event('input'));
                byId('fxColors').children[2].click(); byId('fxPause').click();
                window.fxArtReady=Promise.all(['eclipse.png','rain.png'].map(path=>new Promise(resolve=>{
                    const img=new Image(); img.onload=()=>resolve(img.naturalWidth>1000);
                    img.onerror=()=>resolve(false); img.src=path;
                }))); window.fxArtReady.then(images=>window.fxArtLoaded=images.every(Boolean));");
            Check("Both original artworks load from the built executable",await Wait("window.fxArtLoaded===true",5000));
            Check("Pause and per-effect speed and colour controls work",await Eval(
                "byId('fxPause').getAttribute('aria-pressed')==='true' && byId('fxWorld').style.filter.includes('175deg') && storedJson('effectsStudio',{}).presets.hole.speed===14")=="true");
            await Eval("byId('fxPause').click(); byId('fxRim').click();");
            Check("Window edge lighting can be toggled separately",await Eval("!byId('fxWorld').classList.contains('rim')")=="true");
            await Eval(@"byId('fxMusic').click();
                const backgroundCanvas=byId('fxCanvas');
                window.backgroundPaints=0;
                const paint=backgroundCanvas.getContext('2d');
                const clear=paint.clearRect.bind(paint);
                paint.clearRect=(...args)=>{backgroundPaints++; clear(...args);};");
            Check("Closing the panel keeps the selected effect animating on the home screen",await Wait(
                "byId('effects').hidden && !byId('fxWorld').hidden && byId('fxWorld').dataset.fx==='hole' && backgroundPaints>2",3000)
                && w.DesktopLight.SystemConnected);
            await Eval("byId('openEffects').click();");
            using(var capture=File.Create(Path.Combine(folder,"effects-studio.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await Eval("byId('fxFull').click();");
            Check("Immersive mode enters native fullscreen",await WaitGlow(() => w.Full,3000) &&
                await Wait("byId('effects').classList.contains('immersive')",3000));
            await Eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));");
            Check("Escape restores windowed Effects",await WaitGlow(() => !w.Full,3000) &&
                await Wait("!byId('effects').classList.contains('immersive') && !byId('effects').hidden",3000));
            await Eval("byId('libraryButton').click();");
            Check("Queue closes Effects and keeps song search available",await Wait(
                "byId('effects').hidden && !library.hidden && byId('queueLink').offsetWidth>0",3000));
            await Eval("byId('openEffects').click();");
            Check("Reopening Effects restores the previous preset and settings",await Wait(
                "!byId('effects').hidden && library.hidden && byId('effects').dataset.fx==='hole' && byId('fx-speed').valueAsNumber===14",3000));
            await Eval("byId('settingsHome').click();");
            Check("Lighting can open directly from Effects",await Wait("byId('effects').hidden && !sidebar.hidden",3000));
        }

        private static async Task CheckEqualizer(string folder)
        {
            Check("Native idle EQ boosts bass and cuts treble",MeasureIdleEqualizer(40)>1.8 && MeasureIdleEqualizer(14000)<.6);
            await Eval("if (heartbeatToggle.checked) heartbeatToggle.click(); byId('equalizerButton').click(); if (!eqEnabled.checked) eqEnabled.click();");
            Check("The EQ panel has seven bands and preset choices",await Wait(
                "!equalizerPanel.hidden && eqSliders.length===7 && ['Bass Boost','Jazz','Pop'].every(v=>Array.from(eqPreset.options).some(option=>option.value===v))",3000));
            await Eval("eqPreset.value='Bass Boost'; eqPreset.dispatchEvent(new Event('change'));");
            Check("Selecting a preset updates the actual band gains",await Wait(
                "eqSliders[0].valueAsNumber===8 && eqOutputs[0].value==='+8 dB'",2000));
            await Eval("eqSliders[6].value=-4; eqSliders[6].dispatchEvent(new Event('input')); eqSliders[6].dispatchEvent(new Event('change'));");
            Check("Manual treble adjustments save as a custom curve",await Wait(
                "eqPreset.value==='Custom' && JSON.parse(load('equalizer')).gains[6]===-4",2000));
            await Eval(@"window.eqMeasurements=null;
                (async () => {
                    async function measure(gains) {
                        const context=new OfflineAudioContext(1,44100,44100);
                        const source=context.createBufferSource();
                        source.buffer=context.createBuffer(1,44100,44100);
                        const input=source.buffer.getChannelData(0);
                        for(let i=0;i<input.length;i++) {
                            const t=i/44100;
                            input[i]=.05*(Math.sin(2*Math.PI*40*t)+Math.sin(2*Math.PI*14000*t));
                        }
                        createAudioEqualizer(context,source).setGains(gains);
                        source.start();
                        const data=(await context.startRendering()).getChannelData(0);
                        return [40,14000].map(hz=>{
                            let x=0,y=0;
                            for(let i=22050;i<data.length;i++) {
                                const angle=2*Math.PI*hz*i/44100;
                                x+=data[i]*Math.sin(angle); y+=data[i]*Math.cos(angle);
                            }
                            return Math.hypot(x,y);
                        });
                    }
                    const flat=await measure([0,0,0,0,0,0,0]);
                    const adjusted=await measure([9,0,0,0,0,0,-8]);
                    eqMeasurements=adjusted.map((value,i)=>value/flat[i]);
                })();");
            Check("The Web Audio EQ changes measured bass and treble output",await Wait(
                "eqMeasurements?.[0]>1.5 && eqMeasurements?.[1]<.6",5000));
            await Eval(@"(() => {
                eqPreset.value='Bass Boost'; eqPreset.dispatchEvent(new Event('change'));
                const rate=22050, frames=rate*8;
                const wave=new ArrayBuffer(44 + frames*2);
                const data=new DataView(wave);
                const word=(offset, text)=>Array.from(text).forEach((letter,i)=>data.setUint8(offset+i,letter.charCodeAt(0)));
                word(0,'RIFF'); data.setUint32(4,wave.byteLength-8,true); word(8,'WAVE');
                word(12,'fmt '); data.setUint32(16,16,true); data.setUint16(20,1,true);
                data.setUint16(22,1,true); data.setUint32(24,rate,true); data.setUint32(28,rate*2,true);
                data.setUint16(32,2,true); data.setUint16(34,16,true);
                word(36,'data'); data.setUint32(40,frames*2,true);
                for(let i=0;i<frames;i++) data.setInt16(44+i*2,1000*(
                    Math.sin(2*Math.PI*46*i/rate)+Math.sin(2*Math.PI*800*i/rate)),true);
                const picker=new DataTransfer();
                window.testFile=new File([wave],'Equalizer test signal.wav',{type:'audio/wav'});
                picker.items.add(testFile);
                const createGain=AudioContext.prototype.createGain;
                AudioContext.prototype.createGain=function() {
                    const gain=createGain.call(this), meter=this.createAnalyser();
                    meter.fftSize=8192; meter.smoothingTimeConstant=0;
                    gain.connect(meter);
                    window.readEqBass=()=> {
                        const bins=new Float32Array(meter.frequencyBinCount);
                        meter.getFloatFrequencyData(bins);
                        return bins[Math.round(46*meter.fftSize/this.sampleRate)];
                    };
                    return gain;
                };
                try {
                    eqFile.files=picker.files; eqFile.dispatchEvent(new Event('change'));
                } finally {
                    AudioContext.prototype.createGain=createGain;
                }
            })();");
            Check("A local file loads without starting so the curve can be set first",await Wait(
                "localPlayback && volumeReady && localEqualizer && byId('title').textContent==='Equalizer test signal' && !lighting.playing && player.getCurrentTime()===0",3500));
            await Eval("byId('toggle').click();");
            Check("The selected curve is active when local playback starts",await Wait(
                "lighting.playing && player.getCurrentTime()>.3 && Number.isFinite(readEqBass()) && byId('eqScope').textContent.includes('EQ active')",5500));
            await Eval("window.boostedBass=readEqBass(); eqEnabled.click();");
            Check("Bass Boost raises actual local audio output compared with bypass",await Wait(
                "Number.isFinite(readEqBass()) && boostedBass-readEqBass()>4 && byId('eqScope').textContent.includes('Bypassed')",3500));
            await Eval("byId('toggle').click();");
            Check("Playback can pause and EQ can be bypassed",await Wait(
                "!lighting.playing && !eqEnabled.checked && eqSliders.every(slider=>slider.disabled) && localPlayback",2500));
            const string measureSpectrum=@"window.spectrumHeight=u=>{
                    const canvas=byId('fxCanvas');
                    const x=Math.floor(canvas.width*u);
                    const pixels=canvas.getContext('2d').getImageData(x,0,1,canvas.height).data;
                    for(let y=0;y<canvas.height;y++) if(pixels[y*4+3]) return .5-y/canvas.height;
                    return 0;
                };";
            await Eval("byId('openEffects').click(); byId('fxDock').querySelector('[data-kind=spectrum]').click();" +
                measureSpectrum + "byId('toggle').click();");
            bool spectrumReady=await Wait(
                "lighting.playing && byId('fxSync').checked && byId('signal').title==='Player audio' && spectrumHeight(.003)>.05 && spectrumHeight(.484)>.05 && spectrumHeight(.8)<.03",5000);
            if (!spectrumReady) log.WriteLine(await Eval(@"[lighting.playing, player.getCurrentTime(), reduceStars.matches,
                byId('signal').title, byId('signal').className, byId('signal').style.getPropertyValue('--volume'),
                spectrumHeight(.003), spectrumHeight(.484), spectrumHeight(.8), readEqBass()]"));
            Check("Auto Sync receives both tones from the local player",spectrumReady);
            await Eval("byId('toggle').click();");
            Check("Pausing the player clears the effect pulse",await Wait(
                "!lighting.playing && byId('fxWorld').style.getPropertyValue('--bloom')==='10px'",2500));
            await Eval("byId('fxSync').click(); byId('toggle').click();");
            Check("Auto Sync can be disabled while playback continues",await Wait(
                "lighting.playing && byId('fx-bass').disabled && storedJson('effectsStudio',{}).sync===false",2500));
            await Eval("byId('fxSync').click();");
            Check("Re-enabling Auto Sync restores the pulse",await Wait(
                "parseFloat(byId('fxWorld').style.getPropertyValue('--bloom'))>10",2500));
            await Eval(@"byId('fxMusic').click();
                showLyricTrack('[00:00.00]Light in the distance\n[00:04.00]The night begins');
                player.seekTo(0); window.background=byId('fxCanvas');");
            Check("Closing Effects leaves a live background behind the lyrics",await Wait(
                "byId('effects').hidden && !byId('fxWorld').hidden && !lyricStage.hidden && " +
                "getComputedStyle(byId('fxWorld')).pointerEvents==='none' && storedJson('effectsStudio',{}).keep && " +
                "player.getCurrentTime()>.3 && spectrumHeight(.484)>.05",3500));
            using(var capture=File.Create(Path.Combine(folder,"effects-lyrics.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await Eval("byId('libraryButton').click();");
            Check("The background stays behind Queue",await Wait(
                "!library.hidden && !byId('fxWorld').hidden && byId('fxCanvas')===background && spectrumHeight(.484)>.05",2000));
            await Eval("byId('toggle').click();");
            Check("The background still follows playback while the panel is closed",await Wait(
                "!lighting.playing && spectrumHeight(.484)<.03",2500));
            await Eval("home();");
            Check("Returning home keeps the effect and switches to system audio",await Wait(
                "!active && !byId('fxWorld').hidden && byId('signal').title==='System audio' && byId('signal').classList.contains('available')",4000)
                && w.DesktopLight.SystemConnected);
            await Eval("startLocalAudio(new File([testFile],'Second track.wav',{type:'audio/wav'}));");
            Check("A new song restores the selected background without opening Effects",await Wait(
                "volumeReady && byId('effects').hidden && !byId('fxWorld').hidden && byId('fxWorld').dataset.fx==='spectrum'",3000));
            await Eval("byId('ambientDisplayButton').click();");
            Check("The display is ready before the short test signal starts",await WaitForDisplay(
                "!byId('fxWorld').hidden && byId('fxCanvas').width>400 && byId('fxWorld').dataset.fx==='spectrum'",12000));
            await w.SceneWeb.CoreWebView2.ExecuteScriptAsync(measureSpectrum);
            await Eval("byId('toggle').click();");
            Check("The restored background responds to the new song",await Wait(
                "lighting.playing && spectrumHeight(.484)>.05",3500));
            Check("Lyrics Display receives the player's live spectrum",await WaitForDisplay(
                "lighting.playing && spectrumHeight(.003)>.05 && spectrumHeight(.484)>.05 && spectrumHeight(.8)<.03",3500));
            await w.SceneWeb.CoreWebView2.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));");
            Check("Closing Lyrics Display keeps the main player and effect running",await Wait(
                "!displayOpen && lighting.playing && spectrumHeight(.484)>.05",3500) && !w.HasSceneDisplay);
            await Eval("byId('openEffects').click(); byId('fxClear').click();");
            Check("Clear effect restores the regular player",await Wait(
                "byId('effects').hidden && byId('fxWorld').hidden && !storedJson('effectsStudio',{}).keep && getComputedStyle(stage).display!=='none'",2000));
            await Eval("home();");
            Check("Exiting local playback releases the equalizer graph",await Wait("!localPlayback && !localEqualizer && !active",2000));
        }

        private static double MeasureIdleEqualizer(int frequency)
        {
            const int rate = 44100;
            var signal = new double[rate];
            for (int i=0; i<rate; i++) signal[i] = Math.Sin(2*Math.PI*frequency*i/rate);
            IdleHeartbeat.ApplyEqualizer(signal,rate,new[]{9,0,0,0,0,0,-8});
            double sum = 0;
            foreach (double sample in signal) sum += sample*sample;
            return Math.Sqrt(2*sum/rate);
        }

        private static async Task CheckLyrics(string folder)
        {
            await Eval(@"byId('done').click();
                resetAutoLyrics();
                lyricFiles[currentVideo.id]='[00:02.00]The city fades below\n[00:18.00]<00:18.00>Stay until <00:18.80>the morning glows\n[00:22.00]Silence settles in';
                showLyricTrack(lyricFiles[currentVideo.id]);
                byId('lyricsMode').click();");
            Check("Timed lyrics hide the video tile without reloading the player", await Wait(
                "lyricTrack.length===3 && !lyricStage.hidden && getComputedStyle(byId('tile')).visibility==='hidden' && picture.querySelector('iframe')===firstFrame",3500));
            await Eval("seek.value=19;seek.dispatchEvent(new Event('change'));");
            Check("Seeking selects the correct line and timed words",await Wait("byId('lyricCurrent').textContent==='Stay until the morning glows' && byId('lyricCurrent').querySelector('.active')?.textContent==='the morning glows' && byId('lyricNext').textContent==='Silence settles in'",2500));
            Check("Lyrics are centered when the panel closes",await Eval("Math.abs(lyricStage.getBoundingClientRect().left+lyricStage.clientWidth/2-innerWidth/2)<2")=="true");
            await Eval("lastStarBeat=0; respondToBeat(0); respondToBeat(.95);");
            Check("A beat animates the star layer",await Eval("reduceStars.matches || starElements.some(star=>star.getAnimations().length>0)")=="true");
            await Eval("byId('settingsHome').click();starsEnabled.click()");
            Check("Stars can be hidden independently",await Eval("stars.hidden && byId('enabled').checked")=="true");
            await Eval("starsEnabled.click();byId('done').click();");
            await CheckScenes(folder);
            await Eval("byId('videoMode').click();");
            Check("Video mode restores compact layout without reload",await Eval("lyricStage.hidden && picture.clientWidth>200 && picture.querySelector('iframe')===firstFrame")=="true");
        }

        private static async Task<bool> WaitForDisplay(string expression, int timeout)
        {
            var clock = Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds < timeout)
            {
                var browser = w.SceneWeb == null ? null : w.SceneWeb.CoreWebView2;
                if (browser != null && await browser.ExecuteScriptAsync(expression) == "true") return true;
                await Task.Delay(80);
            }
            return false;
        }

        private static async Task<bool> WaitGlow(Func<bool> ready,int milliseconds)
        {
            var clock=Stopwatch.StartNew();
            while(clock.ElapsedMilliseconds<milliseconds) {
                if(ready()) return true;
                await Task.Delay(30);
            }
            return false;
        }

        private static void CheckDesktopRim(string folder)
        {
            const int width=1280,height=720;
            var rim=new DesktopRim();
            var palette=new[]{Colors.MediumSpringGreen,Colors.Turquoise,Colors.DeepSkyBlue,Colors.BlueViolet};
            Func<double,double,RenderTargetBitmap> render=(phase,beat)=>{
                var visual=new DrawingVisual();
                using(var dc=visual.RenderOpen()) rim.Draw(dc,width,height,palette,28,80,phase,beat,1);
                var image=new RenderTargetBitmap(width,height,96,96,PixelFormats.Pbgra32);
                image.Render(visual);
                return image;
            };
            Func<RenderTargetBitmap,byte[]> pixels=image=>{
                var bytes=new byte[width*height*4];
                image.CopyPixels(bytes,width*4,0);
                return bytes;
            };
            var rest=pixels(render(0,0));
            var peakImage=render(0,1);
            var peak=pixels(peakImage);
            var moved=pixels(render(2.5,1));
            int outside=0,inside=0,changed=0;
            for(int y=0;y<height;y++) for(int x=0;x<width;x++) {
                int i=4*(y*width+x)+3;
                int d=Math.Min(Math.Min(x,width-1-x),Math.Min(y,height-1-y));
                if(d>100) inside+=peak[i];
                if(d>=5 && d<=30 && peak[i]>rest[i]+30) outside++;
                if(d<14 && Math.Abs(peak[i]-moved[i])>55) changed++;
            }
            Check("The desktop interior stays transparent",inside==0);
            Check("An audio transient visibly expands the illuminated rim",outside>2500);
            Check("Highlights travel around the monitor",changed>2500);
            var png=new PngBitmapEncoder();
            png.Frames.Add(BitmapFrame.Create(peakImage));
            using(var stream=File.Create(Path.Combine(folder,"rim-peak.png"))) png.Save(stream);
        }

        private static async Task CheckDesktopDirector(string folder)
        {
            await Eval(@"if(heartbeatToggle.checked) heartbeatToggle.click();
                active=true; lyricsMode=true; window.directorTime=1.2;
                player={getCurrentTime:()=>window.directorTime};
                sceneStyle.value='director'; scenePalette.value='ember';
                showLyricTrack('[00:01.00]Light the sky\n[00:04.00]<00:04.00>One <00:05.00>small <00:06.00>spark <00:07.00>lights <00:08.00>up <00:09.00>the <00:10.00>sky\n[00:12.00]A river of light is flowing through the city');
                syncLyricView(); host.postMessage('windowed');");
            Check("Director opens with stacked phrase type",await Wait("!byId('director').hidden && byId('director').dataset.mode==='stack' && byId('director').innerText.includes('Light')",3000)
                || await Eval("byId('director').dataset.mode==='stack' && byId('director').textContent==='Light the sky'")=="true");
            await Eval("window.directorTime=7.1; previewLyricSeek(7.1); host.postMessage('openSceneDisplay');");
            string path="byId('director').dataset.mode==='path' && byId('director').querySelector('.sung')?.textContent==='lights'";
            Check("Timed words use the path in the player and Lyrics Display",await Wait(path,3500) && await WaitForDisplay(path,12000));
            using(var shot=File.Create(Path.Combine(folder,"director-path.png")))
                await w.SceneWeb.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
            await Eval("window.directorTime=13; previewLyricSeek(13);");
            Check("Line-only path keeps the whole phrase visible without a timed marker",await WaitForDisplay(
                "byId('director').dataset.timed==='false' && Array.from(byId('director').querySelectorAll('.director-node'),n=>n.textContent).join(' ')==='A river of light is flowing through the city' && !byId('director').querySelector('.sung')",2500));
            await Eval("window.directorTime=2; previewLyricSeek(2); sceneStyle.value='classic'; selectScene();");
            Check("Changing back restores Classic",await Wait("byId('director').hidden && byId('lyricCurrent').textContent==='Light the sky'",2000));
            await Eval("host.postMessage('closeSceneDisplay'); setTransport(false);");
            File.WriteAllText(Path.Combine(folder,"audio.ready"),"ready");
            Check("External audio drives desktop edges",await WaitGlow(()=>!w.DesktopLight.PlayerOwns && w.DesktopLight.VisibleWindows>0 && w.DesktopLight.Energy>.03,16000));
            foreach(Window candidate in Application.Current.Windows) {
                if(!(candidate is GlowWindow) || !candidate.IsVisible) continue;
                var hwnd=new WindowInteropHelper(candidate).Handle;
                int flags=GetWindowLong(hwnd,-20);
                Check("Desktop light window passes mouse input and cannot take focus",
                    (flags & 0x08000020)==0x08000020 && !candidate.ShowInTaskbar && candidate.Content==null);
            }
            await Eval("setTransport(true);");
            Check("Aurora takes priority over the still-playing external audio",await WaitGlow(()=>w.DesktopLight.PlayerOwns && w.DesktopLight.Energy<.015,2200));
            await Eval("setTransport(false);");
            Check("Pausing hands lighting back to external audio",await WaitGlow(()=>!w.DesktopLight.PlayerOwns && w.DesktopLight.Energy>.03,3500));
            await Eval("byId('desktopGlow').click();");
            Check("Desktop toggle hides all overlay windows",await WaitGlow(()=>w.DesktopLight.VisibleWindows==0,2300));
        }

        [DllImport("user32")] private static extern int GetWindowLong(IntPtr hwnd,int field);
        private static async Task CheckDesktopControls()
        {
            await Eval(@"if (heartbeatToggle.checked) heartbeatToggle.click();
                if (!desktopSwitch.checked) desktopSwitch.click();
                if (byId('preview').checked) byId('preview').click();
                if (byId('enabled').checked) byId('enabled').click();
                byId('brightness').value=100; byId('brightness').dispatchEvent(new Event('input'));
                byId('thickness').value=60; byId('thickness').dispatchEvent(new Event('input'));
                byId('motion').value='still'; byId('motion').dispatchEvent(new Event('input'));
                byId('first').value='#ff2020'; byId('first').dispatchEvent(new Event('input'));
                byId('palette').value='single'; byId('palette').dispatchEvent(new Event('input'));
                byId('preview').click();");
            var primary=System.Windows.Forms.Screen.PrimaryScreen.Bounds;
            Check("Desktop Preview opens a topmost overlay covering the primary display",await WaitGlow(() =>
                Application.Current.Windows.OfType<GlowWindow>().Any(window => {
                    NativeRect rect;
                    var handle=new WindowInteropHelper(window).Handle;
                    return window.IsVisible && window.Topmost && (GetWindowLong(handle,-20) & 0x08000020)==0x08000020 &&
                        GetWindowRect(handle,out rect) && rect.Left==primary.Left && rect.Top==primary.Top &&
                        rect.Right==primary.Right && rect.Bottom==primary.Bottom;
                }),4000));
            Check("The overlay paints red on the Windows display with Aurora lighting switched off",
                await WaitGlow(()=>DesktopColorStrength(primary,true)>35,3500));
            await Eval(@"byId('openEffects').click(); byId('fxDock').firstElementChild.click();
                byId('fxColors').children[2].click();");
            Check("Changing an Effects colour updates the Windows display",await WaitGlow(()=>DesktopColorStrength(primary,false)>35,3500));
            await Eval("byId('settingsHome').click();");
            Check("Lighting colour takes over with a background effect active",await WaitGlow(()=>DesktopColorStrength(primary,true)>35,3500));
            await Eval("byId('first').value='#2040ff'; byId('first').dispatchEvent(new Event('input'));");
            Check("Lighting colour changes are visible outside Aurora",await WaitGlow(()=>DesktopColorStrength(primary,false)>35,3500));
            await Eval("byId('expand').click();");
            Check("The desktop overlay remains visible when Aurora fills the monitor",await WaitGlow(
                ()=>w.Full && w.DesktopLight.VisibleWindows>0 && DesktopColorStrength(primary,false)>35,3500));
            await Eval("byId('expand').click(); byId('openEffects').click(); byId('fxGlow').click();");
            Check("Both desktop switches turn off one shared overlay",await Wait("!desktopSwitch.checked && !byId('fxGlow').checked",3000) &&
                await WaitGlow(()=>w.DesktopLight.VisibleWindows==0,3000));
        }

        private static int DesktopColorStrength(System.Drawing.Rectangle screen,bool red)
        {
            using(var image=new System.Drawing.Bitmap(screen.Width,screen.Height))
            using(var graphics=System.Drawing.Graphics.FromImage(image)) {
                var desktop=GetDC(IntPtr.Zero);
                var target=graphics.GetHdc();
                try {
                    if (!BitBlt(target,0,0,screen.Width,screen.Height,desktop,screen.Left,screen.Top,0x40CC0020))
                        return 0;
                } finally {
                    graphics.ReleaseHdc(target);
                    ReleaseDC(IntPtr.Zero,desktop);
                }
                int strength=0;
                Func<System.Drawing.Color,bool> matches=color=>red ?
                    color.R-Math.Max(color.G,color.B)>50 : color.B-Math.Max(color.G,color.R)>50;
                for(int x=0;x<image.Width;x+=8)
                    if(matches(image.GetPixel(x,2)) || matches(image.GetPixel(x,image.Height-3))) strength++;
                for(int y=0;y<image.Height;y+=8)
                    if(matches(image.GetPixel(2,y)) || matches(image.GetPixel(image.Width-3,y))) strength++;
                return strength;
            }
        }
        [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr window);
        [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr window,IntPtr dc);
        [DllImport("gdi32.dll")] private static extern bool BitBlt(IntPtr destination,int x,int y,int width,int height,
            IntPtr source,int sourceX,int sourceY,uint operation);
        private static async Task CheckReelScenes(string folder)
        {
            await Eval(@"if(heartbeatToggle.checked) heartbeatToggle.click();
                active=true; lyricsMode=true; window.sceneTestTime=2.1;
                showPlayback(true);
                window.testFrame=document.createElement('iframe');
                picture.replaceChildren(window.testFrame);
                player={getCurrentTime:()=>window.sceneTestTime};
                resetTrackScene();
                showLyricTrack('[00:01.00]<00:01.00>Catch <00:02.00>the <00:03.00>morning <00:04.00>light\n[00:07.00]A new dawn breaks over the rooftops');
                syncLyricView(); host.postMessage('windowed');");
            Check("Lyrics hides the tile and lets playback details use the entire row",await Wait(
                "getComputedStyle(byId('tile')).visibility==='hidden' && Math.abs(document.querySelector('.track-header').clientWidth-lyricStage.clientWidth)<3 && picture.querySelector('iframe')===testFrame",3000));
            await Eval("byId('videoMode').click();");
            Check("The Video tab shows the same player",await Wait(
                "getComputedStyle(byId('tile')).visibility==='visible' && !byId('tile').hidden && picture.querySelector('iframe')===testFrame",3000));
            await Eval("byId('lyricsMode').click();");
            Check("Marquee is the default and renders the neon rim with a timed lyric",await Wait(
                "lyricStage.dataset.style==='marquee' && getComputedStyle(lyricStage,'::after').maskComposite.startsWith('exclude') && byId('lyricCurrent').querySelector('.active')?.textContent.trim()==='the'",4000));
            const string toolsBelow = @"(() => {
                const tools = document.querySelector('.lyric-tools');
                const bar = tools.getBoundingClientRect(), stage = lyricStage.getBoundingClientRect();
                return tools.previousElementSibling === lyricStage && bar.top > stage.bottom &&
                    Math.abs(bar.width - stage.width) < 2 && tools.scrollWidth <= tools.clientWidth + 1;
            })()";
            Check("The controls sit in a separate row below the lyric scene",await Wait(toolsBelow,2500));
            double normalWidth = w.Width;
            w.Width = w.MinWidth;
            await Eval("showSidebar(true);");
            Check("The controls wrap inside their row in a narrow window",await Wait(
                toolsBelow + " && byId('ambientDisplayButton').offsetTop > sceneStyle.offsetTop",3500));
            Check("The five playback buttons fit between Search and volume at minimum width",await Wait(@"(() => {
                const transport = document.querySelector('.transport');
                const bounds = transport.getBoundingClientRect();
                return transport.querySelectorAll('button').length === 5 &&
                    byId('back').getBoundingClientRect().right <= bounds.left &&
                    document.querySelector('.volume-controls').getBoundingClientRect().left >= bounds.right;
            })()",3500));
            Check("The styled play and pause button keeps its accessible state",await Eval(@"(() => {
                const toggle = byId('toggle');
                setTransport(true);
                const pausedAction = toggle.getAttribute('aria-label')==='Pause' &&
                    getComputedStyle(toggle,'::after').clipPath==='none';
                setTransport(false);
                return pausedAction && toggle.getAttribute('aria-label')==='Play' &&
                    getComputedStyle(toggle,'::after').clipPath.startsWith('polygon(');
            })()")=="true");
            Check("Ten-second skips seek and rotate their arrows in opposite directions",await Eval(@"(() => {
                const previousPlayer=player;
                const positions=[];
                const rewind=byId('rewind'), forward=byId('forward');
                player={getCurrentTime:()=>25,getDuration:()=>90,seekTo:time=>positions.push(time)};
                volumeReady=true;
                try {
                    rewind.click();
                    forward.click();
                    const rotation=button=>button.querySelector('.seek-arrow').getAnimations()[0]?.effect.getKeyframes().at(-1).rotate;
                    return positions.join(',')==='15,35' && rewind.textContent==='−10' && forward.textContent==='+10' &&
                        (reduceStars.matches || (rotation(rewind)==='-360deg' && rotation(forward)==='360deg'));
                } finally {
                    player=previousPlayer;
                    volumeReady=false;
                    seekPreviewUntil=0;
                    renderLyrics(sceneTestTime);
                }
            })()")=="true");
            w.Width = normalWidth;
            const string glass = @"(panel => {
                const style = getComputedStyle(panel);
                return !panel.hidden && style.backdropFilter.includes('blur(') &&
                    style.backgroundColor.startsWith('rgba(') &&
                    panel.getBoundingClientRect().left > lyricStage.getBoundingClientRect().right;
            })";
            Check("Lighting opens beside the lyrics with a translucent, blurred background",await Wait(
                glass+"(sidebar) && Number(getComputedStyle(stage,'::after').opacity)>.9",3000));
            await Eval("byId('libraryButton').click();");
            Check("Queue uses the same glass style and replaces the Lighting panel",await Wait(
                glass+"(library) && sidebar.hidden",3000));
            await Task.Delay(220);
            using(var capture=File.Create(Path.Combine(folder,"glass-queue.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await CheckQueueSearch();
            await Eval("byId('closeLibrary').click(); sceneStyle.value='orbit'; sceneStyle.dispatchEvent(new Event('change'));");
            using(var capture=File.Create(Path.Combine(folder,"lyrics-controls.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await Eval("byId('ambientDisplayButton').click();");
            string orbit="lyricStage.dataset.style==='orbit' && !byId('director').hidden && byId('director').dataset.mode==='path' && byId('director').querySelector('.sung')?.textContent==='the'";
            Check("Orbit follows timed words in both windows",await Wait(orbit,3000) && await WaitForDisplay(orbit,12000));
            await Eval("window.sceneTestTime=8; previewLyricSeek(8);");
            Check("Orbit highlights a group even with line timing only",await Wait(
                "byId('director').dataset.timed==='false' && !!byId('director').querySelector('.sung')",3000));
            await Eval("sceneStyle.value='echo'; selectScene();");
            string echo="lyricStage.dataset.style==='echo' && !lyricEcho.hidden && lyricEcho.dataset.line==='A new dawn breaks over the rooftops' && byId('director').hidden";
            Check("Echo picks up the current line in both windows",await Wait(echo,3000) && await WaitForDisplay(echo,3500));
            await Eval("sceneStyle.value='waveform'; selectScene();");
            string wave="lyricStage.dataset.style==='waveform' && lyricEcho.hidden && lyricWaveform.clientWidth>0 && lyricWaveform.width>300";
            Check("Waveform replaces Echo in both windows",await Wait(wave,3000) && await WaitForDisplay(wave,3500));
            Check("More bass draws a taller wave at the same broadband level",await Eval(@"(() => {
                function paintedPixels(bass) {
                    drawWaveform(bass,.25,.4);
                    const pixels=waveformPaint.getImageData(0,0,lyricWaveform.width,lyricWaveform.height).data;
                    let count=0;
                    for(let i=3; i<pixels.length; i+=4) if(pixels[i]>15) count++;
                    return count;
                }
                return paintedPixels(.8)>paintedPixels(.08)*2;
            })()")=="true");
            using(var capture=File.Create(Path.Combine(folder,"waveform.png")))
                await w.SceneWeb.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await Eval("sceneStyle.value='orbit'; selectScene(); showLyricTrack('', 'Lyrics without timing', 'A plain lyric');");
            Check("Plain lyrics remain visible without an old Orbit path",await Wait(
                "!byId('lyricPlain').hidden && getComputedStyle(byId('director')).display==='none'",3000));
        }

        private static async Task CheckSharedDisplay(string folder)
        {
            await Eval(@"showSidebar(true); window.displayTestTime=7.3;
                active=true; lyricsMode=true;
                player={getCurrentTime:()=>window.displayTestTime};
                sceneStyle.value='constellation'; scenePalette.value='ember'; sceneMotion='wild';
                lighting.playing=true;
                showLyricTrack('[00:06.00]<00:06.00>Lights <00:07.00>across <00:08.00>the silent sky\n[00:11.00]A second line shines');
                syncLyricView();
                host.postMessage('windowed');
                byId('openEffects').click();
                byId('fxDock').querySelector('[data-kind=particle]').click();
                byId('fxMusic').click();
                showSidebar(true);
                byId('ambientDisplayButton').click();");
            Check("Lyrics Display opens the shared renderer", await WaitForDisplay(
                "location.pathname==='/display' && typeof drawGalaxy==='function' && !lyricStage.hidden && sceneMotion==='wild'", 12000));
            string nodes = "JSON.stringify(Array.from(constellationWords.children,node=>[node.textContent,node.style.left,node.style.top]))";
            string expected = await Eval(nodes);
            var display = w.SceneWeb.CoreWebView2;
            Check("Both windows arrange the same lyric words at the same constellation positions",
                expected != "\"[]\"" && await display.ExecuteScriptAsync(nodes) == expected);
            Check("Display shows the selected colors without player controls", await WaitForDisplay(
                "scenePalette.value==='ember' && getComputedStyle(form).display==='none' && getComputedStyle(document.querySelector('.lyric-tools')).display==='none' && constellation.clientWidth>0", 3500));
            Check("The same active timed word is shown", await WaitForDisplay(
                "constellationWords.querySelector('.map-active .map-word')?.textContent==='across'", 3500));
            string fillsDisplay = @"(() => {
                const bounds=lyricStage.getBoundingClientRect(), container=document.querySelector('.scene').getBoundingClientRect();
                return !document.body.classList.contains('panel') && bounds.width > innerWidth - 40 &&
                    Math.abs(bounds.left-container.left)<1 && Math.abs(bounds.right-container.right)<1;
            })()";
            var companion = Window.GetWindow(w.SceneWeb);
            var hwnd = new WindowInteropHelper(companion).Handle;
            var main = System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(w).Handle);
            var other = Array.Find(System.Windows.Forms.Screen.AllScreens, screen => screen.DeviceName != main.DeviceName);
            var bounds=(other ?? main).Bounds;
            NativeRect full;
            Check("Clicking Lyrics Display opens borderless fullscreen on the expected monitor",
                companion.WindowStyle==WindowStyle.None && GetWindowRect(hwnd,out full) &&
                full.Left==bounds.Left && full.Top==bounds.Top && full.Right==bounds.Right && full.Bottom==bounds.Bottom);
            Check("Lyrics Display fills the width while the main Lighting panel is open",
                await Eval("!sidebar.hidden")=="true" && await WaitForDisplay(fillsDisplay,5000));
            Check("The fullscreen display renders the selected background behind the lyrics",await WaitForDisplay(
                "!byId('fxWorld').hidden && byId('fxWorld').dataset.fx==='particle' && byId('fxCanvas').width>0 && " +
                "byId('fxCanvas').getContext('2d').getImageData(0,0,byId('fxCanvas').width,byId('fxCanvas').height).data.some((a,i)=>i%4===3 && a>0)",3500));
            await Eval(@"byId('openEffects').click(); byId('fxDock').querySelector('[data-kind=rain]').click();
                byId('fxColors').children[3].click(); byId('fxMusic').click();");
            Check("Changing the preset and color updates the open display",await WaitForDisplay(
                "byId('fxWorld').dataset.fx==='rain' && byId('fxWorld').style.filter.includes('-60deg')",3500));
            using(var capture=File.Create(Path.Combine(folder,"lyrics-display.png")))
                await display.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,capture);
            await Eval("byId('openEffects').click(); byId('fxClear').click();");
            Check("Clearing the effect restores the original lyrics scene",await WaitForDisplay(
                "byId('fxWorld').hidden && getComputedStyle(stage).display!=='none'",3500));
            await Eval("byId('openEffects').click(); byId('fxDock').querySelector('[data-kind=ring]').click(); byId('fxMusic').click();");
            await Eval("choosePlayerView('video'); window.displayTestTime=11.5; previewLyricSeek(11.5);");
            Check("Display stays in sync when the main player switches to Video", await WaitForDisplay(
                "!lyricStage.hidden && byId('lyricCurrent').textContent==='A second line shines' && byId('fxWorld').dataset.fx==='ring'",4000));
            await display.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));");
            Check("One Escape closes the fullscreen display and leaves playback running",await Wait(
                "!displayOpen && lighting.playing && active && !byId('fxWorld').hidden && byId('ambientDisplayButton').getAttribute('aria-pressed')==='false'",3500)
                && !w.HasSceneDisplay && !companion.IsVisible);
        }

        private static async Task CheckLocalTranscript()
        {
            await Eval(@"if(heartbeatToggle.checked)heartbeatToggle.click();
                localStorage.removeItem('localTranscripts:v1');
                const nativeFetch=window.fetch.bind(window);
                window.transcriptSteps=[];
                window.fetch=async (url,options)=>{
                    const response=await nativeFetch(url,options);
                    if (url.includes('/catalog/transcription') || url.includes('/catalog/alignment-audio'))
                        window.transcriptSteps.push((options?.method || 'GET')+' '+url.split('?')[0]+' '+response.status);
                    return response;
                };
                // Simulate unavailable published timings while exercising the real audio and local model.
                findAutomaticLyrics=async()=>null; findAlignedVideoLyrics=async()=>null;
                requestLyricCatalog=async()=>null;
                input.value='https://youtu.be/NUo8CKI34o4'; input.dispatchEvent(new Event('paste'));");
            await Wait("lyricTrack.length>=2 || lyricMessage.textContent.startsWith('No synced') || lyricMessage.textContent.includes('service unavailable')",325000);
            log.WriteLine("Transcription requests: "+await Eval("window.transcriptSteps"));
            bool loaded=await Wait("lyricTrack.length>=2 && !lyricStage.hidden && byId('lyricSource').textContent==='Automatic transcript' && !byId('lyricSource').hidden",1000);
            log.WriteLine("Local transcript: "+await Eval("({status:lyricMessage.textContent,lines:lyricTrack.filter(cue=>cue.text).length,duration:player?.getDuration?.()})"));
            Check("With published sources unavailable, the real audio generates visible timed lyrics",loaded);
            Check("Generated timing is cached locally",await Eval("!!cachedTranscript('NUo8CKI34o4',141)?.value.transcribed")=="true");
            Check("Generated lyrics follow the song position",await Eval(@"(()=>{
                const point=lyricTrack.find(cue=>cue.text && cue.time>5);
                if(!point) return false;
                previewLyricSeek(point.time+.01);
                return byId('lyricCurrent').textContent===point.text;
            })()")=="true");
        }

        private static async Task CheckShortVideo()
        {
            await Eval(@"if(heartbeatToggle.checked)heartbeatToggle.click();
                input.value='https://youtu.be/NUo8CKI34o4'; input.dispatchEvent(new Event('paste'));");
            bool synced=await Wait("currentVideo?.id==='NUo8CKI34o4' && lyricTrack.length>=10 && !lyricStage.hidden && Array.isArray(lyricAlignment)",95000);
            log.WriteLine("Short video result: "+await Eval("({id:currentVideo?.id,seconds:player?.getDuration?.(),status:lyricMessage.textContent,cues:lyricTrack.length,map:lyricAlignment})"));
            Check("Pasting the short promo finds audio-matched lyrics",synced);
            foreach(var point in new[]{.25,.75}) {
                string fraction=point.ToString(System.Globalization.CultureInfo.InvariantCulture);
                Check("The promo selects its timed line when seeking",await Eval(@"(() => {
                    const eligible=lyricAlignment.filter(s=>s.until-s.time>8);
                    const s=eligible[Math.floor(eligible.length*"+fraction+@")];
                    const t=s.time+(s.until-s.time)*"+fraction+@";
                    previewLyricSeek(t);
                    return !lyricLines.hidden && shownLine===indexAt(lyricTrack,lyricPlaybackPosition(t)) && byId('lyricCurrent').textContent.trim().length>0;
                })()")=="true");
            }
        }

        private static async Task CheckGlobalAudioSync()
        {
            await Eval(@"window.globalSync='pending';
                (async () => {
                    const signal = new AbortController().signal;
                    const id='hoNb6HuNmU0';
                    delete knownLyricEdits[id];
                    localStorage.removeItem(alignmentCacheKey);
                    const record=await requestLyricCatalog('/lyrics/record/12634206',signal);
                    const lyrics=lyricsForRecord(record,271);
                    const match=await alignPlaybackLyrics({id,seconds:239},{id:'ugcfBQ_AUYg',seconds:271},lyrics,signal);
                    window.globalSync=match?.alignment || 'no map returned';
                })().catch(error=>window.globalSync=String(error));");
            bool complete=await Wait("window.globalSync!=='pending'",46000);
            log.WriteLine("Measured audio segments: "+await Eval("window.globalSync"));
            Check("The generic matcher derives real timing without a hardcoded video entry",complete && await Eval("Array.isArray(window.globalSync) && !knownLyricEdits.hoNb6HuNmU0")=="true");
            Check("The generated map keeps both sides of the edit aligned",await Eval(@"[[30,30.38],[117,134.65],[210,227.65]].every(([video,reference])=>{
                const segment=window.globalSync.find(part=>part.time<=video && video<part.until);
                return segment && Math.abs(segment.reference+(video-segment.time)*segment.rate-reference)<.18;
            })")=="true");
            Check("The timing map is saved for repeat playback",await Eval(@"validTimingMap(storedJson(alignmentCacheKey,{})['hoNb6HuNmU0~ugcfBQ_AUYg']?.map,239)")=="true");
            await Eval(@"window.discoveredSync='pending';
                (async () => {
                    const id='TmRgK-pXH9c';
                    delete knownLyricEdits[id];
                    const original=findAutomaticLyrics;
                    // Simulate the exact upload having no timing while leaving real reference lookup enabled.
                    findAutomaticLyrics=(key,...args)=>key===id?Promise.resolve(null):original(key,...args);
                    try {
                        const hints=[{title:'Humnava Mere',artist:'Jubin Nautiyal'}];
                        const title='Official Video: Humnava Mere Song | Jubin Nautiyal | T-Series';
                        const result=await findVideoLyrics(id,hints,title,407,new AbortController().signal);
                        window.discoveredSync=result?.alignment || 'no map returned';
                    } finally {
                        findAutomaticLyrics=original;
                    }
                })().catch(error=>window.discoveredSync=String(error));");
            bool discovered=await Wait("window.discoveredSync!=='pending'",58000);
            log.WriteLine("Automatically discovered Humnava Mere segments: "+await Eval("window.discoveredSync"));
            Check("A second edited upload discovers a reference recording automatically",discovered &&
                await Eval(@"[[75,63.38],[300,288.38]].every(([video,reference])=>{
                    const segment=Array.isArray(window.discoveredSync) && window.discoveredSync.find(part=>part.time<=video && video<part.until);
                    return segment && Math.abs(segment.reference+(video-segment.time)*segment.rate-reference)<.20;
                })")=="true");
        }

        private static async Task CheckKhairiyat()
        {
            await Eval("if(heartbeatToggle.checked)heartbeatToggle.click(); choosePlayerView('video'); input.value='https://youtu.be/hoNb6HuNmU0'; form.requestSubmit();");
            bool ready=await Wait("currentVideo?.id==='hoNb6HuNmU0' && !lyricStage.hidden && lyricTrack.length>20 && lyricAlignment?.length===3 && byId('lyricPlain').hidden",34000);
            log.WriteLine("Link lookup: "+await Eval("({id:currentVideo?.id, count:lyricTrack.length, time:player?.getCurrentTime?.(), message:lyricMessage.textContent})"));
            Check("The pasted Khairiyat video opens animated lyrics for that exact upload",ready);
            await Eval("sceneStyle.value='constellation'; selectScene();");
            Check("The opening, edited section, and late verse select their measured lyric cues",await Eval(@"[[24,24.38,23.29],[117,134.65,133.50],[210,227.65,225.85]].every(([video, mapped, cue])=>{
                previewLyricSeek(video);
                return Math.abs(lyricPlaybackPosition(video)-mapped)<.025 &&
                    Math.abs(lyricTrack[shownLine]?.time-cue)<.025 && byId('lyricCurrent').textContent.length>0 &&
                    !constellationWords.hidden && constellationWords.childElementCount>0;
            })")=="true");
            await Eval("previewLyricSeek(234);");
            Check("The closing sequence does not repeat the final lyric or show an untimed block",await Eval("!byId('lyricCurrent').textContent.trim() && byId('lyricPlain').hidden")=="true");
            await Eval("byId('back').click(); input.value='Khairiyat Arijit Singh'; form.requestSubmit();");
            bool named=await Wait("active && /khairiyat/i.test(byId('title').textContent) && lyricTrack.length>20 && !lyricStage.hidden && byId('lyricPlain').hidden",45000);
            log.WriteLine("Song-name lookup: "+await Eval("({id:currentVideo?.id, count:lyricTrack.length, title:byId('title').textContent, note:note.textContent})"));
            Check("Searching by song name chooses a recording with synced lyrics",named);
        }

        private static async Task CheckMusicSearch()
        {
            await Eval(@"window.automaticFallback = false;
                const first = {id:'missing',lookupTitle:'Humnava Mere',lookupArtist:'Jubin Nautiyal',seconds:329};
                const second = {...first,id:'matched'};
                const signal = new AbortController().signal;
                Promise.all([
                  firstTrackWithLyrics([first,second],signal,async id=>id==='matched'?{source:'[00:00.00]verified'}:{plain:'untimed'}),
                  firstTrackWithLyrics([first],signal,async()=>null)
                ]).then(([choice,none])=>window.automaticFallback=choice?.track===second && none===null);");
            Check("Search skips a version without lyrics and selects a later verified match",await Wait("window.automaticFallback",3500));
            await Eval("if(heartbeatToggle.checked)heartbeatToggle.click(); choosePlayerView('video'); input.value='Humnava Mere'; form.requestSubmit();");
            bool played = await Wait("player?.getPlayerState?.()===1 && player.getDuration()>=322 && player.getDuration()<=335 && /humnava mere/i.test(byId('title').textContent) && lyricTrack.length>25 && !lyricStage.hidden",36000);
            log.WriteLine("Automatic selection: "+await Eval("({status:note.textContent,track:currentVideo?.id,seconds:player?.getDuration?.(),lines:lyricTrack.length})"));
            Check("Typing just the song name starts a matching song-length recording with visible lyrics",played);
            await Eval("seek.value=50; seek.dispatchEvent(new Event('change'));");
            Check("The 5:29 song's lyrics follow the playback seek",await Wait("player.getCurrentTime()>=49 && shownLine===indexAt(lyricTrack,lyricPlaybackPosition(player.getCurrentTime())) && byId('lyricCurrent').textContent.length>0",6500));
            await Eval("byId('back').click();");
            Check("Closing the player returns to the search box",await Wait("!active && !form.hidden && document.activeElement===input",2500));
            await Eval("input.value='Humnava Mere Jubin Nautiyal official video'; form.requestSubmit();");
            Check("The 6:47 video plays with edit-specific synced lyrics", await Wait("player?.getPlayerState?.()===1 && currentVideo?.id==='TmRgK-pXH9c' && lyricTrack.length>25 && lyricAlignment?.length===4",24000));
            await Eval("seek.value=75; seek.dispatchEvent(new Event('change'));");
            Check("The music video seek uses the measured timing shift",await Wait("player.getCurrentTime()>=74 && Math.abs(lyricPlaybackPosition(75)-63.38)<.02 && shownLine===indexAt(lyricTrack,lyricPlaybackPosition(player.getCurrentTime())) && byId('lyricCurrent').textContent.length>0",6500));
            await Eval("seek.value=379; seek.dispatchEvent(new Event('change'));");
            Check("Humnava Mere's late reprise uses its own timing",await Wait("player.getCurrentTime()>=378 && Math.abs(lyricPlaybackPosition(379)-108.62)<.02 && shownLine===indexAt(lyricTrack,lyricPlaybackPosition(player.getCurrentTime()))",6500));
            await Eval("byId('back').click();");
            await Eval(@"window.alternateStatus='loading';
                findAlternateLyrics({title:'Humnava Mere',artist:'Jubin Nautiyal'},329,path=>requestLyricCatalog(path))
                  .then(result=>window.alternateStatus=parseLrc(result?.source||'').length>25?'matched':result?.plain?'plain':'missing')
                  .catch(()=>window.alternateStatus='error');");
            bool alternate = await Wait("window.alternateStatus!=='loading'",18000);
            log.WriteLine("Alternate provider status: "+await Eval("window.alternateStatus"));
            Check("The alternate catalog can return timed lyrics for the song recording",alternate && await Eval("window.alternateStatus==='matched'")=="true");
            Check("Published video captions retain their start and end times", await Eval(@"(() => {
                const sample = captionLyrics({events:[{tStartMs:2000,dDurationMs:1400,segs:[{utf8:'First'}]},
                  {tStartMs:4000,dDurationMs:1200,segs:[{utf8:'Second'}]},{tStartMs:6000,segs:[{utf8:'Third'}]}]});
                return sample.caption && parseLrc(sample.source).map(line=>line.time).join(',')==='2,3.4,4,5.2,6';
            })()")=="true");
        }

        private static async Task CheckReferenceScene(string folder)
        {
            await Eval("input.value='Tum Hi Ho'; form.requestSubmit();");
            Check("Tum Hi Ho opens automatically with its lyrics", await Wait("player?.getPlayerState?.()===1 && !lyricStage.hidden && lyricTrack.length>10 && /tum hi ho/i.test(byId('title').textContent) && /arijit singh/i.test(byId('artist').textContent)",36000));
            await Eval("seek.value=20;seek.dispatchEvent(new Event('change'));sceneStyle.value='constellation';selectScene();");
            Check("Tum Hi Ho spreads the current line across the constellation",await Wait(@"player.getCurrentTime()>=19 && !constellationWords.hidden && constellationWords.children.length>=3 &&
                new Set(Array.from(constellationWords.children,node=>Math.round(node.querySelector('.map-point').getBoundingClientRect().left))).size>=3 &&
                Array.from(constellationWords.querySelectorAll('.map-word'), word=>word.textContent).join(' ')===byId('lyricCurrent').textContent.trim().replace(/\s+/g,' ')",7000));
            await Task.Delay(600);
            using(var file=File.Create(Path.Combine(folder,"tum-hi-ho-constellation.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
            await Eval("byId('back').click();");
        }

        private static async Task CheckAutomaticLyrics()
        {
            await Eval("if(heartbeatToggle.checked)heartbeatToggle.click(); explicitPlayerView=null; input.value='https://youtu.be/VdyBtGaspss'; input.dispatchEvent(new Event('paste'));");
            bool edit = await Wait("currentVideo?.id==='VdyBtGaspss' && lyricTrack.length>12 && lyricAlignment?.length>0 && !lyricStage.hidden",26000);
            log.WriteLine("Edited video lookup: "+await Eval("({video:currentVideo?.id,seconds:player?.getDuration?.(),lines:lyricTrack.length,status:lyricMessage.textContent,segments:lyricAlignment?.length,plain:!byId('lyricPlain').hidden})"));
            Check("The 4:01 Chahun Main Ya Naa video gets synced lyrics automatically", edit);
            Check("The lyrics view needs no file picker",await Eval("!lyricStage.querySelector('input[type=file]')")=="true");
            Check("Seeking across the 4:01 edit follows the calibrated lyric lines",await Eval(@"[[33.5,42.80],[58,59.36],[145,141],[209.5,285.03],[226.75,297.44]].every(([videoTime,songTime])=>{
                previewLyricSeek(videoTime);
                const line=indexAt(lyricTrack,songTime);
                return Math.abs(lyricPlaybackPosition(videoTime)-songTime)<.16 && shownLine===line && !!lyricTrack[line]?.text && !lyricLines.hidden;
            })")=="true");
            await Eval("previewLyricSeek(200);");
            Check("Unmatched sections do not display untimed lyrics",await Eval("lyricLines.hidden && byId('lyricPlain').hidden && !lyricMessage.hidden")=="true");
            await Eval("input.value='https://youtu.be/dQw4w9WgXcQ'; startVideo(parseLink(input.value));");
            Check("A regular video also loads timed lyrics via title and duration",await Wait("currentVideo?.id==='dQw4w9WgXcQ' && lyricTrack.length>12 && !lyricAlignment && !lyricStage.hidden",26000));
            Check("The lyric render matches the new video after switching",await Wait("byId('title').textContent.toLowerCase().includes('never gonna give you up')",3000));
            await Eval("startVideo(parseLink('https://youtu.be/xvT1jH8B9AM?t=72'));");
            Check("The official Kalyani video gets synced lyrics automatically", await Wait("currentVideo?.id==='xvT1jH8B9AM' && lyricAlignment?.length===5 && lyricTrack.length>=75 && !lyricStage.hidden",26000));
            Check("The Kalyani timestamp link starts around 1:12",await Wait("player.getPlayerState()===1 && player.getCurrentTime()>=71 && player.getCurrentTime()<90",10000));
            await Eval("player.pauseVideo(); previewLyricSeek(72); if(starsEnabled.checked) starsEnabled.click(); sceneStyle.value='constellation';selectScene();");
            Check("Constellation remains visibly drawn at 1:12 with twinkles disabled",await Wait("!constellation.hidden && stars.hidden && byId('lyricCurrent').textContent.length>0 && constellation.getContext('2d').getImageData(0,0,constellation.width,constellation.height).data.some((v,i)=>i%4===3 && v>160)",3500));
            await Eval("starsEnabled.click(); sceneStyle.value='kinetic'; selectScene();");
            Check("Switching to Kinetic animates the current automatic lyric",await Eval("lyricStage.dataset.style==='kinetic' && (reduceStars.matches || !wordPop.hidden)")=="true");
            Check("Kalyani lyrics follow all four matched sections",await Eval(@"[[28,16.05],[157,142.33],[174,169.12],[250,230.05]].every(([videoTime,songTime]) => {
                previewLyricSeek(videoTime);
                const line=indexAt(lyricTrack,songTime);
                return Math.abs(lyricPlaybackPosition(videoTime)-songTime)<.08 && shownLine===line && byId('lyricCurrent').textContent===lyricTrack[line]?.text && !lyricLines.hidden;
            })")=="true");
            Check("The generic matcher recognizes artists credited beside record-label uploads", await Eval(@"(() => {
                const hint=videoTitleParts('KALYANI (with Shreya Ghoshal) OFFICIAL MUSIC VIDEO | ARJN | KDS', 'MONEY VERSE RECORDS')[0];
                const version={trackName:'KALYANI (with Shreya Ghoshal) - Remix',artistName:'ARJN',syncedLyrics:'[00:08.00]test'};
                return candidateScore({...version,duration:269},hint,288)>candidateScore({...version,duration:143},hint,288) &&
                  candidateScore({...version,artistName:'Unrelated artist',duration:269},hint,288)===0;
            })()")=="true");
        }

        private static async Task CheckScenes(string folder)
        {
            await Eval("sceneStyle.value='kinetic'; sceneStyle.dispatchEvent(new Event('change')); previewLyricSeek(18.15); previewLyricSeek(19);");
            Check("Kinetic scene changes the active word animation and uses its own palette",await Eval("lyricStage.dataset.style==='kinetic' && lighting.colors()[3]==='#f3d6a2' && (reduceStars.matches || !wordPop.hidden && popMain.getAnimations().length>0) && picture.querySelector('iframe')===firstFrame")=="true");
            await Eval("sceneStyle.value='constellation'; sceneStyle.dispatchEvent(new Event('change')); previewLyricSeek(19);");
            Check("Constellation draws connected stars",await Wait("!constellation.hidden && constellation.getContext('2d').getImageData(0,0,constellation.width,constellation.height).data.some((v,i)=>i%4===3 && v>30)",2400));
            Check("Constellation maps the lyric words, including the active timed phrase",await Eval(@"!constellationWords.hidden &&
                constellationWords.querySelectorAll('.map-node').length>=4 &&
                constellationWords.querySelector('.map-active .map-word')?.textContent==='the' &&
                getComputedStyle(lyricLines).clipPath!=='none'")=="true");
            await Eval("byId('ambientDisplayButton').click();");
            Check("Companion window receives the constellation's mapped words",await Wait("displayOpen && JSON.parse(lastDisplayFrame).MapWords.length>=4 && JSON.parse(lastDisplayFrame).MapActive>=0",3500) && w.HasSceneDisplay);
            await Eval("byId('ambientDisplayButton').click();");
            Check("Constellation companion closes",await Wait("!displayOpen",3000) && !w.HasSceneDisplay);
            using(var file=File.Create(Path.Combine(folder,"aurora-constellation-check.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
            await Eval("sceneStyle.value='artwork'; sceneStyle.dispatchEvent(new Event('change'));");
            Check("Artwork loads and drives the colors of the stage and edge lighting",await Wait("!artwork.hidden && artwork.naturalWidth>0 && artworkColors?.length===4 && lighting.sceneColors===artworkColors",11500));
            Check("Artwork has its own slow background motion",await Eval("reduceStars.matches || artwork.getAnimations().some(animation=>animation.effect.getKeyframes().some(frame=>frame.transform?.startsWith('scale(')))")=="true");
            using(var file=File.Create(Path.Combine(folder,"aurora-artwork-check.png")))
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
            await Eval("sceneStyle.value='chat'; sceneStyle.dispatchEvent(new Event('change')); previewLyricSeek(19);");
            Check("Chat scene styles synced text as messages",await Eval("lyricStage.dataset.style==='chat' && getComputedStyle(lyricLines).display==='grid' && byId('lyricCurrent').textContent.includes('morning')")=="true");
            await Eval("sceneStyle.value='ambient'; sceneStyle.dispatchEvent(new Event('change')); byId('sceneClockButton').click(); byId('ambientDisplayButton').click();");
            Check("Ambient clock and separate synced lyrics window open",await Wait("!clock.hidden && clock.textContent.length>3 && displayOpen && lastDisplayFrame.includes('Title')",3500) && w.HasSceneDisplay);
            Check("Ambient uses its own drifting layers",await Eval("reduceStars.matches || getComputedStyle(lyricStage,'::before').animationName==='ambient-drift'")=="true");
            log.WriteLine("Monitors in this test environment: "+System.Windows.Forms.Screen.AllScreens.Length);
            await Eval("byId('videoMode').click(); previewLyricSeek(19);");
            Check("Standalone display follows lyrics while the main app shows video",await Wait("lyricStage.hidden && JSON.parse(lastDisplayFrame).Current.includes('morning')",1500) && w.HasSceneDisplay);
            await Eval("byId('lyricsMode').click(); byId('ambientDisplayButton').click();");
            Check("The companion lyrics window closes",await Wait("!displayOpen",3500) && !w.HasSceneDisplay);
            await Eval("showAmbientControls();");
            bool quiet = await Wait("document.body.classList.contains('ambient-quiet')",6000);
            log.WriteLine("Ambient state: "+await Eval("({scene:sceneStyle.value, lyrics:!lyricStage.hidden, lighting:!sidebar.hidden, queue:!library.hidden, quiet:document.body.classList.contains('ambient-quiet')})"));
            Check("Ambient controls auto-hide",quiet);
            await Eval("document.dispatchEvent(new Event('pointermove')); sceneStyle.value='constellation'; sceneStyle.dispatchEvent(new Event('change')); scenePalette.value='violet'; scenePalette.dispatchEvent(new Event('change'));");
            Check("Scene and palette are saved against the current video",await Eval("!document.body.classList.contains('ambient-quiet') && JSON.parse(load('trackScenes'))[currentVideo.id].style==='constellation' && JSON.parse(load('trackScenes'))[currentVideo.id].palette==='violet'")=="true");
        }

        private static async Task CheckQueueSearch()
        {
            await Eval(@"window.originalQueueFetch=window.fetch;
                window.queueCatalogCalls=[];
                window.fetch=(url,options) => {
                    if (!url.startsWith('/catalog/search?')) return originalQueueFetch(url,options);
                    const params=new URLSearchParams(url.split('?')[1]);
                    queueCatalogCalls.push(Object.fromEntries(params));
                    const row=(videoId,title,artist) => ({musicResponsiveListItemRenderer:{
                        playlistItemData:{videoId},flexColumns:[title,artist].map(simpleText=>({
                            musicResponsiveListItemFlexColumnRenderer:{text:{simpleText,runs:[{text:simpleText}]}}
                        }))
                    }});
                    const contents=params.get('q')==='Morning Lights'
                        ? ['fixture0001','fixture0002'].map((id,i)=>row(id,'Morning Lights',['First Artist','Second Artist'][i]))
                        : [];
                    return Promise.resolve(new Response(JSON.stringify({contents:{tabbedSearchResultsRenderer:{tabs:[
                        {tabRenderer:{content:{sectionListRenderer:{contents:[{musicShelfRenderer:{contents}}]}}}}
                    ]}}})));
                };
                queueInput.value='Morning Lights';
                queueInput.dispatchEvent(new Event('input'));
                byId('queueForm').requestSubmit();");
            Check("Queue searches by song name and distinguishes matching artists",await Wait(
                "queueSearchResults.children.length===2 && queueSearchResults.textContent.includes('Second Artist') && queue.length===0",3500));
            await Eval("queueSearchResults.children[1].querySelector('button').click();");
            Check("Choosing a search result puts that track in Up Next",await Wait(
                "queue.length===1 && queue[0].id==='fixture0002' && byId('queueCount').textContent==='1' && JSON.parse(load('upNext'))[0].lookupArtist==='Second Artist'",3000));
            await Eval(@"queueInput.value='https://youtu.be/fixture0003?t=18';
                queueInput.dispatchEvent(new Event('input'));
                byId('queueForm').requestSubmit();");
            Check("A pasted link still queues directly with its start time",await Wait(
                "queue.length===2 && queue[1].start===18 && queueCatalogCalls.length===1 && queueSearchResults.hidden && queueSubmit.textContent==='Search'",3000));
            await Eval(@"queueInput.value='Missing track';
                queueInput.dispatchEvent(new Event('input'));
                byId('queueForm').requestSubmit();");
            Check("An empty song search tries videos and reports no matches",await Wait(
                "queueSearchResults.hidden && queueMessage.textContent.startsWith('No songs found') && queueCatalogCalls.at(-1).kind==='video'",3500));
            await Eval(@"window.fetch=originalQueueFetch;
                queue.length=0; storeQueue(); queueInput.value='';
                queueInput.dispatchEvent(new Event('input'));");
        }

        private static async Task CheckQueue()
        {
            await Eval(@"byId('libraryButton').click();
                for(const seconds of [46,82]) {
                  byId('queueLink').value='https://youtu.be/M7lc1UVf-VE?t='+seconds;
                  byId('queueForm').requestSubmit();
                }");
            Check("Queue saves two entries and lists recent playback",await Eval("!library.hidden && queue.length===2 && JSON.parse(load('upNext')).length===2 && recent[0]?.title.length>0")=="true");
            SendMediaKey(11);
            Check("Windows Next opens the queued link at its timestamp",await Wait("currentVideo?.start===46 && volumeReady && player.getPlayerState()===1 && player.getCurrentTime()>45",16000));
            SendMediaKey(12);
            Check("Windows Previous restores lyrics and scene choices",await Wait("currentVideo?.start===0 && volumeReady && player.getPlayerState()===1 && lyricTrack.length===3 && queue[0]?.start===46 && sceneStyle.value==='constellation' && scenePalette.value==='violet'",16000));
            await Eval("player.seekTo(player.getDuration()-.75,true);");
            Check("Video ending advances the queue automatically",await Wait("currentVideo?.start===46 && queue[0]?.start===82 && volumeReady && player.getPlayerState()===1",18000));
            await Eval("byId('closeLibrary').click();byId('settingsHome').click()");
        }

        private static async Task<int> ReadEdgeLight()
        {
            using (var stream = new MemoryStream())
            {
                await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                stream.Position = 0;
                using (var image = new System.Drawing.Bitmap(stream))
                {
                    int brightest = 0;
                    for (int i = 1; i < 20; i++)
                    {
                        int x = image.Width * i / 20, y = image.Height * i / 20;
                        for (int inset = 1; inset <= 4; inset++)
                        {
                            brightest = Math.Max(brightest, image.GetPixel(x, inset).R);
                            brightest = Math.Max(brightest, image.GetPixel(x, image.Height - 1 - inset).R);
                            brightest = Math.Max(brightest, image.GetPixel(inset, y).R);
                            brightest = Math.Max(brightest, image.GetPixel(image.Width - 1 - inset, y).R);
                        }
                    }
                    return brightest;
                }
            }
        }

        private static async Task CheckHeartbeatLighting()
        {
            Check("Lighting and Heartbeat are on at startup",await Wait(
                "!sidebar.hidden && !form.hidden && byId('settingsHome').getAttribute('aria-expanded')==='true' && heartbeatToggle.checked && lighting.heartbeat?.hits.length===2",5000) && w.HeartbeatPlaying);
            await CheckIdleHeartbeat();
            await Eval(@"showSidebar(false);
                lighting.preview=false; byId('preview').checked=false;
                prefs.enabled=true; prefs.palette='single'; prefs.first='#ff2525';
                prefs.motion='music'; prefs.thickness=43; prefs.brightness=100;
                if (!heartbeatToggle.checked) heartbeatToggle.click();
                heartbeatVolume.value=100; heartbeatVolume.dispatchEvent(new Event('change'));");
            Check("The idle audio loop reports its phase with Preview off",await Wait(
                "lighting.heartbeat?.period===.8 && lighting.heartbeat.hits.length===2 && !lighting.preview && !lighting.playing",5000) && w.HeartbeatPlaying);
            await Task.Delay(800);
            int highest=0, lowest=255;
            for (int i=0;i<26;i++)
            {
                int brightness=await ReadEdgeLight();
                highest=Math.Max(highest,brightness);
                lowest=Math.Min(lowest,brightness);
                await Task.Delay(30);
            }
            log.WriteLine("Rendered idle edge range: "+lowest+" to "+highest);
            Check("The rendered edge visibly pulses with the idle heartbeat",highest > lowest + 16);
            await Eval("heartbeatVolume.value=0; heartbeatVolume.dispatchEvent(new Event('change'));");
            Check("Zero heartbeat volume clears the light trigger",await Wait("lighting.heartbeat===null",3500) && !w.HeartbeatPlaying);
            await Task.Delay(1800);
            Check("Without heartbeat or Preview the edge goes dark",await ReadEdgeLight()<Math.Max(16,highest/5));
            await Eval("heartbeatVolume.value=100; heartbeatVolume.dispatchEvent(new Event('change'));");
            Check("Raising heartbeat volume restarts the pulse",await Wait("lighting.heartbeat!==null",3000) && w.HeartbeatPlaying);
            await Eval("heartbeatToggle.click();");
            Check("Switching heartbeat off clears the pulse",await Wait("lighting.heartbeat===null",3000) && !w.HeartbeatPlaying);
            await Eval("idleBeatStyle.value='soft-pulse'; idleBeatStyle.dispatchEvent(new Event('change'));");
            Check("Changing the idle pattern leaves an explicitly silenced beat off",!w.HeartbeatPlaying);
            await Eval("heartbeatToggle.click();");
            Check("Soft Pulse plays and publishes its six scheduled hits",await Wait(
                "lighting.heartbeat?.hits.length===6",3500) && w.HeartbeatPlaying);
            foreach (var choice in new[]{new { Name="lo-fi", Hits=10 },new { Name="night-drive", Hits=11 },new { Name="drift", Hits=7 }})
            {
                await Eval("idleBeatStyle.value='"+choice.Name+"'; idleBeatStyle.dispatchEvent(new Event('change'));");
                Check(choice.Name+" starts while idle and reports its rhythm",await Wait(
                    "lighting.heartbeat?.hits.length==="+choice.Hits,3500) && w.HeartbeatPlaying);
            }
            await Eval("location.reload();");
            Check("The chosen idle beat persists after reload",await Wait(
                "idleBeatStyle.value==='drift' && lighting.heartbeat?.hits.length===7",5000) && w.HeartbeatPlaying);
            await Eval(@"idleBeatStyle.value='heartbeat'; idleBeatStyle.dispatchEvent(new Event('change'));
                window.idleEffectSignal=0;
                host.addEventListener('message',e=>{
                    if (e.data?.waveform && e.data.studioAudio?.[0] > .0015) idleEffectSignal++;
                });
                byId('openEffects').click(); byId('fxDock').firstElementChild.click();");
            Check("Effects keeps the heartbeat playing and receives its waveform",await Wait(
                "!byId('effects').hidden && lighting.heartbeat?.hits.length===2 && idleEffectSignal>2",5000) && w.HeartbeatPlaying);
            Check("Auto Sync pulses with the idle beat",await Wait(
                "parseFloat(byId('fxWorld').style.getPropertyValue('--bloom'))>11",3500));
            await Eval("byId('fxFull').click();");
            Check("The heartbeat rim stays visible in immersive Effects",await WaitGlow(()=>w.Full,3000) && await Wait(
                "getComputedStyle(byId('fxWorld'),'::after').display!=='none' && parseFloat(byId('fxWorld').style.getPropertyValue('--bloom'))>11",3500));
            await Eval("byId('fxFull').click();");
            await Eval("heartbeatToggle.click();");
            Check("The Idle beat switch still works in Effects",await Wait("lighting.heartbeat===null",3500) && !w.HeartbeatPlaying);
            await Eval(@"idleBeatStyle.value='drift'; idleBeatStyle.dispatchEvent(new Event('change'));
                heartbeatToggle.click();");
            await Eval("byId('fxMusic').click();");
            Check("Closing Effects restores the beat with the effect in the background",await Wait(
                "byId('effects').hidden && !byId('fxWorld').hidden && lighting.heartbeat?.hits.length===7",3500) && w.HeartbeatPlaying);
            await Eval("localStorage.setItem('lightingPanel','closed'); location.reload();");
            Check("A saved background effect and prior closed panel still start with Lighting and the idle beat",await Wait(
                "!sidebar.hidden && !byId('fxWorld').hidden && lighting.heartbeat?.hits.length===7",5000) && w.HeartbeatPlaying);
            Check("Lighting remains visible above the saved effect",await Wait("getComputedStyle(stage).display!=='none' && stage.clientWidth===innerWidth",3000));
            await Eval("if(!desktopSwitch.checked)desktopSwitch.click(); if(!byId('fxGlow').checked)byId('fxGlow').click();");
            w.WindowState=WindowState.Minimized;
            Check("Heartbeat drives the desktop rim when Aurora is minimized",await WaitGlow(
                ()=>w.DesktopLight.VisibleWindows>0 && w.DesktopLight.Energy>.2,3500));
            w.RestoreFromTray();
            await Eval("byId('expand').click();");
            Check("The idle player can enter fullscreen",await WaitGlow(()=>w.Full,3000) && await Wait("fullscreen && innerWidth>=screen.width-2",3000));
            await Eval(@"active=true; showPlayback(true);
                player={getCurrentTime:()=>205,getDuration:()=>206,destroy(){}};
                host.postMessage('fullscreen');
                byId('spread').value=80; byId('spread').dispatchEvent(new Event('input'));
                finishTrack();");
            Check("Ending a track preserves fullscreen and the latest lighting change",await Wait(
                "!active && !form.hidden && fullscreen && innerWidth>=screen.width-2 && prefs.spread===80 && !!lighting.heartbeat",3500) && w.Full);
            await Eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));");
            Check("Escape exits idle fullscreen",await WaitGlow(()=>!w.Full,3000));
        }

        private static async Task CheckIdleHeartbeat()
        {
            await Eval("localStorage.removeItem('idleHeartbeat');location.reload()");
            Check("Idle heartbeat is on by default", await Wait("heartbeatToggle.checked",4000) && w.HeartbeatPlaying);
            using (var microphoneFreeCapture = new AudioLoopback())
            {
                microphoneFreeCapture.TargetProcess = Process.GetCurrentProcess().Id;
                var clock = Stopwatch.StartNew();
                var levels = new System.Collections.Generic.List<double>();
                double peak = 0;
                while (clock.ElapsedMilliseconds < 3500)
                {
                    double level = microphoneFreeCapture.Connected ? microphoneFreeCapture.Activity.Level : 0;
                    peak = Math.Max(peak, level);
                    levels.Add(level);
                    await Task.Delay(15);
                }
                // Loopback includes the Windows output volume. Detect pulses relative to the measured peak.
                bool previous = false;
                int thumps = 0;
                foreach (double level in levels)
                {
                    bool audible = level > Math.Max(.0005, peak * .35);
                    if (audible && !previous) thumps++;
                    previous = audible;
                }
                log.WriteLine("Heartbeat monitor connected: "+microphoneFreeCapture.Connected+", peak: "+peak+", hits: "+thumps);
                Check("Idle heartbeat produces repeating audio", thumps >= 2);
            }
            await Eval("heartbeatToggle.click()");
            await Task.Delay(140);
            Check("Heartbeat switch silences idle output", !w.HeartbeatPlaying);
            await Eval("location.reload()");
            Check("Heartbeat preference survives reload", await Wait("!heartbeatToggle.checked",4000) && !w.HeartbeatPlaying);
            await Eval("heartbeatToggle.click()");
            await Eval("heartbeatVolume.value=0; heartbeatVolume.dispatchEvent(new Event('change'));");
            await Task.Delay(140);
            Check("Heartbeat volume zero silences the loop", !w.HeartbeatPlaying);
            await Eval("heartbeatVolume.value=100; heartbeatVolume.dispatchEvent(new Event('change'));");
        }

        private static async Task CheckCaption(string folder)
        {
            await Task.Delay(350);
            Check("Restored window has a dark caption", CaptureCaption(folder,"caption-window.png"));
            w.WindowState=WindowState.Maximized;
            await Task.Delay(450);
            Check("Maximized window has a dark caption", CaptureCaption(folder,"caption-max.png"));
            await Eval("host.postMessage('fullscreen')");
            Check("Borderless playback still opens", await Wait("innerWidth>=screen.width-2",2500) && w.Full);
            await Eval("host.postMessage('windowed')");
            await Task.Delay(450);
            Check("Dark caption returns after fullscreen", !w.Full && CaptureCaption(folder,"caption-restored.png"));
        }

        private static bool CaptureCaption(string folder, string filename)
        {
            var handle = new WindowInteropHelper(w).Handle;
            NativeRect bounds;
            if (!GetWindowRect(handle,out bounds)) return false;
            int y = Math.Max(1,((int)w.PointToScreen(new Point(0,0)).Y-bounds.Top)*2/3);
            using(var frame=new System.Drawing.Bitmap(bounds.Right-bounds.Left,bounds.Bottom-bounds.Top))
            {
                using(var graphics=System.Drawing.Graphics.FromImage(frame))
                {
                    var dc=graphics.GetHdc();
                    bool captured;
                    try { captured=PrintWindow(handle,dc,2); }
                    finally { graphics.ReleaseHdc(dc); }
                    if (!captured) return false;
                }
                using(var strip=frame.Clone(new System.Drawing.Rectangle(0,0,frame.Width,y+6),frame.PixelFormat))
                    strip.Save(Path.Combine(folder,filename),System.Drawing.Imaging.ImageFormat.Png);
                var color=frame.GetPixel(frame.Width/2,y);
                log.WriteLine(filename+" caption RGB: "+color.R+","+color.G+","+color.B);
                return color.R==9 && color.G==9 && color.B==12;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect { public int Left,Top,Right,Bottom; }
        [DllImport("user32")] private static extern bool GetWindowRect(IntPtr window,out NativeRect bounds);
        [DllImport("user32")] private static extern bool PrintWindow(IntPtr window,IntPtr dc,uint flags);
        [DllImport("user32")] private static extern IntPtr SendMessage(IntPtr window,int message,IntPtr wParam,IntPtr lParam);

        private static void CheckBeatEnvelope()
        {
            var meter = new AudioLoopback.BeatEnvelope();
            meter.Step(.12, .055, .01);
            Check("Kick registers in the first audio packet", meter.Pulse > .8);
            for (int tick=0; tick<50; ++tick) meter.Step(.12, .055, .01);
            Check("Sustained bass stops pulsing", meter.Pulse < .02);
            for (int tick=0; tick<40; ++tick) meter.Step(.015, .007, .01);
            meter.Step(.15, .008, .01);
            Check("Percussion above the bass band registers", meter.Pulse > .6);
        }

        private static async Task CheckScheduledBeats()
        {
            await Eval(@"window.syncProbe={hits:[], delay:[], renderDelay:[]};
              (async () => {
                host.postMessage('windowed');
                lighting.playing = true;
                lighting.preview = false;
                const context = new AudioContext({latencyHint:'interactive'});
                await context.resume();
                const start = context.currentTime + 1;
                for (let i = 0; i < 5; ++i) {
                  const at = start + i * .48;
                  syncProbe.hits.push(at);
                  const oscillator = context.createOscillator();
                  const volume = context.createGain();
                  oscillator.frequency.value = 85;
                  volume.gain.setValueAtTime(.12, at);
                  volume.gain.exponentialRampToValueAtTime(.001, at + .075);
                  oscillator.connect(volume).connect(context.destination);
                  oscillator.start(at);
                  oscillator.stop(at + .085);
                }
                const canvas = document.querySelector('canvas');
                const gl = canvas.getContext('webgl');
                const uniform = gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM), 'energy');
                const detectFrame = () => {
                  if (syncProbe.done || !syncProbe.hits.length) return;
                  const energy = gl.getUniform(gl.getParameter(gl.CURRENT_PROGRAM), uniform);
                  if (energy >= .30) {
                    const timestamp = context.getOutputTimestamp();
                    const output = timestamp.contextTime + (performance.now() - timestamp.performanceTime)/1000;
                    const next=syncProbe.hits.findIndex(at=>output-at>=-.06 && output-at<.24);
                    if (next>=0) {
                      const [at]=syncProbe.hits.splice(next,1);
                      syncProbe.delay.push(Math.round((output-at)*1000));
                      syncProbe.renderDelay.push(Math.round((context.currentTime-at)*1000));
                    }
                  }
                  requestAnimationFrame(detectFrame);
                };
                requestAnimationFrame(detectFrame);
                setTimeout(() => {
                  context.close();
                  host.postMessage('home');
                  lighting.playing = false;
                  lighting.preview = true;
                  lighting.level = 0;
                  syncProbe.done = true;
                }, 4450);
              })();");
            Check("Scheduled audio sync check completed", await Wait("syncProbe.done", 8500));
            log.WriteLine("Visible beat after browser-estimated audio output (ms): " + await Eval("syncProbe.delay"));
            log.WriteLine("Visible beat after scheduled render time (ms): " + await Eval("syncProbe.renderDelay"));
            Check("All five beats reached the lighting renderer", await Eval("syncProbe.delay.length===5")=="true");
        }
    }
}
