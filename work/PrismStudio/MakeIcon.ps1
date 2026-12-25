$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [Drawing.Bitmap]::FromFile((Join-Path $PSScriptRoot 'Aurora.png'))
$out = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($out)
$sources = [Collections.Generic.List[byte[]]]::new()
$sizes = @(16,24,32,48,64,128,256)
try {
    foreach ($size in $sizes) {
        $bitmap = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $png = [IO.MemoryStream]::new()
        try {
            $graphics.Clear([Drawing.Color]::FromArgb(8,11,24))
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $crop = [Drawing.Rectangle]::new([int]($source.Width*.13),[int]($source.Height*.20),[int]($source.Width*.74),[int]($source.Height*.39))
            $dest = [Drawing.Rectangle]::new(0,[int]($size*.22),$size,[int]($size*.56))
            $graphics.DrawImage($source,$dest,$crop,[Drawing.GraphicsUnit]::Pixel)
            $bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
            $sources.Add($png.ToArray())
        } finally { $graphics.Dispose(); $bitmap.Dispose(); $png.Dispose() }
    }
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16*$sizes.Count
    for($i=0; $i -lt $sizes.Count; $i++) {
        $sizeByte = [byte]($sizes[$i] % 256)
        $writer.Write($sizeByte); $writer.Write($sizeByte)
        $writer.Write([byte]0); $writer.Write([byte]0)
        $writer.Write([uint16]1); $writer.Write([uint16]32)
        $writer.Write([uint32]$sources[$i].Length); $writer.Write([uint32]$offset)
        $offset += $sources[$i].Length
    }
    foreach ($png in $sources) { $writer.Write($png) }
    $writer.Flush()
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'Aurora.ico'),$out.ToArray())
} finally { $writer.Dispose(); $source.Dispose() }
