// Exporta las conversaciones de la vista abierta (/agent/filters/<id>) a .txt,
// una página de la vista cada vez. Usa la sesión ya iniciada en Zendesk.

(() => {
  const PER_PAGE = 100;
  const DB_NAME = 'zd-export';
  const STORE = 'handles';

  // Paréntesis de traducción automática en varios idiomas, p. ej. "(tradotto dall'IA)".
  const AI_TRANSLATION_RE =
    /\s*\((?:[^()]*\b(?:traducid[oa]|tradotto|translated|traduit|übersetzt|traduzid[oa]|vertaald|przetłumaczon\w*|traduït)\b[^()]*)\)/gi;

  // Líneas de encabezado/metadatos que no aportan nada.
  const HEADER_LABELS = [
    'Recibido por', 'Solicitante', 'Categoría del estado', 'Estado del ticket',
    'Tipo', 'Prioridad', 'Grupo', 'Agente asignado',
  ];

  // Fechas/horas al principio de una línea, p. ej. "3 dic 2026 10:15", "03/12/2026, 10:15", "10:15".
  const LEADING_DATE_RE = new RegExp(
    '^\\s*(?:' +
      '\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}(?:,?\\s*\\d{1,2}:\\d{2}(?::\\d{2})?)?' +
      '|\\d{1,2}\\s+(?:de\\s+)?[a-záéíóú]{3,10}\\.?(?:\\s+(?:de\\s+)?\\d{4})?(?:,?\\s*\\d{1,2}:\\d{2})?' +
      '|\\d{4}-\\d{2}-\\d{2}(?:[ T]\\d{2}:\\d{2}(?::\\d{2})?)?' +
      '|\\d{1,2}:\\d{2}(?::\\d{2})?' +
    ')\\s*[-–—:|]?\\s*',
    'i'
  );

  let state = { page: 1, viewId: null, running: false };
  let panel = null;

  // ---------- Carpeta de destino (File System Access API) ----------

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbSet(key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getFolder({ forcePick = false } = {}) {
    let handle = forcePick ? null : await dbGet('folder');
    if (handle) {
      const opts = { mode: 'readwrite' };
      if ((await handle.queryPermission(opts)) === 'granted') return handle;
      if ((await handle.requestPermission(opts)) === 'granted') return handle;
    }
    handle = await window.showDirectoryPicker({ id: 'zd-conversaciones', mode: 'readwrite' });
    await dbSet('folder', handle);
    return handle;
  }

  async function fileExists(dir, name) {
    try {
      await dir.getFileHandle(name);
      return true;
    } catch {
      return false;
    }
  }

  async function writeFile(dir, name, text) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  }

  // ---------- API de Zendesk ----------

  async function apiGet(url) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (res.status === 429) {
        const wait = Number(res.headers.get('Retry-After') || 10);
        log(`Límite de la API alcanzado, esperando ${wait}s…`);
        await sleep(wait * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
      return res.json();
    }
    throw new Error(`Demasiados reintentos en ${url}`);
  }

  async function getViewPage(viewId, page) {
    return apiGet(`/api/v2/views/${viewId}/tickets.json?page=${page}&per_page=${PER_PAGE}`);
  }

  async function getComments(ticketId) {
    const comments = [];
    const users = new Map();
    let url = `/api/v2/tickets/${ticketId}/comments.json?include=users&sort_order=asc`;
    while (url) {
      const data = await apiGet(url);
      comments.push(...(data.comments || []));
      for (const u of data.users || []) users.set(u.id, u);
      url = data.next_page;
    }
    return { comments, users };
  }

  // ---------- Limpieza ----------

  function cleanBody(text) {
    const lines = (text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      const trimmed = line.trim();
      // Etiqueta de encabezado: se quita la etiqueta y la línea con su valor.
      if (HEADER_LABELS.includes(trimmed)) {
        i++;
        continue;
      }
      line = line.replace(AI_TRANSLATION_RE, '').replace(LEADING_DATE_RE, '');
      out.push(line.trimEnd());
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function buildText(ticket, { comments, users }) {
    const parts = [`Ticket #${ticket.id}${ticket.subject ? ' - ' + cleanBody(ticket.subject) : ''}`, ''];
    for (const c of comments) {
      if (!c.public) continue; // las notas internas no forman parte de la conversación
      const body = cleanBody(c.plain_body || c.body);
      if (!body) continue;
      const u = users.get(c.author_id);
      const role = c.author_id === ticket.requester_id || (u && u.role === 'end-user') ? 'Cliente' : 'Agente';
      parts.push(`${role}:`, body, '');
    }
    return parts.join('\n').trim() + '\n';
  }

  // ---------- Exportación ----------

  async function exportPage() {
    if (state.running) return;
    state.running = true;
    setBusy(true);
    try {
      const dir = await getFolder();
      log(`Carpeta: ${dir.name}. Cargando página ${state.page}…`);
      const data = await getViewPage(state.viewId, state.page);
      const tickets = data.tickets || [];
      const total = data.count || 0;
      const lastPage = Math.max(1, Math.ceil(total / PER_PAGE));
      log(`Página ${state.page}/${lastPage}: ${tickets.length} tickets (total en la vista: ${total}).`);

      let saved = 0, skipped = 0, failed = 0;
      const skipExisting = panel.querySelector('#zdx-skip').checked;
      for (const [i, t] of tickets.entries()) {
        const name = `ticket_${t.id}.txt`;
        if (skipExisting && (await fileExists(dir, name))) {
          skipped++;
          continue;
        }
        try {
          const conv = await getComments(t.id);
          await writeFile(dir, name, buildText(t, conv));
          saved++;
        } catch (e) {
          failed++;
          log(`Error en #${t.id}: ${e.message}`);
        }
        setProgress(`${i + 1}/${tickets.length} — guardados ${saved}, omitidos ${skipped}, errores ${failed}`);
      }
      log(`Página ${state.page} terminada: guardados ${saved}, omitidos ${skipped}, errores ${failed}.` +
        (state.page < lastPage ? ' Pulsa "Siguiente ›" y exporta otra vez.' : ' Era la última página.'));
    } catch (e) {
      log(`Error: ${e.message}`);
    } finally {
      state.running = false;
      setBusy(false);
    }
  }

  // ---------- Panel ----------

  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'zdx-panel';
    panel.innerHTML = `
      <div style="font-weight:600;margin-bottom:6px">Exportar conversaciones</div>
      <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
        <button id="zdx-prev">‹</button>
        <span>Página <input id="zdx-page" type="number" min="1" value="1" style="width:50px"></span>
        <button id="zdx-next">›</button>
      </div>
      <label style="display:block;margin-bottom:6px"><input id="zdx-skip" type="checkbox" checked> Omitir ya guardados</label>
      <div style="display:flex;gap:6px;margin-bottom:6px">
        <button id="zdx-run" style="font-weight:600">Exportar esta página</button>
        <button id="zdx-folder">Carpeta…</button>
      </div>
      <div id="zdx-progress" style="font-size:12px;color:#555"></div>
      <div id="zdx-log" style="font-size:12px;max-height:120px;overflow:auto;margin-top:4px"></div>`;
    Object.assign(panel.style, {
      position: 'fixed', right: '16px', bottom: '16px', zIndex: 99999, width: '280px',
      background: '#fff', color: '#222', border: '1px solid #ccc', borderRadius: '8px',
      padding: '10px', boxShadow: '0 4px 16px rgba(0,0,0,.2)', font: '13px system-ui, sans-serif',
    });
    document.body.appendChild(panel);

    const pageInput = panel.querySelector('#zdx-page');
    const setPage = (p) => { state.page = Math.max(1, p); pageInput.value = state.page; };
    pageInput.onchange = () => setPage(parseInt(pageInput.value, 10) || 1);
    panel.querySelector('#zdx-prev').onclick = () => setPage(state.page - 1);
    panel.querySelector('#zdx-next').onclick = () => setPage(state.page + 1);
    panel.querySelector('#zdx-run').onclick = exportPage;
    panel.querySelector('#zdx-folder').onclick = async () => {
      try {
        const dir = await getFolder({ forcePick: true });
        log(`Carpeta seleccionada: ${dir.name}`);
      } catch (e) {
        log(`Error: ${e.message}`);
      }
    };
  }

  function log(msg) {
    const el = panel && panel.querySelector('#zdx-log');
    if (!el) return;
    const line = document.createElement('div');
    line.textContent = msg;
    el.appendChild(line);
    el.scrollTop = el.scrollHeight;
  }

  function setProgress(msg) {
    panel.querySelector('#zdx-progress').textContent = msg;
  }

  function setBusy(busy) {
    for (const b of panel.querySelectorAll('button')) b.disabled = busy;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // Zendesk es una SPA: mostrar el panel solo en páginas de vista.
  function syncWithLocation() {
    const m = location.pathname.match(/\/agent\/filters\/(\d+)/);
    if (m) {
      if (!panel) buildPanel();
      if (state.viewId !== m[1]) {
        state.viewId = m[1];
        state.page = 1;
        panel.querySelector('#zdx-page').value = 1;
      }
      panel.style.display = '';
    } else if (panel) {
      panel.style.display = 'none';
    }
  }

  syncWithLocation();
  setInterval(syncWithLocation, 1000);
})();
