// Datos de la sección Refugios: valida y copia `<carpeta de trabajo>/app/shelter-AR.json` (y las traducciones shelter-en/pt) a
// app/src/modules/shelter/, dentro de la app. La investigación, con fuente, licencia y fecha de cada dato, está en ~/vikarg-fishing-work/refugios.
// Uso: node tools/shelter-data/build.mjs ~/vikarg-fishing-work/refugios
// La descripción para el ilustrador (`drawing`) no va en la app: se saca antes de copiar (ver `strip`).
import { fileURLToPath } from 'node:url';
import { buildSourced } from '../sourced-data/build.mjs';

const KNOTS = new Set(['as-de-guia', 'ballestrinque', 'tensor', 'camionero', 'prusik', 'medios-cotes', 'vuelta-redonda', 'ancla', 'lenador', 'alondra', 'corredizo', 'mariposa', 'cornamusa', 'constrictor', 'rizo', 'escota-doble', 'mula', 'ocho-gaza', 'atadura-cuadrada', 'atadura-tripode', 'atadura-diagonal']);
const LEVELS = new Set(['baja', 'media', 'alta']);
const dir = process.argv[2];
if (!dir) throw new Error('Uso: node tools/shelter-data/build.mjs <carpeta de trabajo>');
const d = buildSourced({
  dir,
  name: 'shelter',
  outDir: fileURLToPath(new URL('../../app/src/modules/shelter', import.meta.url)),
  strip: ['drawing'],
  check: (x) => {
    const errors = [];
    const authors = new Set(x.authors.map((a) => a.id));
    const seen = new Set();
    for (const k of ['tarp', 'snow', 'other']) {
      for (const s of x[k]) {
        if (seen.has(s.id)) errors.push(`${k}: id repetido ${s.id}`);
        seen.add(s.id);
        if (!s.steps?.length) errors.push(`${k}.${s.id}: sin pasos`);
        if (s.author && !authors.has(s.author)) errors.push(`${k}.${s.id}: autor «${s.author}» que no está en authors`);
        for (const n of s.knotIds ?? []) if (!KNOTS.has(n)) errors.push(`${k}.${s.id}: nudo «${n}» que no está en la app`);
        for (const c of s.credits ?? []) if (!authors.has(c)) errors.push(`${k}.${s.id}: crédito «${c}» que no está en authors`);
        if (![1, 2, 3].includes(s.difficulty)) errors.push(`${k}.${s.id}: dificultad ${s.difficulty}`);
        for (const p of ['wind', 'rain', 'warmth']) if (!LEVELS.has(s.protection?.[p])) errors.push(`${k}.${s.id}: protección ${p} «${s.protection?.[p]}»`);
      }
    }
    // Cada autor se agradece dentro de sus refugios (decisión del dueño, 2026-12-01: no hay pantalla de agradecimientos aparte).
    const used = new Set(['tarp', 'snow', 'other'].flatMap((k) => x[k].flatMap((s) => [s.author, ...(s.credits ?? [])])));
    for (const a of x.authors) if (!used.has(a.id)) errors.push(`autor «${a.id}» sin ningún refugio donde agradecerle`);
    for (const n of x.tarpBasics.knots) if (!KNOTS.has(n.knot)) errors.push(`nudo «${n.knot}» que no está en la app`);
    return errors;
  },
});
console.log(`refugios: ${d.tarp.length} con tarp, ${d.snow.length} en nieve, ${d.other.length} otros, ${d.authors.length} autores, ${d.sources.length} fuentes`);
