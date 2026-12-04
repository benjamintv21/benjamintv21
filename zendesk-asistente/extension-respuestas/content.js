// Panel de respuestas sugeridas en el ticket abierto. Solo lee la página (DOM):
// no usa IA generativa ni la API de Zendesk. El catálogo está en respuestas.js,
// las secuencias habituales (qué respuesta suele venir después) en siguientes.js
// y el modelo entrenado con el historial (entrenar_modelo.js) en modelo.js.

(() => {
  const SEL = {
    log: '[data-test-id="omni-log-container"]',
    item: '[data-test-id="omni-log-comment-item"]',
    sender: '[data-test-id="omni-log-item-sender"]',
    agentBadge: '[data-test-id="omni-log-avatar-badge-AgentBadge"]',
    content: '[data-test-id="omni-log-message-content"]',
    userLink: '[data-test-id="omni-log-comment-user-link"]',
  };
  const MAX_SUGGESTIONS = 6;
  const STORAGE_KEY = 'zdr-collapsed';

  let panel = null;
  let lastSignature = '';
  let lastEditor = null;
  let context = { nombre: '', ticket: '' };

  // ---------- Lectura de la conversación ----------

  const isVisible = (el) => !!(el && el.offsetParent !== null);

  function normalize(text) {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[’`´]/g, "'")
      .replace(/\s+/g, ' ');
  }

  function messageText(item) {
    const content = item.querySelector(SEL.content);
    if (!content) return '';
    const clone = content.cloneNode(true);
    // Quitar enlaces/botones tipo "Mostrar mensaje en español".
    clone.querySelectorAll('a, button').forEach((el) => el.remove());
    return clone.textContent.trim();
  }

  // Devuelve los mensajes del cliente desde la última respuesta del agente
  // (o los dos últimos si el agente fue el último en escribir) y el texto de
  // ese último mensaje del agente.
  function readConversation() {
    const log = [...document.querySelectorAll(SEL.log)].find(isVisible);
    if (!log) return null;
    const messages = [];
    let isAgent = false;
    let name = '';
    for (const item of log.querySelectorAll(SEL.item)) {
      // Los mensajes seguidos del mismo autor solo llevan cabecera en el primero.
      if (item.querySelector(SEL.sender)) {
        isAgent = !!item.querySelector(SEL.agentBadge);
        if (!isAgent) {
          const link = item.querySelector(SEL.userLink);
          name = link ? link.textContent.trim() : name;
        }
      }
      const text = messageText(item);
      if (text) messages.push({ isAgent, text });
    }
    let i = messages.length;
    while (i > 0 && !messages[i - 1].isAgent) i--;
    let recent = messages.slice(i).filter((m) => !m.isAgent);
    const consecutivo = !recent.length;
    if (consecutivo) recent = messages.filter((m) => !m.isAgent).slice(-2);
    const lastAgent = [...messages].reverse().find((m) => m.isAgent);
    return {
      recent, consecutivo, total: messages.length, name,
      agentCount: messages.filter((m) => m.isAgent).length,
      lastAgentText: lastAgent ? lastAgent.text : '',
      allText: messages.map((m) => m.text).join(' '),
    };
  }

  // ---------- Reconocer la última respuesta del agente ----------

  const label = (r) => r.titulo || r.texto;
  const matchKey = (t) => normalize(t).replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();
  const patterns = RESPUESTAS.map((r) =>
    [matchKey(r.texto).slice(0, 40), ...(r.alias || []).map(matchKey)].filter((p) => p.length > 8));

  function identify(text) {
    const k = matchKey(text);
    let best = -1, bestLen = 0;
    patterns.forEach((ps, i) => ps.forEach((p) => {
      if (k.includes(p) && p.length > bestLen) { best = i; bestLen = p.length; }
    }));
    return best;
  }

  // Lo que se insertó con el panel en cada ticket: más fiable que reconocer el
  // texto, porque en pantalla aparece traducido al idioma del cliente.
  function rememberInserted(idx) {
    try { sessionStorage.setItem(`zdr-last-${context.ticket}`, String(idx)); } catch {}
  }

  function lastResponseIdx(conv) {
    const byText = identify(conv.lastAgentText);
    if (byText >= 0) return byText;
    try {
      const v = sessionStorage.getItem(`zdr-last-${context.ticket}`);
      return v === null ? -1 : Number(v);
    } catch {
      return -1;
    }
  }

  // ---------- Sugerencias ----------

  const keyRegexCache = new Map();
  function keyRegex(key) {
    if (!keyRegexCache.has(key)) {
      const prefix = key.endsWith('*');
      const k = normalize(prefix ? key.slice(0, -1) : key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      keyRegexCache.set(key, new RegExp(`(^|[^a-z0-9])${k}${prefix ? '' : '(?![a-z0-9])'}`));
    }
    return keyRegexCache.get(key);
  }

  // "a+b": tienen que aparecer todas las partes, en cualquier orden.
  const keyMatches = (key, text) => key.split('+').every((part) => keyRegex(part.trim()).test(text));

  // ---------- Vídeos ----------
  // Cada vídeo (videos.js) se ofrece como respuesta propia, y las respuestas con
  // `video: 'nombre'` llevan el enlace dentro del texto.

  // Etiquetas del catálogo antes de añadir los enlaces de vídeo al texto: son las
  // que usan siguientes.js y modelo.js.
  const BASE_LABELS = RESPUESTAS.map(label);

  const VIDEO_BY_NAME = new Map((typeof VIDEOS !== 'undefined' ? VIDEOS : []).map((v) => [v.nombre, v]));
  const MAX_VIDEO_SUGGESTIONS = 2;

  for (const r of RESPUESTAS) {
    const v = r.video && VIDEO_BY_NAME.get(r.video);
    if (v) r.texto += `\n\nEn este vídeo se explica cómo hacerlo: ${v.url}`;
  }
  for (const v of VIDEO_BY_NAME.values()) {
    RESPUESTAS.push({
      categoria: 'Vídeos tutoriales',
      titulo: `🎬 ${v.titulo}${v.dispositivo ? ` (${v.dispositivo.trim()})` : ''}`,
      texto: `Te dejo un vídeo donde se explica: ${v.titulo}\n${v.url}`,
      claves: v.claves,
      esVideo: true,
      ayuda: v.cuando,
    });
  }

  // ---------- Modelo entrenado (modelo.js) ----------
  // Regresión logística: probabilidad de cada respuesta del catálogo según las
  // palabras del cliente y la respuesta anterior (caracteristicas.js).

  const HAS_MODEL = typeof MODELO !== 'undefined' && typeof caracteristicas === 'function';
  const MODEL_IDX = HAS_MODEL ? MODELO.clases.map((l) => BASE_LABELS.indexOf(l)) : [];
  const MIN_PROB = 0.01;

  function modelProbabilities(recent, prevIdx, consecutivo) {
    const prevLabel = BASE_LABELS[prevIdx] || '';
    const feats = caracteristicas(recent.map((m) => m.text), prevLabel, consecutivo, MODELO.opciones)
      .filter((f) => MODELO.pesos[f]);
    const x = feats.length ? 1 / Math.sqrt(feats.length) : 0;
    const s = MODELO.sesgo.slice();
    for (const f of feats) {
      const row = MODELO.pesos[f];
      for (let k = 0; k < row.length; k += 2) s[row[k]] += row[k + 1] * x;
    }
    const max = Math.max(...s);
    const e = s.map((v) => Math.exp(v - max));
    const sum = e.reduce((a, v) => a + v, 0);
    return e.map((v) => v / sum);
  }

  // Misma puntuación que entrenar_modelo.js (con la que se midieron los aciertos):
  // palabras clave + secuencias + MODELO.mezcla × probabilidad del modelo.
  function suggest(recent, prevIdx, consecutivo) {
    const scores = new Map();
    if (recent.length) {
      const last = normalize(recent[recent.length - 1].text);
      const earlier = normalize(recent.slice(0, -1).map((m) => m.text).join(' '));
      RESPUESTAS.forEach((r, idx) => {
        let score = 0;
        for (const key of new Set(r.claves)) {
          if (keyMatches(key, last)) score += 2; // el último mensaje pesa más
          else if (keyMatches(key, earlier)) score += 1;
        }
        if (score > 0) scores.set(idx, score);
      });
    }
    // Lo que suele venir después de la última respuesta enviada.
    if (prevIdx >= 0 && typeof SIGUIENTES !== 'undefined') {
      (SIGUIENTES[BASE_LABELS[prevIdx]] || []).forEach((l, rank) => {
        const idx = BASE_LABELS.indexOf(l);
        if (idx >= 0) scores.set(idx, (scores.get(idx) || 0) + 3 - rank * 0.5);
      });
    }
    if (HAS_MODEL && (recent.length || prevIdx >= 0)) {
      const weight = MODELO.mezcla || 1;
      if (!MODELO.mezcla) scores.clear(); // el modelo solo funcionaba mejor sin mezclar
      modelProbabilities(recent, prevIdx, consecutivo).forEach((p, c) => {
        const idx = MODEL_IDX[c];
        if (idx >= 0 && p >= MIN_PROB) scores.set(idx, (scores.get(idx) || 0) + weight * p);
      });
    }
    let videos = 0;
    return [...scores.entries()]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .filter(([idx]) => !RESPUESTAS[idx].esVideo || ++videos <= MAX_VIDEO_SUGGESTIONS)
      .slice(0, MAX_SUGGESTIONS)
      .map(([idx]) => idx);
  }

  function fill(text) {
    const firstName = (context.nombre || '').split(/\s+/)[0] || '';
    return text
      .replace(/\{ticket\}/g, context.ticket)
      .replace(/\{nombre\}/g, firstName)
      .replace(/Hola ,/g, 'Hola,');
  }

  // ---------- Escribir en la caja de texto ----------

  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el && (el.isContentEditable || el.tagName === 'TEXTAREA') && !(panel && panel.contains(el))) {
      lastEditor = el;
    }
  });

  function findEditor() {
    if (lastEditor && document.contains(lastEditor) && isVisible(lastEditor)) return lastEditor;
    // La caja de respuesta es el editor visible situado más abajo en la pantalla.
    const editors = [...document.querySelectorAll('[contenteditable="true"], textarea')]
      .filter((el) => isVisible(el) && !(panel && panel.contains(el)));
    editors.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return editors[0] || null;
  }

  function editorText(el) {
    return el.tagName === 'TEXTAREA' ? el.value : el.textContent;
  }

  function insert(text) {
    const editor = findEditor();
    if (!editor) {
      copyFallback(text, 'No encuentro la caja de texto (¿el ticket está cerrado?).');
      return;
    }
    editor.focus();
    if (editor.tagName === 'TEXTAREA') {
      const pos = editor.selectionEnd ?? editor.value.length;
      editor.setRangeText(text, pos, pos, 'end');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // Colocar el cursor al final si no está dentro del editor.
    const sel = window.getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const before = editorText(editor);
    // 1) Pegado simulado: los editores enriquecidos respetan los saltos de línea.
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    if (editorText(editor) !== before) return;
    // 2) Inserción como si se escribiera.
    if (document.execCommand('insertText', false, text) && editorText(editor) !== before) return;
    copyFallback(text, 'No he podido escribir en la caja.');
  }

  function copyFallback(text, reason) {
    navigator.clipboard.writeText(text).then(
      () => toast(`${reason} Copiado al portapapeles: pégalo con Ctrl+V.`),
      () => toast(reason)
    );
  }

  // ---------- Panel ----------

  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'zdr-panel';
    panel.innerHTML = `
      <div class="zdr-head">
        <span>Respuestas <button class="zdr-reload" title="Recargar sugerencias de esta conversación">⟳</button></span>
        <span>
          <button class="zdr-ocr-start" title="OCR: selecciona una zona de la pantalla y copia su texto (Alt+Shift+O)">OCR</button>
          <button class="zdr-toggle" title="Plegar/desplegar">–</button>
        </span>
      </div>
      <div class="zdr-ocr" hidden>
        <div class="zdr-title">Texto reconocido</div>
        <div class="zdr-ocr-status"></div>
        <textarea class="zdr-ocr-text" rows="5"></textarea>
        <div class="zdr-ocr-actions">
          <button class="zdr-btn zdr-ocr-copy">Copiar</button>
          <button class="zdr-btn zdr-ocr-insert">Escribir en la respuesta</button>
          <button class="zdr-btn zdr-ocr-close">Cerrar</button>
        </div>
      </div>
      <div class="zdr-body">
        <div class="zdr-title">Sugeridas
          <button class="zdr-more" title="Ver otras 3 sugerencias" hidden>+</button>
        </div>
        <div class="zdr-suggested"></div>
        <input class="zdr-search" type="search" placeholder="Buscar respuesta…">
        <div class="zdr-all"></div>
        <div class="zdr-toast"></div>
        <div class="zdr-log" title="Cada respuesta enviada se anonimiza y se sube a Supabase para reentrenar el modelo. Exportar descarga una copia local.">
          Aprendizaje: <b class="zdr-log-n">0</b> respuestas guardadas
          <button class="zdr-log-export">Exportar</button>
        </div>
      </div>`;
    const style = document.createElement('style');
    style.textContent = `
      #zdr-panel { position: fixed; top: 4px; right: 64px; z-index: 99999; width: 300px;
        max-height: 63vh; display: flex; flex-direction: column; background: #fff; color: #2f3941;
        border: 1px solid #d8dcde; border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,.18);
        font: 13px/1.35 system-ui, sans-serif; }
      #zdr-panel .zdr-head { display: flex; justify-content: space-between; align-items: center;
        padding: 6px 10px; font-weight: 600; background: #f8f9f9; border-bottom: 1px solid #e9ebed;
        border-radius: 8px 8px 0 0; cursor: default; }
      #zdr-panel .zdr-toggle { border: 0; background: none; font-size: 16px; cursor: pointer; }
      #zdr-panel .zdr-body { padding: 8px 10px; overflow: auto; }
      #zdr-panel.collapsed .zdr-body { display: none; }
      #zdr-panel .zdr-title { font-size: 11px; text-transform: uppercase; color: #68737d; margin: 2px 0 4px; }
      #zdr-panel .zdr-btn { display: block; width: 100%; text-align: left; margin: 0 0 4px; padding: 5px 7px;
        border: 1px solid #d8dcde; border-radius: 6px; background: #fff; cursor: pointer; font: inherit; }
      #zdr-panel .zdr-btn:hover { background: #edf7ff; border-color: #1f73b7; }
      #zdr-panel .zdr-suggested .zdr-btn { background: #f3fbf5; border-color: #9fd8b2; }
      #zdr-panel .zdr-key { display: inline-block; min-width: 24px; margin-right: 5px; padding: 0 3px;
        border: 1px solid #9fd8b2; border-radius: 3px; background: #fff; color: #3a7d53;
        font: 600 9px/1.5 ui-monospace, monospace; text-align: center; vertical-align: middle; }
      #zdr-panel .zdr-more { border: 1px solid #9fd8b2; background: #f3fbf5; color: #2f3941; border-radius: 4px;
        font: 600 11px system-ui, sans-serif; line-height: 1; padding: 1px 6px; margin-left: 4px; cursor: pointer; }
      #zdr-panel .zdr-more[hidden] { display: none; }
      #zdr-panel .zdr-more:hover { background: #e3f4e8; }
      #zdr-panel .zdr-empty { color: #87929d; font-style: italic; margin-bottom: 6px; }
      #zdr-panel .zdr-search { width: 100%; box-sizing: border-box; margin: 6px 0; padding: 5px 7px;
        border: 1px solid #d8dcde; border-radius: 6px; font: inherit; }
      #zdr-panel details { margin-bottom: 4px; }
      #zdr-panel summary { cursor: pointer; font-weight: 600; padding: 2px 0; }
      #zdr-panel .zdr-toast { color: #ad5918; font-size: 12px; min-height: 0; }
      #zdr-panel .zdr-log { margin-top: 6px; padding-top: 6px; border-top: 1px solid #e9ebed; font-size: 11px; color: #68737d; }
      #zdr-panel .zdr-log-export { border: 1px solid #d8dcde; background: #fff; border-radius: 4px; font: 11px system-ui, sans-serif;
        padding: 0 6px; margin-left: 4px; cursor: pointer; }
      #zdr-panel .zdr-ocr-start { border: 1px solid #1f73b7; color: #1f73b7; background: #fff; border-radius: 4px;
        font: 600 11px system-ui, sans-serif; padding: 1px 6px; margin-right: 4px; cursor: pointer; }
      #zdr-panel .zdr-reload { border: 0; background: none; color: #1f73b7; font-size: 15px; line-height: 1;
        cursor: pointer; padding: 0 4px; margin-left: 2px; }
      #zdr-panel .zdr-reload:hover { color: #144a75; }
      #zdr-panel .zdr-reload.spin { animation: zdr-spin .5s linear; }
      @keyframes zdr-spin { to { transform: rotate(360deg); } }
      #zdr-panel .zdr-ocr { padding: 8px 10px; border-bottom: 1px solid #e9ebed; }
      #zdr-panel .zdr-ocr[hidden] { display: none; }
      #zdr-panel .zdr-ocr-status { font-size: 12px; color: #68737d; }
      #zdr-panel .zdr-ocr-text { width: 100%; box-sizing: border-box; font: 12px/1.35 ui-monospace, monospace;
        border: 1px solid #d8dcde; border-radius: 6px; padding: 5px; margin: 4px 0; resize: vertical; }
      #zdr-panel .zdr-ocr-actions { display: flex; gap: 4px; }
      #zdr-panel .zdr-ocr-actions .zdr-btn { width: auto; flex: 1; text-align: center; padding: 4px; }
      #zdr-ocr-overlay { position: fixed; inset: 0; z-index: 100000; cursor: crosshair;
        background: rgba(0,0,0,.15); }
      #zdr-ocr-overlay .zdr-sel { position: fixed; border: 2px dashed #1f73b7; background: rgba(31,115,183,.08); }
      #zdr-ocr-overlay .zdr-hint { position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
        background: #2f3941; color: #fff; padding: 6px 12px; border-radius: 6px; font: 13px system-ui, sans-serif; }`;
    document.head.appendChild(style);
    document.body.appendChild(panel);

    panel.querySelector('.zdr-toggle').onclick = () => setCollapsed(!panel.classList.contains('collapsed'));
    panel.querySelector('.zdr-search').oninput = renderAll;
    panel.querySelector('.zdr-ocr-start').onclick = startOcr;
    panel.querySelector('.zdr-log-export').onclick = exportLog;
    updateLogCount();
    panel.querySelector('.zdr-reload').onclick = (e) => {
      const btn = e.currentTarget;
      btn.classList.remove('spin');
      void btn.offsetWidth; // reiniciar la animación
      btn.classList.add('spin');
      reload();
    };
    panel.querySelector('.zdr-ocr-close').onclick = () => (panel.querySelector('.zdr-ocr').hidden = true);
    panel.querySelector('.zdr-ocr-copy').onclick = () => {
      navigator.clipboard.writeText(panel.querySelector('.zdr-ocr-text').value).then(
        () => (panel.querySelector('.zdr-ocr-status').textContent = 'Copiado al portapapeles.'),
        () => (panel.querySelector('.zdr-ocr-status').textContent = 'No se ha podido copiar.')
      );
    };
    panel.querySelector('.zdr-ocr-insert').onclick = () => insert(panel.querySelector('.zdr-ocr-text').value);
    // Que los clics en el panel no quiten el foco/cursor de la caja de texto.
    panel.addEventListener('mousedown', (e) => {
      if (e.target.closest('.zdr-btn')) e.preventDefault();
    });

    let collapsed = false;
    try { collapsed = localStorage.getItem(STORAGE_KEY) === '1'; } catch {}
    setCollapsed(collapsed);
    renderAll();
  }

  function setCollapsed(collapsed) {
    panel.classList.toggle('collapsed', collapsed);
    panel.querySelector('.zdr-toggle').textContent = collapsed ? '+' : '–';
    try { localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0'); } catch {}
  }

  function button(idx) {
    const r = RESPUESTAS[idx];
    const b = document.createElement('button');
    b.className = 'zdr-btn';
    const text = label(r);
    b.textContent = text.length > 90 ? text.slice(0, 87) + '…' : text;
    b.title = (r.ayuda ? `Cuándo usarlo: ${r.ayuda}\n\n` : '') + fill(r.texto);
    b.onclick = () => {
      insert(fill(r.texto));
      rememberInserted(idx);
      noteClick(idx);
    };
    return b;
  }

  // Se muestran las 3 primeras; el botón + revela las siguientes 3 (si las hay).
  // Las tres primeras se insertan también con F10, F11 y F12.
  const SHOWN_SUGGESTIONS = 3;
  // Alt+Z/X/C: las teclas F las captura el navegador (F11/F12) o scripts externos (AHK).
  const SUGGESTION_KEYS = ['z', 'x', 'c'];
  const KEY_LABELS = ['Alt+Z', 'Alt+X', 'Alt+C'];
  let keyButtons = []; // botones de las sugeridas visibles, por orden (para las teclas)

  function suggestionButton(idx, pos) {
    const b = button(idx);
    if (pos < SUGGESTION_KEYS.length) {
      const key = document.createElement('span');
      key.className = 'zdr-key';
      key.textContent = KEY_LABELS[pos];
      b.insertBefore(key, b.firstChild);
      keyButtons[pos] = b;
    }
    return b;
  }

  function renderSuggested(list) {
    const box = panel.querySelector('.zdr-suggested');
    const more = panel.querySelector('.zdr-more');
    box.replaceChildren();
    keyButtons = [];
    more.hidden = true;
    if (!list.length) {
      const p = document.createElement('div');
      p.className = 'zdr-empty';
      p.textContent = 'Sin sugerencias para el último mensaje.';
      box.appendChild(p);
      return;
    }
    list.slice(0, SHOWN_SUGGESTIONS).forEach((idx, pos) => box.appendChild(suggestionButton(idx, pos)));
    const rest = list.slice(SHOWN_SUGGESTIONS);
    more.hidden = !rest.length;
    more.onclick = () => {
      more.hidden = true;
      rest.forEach((idx) => box.appendChild(button(idx)));
    };
  }

  // Alt+Z/X/C insertan la 1ª, 2ª y 3ª sugerencia, en un ticket con el panel visible.
  const KEY_CODES = ['KeyZ', 'KeyX', 'KeyC'];
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let pos = KEY_CODES.indexOf(e.code);
    if (pos < 0) pos = SUGGESTION_KEYS.indexOf((e.key || '').toLowerCase());
    if (pos < 0) return;
    if (!panel || panel.style.display === 'none' || !licenciaActiva) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const b = keyButtons[pos];
    if (b) b.click();
    else toast('No hay sugerencia para esa tecla.');
  }, true);

  function renderAll() {
    const q = normalize(panel.querySelector('.zdr-search').value.trim());
    const box = panel.querySelector('.zdr-all');
    box.replaceChildren();
    const groups = new Map();
    RESPUESTAS.forEach((r, idx) => {
      if (q && !normalize(`${r.titulo || ''} ${r.texto} ${r.categoria}`).includes(q)) return;
      if (!groups.has(r.categoria)) groups.set(r.categoria, []);
      groups.get(r.categoria).push(idx);
    });
    for (const [cat, items] of groups) {
      const d = document.createElement('details');
      d.open = !!q;
      const s = document.createElement('summary');
      s.textContent = `${cat} (${items.length})`;
      d.appendChild(s);
      items.forEach((idx) => d.appendChild(button(idx)));
      box.appendChild(d);
    }
  }

  function toast(msg) {
    const el = panel.querySelector('.zdr-toast');
    el.textContent = msg;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (el.textContent = ''), 6000);
  }

  // ---------- OCR ----------
  // Se selecciona una zona de la pantalla, background.js captura la pestaña y
  // el recorte se reconoce con Tesseract.js local (offscreen.js).

  let ocrRunning = false;

  function selectRegion() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.id = 'zdr-ocr-overlay';
      overlay.innerHTML = '<div class="zdr-hint">Arrastra para seleccionar el texto · Esc para cancelar</div><div class="zdr-sel" hidden></div>';
      document.body.appendChild(overlay);
      const sel = overlay.querySelector('.zdr-sel');
      let start = null;

      const finish = (rect) => {
        overlay.remove();
        document.removeEventListener('keydown', onKey, true);
        resolve(rect);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        }
      };
      const box = (e) => ({
        x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY),
        w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y),
      });
      overlay.addEventListener('mousedown', (e) => {
        e.preventDefault();
        start = { x: e.clientX, y: e.clientY };
      });
      overlay.addEventListener('mousemove', (e) => {
        if (!start) return;
        const b = box(e);
        Object.assign(sel.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
        sel.hidden = false;
      });
      overlay.addEventListener('mouseup', (e) => {
        if (!start) return;
        const b = box(e);
        finish(b.w > 5 && b.h > 5 ? b : null);
      });
      document.addEventListener('keydown', onKey, true);
    });
  }

  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  // Recortes mucho más altos que anchos suelen ser texto girado (fotos en
  // vertical): se prueban también girados 90° a cada lado y se queda el de
  // mayor confianza del OCR.
  const VERTICAL_RATIO = 2.5;

  async function crop(dataUrl, rect) {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const ratio = img.naturalWidth / window.innerWidth; // la captura va a resolución real de pantalla
    const sw = Math.round(rect.w * ratio), sh = Math.round(rect.h * ratio);
    const src = document.createElement('canvas');
    src.width = sw;
    src.height = sh;
    src.getContext('2d').drawImage(img, rect.x * ratio, rect.y * ratio, sw, sh, 0, 0, sw, sh);

    const candidates = [{ angle: 0, image: render(src, 0) }];
    if (sh / sw >= VERTICAL_RATIO) {
      candidates.push({ angle: 90, image: render(src, 90) }, { angle: 270, image: render(src, 270) });
    }
    return candidates;
  }

  // Gira (0/90/270) y amplía los recortes pequeños, que el OCR lee mejor.
  function render(src, angle) {
    const turned = angle % 180 !== 0;
    const w = turned ? src.height : src.width;
    const h = turned ? src.width : src.height;
    let scale = w < 1000 ? Math.min(3, 1000 / w) : 1;
    scale = Math.min(scale, 4000 / Math.max(w, h)) || 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return canvas.toDataURL('image/png');
  }

  async function startOcr() {
    if (ocrRunning || !panel) return;
    ocrRunning = true;
    const box = panel.querySelector('.zdr-ocr');
    const status = panel.querySelector('.zdr-ocr-status');
    const output = panel.querySelector('.zdr-ocr-text');
    try {
      panel.style.visibility = 'hidden';
      const rect = await selectRegion();
      if (!rect) return;
      await nextFrame(); // que el recuadro de selección no salga en la captura
      const shot = await chrome.runtime.sendMessage({ type: 'capture' });
      if (!shot || shot.error) throw new Error(shot ? shot.error : 'sin respuesta');
      panel.style.visibility = '';
      box.hidden = false;
      output.value = '';
      status.textContent = 'Reconociendo texto… (la primera vez tarda unos segundos)';
      const candidates = await crop(shot.dataUrl, rect);
      let best = null;
      for (const c of candidates) {
        const res = await chrome.runtime.sendMessage({ type: 'ocr', image: c.image });
        if (!res || res.error) throw new Error(res ? res.error : 'sin respuesta');
        if (!best || res.confidence > best.confidence) best = { ...res, angle: c.angle };
      }
      output.value = best.text.replace(/\n{3,}/g, '\n\n').trim();
      const turned = best.angle ? ` Texto vertical detectado (girado ${best.angle}°).` : '';
      status.textContent = output.value
        ? `Revisa el texto antes de usarlo.${turned}`
        : 'No se ha encontrado texto en la zona.';
      output.focus();
      output.select();
    } catch (e) {
      box.hidden = false;
      status.textContent = `Error en el OCR: ${e.message}`;
    } finally {
      panel.style.visibility = '';
      ocrRunning = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'start-ocr' && panel && panel.style.display !== 'none') startOcr();
  });

  // Justo debajo de la barra del traductor de la conversación, con el mismo
  // margen derecho. Si no está (traductor cerrado), arriba a la derecha del log.
  function positionPanel() {
    const anchor =
      [...document.querySelectorAll('[data-test-id="conversation-translator-language-detection-prompt"]')].find(isVisible) ||
      [...document.querySelectorAll(SEL.log)].find(isVisible);
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const isLog = anchor.matches(SEL.log);
    panel.style.top = `${Math.round(isLog ? rect.top + 4 : rect.bottom + 4)}px`;
    panel.style.right = `${Math.round(document.documentElement.clientWidth - rect.right + (isLog ? 16 : 0))}px`;
  }

  // Botón ⟳: vuelve a leer la conversación desde cero aunque no haya cambiado.
  function reload() {
    lastSignature = '';
    panel.querySelector('.zdr-search').value = '';
    tick();
    toast('Sugerencias recargadas.');
  }

  // ---------- Registro para reentrenar el modelo ----------
  // Por cada respuesta enviada se guarda, solo en este navegador
  // (chrome.storage.local), lo que veía el agente: mensajes del cliente,
  // respuesta anterior, sugerencias, cuáles pulsó y el texto enviado.
  // "Exportar" lo descarga y entrenar_modelo.js lo recoge de Descargas.
  // El envío se detecta cuando aparece un mensaje nuevo del agente en el log
  // con algo escrito antes en la caja de texto de ese ticket.

  const LOG_PREFIX = 'reg-';
  // Avisos en la consola para diagnosticar el registro (F12 en la pestaña de Zendesk).
  const ZDR_DEBUG = true;
  const ticketStates = new Map(); // ticket -> { agentCount, draft, clicked, snapshot }
  const currentTicket = () => (location.pathname.match(/\/agent\/tickets\/(\d+)/) || [])[1];
  const labelOf = (idx) => BASE_LABELS[idx] || label(RESPUESTAS[idx]);

  function ticketState(ticket) {
    if (!ticketStates.has(ticket)) ticketStates.set(ticket, { agentCount: null, draft: '', clicked: [], snapshot: null });
    return ticketStates.get(ticket);
  }

  // Último texto no vacío de la caja: al enviar, Zendesk la vacía.
  function noteDraft() {
    const ticket = currentTicket();
    const editor = findEditor();
    const text = editor ? editorText(editor).trim() : '';
    if (ticket && text) ticketState(ticket).draft = text;
  }
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el && (el.isContentEditable || el.tagName === 'TEXTAREA') && !(panel && panel.contains(el))) noteDraft();
  }, true);

  function noteClick(idx) {
    const ticket = currentTicket();
    if (!ticket) return;
    ticketState(ticket).clicked.push({ label: labelOf(idx), texto: fill(RESPUESTAS[idx].texto) });
    setTimeout(noteDraft, 300); // el pegado simulado no siempre lanza "input"
  }

  function saveEvent(ticket, st) {
    const compact = (t) => normalize(t).replace(/\s+/g, '');
    const origen = !st.clicked.length ? 'manual'
      : compact(st.draft) === compact(st.clicked.map((c) => c.texto).join('')) ? 'clic' : 'clic-editado';
    const id = `${ticket}-${Date.now()}`;
    const event = {
      id, fecha: new Date().toISOString(), ticket, ...st.snapshot,
      elegidas: [...new Set(st.clicked.map((c) => c.label))], origen, texto: st.draft,
      nombre: context.nombre, // solo local: sirve para quitarlo del texto al anonimizar
    };
    if (ZDR_DEBUG) console.info(`[Respuestas Zendesk] respuesta registrada (origen: ${origen})`, event.texto);
    try {
      chrome.storage.local.set({ [LOG_PREFIX + id]: event })
        .then(() => chrome.runtime.sendMessage({ type: 'subir' }))
        .then(updateLogCount, updateLogCount);
      updateLogCount();
    } catch {} // extensión recargada: esta pestaña ya no puede guardar
  }

  async function loadLog() {
    const all = await chrome.storage.local.get(null);
    return Object.entries(all).filter(([k]) => k.startsWith(LOG_PREFIX)).map(([, v]) => v)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  async function updateLogCount() {
    try {
      const events = await loadLog();
      const pending = events.filter((e) => !e.subido).length;
      panel.querySelector('.zdr-log-n').textContent =
        events.length + (pending ? ` (${pending} sin subir)` : '');
    } catch {}
  }

  async function exportLog() {
    let events;
    try {
      events = await loadLog();
    } catch {
      return toast('Recarga la pestaña: la extensión se ha actualizado.');
    }
    if (!events.length) return toast('Todavía no hay respuestas guardadas.');
    const blob = new Blob([JSON.stringify(events, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zendesk-registro-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(`Exportadas ${events.length} respuestas a Descargas. Luego ejecuta: node entrenar_modelo.js`);
  }

  // Llamada en cada tick con la conversación leída: si el agente ha enviado algo
  // desde la última vez, se registra con lo que se veía antes de enviarlo.
  function detectSent(ticket, conv) {
    const st = ticketState(ticket);
    if (st.agentCount !== null && conv.agentCount > st.agentCount) {
      if (st.draft && st.snapshot) saveEvent(ticket, st);
      else if (ZDR_DEBUG) console.info(`[Respuestas Zendesk] envío detectado pero no se registra`,
        { motivo: !st.draft ? 'no se capturó el texto enviado' : 'falta el contexto previo', draft: st.draft });
    }
    if (st.agentCount === null || conv.agentCount !== st.agentCount) {
      if (ZDR_DEBUG && st.agentCount !== null && conv.agentCount !== st.agentCount)
        console.info(`[Respuestas Zendesk] mensajes de agente: ${st.agentCount} -> ${conv.agentCount}`);
      st.agentCount = conv.agentCount;
      st.draft = '';
      st.clicked = [];
    }
  }

  // ---------- Ciclo ----------

  function tick() {
    const m = location.pathname.match(/\/agent\/tickets\/(\d+)/);
    if (!m) {
      if (panel) panel.style.display = 'none';
      return;
    }
    if (!panel) buildPanel();
    panel.style.display = '';
    positionPanel();
    const conv = readConversation();
    if (!conv) return;
    detectSent(m[1], conv);
    let stored = '';
    try { stored = sessionStorage.getItem(`zdr-last-${m[1]}`) || ''; } catch {}
    const signature = `${m[1]}|${conv.total}|${stored}|${conv.recent.map((r) => r.text).join('|')}`;
    if (signature === lastSignature) return;
    lastSignature = signature;
    context = { nombre: conv.name, ticket: m[1] };
    const prevIdx = lastResponseIdx(conv);
    const suggested = suggest(conv.recent, prevIdx, conv.consecutivo);
    renderSuggested(suggested);
    // Lo que se veía antes de responder. Al pulsar una sugerencia se recalculan las
    // sugeridas (pasa a ser la "anterior"), pero eso no debe cambiar el registro.
    const st = ticketState(m[1]);
    const snapshotKey = `${conv.agentCount}|${conv.recent.map((r) => r.text).join('|')}`;
    if (st.snapshotKey !== snapshotKey) {
      st.snapshotKey = snapshotKey;
      st.snapshot = {
        recientes: conv.recent.map((r) => r.text), anterior: BASE_LABELS[prevIdx] || '',
        consecutivo: conv.consecutivo, sugeridas: suggested.map(labelOf),
      };
    }
    renderAll(); // actualiza {nombre}/{ticket} en las vistas previas
  }

  // ---------- Licencia (la comprueba background.js) ----------

  let licenciaActiva = false;
  function checkLicense() {
    try {
      chrome.runtime.sendMessage({ type: 'licencia' }).then((res) => {
        const activa = !!(res && res.activa);
        if (activa !== licenciaActiva) console.info(`[Respuestas Zendesk] licencia ${activa ? 'activa' : 'desactivada'}`);
        licenciaActiva = activa;
        if (!activa && panel) panel.style.display = 'none';
      }, () => {});
    } catch {} // extensión recargada: esta pestaña ya no puede preguntar
  }

  checkLicense();
  setInterval(checkLicense, 5 * 60 * 60 * 1000); // cada 5 horas
  setInterval(() => licenciaActiva && tick(), 1000);
})();
