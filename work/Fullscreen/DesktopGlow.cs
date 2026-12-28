using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace Prism
{
    // A separate, non-activating surface leaves other applications' pixels and input alone.
    internal sealed class GlowWindow : Window
    {
        private IntPtr handle;
        private readonly DesktopRim rim = new DesktopRim();
        private Color[] palette;
        private double width, spread, phase, energy, brightness;

        internal GlowWindow()
        {
            WindowStyle=WindowStyle.None; ResizeMode=ResizeMode.NoResize;
            AllowsTransparency=true; Background=Brushes.Transparent; ShowActivated=false;
            ShowInTaskbar=false; Focusable=false; IsHitTestVisible=false; Topmost=true;
            Width=1; Height=1;
            SourceInitialized+=delegate {
                handle=new WindowInteropHelper(this).Handle;
                int style=GetWindowLong(handle,-20);
                SetWindowLong(handle,-20,style | 0x20 | 0x80 | 0x08000000); // transparent to input, tool window, never activate
            };
        }

        internal void Position(System.Drawing.Rectangle rect)
        {
            SetWindowPos(handle,new IntPtr(-1),rect.Left,rect.Top,rect.Width,rect.Height,0x0010);
        }

        internal void Paint(Color[] colors,double thickness,double softness,double angle,double pulse,double light)
        {
            palette=colors; width=thickness; spread=softness; phase=angle; energy=pulse; brightness=light;
            InvalidateVisual();
        }

        protected override void OnRender(DrawingContext dc)
        {
            base.OnRender(dc);
            if(palette!=null) rim.Draw(dc,ActualWidth,ActualHeight,palette,width,spread,phase,energy,brightness);
        }

        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hwnd,int index);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hwnd,int index,int value);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
    }

    internal sealed class DesktopGlow : IDisposable
    {
        private readonly AudioLoopback playerAudio;
        private readonly IdleHeartbeat heartbeat;
        private readonly int applicationProcessId;
        private readonly AudioLoopback outsideAudio=new AudioLoopback(true);
        private readonly DispatcherTimer timer=new DispatcherTimer(DispatcherPriority.Background);
        private readonly Dictionary<string,GlowWindow> windows=new Dictionary<string,GlowWindow>();
        private Forms.Screen[] monitors=new Forms.Screen[0];
        private Color[] colors;
        private bool enabled;
        private bool preview;
        private bool studioActive;
        private bool playerOwns;
        private string motion="music";
        private int thickness,spread,brightness;
        private double phase,opacity,energy,body;
        private bool rendering;
        private long updated,screenCheck,audible;
        private static readonly TimeSpan Idle=TimeSpan.FromMilliseconds(100);
        internal bool PlayerOwns { get { return playerOwns; } set {
            if (playerOwns==value) return;
            playerOwns=value; audible=0; energy=body=0; 
        } }
        internal int VisibleWindows { get { int count=0; foreach(var w in windows.Values) if(w.IsVisible) count++; return count; } }
        internal bool StudioActive { set {
            studioActive=value;
            outsideAudio.CaptureWaveform=value;
            outsideAudio.TargetProcess=(enabled || studioActive) ? applicationProcessId : 0;
        } }
        internal AudioActivity SystemActivity { get { return outsideAudio.Activity; } }
        internal bool SystemConnected { get { return outsideAudio.Connected; } }
        internal double Energy { get { return energy; } }
        internal DesktopGlow(AudioLoopback own,IdleHeartbeat idleHeartbeat)
        {
            playerAudio=own; heartbeat=idleHeartbeat;
            using(var process=Process.GetCurrentProcess()) applicationProcessId=process.Id;
            timer.Interval=Idle; timer.Tick+=delegate { if (!rendering || Stopwatch.GetTimestamp()-updated > Stopwatch.Frequency*.08) Tick(); };
        }

        internal void Configure(string data)
        {
            string[] fields=data.Split('|');
            int size,soft,light;
            if(fields.Length!=10 || !Int32.TryParse(fields[1],out size) || !Int32.TryParse(fields[2],out soft) ||
                !Int32.TryParse(fields[3],out light)) return;
            var next=new Color[4];
            for(int i=0;i<4;i++) {
                string hex=fields[5+i]; int rgb;
                if(hex.Length!=7 || hex[0]!='#' || !Int32.TryParse(hex.Substring(1),NumberStyles.HexNumber,CultureInfo.InvariantCulture,out rgb))return;
                next[i]=Color.FromRgb((byte)(rgb>>16),(byte)(rgb>>8),(byte)rgb);
            }
            colors=next; thickness=Math.Max(4,Math.Min(60,size)); spread=Math.Max(0,Math.Min(100,soft));
            brightness=Math.Max(0,Math.Min(100,light)); motion=fields[4];
            enabled=fields[0]=="1" && brightness>0;
            preview=fields[9]=="1";
            if(enabled) {
                outsideAudio.TargetProcess=applicationProcessId;
                if(!timer.IsEnabled) { updated=Stopwatch.GetTimestamp(); timer.Start(); }
            } else {
                timer.Stop(); Animate(false); if (!studioActive) outsideAudio.TargetProcess=0; HideAll(); opacity=energy=body=0; audible=0;
            }
        }

        private void Animate(bool value)
        {
            if(rendering==value) return;
            rendering=value;
            if(value) CompositionTarget.Rendering+=OnFrame;
            else CompositionTarget.Rendering-=OnFrame;
        }
        private void OnFrame(object sender,EventArgs args)
        {
            // Rendering may fire at high-refresh rates or twice for the same frame.
            if(Stopwatch.GetTimestamp()-updated>=Stopwatch.Frequency/70) Tick();
        }
        private void Tick()
        {
            long now=Stopwatch.GetTimestamp();
            double dt=Math.Min(.2,(now-updated)/(double)Stopwatch.Frequency); updated=now;
            var source=playerOwns?playerAudio:outsideAudio;
            var sample=source.Activity;
            double age=(now-sample.Time)/(double)Stopwatch.Frequency;
            bool fresh=source.Connected && age<.18;
            if(fresh && sample.Level>=.0015) audible=now;
            bool externalAudible=audible>0 && now-audible<Stopwatch.Frequency*.30;
            bool idleBeat=!playerOwns && !externalAudible && heartbeat.IsPlaying;
            bool lit=preview || playerOwns || externalAudible || idleBeat;
            // Bass and level sustain a quiet wash between onsets; use a much quicker
            // attack for the separate transient so a kick visibly pushes the rim inwards.
            bool reactive=fresh && motion=="music";
            double sustain=reactive ? Math.Min(1,Math.Sqrt(sample.Bass*2.4+sample.Level*.8)) : 0;
            body+=(sustain-body)*(1-Math.Exp(-dt/(sustain>body?.070:.20)));
            double target=reactive ? Math.Min(1,sample.Beat*Math.Exp(-age/.14)) : 0;
            if (idleBeat && motion!="still") target=heartbeat.LightPulse;
            energy+=(target-energy)*(1-Math.Exp(-dt/(target>energy?.014:.085)));
            opacity+=((lit?1:0)-opacity)*(1-Math.Exp(-dt/(lit?.10:.19)));
            if(opacity<.012 && !lit) { HideAll(); Animate(false); return; }
            Animate(true);
            if(motion!="still" && SystemParameters.ClientAreaAnimation) phase+=dt*(.62+.38*energy+.24*body);
            bool refresh=screenCheck==0 || now-screenCheck>=Stopwatch.Frequency;
            if(refresh) {
                screenCheck=now; monitors=Forms.Screen.AllScreens;
                var missing=new List<string>(windows.Keys);
                foreach(var m in monitors) missing.Remove(m.DeviceName);
                foreach(string key in missing) { windows[key].Close(); windows.Remove(key); }
            }
            foreach(var m in monitors) {
                GlowWindow window;
                windows.TryGetValue(m.DeviceName,out window);
                if(window==null) { window=new GlowWindow(); windows.Add(m.DeviceName,window); }
                if(!window.IsVisible) { window.Show(); window.Position(m.Bounds); }
                else if(refresh) window.Position(m.Bounds);
                window.Paint(colors,thickness,spread,phase,Math.Min(1,energy+.19*body),opacity*(brightness/100.0)*(.88+.12*body));
            }
        }

        private void HideAll() { foreach(var w in windows.Values) if(w.IsVisible) w.Hide(); }
        public void Dispose()
        {
            timer.Stop(); Animate(false); outsideAudio.Dispose();
            foreach(var w in windows.Values) w.Close();
            windows.Clear();
        }
    }
}
