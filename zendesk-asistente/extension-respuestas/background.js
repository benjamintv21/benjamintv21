// Captura de pantalla y OCR para content.js. El reconocimiento se ejecuta en un
// documento offscreen (offscreen.html) con Tesseract.js local, sin servicios externos.

importScripts('anonimizar.js');

const OFFSCREEN_URL = 'offscreen.html';
let creating = null;

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  if (contexts.length) return;
  creating = creating || chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['WORKERS'],
    justification: 'Ejecutar Tesseract.js (OCR) en un web worker',
  });
  try {
    await creating;
  } finally {
    creating = null;
  }
}

// ---------- Licencia ----------
// La extensión solo funciona si LICENSE_URL contiene "zen=on" (admite espacios y
// mayúsculas: "ZEN = ON"). Cualquier otro contenido la desactiva. Si no hay
// conexión, vale la última comprobación correcta durante GRACE_MS.

const LICENSE_URL = 'https://benjamintv21.github.io/benjamintv21/zendesk.txt';
const RECHECK_MS = 5 * 60 * 60 * 1000;      // se vuelve a consultar cada 5 horas
const GRACE_MS = 3 * 24 * 60 * 60 * 1000;   // sin conexión: 3 días con la última respuesta "on"

async function checkLicense() {
  const { licencia } = await chrome.storage.local.get('licencia');
  const now = Date.now();
  if (licencia && now - licencia.comprobada < RECHECK_MS) return licencia.activa;
  try {
    // ?t= evita la caché de GitHub Pages (10 min) y la del navegador.
    const res = await fetch(`${LICENSE_URL}?t=${now}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const activa = /^\s*zen\s*=\s*on\s*$/im.test(await res.text());
    await chrome.storage.local.set({ licencia: { activa, comprobada: now, ultimaOk: activa ? now : 0 } });
    return activa;
  } catch {
    return !!(licencia && licencia.ultimaOk && now - licencia.ultimaOk < GRACE_MS);
  }
}

// ---------- Subida de registros a Supabase ----------
// content.js guarda cada respuesta enviada en chrome.storage.local ("reg-…").
// Aquí se anonimiza (anonimizar.js) y se inserta en public.registros. La clave
// anon solo permite insertar (ver supabase_registros.sql). Al subirse, la copia
// local se sustituye por la anonimizada; si falla, se reintenta más tarde.

const SUPABASE_URL = 'https://xgbgnofruzjrvfalckvl.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhnYmdub2ZydXpqcnZmYWxja3ZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3NTY3MDcsImV4cCI6MjEwNjMzMjcwN30.yutrKmBLKGEDrOPisBkqqLrrr415Z4sEvmXKb-xjbqM';
let uploading = null;

async function uploadRow(row) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/registros`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  });
  // 409 = ya estaba subida (mismo id).
  if (!res.ok && res.status !== 409) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
}

function uploadPending() {
  uploading = uploading || (async () => {
    const all = await chrome.storage.local.get(null);
    const version = chrome.runtime.getManifest().version;
    for (const [k, ev] of Object.entries(all)) {
      if (!k.startsWith('reg-') || ev.subido) continue;
      const row = await anonimizarRegistro(ev, version);
      await uploadRow(row);
      await chrome.storage.local.set({ [k]: { ...row, subido: true } });
    }
  })().catch((e) => console.warn('[Respuestas Zendesk] subida pendiente:', e.message))
    .finally(() => { uploading = null; });
  return uploading;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === 'offscreen') return false; // lo atiende offscreen.js

  if (msg.type === 'licencia') {
    checkLicense().then((activa) => sendResponse({ activa }), () => sendResponse({ activa: false }));
    uploadPending(); // reintenta lo que quedara pendiente al abrir Zendesk
    return true;
  }

  if (msg.type === 'subir') {
    uploadPending().then(() => sendResponse({}));
    return true;
  }

  if (msg.type === 'capture') {
    chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' })
      .then((dataUrl) => sendResponse({ dataUrl }))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (msg.type === 'ocr') {
    ensureOffscreen()
      .then(() => chrome.runtime.sendMessage({ target: 'offscreen', type: 'ocr', image: msg.image }))
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
  return false;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'ocr' && tab && tab.id) chrome.tabs.sendMessage(tab.id, { type: 'start-ocr' }).catch(() => {});
});
