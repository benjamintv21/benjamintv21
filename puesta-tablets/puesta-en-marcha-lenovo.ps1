# Puesta en marcha automatica de tablets Lenovo (Android 11+) via ADB.
# Normalmente lo lanza puesta-en-marcha.ps1 (detecta la marca). Uso: doble clic en Iniciar.bat (pregunta preparacion e idioma), o sin preguntas:
#   powershell -ExecutionPolicy Bypass -File .\puesta-en-marcha.ps1 -Modelo Imotion25 -Idioma en [-Serial XXXX] [-Solo pasos]
#   -Modelo general = solo lo comun.  -Idioma no = mantener.  Idiomas: en, it, fr, de
# Procesa todas las tablets conectadas y autorizadas, una tras otra.

param(
    [string[]]$Serial,
    [string]$Modelo,
    [string]$Idioma,
    [string[]]$Solo = @("asistente", "pantalla", "apps", "bluetooth", "wifi", "instalar", "limpiar", "fijar", "fondo", "accesibilidad", "idioma", "web")
)

$Serial = @($Serial | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$Solo = @($Solo | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim().ToLower() } | Where-Object { $_ })   # con -File llega "a,b" como un solo texto
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
. "$PSScriptRoot\config-lenovo.ps1"

# --- herramientas incluidas en la carpeta (funciona aunque se mueva) ---
$adb = "$PSScriptRoot\herramientas\adb.exe"
if (-not (Test-Path $adb)) { $adb = (Get-Command adb -ErrorAction SilentlyContinue).Source }
if (-not $adb) { throw "No se encuentra adb.exe en herramientas\" }
$aapt = "$PSScriptRoot\herramientas\aapt.exe"

$logDir = "$PSScriptRoot\logs"
New-Item -ItemType Directory -Force $logDir | Out-Null

function Log($msg) { $line = "[{0}] [{1}] {2}" -f (Get-Date -f HH:mm:ss), $script:dev, $msg; Write-Host $line; Add-Content "$logDir\$script:dev.log" $line }
function Sh([string]$cmd) { (& $adb -s $script:dev shell $cmd 2>&1 | Out-String).Trim() }
function Pausa($ms) { Start-Sleep -Milliseconds $ms }

# --- utilidades de interfaz (uiautomator) ---
function Get-Ui {
    for ($i = 0; $i -lt 3; $i++) {
        $raw = (& $adb -s $script:dev exec-out uiautomator dump /dev/tty 2>$null | Out-String)
        $ini = $raw.IndexOf("<?xml"); $fin = $raw.LastIndexOf(">")
        if ($ini -ge 0 -and $fin -gt $ini) { try { return [xml]$raw.Substring($ini, $fin - $ini + 1) } catch {} }
        Pausa 800
    }
    return $null
}

function Centro($node) {
    if ($node.bounds -match '\[(\d+),(\d+)\]\[(\d+),(\d+)\]') {
        return @{ X = [int](([int]$matches[1] + [int]$matches[3]) / 2); Y = [int](([int]$matches[2] + [int]$matches[4]) / 2) }
    }
}

function Find-Texto($ui, [string]$patron) {
    if (-not $ui) { return $null }
    foreach ($n in $ui.SelectNodes("//node")) {
        if (($n.text -and $n.text -match $patron) -or ($n.'content-desc' -and $n.'content-desc' -match $patron)) { return $n }
    }
    return $null
}

function Tap-Texto([string]$patron, [int]$intentos = 5) {
    for ($i = 0; $i -lt $intentos; $i++) {
        $n = Find-Texto (Get-Ui) $patron
        if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; return $true }
        Pausa 1000
    }
    return $false
}

function Tap-Id([string]$id, [int]$intentos = 3) {
    for ($i = 0; $i -lt $intentos; $i++) {
        $ui = Get-Ui
        $n = if ($ui) { $ui.SelectSingleNode("//node[contains(@resource-id,'$id')]") }
        if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; return $true }
        Pausa 1000
    }
    return $false
}

function Ir-Inicio { Sh "input keyevent KEYCODE_HOME" | Out-Null; Pausa 1200 }

# ================== PASOS ==================

function Paso-Asistente {
    Log "Marcando asistente de configuracion como completado (sin cuenta)"
    Sh "settings put global device_provisioned 1" | Out-Null
    Sh "settings put secure user_setup_complete 1" | Out-Null
    foreach ($p in "com.google.android.setupwizard", "com.android.provision", "com.lenovo.setupwizard") {
        $r = Sh "pm disable-user --user 0 $p"
        if ($r -match "disabled") { Log "  desactivado $p" }
    }
}

function Paso-Pantalla {
    Log "Pantalla: sin suspension"
    Sh "settings put system screen_off_timeout $TimeoutPantallaMs" | Out-Null
    if ($MantenerEncendidaCargando) { Sh "settings put global stay_on_while_plugged_in 7" | Out-Null }
    if ($DesactivarBloqueo) { Log "  bloqueo: $(Sh 'locksettings set-disabled true')" }
    if ($null -ne $BrilloFijo) {
        Sh "settings put system screen_brightness_mode 0" | Out-Null
        Sh "settings put system screen_brightness $BrilloFijo" | Out-Null
    }
    if ($MostrarPorcentajeBateria) { Sh "settings put system status_bar_show_battery_percent 1" | Out-Null; Log "  porcentaje de bateria visible" }
    Sh "settings put global window_animation_scale 0.5" | Out-Null
    Log "  timeout actual: $(Sh 'settings get system screen_off_timeout')"
}

function Paso-Bluetooth {
    if (-not $ActivarBluetooth) { return }
    Log "Bluetooth: activando"
    Sh "svc bluetooth enable" | Out-Null
    for ($i = 0; $i -lt 10; $i++) {
        Pausa 1000
        if ((Sh "settings get global bluetooth_on") -eq "1") { Log "  activado"; return }
    }
    Log "  AVISO: no se confirmo que el Bluetooth este activado"
}

function Paso-Wifi {
    Log "Wi-Fi: conectando a '$WifiSsid'"
    Sh "cmd wifi set-wifi-enabled enabled" | Out-Null
    Pausa 2000
    $cmd = if ($WifiSeguridad -eq "open") { "cmd wifi connect-network '$WifiSsid' open" } else { "cmd wifi connect-network '$WifiSsid' $WifiSeguridad '$WifiClave'" }
    $r = Sh $cmd
    if ($r) { Log "  $r" }
    for ($i = 0; $i -lt 15; $i++) {
        Pausa 2000
        if ((Sh "cmd wifi status") -match [regex]::Escape($WifiSsid)) { Log "  conectado"; return }
    }
    Log "  AVISO: no se confirmo la conexion a '$WifiSsid' (revisa clave/cobertura)"
}

function Paso-Apps {
    Log "Quitando apps innecesarias"
    # Todo lo que aparece en el menu de apps y no esta en la lista de mantener ni lo instala el script
    $mantener = @($AppsMantener) + @($script:apks | ForEach-Object { $_.Paquete })
    $visibles = (Sh "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER") -split "`n" |
        Where-Object { $_ -match '^\s*([\w\.]+)/' } | ForEach-Object { $matches[1] }
    $quitar = @($AppsQuitar) + @($visibles) | Where-Object { $_ -and $mantener -notcontains $_ -and $_ -notmatch $PatronMantener } | Select-Object -Unique
    $instaladas = Sh "pm list packages"
    foreach ($p in $quitar) {
        if ($instaladas -match "package:$([regex]::Escape($p))(\r?\n|$)") { Log "  $p -> $(Sh "pm uninstall -k --user 0 $p")" }
    }
    # Recuperar las que hay que mantener si se quitaron en una ejecucion anterior
    $todas = Sh "pm list packages -u"
    foreach ($p in $AppsMantener) {
        $esta = $instaladas -match "package:$([regex]::Escape($p))(\r?\n|$)"
        $existe = $todas -match "package:$([regex]::Escape($p))(\r?\n|$)"
        if ($existe -and -not $esta) { Log "  recuperando $p -> $(Sh "cmd package install-existing $p")" }
    }
}

# Pulsacion larga sobre un elemento del escritorio y tocar "Quitar" en el menu emergente
function Quitar-Elemento($nodo) {
    $c = Centro $nodo
    Sh "input motionevent DOWN $($c.X) $($c.Y)" | Out-Null; Pausa 1300
    Sh "input motionevent UP $($c.X) $($c.Y)" | Out-Null; Pausa 900
    $ui = Get-Ui
    if ($ui) {
        foreach ($n in $ui.SelectNodes("//node[ancestor-or-self::node[contains(@resource-id,'popup_container')]]")) {
            if ($n.text -match $TxtQuitarIcono -or $n.'content-desc' -match $TxtQuitarIcono) {
                $d = Centro $n; Sh "input tap $($d.X) $($d.Y)" | Out-Null; Pausa 1000; return $true
            }
        }
    }
    Sh "input keyevent KEYCODE_BACK" | Out-Null; Pausa 600
    return $false
}

function Paso-Limpiar {
    Log "Limpiando escritorio"
    $zona = "//node[contains(@resource-id,'id/workspace') or contains(@resource-id,'id/hotseat')]"
    $omitidos = @{}
    for ($i = 0; $i -lt 80; $i++) {
        Ir-Inicio
        $ui = Get-Ui
        if (-not $ui) { Log "  ERROR leyendo la pantalla"; return }
        if (Find-Texto $ui "(?i)^\s*(rechazar|decline)\s*$") { Tap-Texto "(?i)^\s*(rechazar|decline)\s*$" 1 | Out-Null; continue }   # aviso de publicidad (Appnext)

        # Carpetas: no se pueden quitar enteras; se vacian quitando sus apps y desaparecen solas
        $carpeta = @($ui.SelectNodes("$zona//node")) | Where-Object { $_.'content-desc' -match $TxtCarpeta -and -not $omitidos.ContainsKey($_.'content-desc') } | Select-Object -First 1
        if ($carpeta) {
            $c = Centro $carpeta; Sh "input tap $($c.X) $($c.Y)" | Out-Null; Pausa 1300
            if (Tap-Texto "(?i)^\s*(entendido|got it)\s*$" 1) { Pausa 800 }   # guia de primer uso
            $app = @((Get-Ui).SelectNodes("//node[contains(@resource-id,'folder_content')]//node[@long-clickable='true' and @text!='']")) |
                Where-Object { $_.text -notmatch "(?i)a.{1,2}adir aplicaciones|add apps" } | Select-Object -First 1
            if ($app -and (Quitar-Elemento $app)) { Log "  quitado de carpeta: $($app.text)" }
            else { Log "  no se pudo vaciar: $($carpeta.'content-desc')"; $omitidos[$carpeta.'content-desc'] = $true }
            continue
        }

        # Iconos sueltos, barra inferior y widgets
        $elem = @($ui.SelectNodes("$zona//node")) | Where-Object {
            $clave = "$($_.text)|$($_.'content-desc')"
            -not $omitidos.ContainsKey($clave) -and (
                ($_.'long-clickable' -eq 'true' -and $_.class -match 'TextView' -and $_.text) -or
                ($QuitarWidgets -and $_.class -match 'AppWidgetHostView'))
        } | Select-Object -First 1
        if (-not $elem) { break }
        $nombre = "$($elem.text)|$($elem.'content-desc')"
        if (Quitar-Elemento $elem) { Log "  quitado: $($nombre.Trim('|'))" }
        else { Log "  no se pudo quitar: $($nombre.Trim('|'))"; $omitidos[$nombre] = $true }
    }
    Ir-Inicio
}

function Tamano {
    $size = (Sh "wm size") -split "`n" | Select-Object -Last 1
    if ($size -notmatch '(\d+)x(\d+)') { return @{ W = 1600; H = 2560 } }
    $w = [int]$matches[1]; $h = [int]$matches[2]
    # wm size devuelve la orientacion natural; ajustar si la tablet esta girada
    if ((Sh "dumpsys input | grep -m1 SurfaceOrientation") -match "SurfaceOrientation: [13]") { $w, $h = $h, $w }
    return @{ W = $w; H = $h }
}

# Instala en segundo plano y, si sale el aviso de Play Protect, pulsa "No enviar"
function Instalar-Apk($a) {
    $job = Start-Job -ScriptBlock { param($adb, $dev, $ruta) (& $adb -s $dev install -r -g $ruta 2>&1 | Out-String).Trim() } -ArgumentList $adb, $script:dev, $a.Ruta
    while ($job.State -eq 'Running') {
        Pausa 1500
        $n = Find-Texto (Get-Ui) $TxtNoEnviar
        if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; Log "  aviso Play Protect: No enviar" }
    }
    $r = Receive-Job $job; Remove-Job $job
    # el aviso puede quedar en pantalla justo al terminar
    Pausa 1000; $n = Find-Texto (Get-Ui) $TxtNoEnviar
    if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; Log "  aviso Play Protect: No enviar" }
    return $r
}

function Paso-Instalar {
    foreach ($a in $script:apks) {
        Log "Instalando $($a.Nombre) ($($a.Paquete))"
        Log "  $(Instalar-Apk $a)"
    }
}

# Busca un icono por su nombre; acepta nombres recortados por el launcher ("MyScript Calcul...")
function Buscar-Icono($ui, [string]$nombre) {
    if (-not $ui) { return $null }
    $elipsis = [string][char]0x2026
    foreach ($n in $ui.SelectNodes("//node[@text!='']")) {
        $t = $n.text.Trim()
        if ($t -eq $nombre) { return $n }
        $corto = $t.TrimEnd('.').TrimEnd($elipsis)
        if ($corto -ne $t -and $corto.Length -ge 3 -and $nombre.StartsWith($corto)) { return $n }
    }
    return $null
}

function Localizar-EnCajon([string]$nombre) {
    Ir-Inicio
    if (-not (Tap-Texto $TxtTodasApps 2)) {
        $s = Tamano; Sh "input swipe $([int]($s.W/2)) $([int]($s.H*0.85)) $([int]($s.W/2)) $([int]($s.H*0.25)) 300" | Out-Null
    }
    Pausa 1500
    for ($i = 0; $i -lt 8; $i++) {
        $nodo = Buscar-Icono (Get-Ui) $nombre
        if ($nodo) { return $nodo }
        $s = Tamano; Sh "input swipe $([int]($s.W/2)) $([int]($s.H*0.75)) $([int]($s.W/2)) $([int]($s.H*0.35)) 400" | Out-Null; Pausa 1000
    }
    return $null
}

function En-Escritorio([string]$nombre) {
    Ir-Inicio
    return [bool](Buscar-Icono (Get-Ui) $nombre)
}

# Arrastra el icono desde el menu de apps al escritorio (posicion $k en una fila)
function Fijar-App([string]$nombre, [int]$k) {
    if (En-Escritorio $nombre) { Log "  '$nombre' ya esta en el escritorio"; return }
    $nodo = Localizar-EnCajon $nombre
    if (-not $nodo) { Log "  ERROR: no encuentro '$nombre' en el menu de apps"; Ir-Inicio; return }
    $c = Centro $nodo; $s = Tamano
    $tx = [int]($s.W * (0.25 + 0.12 * $k)); $ty = [int]($s.H * 0.35)
    Sh "input motionevent DOWN $($c.X) $($c.Y)" | Out-Null; Pausa 1200
    # movimiento gradual: si es brusco el launcher no lo toma como arrastre
    for ($p = 1; $p -le 8; $p++) {
        $x = [int]($c.X + ($tx - $c.X) * $p / 8); $y = [int]($c.Y + ($ty - $c.Y) * $p / 8)
        Sh "input motionevent MOVE $x $y" | Out-Null; Pausa 200
    }
    Pausa 800
    Sh "input motionevent UP $tx $ty" | Out-Null; Pausa 1500
    if (En-Escritorio $nombre) { Log "  OK: '$nombre' en el escritorio" } else { Log "  AVISO: no se pudo colocar '$nombre' en el escritorio" }
}

function Paso-Fijar {
    Log "Colocando apps en el escritorio"
    $k = 0
    foreach ($a in $script:apks) { if ($a.Nombre -and $a.Icono) { Fijar-App $a.Nombre $k; $k++ } }
}

function Paso-Fondo {
    if (-not $script:fondo) { return }
    $nombre = "fondo_empresa" + [IO.Path]::GetExtension($script:fondo).ToLower()
    $remoto = "/sdcard/Pictures/$nombre"
    Log "Fondo de pantalla y bloqueo: $([IO.Path]::GetFileName($script:fondo))"
    Sh "rm -f /sdcard/Pictures/fondo_empresa.*" | Out-Null
    & $adb -s $script:dev push $script:fondo $remoto 2>&1 | Out-Null
    Sh "am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://$remoto" | Out-Null

    $id = $null
    for ($i = 0; $i -lt 10 -and -not $id; $i++) {
        Pausa 1000
        $filas = Sh "content query --uri content://media/external/images/media --projection _id:_display_name"
        foreach ($l in $filas -split "`n") { if ($l -match "_id=(\d+), _display_name=$([regex]::Escape($nombre))") { $id = $matches[1] } }
    }
    if (-not $id) { Log "  ERROR: la imagen no aparece en la galeria; ponla a mano desde $remoto"; return }

    $mime = if ($nombre -match '\.png$') { "image/png" } else { "image/jpeg" }
    Sh "am start -a android.service.wallpaper.CROP_AND_SET_WALLPAPER -d content://media/external/images/media/$id -t $mime --grant-read-uri-permission" | Out-Null
    Pausa 2500
    if ((Tap-Id "set_wallpaper_button" 3) -or (Tap-Texto $TxtBotonFondo 2)) {
        Pausa 1500
        # dialogo "inicio / bloqueo / ambas": preferir ambas
        if (-not (Tap-Texto $TxtAmbasPantallas 3)) { Tap-Texto $TxtPantallaInicio 1 | Out-Null }
        Pausa 2500
        $w = Sh "dumpsys wallpaper | grep -m1 mWhich"
        if ($w -match "mWhich=3") { Log "  OK: fondo en inicio y bloqueo" } else { Log "  AVISO: revisa el fondo ($w)" }
    } else {
        Log "  AVISO: no encontre el boton de aplicar fondo; toca 'Establecer' en la tablet"
    }
    Ir-Inicio
}

# Elementos de la lista de idiomas/paises (evita pulsar el cuadro de busqueda, que tiene el mismo texto)
# Activa los servicios de accesibilidad (p.ej. AnyDesk AD1) sin pasar por la pantalla de Ajustes
function Paso-Accesibilidad {
    $activos = @((Sh "settings get secure enabled_accessibility_services") -split ':' | Where-Object { $_ -and $_ -ne 'null' })
    foreach ($s in $ServiciosAccesibilidad) {
        $pkg = ($s -split '/')[0]
        if (-not (Sh "pm path $pkg")) { Log "Accesibilidad: $pkg no esta instalado; se omite"; continue }
        if ($activos -notcontains $s) { $activos += $s }
    }
    if (-not $activos) { return }
    Sh "settings put secure enabled_accessibility_services $($activos -join ':')" | Out-Null
    Sh "settings put secure accessibility_enabled 1" | Out-Null
    Pausa 1500
    $ahora = Sh "settings get secure enabled_accessibility_services"
    foreach ($s in $ServiciosAccesibilidad) {
        if ($ahora -split ':' -contains $s) { Log "Accesibilidad: OK $s" }
        elseif (Sh "pm path $(($s -split '/')[0])") { Log "Accesibilidad: AVISO no se pudo activar $s (activarlo a mano en Ajustes > Accesibilidad)" }
    }
}

function Find-Locale($ui, [string]$patron) {
    if (-not $ui) { return $null }
    foreach ($n in $ui.SelectNodes("//node[@resource-id='android:id/locale']")) { if ($n.text -match $patron -or $n.'content-desc' -match $patron) { return $n } }
    return $null
}
function Tap-Locale([string]$patron, [int]$intentos = 3) {
    for ($i = 0; $i -lt $intentos; $i++) {
        $n = Find-Locale (Get-Ui) $patron
        if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; return $true }
        Pausa 1000
    }
    return $false
}

function Paso-Idioma {
    if (-not $script:idioma) { return }
    $d = $Idiomas[$script:idioma]
    Log "Idioma: cambiando a $($d.Nombre)"
    $lang = $d.Locale.Split('-')[0]
    $lista = @((Sh "settings get system system_locales") -split ',' | Where-Object { $_ -and $_ -ne 'null' })
    if (-not $lista) { $lista = @(Sh "getprop persist.sys.locale") }
    if ($lista[0] -like "$lang*") { Log "  ya estaba en $($lista[0])"; return }

    Sh "am start -S -a android.settings.LOCALE_SETTINGS" | Out-Null; Pausa 2500   # -S: abrir Ajustes desde cero
    if ($lista | Where-Object { $_ -like "$lang*" }) {
        # Ya esta en la lista de idiomas: Editar > marcar los demas > Eliminar
        if (-not (Tap-Texto $TxtEditar 3)) { Log "  ERROR: no encuentro 'Editar' en Idiomas"; Ir-Inicio; return }
        Pausa 1500
        $ui = Get-Ui
        $filas = @($ui.SelectNodes("//node[contains(@resource-id,'id/label')]"))
        $cajas = @($ui.SelectNodes("//node[contains(@resource-id,'id/checkbox')]"))
        for ($i = 0; $i -lt [Math]::Min($filas.Count, $cajas.Count); $i++) {
            if ($filas[$i].text -notmatch $d.Nativo) { $c = Centro $cajas[$i]; Sh "input tap $($c.X) $($c.Y)" | Out-Null; Pausa 500 }
        }
        Tap-Texto $TxtEliminarIdioma 2 | Out-Null; Pausa 1500
        Tap-Id "android:id/button1" 2 | Out-Null
    } else {
        # No esta: Agregar un idioma > buscar > idioma > pais > Cambiar
        if (-not ((Tap-Id "add_language" 3) -or (Tap-Texto $TxtAnadirIdioma 2))) { Log "  ERROR: no encuentro 'Agregar un idioma'"; Ir-Inicio; return }
        Pausa 1500
        if ((Tap-Id "locale_search_menu" 2) -or (Tap-Texto $TxtBuscar 1)) { Pausa 800; Sh "input text $($d.Buscar)" | Out-Null; Pausa 1500 }
        if (-not (Tap-Locale $d.Idioma 3)) { Log "  ERROR: no encuentro $($d.Nombre) en la lista"; Ir-Inicio; return }
        Pausa 1500
        # pais: la lista es larga, se desplaza poco a poco hasta encontrarlo
        $s = Tamano; $hecho = $false
        for ($i = 0; $i -lt 15 -and -not $hecho; $i++) {
            $n = Find-Locale (Get-Ui) $d.Region
            if ($n) { $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null; $hecho = $true }
            elseif (-not (Find-Texto (Get-Ui) "(?i)^\s*(sugeridos|sugerencias|suggested|todas las regiones|all regions)")) { break }   # idioma sin paises
            else { Sh "input swipe $([int]($s.W*0.68)) $([int]($s.H*0.8)) $([int]($s.W*0.68)) $([int]($s.H*0.6)) 800" | Out-Null; Pausa 900 }
        }
        Pausa 1500
        # "Desea establecer ... como idioma predeterminado?" -> Cambiar
        Tap-Id "android:id/button1" 3 | Out-Null
    }
    Pausa 3000
    $actual = Sh "getprop persist.sys.locale"
    if ($actual -like "$lang*") { Log "  OK: idioma $actual" } else { Log "  AVISO: el idioma esta en '$actual'; revisalo en Ajustes > Sistema > Idiomas" }
    Ir-Inicio
}

function Paso-Web {
    # Chrome desde cero para no acumular pestanas de ejecuciones anteriores
    Sh "pm clear com.android.chrome" | Out-Null
    $urls = @($UrlsNavegador)
    for ($i = 0; $i -lt $urls.Count; $i++) {
        Log "Abriendo $($urls[$i])"
        # un identificador distinto por web hace que Chrome abra cada una en su propia pestana
        Sh "am start -W -a android.intent.action.VIEW -d $($urls[$i]) -p com.android.chrome --es com.android.browser.application_id imotion_web$i --ez create_new_tab true" | Out-Null
        # Saltar pantallas de primer uso de Chrome (aceptar, sin cuenta, sin notificaciones...)
        for ($j = 0; $j -lt 6; $j++) {
            Pausa 2500
            $ui = Get-Ui
            # botones por identificador (no dependen del idioma) y, si no, por texto
            $n = if ($ui) { $ui.SelectSingleNode("//node[contains(@resource-id,'signin_fre_dismiss_button') or contains(@resource-id,'terms_accept') or contains(@resource-id,'negative_button')]") }
            if (-not $n) { $n = Find-Texto $ui $TxtPrimerUsoNavegador }
            if (-not $n) { break }
            $c = Centro $n; Sh "input tap $($c.X) $($c.Y)" | Out-Null
        }
    }
    Pausa 2000
    $pest = (Get-Ui).SelectSingleNode("//node[contains(@resource-id,'tab_switcher_button')]")
    if ($pest) { Log "  Chrome: $($pest.'content-desc')" } else { Log "  AVISO: comprueba que las paginas se han abierto" }
}

# --- tabla de modelos: tabla.xlsx junto al script (se lee sin Excel) ---
function Leer-Tabla([string]$ruta) {
    Add-Type -AssemblyName System.IO.Compression
    $fs = [IO.File]::Open($ruta, 'Open', 'Read', 'ReadWrite')
    try {
        $zip = New-Object IO.Compression.ZipArchive($fs)
        $leer = {
            param($n) $e = $zip.GetEntry($n); if (-not $e) { return $null }
            $r = New-Object IO.StreamReader($e.Open()); try { [xml]$r.ReadToEnd() } finally { $r.Close() }
        }
        $ss = @(); $sx = & $leer "xl/sharedStrings.xml"
        if ($sx) { $ss = @($sx.sst.si | ForEach-Object { $_.InnerText }) }
        $hoja = & $leer "xl/worksheets/sheet1.xml"
        $filas = @(foreach ($row in $hoja.worksheet.sheetData.row) {
            $f = @{}
            foreach ($c in @($row.c)) {
                $col = $c.r -replace '\d', ''
                $v = if ($c.t -eq 's') { $ss[[int]$c.v] } elseif ($c.t -eq 'inlineStr') { $c.is.InnerText } else { $c.v }
                $f[$col] = "$v".Trim()
            }
            , $f
        })
    } finally { $fs.Close() }
    $cab = $filas[0]
    foreach ($f in $filas | Select-Object -Skip 1) {
        $o = [ordered]@{}
        foreach ($k in $cab.Keys) { $o[$cab[$k].ToUpper()] = $f[$k] }
        if ($o.MODELO) { [pscustomobject]$o }
    }
}

function Elegir-Preparacion($tabla) {
    Write-Host ""
    Write-Host "=== PREPARACION ===" -ForegroundColor Cyan
    Write-Host "  0) General"
    for ($i = 0; $i -lt $tabla.Count; $i++) { Write-Host ("  {0}) General + {1}" -f ($i + 1), $tabla[$i].MODELO) }
    while ($true) {
        $r = Read-Host "Elige numero [0 = General]"
        if (-not $r) { $r = "0" }
        if ($r -match '^\d+$' -and [int]$r -le $tabla.Count) { if ([int]$r -eq 0) { return $null } else { return $tabla[[int]$r - 1] } }
    }
}

function Elegir-Idioma {
    Write-Host ""
    Write-Host "=== IDIOMA ===" -ForegroundColor Cyan
    Write-Host "  Enter) Mantener el actual"
    $claves = @($Idiomas.Keys)
    for ($i = 0; $i -lt $claves.Count; $i++) { Write-Host ("  {0}) {1}" -f ($i + 1), $Idiomas[$claves[$i]].Nombre) }
    while ($true) {
        $r = Read-Host "Elige numero [Enter = mantener]"
        if (-not $r) { return $null }
        if ($r -match '^\d+$' -and [int]$r -ge 1 -and [int]$r -le $claves.Count) { return $claves[[int]$r - 1] }
    }
}

# Usa el APK de $CarpetaApks (solo lo descarga si no esta) y lee su paquete y nombre visible con aapt
function Preparar-Apk([string]$url) {
    New-Item -ItemType Directory -Force $CarpetaApks | Out-Null
    $destino = Join-Path $CarpetaApks ([IO.Path]::GetFileName(([uri]$url).AbsolutePath))
    if (Test-Path $destino) {
        Write-Host "Usando $destino"
    } else {
        Write-Host "No esta en la carpeta; descargando $url"
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $url -OutFile "$destino.tmp" -UseBasicParsing
            Move-Item -Force "$destino.tmp" $destino
        } catch {
            Remove-Item "$destino.tmp" -ErrorAction SilentlyContinue
            throw "No se pudo descargar $url : $_"
        }
    }
    $info = (& $aapt dump badging $destino 2>$null) -join "`n"
    $pkg = if ($info -match "package: name='([^']+)'") { $matches[1] }
    $lbl = if ($info -match "(?m)^application-label:'(.*)'$") { $matches[1] }
    # los plugins (p.ej. AnyDesk AD1) no tienen icono en el menu de apps
    $icono = $info -match "(?m)^launchable-activity:"
    [pscustomobject]@{ Ruta = $destino; Paquete = $pkg; Nombre = $lbl; Icono = $icono }
}

# ================== PRINCIPAL ==================

$tabla = @(Leer-Tabla $RutaTabla)
if ($PSBoundParameters.ContainsKey('Modelo')) {
    $sel = $tabla | Where-Object { $_.MODELO -eq $Modelo } | Select-Object -First 1
    if ($Modelo -ne "general" -and -not $sel) { throw "Modelo '$Modelo' no esta en la tabla ($($tabla.MODELO -join ', '))" }
} else { $sel = Elegir-Preparacion $tabla }
if ($PSBoundParameters.ContainsKey('Idioma')) {
    $script:idioma = if ($Idioma -and $Idioma -ne "no") { $Idioma } else { $null }
    if ($script:idioma -and -not $Idiomas.Contains($script:idioma)) { throw "Idioma '$Idioma' no valido ($(@($Idiomas.Keys) -join ', '))" }
} else { $script:idioma = Elegir-Idioma }

# APKs: generales + el del modelo (si tiene enlace)
$urls = @($ApksGenerales)
if ($sel -and $sel.ENLACE) { $urls += $sel.ENLACE }
$script:apks = @()
if ($Solo -contains "instalar" -or $Solo -contains "fijar") { $script:apks = @(foreach ($u in $urls) { Preparar-Apk $u }) }

# Fondo del modelo (ruta de la tabla, relativa a esta carpeta)
$script:fondo = $null
if ($sel -and $sel.FONDO) {
    $script:fondo = Join-Path $PSScriptRoot $sel.FONDO.TrimStart('\', '/')
    if (-not (Test-Path $script:fondo)) { Write-Warning "No existe el fondo $($script:fondo); se omite"; $script:fondo = $null }
}

Write-Host ""
Write-Host "Preparacion: General$(if ($sel) { ' + ' + $sel.MODELO })" -ForegroundColor Green
Write-Host "Apps:        $(($script:apks | ForEach-Object { $_.Nombre }) -join ', ')"
Write-Host "Fondo:       $(if ($script:fondo) { Split-Path $script:fondo -Leaf } else { '(sin cambios)' })"
Write-Host "Idioma:      $(if ($script:idioma) { $Idiomas[$script:idioma].Nombre } else { '(mantener)' })"
Write-Host ""

$lista = if ($Serial) { @($Serial) } else {
    & $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\tdevice$" } | ForEach-Object { ($_ -split "\t")[0] }
}
$noAut = & $adb devices | Where-Object { $_ -match "\tunauthorized$" }
if ($noAut) { Write-Warning "Tablets sin autorizar (acepta el aviso de depuracion USB en pantalla): $($noAut -join ', ')" }
if (-not $lista) { throw "No hay tablets conectadas con depuracion USB autorizada." }

foreach ($script:dev in $lista) {
    $modelo = Sh "getprop ro.product.model"; $ver = Sh "getprop ro.build.version.release"
    Log "==== $modelo (Android $ver) ===="
    Sh "input keyevent KEYCODE_WAKEUP" | Out-Null
    Sh "wm dismiss-keyguard" | Out-Null
    if ($Solo -contains "asistente") { Paso-Asistente }
    if ($Solo -contains "pantalla")  { Paso-Pantalla }
    if ($Solo -contains "apps")      { Paso-Apps }   # antes del Wi-Fi para cortar instalaciones automaticas
    if ($Solo -contains "bluetooth") { Paso-Bluetooth }
    if ($Solo -contains "wifi")      { Paso-Wifi }
    if ($Solo -contains "instalar")  { Paso-Instalar }
    if ($Solo -contains "apps")      { Paso-Apps }   # segunda pasada: Play instala apps al tener Wi-Fi
    if ($Solo -contains "limpiar")   { Paso-Limpiar }
    if ($Solo -contains "fijar")     { Paso-Fijar }
    if ($Solo -contains "fondo")     { Paso-Fondo }
    if ($Solo -contains "accesibilidad") { Paso-Accesibilidad }
    if ($Solo -contains "idioma")    { Paso-Idioma }
    if ($Solo -contains "web")       { Paso-Web }
    Log "==== terminado ===="
}
Write-Host "`nListo. Registros en $logDir"

# Aviso sonoro en el PC (espera a que acabe; si falla no importa)
if ($SonidoFinal -and (Test-Path $SonidoFinal)) {
    try {
        Add-Type -AssemblyName PresentationCore
        $mp = New-Object System.Windows.Media.MediaPlayer
        $mp.Open([uri](Resolve-Path $SonidoFinal).Path)
        for ($i = 0; $i -lt 30 -and -not $mp.NaturalDuration.HasTimeSpan; $i++) { Start-Sleep -Milliseconds 100 }
        $mp.Play()
        $dur = if ($mp.NaturalDuration.HasTimeSpan) { $mp.NaturalDuration.TimeSpan.TotalMilliseconds } else { 10000 }
        Start-Sleep -Milliseconds ([int]$dur + 300)
        $mp.Close()
    } catch { Write-Warning "No se pudo reproducir $SonidoFinal" }
}
