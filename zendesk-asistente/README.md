# Zendesk · Asistente de respuestas

Extensión de Chrome para el soporte técnico en Zendesk que lee la conversación del ticket abierto y **propone respuestas del catálogo** al agente. Al pulsar una sugerencia, se escribe en la caja de texto. No usa IA generativa ni la API de Zendesk: todo funciona con el DOM de la página, un catálogo de respuestas y un modelo ligero (regresión logística) entrenado con el historial de conversaciones.

Incluye además OCR local (Tesseract.js) para copiar texto de capturas de pantalla, sugerencias de vídeos de ayuda y un circuito de reentrenamiento con los registros anonimizados que envía la propia extensión a Supabase.

## Estructura

| Ruta | Qué es |
|---|---|
| `extension-respuestas/` | Extensión principal **"Zendesk - Respuestas sugeridas"** (Manifest V3). |
| `extension-exportar-conversaciones/` | Extensión auxiliar que exporta las conversaciones de una vista de Zendesk a `.txt`, para construir el historial. |
| `analizar_conversaciones.py` | Busca frases repetidas de agentes y expresiones de clientes en las conversaciones exportadas → `analisis/`. |
| `generar_siguientes.js` | Genera `siguientes.js`: qué respuesta suele venir después de cada una. |
| `entrenar_modelo.js` | Entrena el modelo (regresión logística multiclase, AdaGrad + L2, sin dependencias) y escribe `modelo.js`. Evalúa con validación cruzada frente al sistema de palabras clave. |
| `descargar_registros.js` | Descarga de Supabase los registros anonimizados de la extensión (necesita `.env`). |
| `reentrenar.js` | Reentrena y empaqueta la extensión en `dist/zendesk-respuestas-vX.Y.Z-FECHA.zip`. |
| `generar_videos.py` | Genera `videos.js` (vídeos de ayuda y sus palabras clave) a partir de `informacion/`. |
| `generar_manuales.py` | Genera una base de conocimientos por secciones a partir de los PDF de manuales. |
| `supabase_registros.sql` | Tabla `registros` en Supabase con RLS: la clave pública solo puede **insertar**. |
| `informacion/` | Documentación de origen: manuales, listado de vídeos y la lista de lo que falta (`LEEME_que_necesito.md`). |
| `manuales_retirados/` | Base de manuales que se probó en la extensión y se retiró. |
| `.claude/commands/reentrenar.md` | Comando de Claude Code para revisar respuestas nuevas y reentrenar. |

### La extensión (`extension-respuestas/`)

- `content.js` – panel de sugerencias en el ticket abierto.
- `respuestas.js` – catálogo de respuestas (categoría, texto con variables `{nombre}`/`{ticket}`, palabras clave en varios idiomas). Se escriben en castellano y Zendesk las traduce al idioma del cliente.
- `modelo.js` – modelo entrenado (generado, no editar a mano).
- `caracteristicas.js` – extracción de características, compartida por la extensión y por el entrenamiento.
- `siguientes.js`, `videos.js` – generados por los scripts.
- `background.js`, `offscreen.*`, `ocr/` – captura de pantalla y OCR local (atajo `Alt+Shift+O`).
- `anonimizar.js` – quita correos, enlaces, IBAN, DNI/NIE, teléfonos, números largos, códigos y el nombre del cliente antes de subir registros.

## Flujo de trabajo

```text
Zendesk ──(extension-exportar-conversaciones)──▶ conversaciones/*.txt
        python analizar_conversaciones.py      ▶ analisis/ (frases comunes, secuencias.json)
        node generar_siguientes.js             ▶ extension-respuestas/siguientes.js
        node entrenar_modelo.js                ▶ extension-respuestas/modelo.js
        node reentrenar.js                     ▶ dist/zendesk-respuestas-*.zip
```

Uso diario: la extensión registra (anonimizado) qué sugerencias se mostraron, cuáles se pulsaron y las respuestas escritas a mano, y lo sube a Supabase. Para incorporar respuestas nuevas:

1. `node entrenar_modelo.js --candidatos` → `analisis/respuestas_manuales.csv` con las respuestas escritas a mano que no están en el catálogo.
2. Revisar las repetidas y añadir las aprobadas a `respuestas.js`.
3. `node reentrenar.js` → reentrena y crea el portable en `dist/`.

## Instalación de la extensión

1. Descomprimir el portable (o usar la carpeta `extension-respuestas/`).
2. Chrome → `chrome://extensions` → activar **Modo desarrollador** → **Cargar descomprimida**.
3. Abrir un ticket en `https://<subdominio>.zendesk.com/agent/...`.

## Configuración

Para descargar registros de Supabase, crear un `.env` en la raíz (no se sube al repositorio):

```env
SUPABASE_URL=https://<proyecto>.supabase.co
SUPABASE_SECRET=sb_secret_...
```

La clave secreta da acceso total a la base de datos: nunca debe ir en la extensión ni en GitHub. La extensión solo lleva la clave pública (anon), que únicamente puede insertar en `registros`.

## Requisitos

- Node.js 20.12+ (usa `process.loadEnvFile`).
- Python 3 (scripts de análisis y generación); `pdftotext` (Poppler) para `generar_manuales.py`.
- Windows PowerShell para empaquetar en `reentrenar.js` (`Compress-Archive`).

## Qué no está en el repositorio

Por privacidad no se publican las conversaciones de clientes (`conversaciones/`), los análisis derivados (`analisis/`), los registros (`registros/`), los portables generados (`dist/`) ni el `.env`.
