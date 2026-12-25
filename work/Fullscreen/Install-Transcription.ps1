param([string]$Destination=(Join-Path $PSScriptRoot '../../dist/Aurora/tools/whisper'))
$ErrorActionPreference='Stop'
$stage=Join-Path ([IO.Path]::GetTempPath()) ('aurora-whisper-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
function Get-CheckedFile($url,$path,$hash) {
    & curl.exe --fail --location --silent --show-error --retry 2 --max-time 480 --output $path $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $path).Hash -ne $hash) { throw "Could not verify $url" }
}
try {
    $archive=Join-Path $stage 'runner.zip'
    $model=Join-Path $stage 'ggml-small-q5_1.bin'
    Get-CheckedFile 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.0/whisper-bin-x64.zip' $archive '00c4304b6be363a224a4b69829df49009f74131df8c3ce6a5878b89a11cd26ef'
    Get-CheckedFile 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin' $model 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'
    Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $stage 'runner')
    $cli=Get-ChildItem (Join-Path $stage 'runner') -Recurse -File -Filter 'whisper-cli.exe' | Select-Object -First 1
    if (!$cli) { throw 'Windows transcription executable missing.' }
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    Copy-Item -LiteralPath $cli.FullName -Destination $Destination -Force
    Get-ChildItem -LiteralPath $cli.DirectoryName -Filter '*.dll' | Copy-Item -Destination $Destination -Force
    Copy-Item -LiteralPath $model -Destination $Destination -Force
    foreach ($license in @(@('whisper-cpp','ggml-org/whisper.cpp/v1.9.0'),@('whisper-model','openai/whisper/main'))) {
        & curl.exe --fail --silent --show-error --location --max-time 30 --output (Join-Path $Destination ($license[0]+'-LICENSE.txt')) ('https://raw.githubusercontent.com/'+$license[1]+'/LICENSE')
        if ($LASTEXITCODE -ne 0) { throw 'License download failed.' }
    }
} finally {
    if ([IO.Path]::GetDirectoryName($stage) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and [IO.Path]::GetFileName($stage) -match '^aurora-whisper-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
