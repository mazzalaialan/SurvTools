#!/usr/bin/env node
/**
 * Capa de senderos por país desde un extracto de OpenStreetMap (Geofabrik, .osm.pbf), con osmium.
 *
 * Lee de la entrada el OPL (con coordenadas en los tramos) de los senderos de UN país, ya recortados con su frontera, y escribe el
 * GeoJSON en la salida. El recorte lo hace tools/osm-index/countries.sh con osmium (en producción, dos veces por mes, del extracto de
 * Sudamérica); a mano, con osmium instalado:
 *
 *   osmium tags-filter X.osm.pbf r/route=hiking,foot -o rel.pbf
 *   osmium tags-filter X.osm.pbf w/highway=path,footway,track,steps,bridleway -o wk.pbf && osmium tags-filter wk.pbf w/sac_scale w/trail_visibility -o wm.pbf
 *   osmium tags-filter X.osm.pbf w/highway=path -o p.pbf
 *   osmium merge rel.pbf p.pbf wm.pbf -o t.pbf && osmium extract -p PAIS.geojson t.pbf -o tc.pbf && osmium add-locations-to-ways tc.pbf -o tl.pbf
 *   osmium cat tl.pbf -t way -t relation -f opl,locations_on_ways=true | node tools/osm-index/trails.mjs AR 2026-12-05 > trails-AR.json
 *
 * (las expresiones de tags-filter se suman con O; el Y se hace filtrando dos veces).
 *
 * Por qué OSM: no hay una capa oficial de senderos descargable (ni APN, ni IGN, ni CONAF; investigación del 2026-12-06 en
 * docs/investigaciones/senderos.md). Licencia ODbL: crédito «© colaboradores de OpenStreetMap» y la capa se ofrece bajo ODbL.
 *
 * Qué entra:
 * - las rutas de senderismo (relaciones route=hiking o route=foot), con todos sus tramos;
 * - los highway=path con nombre u operador (los footway con nombre son veredas de ciudad y no entran) y los path sin nombre que se
 *   conectan con un sendero (los que unen senderos, refugios y caminos);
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
    const nodes = [];
    for (const n of field('N').split(',')) {
      const m = /^n(\d+)x(-?[\d.]+)y(-?[\d.]+)/.exec(n);
      if (m) {
        nodes.push(m[1]);
        coords.push([+m[2], +m[3]]);
      }
    }
    if (coords.length >= 2) ways.set(id.slice(1), { tags: tagsOf(field('T')), coords, nodes });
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
// Siempre se redondea, también los tramos de dos puntos: si no, dos tramos que comparten un nodo en OSM quedan a medio metro y no empalman.
const round5 = ([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
function simplify(c, tolM = 8) {
  if (c.length <= 2) return c.map(round5);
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
  return c.filter((_, i) => keep[i]).map(round5);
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

// 3. Agrupado.
// - Las rutas (relaciones) se llevan sus tramos.
// - Los demás tramos con nombre se agrupan por CONEXIÓN (comparten un nodo) y mismo nombre sin tildes ni mayúsculas («Cajon del Azul» =
//   «Cajón del Azul»); dos partes del mismo nombre separadas por menos de GAP_M también se unen (un hueco en OSM).
// - Los path SIN nombre entran solo si se conectan (de a uno o en cadena) con un sendero: son los que unen un sendero con otro, con un
//   refugio o con un camino. Si una cadena de ellos toca un solo sendero con nombre, pasa a ser parte de ese sendero (el tramo del medio
//   sin nombre ya no lo corta); si toca varios o ninguno, queda como sendero sin nombre.
// - Lo suelto sin nombre ni dificultad que no se conecta con nada no entra (urbanNoise).
const GAP_M = 300; // el mismo hueco que la app cruza al seguir un sendero (BRIDGE_M en app/src/modules/maps/trailRoute.ts)
// «Sendero Cabeza del Indio» = «Cabeza del Indio»: sin la palabra genérica del principio.
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(sendero|senda|picada|huella|trilha|trail|path) (a |al |de |del )?/, '');
const isPath = (w) => w.tags.highway === 'path';
const named = (w) => !!(w.tags.name || w.tags.operator);
const mountain = (w) => !!(SAC[w.tags.sac_scale] || VIS[w.tags.trail_visibility]);

const features = [];
const used = new Set();
for (const r of rels) for (const id of r.members) used.add(id);

// Semillas: tramos de rutas, path con nombre (que no sea ruido de ciudad) y senderos de montaña. Conectores: path sin nombre.
const seed = new Set([...used].filter((id) => ways.has(id)));
const connector = new Set();
for (const [id, w] of ways) {
  if (used.has(id)) continue;
  if (mountain(w) || (isPath(w) && named(w) && !(w.tags.name && URBAN.test(w.tags.name)))) seed.add(id);
  else if (isPath(w) && !named(w)) connector.add(id);
}
const byNode = new Map();
for (const [id, w] of ways) for (const n of w.nodes) byNode.set(n, [...(byNode.get(n) ?? []), id]);
const neighbors = (id) => new Set(ways.get(id).nodes.flatMap((n) => byNode.get(n) ?? []).filter((x) => x !== id));

// Conectores alcanzables desde una semilla (en cadena).
const reach = new Set();
const queue = [...seed];
while (queue.length) {
  const id = queue.pop();
  for (const nb of neighbors(id)) if (connector.has(nb) && !reach.has(nb)) {
    reach.add(nb);
    queue.push(nb);
  }
}

// Unión de conjuntos sobre los tramos que no son de una ruta.
const parent = new Map();
const find = (x) => {
  while (parent.get(x) !== x) {
    parent.set(x, parent.get(parent.get(x)));
    x = parent.get(x);
  }
  return x;
};
const union = (a, b) => parent.set(find(a), find(b));
const loose = [...seed].filter((id) => !used.has(id)).concat([...reach]);
for (const id of loose) parent.set(id, id);
const nameOf = (id) => (ways.get(id).tags.name ? norm(ways.get(id).tags.name) : null);
// Con nombre: vecinos del mismo nombre.
for (const id of loose) {
  const n = nameOf(id);
  if (!n) continue;
  for (const nb of neighbors(id)) if (parent.has(nb) && nameOf(nb) === n) union(id, nb);
}
// Mismo nombre separado por un hueco chico.
const ends = new Map();
for (const id of loose) {
  const n = nameOf(id);
  if (!n) continue;
  const c = ways.get(id).coords;
  ends.set(n, [...(ends.get(n) ?? []), [id, c[0]], [id, c[c.length - 1]]]);
}
const gapM = (a, b) => Math.hypot((a[0] - b[0]) * rad * Math.cos(a[1] * rad), (a[1] - b[1]) * rad) * R;
for (const list of ends.values())
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i][0] !== list[j][0] && gapM(list[i][1], list[j][1]) <= GAP_M) union(list[i][0], list[j][0]);
// Conectores: primero las cadenas entre sí; después, cada cadena que toca un solo nombre se suma a ese sendero.
for (const id of reach) for (const nb of neighbors(id)) if (reach.has(nb)) union(id, nb);
const chains = new Map();
for (const id of reach) chains.set(find(id), [...(chains.get(find(id)) ?? []), id]);
for (const ids of chains.values()) {
  const names = new Map();
  for (const id of ids) for (const nb of neighbors(id)) if (parent.has(nb) && nameOf(nb)) names.set(nameOf(nb), nb);
  if (names.size === 1) union(ids[0], [...names.values()][0]);
}

const groups = new Map();
for (const id of loose) groups.set(find(id), [...(groups.get(find(id)) ?? []), id]);
// Un grupo con el mismo nombre que una ruta y pegado a ella (comparte un nodo o queda a menos de GAP_M de una punta) es parte de esa ruta
// que no está cargada en la relación de OSM: se le suma (si no, el mapa muestra dos «Cajón del Azul» uno al lado del otro).
const relByName = new Map();
for (const r of rels) {
  const n = r.tags.name ? norm(r.tags.name) : null;
  if (n) relByName.set(n, [...(relByName.get(n) ?? []), r]);
}
const touches = (ids, r) => {
  const mem = new Set(r.members.filter((id) => ways.has(id)));
  if (ids.some((id) => [...neighbors(id)].some((nb) => mem.has(nb)))) return true;
  const endsOf = (id) => [ways.get(id).coords[0], ways.get(id).coords.at(-1)];
  const relPts = [...mem].flatMap((id) => ways.get(id).coords);
  return ids.some((id) => endsOf(id).some((e) => relPts.some((p) => gapM(e, p) <= GAP_M)));
};
for (const [root, ids] of groups) {
  const counts = new Map();
  for (const id of ids) if (nameOf(id)) counts.set(nameOf(id), (counts.get(nameOf(id)) ?? 0) + 1);
  const n = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const r = n && relByName.get(n)?.find((r) => touches(ids, r));
  if (!r) continue;
  r.members.push(...ids);
  groups.delete(root);
}
for (const r of rels) {
  const f = feature(r.tags.name ?? r.tags.ref, r.tags, r.members, 'route', `r${r.id}`);
  if (f) features.push(f);
}
for (const ids of groups.values()) {
  // El nombre del grupo: el más repetido entre sus tramos (tal como está escrito en OSM).
  const counts = new Map();
  for (const id of ids) if (ways.get(id).tags.name) counts.set(ways.get(id).tags.name, (counts.get(ways.get(id).tags.name) ?? 0) + 1);
  const name = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const f = feature(name, {}, ids, 'path', `w${ids.slice().sort()[0]}`);
  if (!f) continue;
  // Lo conectado a un sendero entra aunque sea corto y sin nombre; lo suelto, solo si no es ruido.
  const connected = ids.some((id) => reach.has(id)) || ids.some((id) => [...neighbors(id)].some((nb) => seed.has(nb) && !ids.includes(nb)));
  if (connected || !urbanNoise(f.properties)) features.push(f);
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
