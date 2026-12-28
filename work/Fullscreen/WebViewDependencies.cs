using System;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;

namespace Prism
{
    internal static class WebViewDependencies
    {
        private static readonly Assembly ApplicationAssembly = typeof(WebViewDependencies).Assembly;
        private const string Loader = "WebView2Loader.dll";

        internal static void Initialize()
        {
            AppDomain.CurrentDomain.AssemblyResolve += ResolveEmbeddedAssembly;
            ConfigureLoader();
        }

        private static Assembly ResolveEmbeddedAssembly(object sender, ResolveEventArgs args)
        {
            var requested = new AssemblyName(args.Name);
            if (requested.Name != "Microsoft.Web.WebView2.Core" &&
                requested.Name != "Microsoft.Web.WebView2.Wpf") return null;
            return Assembly.Load(ReadResource(requested.Name + ".dll"));
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void ConfigureLoader()
        {
            byte[] loader = ReadResource(Loader);
            using (var sha = SHA256.Create())
            {
                byte[] expected = sha.ComputeHash(loader);
                string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "AuroraPlayer", "WebView2Loader", BitConverter.ToString(expected).Replace("-", ""));
                Directory.CreateDirectory(folder);
                string path = Path.Combine(folder, Loader);
                if (!File.Exists(path))
                {
                    string pending = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".tmp");
                    try
                    {
                        File.WriteAllBytes(pending, loader);
                        try { File.Move(pending, path); }
                        catch (IOException) { if (!File.Exists(path)) throw; }
                    }
                    finally { File.Delete(pending); }
                }
                using (var cached = File.OpenRead(path))
                {
                    if (!System.Linq.Enumerable.SequenceEqual(expected, sha.ComputeHash(cached)))
                        throw new IOException("Aurora's WebView2 loader cache is damaged. Remove it and try again: " + folder);
                }
                CoreWebView2Environment.SetLoaderDllFolderPath(folder);
            }
        }

        private static byte[] ReadResource(string name)
        {
            using (var resource = ApplicationAssembly.GetManifestResourceStream(name))
            using (var buffer = new MemoryStream())
            {
                if (resource == null) throw new FileNotFoundException("Missing bundled WebView2 component: " + name);
                resource.CopyTo(buffer);
                return buffer.ToArray();
            }
        }
    }
}
