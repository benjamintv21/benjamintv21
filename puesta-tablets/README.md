# Puesta en marcha de tablets (Lenovo / Samsung)

Scripts de PowerShell + ADB que dejan configuradas automáticamente las tablets de I-Motion:
asistente inicial, pantalla, limpieza de apps, Wi-Fi, instalación de AnyDesk/myFitPro y la app del modelo,
fondo de pantalla, accesibilidad, idioma y pestañas de Chrome.

Instrucciones de uso completas en [LEEME.txt](LEEME.txt).

## Estructura

| Archivo / carpeta | Función |
|---|---|
| `Iniciar.bat` | Punto de entrada (doble clic). Lanza `puesta-en-marcha.ps1`. |
| `puesta-en-marcha.ps1` | Detecta la marca de cada tablet conectada y llama al script correspondiente. |
| `puesta-en-marcha-lenovo.ps1` | Proceso para Lenovo (probado en Tab TB336FU, Android 15, ZUI). |
| `puesta-en-marcha-samsung.ps1` | Proceso para Samsung (probado en Galaxy Tab A11+ SM-X230, One UI 8). |
| `config-lenovo.ps1` / `config-samsung.ps1` | Configuración: Wi-Fi, webs, apps a mantener, accesibilidad… |
| `tabla.xlsx` | Modelos: MODELO, ENLACE de descarga, FONDO. |
| `fondos/` | Fondos de pantalla por modelo. |
| `actualizador.bat` | Descarga/actualiza los APK de `APKs-para-tablet/`. |
| `herramientas/` | adb y aapt (no incluidos, ver su LEEME). |
| `APKs-para-tablet/` | APKs para instalación manual (no incluidos, ver su LEEME). |

## Pasos que ejecuta

`asistente, pantalla, apps, bluetooth, wifi, instalar, limpiar, fijar, fondo, accesibilidad, idioma, web`

Se pueden repetir solo algunos con `-Solo`, p. ej.:

```powershell
powershell -ExecutionPolicy Bypass -File puesta-en-marcha.ps1 -Modelo Imotion25 -Idioma en -Solo fondo,fijar
```

## No incluido en el repositorio

- **Clave Wi-Fi**: en `config-*.ps1` aparece `CAMBIAR_CLAVE_WIFI`; poner la real en la copia local.
- **APKs, adb/aapt, logs y capturas**: por tamaño y porque los logs contienen números de serie.
