// Datos de la sección Fuego: copia y valida `<carpeta de trabajo>/app/fire-AR.json` (lo arma la investigación en
// ~/vikarg-fishing-work/fuego, con fuente, licencia y fecha de cada dato) en app/src/modules/fire/fire-AR.json, que va dentro de la app.
// Uso: node tools/fire-data/build.mjs ~/vikarg-fishing-work/fuego
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
if (!dir) throw new Error('Uso: node tools/fire-data/build.mjs <carpeta de trabajo>');
const d = JSON.parse(readFileSync(`${dir}/app/fire-AR.json`, 'utf8'));

const errors = [];
const ids = new Set(d.sources.map((s) => s.id));
const CONF = new Set(['oficial', 'tecnica', 'sin-confirmar']);
function walk(x, path) {
  if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${path}[${i}]`));
  if (!x || typeof x !== 'object') return;
  if ('conf' in x && !CONF.has(x.conf)) errors.push(`${path}: confianza desconocida «${x.conf}»`);
  if ('src' in x) for (const s of x.src) if (!ids.has(s)) errors.push(`${path}: fuente «${s}» que no está en sources`);
  for (const [k, v] of Object.entries(x)) if (k !== 'sources') walk(v, `${path}.${k}`);
}
walk(d, 'fire');
for (const k of ['lays', 'methods']) {
  const seen = new Set();
  for (const t of d[k]) {
    if (seen.has(t.id)) errors.push(`${k}: id repetido ${t.id}`);
    seen.add(t.id);
    if (!t.steps?.length) errors.push(`${k}.${t.id}: sin pasos`);
  }
}
// Notas internas de la investigación que no van en la app.
const text = JSON.stringify(d);
for (const bad of ['medida de referencia', 'convención común', 'según lo que encontré', 'vikarg-fishing-work', '(FM p.']) if (text.includes(bad)) errors.push(`texto interno en los datos: «${bad}»`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const out = fileURLToPath(new URL('../../app/src/modules/fire/fire-AR.json', import.meta.url));
writeFileSync(out, JSON.stringify(d) + '\n');
console.log(`fuego: ${d.lays.length} fogatas, ${d.methods.length} formas de encender, ${d.regions.length} regiones, ${Object.keys(d.provinces).length} provincias, ${d.sources.length} fuentes → ${out}`);
