$ErrorActionPreference='Stop'
$version='2026.11.23'
$sha='622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c'
$folder=Join-Path $PSScriptRoot '../../dist/Aurora/tools'
$temporary=Join-Path $env:TEMP ('aurora-audio-helper-'+[Guid]::NewGuid()+'.exe')
try {
    Invoke-WebRequest "https://github.com/yt-dlp/yt-dlp/releases/download/$version/yt-dlp.exe" -OutFile $temporary -TimeoutSec 60
    if ((Get-FileHash -LiteralPath $temporary).Hash -ne $sha) { throw 'The audio helper checksum did not match.' }
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    Copy-Item -LiteralPath $temporary -Destination (Join-Path $folder 'yt-dlp.exe') -Force
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}