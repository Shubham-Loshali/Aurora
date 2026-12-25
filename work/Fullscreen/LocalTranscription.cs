using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Prism
{
    internal sealed class LocalTranscription
    {
        private readonly string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "tools", "whisper");
        private CancellationTokenSource active;
        private string currentJob;
        [Conditional("VERIFY")]
        internal static void Trace(string message)
        {
#if VERIFY
            PlaybackCheck.Detail(message);
#endif
        }
        internal bool Available { get { return File.Exists(Path.Combine(folder, "whisper-cli.exe")) && File.Exists(Path.Combine(folder, "ggml-small-q5_1.bin")); } }

        internal void Cancel(string job)
        {
            if (active != null && (job == null || job == currentJob)) active.Cancel();
        }

        internal async Task<string> Start(string job, Stream body)
        {
            Trace("Transcription input stream present = " + (body != null));
            if (!Available || body == null) return null;
            Cancel(null);
            var request = new CancellationTokenSource(TimeSpan.FromMinutes(8));
            currentJob = job;
            active = request;
            try {
                byte[] wave;
                using (var buffer = new MemoryStream()) {
                    var chunk=new byte[65536];
                    if (body.CanSeek) body.Position=0;
                    int read;
                    while ((read=body.Read(chunk,0,chunk.Length))>0) {
                        if (buffer.Length+read>44+720L*32000) return null;
                        buffer.Write(chunk,0,read);
                    }
                    wave=buffer.ToArray();
                }
                Trace("Submitted PCM bytes = " + wave.Length);
                if (wave.Length < 44 || BitConverter.ToInt32(wave,0) != 0x46464952 ||
                    BitConverter.ToInt32(wave,8) != 0x45564157 || BitConverter.ToInt32(wave,12) != 0x20746d66 ||
                    BitConverter.ToInt32(wave,16) != 16 || BitConverter.ToInt32(wave,20) != 65537 ||
                    BitConverter.ToInt32(wave,24) != 16000 || BitConverter.ToInt16(wave,34) != 16 ||
                    BitConverter.ToInt32(wave,36) != 0x61746164 || BitConverter.ToInt32(wave,40) != wave.Length-44) return null;
                return await Task.Run(() => Recognize(wave,request.Token));
            } catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            catch (System.ComponentModel.Win32Exception) { return null; }
            finally {
                if (active == request) { active = null; currentJob = null; }
                request.Dispose();
            }
        }

        private string Recognize(byte[] wave, CancellationToken token)
        {
            string prefix = Path.Combine(Path.GetTempPath(),"aurora-lyrics-" + Guid.NewGuid().ToString("N"));
            try {
                if (token.IsCancellationRequested) return null;
                File.WriteAllBytes(prefix + ".wav",wave);
                var options = new ProcessStartInfo {
                    FileName=Path.Combine(folder,"whisper-cli.exe"), WorkingDirectory=folder,
                    Arguments="-m ggml-small-q5_1.bin -l auto -t 4 -ng -ojf -sow -ml 75 -of \"" + prefix + "\" -f \"" + prefix + ".wav\"",
                    UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true
                };
                using (var process=Process.Start(options))
                using (token.Register(delegate {
                    try { if (!process.HasExited) process.Kill(); }
                    catch (InvalidOperationException) { }
                    catch (System.ComponentModel.Win32Exception) { }
                })) {
                    process.BeginOutputReadLine();
                    process.BeginErrorReadLine();
                    process.WaitForExit();
                    Trace("Transcription runner exit = " + process.ExitCode);
                    if (process.ExitCode != 0 || token.IsCancellationRequested) return null;
                }
                var result = new FileInfo(prefix + ".json");
                return result.Exists && result.Length <= 6 * 1024 * 1024 ? File.ReadAllText(result.FullName) : null;
            } finally {
                foreach (string extension in new[]{".json",".wav"}) {
                    try { File.Delete(prefix + extension); } catch (IOException) { }
                }
            }
        }
    }
}
