// Datos con respaldo que van dentro de la app (Fuego, trampas): valida y copia `<carpeta de trabajo>/app/<nombre>-AR.json` (y sus
// traducciones `<nombre>-en.json` y `<nombre>-pt.json`) a la carpeta del módulo. Cada texto trae confianza (`conf`) y fuentes (`src`).
// Lo usan tools/fire-data/build.mjs, tools/traps-data/build.mjs y tools/shelter-data/build.mjs.
import { readFileSync, writeFileSync } from 'node:fs';

const CONF = new Set(['oficial', 'tecnica', 'sin-confirmar']);
/** Notas internas de la investigación que no van en la app. */
const INTERNAL = ['medida de referencia', 'convención común', 'según lo que encontré', 'vikarg-fishing-work', '(FM p.'];
/** Campos que no se traducen (ids, fuentes, confianzas, cifras). `provinces` solo cuando es una lista de nombres. */
const KEEP = new Set(['id', 'src', 'conf', 'page', 'url', 'license', 'date', 'generatedAt', 'sci', 'number', 'upToM', 'minutes', 'provinces', 'sources', 'species', 'kind', 'difficulty', 'author', 'credits', 'original', 'knotIds', 'knot', 'protection']);

function validate(d) {
  const errors = [];
  const ids = new Set(d.sources.map((s) => s.id));
  const walk = (x, path) => {
    if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${path}[${i}]`));
    if (!x || typeof x !== 'object') return;
    if ('conf' in x && !CONF.has(x.conf)) errors.push(`${path}: confianza desconocida «${x.conf}»`);
    if ('src' in x) for (const s of x.src) if (!ids.has(s)) errors.push(`${path}: fuente «${s}» que no está en sources`);
    for (const [k, v] of Object.entries(x)) if (k !== 'sources') walk(v, `${path}.${k}`);
  };
  walk(d, 'datos');
  const text = JSON.stringify(d);
  for (const bad of INTERNAL) if (text.includes(bad)) errors.push(`texto interno en los datos: «${bad}»`);
  return errors;
}

const shape = (x) => (Array.isArray(x) ? x.map(shape) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)])) : typeof x);
const nums = (s) => (typeof s === 'string' ? (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).sort().join(' ') : '');
function compare(a, b, path, errs) {
  if (Array.isArray(a)) return a.forEach((x, i) => compare(x, b[i], `${path}[${i}]`, errs));
  if (a && typeof a === 'object') {
    for (const [k, v] of Object.entries(a)) {
      if (KEEP.has(k) && !(k === 'provinces' && !Array.isArray(v)) && JSON.stringify(v) !== JSON.stringify(b[k])) errs.push(`${path}.${k}: cambió (no se traduce)`);
      else compare(v, b[k], `${path}.${k}`, errs);
    }
    return;
  }
  if (typeof a === 'string' && nums(a) !== nums(b)) errs.push(`${path}: las cifras no coinciden («${a.slice(0, 60)}»)`);
}

/** Saca campos de trabajo que no van en la app (por ejemplo la descripción para el ilustrador), en cualquier nivel. */
const dropKeys = (x, keys) =>
  !keys.length ? x : Array.isArray(x) ? x.map((y) => dropKeys(y, keys)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)).map(([k, v]) => [k, dropKeys(v, keys)])) : x;

/**
 * Valida y copia. `strip`: campos que se sacan antes (no van en la app). `check(d)` agrega controles propios del conjunto (devuelve una lista de errores). Sale con error si algo falla:
 * es contenido de seguridad (un número distinto en una traducción es un error).
 */
export function buildSourced({ dir, name, outDir, check = () => [], strip = [] }) {
  const d = dropKeys(JSON.parse(readFileSync(`${dir}/app/${name}-AR.json`, 'utf8')), strip);
  const errors = [...validate(d), ...check(d)];
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  writeFileSync(`${outDir}/${name}-AR.json`, JSON.stringify(d) + '\n');
  for (const lang of ['en', 'pt']) {
    let tr;
    try {
      tr = dropKeys(JSON.parse(readFileSync(`${dir}/app/${name}-${lang}.json`, 'utf8')), strip);
    } catch {
      console.log(`${name}: sin traducción ${lang}`);
      continue;
    }
    const errs = [];
    if (JSON.stringify(shape(tr)) !== JSON.stringify(shape(d))) errs.push('la forma no coincide con el original');
    else compare(d, tr, name, errs);
    if (errs.length) {
      console.error(`${name} ${lang}:\n${errs.slice(0, 20).join('\n')}`);
      process.exit(1);
    }
    writeFileSync(`${outDir}/${name}-${lang}.json`, JSON.stringify(tr) + '\n');
    console.log(`${name}: traducción ${lang} copiada`);
  }
  return d;
}
