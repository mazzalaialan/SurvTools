#!/usr/bin/env node
/**
 * Contornos de las zonas de la ENR 5.1 que la AIP describe por calles y no por coordenadas (hoy, la SAR 64 «Ciudad de Córdoba»:
 * «limitada por el circuito de Av. Circunvalación Agustín Tosco»). Se arman con las vías de OpenStreetMap (© colaboradores de OSM,
 * ODbL): se ensancha la avenida 150 m (cierra los huecos de los cruces y une las dos calzadas), se rellena el anillo y se vuelve a
 * achicar 150 m, con lo que el borde queda sobre la calzada exterior. Salida: tools/airspace-data/outlines-AR.json, que build.mjs
 * usa para las zonas sin geometría. Necesita osmium y GDAL (dialecto SQLite).
 *
 * También las áreas protegidas provinciales con regla propia para drones (no son de la APN, no van en parks-data.json), de OSM:
 * - Río Negro, todas las Áreas Naturales Protegidas provinciales (`operator` = Provincia de Río Negro): uso recreativo y deportivo
 *   prohibido, el resto con autorización (comunicado del 24/02/2026; reglamento actualizado el 02/07/2026). Rojo.
 * - Parque Provincial Aconcagua (Mendoza): volar sin autorización es infracción (reglamento de temporada). Amarillo.
 * Detalle en ~/vikarg-airspace-work/apn-drones.md y docs/FUENTES-DE-DATOS.md.
 *
 * Uso: node tools/airspace-data/outlines.mjs [argentina-latest.osm.pbf]
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simplified } from '../lib/osm-geo.mjs';
import { provincialRule } from './provincial.mjs';

const PBF = process.argv[2] ?? join(homedir(), 'vikarg-trails-work', 'argentina-latest.osm.pbf');
const OUT = fileURLToPath(new URL('./outlines-AR.json', import.meta.url));
const MARGIN_M = 150;

/** Zonas: id de la ENR 5.1, rectángulo donde buscar (oeste, sur, este, norte) y nombre exacto de la vía en OSM. */
const ZONES = [{ id: 'SAR 64', bbox: [-64.35, -31.55, -64.05, -31.3], road: 'Avenida de Circunvalación Agustín Tosco' }];

const work = mkdtempSync(join(tmpdir(), 'outlines-'));
const sql = (q, out, src) => execFileSync('ogr2ogr', ['-f', 'GeoJSON', '-dialect', 'sqlite', '-sql', q, out, src], { stdio: 'inherit' });
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const zones = {};
for (const z of ZONES) {
  const cut = join(work, 'cut.osm.pbf');
  execFileSync('osmium', ['extract', '-O', '-b', z.bbox.join(','), '-o', cut, PBF], { stdio: 'inherit' });
  execFileSync('osmium', ['tags-filter', '-O', '-o', join(work, 'road.osm.pbf'), cut, `w/name=${z.road}`], { stdio: 'inherit' });
  execFileSync('osmium', ['export', '-O', '-f', 'geojson', '--geometry-types=linestring', '-o', join(work, 'road.geojson'), join(work, 'road.osm.pbf')], { stdio: 'inherit' });
  // Metros en Mercator: se corrige por la latitud del centro.
  const m = MARGIN_M / Math.cos((((z.bbox[1] + z.bbox[3]) / 2) * Math.PI) / 180);
  sql(`SELECT ST_Transform(ST_Buffer(ST_Union(ST_Transform(geometry, 3857)), ${m}), 4326) AS geometry FROM road`, join(work, 'buf.geojson'), join(work, 'road.geojson'));
  const buf = JSON.parse(readFileSync(join(work, 'buf.geojson'), 'utf8'));
  const g = buf.features[0]?.geometry;
  // Un solo polígono con un hueco: el anillo cerró. Si no, la vía está cortada en OSM y no se inventa el borde.
  if (g?.type !== 'Polygon' || g.coordinates.length !== 2) throw new Error(`${z.id}: la vía «${z.road}» no forma un anillo cerrado`);
  writeFileSync(join(work, 'filled.geojson'), JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [g.coordinates[0]] } }] }));
  sql(`SELECT ST_Transform(ST_SimplifyPreserveTopology(ST_Buffer(ST_Transform(geometry, 3857), -${m}), 20), 4326) AS geometry FROM filled`, join(work, 'out.geojson'), join(work, 'filled.geojson'));
  const ring = JSON.parse(readFileSync(join(work, 'out.geojson'), 'utf8')).features[0].geometry.coordinates[0];
  zones[z.id] = ring.map(([x, y]) => [r5(x), r5(y)]);
  console.log(`${z.id}: ${ring.length} puntos`);
}
// Zonas cuyo límite oeste es el límite FIR MENDOZA/SANTIAGO, que la ENR 2.1 define como el límite internacional con Chile: se
// toma la frontera de OSM (admin_level=2) entre los dos paralelos. Hoy, la SAR 114 «Cordillera de la Totora»: desde la frontera en
// 31°04' S hasta 31°26' S 69°28' W, hasta la frontera en 31°37' S y por la frontera al norte hasta el primer punto.
const BORDER_ZONES = [{ id: 'SAR 114', north: -(31 + 4 / 60), south: -(31 + 37 / 60), east: [-(69 + 28 / 60), -(31 + 26 / 60)] }];
for (const z of BORDER_ZONES) {
  const cut = join(work, 'bcut.osm.pbf');
  execFileSync('osmium', ['extract', '-O', '-b', [-72, z.south - 0.2, -68, z.north + 0.2].join(','), '-o', cut, PBF], { stdio: 'inherit' });
  execFileSync('osmium', ['tags-filter', '-O', '-o', join(work, 'border.osm.pbf'), cut, 'w/admin_level=2'], { stdio: 'inherit' });
  execFileSync('osmium', ['export', '-O', '-f', 'geojson', '--geometry-types=linestring', '-o', join(work, 'border.geojson'), join(work, 'border.osm.pbf')], { stdio: 'inherit' });
  sql(`SELECT ST_Intersection(ST_LineMerge(ST_Union(geometry)), BuildMbr(-72, ${z.south}, -68, ${z.north}, 4326)) AS geometry FROM border`, join(work, 'bline.geojson'), join(work, 'border.geojson'));
  const g = JSON.parse(readFileSync(join(work, 'bline.geojson'), 'utf8')).features[0]?.geometry;
  // Un solo tramo de frontera entre los dos paralelos; si no, OSM cambió y no se inventa el borde.
  if (g?.type !== 'LineString') throw new Error(`${z.id}: la frontera entre ${z.north} y ${z.south} no es un solo tramo (${g?.type})`);
  const line = g.coordinates[0][1] < g.coordinates.at(-1)[1] ? g.coordinates : [...g.coordinates].reverse(); // de sur a norte
  const ring = [line.at(-1), z.east, ...line];
  zones[z.id] = simplified([[ring]], 0.001, 0)[0][0].map(([x, y]) => [r5(x), r5(y)]);
  console.log(`${z.id}: ${zones[z.id].length} puntos`);
}
// Áreas provinciales: todas las áreas protegidas del país y se eligen por operador o nombre (provincial.mjs).
execFileSync('osmium', ['tags-filter', '-O', '-o', join(work, 'pa.osm.pbf'), PBF, 'wr/boundary=protected_area'], { stdio: 'inherit' });
execFileSync('osmium', ['export', '-O', '-f', 'geojsonseq', '--geometry-types=polygon', '-o', join(work, 'pa.geojsonseq'), join(work, 'pa.osm.pbf')], { stdio: 'inherit' });
const areas = [];
for (const line of readFileSync(join(work, 'pa.geojsonseq'), 'utf8').split('\n')) {
  const text = line.replace(/^\x1e/, '').trim();
  if (!text) continue;
  const f = JSON.parse(text);
  const rule = provincialRule(f.properties);
  if (!rule) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  // ~30 m: alcanza para tocarla en el mapa; solo el borde exterior. Las franjas angostas (el Paisaje Protegido Camino Colonia La
  // Luisa son ~17 m a lo largo del camino) desaparecen al simplificar: esas van tal cual.
  const outer = polys.map((p) => [p[0]]);
  const kept = simplified(outer, 0.0003, 0);
  const area = (kept.length ? kept : outer).map((p) => [p[0].map(([x, y]) => [r5(x), r5(y)])]);
  if (area.length) areas.push({ n: f.properties.name, rule, area });
}
if (!areas.some((a) => a.rule === 'rn') || !areas.some((a) => a.rule === 'aconcagua')) throw new Error(`áreas provinciales incompletas (${areas.length}): ¿cambió OSM?`);
console.log(`áreas provinciales: ${areas.map((a) => a.n).join(', ')}`);

const extract = statSync(PBF).mtime.toISOString().slice(0, 10);
writeFileSync(OUT, JSON.stringify({ source: { name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: extract }, zones, areas }) + '\n');
