using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Media;
using System.Web.Script.Serialization;

namespace Prism
{
    internal sealed class IdleHeartbeat : IDisposable
    {
        private enum Drum { Heartbeat, Kick, Rim, Hat }

        private sealed class Hit
        {
            public readonly int Step;
            public readonly Drum Drum;
            public readonly double Strength;

            public Hit(int step, Drum drum, double strength)
            { Step = step; Drum = drum; Strength = strength; }
        }

        private sealed class Pattern
        {
            public readonly double StepSeconds;
            public readonly double Period;
            public readonly Hit[] Hits;
            public readonly string LightHits;

            public Pattern(double stepSeconds, int steps, params Hit[] hits)
            {
                StepSeconds = stepSeconds;
                Period = stepSeconds * steps;
                Hits = hits;
                LightHits = new JavaScriptSerializer().Serialize(Array.ConvertAll(hits, hit => new[]{
                    Math.Round(hit.Step * stepSeconds, 5),
                    hit.Strength * (hit.Drum == Drum.Hat ? .35 : 1)
                }));
            }
        }

        private static Hit Kick(int step, double strength = 1) { return new Hit(step, Drum.Kick, strength); }
        private static Hit Rim(int step, double strength = .64) { return new Hit(step, Drum.Rim, strength); }
        private static Hit Hat(int step, double strength = .48) { return new Hit(step, Drum.Hat, strength); }

        private static readonly Dictionary<string, Pattern> Patterns = new Dictionary<string, Pattern> {
            { "heartbeat", new Pattern(.20, 4, new Hit(0, Drum.Heartbeat, 1), new Hit(1, Drum.Heartbeat, .65)) },
            { "soft-pulse", new Pattern(60.0 / 78 / 4, 16,
                Kick(0,.77), Hat(3,.34), Rim(6,.43), Kick(8,.69), Hat(11,.29), Rim(14,.43)) },
            { "lo-fi", new Pattern(60.0 / 86 / 4, 16,
                Kick(0), Hat(2), Rim(4), Hat(5,.29), Kick(7,.67), Hat(9), Kick(10,.78), Rim(12), Hat(14), Hat(15,.28)) },
            { "night-drive", new Pattern(60.0 / 110 / 4, 16,
                Kick(0), Hat(2,.62), Kick(4,.83), Rim(4), Hat(6,.62), Kick(8,.94), Hat(10,.62),
                Kick(12,.83), Rim(12), Hat(14,.62), Hat(15,.35)) },
            { "drift", new Pattern(60.0 / 68 / 4, 16,
                Kick(0,.72), Hat(2,.28), Kick(3,.42), Rim(7,.52), Hat(9,.32), Kick(11,.65), Hat(14,.32)) }
        };

        private Pattern pattern = Patterns["heartbeat"];
        private readonly Stopwatch playbackClock = new Stopwatch();
        internal double PeriodSeconds { get { return pattern.Period; } }
        internal string LightHits { get { return pattern.LightHits; } }
        internal double PhaseSeconds { get { return playbackClock.Elapsed.TotalSeconds % PeriodSeconds; } }
        internal double LightPulse
        {
            get {
                if (!IsPlaying) return 0;
                double phase = PhaseSeconds, pulse = 0;
                foreach (Hit hit in pattern.Hits) {
                    double age = (phase - hit.Step * pattern.StepSeconds + PeriodSeconds) % PeriodSeconds;
                    double strength = hit.Strength * (hit.Drum == Drum.Hat ? .35 : 1);
                    pulse = Math.Max(pulse, strength * Math.Exp(-age/.086));
                }
                return pulse;
            }
        }

        private MemoryStream wave;
        private SoundPlayer player;
        private int volume = 100;
        private int[] equalizer = new int[7];
        public bool IsPlaying { get; private set; }

        public void SetPlaying(bool play)
        {
            play = play && volume > 0;
            if (play == IsPlaying) return;
            if (play)
            {
                if (player == null)
                {
                    wave = CreateBeat(pattern, volume / 100.0, equalizer);
                    player = new SoundPlayer(wave);
                    player.Load();
                }
                playbackClock.Restart();
                player.PlayLooping();
            }
            else
            {
                playbackClock.Reset();
                player.Stop();
            }
            IsPlaying = play;
        }

        public void Dispose()
        {
            ReleasePlayer();
        }

        private void ReleasePlayer()
        {
            SetPlaying(false);
            if (player != null) player.Dispose();
            if (wave != null) wave.Dispose();
            player = null;
            wave = null;
        }

        public void SetVolume(int percent)
        {
            if (volume == percent) return;
            ReleasePlayer();
            volume = percent;
        }

        public bool SetPattern(string name)
        {
            Pattern selected;
            if (!Patterns.TryGetValue(name, out selected) || selected == pattern) return false;
            ReleasePlayer();
            pattern = selected;
            return true;
        }

        public bool SetEqualizer(string settings)
        {
            string[] parts = settings.Split(',');
            if (parts.Length != equalizer.Length) return false;
            var gains = new int[parts.Length];
            bool changed = false;
            for (int i=0; i<parts.Length; i++)
            {
                if (!Int32.TryParse(parts[i], out gains[i]) || Math.Abs((long)gains[i]) > 12) return false;
                changed |= gains[i] != equalizer[i];
            }
            if (!changed) return false;
            ReleasePlayer();
            equalizer = gains;
            return true;
        }

        private static MemoryStream CreateBeat(Pattern pattern, double gain, int[] equalizer)
        {
            const int rate = 44100;
            int frames = (int)Math.Round(rate * pattern.Period);
            var mix = new double[frames];
            var random = new Random(2187);
            foreach (Hit hit in pattern.Hits)
            {
                int start = (int)Math.Round(rate * pattern.StepSeconds * hit.Step);
                double length = hit.Drum == Drum.Heartbeat ? .085 : hit.Drum == Drum.Kick ? .24 : hit.Drum == Drum.Rim ? .125 : .064;
                double previousNoise = 0;
                for (int i=0; i<length*rate; i++)
                {
                    double seconds = i / (double)rate;
                    double noise = random.NextDouble() * 2 - 1;
                    double sample = DrumSample(hit.Drum, seconds, noise, previousNoise);
                    previousNoise = noise;
                    double fade = Math.Min(1, seconds / .004) * Math.Max(0, Math.Min(1, (length - seconds) / .010));
                    mix[(start + i) % frames] += sample * fade * hit.Strength;
                }
            }
            ApplyEqualizer(mix, rate, equalizer);
            double peak = 1;
            foreach (double sample in mix) peak = Math.Max(peak, Math.Abs(sample));
            gain /= peak;
            var stream = new MemoryStream();
            using (var writer = new BinaryWriter(stream, System.Text.Encoding.ASCII, true))
            {
                writer.Write(0x46464952); // RIFF
                writer.Write(36 + frames * 2);
                writer.Write(0x45564157); // WAVE
                writer.Write(0x20746D66); // fmt
                writer.Write(16);
                writer.Write((short)1);
                writer.Write((short)1);
                writer.Write(rate);
                writer.Write(rate * 2);
                writer.Write((short)2);
                writer.Write((short)16);
                writer.Write(0x61746164); // data
                writer.Write(frames * 2);
                foreach (double sample in mix)
                    writer.Write((short)(sample * gain * short.MaxValue));
            }
            stream.Position = 0;
            return stream;
        }

        private static double DrumSample(Drum drum, double time, double noise, double previousNoise)
        {
            const double tau = 2 * Math.PI;
            switch (drum)
            {
                case Drum.Kick:
                    double pitch = 48 * time + 1.35 * (1 - Math.Exp(-time * 54));
                    return (.17 * Math.Sin(tau * pitch) + .019 * Math.Sin(2 * tau * pitch)) * Math.Exp(-time * 21);
                case Drum.Rim:
                    return (.05 * Math.Sin(tau * 430 * time) + .025 * Math.Sin(tau * 765 * time) + .044 * noise) * Math.Exp(-time * 43);
                case Drum.Hat:
                    return .044 * (noise - previousNoise) * Math.Exp(-time * 75);
                default:
                    double phase = tau * (75 * time + .7 * (1 - Math.Exp(-42 * time)));
                    return (.24 * Math.Sin(phase) + .07 * Math.Sin(2 * phase)) * Math.Exp(-time * 49);
            }
        }

        internal static void ApplyEqualizer(double[] samples, int rate, int[] gains)
        {
            var frequencies = new[] {60,120,250,500,1000,4000,10000};
            for (int band=0; band<frequencies.Length; band++)
            {
                if (gains[band] == 0) continue;
                double power = Math.Pow(10, gains[band] / 40.0);
                double angle = 2 * Math.PI * frequencies[band] / rate;
                double cos = Math.Cos(angle), sin = Math.Sin(angle);
                double b0, b1, b2, a0, a1, a2;
                if (band == 0 || band == frequencies.Length-1)
                {
                    // RBJ shelf coefficients, with unity shelf slope. Mirroring the
                    // cosine terms turns the low shelf into the high shelf.
                    double plus = power + 1, minus = power - 1, shelf = Math.Sqrt(2 * power) * sin;
                    double side = band == 0 ? 1 : -1;
                    b0 = power * (plus - side*minus*cos + shelf);
                    b1 = side * 2 * power * (minus - side*plus*cos);
                    b2 = power * (plus - side*minus*cos - shelf);
                    a0 = plus + side*minus*cos + shelf;
                    a1 = -side * 2 * (minus + side*plus*cos);
                    a2 = plus + side*minus*cos - shelf;
                }
                else
                {
                    double alpha = sin / (2 * .95);
                    b0 = 1 + alpha*power; b1 = -2*cos; b2 = 1 - alpha*power;
                    a0 = 1 + alpha/power; a1 = -2*cos; a2 = 1 - alpha/power;
                }
                b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
                double x1=0, x2=0, y1=0, y2=0;
                // Prime the filter with one pass so the rendered loop has continuous history.
                for (int i=0; i<samples.Length*2; i++)
                {
                    int index = i % samples.Length;
                    double input = samples[index];
                    double output = b0*input + b1*x1 + b2*x2 - a1*y1 - a2*y2;
                    x2=x1; x1=input; y2=y1; y1=output;
                    if (i >= samples.Length) samples[index] = output;
                }
            }
        }
    }
}
