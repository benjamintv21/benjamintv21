# ===== Configuracion de la puesta en marcha (editar aqui) =====
# Todas las rutas son relativas a esta carpeta: se puede mover o copiar a otro PC.

# Tabla de modelos (columnas MODELO, ENLACE, FONDO). ENLACE vacio = solo fondo (p.ej. pilates).
# FONDO es la ruta de la imagen dentro de esta carpeta, p.ej. \fondos\I-MOTION-FONDO.jpg
$RutaTabla = "$PSScriptRoot\tabla.xlsx"

# APKs que se instalan y se colocan en el escritorio SIEMPRE (preparacion General).
$ApksGenerales = @(
    "https://download.anydesk.com/anydesk.apk",
    "https://download.anydesk.com/android/plugins/adcontrol-ad1.apk",   # plugin AD1 de AnyDesk (sin icono)
    "https://imotionems.es/v25/myFitPro.apk"
)
# Servicios de accesibilidad que se activan (paquete/servicio). Equivale a poner en ON el interruptor
# en Ajustes > Accesibilidad.  Ver el nombre de un servicio:  aapt dump xmltree app.apk AndroidManifest.xml
$ServiciosAccesibilidad = @(
    "com.anydesk.adcontrol.ad1/com.anydesk.adcontrol.AccService"   # AnyDesk AD1 (control remoto)
)
# Carpeta de los APK (la mantiene al dia actualizador.bat). Se instalan desde aqui sin descargar;
# solo se descarga el que falte.
$CarpetaApks = "$PSScriptRoot\APKs-para-tablet"

# Paginas que quedan abiertas en Chrome, cada una en su pestana (la ultima queda a la vista).
$UrlsNavegador = @(
    "https://imotionems.es/sat",
    "https://imotionems.es/apps"
)

# Apps que se mantienen. TODAS las demas que aparezcan en el menu de apps se desinstalan
# (ademas de las de $AppsQuitar). Las que instala el script se mantienen automaticamente.
$AppsMantener = @(
    "com.android.chrome",       # Chrome
    "com.android.settings",     # Ajustes
    "com.android.vending",      # Play Store
    "com.zui.camera",           # Camara
    "com.google.android.apps.nbu.files",   # Files de Google
    "com.android.documentsui",  # Archivos (sistema)
    "com.zui.filemanager",      # Gestor de archivos Lenovo
    "com.lenovo.FileBrowser2",  # Gestor de archivos Lenovo (otros modelos)
    "com.lenovo.filebrowser"
)
# Ademas se mantiene cualquier app cuyo paquete coincida con este patron (gestores de archivos).
$PatronMantener = "(?i)file|explor|documentsui"

# Idiomas que se pueden elegir al empezar (Enter = mantener el actual).
$Idiomas = [ordered]@{
#   Buscar = texto a teclear en el buscador; Idioma/Region = lo que se pulsa; Nativo = como aparece en la lista
    es = @{ Nombre = "Espanol";  Buscar = "Espa";     Idioma = "(?i)^\s*espa.{1,2}ol\s*$"; Region = "(?i)^\s*(espa.{1,2}a|estados unidos)\s*$"; Locale = "es-ES"; Nativo = "(?i)^\s*espa" }
    en = @{ Nombre = "Ingles";   Buscar = "English";  Idioma = "(?i)^\s*english\s*$";      Region = "(?i)^\s*united kingdom\s*$";             Locale = "en-GB"; Nativo = "(?i)^\s*english" }
    it = @{ Nombre = "Italiano"; Buscar = "Italiano"; Idioma = "(?i)^\s*italiano\s*$";     Region = "(?i)^\s*italia\s*$";                      Locale = "it-IT"; Nativo = "(?i)^\s*italiano" }
    fr = @{ Nombre = "Frances";  Buscar = "Fran";     Idioma = "(?i)^\s*fran.{1,2}ais\s*$"; Region = "(?i)^\s*france\s*$";                     Locale = "fr-FR"; Nativo = "(?i)^\s*fran" }
    de = @{ Nombre = "Aleman";   Buscar = "Deutsch";  Idioma = "(?i)^\s*deutsch\s*$";      Region = "(?i)^\s*deutschland\s*$";                 Locale = "de-DE"; Nativo = "(?i)^\s*deutsch" }
}

# Paquetes a quitar (se desinstalan solo para el usuario; se recuperan con reset de fabrica
# o con:  adb shell cmd package install-existing <paquete>).  Ver los instalados:  adb shell pm list packages
# Lista ajustada a Lenovo Tab TB336FU (Android 15, launcher ZUI).
# SE MANTIENEN: Chrome, Ajustes, Play Store, Camara + las apps instaladas por el script.
$AppsQuitar = @(
    "android.autoinstalls.config.Lenovo.tablet",    # instalaciones automaticas de Play (TikTok, juegos...)
    "com.zhiliaoapp.musically",                     # TikTok
    "com.vitastudio.mahjong",                       # juego
    "com.block.juggle",                             # juego
    "com.opera.browser",                            # Opera
    "cn.wps.moffice_eng",                           # WPS Office
    "com.lenovo.appdaily",                          # Lenovo App Daily (anuncios)
    "com.tblenovo.lenovowhatsnew",                  # Novedades Lenovo
    "com.tblenovo.center",                          # Lenovo Vantage
    "com.motorola.mobiledesktop",                   # Smart Connect
    "com.myscript.calculator.lenovo",               # MyScript Calculator (carpeta Appnext)
    "com.myscript.nebo.lenovo",                     # Nebo (carpeta Appnext)
    "com.zui.weather",                              # Clima
    "com.lenovo.weathercenter",                     # Clima (servicio)
    "com.zui.notes",                                # Bloc de notas
    "com.zui.recorder",                             # Grabadora
    "com.google.android.apps.youtube.kids",         # YouTube Kids
    "com.google.android.apps.kids.home",            # Kids Space
    "com.google.android.play.games",                # Play Juegos
    "com.google.android.apps.books",                # Play Libros
    "com.google.android.apps.mediahome.launcher",   # Entertainment Space
    "com.google.android.apps.maps",                 # Maps
    "com.google.android.apps.messaging",            # Mensajes
    "com.google.android.calendar",                  # Calendar
    "com.google.android.contacts",                  # Contactos
    "com.google.android.deskclock",                 # Reloj
    "com.google.android.calculator",                # Calculadora
    "com.google.android.apps.googleassistant",      # Asistente
    "com.google.android.googlequicksearchbox",      # App y barra de Google
    "com.google.android.apps.youtube.music.setupwizard",
    "com.google.android.apps.wellbeing",            # Bienestar digital
    "com.google.android.apps.restore"               # Restaurar copia (asistente)
)

# Sonido que se reproduce en el PC al terminar ($null = sin sonido)
$SonidoFinal = "$PSScriptRoot\gta.mp3"

# Red Wi-Fi (seguridad: wpa2, wpa3 u open)
$WifiSsid      = "I-Motion"
$WifiClave     = "CAMBIAR_CLAVE_WIFI"
$WifiSeguridad = "wpa2"

# Bluetooth
$ActivarBluetooth = $true

# Pantalla
$TimeoutPantallaMs   = 2147483647   # practicamente "nunca"
$MantenerEncendidaCargando = $true  # no apagar mientras esta conectada (AC/USB/inalambrica)
$DesactivarBloqueo   = $true        # quitar pantalla de bloqueo (solo si no tiene PIN)
$BrilloFijo          = 200          # 0-255, o $null para no tocar
$MostrarPorcentajeBateria = $true   # % de bateria en la barra de estado

# Textos de la pantalla (regex) que el script busca para pulsar.
$TxtBotonFondo      = "(?i)^\s*(establecer|aplicar|set wallpaper|set|apply)\s*$"
$TxtAmbasPantallas  = "(?i)ambas|inicio y (pantalla de )?bloqueo|home (screen )?and lock|home & lock|both"
$TxtPantallaInicio  = "(?i)pantalla (de )?inicio|home screen"
$TxtQuitarIcono     = "(?i)^\s*(quitar|eliminar|remove)\s*$"
$TxtCarpeta         = "(?i)^(carpeta|folder)"
$QuitarWidgets      = $true   # quitar tambien barra de Google, reloj/tiempo, etc.
$TxtTodasApps       = "(?i)^\s*(todas las (aplicaciones|apps)|all apps)\s*$"
$TxtNoEnviar        = "(?i)^\s*(no enviar|don.t send|non inviare|ne pas envoyer|nicht senden)\s*$"   # aviso de Play Protect al instalar
$TxtAnadirInicio    = "(?i)a.adir a (la )?pantalla (de )?inicio|a.adir a inicio|add to home"
$TxtAnadirIdioma    = "(?i)(a.adir|agregar) (un )?idioma|add a language"
$TxtBuscar          = "(?i)^\s*(buscar|b.squeda|search)\s*$"
$TxtEditar          = "(?i)^\s*(editar|edit|modifica|modifier|bearbeiten)\s*$"
$TxtEliminarIdioma  = "(?i)^\s*(eliminar|quitar|delete|remove|elimina|rimuovi|supprimer|l.{1,2}schen|entfernen)\s*$"
$TxtConfirmarIdioma ="(?i)^\s*(cambiar|change)\s*$"
# Pantallas de primer uso de Chrome (en varios idiomas)
$TxtPrimerUsoNavegador = "(?i)^\s*(aceptar y continuar|accept (&|and) continue|usar sin (una )?cuenta|use without an account|stay signed out|seguir sin iniciar sesi.{1,2}n|continuar sin cuenta|no,? gracias|no,? thanks|no,? grazie|non merci|nein,? danke|usa senza (un )?account|utiliser sans compte|ohne konto (nutzen|fortfahren)|entendido|got it)\s*$"
