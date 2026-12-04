// Descarga los registros de la extensión desde Supabase (tabla public.registros)
// a registros/supabase.json, para entrenar_modelo.js (que lo ejecuta solo).
// Necesita la clave secreta en .env (SUPABASE_SECRET): la clave anon de la
// extensión no puede leer la tabla.
//
// Uso: node descargar_registros.js

const fs = require('fs');

try {
  process.loadEnvFile('.env');
} catch {
  console.log('Sin .env: no se descargan registros de Supabase.');
  process.exit(0);
}
const url = (process.env.SUPABASE_URL || '').replace(/\/(rest\/v1\/?)?$/, '');
const key = process.env.SUPABASE_SECRET || '';
if (!url || !key) {
  console.log('Falta SUPABASE_URL o SUPABASE_SECRET en .env: no se descargan registros de Supabase.');
  process.exit(0);
}

(async () => {
  // Las claves antiguas (JWT "service_role") van también en Authorization; las nuevas (sb_secret_…) solo en apikey.
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${url}/rest/v1/registros?select=*&order=fecha.asc&offset=${offset}&limit=1000`, { headers });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const out = rows.filter((r) => !String(r.id).startsWith('prueba'));
  fs.mkdirSync('registros', { recursive: true });
  fs.writeFileSync('registros/supabase.json', JSON.stringify(out));
  console.log(`Supabase: ${out.length} registros -> registros/supabase.json`);
})().catch((e) => {
  console.error('No se han podido descargar los registros de Supabase:', e.message);
  process.exit(1);
});
