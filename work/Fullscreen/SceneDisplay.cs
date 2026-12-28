using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace Prism
{
    internal sealed class SceneDisplay : Window
    {
        internal readonly WebView2 Web = new WebView2();
        private const int SystemCommand = 0x0112, MaximizeCommand = 0xF030;
        private bool closed, ready, fullscreen;
        private IntPtr handle;
        private PixelBounds restoreBounds;
        private string track, frame;

        public SceneDisplay(bool separateMonitor, CoreWebView2Environment environment,
            EventHandler<CoreWebView2WebResourceRequestedEventArgs> serve)
        {
            Title = "Aurora Lyrics";
            WindowStartupLocation = separateMonitor ? WindowStartupLocation.Manual : WindowStartupLocation.CenterOwner;
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            ShowActivated = false;
            Background = new SolidColorBrush(Color.FromRgb(8, 11, 19));
            Web.DefaultBackgroundColor = System.Drawing.Color.FromArgb(8, 11, 19);
            Width = Math.Min(740, SystemParameters.WorkArea.Width);
            Height = Math.Min(480, SystemParameters.WorkArea.Height);
            MinWidth = 340;
            MinHeight = 235;
            Content = Web;
            SourceInitialized += delegate {
                handle = new WindowInteropHelper(this).Handle;
                PlayerWindow.StyleTitleBar(handle);
                HwndSource.FromHwnd(handle).AddHook(HandleSystemCommand);
            };
            Closed += delegate { closed = true; Web.Dispose(); };
            PreviewKeyDown += delegate(object sender, KeyEventArgs args) {
                if (args.Key != Key.Escape && args.Key != Key.F11) return;
                args.Handled = true;
                if (args.IsRepeat) return;
                if (args.Key == Key.Escape) Close();
                else ToggleFullscreen();
            };
            Loaded += async delegate {
                try
                {
                    await Web.EnsureCoreWebView2Async(environment);
                    if (closed) return;
                    var browser = Web.CoreWebView2;
                    var url = PlayerWindow.Origin + "/display";
                    browser.Settings.AreDefaultContextMenusEnabled = false;
                    browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
                    browser.Settings.AreDevToolsEnabled = false;
                    browser.Settings.AreHostObjectsAllowed = false;
                    browser.Settings.IsStatusBarEnabled = false;
                    browser.Settings.IsZoomControlEnabled = false;
                    browser.AddWebResourceRequestedFilter(PlayerWindow.Origin+"/*",CoreWebView2WebResourceContext.All);
                    browser.WebResourceRequested += serve;
                    browser.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args) {
                        args.Cancel = args.Uri != url;
                    };
                    browser.FrameNavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args) {
                        args.Cancel = true;
                    };
                    browser.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args) {
                        args.Handled = true;
                    };
                    browser.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs args) {
                        if (args.Source != url) return;
                        var message = args.TryGetWebMessageAsString();
                        if (message == "exitRenderer") Close();
                        if (message == "fullscreenRenderer") ToggleFullscreen();
                        if (message != "rendererReady") return;
                        ready = true;
                        if (track != null) Send("sceneTrack:", track);
                        if (frame != null) Send("sceneFrame:", frame);
                    };
                    browser.Navigate(url);
                }
                catch (Exception)
                {
                    if (!closed) Close();
                }
            };
        }

        private IntPtr HandleSystemCommand(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (message == SystemCommand && (wParam.ToInt64() & 0xFFF0) == MaximizeCommand)
            {
                handled = true;
                Dispatcher.BeginInvoke(new Action(() => {
                    if (!fullscreen && !closed) EnterFullscreen(Forms.Screen.FromHandle(handle));
                }));
            }
            return IntPtr.Zero;
        }

        private void ToggleFullscreen()
        {
            if (fullscreen) RestoreWindow();
            else EnterFullscreen(Forms.Screen.FromHandle(handle));
        }

        internal void EnterFullscreen(Forms.Screen monitor)
        {
            if (fullscreen || closed || !GetWindowRect(handle, out restoreBounds)) return;
            if (Forms.Screen.FromHandle(handle).DeviceName != monitor.DeviceName)
            {
                var area = monitor.WorkingArea;
                int width = Math.Min(restoreBounds.Right - restoreBounds.Left, area.Width);
                int height = Math.Min(restoreBounds.Bottom - restoreBounds.Top, area.Height);
                int left = area.Left + (area.Width - width) / 2;
                int top = area.Top + (area.Height - height) / 2;
                restoreBounds = new PixelBounds { Left=left, Top=top, Right=left+width, Bottom=top+height };
            }
            var bounds = monitor.Bounds;
            fullscreen = true;
            WindowState = WindowState.Normal;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            SetWindowPos(handle, IntPtr.Zero, bounds.Left, bounds.Top, bounds.Width, bounds.Height, 0x0030);
        }

        private void RestoreWindow()
        {
            fullscreen = false;
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            PlayerWindow.StyleTitleBar(handle);
            SetWindowPos(handle, IntPtr.Zero, restoreBounds.Left, restoreBounds.Top,
                restoreBounds.Right-restoreBounds.Left, restoreBounds.Bottom-restoreBounds.Top, 0x0030);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct PixelBounds { public int Left, Top, Right, Bottom; }

        [DllImport("user32")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetWindowRect(IntPtr hwnd, out PixelBounds bounds);

        [DllImport("user32")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr insertAfter, int x, int y, int width, int height, uint flags);

        internal void SetTrack(string json)
        {
            track = json;
            Send("sceneTrack:", json);
        }

        internal void SetFrame(string json)
        {
            frame = json;
            Send("sceneFrame:", json);
        }

        internal void SendAudio(string json)
        {
            if (ready && !closed) Web.CoreWebView2.PostWebMessageAsJson(json);
        }

        private void Send(string prefix, string json)
        {
            if (ready && !closed) Web.CoreWebView2.PostWebMessageAsString(prefix + json);
        }
    }
}
