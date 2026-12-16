# Genera build\icon.png y build\icon.ico: una hoja de examen con respuestas marcadas y un visto bueno.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'build'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-IconBitmap([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.PixelOffsetMode = 'HighQuality'
    $g.Clear([System.Drawing.Color]::Transparent)
    $k = $size / 256.0

    function Color($hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }
    function Rounded($x, $y, $w, $h, $r) {
        $path = New-Object System.Drawing.Drawing2D.GraphicsPath
        $d = $r * 2 * $k
        $path.AddArc($x * $k, $y * $k, $d, $d, 180, 90)
        $path.AddArc(($x + $w) * $k - $d, $y * $k, $d, $d, 270, 90)
        $path.AddArc(($x + $w) * $k - $d, ($y + $h) * $k - $d, $d, $d, 0, 90)
        $path.AddArc($x * $k, ($y + $h) * $k - $d, $d, $d, 90, 90)
        $path.CloseFigure()
        return $path
    }
    function Fill($hex, $x, $y, $w, $h, $r) {
        $g.FillPath((New-Object System.Drawing.SolidBrush (Color $hex)), (Rounded $x $y $w $h $r))
    }

    Fill '#4f7cff' 6 6 244 244 54      # fondo
    Fill '#ffffff' 48 34 148 188 16    # hoja
    foreach ($fila in 0, 1, 2, 3) {
        $y = 66 + $fila * 38
        $punto = if ($fila -eq 1) { '#4f7cff' } else { '#d5dbea' }
        $g.FillEllipse((New-Object System.Drawing.SolidBrush (Color $punto)), [single](68 * $k), [single]($y * $k), [single](20 * $k), [single](20 * $k))
        Fill '#c3cbe0' 100 ($y + 4) 74 12 6
    }

    # visto bueno
    $g.FillEllipse((New-Object System.Drawing.SolidBrush (Color '#22c55e')), [single](136 * $k), [single](136 * $k), [single](108 * $k), [single](108 * $k))
    $pen = [System.Drawing.Pen]::new((Color '#ffffff'), [single]([Math]::Max(1.5, 18 * $k)))
    $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
    $puntos = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new([single](163 * $k), [single](191 * $k)),
        [System.Drawing.PointF]::new([single](182 * $k), [single](210 * $k)),
        [System.Drawing.PointF]::new([single](218 * $k), [single](172 * $k)))
    $g.DrawLines($pen, $puntos)
    $g.Dispose()
    return $bmp
}

function Get-PngBytes($bmp) {
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    return , $ms.ToArray()
}

$sizes = 16, 24, 32, 48, 64, 128, 256
$images = @{}
foreach ($s in $sizes) {
    $b = New-IconBitmap $s
    $images[$s] = Get-PngBytes $b
    if ($s -eq 256) { [System.IO.File]::WriteAllBytes((Join-Path $outDir 'icon.png'), $images[$s]) }
    $b.Dispose()
}

# .ico con imágenes PNG dentro
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter $ms
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
foreach ($s in $sizes) {
    $bytes = $images[$s]
    $dim = if ($s -ge 256) { 0 } else { $s }
    $bw.Write([byte]$dim); $bw.Write([byte]$dim); $bw.Write([byte]0); $bw.Write([byte]0)
    $bw.Write([UInt16]1); $bw.Write([UInt16]32)
    $bw.Write([UInt32]$bytes.Length); $bw.Write([UInt32]$offset)
    $offset += $bytes.Length
}
foreach ($s in $sizes) { $bw.Write($images[$s]) }
$bw.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $outDir 'icon.ico'), $ms.ToArray())
Write-Output ("Icono creado en " + $outDir)
