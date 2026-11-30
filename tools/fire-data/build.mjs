// Datos de la sección Fuego: valida y copia `<carpeta de trabajo>/app/fire-AR.json` (y las traducciones fire-en/pt) a
// app/src/modules/fire/, dentro de la app. La investigación, con fuente, licencia y fecha de cada dato, está en ~/vikarg-fishing-work/fuego.
// Uso: node tools/fire-data/build.mjs ~/vikarg-fishing-work/fuego
import { fileURLToPath } from 'node:url';
import { buildSourced } from '../sourced-data/build.mjs';

const dir = process.argv[2];
if (!dir) throw new Error('Uso: node tools/fire-data/build.mjs <carpeta de trabajo>');
const d = buildSourced({
  dir,
  name: 'fire',
  outDir: fileURLToPath(new URL('../../app/src/modules/fire', import.meta.url)),
  check: (x) => {
    const errors = [];
    for (const k of ['lays', 'methods']) {
      const seen = new Set();
      for (const t of x[k]) {
        if (seen.has(t.id)) errors.push(`${k}: id repetido ${t.id}`);
        seen.add(t.id);
        if (!t.steps?.length) errors.push(`${k}.${t.id}: sin pasos`);
      }
    }
    return errors;
  },
});
console.log(`fuego: ${d.lays.length} fogatas, ${d.methods.length} formas de encender, ${d.regions.length} regiones, ${Object.keys(d.provinces).length} provincias, ${d.sources.length} fuentes`);
