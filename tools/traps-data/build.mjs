// Trampas de supervivencia (en Fauna): valida y copia `<carpeta de trabajo>/app/traps-AR.json` (y las traducciones traps-en/pt) a
// app/src/modules/fauna/, dentro de la app. La investigación, con fuente, licencia y fecha de cada dato, está en ~/vikarg-fishing-work/trampas.
// Uso: node tools/traps-data/build.mjs ~/vikarg-fishing-work/trampas
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSourced } from '../sourced-data/build.mjs';

const dir = process.argv[2];
if (!dir) throw new Error('Uso: node tools/traps-data/build.mjs <carpeta de trabajo>');
// Las especies de cada trampa tienen que existir en el paquete de fauna y no estar protegidas ni amenazadas.
const fauna = JSON.parse(readFileSync(fileURLToPath(new URL('../../app/public/data/fauna-AR.json', import.meta.url)), 'utf8'));
const byId = new Map(fauna.species.map((s) => [s.id, s]));
const d = buildSourced({
  dir,
  name: 'traps',
  outDir: fileURLToPath(new URL('../../app/src/modules/fauna', import.meta.url)),
  check: (x) => {
    const errors = [];
    const seen = new Set();
    for (const t of x.traps) {
      if (seen.has(t.id)) errors.push(`trampa repetida ${t.id}`);
      seen.add(t.id);
      if (!t.steps?.length) errors.push(`${t.id}: sin pasos`);
      for (const sp of t.species ?? []) {
        const f = byId.get(sp);
        if (!f) errors.push(`${t.id}: especie «${sp}» que no está en fauna-AR.json`);
        else if (f.threatened || f.protectedOnly) errors.push(`${t.id}: especie protegida o amenazada «${sp}»`);
      }
    }
    return errors;
  },
});
console.log(`trampas: ${d.traps.length} trampas, ${d.sources.length} fuentes`);
