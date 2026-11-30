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

// Traducciones (inglés y portugués, automáticas y pendientes de revisión): misma forma que el original, mismos ids, fuentes,
// confianzas y cifras (es contenido de seguridad: un número distinto es un error).
const shape = (x) => (Array.isArray(x) ? x.map(shape) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)])) : typeof x);
const KEEP = new Set(['id', 'src', 'conf', 'page', 'url', 'license', 'date', 'generatedAt', 'sci', 'number', 'upToM', 'minutes', 'provinces', 'sources']);
const nums = (s) => (typeof s === 'string' ? (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).sort().join(' ') : '');
function compare(a, b, path, errs) {
  if (Array.isArray(a)) return a.forEach((x, i) => compare(x, b[i], `${path}[${i}]`, errs));
  if (a && typeof a === 'object') {
    for (const [k, v] of Object.entries(a)) {
      // «provinces» es la lista de nombres en regiones y temporadas (no se traduce); el objeto de provincias sí tiene textos.
      if (KEEP.has(k) && !(k === 'provinces' && !Array.isArray(v)) && JSON.stringify(v) !== JSON.stringify(b[k])) errs.push(`${path}.${k}: cambió (no se traduce)`);
      else compare(v, b[k], `${path}.${k}`, errs);
    }
    return;
  }
  if (typeof a === 'string' && nums(a) !== nums(b)) errs.push(`${path}: las cifras no coinciden («${a.slice(0, 60)}»)`);
}
for (const lang of ['en', 'pt']) {
  let tr;
  try {
    tr = JSON.parse(readFileSync(`${dir}/app/fire-${lang}.json`, 'utf8'));
  } catch {
    console.log(`fuego: sin traducción ${lang}`);
    continue;
  }
  const errs = [];
  if (JSON.stringify(shape(tr)) !== JSON.stringify(shape(d))) errs.push('la forma no coincide con el original');
  else compare(d, tr, 'fire', errs);
  if (errs.length) {
    console.error(`fuego ${lang}:\n${errs.slice(0, 20).join('\n')}`);
    process.exit(1);
  }
  writeFileSync(fileURLToPath(new URL(`../../app/src/modules/fire/fire-${lang}.json`, import.meta.url)), JSON.stringify(tr) + '\n');
  console.log(`fuego: traducción ${lang} copiada`);
}
console.log(`fuego: ${d.lays.length} fogatas, ${d.methods.length} formas de encender, ${d.regions.length} regiones, ${Object.keys(d.provinces).length} provincias, ${d.sources.length} fuentes → ${out}`);
