/**
 * Fichas de peces que no salen del paquete argentino (hoy, las de Chile: `fichas-cl.json`, etapa 1 de
 * docs/investigaciones/chile-pesca.md). Entran al catálogo común `fish-especies.json`, pero no al paquete de Argentina: qué peces hay en
 * cada país, sus nombres locales y si es nativo los pone el paquete de ese país. La foto va en `app/public/fish/<id>.webp` y su crédito en
 * `images.json`, como las demás.
 *
 * build.mjs las suma al escribir el catálogo (split.mjs), así que rearmar Argentina no las borra. Para sumarlas sin rearmar Argentina
 * (el paquete argentino depende de la carpeta de trabajo y no conviene regenerarlo por una ficha):
 *   node tools/fishing-data/extra-species.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
export const EXTRA_FILES = ['./fichas-cl.json'];
/** Campos de trabajo de las fichas (fuentes, confianza, foto original, nombres del país): no van al catálogo. */
const WORK_FIELDS = ['fuentes', 'confianza', 'foto', 'nombres_chile', 'protegida'];

/** Las fichas de otros países, listas para el catálogo común (con la foto de images.json). */
export function extraSpecies() {
  const images = read(here('./images.json'));
  return EXTRA_FILES.flatMap((f) =>
    read(here(f)).species.map((sp) => {
      const out = Object.fromEntries(Object.entries(sp).filter(([k]) => !WORK_FIELDS.includes(k)));
      if (images[sp.id]) out.image = images[sp.id];
      return out;
    }),
  );
}

/** El catálogo con las fichas de otros países al final. Un id repetido pisaría la ficha (y la foto) de otra especie: error. */
export function withExtraSpecies(catalog) {
  const extra = extraSpecies();
  const ids = new Set(catalog.map((s) => s.id));
  const dup = extra.filter((s) => ids.has(s.id)).map((s) => s.id);
  if (dup.length) throw new Error(`Fichas de otro país con un id que ya está en el catálogo: ${dup.join(', ')}`);
  return [...catalog, ...extra];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = here('../../app/public/data/fish-especies.json');
  const data = read(file);
  const extraIds = new Set(extraSpecies().map((s) => s.id));
  const base = data.species.filter((s) => !extraIds.has(s.id));
  data.species = withExtraSpecies(base);
  // Fecha nueva: los teléfonos reemplazan su copia guardada solo si la nueva es posterior.
  data.generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
  writeFileSync(file, JSON.stringify(data));
  console.log(`fish-especies.json: ${base.length} peces del paquete argentino + ${extraIds.size} de otros países`);
}
