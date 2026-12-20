#!/usr/bin/env node
/**
 * Contornos de las zonas de la ENR 5.1 que la AIP describe por calles y no por coordenadas (hoy, la SAR 64 «Ciudad de Córdoba»:
 * «limitada por el circuito de Av. Circunvalación Agustín Tosco»). Se arman con las vías de OpenStreetMap (© colaboradores de OSM,
 * ODbL): se ensancha la avenida 150 m (cierra los huecos de los cruces y une las dos calzadas), se rellena el anillo y se vuelve a
 * achicar 150 m, con lo que el borde queda sobre la calzada exterior. Salida: tools/airspace-data/outlines-AR.json, que build.mjs
 * usa para las zonas sin geometría. Necesita osmium y GDAL (dialecto SQLite).
 *
 * Uso: node tools/airspace-data/outlines.mjs [argentina-latest.osm.pbf]
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const extract = statSync(PBF).mtime.toISOString().slice(0, 10);
writeFileSync(OUT, JSON.stringify({ source: { name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: extract }, zones }) + '\n');
