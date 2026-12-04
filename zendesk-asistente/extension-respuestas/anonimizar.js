// Anonimiza los registros antes de subirlos a Supabase (lo usa background.js).
// Quita correos, enlaces, IBAN, DNI/NIE, teléfonos, números largos (pedidos,
// AnyDesk, series), códigos alfanuméricos largos y el nombre del cliente.

function anonimizarTexto(text, nombre) {
  if (!text) return text;
  let t = String(text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[enlace]')
    .replace(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){3,7}(?:[ -]?[A-Z0-9]{1,3})?\b/gi, '[iban]')
    .replace(/\b(?:\d{8}|[XYZ]\d{7})[ -]?[A-Z]\b/gi, '[dni]')
    // Teléfonos: secuencias de 9 o más cifras con espacios, puntos o guiones.
    .replace(/(?:\+|\b00)?\d[\d .-]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? '[telefono]' : m))
    .replace(/\b\d{6,}\b/g, '[numero]')
    // Códigos de serie o pedido: letras y cifras mezcladas, 8 o más caracteres.
    .replace(/\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{8,}\b/g, '[codigo]');
  // Nombre y apellidos, con o sin tildes ("Fernández" también quita "Fernandez").
  const VARIANTES = { a: '[aáàäâ]', e: '[eéèëê]', i: '[iíìïî]', o: '[oóòöô]', u: '[uúùüû]', n: '[nñ]', c: '[cç]' };
  const partes = String(nombre || '').split(/[\s,.]+/).filter((p) => p.length >= 3);
  for (const p of partes) {
    const base = p.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}]/gu, '');
    if (base.length < 3) continue;
    const pattern = [...base].map((ch) => VARIANTES[ch] || ch).join('');
    t = t.replace(new RegExp(`(^|[^\\p{L}])${pattern}(?![\\p{L}])`, 'giu'), '$1[nombre]');
  }
  return t;
}

// Nº de ticket -> identificador estable que no permite saber el ticket.
async function anonimizarTicket(ticket) {
  const data = new TextEncoder().encode(`zdr-respuestas:${ticket}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Registro local (content.js) -> fila de la tabla public.registros.
async function anonimizarRegistro(ev, version) {
  const ticket = await anonimizarTicket(ev.ticket);
  const stamp = String(ev.id).split('-').pop();
  return {
    id: `${ticket}-${stamp}`,
    fecha: ev.fecha,
    ticket,
    recientes: (ev.recientes || []).map((t) => anonimizarTexto(t, ev.nombre)),
    anterior: ev.anterior || '',
    consecutivo: !!ev.consecutivo,
    sugeridas: ev.sugeridas || [],
    elegidas: ev.elegidas || [],
    origen: ev.origen,
    texto: anonimizarTexto(ev.texto, ev.nombre),
    version,
  };
}

if (typeof module !== 'undefined') module.exports = { anonimizarTexto, anonimizarTicket, anonimizarRegistro };
