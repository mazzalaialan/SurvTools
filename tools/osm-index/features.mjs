#!/usr/bin/env node
/**
 * Accidentes geográficos con nombre de un país, para el buscador del mapa sin conexión (pendiente 20, etapa b): cerros, volcanes, pasos y
 * portezuelos, glaciares y lagos de OpenStreetMap.
 *
 * Lee de la entrada el `osmium export -f geojsonseq --add-unique-id=type_id` de los elementos ya filtrados y recortados con la frontera del
 * país (lo hace tools/osm-index/countries.sh) y escribe `geo-<PAÍS>.json`:
 *
 *   { country, generatedAt, osmDate, license, items: [[nombre, clase, lat, lon, alt?, caja?], …] }
 *
 * clase: 'peak' (natural=peak), 'volcano' (natural=volcano), 'pass' (mountain_pass=yes o natural=saddle), 'glacier' (natural=glacier) o
 * 'lake' (natural=water con water=lake, reservoir, lagoon, pond, oxbow o sin water). alt: altura en metros (ele), si viene. caja: [s, w, n, e]
 * de los glaciares y lagos (para encuadrarlos). El punto de un área es el centro de su caja exterior más grande.
 *
 * A mano:  osmium tags-filter X.osm.pbf nwr/natural=peak,volcano,saddle,glacier,water nwr/mountain_pass=yes -o g.pbf
 *          osmium tags-filter g.pbf nwr/name -o gn.pbf && osmium extract -p PAIS.geojson gn.pbf -o gc.pbf
 *          osmium export gc.pbf -f geojsonseq --add-unique-id=type_id -o - | node tools/osm-index/features.mjs AR 2026-12-05 > geo-AR.json
 *
 * Por qué OSM: no hay un nomenclátor oficial abierto con cerros, pasos y glaciares en un solo lugar (el IGN y el Inventario Nacional de
 * Glaciares de Argentina y la DGA de Chile tienen capas sueltas; ver docs/investigaciones/buscador-geografia.md). Licencia ODbL: crédito
 * «© colaboradores de OpenStreetMap».
 */
import { createInterface } from 'node:readline';

const [, , cc, osmDate] = process.argv;
if (!cc) {
  console.error('Uso: … | node tools/osm-index/features.mjs <PAÍS> [fecha-del-extracto] > geo-<PAÍS>.json');
  process.exit(1);
}

const LAKE_WATER = new Set(['lake', 'reservoir', 'lagoon', 'pond', 'oxbow']);

/** Clase del elemento según sus etiquetas, o null si no entra. */
function kindOf(t) {
  if (t.natural === 'volcano') return 'volcano';
  if (t.natural === 'peak') return 'peak';
  if (t.mountain_pass === 'yes' || t.natural === 'saddle') return 'pass';
  if (t.natural === 'glacier') return 'glacier';
  if (t.natural === 'water' && (t.water === undefined || LAKE_WATER.has(t.water))) return 'lake';
  return null;
}

/** Altura en metros de `ele` («6961», «6961 m», «6.961», «4500;4600»), o undefined si no se entiende o es absurda. */
function eleOf(v) {
  if (!v) return undefined;
  const s = String(v).split(';')[0].trim().replace(/\s*m$/i, '');
  // «6.961» es separador de miles (no hay alturas con decimales de metro que importen acá); «6,961» también.
  const n = /^\d{1,2}[.,]\d{3}$/.test(s) ? Number(s.replace(/[.,]/, '')) : Number(s.replace(',', '.'));
  if (!Number.isFinite(n) || n < -500 || n > 7000) return undefined;
  return Math.round(n);
}

const r5 = (x) => Math.round(x * 1e5) / 1e5;

function boxOfRing(ring) {
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (const [lon, lat] of ring) {
    if (lat < s) s = lat;
    if (lat > n) n = lat;
    if (lon < w) w = lon;
    if (lon > e) e = lon;
  }
  return [s, w, n, e];
}

/** Punto y caja de la geometría: un nodo es su punto; un área, el centro de su caja (la de todos sus anillos exteriores). */
function placeOf(g) {
  if (g.type === 'Point') return { lat: g.coordinates[1], lon: g.coordinates[0] };
  const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : g.type === 'LineString' ? [g.coordinates] : [];
  const boxes = rings.filter((r) => r?.length).map(boxOfRing);
  if (!boxes.length) return null;
  const box = boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  // Un camino con mountain_pass=yes (el paso sobre la ruta) se toma como un punto.
  if (g.type === 'LineString') return { lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2 };
  return { lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2, box: box.map(r5) };
}

const items = [];
const seen = new Map();
for await (const raw of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const line = raw.replace(/^\u001e/, '').trim();
  if (!line) continue;
  let f;
  try {
    f = JSON.parse(line);
  } catch {
    continue;
  }
  const t = f.properties ?? {};
  const name = (t.name ?? '').trim();
  const kind = kindOf(t);
  if (!name || !kind || !f.geometry) continue;
  const p = placeOf(f.geometry);
  if (!p) continue;
  // Un mismo lago o glaciar partido en varios polígonos con el mismo nombre (y el cerro cargado como nodo y como área): queda uno por
  // nombre y clase en ~2 km (el de caja más grande).
  const key = `${kind}|${name.toLowerCase()}|${Math.round(p.lat * 50)}|${Math.round(p.lon * 50)}`;
  const ele = kind === 'lake' || kind === 'glacier' ? undefined : eleOf(t.ele);
  const item = [name, kind, r5(p.lat), r5(p.lon)];
  if (ele !== undefined || p.box) item.push(ele ?? null);
  if (p.box) item.push(p.box);
  const prev = seen.get(key);
  if (prev !== undefined) {
    const old = items[prev];
    const area = (b) => (b ? (b[2] - b[0]) * (b[3] - b[1]) : 0);
    if (area(p.box) > area(old[5])) items[prev] = item;
    else if (old[4] == null && ele !== undefined) old[4] = ele;
    continue;
  }
  seen.set(key, items.length);
  items.push(item);
}

items.sort((a, b) => a[0].localeCompare(b[0], 'es'));
const count = {};
for (const it of items) count[it[1]] = (count[it[1]] ?? 0) + 1;
console.error(`${cc}: ${items.length} accidentes geográficos ${JSON.stringify(count)}`);
process.stdout.write(
  JSON.stringify({
    country: cc,
    generatedAt: new Date().toISOString().slice(0, 10),
    osmDate: osmDate || null,
    license: '© colaboradores de OpenStreetMap (ODbL)',
    items,
  }),
);
