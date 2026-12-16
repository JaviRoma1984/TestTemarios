# Instala TestTemarios para tu usuario de Windows (no necesita permisos de administrador):
#   - copia el programa a %LOCALAPPDATA%\Programs\TestTemarios
#   - crea accesos directos en el menú Inicio y en el Escritorio
#   - lo registra en «Aplicaciones instaladas» para poder desinstalarlo
# Antes hay que haber empaquetado el programa:  npm run empaquetar
param([switch]$SinEscritorio)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'dist\TestTemarios-win32-x64'
$exeSrc = Join-Path $src 'TestTemarios.exe'
if (-not (Test-Path $exeSrc)) { throw "No encuentro $exeSrc. Ejecuta antes:  npm run empaquetar" }

$dest = Join-Path $env:LOCALAPPDATA 'Programs\TestTemarios'
$exe = Join-Path $dest 'TestTemarios.exe'
$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json

Write-Output '[1/4] Cerrando TestTemarios si estaba abierto...'
Get-Process -Name 'TestTemarios' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
Start-Sleep -Milliseconds 600

Write-Output "[2/4] Copiando el programa a $dest ..."
New-Item -ItemType Directory -Force -Path $dest | Out-Null
robocopy $src $dest /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy falló con el código $LASTEXITCODE" }
Copy-Item (Join-Path $PSScriptRoot 'desinstalar.ps1') (Join-Path $dest 'desinstalar.ps1') -Force

Write-Output '[3/4] Creando accesos directos...'
$ws = New-Object -ComObject WScript.Shell
function New-Shortcut([string]$path) {
    $s = $ws.CreateShortcut($path)
    $s.TargetPath = $exe
    $s.WorkingDirectory = $dest
    $s.IconLocation = "$exe,0"
    $s.Description = 'TestTemarios - tests de oposición a partir de tu temario'
    $s.Save()
}
$start = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\TestTemarios.lnk'
New-Shortcut $start
$links = @($start)
if (-not $SinEscritorio) {
    $desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'TestTemarios.lnk'
    New-Shortcut $desk
    $links += $desk
}

Write-Output '[4/4] Registrando en Aplicaciones instaladas...'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TestTemarios'
New-Item -Path $key -Force | Out-Null
$size = [int]((Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
Set-ItemProperty $key DisplayName 'TestTemarios'
Set-ItemProperty $key DisplayVersion $pkg.version
Set-ItemProperty $key Publisher 'TestTemarios'
Set-ItemProperty $key InstallLocation $dest
Set-ItemProperty $key DisplayIcon $exe
Set-ItemProperty $key UninstallString ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $dest 'desinstalar.ps1') + '"')
Set-ItemProperty $key NoModify 1 -Type DWord
Set-ItemProperty $key NoRepair 1 -Type DWord
Set-ItemProperty $key EstimatedSize $size -Type DWord

Write-Output ''
Write-Output "TestTemarios instalado en: $dest"
$links | ForEach-Object { Write-Output ("Acceso directo: " + $_) }
