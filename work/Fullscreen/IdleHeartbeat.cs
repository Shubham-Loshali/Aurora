using System;
using System.IO;
using System.Diagnostics;
using System.Media;

namespace Prism
{
    internal sealed class IdleHeartbeat : IDisposable
    {
        internal const double PeriodSeconds = .48;
        private readonly Stopwatch playbackClock = new Stopwatch();
        internal double PhaseSeconds { get { return playbackClock.Elapsed.TotalSeconds % PeriodSeconds; } }

        private MemoryStream wave;
        private SoundPlayer player;
        private int volume = 100;
        public bool IsPlaying { get; private set; }

        public void SetPlaying(bool play)
        {
            play = play && volume > 0;
            if (play == IsPlaying) return;
            if (play)
            {
                if (player == null)
                {
                    wave = CreateBeat(volume / 100.0);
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

        private static MemoryStream CreateBeat(double gain)
        {
            const int rate = 44100;
            const int frames = (int)(rate * PeriodSeconds);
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
                for (int i = 0; i < frames; i++)
                {
                    double seconds = i / (double)rate;
                    double fade = Math.Min(1, seconds / .004) * Math.Max(0, Math.Min(1, (.085 - seconds) / .010));
                    double sample = Math.Sin(2 * Math.PI * 85 * seconds) * .12 * Math.Exp(-seconds * 64) * fade;
                    writer.Write((short)(sample * gain * short.MaxValue));
                }
            }
            stream.Position = 0;
            return stream;
        }
    }
}
