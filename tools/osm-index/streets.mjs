#!/usr/bin/env node
/**
 * Calles y cruces de calles de UNA provincia o región, para el buscador del mapa sin conexión (pendiente 20, etapa a2), desde un
 * extracto de OpenStreetMap ya recortado con su frontera (lo hace tools/osm-index/streets.sh con osmium).
 *
 *   osmium cat region.pbf -t way -f opl,locations_on_ways=true | node streets.mjs <AR-M> <Mendoza> <fecha-OSM> places.opl > streets-AR-M.json
 *
 * Entrada: por stdin, los tramos de calle con nombre (OPL con las coordenadas de sus nodos); en `places.opl`, los nodos place=* de la
 * región (para decir en qué localidad queda cada calle: «San Martín, Godoy Cruz»).
 *
 * Qué sale (medidas del 2026-12-06 en docs/PENDIENTES-HISTORICO.md, «Buscador del mapa: medidas»):
 * - calles: los tramos con el mismo nombre se juntan en celdas de ~5 km (una avenida larga queda en varias entradas, cada una con su
 *   localidad); el punto es el vértice más cercano al centro de los tramos juntados, para que caiga sobre la calle. Sin la línea: con
 *   ella el archivo pesaba de 2 a 3 veces más.
 * - cruces: los nodos que comparten dos calles de distinto nombre, uno por par de nombres cada ~2 km (en una cuadrícula, «San Martín y
 *   Belgrano» aparece una sola vez por barrio, no en cada cuadra donde se tocan los tramos partidos).
 * - sin números de puerta (decisión del dueño: 18 MB comprimidos solo para Argentina).
 *
 * Formato compacto, con índices a las tablas `names` y `places` y coordenadas enteras en cien milésimas de grado (~1 m):
 *   streets:   [nombre, lat, lon, localidad, …]          (de a 4; localidad -1 si no hay ninguna cerca)
 *   crossings: [nombre, nombre, lat, lon, localidad, …]   (de a 5)
 *
 * Licencia: ODbL. Crédito «© colaboradores de OpenStreetMap» y el archivo se ofrece bajo ODbL (igual que los senderos).
 */
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';

const [, , region, regionName, osmDate, placesFile] = process.argv;
if (!region || !regionName) {
  console.error('Uso: … | node streets.mjs <ISO3166-2> <nombre> [fecha-del-extracto] [places.opl] > streets-<ISO>.json');
  process.exit(1);
}

// Calles que se buscan por su nombre. Quedan afuera los caminos peatonales y los senderos (van en trails.mjs) y los ramales (_link), que
// casi nunca tienen nombre propio. `service` y `track` solo entran con nombre (todo entra solo con nombre), como los caminos vecinales.
const HIGHWAYS = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'pedestrian', 'road',
  'service', 'track',
]);

const unesc = (s) => s.replace(/%([0-9a-f]+)%/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
function tagsOf(field) {
  const t = {};
  if (!field) return t;
  for (const kv of field.split(',')) {
    const i = kv.indexOf('=');
    if (i > 0) t[unesc(kv.slice(0, i))] = unesc(kv.slice(i + 1));
  }
  return t;
}
const fieldOf = (parts, c) => parts.find((p) => p[0] === c)?.slice(1) ?? '';
const E5 = 1e5;

// Vectores que crecen (los de Argentina llegan a millones de vértices: con arreglos comunes de JS no alcanza la memoria).
class Grow {
  constructor(Type) {
    this.Type = Type;
    this.a = new Type(1 << 20);
    this.n = 0;
  }
  push(v) {
    if (this.n === this.a.length) {
      const b = new this.Type(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
  view() {
    return this.a.subarray(0, this.n);
  }
}

// 1. Lectura: cada vértice de cada calle con nombre queda en los vectores (nodo, nombre, lat, lon); cada tramo, con su primer vértice.
const names = [];
const nameIdx = new Map();
const vNode = new Grow(Float64Array); // los ids de nodo de OSM pasan de 2^32: Float64 los guarda exactos hasta 2^53
const vName = new Grow(Int32Array);
const vLat = new Grow(Int32Array);
const vLon = new Grow(Int32Array);
const wayStart = new Grow(Int32Array);
let ways = 0;
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (line[0] !== 'w') continue;
  const parts = line.split(' ');
  const tags = tagsOf(fieldOf(parts, 'T'));
  const name = tags.name?.trim();
  if (!name || !HIGHWAYS.has(tags.highway)) continue;
  let ni = nameIdx.get(name);
  if (ni === undefined) {
    ni = names.length;
    names.push(name);
    nameIdx.set(name, ni);
  }
  const start = vNode.n;
  for (const n of fieldOf(parts, 'N').split(',')) {
    const m = /^n(\d+)x(-?[\d.]+)y(-?[\d.]+)/.exec(n);
    if (!m) continue;
    vNode.push(+m[1]);
    vName.push(ni);
    vLon.push(Math.round(+m[2] * E5));
    vLat.push(Math.round(+m[3] * E5));
  }
  if (vNode.n - start >= 1) {
    wayStart.push(start);
    ways++;
  }
}
wayStart.push(vNode.n);
const node = vNode.view();
const nm = vName.view();
const lat = vLat.view();
const lon = vLon.view();
const starts = wayStart.view();

// 2. Localidades: ciudad, pueblo, villa, barrio o paraje más «cercano», con la distancia achicada según la importancia del lugar (una
// calle a 3 km del centro de una ciudad queda en la ciudad, no en el paraje que está a 2 km).
const PLACE_WEIGHT = { city: 3, town: 2, village: 1.5, suburb: 1.5, hamlet: 1, locality: 0.7 };
const MAX_KM = 15;
const places = [];
if (placesFile) {
  for (const line of readFileSync(placesFile, 'utf8').split('\n')) {
    if (line[0] !== 'n') continue;
    const parts = line.split(' ');
    const tags = tagsOf(fieldOf(parts, 'T'));
    const w = PLACE_WEIGHT[tags.place];
    const x = +fieldOf(parts, 'x');
    const y = +fieldOf(parts, 'y');
    if (!w || !tags.name || !Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) continue;
    places.push({ name: tags.name.trim(), lat: y, lon: x, w });
  }
}
const PCELL = 0.2; // ~20 km: con las vecinas cubre los 15 km
const pgrid = new Map();
const pkey = (la, lo) => `${Math.floor(la / PCELL)},${Math.floor(lo / PCELL)}`;
places.forEach((p, i) => {
  const k = pkey(p.lat, p.lon);
  (pgrid.get(k) ?? pgrid.set(k, []).get(k)).push(i);
});
const placeOut = [];
const placeOutIdx = new Map();
function placeFor(la, lo) {
  const cy = Math.floor(la / PCELL);
  const cx = Math.floor(lo / PCELL);
  const kx = Math.cos(la * (Math.PI / 180));
  let best = -1;
  let bestScore = Infinity;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      for (const i of pgrid.get(`${cy + dy},${cx + dx}`) ?? []) {
        const p = places[i];
        const km = Math.hypot(p.lat - la, (p.lon - lo) * kx) * 111.2;
        if (km > MAX_KM) continue;
        const score = km / p.w;
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      }
  if (best < 0) return -1;
  const name = places[best].name;
  let o = placeOutIdx.get(name);
  if (o === undefined) {
    o = placeOut.length;
    placeOut.push(name);
    placeOutIdx.set(name, o);
  }
  return o;
}

// 3. Calles: tramos del mismo nombre juntados por celda de ~5 km (la celda del punto medio de cada tramo).
const SCELL = 0.045;
const clusters = new Map(); // "nombre,cy,cx" -> { name, sumLat, sumLon, n, ways: [] }
for (let w = 0; w < ways; w++) {
  const a = starts[w];
  const b = starts[w + 1];
  const mid = (a + b - 1) >> 1;
  const k = `${nm[a]},${Math.floor(lat[mid] / E5 / SCELL)},${Math.floor(lon[mid] / E5 / SCELL)}`;
  let c = clusters.get(k);
  if (!c) clusters.set(k, (c = { name: nm[a], sumLat: 0, sumLon: 0, n: 0, ways: [] }));
  for (let i = a; i < b; i++) {
    c.sumLat += lat[i];
    c.sumLon += lon[i];
  }
  c.n += b - a;
  c.ways.push(w);
}
const streets = [];
for (const c of clusters.values()) {
  const cLat = c.sumLat / c.n;
  const cLon = c.sumLon / c.n;
  let best = -1;
  let bestD = Infinity;
  for (const w of c.ways)
    for (let i = starts[w]; i < starts[w + 1]; i++) {
      const d = (lat[i] - cLat) ** 2 + (lon[i] - cLon) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  streets.push([c.name, lat[best], lon[best], placeFor(lat[best] / E5, lon[best] / E5)]);
}

// 4. Cruces: se ordenan los vértices por id de nodo; un nodo con dos o más nombres distintos es un cruce. Un par de nombres queda una
// vez por celda de ~2 km (la primera que aparece en el orden de los nodos: da lo mismo cuál).
const order = new Uint32Array(node.length);
for (let i = 0; i < order.length; i++) order[i] = i;
order.sort((x, y) => node[x] - node[y]);
const CCELL = 0.02;
const seen = new Set();
const crossings = [];
for (let i = 0; i < order.length; ) {
  let j = i + 1;
  while (j < order.length && node[order[j]] === node[order[i]]) j++;
  if (j - i > 1) {
    const ns = [...new Set(Array.from(order.subarray(i, j), (r) => nm[r]))].sort((x, y) => x - y);
    const r = order[i];
    for (let p = 0; p < ns.length; p++)
      for (let q = p + 1; q < ns.length; q++) {
        const k = `${ns[p]},${ns[q]},${Math.floor(lat[r] / E5 / CCELL)},${Math.floor(lon[r] / E5 / CCELL)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        crossings.push([ns[p], ns[q], lat[r], lon[r], placeFor(lat[r] / E5, lon[r] / E5)]);
      }
  }
  i = j;
}

// 5. Salida. Los nombres que quedaron se renumeran por orden alfabético (el archivo cambia menos de un mes a otro y comprime mejor).
const used = [...new Set([...streets.map((s) => s[0]), ...crossings.flatMap((c) => [c[0], c[1]])])].sort((x, y) =>
  names[x].localeCompare(names[y], 'es'),
);
const renum = new Map(used.map((n, i) => [n, i]));
streets.sort((x, y) => renum.get(x[0]) - renum.get(y[0]) || x[1] - y[1]);
crossings.sort((x, y) => renum.get(x[0]) - renum.get(y[0]) || renum.get(x[1]) - renum.get(y[1]) || x[2] - y[2]);
const out = {
  country: region.slice(0, 2),
  region,
  regionName,
  generatedAt: new Date().toISOString().slice(0, 10),
  osmDate: osmDate || null,
  source: 'OpenStreetMap',
  license: 'ODbL',
  credit: '© colaboradores de OpenStreetMap (ODbL)',
  places: placeOut,
  names: used.map((n) => names[n]),
  streets: streets.flatMap((s) => [renum.get(s[0]), s[1], s[2], s[3]]),
  crossings: crossings.flatMap((c) => [renum.get(c[0]), renum.get(c[1]), c[2], c[3], c[4]]),
};
process.stdout.write(JSON.stringify(out));
console.error(
  `${region} ${regionName}: ${ways} tramos, ${used.length} nombres, ${streets.length} calles, ${crossings.length} cruces, ${placeOut.length} localidades`,
);
