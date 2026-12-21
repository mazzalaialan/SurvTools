#!/usr/bin/env node
/**
 * Subcapa «Militares» de Zonas restringidas (pendiente 32, etapa 4): instalaciones de las Fuerzas Armadas y unidades penitenciarias de
 * OpenStreetMap (© colaboradores de OpenStreetMap, ODbL), y la franja de 1 NM alrededor donde los drones no pueden operar (RAAC 100.17 g,
 * Res. ANAC 312/2026). No hay lista oficial abierta con ubicación: lo de OSM es parcial (docs/investigaciones/espacio-aereo.md).
 * Entran las fuerzas de seguridad federales (Gendarmería, Prefectura, PSA: «Fuerzas … de Seguridad» de la regla); no las comisarías
 * (policía, no fuerza de seguridad) ni búnkeres o pistas de obstáculos. Las cárceles federales que faltan en OSM salen de las fichas
 * del Servicio Penitenciario Federal (spf-AR.json: el pin de cada ficha de argentina.gob.ar, CC BY 4.0, 2026-12-20).
 *
 * Necesita osmium y GDAL (ogr2ogr con el dialecto SQLite, para ensanchar y unir). Salida: app/public/data/military-<PAÍS>.json; después
 * `npm run data-sizes` en app/.
 *
 * Otros países (sin fuerzas de seguridad ni cárceles del SPF, que son de la Argentina): con su extracto, el código y la distancia de su
 * norma, p. ej. Bolivia, 2 km del perímetro (DGAC BR-0004/26, 100.040 a.10): `military.mjs bolivia-latest.osm.pbf BO 2000`; Uruguay y Chile, 0 (sobrevuelo prohibido, sin franja).
 *
 * Uso: node tools/airspace-data/military.mjs [argentina-latest.osm.pbf] [AR] [1852]   (por omisión, el extracto de los senderos)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { militaryKind } from './militaryKind.mjs';
import { simplified } from '../lib/osm-geo.mjs';

const PBF = process.argv[2] ?? join(homedir(), 'vikarg-trails-work', 'argentina-latest.osm.pbf');
const WORK = join(homedir(), 'vikarg-airspace-work', 'osm');
const CC = process.argv[3] ?? 'AR';
const OUT = fileURLToPath(new URL(`../../app/public/data/military-${CC}.json`, import.meta.url));
const NM = Number(process.argv[4] ?? 1852);
mkdirSync(WORK, { recursive: true });

const filtered = join(WORK, `mil-${CC}.osm.pbf`);
const seq = join(WORK, `mil-${CC}.geojsonseq`);
execFileSync('osmium', ['tags-filter', '-O', '-o', filtered, PBF, 'nwr/landuse=military', 'nwr/military', 'nwr/amenity=prison', 'nwr/amenity=police', 'nwr/office=government'], { stdio: 'inherit' });
execFileSync('osmium', ['export', '-O', '-f', 'geojsonseq', '-o', seq, filtered], { stdio: 'inherit' });

const r5 = (n) => Math.round(n * 1e5) / 1e5;
/**
 * Bolivia (DGAC BR-0004/26, 100.040 a.10: «bases militares o de policía»): de la policía, solo lo que por nombre es base o unidad. Los
 * módulos, estaciones integrales (EPI), retenes y puestos son cientos y con 2 km taparían ciudades enteras.
 */
const BO_POLICE_BASE = /\b(base|comando|batall[oó]n|regimiento|escuadr[oó]n|umopar|felcn|utop|academia|anapol|escuela|cuartel|unidad t[aá]ctica)\b/i;
const boPoliceBase = (p) => CC === 'BO' && p.amenity === 'police' && BO_POLICE_BASE.test(p.name ?? '') && !/^estaci[oó]n policial/i.test(p.name ?? '');
const installations = [];
const forBuffer = [];
for (const line of readFileSync(seq, 'utf8').split('\n')) {
  const text = line.replace(/^\x1e/, '').trim();
  if (!text) continue;
  const f = JSON.parse(text);
  const k = militaryKind(f.properties) ?? (boPoliceBase(f.properties) ? { k: 'sec', t: 'policeBase' } : null);
  if (!k || (CC !== 'AR' && k.k === 'sec' && k.t !== 'policeBase') || !['Point', 'Polygon', 'MultiPolygon'].includes(f.geometry.type)) continue;
  const p = f.properties;
  const item = { n: p.name ?? p.official_name ?? null, k: k.k, t: k.t, ...(p.operator ? { o: p.operator } : {}) };
  if (f.geometry.type === 'Point') item.pt = f.geometry.coordinates.map(r5);
  else {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    // Solo el anillo exterior, simplificado a ~30 m (para tocarlo en el mapa alcanza).
    item.polys = simplified(polys.map((p) => [p[0]]), 0.0003, 0).map((p) => p[0].map(([x, y]) => [r5(x), r5(y)]));
    if (!item.polys.length) continue;
  }
  installations.push(item);
  forBuffer.push({ type: 'Feature', properties: {}, geometry: f.geometry });
}

// Cárceles federales que OSM no tiene (Devoto, por ejemplo): el pin de la ficha del SPF, si no hay ya una cárcel de OSM a menos de 1,5 km.
const spf = CC === 'AR' ? JSON.parse(readFileSync(new URL('./spf-AR.json', import.meta.url), 'utf8')) : { units: [] };
const near = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * 111_320 < 1500;
const prisonPts = installations.filter((i) => i.k === 'prison').flatMap((i) => (i.pt ? [i.pt] : i.polys.flat()));
let fromSpf = 0;
for (const u of spf.units) {
  if (prisonPts.some((p) => near(p, u.pt))) continue;
  installations.push({ n: u.n, k: 'prison', t: 'prison', o: 'Servicio Penitenciario Federal', pt: u.pt });
  forBuffer.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: u.pt } });
  fromSpf++;
}

// Franja de 1 NM: cada instalación ensanchada en metros (Mercator, corregido por la latitud) y todas unidas en una sola figura.
const src = join(WORK, 'mil-src.geojson');
const buf = join(WORK, 'mil-buffer.geojson');
writeFileSync(src, JSON.stringify({ type: 'FeatureCollection', features: forBuffer }));
const sql = `SELECT ST_SimplifyPreserveTopology(ST_Union(ST_Transform(ST_Buffer(ST_Transform(geometry, 3857), ${NM} / cos(radians(ST_Y(ST_Centroid(geometry))))), 4326)), 0.0004) AS geometry FROM "mil-src"`;
let bufferPolys = [];
// Distancia 0 (Uruguay: se prohíbe sobrevolar, sin franja): solo las instalaciones.
if (NM > 0) {
  rmSync(buf, { force: true }); // el GeoJSON de GDAL no se sobrescribe (DeleteLayer no soportado)
  execFileSync('ogr2ogr', ['-f', 'GeoJSON', '-dialect', 'sqlite', '-sql', sql, buf, src], { stdio: 'inherit' });
  const g = JSON.parse(readFileSync(buf, 'utf8')).features[0].geometry;
  bufferPolys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((poly) => poly.map((ring) => ring.map(([x, y]) => [r5(x), r5(y)])));
}

const extract = statSync(PBF).mtime.toISOString().slice(0, 10);
const pack = {
  country: CC,
  generatedAt: new Date().toISOString().slice(0, 10),
  source: { name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: extract },
  ...(spf.source && { spfSource: spf.source }),
  bufferM: NM,
  installations,
  buffer: bufferPolys,
};
if (installations.length < (CC === 'AR' ? 500 : 10)) throw new Error(`muy pocas instalaciones (${installations.length}): ¿cambió el extracto?`);
writeFileSync(OUT, JSON.stringify(pack) + '\n');
const count = (k) => installations.filter((i) => i.k === k).length;
console.log(`military-${CC}.json: ${installations.length} instalaciones (militares ${count('mil')}, penitenciarias ${count('prison')}, ${fromSpf} del SPF, fuerzas de seguridad ${count('sec')}), franja en ${bufferPolys.length} polígonos, extracto del ${extract}`);
