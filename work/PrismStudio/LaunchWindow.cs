using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace Prism
{
    internal sealed class LaunchWindow : Window
    {
        public LaunchWindow()
        {
            Title = "Aurora";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            AllowsTransparency = true;
            ShowInTaskbar = false;
            Topmost = true;
            Background = Brushes.Transparent;
            Width = Math.Min(840, SystemParameters.WorkArea.Width - 50);
            Height = Width * 0.365;
            var card = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(11, 15, 23)),
                CornerRadius = new CornerRadius(24),
                ClipToBounds = true
            };
            var canvas = new Grid();
            var brand = new Wordmark(Width * 0.132)
            {
                Margin = new Thickness(0, 0, 0, 18),
                RenderTransformOrigin = new Point(0.5, 0.5)
            };
            var sub = new TextBlock
            {
                Text = "Sound meets light.",
                Foreground = new SolidColorBrush(Color.FromRgb(192, 206, 232)),
                FontSize = Math.Max(13, Width * 0.021),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Bottom,
                Margin = new Thickness(0, 0, 0, 26)
            };
            canvas.Children.Add(brand);
            canvas.Children.Add(sub);
            card.Child = canvas;
            Content = card;
            Loaded += delegate
            {
                if (!SystemParameters.ClientAreaAnimation)
                {
                    Later(630, Close);
                    return;
                }
                var lift = new ScaleTransform(0.96, 0.96);
                brand.RenderTransform = lift;
                StartAnimation(brand, OpacityProperty, 0, 1, 440, 40);
                StartAnimation(lift, ScaleTransform.ScaleXProperty, 0.96, 1, 580, 35);
                StartAnimation(lift, ScaleTransform.ScaleYProperty, 0.96, 1, 580, 35);
                StartAnimation(sub, OpacityProperty, 0, 1, 430, 320);
                Later(1220, delegate
                {
                    var fade = MakeAnimation(1, 0, 230, 0);
                    fade.Completed += delegate { Close(); };
                    BeginAnimation(OpacityProperty, fade);
                });
            };
        }

        private static void Later(int ms, Action action)
        {
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
            timer.Tick += delegate { timer.Stop(); action(); };
            timer.Start();
        }

        private static void StartAnimation(UIElement target, DependencyProperty property, double from, double to, int duration, int delay)
        {
            target.Opacity = from;
            target.BeginAnimation(property, MakeAnimation(from, to, duration, delay));
        }

        private static void StartAnimation(Animatable target, DependencyProperty property, double from, double to, int duration, int delay)
        {
            target.BeginAnimation(property, MakeAnimation(from, to, duration, delay));
        }

        private static DoubleAnimation MakeAnimation(double from, double to, int duration, int delay)
        {
            return new DoubleAnimation(from, to, TimeSpan.FromMilliseconds(duration))
            {
                BeginTime = TimeSpan.FromMilliseconds(delay),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            };
        }

        private sealed class Wordmark : FrameworkElement
        {
            private readonly double fontSize;

            public Wordmark(double fontSize) { this.fontSize = fontSize; }

            protected override void OnRender(DrawingContext drawing)
            {
                var text = new FormattedText("a u r o r a", CultureInfo.InvariantCulture, FlowDirection.LeftToRight,
                    new Typeface(new FontFamily("Segoe UI"), FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal),
                    fontSize, Brushes.White, VisualTreeHelper.GetDpi(this).PixelsPerDip);
                var geometry = text.BuildGeometry(new Point((ActualWidth - text.Width) / 2, (ActualHeight - text.Height) / 2));
                var bounds = geometry.Bounds;
                var tint = new LinearGradientBrush
                {
                    MappingMode = BrushMappingMode.Absolute,
                    StartPoint = new Point(bounds.Left, 0),
                    EndPoint = new Point(bounds.Right, 0)
                };
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(64, 219, 192), 0));
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(105, 191, 253), 0.47));
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(183, 121, 249), 1));
                drawing.DrawGeometry(tint, null, geometry);
            }
        }
    }
}
