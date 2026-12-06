#!/usr/bin/env node
/**
 * Capa de senderos por país desde un extracto de OpenStreetMap (Geofabrik, .osm.pbf), con osmium.
 *
 * Lee de la entrada el OPL (con coordenadas en los tramos) de los senderos de UN país, ya recortados con su frontera, y escribe el
 * GeoJSON en la salida. El recorte lo hace tools/osm-index/countries.sh con osmium (en producción, dos veces por mes, del extracto de
 * Sudamérica); a mano, con osmium instalado:
 *
 *   osmium tags-filter X.osm.pbf r/route=hiking,foot -o rel.pbf
 *   osmium tags-filter X.osm.pbf w/highway=path -o p.pbf && osmium tags-filter p.pbf w/name w/operator -o pn.pbf
 *   osmium tags-filter X.osm.pbf w/highway=path,footway,track,steps,bridleway -o wk.pbf && osmium tags-filter wk.pbf w/sac_scale w/trail_visibility -o wm.pbf
 *   osmium merge rel.pbf pn.pbf wm.pbf -o t.pbf && osmium extract -p PAIS.geojson t.pbf -o tc.pbf && osmium add-locations-to-ways tc.pbf -o tl.pbf
 *   osmium cat tl.pbf -t way -t relation -f opl,locations_on_ways=true | node tools/osm-index/trails.mjs AR 2026-12-05 > trails-AR.json
 *
 * (las expresiones de tags-filter se suman con O; el Y se hace filtrando dos veces).
 *
 * Por qué OSM: no hay una capa oficial de senderos descargable (ni APN, ni IGN, ni CONAF; investigación del 2026-12-06 en
 * docs/investigaciones/senderos.md). Licencia ODbL: crédito «© colaboradores de OpenStreetMap» y la capa se ofrece bajo ODbL.
 *
 * Qué entra:
 * - las rutas de senderismo (relaciones route=hiking o route=foot), con todos sus tramos;
 * - los highway=path con nombre u operador (los footway con nombre son veredas de ciudad y no entran);
 * - cualquier path, footway, track, steps o bridleway con sac_scale o trail_visibility (senderos de montaña).
 *
 * Cada sendero sale como un MultiLineString simplificado (~8 m) con propiedades cortas:
 *   n nombre · o operador · net red (lwn, rwn, nwn, iwn) · sac dificultad SAC (1-6) · vis visibilidad (1-6) · km largo ·
 *   k clase: 'official' (operador público: APN, CONAF, SERNANP…), 'route' (ruta señalizada en OSM) o 'path' (solo el camino).
 * La clase es un indicio, no una garantía: la app la muestra como «operador declarado en OSM».
 */
import { createInterface } from 'node:readline';

const [, , cc, osmDate] = process.argv;
if (!cc) {
  console.error('Uso: … | node tools/osm-index/trails.mjs <PAÍS> [fecha-del-extracto] > trails-<PAÍS>.json');
  process.exit(1);
}

// 1. Lectura en OPL (una línea por objeto; los tramos ya traen las coordenadas de sus nodos).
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
const ways = new Map();
const rels = [];
for await (const line of createInterface({ input: process.stdin })) {
  const parts = line.split(' ');
  const id = parts[0];
  const field = (c) => parts.find((p) => p[0] === c)?.slice(1) ?? '';
  if (id[0] === 'w') {
    const coords = [];
    for (const n of field('N').split(',')) {
      const m = /x(-?[\d.]+)y(-?[\d.]+)/.exec(n);
      if (m) coords.push([+m[1], +m[2]]);
    }
    if (coords.length >= 2) ways.set(id.slice(1), { tags: tagsOf(field('T')), coords });
  } else if (id[0] === 'r') {
    const members = field('M')
      .split(',')
      .filter((m) => m[0] === 'w')
      .map((m) => m.slice(1).split('@')[0]);
    rels.push({ id: id.slice(1), tags: tagsOf(field('T')), members });
  }
}

// 2. Geometría: Douglas-Peucker en metros (proyección local) y coordenadas a 5 decimales (~1 m).
const R = 6371e3;
const rad = Math.PI / 180;
function lengthKm(c) {
  let m = 0;
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i - 1];
    const [x2, y2] = c[i];
    const dx = (x2 - x1) * rad * Math.cos(((y1 + y2) / 2) * rad);
    const dy = (y2 - y1) * rad;
    m += Math.hypot(dx, dy) * R;
  }
  return m / 1000;
}
function simplify(c, tolM = 8) {
  if (c.length <= 2) return c;
  const k = Math.cos(c[0][1] * rad) * rad * R;
  const p = c.map(([x, y]) => [x * k, y * rad * R]);
  const keep = new Uint8Array(c.length);
  keep[0] = keep[c.length - 1] = 1;
  const stack = [[0, c.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = p[a];
    const [bx, by] = p[b];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / L;
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > tolM) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return c.filter((_, i) => keep[i]).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
}

/** Operadores públicos (parques nacionales y provinciales, municipios): indicio de sendero oficial. */
const PUBLIC_OPERATOR = /\b(APN|A\.P\.N\.|Parques? Nacional|Administraci[oó]n de Parques|CONAF|SERNANP|SERNAP|ICMBio|SNAP|SINAP|Ministerio|Secretar[ií]a|Municipalidad|Municipio|Provincia|Gobierno|Direcci[oó]n (Provincial|General)|Prefeitura|Instituto Estadual)\b/i;
const SAC = { hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6 };
const VIS = { excellent: 1, good: 2, intermediate: 3, bad: 4, horrible: 5, no: 6 };
const maxOf = (vals) => vals.reduce((m, v) => (v && (!m || v > m) ? v : m), undefined);

function feature(name, tags, wayIds, kind, id) {
  const lines = wayIds.map((id) => ways.get(id)).filter(Boolean);
  if (!lines.length) return null;
  const km = lines.reduce((s, l) => s + lengthKm(l.coords), 0);
  const operator = tags.operator ?? lines.map((l) => l.tags.operator).find(Boolean);
  const props = {
    id,
    ...(name ? { n: name } : {}),
    ...(operator ? { o: operator } : {}),
    ...(tags.network ? { net: tags.network } : {}),
    ...(() => {
      const sac = maxOf(lines.map((l) => SAC[l.tags.sac_scale]));
      const vis = maxOf(lines.map((l) => VIS[l.tags.trail_visibility]));
      return { ...(sac ? { sac } : {}), ...(vis ? { vis } : {}) };
    })(),
    km: Math.round(km * 10) / 10,
    k: operator && PUBLIC_OPERATOR.test(operator) ? 'official' : kind,
  };
  return { type: 'Feature', properties: props, geometry: { type: 'MultiLineString', coordinates: lines.map((l) => simplify(l.coords)) } };
}

/**
 * Ruido de ciudad entre los «path» sueltos: circuitos aeróbicos, bicisendas, accesos a la playa y tramos cortos sin dificultad de
 * montaña (los de las rutas y los que tienen sac_scale o trail_visibility se quedan siempre).
 */
const URBAN = /aer[oó]bic|bicisenda|ciclov[ií]a|ciclorruta|acceso a (la )?playa|playa p[uú]blica|^bajada\b|costanera|plaza|skate|pista de/i;
const urbanNoise = (p) => p.k === 'path' && !p.sac && !p.vis && ((p.n && URBAN.test(p.n)) || p.km < 0.3);

// 3. Rutas primero (se llevan sus tramos); el resto de los tramos se agrupa por nombre en celdas de 0,1° (dos «Sendero 1» lejanos no se unen).
const features = [];
const used = new Set();
for (const r of rels) {
  const f = feature(r.tags.name ?? r.tags.ref, r.tags, r.members, 'route', `r${r.id}`);
  if (!f) continue;
  features.push(f);
  for (const id of r.members) used.add(id);
}
const groups = new Map();
for (const [id, wy] of ways) {
  if (used.has(id)) continue;
  const [x, y] = wy.coords[0];
  const key = wy.tags.name ? `${wy.tags.name}|${Math.floor(x * 10)}|${Math.floor(y * 10)}` : `#${id}`;
  groups.set(key, [...(groups.get(key) ?? []), id]);
}
for (const [key, ids] of groups) {
  const first = ways.get(ids[0]);
  const f = feature(first.tags.name, {}, ids, 'path', `w${ids[0]}`);
  if (f && !urbanNoise(f.properties)) features.push(f);
  void key;
}

const fc = {
  type: 'FeatureCollection',
  country: cc,
  generatedAt: new Date().toISOString(),
  osmDate: osmDate || null,
  source: 'OpenStreetMap (ODbL), extracto de Geofabrik',
  credit: '© colaboradores de OpenStreetMap (ODbL)',
  features,
};
process.stdout.write(JSON.stringify(fc));
const by = features.reduce((m, f) => ((m[f.properties.k] = (m[f.properties.k] ?? 0) + 1), m), {});
console.error(JSON.stringify({ cc, ways: ways.size, routes: rels.length, features: features.length, byKind: by, km: Math.round(features.reduce((s, f) => s + f.properties.km, 0)) }));
