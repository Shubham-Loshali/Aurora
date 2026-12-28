using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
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
            var rim = new LinearGradientBrush
            {
                StartPoint = new Point(0, 0.15),
                EndPoint = new Point(1, 0.85),
                GradientStops = new GradientStopCollection
                {
                    new GradientStop(Color.FromRgb(40, 222, 211), 0),
                    new GradientStop(Color.FromRgb(32, 106, 182), 0.28),
                    new GradientStop(Color.FromRgb(74, 52, 158), 0.63),
                    new GradientStop(Color.FromRgb(208, 105, 252), 1)
                }
            };
            var card = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(7, 9, 23)),
                BorderBrush = rim,
                BorderThickness = new Thickness(1.5),
                CornerRadius = new CornerRadius(24),
                ClipToBounds = true
            };
            var glow = new RadialGradientBrush
            {
                Center = new Point(0.69, 0.51),
                GradientOrigin = new Point(0.69, 0.51),
                RadiusX = 0.49,
                RadiusY = 0.72,
                GradientStops = new GradientStopCollection
                {
                    new GradientStop(Color.FromArgb(84, 62, 42, 132), 0),
                    new GradientStop(Color.FromArgb(0, 34, 21, 70), 1)
                }
            };
            var canvas = new Grid { Background = glow };
            canvas.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.46, GridUnitType.Star) });
            canvas.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.54, GridUnitType.Star) });
            var logo = new Border
            {
                Background = Logo(),
                OpacityMask = new RadialGradientBrush
                {
                    RadiusX = 0.55,
                    RadiusY = 0.58,
                    GradientStops = new GradientStopCollection
                    {
                        new GradientStop(Colors.White, 0.72),
                        new GradientStop(Colors.Transparent, 1)
                    }
                },
                Width = Width * 0.425,
                Height = Width * 0.235,
                Margin = new Thickness(Width * 0.035, 0, 0, 0),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
                RenderTransformOrigin = new Point(0.5, 0.5)
            };
            var brand = new Wordmark(Width * 0.095)
            {
                Margin = new Thickness(0, 0, Width * 0.04, Width * 0.085),
                RenderTransformOrigin = new Point(0.5, 0.5)
            };
            var sub = new TextBlock
            {
                Text = "Sound meets light.",
                Foreground = new SolidColorBrush(Color.FromRgb(218, 222, 251)),
                FontSize = Math.Max(13, Width * 0.024),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, Width * 0.062, Width * 0.04, 0)
            };
            var spectrum = new Spectrum
            {
                Width = Width * 0.31,
                Height = Width * 0.053,
                Margin = new Thickness(0, Width * 0.155, Width * 0.04, 0),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            canvas.Children.Add(logo);
            Grid.SetColumn(brand, 1);
            Grid.SetColumn(sub, 1);
            Grid.SetColumn(spectrum, 1);
            canvas.Children.Add(brand);
            canvas.Children.Add(sub);
            canvas.Children.Add(spectrum);
            card.Child = canvas;
            Content = card;
            Loaded += delegate
            {
                if (!SystemParameters.ClientAreaAnimation)
                {
                    Later(630, Close);
                    return;
                }
                var lift = new ScaleTransform(0.91, 0.91);
                logo.RenderTransform = lift;
                StartAnimation(logo, OpacityProperty, 0, 1, 340, 0);
                StartAnimation(lift, ScaleTransform.ScaleXProperty, 0.91, 1, 510, 0);
                StartAnimation(lift, ScaleTransform.ScaleYProperty, 0.91, 1, 510, 0);
                StartAnimation(brand, OpacityProperty, 0, 1, 360, 80);
                StartAnimation(sub, OpacityProperty, 0, 1, 360, 220);
                StartAnimation(spectrum, OpacityProperty, 0, 1, 280, 270);
                spectrum.BeginAnimation(Spectrum.PhaseProperty,
                    new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(1450)));
                rim.GradientStops[1].BeginAnimation(GradientStop.OffsetProperty, MakeAnimation(0, 0.45, 960, 0));
                rim.GradientStops[2].BeginAnimation(GradientStop.OffsetProperty, MakeAnimation(0.45, 0.88, 960, 0));
                Later(1220, delegate
                {
                    var fade = MakeAnimation(1, 0, 230, 0);
                    fade.Completed += delegate { Close(); };
                    BeginAnimation(OpacityProperty, fade);
                });
            };
        }

        private static ImageBrush Logo()
        {
            var bitmap = new BitmapImage();
            using (var stream = typeof(LaunchWindow).Assembly.GetManifestResourceStream("Aurora.png"))
            {
                bitmap.BeginInit();
                bitmap.CacheOption = BitmapCacheOption.OnLoad;
                bitmap.StreamSource = stream;
                bitmap.DecodePixelWidth = 900;
                bitmap.EndInit();
            }
            return new ImageBrush(bitmap)
            {
                Viewbox = new Rect(0.085, 0.145, 0.83, 0.459),
                ViewboxUnits = BrushMappingMode.RelativeToBoundingBox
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

        private sealed class Spectrum : FrameworkElement
        {
            internal static readonly DependencyProperty PhaseProperty = DependencyProperty.Register(
                "Phase", typeof(double), typeof(Spectrum), new FrameworkPropertyMetadata(
                    0.5, FrameworkPropertyMetadataOptions.AffectsRender));

            private readonly LinearGradientBrush ink = new LinearGradientBrush
            {
                StartPoint = new Point(0, 0.5),
                EndPoint = new Point(1, 0.5),
                GradientStops = new GradientStopCollection
                {
                    new GradientStop(Color.FromRgb(35, 237, 216), 0),
                    new GradientStop(Color.FromRgb(86, 165, 255), 0.48),
                    new GradientStop(Color.FromRgb(198, 102, 252), 1)
                }
            };

            protected override void OnRender(DrawingContext drawing)
            {
                double phase = (double)GetValue(PhaseProperty);
                const int count = 37;
                double spacing = ActualWidth / count;
                double radius = spacing * 0.23;
                var bars = new StreamGeometry();
                using (var path = bars.Open())
                {
                    for (int i = 0; i < count; i++)
                    {
                        double u = i / (double)(count - 1);
                        double wave = 0.5 + 0.5 * Math.Sin(19 * u - phase * 9);
                        double pulse = 0.5 + 0.5 * Math.Sin(32 * u + phase * 14);
                        double height = ActualHeight * (0.08 + Math.Sin(Math.PI * u) * (0.17 + 0.46 * wave + 0.25 * pulse));
                        double x = (i + 0.5) * spacing;
                        double top = (ActualHeight - height) / 2;
                        path.BeginFigure(new Point(x - radius, top), true, true);
                        path.LineTo(new Point(x + radius, top), true, false);
                        path.LineTo(new Point(x + radius, top + height), true, false);
                        path.LineTo(new Point(x - radius, top + height), true, false);
                    }
                }
                drawing.DrawGeometry(ink, null, bars);
            }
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
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(141, 255, 239), 0));
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(228, 243, 255), 0.47));
                tint.GradientStops.Add(new GradientStop(Color.FromRgb(221, 166, 255), 1));
                drawing.DrawGeometry(tint, null, geometry);
            }
        }
    }
}
