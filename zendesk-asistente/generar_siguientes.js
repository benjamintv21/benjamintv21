// Genera extension-respuestas/siguientes.js: para cada respuesta del catálogo,
// las respuestas que los agentes suelen enviar justo después (según el
// historial). Además mide cuántas veces la extensión habría acertado.
//
// Uso (después de analizar_conversaciones.py):
//   node generar_siguientes.js [analisis/secuencias.json] [extension-respuestas]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const seqPath = process.argv[2] || 'analisis/secuencias.json';
const extDir = process.argv[3] || 'extension-respuestas';
const MIN_COUNT = 2;   // transición vista al menos este nº de veces
const MAX_NEXT = 4;    // siguientes guardadas por respuesta
const MAX_SUGGESTIONS = 6;

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(extDir, 'respuestas.js'), 'utf8') + ';this.R = RESPUESTAS;', ctx);
const R = ctx.R;
const label = (r) => r.titulo || r.texto;

const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[’`´]/g, "'").replace(/\s+/g, ' ');
const key = (t) => norm(t).replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();

// Patrones para reconocer cada respuesta: su texto (inicio) y sus alias.
const patterns = R.map((r) => [key(r.texto).slice(0, 40), ...(r.alias || []).map(key)].filter((p) => p.length > 8));
function identify(text) {
  const k = key(text);
  let best = -1, bestLen = 0;
  patterns.forEach((ps, i) => ps.forEach((p) => {
    if (k.includes(p) && p.length > bestLen) { best = i; bestLen = p.length; }
  }));
  return best;
}

// Misma lógica de palabras clave que content.js.
const keyRe = (k) => {
  const prefix = k.endsWith('*');
  const s = norm(prefix ? k.slice(0, -1) : k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${s}${prefix ? '' : '(?![a-z0-9])'}`);
};
// "a+b": tienen que aparecer todas las partes.
const regexes = R.map((r) => [...new Set(r.claves)].map((k) => k.split('+').map((p) => keyRe(p.trim()))));
const matches = (parts, text) => parts.every((re) => re.test(text));
function suggest(recent, prevIdx, next) {
  const last = norm(recent[recent.length - 1] || '');
  const earlier = norm(recent.slice(0, -1).join(' '));
  const scores = new Map();
  regexes.forEach((keys, i) => {
    let s = 0;
    for (const parts of keys) { if (matches(parts, last)) s += 2; else if (matches(parts, earlier)) s += 1; }
    if (s > 0) scores.set(i, s);
  });
  if (next && prevIdx >= 0) {
    (next[label(R[prevIdx])] || []).forEach((l, rank) => {
      const i = R.findIndex((r) => label(r) === l);
      scores.set(i, (scores.get(i) || 0) + 3 - rank * 0.5);
    });
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, MAX_SUGGESTIONS).map((e) => e[0]);
}

const convs = Object.values(JSON.parse(fs.readFileSync(seqPath, 'utf8')));

// Recorre cada conversación y llama a fn(recentClient, prevAgentIdx, replyIdx) en cada mensaje de agente.
function walk(fn) {
  for (const messages of convs) {
    let recent = [], prev = -1;
    for (const [role, text] of messages) {
      if (role === 'Cliente') { recent.push(text); continue; }
      const idx = identify(text);
      fn(recent.slice(-3), prev, idx);
      if (idx >= 0) prev = idx;
      recent = [];
    }
  }
}

// 1) Contar transiciones respuesta -> siguiente respuesta.
const counts = {};
walk((recent, prev, idx) => {
  if (prev < 0 || idx < 0 || prev === idx) return;
  const a = label(R[prev]), b = label(R[idx]);
  counts[a] = counts[a] || {};
  counts[a][b] = (counts[a][b] || 0) + 1;
});
const next = {};
for (const [a, bs] of Object.entries(counts)) {
  const top = Object.entries(bs).filter(([, c]) => c >= MIN_COUNT).sort((x, y) => y[1] - x[1]).slice(0, MAX_NEXT);
  if (top.length) next[a] = top.map(([b]) => b);
}

const out = `// Generado por generar_siguientes.js a partir del historial. No editar a mano.
// Para cada respuesta, las que los agentes suelen enviar a continuación.
const SIGUIENTES = ${JSON.stringify(next, null, 2)};
`;
fs.writeFileSync(path.join(extDir, 'siguientes.js'), out, 'utf8');

// 2) Medir aciertos: ¿estaba la respuesta real entre las sugeridas?
let total = 0, hitKeys = 0, hitBoth = 0;
walk((recent, prev, idx) => {
  if (idx < 0 || !recent.length && prev < 0) return;
  total++;
  if (suggest(recent, prev, null).includes(idx)) hitKeys++;
  if (suggest(recent, prev, next).includes(idx)) hitBoth++;
});
const pct = (n) => (total ? ((100 * n) / total).toFixed(0) : 0) + '%';
console.log(`Transiciones guardadas: ${Object.keys(next).length} respuestas con siguientes -> ${path.join(extDir, 'siguientes.js')}`);
console.log(`Respuestas del historial reconocidas en el catálogo: ${total}`);
console.log(`Sugeridas a tiempo solo con palabras clave: ${hitKeys} (${pct(hitKeys)})`);
console.log(`Sugeridas a tiempo con palabras clave + secuencia: ${hitBoth} (${pct(hitBoth)})`);
