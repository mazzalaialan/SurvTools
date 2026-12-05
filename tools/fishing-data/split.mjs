/**
 * Parte el paquete de pesca armado (forma vieja, versión 1: todo junto) en el catálogo común de peces (`fish-especies.json`: ficha,
 * foto, carnadas, traducciones) y el paquete del país (`fish-AR.json`, versión 2: zonas, tramos, normas, permisos y, por especie, los
 * nombres locales y si es nativa en el país). Los crustáceos y moluscos no repiten ficha ni foto: usan las de Fauna
 * (`fauna-especies.json`, la foto en public/fauna/) y el paquete solo guarda lo propio de Pesca (grupo, agua, reglas, marea roja…).
 * La app los une (app/src/modules/fishing/fishing.ts). Especies compartidas entre países: docs/investigaciones/cobertura-por-pais.md §4.
 *
 * Lo llaman build.mjs y shellfish.mjs al escribir. Uso suelto, sobre un paquete de la forma vieja:
 *   node tools/fishing-data/split.mjs [app/public/data/fish-AR.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownAgainst, splitSpecies } from '../lib/species-split.mjs';
import { withExtraSpecies } from './extra-species.mjs';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
export const FISH_CATALOG = 'fish-especies.json';
export const SHELLFISH_CATALOG = 'fauna-especies.json';

/** Lo propio de Pesca de cada marisco, frente a su ficha de Fauna (que tiene que estar en `fauna-especies.json` de la misma carpeta). */
export function ownShellfish(species, dataDir) {
  const fauna = new Map(read(join(dataDir, SHELLFISH_CATALOG)).species.map((s) => [s.id, s]));
  return ownAgainst(species, fauna, { nested: ['estado_conservacion'], ignore: ['image', 'imageCredit'] });
}

/** Escribe el paquete de la forma vieja (`data`) partido en `out` (paquete del país) y el catálogo común en la misma carpeta. */
export function writeFishPack(data, out) {
  if (data.version === 2) {
    writeFileSync(out, JSON.stringify(data));
    return;
  }
  const dir = dirname(out);
  const { catalog: own, local } = splitSpecies(data.species, { country: ['aka', 'native'] });
  // Las fichas de peces que solo están en otro país (Chile) van al catálogo común, no al paquete argentino (extra-species.mjs).
  const catalog = withExtraSpecies(own);
  const pack = { ...data, version: 2, country: 'AR', catalog: FISH_CATALOG, species: local };
  if (data.shellfish) pack.shellfish = { ...data.shellfish, catalog: SHELLFISH_CATALOG, species: ownShellfish(data.shellfish.species, dir) };
  writeFileSync(join(dir, FISH_CATALOG), JSON.stringify({ version: 1, generatedAt: data.generatedAt, species: catalog }));
  writeFileSync(out, JSON.stringify(pack));
  console.log(`${FISH_CATALOG}: ${catalog.length} peces; ${out}: ${local.length} peces y ${pack.shellfish?.species.length ?? 0} mariscos del país`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2] ?? here('../../app/public/data/fish-AR.json');
  const data = read(file);
  if (data.version === 2) console.log(`${file} ya está partido`);
  else {
    // Fecha nueva: cambió la forma, los teléfonos que tienen el paquete viejo tienen que ver que hay uno nuevo.
    data.generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
    writeFishPack(data, file);
  }
}
