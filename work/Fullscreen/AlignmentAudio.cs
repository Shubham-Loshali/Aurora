using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Prism
{
    internal static class AlignmentAudio
    {
        private const int MaxBytes = 12 * 1024 * 1024;
        private static readonly SemaphoreSlim Slots = new SemaphoreSlim(2, 2);
        private static readonly Dictionary<string, Task<byte[]>> Pending = new Dictionary<string, Task<byte[]>>();

        private static string ToolPath
        {
            get
            {
                string overridePath = Environment.GetEnvironmentVariable("AURORA_AUDIO_TOOL");
                return String.IsNullOrWhiteSpace(overridePath)
                    ? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "tools", "yt-dlp.exe") : overridePath;
            }
        }

        internal static bool Available { get { return File.Exists(ToolPath); } }

        internal static Task<byte[]> Fetch(string id)
        {
            lock (Pending)
            {
                Task<byte[]> existing;
                if (Pending.TryGetValue(id, out existing)) return existing;
                var task = Download(id);
                Pending[id] = task;
                task.ContinueWith(_ => { lock (Pending) Pending.Remove(id); }, TaskScheduler.Default);
                return task;
            }
        }

        private static async Task<byte[]> Download(string id)
        {
            if (!Available || !await Slots.WaitAsync(4500)) return null;
            try
            {
                var start = new ProcessStartInfo
                {
                    FileName = ToolPath,
                    Arguments = "--ignore-config --no-playlist --no-progress --no-warnings --socket-timeout 7 " +
                        "--retries 1 --fragment-retries 1 --max-filesize 12M " +
                        "-f \"bestaudio[ext=webm][protocol=https]/bestaudio[ext=m4a][protocol=https]\" " +
                        "-o - -- https://www.youtube.com/watch?v=" + id,
                    UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardOutput = true, RedirectStandardError = true
                };
                using (var process = Process.Start(start))
                {
                    process.ErrorDataReceived += delegate { };
                    process.BeginErrorReadLine();
                    var receive = ReadBounded(process.StandardOutput.BaseStream);
                    if (await Task.WhenAny(receive, Task.Delay(18000)) != receive)
                    {
                        Stop(process);
                        return null;
                    }
                    var bytes = await receive;
                    if (bytes == null || bytes.Length < 4096) { Stop(process); return null; }
                    if (!await Task.Run(() => process.WaitForExit(1200))) { Stop(process); return null; }
                    return process.ExitCode == 0 ? bytes : null;
                }
            }
            catch (System.ComponentModel.Win32Exception) { return null; }
            catch (IOException) { return null; }
            catch (InvalidOperationException) { return null; }
            finally { Slots.Release(); }
        }

        private static async Task<byte[]> ReadBounded(Stream source)
        {
            using (var buffer = new MemoryStream())
            {
                var chunk = new byte[32 * 1024];
                int count;
                while ((count = await source.ReadAsync(chunk, 0, chunk.Length)) != 0)
                {
                    if (buffer.Length + count > MaxBytes) return null;
                    buffer.Write(chunk, 0, count);
                }
                return buffer.ToArray();
            }
        }

        private static void Stop(Process process)
        {
            try { if (!process.HasExited) process.Kill(); }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
    }
}