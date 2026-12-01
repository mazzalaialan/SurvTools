// Hidroponía y acuaponía: valida y copia `<carpeta de trabajo>/app/hydro-AR.json` (y las traducciones hydro-en/pt) a
// app/src/modules/garden/hydro/, dentro de la app. La investigación, con fuente, licencia y fecha de cada dato, está en
// ~/vikarg-fishing-work/hidroponia (README con huecos). Controla además que los cultivos existan en la huerta y los sistemas sean los de
// `HydroSystemKind`.
// Uso: node tools/hydro-data/build.mjs ~/vikarg-fishing-work/hidroponia
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSourced } from '../sourced-data/build.mjs';

const dir = process.argv[2];
if (!dir) throw new Error('Uso: node tools/hydro-data/build.mjs <carpeta de trabajo>');
const cropsTs = readFileSync(fileURLToPath(new URL('../../app/src/modules/garden/crops.ts', import.meta.url)), 'utf8');
const cropIds = new Set([...cropsTs.matchAll(/^\s+id: '([a-z0-9-]+)',/gm)].map((m) => m[1]));
const typesTs = readFileSync(fileURLToPath(new URL('../../app/src/core/model/types.ts', import.meta.url)), 'utf8');
const kinds = new Set([...(typesTs.match(/export type HydroSystemKind = ([^;]+);/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]));
const d = buildSourced({
  dir,
  name: 'hydro',
  outDir: fileURLToPath(new URL('../../app/src/modules/garden/hydro', import.meta.url)),
  check: (x) => {
    const errors = [];
    for (const s of x.systems) if (!kinds.has(s.id)) errors.push(`sistema desconocido «${s.id}»`);
    for (const c of [...x.crops, ...x.notSuitable]) if (!cropIds.has(c.cropId)) errors.push(`cultivo «${c.cropId}» que no está en la huerta`);
    for (const c of x.crops) for (const k of c.systems) if (!kinds.has(k)) errors.push(`${c.cropId}: sistema desconocido «${k}»`);
    return errors;
  },
});
console.log(`hidroponía: ${d.systems.length} sistemas, ${d.crops.length} cultivos (${d.notSuitable.length} no convienen), ${d.solutions.length} soluciones, ${d.problems.length} problemas, ${d.guides.length} fichas, ${d.aqua.fish.length} peces, ${d.sources.length} fuentes`);
