// Entrena el modelo que elige respuestas del catálogo a partir del historial.
// Es una regresión logística multiclase (sin dependencias, sin IA generativa):
// aprende qué palabras del cliente y qué respuesta anterior suelen ir antes de
// cada respuesta del catálogo.
//
// 1) Evalúa con validación cruzada (5 partes, por conversación) y lo compara
//    con el sistema actual de palabras clave + secuencias.
// 2) Entrena con todo el historial y escribe extension-respuestas/modelo.js.
//
// También usa los registros que exporta la extensión (botón "Exportar"): los
// busca en Descargas (zendesk-registro-*.json), los copia a registros/ y los
// añade como ejemplos con más peso. Las respuestas escritas a mano que no están
// en el catálogo se listan en analisis/respuestas_manuales.csv.
//
// Uso (después de analizar_conversaciones.py y generar_siguientes.js):
//   node entrenar_modelo.js [analisis/secuencias.json] [extension-respuestas]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const seqPath = args[0] || 'analisis/secuencias.json';
const extDir = args[1] || 'extension-respuestas';
// --candidatos: descarga de Supabase, escribe respuestas_manuales.csv y sale
// (sin entrenar), para revisarlas antes del reentrenamiento.
const SOLO_CANDIDATOS = flags.includes('--candidatos');
const { caracteristicas } = require(path.resolve(extDir, 'caracteristicas.js'));
const MAX_SUGGESTIONS = 6;
const FOLDS = 5;
const MIN_DF = 2;          // características vistas en al menos 2 ejemplos
const PRUNE = 0.3;        // pesos más pequeños no se exportan

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(extDir, 'respuestas.js'), 'utf8') + ';this.R = RESPUESTAS;', ctx);
const R = ctx.R;
const label = (r) => r.titulo || r.texto;
const LABELS = R.map(label);

const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[’`´]/g, "'").replace(/\s+/g, ' ');
const key = (t) => norm(t).replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();
const patterns = R.map((r) => [key(r.texto).slice(0, 40), ...(r.alias || []).map(key)].filter((p) => p.length > 8));
function identify(text) {
  const k = key(text);
  let best = -1, bestLen = 0;
  patterns.forEach((ps, i) => ps.forEach((p) => {
    if (k.includes(p) && p.length > bestLen) { best = i; bestLen = p.length; }
  }));
  return best;
}

// ---------- Ejemplos: igual que los ve la extensión ----------
// recent = mensajes del cliente desde la última respuesta del agente; si el
// agente escribe dos veces seguidas, los dos últimos mensajes del cliente.
const convs = Object.values(JSON.parse(fs.readFileSync(seqPath, 'utf8')));
const examples = [];
convs.forEach((messages, conv) => {
  let since = [], allClient = [], prev = -1;
  for (const [role, text] of messages) {
    if (role === 'Cliente') { since.push(text); allClient.push(text); continue; }
    const idx = identify(text);
    const consecutivo = !since.length;
    const recent = consecutivo ? allClient.slice(-2) : since;
    if (idx >= 0 && (recent.length || prev >= 0)) examples.push({ conv, recent, prev, consecutivo, y: idx });
    if (idx >= 0) prev = idx;
    since = [];
  }
});
const historyCount = examples.length;

// ---------- Registros de la extensión ----------
const REG_DIR = 'registros';
const PESO_REGISTRO = 3; // cada respuesta registrada cuenta como 3 del historial

function loadRegistros() {
  fs.mkdirSync(REG_DIR, { recursive: true });
  // Registros subidos a Supabase por la extensión (si hay .env con la clave secreta).
  if (fs.existsSync('.env')) {
    try {
      require('child_process').execFileSync(process.execPath, ['descargar_registros.js'], { stdio: 'inherit' });
    } catch {
      console.log('  (se entrena con la última copia descargada)');
    }
  }
  const downloads = path.join(require('os').homedir(), 'Downloads');
  try {
    for (const f of fs.readdirSync(downloads)) {
      if (/^zendesk-registro.*\.json$/.test(f)) fs.copyFileSync(path.join(downloads, f), path.join(REG_DIR, f));
    }
  } catch {}
  // Cada exportación lleva todo lo registrado hasta entonces y lo subido a
  // Supabase también puede estar exportado (con otro id, ya anonimizado): se
  // quitan repetidos por la fecha de envío, que es única.
  const byDate = new Map();
  for (const f of fs.readdirSync(REG_DIR).filter((f) => f.endsWith('.json'))) {
    for (const ev of JSON.parse(fs.readFileSync(path.join(REG_DIR, f), 'utf8'))) {
      if (!String(ev.id).startsWith('prueba')) byDate.set(ev.fecha || ev.id, ev);
    }
  }
  return [...byDate.values()];
}

const registros = loadRegistros();
const manuales = [];
let enSugeridas = 0, conCatalogo = 0, porClic = 0;
const convOf = (ticket) => 100000 + ([...String(ticket)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000);
for (const ev of registros) {
  if (ev.origen !== 'manual') porClic++;
  const labels = new Set(ev.elegidas.map((l) => LABELS.indexOf(l)).filter((i) => i >= 0));
  if (ev.origen !== 'clic') {
    const i = identify(ev.texto);
    if (i >= 0) labels.add(i);
  }
  if (!labels.size) {
    if (ev.origen !== 'clic' && ev.texto) manuales.push(ev);
    continue;
  }
  conCatalogo++;
  if ([...labels].some((i) => ev.sugeridas.includes(LABELS[i]))) enSugeridas++;
  const prev = LABELS.indexOf(ev.anterior);
  for (const y of labels) {
    for (let k = 0; k < PESO_REGISTRO; k++) {
      examples.push({ conv: convOf(ev.ticket), recent: ev.recientes, prev, consecutivo: ev.consecutivo, y, copia: k > 0 });
    }
  }
}

if (registros.length) {
  const p = (n, d) => (d ? ((100 * n) / d).toFixed(0) : 0) + '%';
  console.log(`Registros de la extensión: ${registros.length} respuestas enviadas`);
  console.log(`  enviadas pulsando una sugerencia: ${porClic} (${p(porClic, registros.length)})`);
  console.log(`  del catálogo y que estaban entre las sugeridas: ${enSugeridas} de ${conCatalogo} (${p(enSugeridas, conCatalogo)})`);
  console.log(`  escritas a mano sin equivalente en el catálogo: ${manuales.length}`);
}

// Respuestas escritas a mano, agrupadas: candidatas a entrar en respuestas.js.
{
  const groups = new Map();
  for (const ev of manuales) {
    const k = key(ev.texto).slice(0, 60);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(ev);
  }
  const csv = (t) => `"${String(t || '').replace(/"/g, '""').replace(/\s+/g, ' ')}"`;
  const rows = [...groups.values()].sort((a, b) => b.length - a.length)
    .map((evs) => [evs.length, csv(evs[0].texto), csv(evs[0].recientes[evs[0].recientes.length - 1])].join(';'));
  fs.mkdirSync('analisis', { recursive: true });
  fs.writeFileSync('analisis/respuestas_manuales.csv',
    '﻿veces;respuesta escrita a mano;último mensaje del cliente\n' + rows.join('\n') + '\n', 'utf8');
  if (manuales.length) console.log(`  -> analisis/respuestas_manuales.csv (${groups.size} distintas, las más repetidas arriba)\n`);
}

if (SOLO_CANDIDATOS) {
  console.log('Modo --candidatos: revisa analisis/respuestas_manuales.csv; no se entrena.');
  process.exit(0);
}

// ---------- Sistema actual: palabras clave + secuencias ----------
const keyRe = (k) => {
  const prefix = k.endsWith('*');
  const s = norm(prefix ? k.slice(0, -1) : k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${s}${prefix ? '' : '(?![a-z0-9])'}`);
};
const regexes = R.map((r) => [...new Set(r.claves)].map((k) => k.split('+').map((p) => keyRe(p.trim()))));
function currentScores(ex, next) {
  const scores = new Map();
  const last = norm(ex.recent[ex.recent.length - 1] || '');
  const earlier = norm(ex.recent.slice(0, -1).join(' '));
  regexes.forEach((keys, i) => {
    let s = 0;
    for (const parts of keys) {
      if (parts.every((re) => re.test(last))) s += 2;
      else if (parts.every((re) => re.test(earlier))) s += 1;
    }
    if (s > 0) scores.set(i, s);
  });
  if (ex.prev >= 0) (next[LABELS[ex.prev]] || []).forEach((l, rank) => {
    const i = LABELS.indexOf(l);
    scores.set(i, (scores.get(i) || 0) + 3 - rank * 0.5);
  });
  return scores;
}
// Igual que generar_siguientes.js, pero solo con los ejemplos dados.
function buildNext(exs) {
  const counts = {};
  for (const ex of exs) {
    if (ex.prev < 0 || ex.prev === ex.y) continue;
    const a = LABELS[ex.prev], b = LABELS[ex.y];
    counts[a] = counts[a] || {};
    counts[a][b] = (counts[a][b] || 0) + 1;
  }
  const next = {};
  for (const [a, bs] of Object.entries(counts)) {
    const top = Object.entries(bs).filter(([, c]) => c >= 2).sort((x, y) => y[1] - x[1]).slice(0, 4);
    if (top.length) next[a] = top.map(([b]) => b);
  }
  return next;
}

// ---------- Regresión logística multiclase (AdaGrad + L2) ----------
function featuresOf(ex, opciones) {
  return caracteristicas(ex.recent, ex.prev >= 0 ? LABELS[ex.prev] : '', ex.consecutivo, opciones);
}

function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

function train(exs, { opciones, l2, epochs, lr }) {
  const C = R.length;
  const df = new Map();
  const feats = exs.map((ex) => featuresOf(ex, opciones));
  feats.forEach((fs_) => fs_.forEach((f) => df.set(f, (df.get(f) || 0) + 1)));
  const vocab = new Map();
  for (const [f, n] of df) if (n >= MIN_DF) vocab.set(f, vocab.size);
  const W = new Float64Array(vocab.size * C), GW = new Float64Array(vocab.size * C).fill(1e-8);
  const b = new Float64Array(C), GB = new Float64Array(C).fill(1e-8);
  const data = feats.map((fs_, i) => ({ ids: fs_.filter((f) => vocab.has(f)).map((f) => vocab.get(f)), y: exs[i].y }));
  const rand = rng(7);
  const p = new Float64Array(C);
  for (let e = 0; e < epochs; e++) {
    const order = data.map((_, i) => i).sort(() => rand() - 0.5);
    for (const i of order) {
      const { ids, y } = data[i];
      const x = ids.length ? 1 / Math.sqrt(ids.length) : 0;
      let max = -Infinity;
      for (let c = 0; c < C; c++) {
        let s = b[c];
        for (const f of ids) s += W[f * C + c] * x;
        p[c] = s; if (s > max) max = s;
      }
      let sum = 0;
      for (let c = 0; c < C; c++) { p[c] = Math.exp(p[c] - max); sum += p[c]; }
      for (let c = 0; c < C; c++) {
        const g = p[c] / sum - (c === y ? 1 : 0);
        GB[c] += g * g; b[c] -= (lr * g) / Math.sqrt(GB[c]);
        for (const f of ids) {
          const k = f * C + c;
          const gw = g * x + l2 * W[k];
          GW[k] += gw * gw; W[k] -= (lr * gw) / Math.sqrt(GW[k]);
        }
      }
    }
  }
  // Sumar lo mismo a todas las clases de una característica no cambia las
  // probabilidades: se centra cada fila en su mediana para que casi todos los
  // pesos queden cerca de 0. Los pequeños no se exportan, así que se quitan ya
  // aquí para evaluar el modelo real.
  for (let f = 0; f < vocab.size; f++) {
    const row = Array.from(W.subarray(f * C, (f + 1) * C)).sort((a, b) => a - b);
    const median = row[C >> 1];
    for (let c = 0; c < C; c++) {
      const k = f * C + c;
      W[k] -= median;
      if (Math.abs(W[k]) < PRUNE) W[k] = 0;
    }
  }
  return { vocab, W, b, C, opciones };
}

function predict(model, ex) {
  const ids = featuresOf(ex, model.opciones).filter((f) => model.vocab.has(f)).map((f) => model.vocab.get(f));
  const x = ids.length ? 1 / Math.sqrt(ids.length) : 0;
  const s = Array.from(model.b);
  for (const f of ids) for (let c = 0; c < model.C; c++) s[c] += model.W[f * model.C + c] * x;
  const max = Math.max(...s);
  const e = s.map((v) => Math.exp(v - max));
  const sum = e.reduce((a, v) => a + v, 0);
  return e.map((v) => v / sum);
}

const rank = (scores) => [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map((e) => e[0]);

// ---------- Validación cruzada ----------
function crossValidate(params, alphas) {
  const hits = { actual: [0, 0, 0], modelo: [0, 0, 0] };
  alphas.forEach((a) => (hits['mixto ' + a] = [0, 0, 0]));
  const count = (name, ranking, y) => {
    const pos = ranking.indexOf(y);
    if (pos === 0) hits[name][0]++;
    if (pos >= 0 && pos < 3) hits[name][1]++;
    if (pos >= 0 && pos < MAX_SUGGESTIONS) hits[name][2]++;
  };
  for (let k = 0; k < FOLDS; k++) {
    const trainEx = examples.filter((ex) => ex.conv % FOLDS !== k);
    const testEx = examples.filter((ex) => ex.conv % FOLDS === k);
    const next = buildNext(trainEx);
    const model = train(trainEx, params);
    for (const ex of testEx.filter((ex) => !ex.copia)) {
      const cur = currentScores(ex, next);
      const prob = predict(model, ex);
      count('actual', rank(cur), ex.y);
      count('modelo', rank(new Map(prob.map((v, i) => [i, v]))), ex.y);
      for (const a of alphas) {
        count('mixto ' + a, rank(new Map(prob.map((v, i) => [i, (cur.get(i) || 0) + a * v]))), ex.y);
      }
    }
  }
  return hits;
}

const evalCount = examples.filter((ex) => !ex.copia).length;
const pct = (n) => ((100 * n) / evalCount).toFixed(0).padStart(3) + '%';
console.log(`Ejemplos: ${historyCount} del historial + ${evalCount - historyCount} de registros, clases: ${R.length}`);

// Los n-gramas de letras no mejoraban y multiplicaban el tamaño por 3.
const configs = [1e-4, 3e-4, 1e-3].map((l2) => ({ opciones: { ngramas: false }, l2, epochs: 30, lr: 0.3 }));
const ALPHAS = [5, 10, 20];
let best = null;
for (const params of configs) {
  const hits = crossValidate(params, ALPHAS);
  console.log(`\nn-gramas=${params.opciones.ngramas} l2=${params.l2}      1º    top3  top6`);
  for (const [name, [h1, h3, h6]] of Object.entries(hits)) {
    console.log(`  ${name.padEnd(12)} ${pct(h1)}  ${pct(h3)}  ${pct(h6)}`);
    if (name !== 'actual') {
      const score = h6 + h1 * 0.5; // prioriza el top 6 (lo que se ve) y luego acertar el primero
      if (!best || score > best.score) best = { score, params, name, alpha: name.startsWith('mixto') ? Number(name.split(' ')[1]) : null };
    }
  }
}
console.log(`\nMejor: ${best.name} con n-gramas=${best.params.opciones.ngramas} l2=${best.params.l2}`);

// ---------- Modelo final con todo el historial ----------
const model = train(examples, best.params);
const pesos = {};
for (const [f, id] of model.vocab) {
  const row = [];
  for (let c = 0; c < model.C; c++) {
    const w = model.W[id * model.C + c];
    if (Math.abs(w) >= PRUNE) row.push(c, Math.round(w * 100) / 100);
  }
  pesos[f] = row; // también las vacías: cuentan al normalizar (1/√nº de características)
}
const out = {
  clases: LABELS,
  opciones: best.params.opciones,
  mezcla: best.alpha,         // null = solo el modelo; número = peso sumado a palabras clave + secuencias
  sesgo: Array.from(model.b, (v) => Math.round(v * 100) / 100),
  pesos,                      // característica -> [clase, peso, clase, peso, ...]
};
const file = path.join(extDir, 'modelo.js');
fs.writeFileSync(file, `// Generado por entrenar_modelo.js a partir del historial. No editar a mano.\nconst MODELO = ${JSON.stringify(out)};\n`, 'utf8');
console.log(`Modelo: ${Object.keys(pesos).length} características -> ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
