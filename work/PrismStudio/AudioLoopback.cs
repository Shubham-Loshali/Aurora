using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Prism
{
    internal sealed class AudioActivity
    {
        public readonly double Level;
        public readonly double Bass;
        public readonly double Beat;
        public readonly short[] Waveform;
        public readonly long Time;
        public AudioActivity(double level, double bass, double beat = 0, short[] waveform = null)
        {
            Level = level;
            Bass = bass;
            Beat = beat;
            Waveform = waveform;
            Time = Stopwatch.GetTimestamp();
        }
    }

    internal sealed class AudioLoopback : IDisposable
    {
        private readonly ManualResetEvent stop = new ManualResetEvent(false);
        private readonly Thread thread;
        private volatile AudioActivity activity = new AudioActivity(0, 0);
        private volatile int connectedProcess, targetProcess;
        private int lastError;
        public bool Connected { get { return targetProcess != 0 && connectedProcess == targetProcess; } }
        public int LastError { get { return lastError; } }
        public int TargetProcess
        {
            get { return targetProcess; }
            set
            {
                if (targetProcess == value) return;
                activity = new AudioActivity(0, 0);
                targetProcess = value;
            }
        }
        public AudioActivity Activity { get { return activity; } }
        public volatile bool CaptureWaveform;

        private readonly bool excludeProcessTree;
        public AudioLoopback(bool excludeProcessTree = false)
        {
            this.excludeProcessTree = excludeProcessTree;
            thread = new Thread(Run) { IsBackground = true, Name = "Windows audio output" };
            thread.SetApartmentState(ApartmentState.MTA);
            thread.Start();
        }

        public void Dispose()
        {
            stop.Set();
            if (thread.Join(600)) stop.Dispose();
        }

        private void Run()
        {
            while (!stop.WaitOne(0))
            {
                int target = TargetProcess;
                if (target == 0)
                {
                    stop.WaitOne(50);
                    continue;
                }
                try { Capture(target); }
                catch (COMException error) { lastError = error.ErrorCode; }
                catch (TimeoutException) { lastError = unchecked((int)0x800705B4); }
                finally
                {
                    connectedProcess = 0;
                    activity = new AudioActivity(0, 0);
                }
                if (TargetProcess == target) stop.WaitOne(700);
            }
        }

        private void Capture(int process)
        {
            AudioClient client = null;
            CaptureClient capture = null;
            IntPtr format = IntPtr.Zero;
            bool started = false;
            using (var packetReady = new AutoResetEvent(false))
            {
                try
                {
                    var callback = new ActivationCallback(process, excludeProcessTree);
                    Guid id = typeof(AudioClient).GUID;
                    ActivationOperation pending;
                    int result = ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref id, callback.Parameters,
                        callback, out pending);
                    if (result < 0)
                    {
                        callback.FreeParameters();
                        Marshal.ThrowExceptionForHR(result);
                    }
                    try
                    {
                        if (!callback.Result.Task.Wait(2500))
                        {
                            callback.Result.Task.ContinueWith(delegate(Task<AudioClient> late)
                            {
                                if (late.Result != null) Marshal.ReleaseComObject(late.Result);
                            });
                            throw new TimeoutException();
                        }
                        Marshal.ThrowExceptionForHR(callback.Error);
                        client = callback.Result.Task.Result;
                    }
                    finally
                    {
                        if (pending != null) Marshal.ReleaseComObject(pending);
                    }

                    format = Marshal.AllocHGlobal(18);
                    Marshal.WriteInt16(format, 0, 1);      // PCM
                    Marshal.WriteInt16(format, 2, 2);      // Stereo
                    Marshal.WriteInt32(format, 4, 44100);
                    Marshal.WriteInt32(format, 8, 176400);
                    Marshal.WriteInt16(format, 12, 4);
                    Marshal.WriteInt16(format, 14, 16);
                    Marshal.WriteInt16(format, 16, 0);
                    var meter = new PacketMeter(format);
                    client.Initialize(0, 0x80060000, 0, 0, format, IntPtr.Zero);
                    client.SetEventHandle(packetReady.SafeWaitHandle.DangerousGetHandle());
                    id = typeof(CaptureClient).GUID;
                    object service;
                    client.GetService(ref id, out service);
                    capture = (CaptureClient)service;
                    client.Start();
                    started = true;
                    connectedProcess = process;
                    lastError = 0;
                    var waits = new WaitHandle[] { stop, packetReady };

                    while (process == TargetProcess && WaitHandle.WaitAny(waits, 50) != 0)
                    {
                        uint available;
                        capture.GetNextPacketSize(out available);
                        if (available == 0) continue;
                        meter.Reset(CaptureWaveform);
                        while (available != 0)
                        {
                            IntPtr samples;
                            uint frames, flags;
                            capture.GetBuffer(out samples, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                            if (frames == 0) break;
                            try { meter.Add(samples, frames, (flags & 2) != 0); }
                            finally { capture.ReleaseBuffer(frames); }
                            capture.GetNextPacketSize(out available);
                        }
                        if (process == TargetProcess) activity = meter.Measure();
                    }
                }
                finally
                {
                    if (started)
                    {
                        try { client.Stop(); }
                        catch (COMException) { }
                    }
                    if (format != IntPtr.Zero) Marshal.FreeHGlobal(format);
                    if (capture != null) Marshal.ReleaseComObject(capture);
                    if (client != null) Marshal.ReleaseComObject(client);
                }
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct PropertyBlob
        {
            public ushort Type, Reserved1, Reserved2, Reserved3;
            public int Length;
            public IntPtr Data;
        }

        [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
        private sealed class ActivationCallback : ActivationCompleted, AgileObject
        {
            private IntPtr data;
            public IntPtr Parameters { get; private set; }
            public readonly TaskCompletionSource<AudioClient> Result = new TaskCompletionSource<AudioClient>();
            public int Error { get; private set; }

            public ActivationCallback(int process, bool exclude)
            {
                data = Marshal.AllocHGlobal(12);
                Marshal.WriteInt32(data, 0, 1);
                Marshal.WriteInt32(data, 4, process);
                Marshal.WriteInt32(data, 8, exclude ? 1 : 0); // PROCESS_LOOPBACK_MODE
                Parameters = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(PropertyBlob)));
                Marshal.StructureToPtr(new PropertyBlob { Type = 65, Length = 12, Data = data }, Parameters, false);
            }

            public int ActivateCompleted(ActivationOperation operation)
            {
                AudioClient client = null;
                try
                {
                    object service;
                    int activation;
                    int result = operation.GetActivateResult(out activation, out service);
                    Error = result < 0 ? result : activation;
                    if (Error >= 0) client = (AudioClient)service;
                }
                catch (Exception error) { Error = Marshal.GetHRForException(error); }
                finally
                {
                    FreeParameters();
                    Result.SetResult(client);
                }
                return 0;
            }

            public void FreeParameters()
            {
                if (Parameters != IntPtr.Zero) Marshal.FreeHGlobal(Parameters);
                if (data != IntPtr.Zero) Marshal.FreeHGlobal(data);
                Parameters = data = IntPtr.Zero;
            }
        }

        [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ActivationCompleted
        {
            [PreserveSig] int ActivateCompleted(ActivationOperation operation);
        }

        [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ActivationOperation
        {
            [PreserveSig] int GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object client);
        }

        [ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface AgileObject { }

        [DllImport("Mmdevapi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        private static extern int ActivateAudioInterfaceAsync(string device, ref Guid id, IntPtr parameters,
            [MarshalAs(UnmanagedType.Interface)] ActivationCompleted callback, out ActivationOperation operation);

        private sealed class PacketMeter
        {
            private readonly int channelCount, blockSize, bytesPerSample;
            private readonly int sampleRate;
            private readonly bool floatingPoint;
            private readonly double fastFactor, slowFactor;
            private readonly double[] fast, slow;
            private readonly BeatEnvelope beats = new BeatEnvelope();
            private double signalEnergy, bassEnergy;
            private long count;
            // A rolling 46 ms window at the loopback format's 44.1 kHz sample rate.
            private short[] waveform;
            private int cursor;

            public PacketMeter(IntPtr format)
            {
                int tag = (ushort)Marshal.ReadInt16(format);
                channelCount = Math.Min(2, (int)(ushort)Marshal.ReadInt16(format, 2));
                sampleRate = Marshal.ReadInt32(format, 4);
                blockSize = (ushort)Marshal.ReadInt16(format, 12);
                bytesPerSample = (ushort)Marshal.ReadInt16(format, 14) / 8;
                if (tag == 0xfffe && (ushort)Marshal.ReadInt16(format, 16) >= 22)
                    tag = Marshal.ReadInt32(format, 24);
                floatingPoint = tag == 3 && bytesPerSample == 4;
                bool pcm = tag == 1 && bytesPerSample >= 2 && bytesPerSample <= 4;
                if ((!floatingPoint && !pcm) || channelCount == 0 || sampleRate <= 0 ||
                    blockSize < channelCount * bytesPerSample)
                    throw new NotSupportedException("Unsupported Windows mix format.");
                fastFactor = 1 - Math.Exp(-2 * Math.PI * 155 / sampleRate);
                slowFactor = 1 - Math.Exp(-2 * Math.PI * 32 / sampleRate);
                fast = new double[channelCount];
                slow = new double[channelCount];
            }

            public void Reset(bool captureWaveform)
            {
                if (!captureWaveform) waveform = null;
                else if (waveform == null) {
                    waveform = new short[2048];
                    cursor = 0;
                }
                signalEnergy = 0;
                bassEnergy = 0;
                count = 0;
            }

            public unsafe void Add(IntPtr data, uint frames, bool silent)
            {
                byte* frame = (byte*)data;
                double packetEnergy = 0, packetBass = 0;
                for (uint i = 0; i < frames; i++)
                {
                    double mono = 0;
                    for (int channel = 0; channel < channelCount; channel++)
                    {
                        double sample = silent ? 0 : Read(frame + channel * bytesPerSample);
                        mono += sample;
                        fast[channel] += (sample - fast[channel]) * fastFactor;
                        slow[channel] += (sample - slow[channel]) * slowFactor;
                        double bass = fast[channel] - slow[channel];
                        packetEnergy += sample * sample;
                        packetBass += bass * bass;
                    }
                    if (waveform != null) {
                        waveform[cursor] = (short)(mono * 32767 / channelCount);
                        cursor = (cursor + 1) % waveform.Length;
                    }
                    if (!silent) frame += blockSize;
                }
                long samples = (long)frames * channelCount;
                signalEnergy += packetEnergy;
                bassEnergy += packetBass;
                count += samples;
                beats.Step(Math.Sqrt(packetEnergy / samples), Math.Sqrt(packetBass / samples), frames / (double)sampleRate);
            }

            private unsafe double Read(byte* value)
            {
                if (floatingPoint)
                {
                    float sample = *(float*)value;
                    return float.IsNaN(sample) ? 0 : Math.Max(-1, Math.Min(1, sample));
                }
                if (bytesPerSample == 2) return *(short*)value / 32768.0;
                if (bytesPerSample == 3)
                    return (value[0] | (value[1] << 8) | ((sbyte)value[2] << 16)) / 8388608.0;
                return *(int*)value / 2147483648.0;
            }

            public AudioActivity Measure()
            {
                if (count == 0) return new AudioActivity(0, 0);
                short[] snapshot = null;
                if (waveform != null) {
                    snapshot = new short[waveform.Length];
                    Array.Copy(waveform, cursor, snapshot, 0, waveform.Length - cursor);
                    Array.Copy(waveform, 0, snapshot, waveform.Length - cursor, cursor);
                }
                return new AudioActivity(Math.Sqrt(signalEnergy / count), Math.Sqrt(bassEnergy / count), beats.Pulse, snapshot);
            }
        }

        internal sealed class BeatEnvelope
        {
            private double bassAverage, levelAverage, previousBass, previousLevel;
            private double sinceHit = 1;
            public double Pulse { get; private set; }

            public void Step(double level, double bass, double seconds)
            {
                // Compare onsets against recent loudness so a held note does not
                // keep the glow at full strength. Bass leads, with a snare fallback.
                double bassRise = (bass - Math.Max(.0035, bassAverage * 1.25)) /
                    Math.Max(.007, bassAverage * 1.55);
                double bassJump = (bass - previousBass) / Math.Max(.004, bassAverage * .65);
                double levelRise = (level - Math.Max(.014, levelAverage * 1.4)) /
                    Math.Max(.025, levelAverage * 2);
                double levelJump = (level - previousLevel) / Math.Max(.012, levelAverage * .8);
                double onset = Math.Max(Math.Min(bassRise, bassJump), .72 * Math.Min(levelRise, levelJump));

                sinceHit += seconds;
                Pulse *= Math.Exp(-seconds / .105);
                if (onset > .16 && sinceHit >= .085)
                {
                    Pulse = Math.Max(Pulse, Math.Min(1, .37 + onset * .71));
                    sinceHit = 0;
                }
                bassAverage += (bass - bassAverage) * (1 - Math.Exp(-seconds / .24));
                levelAverage += (level - levelAverage) * (1 - Math.Exp(-seconds / .24));
                previousBass = bass;
                previousLevel = level;
            }
        }

        [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface AudioClient
        {
            void Initialize(int mode, uint flags, long duration, long periodicity, IntPtr format, IntPtr session);
            void GetBufferSize(out uint frames);
            void GetStreamLatency(out long latency);
            void GetCurrentPadding(out uint frames);
            [PreserveSig] int IsFormatSupported(int mode, IntPtr format, out IntPtr closest);
            void GetMixFormat(out IntPtr format);
            void GetDevicePeriod(out long normal, out long minimum);
            void Start();
            void Stop();
            void Reset();
            void SetEventHandle(IntPtr handle);
            void GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
        }

        [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface CaptureClient
        {
            void GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr devicePosition, IntPtr time);
            void ReleaseBuffer(uint frames);
            void GetNextPacketSize(out uint frames);
        }
    }
}
