param([switch]$Verify)
$ErrorActionPreference='Stop'
$studio=Join-Path $PSScriptRoot '../PrismStudio'
$fx=Join-Path $env:windir 'Microsoft.NET/Framework64/v4.0.30319'
$wpf=Join-Path $fx 'WPF'
$sdk=Join-Path $studio 'sdk'
$out=Join-Path $PSScriptRoot 'build'
New-Item -ItemType Directory -Force $out | Out-Null
$switches=@()
$sources=@('Aurora.cs','WebViewDependencies.cs','MusicCatalog.cs','AlignmentAudio.cs','LocalTranscription.cs','IdleHeartbeat.cs','SceneDisplay.cs','DesktopGlow.cs','DesktopRim.cs',(Join-Path $studio 'LaunchWindow.cs'),(Join-Path $studio 'AudioLoopback.cs'))
$name='Aurora.exe'
$switches+=("/resource:"+(Join-Path $studio 'Aurora.png')+",Aurora.png")
$switches+=@('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll') | ForEach-Object {
    "/resource:$(Join-Path $sdk $_),$_"
}
$switches+="/resource:$(Join-Path $sdk 'LICENSE.txt'),WebView2-LICENSE.txt"
$switches+="/resource:$(Join-Path $sdk 'NOTICE.txt'),WebView2-NOTICE.txt"
if ($Verify) { $switches+='/define:VERIFY'; $sources+='PlaybackCheck.cs'; $name='PlaybackCheck.exe' }
$refs=@('System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','System.Net.Http.dll','System.Web.dll','System.Web.Extensions.dll',(Join-Path $wpf 'PresentationCore.dll'),(Join-Path $wpf 'PresentationFramework.dll'),(Join-Path $wpf 'WindowsBase.dll'),(Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll'),(Join-Path $sdk 'Microsoft.Web.WebView2.Wpf.dll')) | ForEach-Object { "/reference:$_" }
Push-Location $PSScriptRoot
try {
    & (Join-Path $fx 'csc.exe') /nologo /target:winexe /platform:x64 /unsafe /optimize+ "/win32manifest:$studio/Prism.manifest" "/win32icon:$studio/Aurora.ico" /resource:Player.html /resource:glow.js /resource:player.js /resource:extras.js /resource:extras.css /resource:lyrics.js /resource:catalog.js /resource:director.js /resource:scenes.js /resource:scenes.css /resource:display.js /resource:equalizer.js /resource:effects.css /resource:effects.js /resource:fields.js /resource:visuals.js /resource:eclipse.png /resource:rain.png /resource:alignment.js /resource:alignment-worker.js /resource:transcription.js "/out:$out/$name" $refs $switches $sources
    if ($LASTEXITCODE -ne 0) { throw 'Aurora could not compile.' }
    Copy-Item "$sdk/*.dll" $out -Force
} finally { Pop-Location }
