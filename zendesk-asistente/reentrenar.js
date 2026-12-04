// Reentrena el modelo con los datos de Supabase y genera un portable actualizado.
// 1) node entrenar_modelo.js  -> descarga los registros de Supabase, reentrena y
//    regenera extension-respuestas/modelo.js (mide el acierto real).
// 2) empaqueta extension-respuestas/ en dist/zendesk-respuestas-vX.Y.Z-FECHA.zip
//
// Uso: node reentrenar.js   (desde C:\train\Zendesk)

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const EXT = path.join(ROOT, 'extension-respuestas');
const DIST = path.join(ROOT, 'dist');

// 1) Entrenar (incluye la descarga de Supabase si hay .env con la clave secreta).
console.log('== Reentrenando con los datos de Supabase ==\n');
const train = spawnSync(process.execPath, ['entrenar_modelo.js'], { cwd: ROOT, stdio: 'inherit' });
if (train.status !== 0) {
  console.error('\nEl entrenamiento ha fallado: no se genera el portable.');
  process.exit(train.status || 1);
}

// 2) Empaquetar el portable (con la fecha, para distinguir cada versión).
const version = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
fs.mkdirSync(DIST, { recursive: true });
const zip = path.join(DIST, `zendesk-respuestas-v${version}-${stamp}.zip`);
if (fs.existsSync(zip)) fs.rmSync(zip);

console.log('\n== Empaquetando el portable ==');
const ps = spawnSync('powershell', ['-NoProfile', '-Command',
  `Compress-Archive -Path '${path.join(EXT, '*')}' -DestinationPath '${zip}' -Force`],
  { stdio: 'inherit' });
if (ps.status !== 0) {
  console.error('No se ha podido crear el zip.');
  process.exit(ps.status || 1);
}

const mb = (fs.statSync(zip).size / 1048576).toFixed(1);
console.log(`\nListo. Portable actualizado:\n  ${zip}  (${mb} MB)`);
console.log('Repártelo: los compañeros sobrescriben su carpeta y pulsan ⟳ en chrome://extensions.');
const manual = path.join(ROOT, 'analisis', 'respuestas_manuales.csv');
if (fs.existsSync(manual) && fs.readFileSync(manual, 'utf8').trim().split('\n').length > 1) {
  console.log('\nHay respuestas escritas a mano en analisis\\respuestas_manuales.csv:');
  console.log('pasar las más repetidas a respuestas.js es lo que más sube el acierto.');
}
