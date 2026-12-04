/**
 * Límites de 2.º nivel de Chile (`app/public/data/limites-CL.json`): las 16 regiones y sus 56 provincias, para Fauna (y más
 * adelante Plantas, Hongos y Granja), como `limites-AR.json` en Argentina. Decisión del dueño (2026-12-04): el 2.º nivel son las
 * provincias, que es el nivel 2 de GADM, el mismo que GBIF asigna a cada registro (docs/investigaciones/chile-fauna.md).
 *
 * Uso: `node tools/fauna-data/limits-cl.mjs ~/vikarg-fishing-work/fauna/chile`
 *
 * Lee `bcn/prov/Provincias.{shp,dbf}` de la carpeta de trabajo: capa de provincias de la Biblioteca del Congreso Nacional de Chile
 * (Mapoteca, División Político Administrativa: https://www.bcn.cl/siit/mapas_vectoriales/index_html, Provincias_Final.zip),
 * en Web Mercator. Condición de uso declarada: libre citando a la BCN (crédito en la app). Se reproyecta a grados, se simplifica
 * a ~1 km como los departamentos de Argentina y se calculan los vecinos.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromWebMercator, readDbf, readPolygons, signedArea } from '../lib/shp.mjs';
import { addNeighbors, simplifyRings } from '../lib/limits.mjs';

const work = process.argv[2];
if (!work) {
  console.error('Uso: node tools/fauna-data/limits-cl.mjs <carpeta de trabajo de fauna de Chile>');
  process.exit(1);
}

/** Código de región (CUT) → nombre como en el resto de la app (app/src/modules/weathermap/geo-data.json). */
const REGION = {
  1: 'Tarapacá', 2: 'Antofagasta', 3: 'Atacama', 4: 'Coquimbo', 5: 'Valparaíso', 6: "Libertador General Bernardo O'Higgins", 7: 'Maule',
  8: 'Bío-Bío', 9: 'La Araucanía', 10: 'Los Lagos', 11: 'Aisén del General Carlos Ibáñez del Campo', 12: 'Magallanes y Antártica Chilena',
  13: 'Región Metropolitana de Santiago', 14: 'Los Ríos', 15: 'Arica y Parinacota', 16: 'Ñuble',
};
/** Nombres de la capa sin tilde. */
const FIX = { Chiloe: 'Chiloé', 'Ultima Esperanza': 'Última Esperanza' };
/** El territorio antártico reclamado (comuna Antártica, provincia Antártica Chilena) no se dibuja: solo lo continental e insular. */
const SOUTH = -60;

const base = join(work, 'bcn', 'prov', 'Provincias');
const rows = readDbf(`${base}.dbf`);
const shapes = readPolygons(`${base}.shp`);
const regions = new Map();
rows.forEach((row, i) => {
  const region = REGION[Number(row.codregion)];
  if (!region || !shapes[i]) return; // «Zona sin demarcar» (código 0)
  // En el shapefile, los anillos exteriores van en sentido horario (área negativa); los huecos no se usan.
  const outer = shapes[i].filter((r) => signedArea(r) < 0).map((r) => r.map(fromWebMercator)).filter((r) => r.some(([, lat]) => lat > SOUTH));
  const name = FIX[row.Provincia] ?? row.Provincia;
  if (!regions.has(region)) regions.set(region, []);
  regions.get(region).push({ name, rings: simplifyRings(outer) });
});
const list = [...regions].map(([name, depts]) => ({ name, depts: depts.sort((a, b) => a.name.localeCompare(b.name, 'es')) }));
list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
addNeighbors(list);

const limits = {
  version: 1,
  generatedAt: new Date().toISOString().slice(0, 19) + 'Z',
  country: 'CL',
  levels: ['región', 'provincia'],
  source: { name: 'Biblioteca del Congreso Nacional de Chile (BCN), Mapoteca', license: 'uso libre citando a la BCN', url: 'https://www.bcn.cl/siit/mapas_vectoriales/index_html', date: '2026-12-04' },
  regions: list,
};
const dest = fileURLToPath(new URL('../../app/public/data/limites-CL.json', import.meta.url));
writeFileSync(dest, JSON.stringify(limits));
const n = list.reduce((s, r) => s + r.depts.length, 0);
console.log(`limites-CL.json: ${list.length} regiones, ${n} provincias, ${Math.round(JSON.stringify(limits).length / 1024)} KB`);
