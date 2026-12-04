@echo off
rem Actualiza los APK de la carpeta APKs-para-tablet desde sus enlaces de descarga.
rem Solo sustituye un APK si hay version nueva en el servidor y la descarga es valida.
rem Registro en logs\actualizador.log.  El codigo PowerShell va debajo de la linea #PS#.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$Bat='%~f0'; iex ((Get-Content -LiteralPath $Bat -Raw) -split '(?m)^#PS#\r?\n',2)[1]"
exit /b %errorlevel%
#PS#
# ===== Enlaces de descarga (editar aqui) =====
$Urls = @(
    "https://download.anydesk.com/anydesk.apk",
    "https://download.anydesk.com/android/plugins/adcontrol-ad1.apk",
    "https://imotionems.es/v25/myFitPro.apk",
    "https://imotionems.es/v25/iMotion25.apk",
    "https://imotionems.es/v25/IModel25.apk",
    "https://imotionems.es/v25/iShape25.apk",
    "https://imotionems.es/v25/iPhysio25.apk",
    "https://imotionems.es/v25/iHomeFit25.apk",
    "https://imotionems.es/v25/iFace25.apk",
    "https://imotionems.es/v25/iShapeSport26.apk",
    "https://imotionems.es/v25/ElectroPilates.apk",
    "https://imotionems.es/v25/ShapeSpace25.apk"
)

$Raiz    = Split-Path -Parent $Bat
$Destino = Join-Path $Raiz "APKs-para-tablet"
$Aapt    = Join-Path $Raiz "herramientas\aapt.exe"
$LogFile = Join-Path $Raiz "logs\actualizador.log"
New-Item -ItemType Directory -Force $Destino, (Split-Path $LogFile) | Out-Null
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Log([string]$m) {
    $l = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $m
    Write-Host $l
    Add-Content -LiteralPath $LogFile -Value $l -Encoding UTF8
}

# Comprueba que el archivo es un APK de verdad (no una pagina de error) y devuelve su paquete
function Paquete-Apk([string]$ruta) {
    $fs = [IO.File]::OpenRead($ruta)
    try { $b = New-Object byte[] 2; [void]$fs.Read($b, 0, 2) } finally { $fs.Close() }
    if ($b[0] -ne 0x50 -or $b[1] -ne 0x4B) { return $null }   # "PK" = zip
    if (-not (Test-Path $Aapt)) { return "?" }
    $o = & $Aapt dump badging $ruta 2>$null | Select-String "^package: name='([^']+)'"
    if ($o) { return $o.Matches[0].Groups[1].Value } else { return $null }
}

Log "===== Inicio de actualizacion ====="
$errores = 0
foreach ($u in $Urls) {
    $nombre = [IO.Path]::GetFileName(([uri]$u).AbsolutePath)
    $final  = Join-Path $Destino $nombre
    $tmp    = "$final.tmp"
    try {
        # Si el servidor indica mismo tamano y fecha que la copia actual, no se descarga
        $remFecha = $null; $remTam = $null
        try {
            $h = Invoke-WebRequest -Uri $u -Method Head -UseBasicParsing -TimeoutSec 60
            if ($h.Headers['Last-Modified']) { $remFecha = [datetime]::Parse($h.Headers['Last-Modified']) }
            if ($h.Headers['Content-Length']) { $remTam = [int64]$h.Headers['Content-Length'] }
        } catch { }
        if ((Test-Path $final) -and $remFecha -and $remTam) {
            $loc = Get-Item $final
            if ($loc.Length -eq $remTam -and $loc.LastWriteTime -ge $remFecha) { Log "Al dia     $nombre"; continue }
        }

        Invoke-WebRequest -Uri $u -OutFile $tmp -UseBasicParsing -TimeoutSec 1800
        $pkg = Paquete-Apk $tmp
        if (-not $pkg) { throw "lo descargado no es un APK valido" }
        if ($remTam -and (Get-Item $tmp).Length -ne $remTam) { throw "descarga incompleta" }

        Move-Item -Force $tmp $final
        if ($remFecha) { (Get-Item $final).LastWriteTime = $remFecha }
        Log ("Actualizado $nombre  ({0} MB, {1})" -f [math]::Round((Get-Item $final).Length / 1MB, 1), $pkg)
    } catch {
        $errores++
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
        Log "ERROR      $nombre : $($_.Exception.Message)  (se mantiene la copia anterior)"
    }
}
Log "===== Fin: $($Urls.Count - $errores) correctos, $errores con error ====="
exit $errores
