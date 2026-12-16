# Desinstala TestTemarios. Tus temarios, preguntas e historial se conservan.
# Con -BorrarDatos también se eliminan (%APPDATA%\TestTemarios).
param([switch]$BorrarDatos)
$ErrorActionPreference = 'Stop'

$dest = Join-Path $env:LOCALAPPDATA 'Programs\TestTemarios'

# Si este script se está ejecutando desde la carpeta que vamos a borrar, se relanza desde una copia temporal.
if ($PSCommandPath -and $PSCommandPath.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase)) {
    $tmp = Join-Path $env:TEMP 'testtemarios-desinstalar.ps1'
    Copy-Item $PSCommandPath $tmp -Force
    $extra = if ($BorrarDatos) { '-BorrarDatos' } else { '' }
    Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$tmp`" $extra" -Wait
    exit 0
}

Get-Process -Name 'TestTemarios' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
Start-Sleep -Milliseconds 600

Remove-Item (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\TestTemarios.lnk') -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'TestTemarios.lnk') -Force -ErrorAction SilentlyContinue
Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TestTemarios' -Recurse -Force -ErrorAction SilentlyContinue
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
if ($BorrarDatos) { Remove-Item (Join-Path $env:APPDATA 'TestTemarios') -Recurse -Force -ErrorAction SilentlyContinue }
Write-Output 'TestTemarios desinstalado.'
