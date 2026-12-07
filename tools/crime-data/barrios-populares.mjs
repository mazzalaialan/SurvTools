#!/usr/bin/env node
/**
 * Barrios populares y conjuntos habitacionales de la Argentina (pendiente 18; fuentes y decisión del dueño del 2026-12-07 en
 * docs/investigaciones/zonas-peligrosas.md). Genera `app/public/data/popular-AR.json`: el contorno, el nombre y la clase oficial de cada
 * uno, para la capa «Barrios populares» del mapa sin conexión. No lleva nada más (ni familias, ni servicios, ni personas).
 *
 * Fuentes:
 * 1. RENABAP (Registro Nacional de Barrios Populares, datos.gob.ar, Creative Commons Attribution): villas y asentamientos de todo el
 *    país, salvo la Ciudad de Buenos Aires, que sale de 2.
 * 2. BA Data «Barrios populares» (Ministerio de Desarrollo Humano y Hábitat de la Ciudad, CC-BY-2.5-AR): villas, asentamientos, núcleos
 *    habitacionales transitorios, conjuntos habitacionales y barrios municipales de la Ciudad. Más nuevo que el RENABAP.
 * 3. OpenStreetMap (ODbL), del extracto de Geofabrik de la Argentina, solo fuera de la Ciudad:
 *    - conjuntos habitacionales: no hay una etiqueta que los marque, así que se toman por el nombre (complejo, conjunto o núcleo
 *      habitacional, monoblock, FONAVI) y una lista de los grandes del conurbano que tienen otro nombre (`KNOWN`, como Fuerte Apache,
 *      cargado como «Barrio Ejército de los Andes»);
 *    - villas y asentamientos cargados en OSM (`residential=irregular_settlement`) que el RENABAP no tiene.
 *
 * Uso: node tools/crime-data/barrios-populares.mjs [extracto.osm.pbf]
 *   (por defecto ~/vikarg-trails-work/argentina-latest.osm.pbf; necesita osmium. Lo bajado queda en ~/vikarg-crime-work/popular)
 * Después: `npm run data-sizes` en app/.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/public/data/popular-AR.json', import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'popular');
const PBF = process.argv[2] ?? join(homedir(), 'vikarg-trails-work', 'argentina-latest.osm.pbf');

const RENABAP_URL = 'https://archivo.infraestructura.gob.ar/dataset/ssisu/20231205_info_publica.geojson';
const RENABAP_PAGE = 'https://datos.gob.ar/dataset/habitat-registro-nacional-barrios-populares';
const RENABAP_DATE = '2023-12-05';
const CABA_URL = 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-desarrollo-humano-y-habitat/barrios-populares/barrios_populares_poligono.geojson';
const CABA_PAGE = 'https://data.buenosaires.gob.ar/dataset/barrios-populares';

/** Tolerancia de simplificación (grados, ~8 m) y decimales que se guardan (~1 m). */
const TOLERANCE = 0.00008;
const DECIMALS = 5;

/** Nombres que marcan un conjunto habitacional en OSM. */
const HOUSING_NAME = /\b(complejo|conjunto|n[uú]cleo) habitacional\b|\bmonoblocks?\b|\bfonavi\b/i;
/**
 * Conjuntos grandes del conurbano que en OSM tienen otro nombre (se buscan en name, alt_name, loc_name y official_name), solo dentro de
 * `AMBA_BOX`: hay otros barrios comunes con el mismo nombre en el resto del país (un «Ejército de los Andes» en San Juan).
 */
const KNOWN = [/fuerte apache/i, /ej[eé]rcito de los andes/i, /barrio carlos gardel/i, /^barrio presidente sarmiento$/i, /don orione/i, /las catonas/i];
const AMBA_BOX = { s: -35.2, n: -34.2, w: -59.2, e: -57.9 };
/** Caja de la Ciudad: lo de OSM que cae adentro ya viene de BA Data. */
const CABA_BOX = { s: -34.705, n: -34.527, w: -58.531, e: -58.335 };

async function download(url, file) {
  mkdirSync(WORK, { recursive: true });
  const path = join(WORK, file);
  if (!existsSync(path)) {
    console.log(`Bajando ${url}…`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Douglas-Peucker sobre un anillo (lon/lat). */
function simplifyRing(ring) {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = ring[a];
    const [x2, y2] = ring[b];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1e-12;
    let worst = -1;
    let dist = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * ring[i][0] - dx * ring[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > dist) {
        dist = d;
        worst = i;
      }
    }
    if (worst > 0 && dist > TOLERANCE) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

const f = 10 ** DECIMALS;
const roundPt = ([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f];

/** Polígono o multipolígono → lista de polígonos simplificados (solo el anillo exterior: los huecos no hacen falta para un contorno). */
function polygons(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.map((p) => [simplifyRing(p[0]).map(roundPt)]).filter((p) => p[0].length >= 4);
}

function centroid(polys) {
  let x = 0;
  let y = 0;
  let n = 0;
  for (const p of polys) for (const pt of p[0]) (x += pt[0]), (y += pt[1]), n++;
  return [x / n, y / n];
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Clase de BA Data → la de la capa. */
function cabaClass(tipo) {
  if (/^villa/i.test(tipo)) return 'villa';
  if (/asentamiento/i.test(tipo)) return 'asentamiento';
  if (/conjunto|n[uú]cleo/i.test(tipo)) return 'conjunto';
  return 'otro';
}

function renabapClass(c) {
  if (c === 'Villa') return 'villa';
  if (/conjunto/i.test(c)) return 'conjunto';
  return 'asentamiento';
}

function osmFeatures() {
  if (!existsSync(PBF)) throw new Error(`No está el extracto de OSM ${PBF}`);
  mkdirSync(WORK, { recursive: true });
  const filtered = join(WORK, 'residential.osm.pbf');
  const seq = join(WORK, 'residential.geojsonseq');
  if (!existsSync(seq) || statSync(seq).mtimeMs < statSync(PBF).mtimeMs) {
    console.log('Filtrando OSM con osmium…');
    execFileSync('osmium', ['tags-filter', '-O', '-o', filtered, PBF, 'wr/landuse=residential', 'wr/place=neighbourhood,quarter', 'wr/residential'], { stdio: 'inherit' });
    execFileSync('osmium', ['export', '-O', '-f', 'geojsonseq', '-o', seq, filtered], { stdio: 'inherit' });
  }
  const out = [];
  for (const line of readFileSync(seq, 'utf8').split('\n')) {
    const l = line.replace(/^\x1e/, '').trim();
    if (!l) continue;
    const feat = JSON.parse(l);
    const g = feat.geometry;
    if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') continue;
    const p = feat.properties;
    const names = [p.name, p.alt_name, p.loc_name, p.official_name].filter(Boolean);
    const c0 = g.type === 'Polygon' ? g.coordinates[0][0] : g.coordinates[0][0][0];
    const inAmba = c0[1] > AMBA_BOX.s && c0[1] < AMBA_BOX.n && c0[0] > AMBA_BOX.w && c0[0] < AMBA_BOX.e;
    const known = inAmba && names.some((n) => KNOWN.some((re) => re.test(n)));
    const housing = known || names.some((n) => HOUSING_NAME.test(n));
    const settlement = p.residential === 'irregular_settlement';
    if (!housing && !settlement) continue;
    out.push({ g, name: p.name ?? p.alt_name ?? p.loc_name ?? null, alt: p.alt_name ?? p.loc_name ?? null, c: housing ? 'conjunto' : p.name && /^villa\b/i.test(p.name) ? 'villa' : 'asentamiento', known });
  }
  return out;
}

async function main() {
  const renabap = await download(RENABAP_URL, 'renabap.geojson');
  const caba = await download(CABA_URL, 'caba.geojson');
  const features = [];
  const add = (polys, props) => {
    if (!polys.length) return;
    features.push({ type: 'Feature', properties: props, geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys } });
  };
  const count = { renabap: 0, caba: 0, osm: 0 };
  for (const ft of renabap.features) {
    const p = ft.properties;
    if (/Ciudad Aut/i.test(p.provincia)) continue;
    add(polygons(ft.geometry), { n: p.nombre_barrio, c: renabapClass(p.clasificacion_barrio), l: [p.localidad, p.departamento, p.provincia].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '), s: 'renabap' });
    count.renabap++;
  }
  for (const ft of caba.features) {
    const p = ft.properties;
    add(polygons(ft.geometry), { n: p.nombre, c: cabaClass(p.tipo), t: p.tipo, l: 'Ciudad de Buenos Aires', s: 'caba' });
    count.caba++;
  }
  // OSM: lo que no esté ya (el centro cae dentro de un barrio cargado) ni en la Ciudad.
  const rings = features.flatMap((ft) => (ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates[0]] : ft.geometry.coordinates.map((p) => p[0])));
  const boxes = rings.map((r) => {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (const [x, y] of r) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y));
    return { w, e, s, n };
  });
  const covered = (pt) => rings.some((r, i) => pt[0] >= boxes[i].w && pt[0] <= boxes[i].e && pt[1] >= boxes[i].s && pt[1] <= boxes[i].n && inRing(pt, r));
  const seen = new Set();
  const knownFound = [];
  for (const o of osmFeatures()) {
    const polys = polygons(o.g);
    if (!polys.length) continue;
    const c = centroid(polys);
    if (c[1] > CABA_BOX.s && c[1] < CABA_BOX.n && c[0] > CABA_BOX.w && c[0] < CABA_BOX.e) continue;
    if (covered(c)) continue;
    // El mismo lugar cargado dos veces (contorno y relación): una sola vez.
    const key = `${o.name}|${c[0].toFixed(3)}|${c[1].toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (o.known) knownFound.push(o.alt && o.alt !== o.name ? `${o.name} (${o.alt})` : o.name);
    add(polys, { n: o.name, ...(o.alt && o.alt !== o.name ? { a: o.alt } : {}), c: o.c, s: 'osm' });
    // Lo recién sumado también cuenta para no repetir el mismo lugar cargado de otra forma (contorno y relación).
    for (const p of polys) {
      rings.push(p[0]);
      let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
      for (const [x, y] of p[0]) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y));
      boxes.push({ w, e, s, n });
    }
    count.osm++;
  }

  const pack = {
    country: 'AR',
    generatedAt: new Date().toLocaleDateString('sv'),
    sources: {
      renabap: { name: 'Registro Nacional de Barrios Populares (RENABAP), Secretaría de Integración Socio Urbana', url: RENABAP_PAGE, license: 'CC BY', date: RENABAP_DATE },
      caba: { name: 'Barrios populares, Ministerio de Desarrollo Humano y Hábitat de la Ciudad de Buenos Aires (BA Data)', url: CABA_PAGE, license: 'CC BY 2.5 AR', date: caba.features.length ? new Date().toLocaleDateString('sv') : '' },
      osm: { name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: new Date(statSync(PBF).mtimeMs).toLocaleDateString('sv') },
    },
    type: 'FeatureCollection',
    features,
  };
  const text = JSON.stringify(pack);
  writeFileSync(OUT, text);
  const byClass = {};
  for (const ft of features) byClass[ft.properties.c] = (byClass[ft.properties.c] ?? 0) + 1;
  console.log(`RENABAP ${count.renabap}, BA Data ${count.caba}, OSM ${count.osm}; por clase ${JSON.stringify(byClass)}; ${Math.round(text.length / 1024)} KB → ${OUT}`);
  console.log(`Conjuntos grandes hallados en OSM: ${knownFound.join('; ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
