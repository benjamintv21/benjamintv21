# Puesta en marcha automatica de tablets: detecta la marca de cada tablet conectada y lanza
# puesta-en-marcha-lenovo.ps1 o puesta-en-marcha-samsung.ps1 (cada uno con su config-*.ps1).
# Uso: doble clic en Iniciar.bat (pregunta preparacion e idioma), o sin preguntas:
#   powershell -ExecutionPolicy Bypass -File .\puesta-en-marcha.ps1 -Modelo Imotion25 -Idioma en [-Serial XXXX] [-Solo pasos]
#   -Modelo general = solo lo comun.  -Idioma no = mantener.  Idiomas: en, it, fr, de
#   -Marca lenovo|samsung = no detectar, usar ese script para todas las tablets.
# Todos los parametros (salvo -Marca) se pasan tal cual al script de la marca.

param(
    [string[]]$Serial,
    [string]$Modelo,
    [string]$Idioma,
    [string[]]$Solo,
    [ValidateSet("lenovo", "samsung")][string]$Marca
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$adb = "$PSScriptRoot\herramientas\adb.exe"
if (-not (Test-Path $adb)) { $adb = (Get-Command adb -ErrorAction SilentlyContinue).Source }
if (-not $adb) { throw "No se encuentra adb.exe en herramientas\" }

$Scripts = [ordered]@{
    lenovo  = "$PSScriptRoot\puesta-en-marcha-lenovo.ps1"
    samsung = "$PSScriptRoot\puesta-en-marcha-samsung.ps1"
}

function Detectar-Marca([string]$serie) {
    $fab = ((& $adb -s $serie shell getprop ro.product.manufacturer 2>&1 | Out-String) + " " +
            (& $adb -s $serie shell getprop ro.product.brand 2>&1 | Out-String)).Trim()
    if ($fab -match "(?i)samsung") { return "samsung" }
    if ($fab -match "(?i)lenovo|zui") { return "lenovo" }
    $modelo = (& $adb -s $serie shell getprop ro.product.model 2>&1 | Out-String).Trim()
    Write-Warning "No se reconoce la marca de la tablet $serie ($fab / $modelo)."
    do { $r = (Read-Host "Que script uso? [L = Lenovo, S = Samsung, Enter = saltar esta tablet]").Trim().ToLower() }
    until ($r -in @("", "l", "s"))
    switch ($r) { "l" { "lenovo" } "s" { "samsung" } default { $null } }
}

# --- tablets conectadas ---
& $adb start-server 2>&1 | Out-Null
$Serial = @($Serial | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$lista = if ($Serial) { $Serial } else {
    @(& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\tdevice$" } | ForEach-Object { ($_ -split "\t")[0] })
}
$noAut = & $adb devices | Where-Object { $_ -match "\tunauthorized$" }
if ($noAut) { Write-Warning "Tablets sin autorizar (acepta el aviso de depuracion USB en pantalla): $($noAut -join ', ')" }
if (-not $lista) { throw "No hay tablets conectadas con depuracion USB autorizada." }

# --- agrupar por marca ---
$grupos = [ordered]@{ lenovo = @(); samsung = @() }
foreach ($s in $lista) {
    $m = if ($Marca) { $Marca } else { Detectar-Marca $s }
    if ($m) { $grupos[$m] += $s; Write-Host "Tablet $s -> $m" -ForegroundColor Cyan }
    else { Write-Warning "Se salta la tablet $s" }
}

# --- lanzar el script de cada marca con los mismos parametros ---
$params = @{} + $PSBoundParameters
$params.Remove("Marca") | Out-Null
$marcas = @($grupos.Keys | Where-Object { $grupos[$_].Count })
if (-not $marcas) { throw "Ninguna tablet que preparar." }
if ($marcas.Count -gt 1 -and -not ($params.ContainsKey("Modelo") -and $params.ContainsKey("Idioma"))) {
    Write-Host "Hay tablets Lenovo y Samsung conectadas: se preguntara preparacion e idioma para cada marca." -ForegroundColor Yellow
}
foreach ($m in $marcas) {
    Write-Host "`n===== Tablets $($m.ToUpper()): $($grupos[$m] -join ', ') =====" -ForegroundColor Green
    $params.Serial = $grupos[$m]
    try { & $Scripts[$m] @params }
    catch { Write-Host "ERROR en el script de $m : $_" -ForegroundColor Red }
}
