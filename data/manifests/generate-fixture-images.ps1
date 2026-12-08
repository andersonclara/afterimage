$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$destination = Join-Path $PSScriptRoot 'images'
New-Item -ItemType Directory -Force -Path $destination | Out-Null

$studies = @(
    @{ Name = 'ivory'; Color = '#F1E6D2'; Hem = 95 },
    @{ Name = 'oxblood'; Color = '#782C38'; Hem = 54 },
    @{ Name = 'ink'; Color = '#242321'; Hem = 95 }
)
foreach ($study in $studies) {
    $bitmap = [Drawing.Bitmap]::new(320, 400)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($study.Color))
    try {
        $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.Clear([Drawing.ColorTranslator]::FromHtml('#B9AFA1'))
        $points = [Drawing.Point[]]@(
            [Drawing.Point]::new(109, 72), [Drawing.Point]::new(138, 64),
            [Drawing.Point]::new(160, 91), [Drawing.Point]::new(182, 64),
            [Drawing.Point]::new(211, 72), [Drawing.Point]::new(194, 171),
            [Drawing.Point]::new((160 + $study.Hem), 328),
            [Drawing.Point]::new((160 - $study.Hem), 328),
            [Drawing.Point]::new(126, 171)
        )
        $graphics.FillPolygon($brush, $points)
        $bitmap.Save((Join-Path $destination ($study.Name + '.png')), [Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $brush.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

