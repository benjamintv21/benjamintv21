// Características que usa el modelo de respuestas (modelo.js). Este archivo lo
// cargan tanto la extensión como entrenar_modelo.js, así que las dos calculan
// exactamente lo mismo.
//   textos:      mensajes recientes del cliente (el último al final)
//   prevLabel:   etiqueta de la última respuesta del catálogo enviada, o ''
//   opciones:    { ngramas: bool } (se guardan en MODELO.opciones)

function caracteristicas(textos, prevLabel, consecutivo, opciones) {
  const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'").replace(/\s+/g, ' ');
  const out = new Set();
  const addWords = (text, prefix) => {
    for (const w of norm(text).match(/[a-z]+[a-z0-9]*|[0-9]+[a-z]+[a-z0-9]*/g) || []) {
      if (w.length < 3) continue;
      out.add(prefix + w);
      if (opciones && opciones.ngramas && w.length >= 5) {
        const p = `_${w}_`;
        for (let i = 0; i + 4 <= p.length; i++) out.add('c:' + p.slice(i, i + 4));
      }
    }
  };
  textos.forEach((t) => addWords(t, 'w:'));
  if (textos.length) addWords(textos[textos.length - 1], 'u:'); // el último mensaje pesa más
  out.add('p:' + (prevLabel || '-'));
  if (consecutivo) out.add('consecutivo');
  if (!textos.length) out.add('sin-texto');
  return [...out];
}

if (typeof module !== 'undefined') module.exports = { caracteristicas };
