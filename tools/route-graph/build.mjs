// Grafo de calles para rutas en auto sin conexión (punto 24, etapa 1). Lee de la entrada el OPL de una zona con las coordenadas en cada
// camino (`osmium cat -t way -t relation -f opl,locations_on_ways=true`) y escribe el archivo binario que baja el teléfono.
// Uso: node build.mjs < zona.opl > salida.bin (el resumen va a stderr). © colaboradores de OpenStreetMap, ODbL.
//
// Grafo: los nodos son los cruces y los extremos de calle; cada arista es un tramo entre dos nodos con su largo, su velocidad y su forma.
// Una arista de doble mano se guarda una sola vez (el teléfono arma las dos direcciones); una de mano única, en el sentido permitido.
// Solo queda la componente conexa más grande (sin barrios cerrados ni calles sueltas a las que no se llega).
//
// Formato, versión 2 (little endian; los u8 y el texto al final para que todo lo demás quede alineado a 4 bytes). La versión 1 no tenía K,
// C, B, nameOf, maxSpeed, los radares ni los nombres (la app lee las dos):
//   cabecera   'VKRG', u32 versión (2), u32 N (nodos), u32 E (aristas), u32 S (puntos de forma), u32 R (giros prohibidos),
//              u32 K (nombres de calle), u32 C (radares), u32 B (bytes del texto de los nombres)
//   i32 lat[N], i32 lon[N]                 millonésimas de grado; los nodos ordenados por cercanía (curva Z)
//   u32 from[E], u32 to[E]                 ordenadas por from
//   u32 len[E]                             decímetros
//   u32 shapeStart[E+1]                    puntos de forma de la arista e: shapeStart[e] .. shapeStart[e+1]-1, de from a to
//   i32 shapeLat[S], i32 shapeLon[S]
//   u32 rFrom[R], u32 rVia[R], u32 rTo[R]  giro de la arista rFrom a la rTo por el nodo rVia
//   u32 nameOf[E]                          índice del nombre de la calle (`name` o, si falta, `ref`); NO_NAME si no tiene
//   i32 camLat[C], i32 camLon[C]           radares de velocidad (highway=speed_camera), millonésimas de grado
//   u8 speed[E]                            km/h
//   u8 flags[E]                            bits 0-3 clase (CLASS), bit 4 mano única, bit 5 rotonda, bit 6 ramal (`*_link`)
//   u8 maxSpeed[E]                         velocidad máxima cargada en OSM (km/h), 0 si no tiene: se muestra al manejar
//   u8 rKind[R]                            0 prohibido (no_*), 1 obligatorio (only_*: desde rFrom solo se puede seguir por rTo)
//   u8 camSpeed[C]                         máxima del radar en km/h (su `maxspeed`), 0 si no la tiene
//   u8 names[B]                            los K nombres en UTF-8, separados por '\n'
//
// Carriles y carteles (2026-12-14, sin cambiar la versión: las apps anteriores los ignoran): después de los nombres de calle, entre los K,
// van entradas que empiezan con '\x01': «\x01estado\tturn:lanes\tdestination:lanes\tdestino». `estado` es 2e (de from a to) o 2e+1 (al
// revés). Los carriles (giro y destino de cada uno, separados por '|') van en la arista con que la calle llega a su fin, donde está el
// cruce; el destino del cartel (`destination`, o `destination:street` o `destination:ref`), en la primera arista de la calle: es el
// cartel de esa rama (una bajada «La Plata; Mar del Plata»).
//
// Semáforos (2026-12-14, también sin cambiar la versión): al final, entradas «\x02lat\tlon» en millonésimas de grado (`highway=traffic_signals`),
// para mostrarlos al manejar.
import { createInterface } from 'node:readline';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

export const CLASS = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, unclassified: 5, residential: 6, living_street: 7, service: 8, track: 9 };
// Velocidad promedio por clase en km/h, con semáforos y esquinas incluidos (no la máxima). La `maxspeed` de OSM solo la baja: una calle
// con la máxima cargada no tiene que ganarle a una igual sin cargar.
// shortcut: los mismos valores en ciudad y en ruta; con el resto del país hay que distinguir zona urbana (por ejemplo, con `place`).
export const SPEED = { motorway: 90, trunk: 70, primary: 45, secondary: 35, tertiary: 30, unclassified: 25, residential: 22, living_street: 10, service: 12, track: 12 };
export const ONEWAY = 16;
export const ROUNDABOUT = 32;
export const LINK = 64;
const NO_SERVICE = new Set(['parking_aisle', 'driveway', 'drive-through', 'emergency_access']);
const DENIED = new Set(['no', 'private', 'agricultural', 'forestry', 'emergency', 'military', 'delivery']);

const unescape = (s) => s.replace(/%([0-9a-f]+)%/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
function fields(line) {
  const out = {};
  for (const f of line.split(' ')) out[f[0]] = f.slice(1);
  return out;
}
function tagsOf(s) {
  const t = {};
  if (!s) return t;
  for (const kv of s.split(',')) {
    const i = kv.indexOf('=');
    t[unescape(kv.slice(0, i))] = unescape(kv.slice(i + 1));
  }
  return t;
}

/** El permiso para autos: manda la etiqueta más específica que esté cargada. */
function carAllowed(t) {
  const v = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  return !v || !DENIED.has(v);
}

/** Una calle para autos: { refs, lat, lon, cls, speed, oneway (1, -1 o 0) } o null. */
export function wayFromTags(t) {
  const h = t.highway;
  if (!h) return null;
  const base = h.replace(/_link$/, '');
  if (!(base in CLASS) || t.area === 'yes' || !carAllowed(t)) return null;
  if (h === 'service' && NO_SERVICE.has(t.service)) return null;
  const ow = t['oneway:motorcar'] ?? t.oneway;
  if (ow === 'reversible' || ow === 'alternating') return null;
  const implied = base === 'motorway' || t.junction === 'roundabout' || t.junction === 'circular';
  const oneway = ow === 'yes' || ow === 'true' || ow === '1' ? 1 : ow === '-1' || ow === 'reverse' ? -1 : ow === 'no' ? 0 : implied ? 1 : 0;
  let speed = SPEED[base];
  const max = t['maxspeed:motorcar'] ?? t.maxspeed;
  const maxKmh = /^\d+$/.test(max ?? '') && +max > 0 && +max < 256 ? +max : 0;
  if (max === 'walk') speed = 5;
  else if (maxKmh && maxKmh < speed) speed = maxKmh;
  const round = t.junction === 'roundabout' || t.junction === 'circular';
  // Carriles y cartel por sentido de marcha: en una de mano única, las etiquetas sin sufijo; en una de doble mano, :forward y :backward.
  const dir = (sfx) => {
    const g = (k) => (oneway ? t[k] : t[`${k}:${sfx}`]) ?? '';
    const sign = g('destination') || g('destination:street') || g('destination:ref');
    const x = { turn: g('turn:lanes'), dest: g('destination:lanes'), sign: sign.split(';').map((v) => v.trim()).filter(Boolean).join(', ') };
    return x.turn || x.dest || x.sign ? x : null;
  };
  return { cls: CLASS[base], speed, oneway, name: t.name || t.ref || '', maxSpeed: maxKmh, round, link: h !== base, fwd: dir('forward'), bwd: oneway ? null : dir('backward') };
}

/** Un radar de velocidad: { lat, lon, speed } (speed 0 si no tiene la máxima cargada) o null. */
export function cameraFromTags(t, lat, lon) {
  if (t.highway !== 'speed_camera' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const m = /^(\d+)/.exec(t.maxspeed ?? '');
  const speed = m && +m[1] > 0 && +m[1] < 256 ? +m[1] : 0;
  return { lat, lon, speed };
}

/** Restricción de giro para autos: { kind, from, via, to } (ids de OSM) o { skip: motivo } o null si no es una. */
export function restrictionFromRel(t, members) {
  if (t.type !== 'restriction') return null;
  const r = t['restriction:motorcar'] ?? t['restriction:motor_vehicle'] ?? t.restriction;
  if (!r) return null;
  if ((t.except ?? '').split(';').some((x) => x === 'motorcar' || x === 'motor_vehicle')) return { skip: 'except' };
  const kind = r.startsWith('no_') ? 0 : r.startsWith('only_') ? 1 : -1;
  if (kind < 0) return { skip: 'tipo' };
  const from = members.filter((m) => m.role === 'from'), via = members.filter((m) => m.role === 'via'), to = members.filter((m) => m.role === 'to');
  if (from.length !== 1 || to.length !== 1 || via.length !== 1 || from[0].type !== 'w' || to[0].type !== 'w') return { skip: 'miembros' };
  if (via[0].type !== 'n') return { skip: 'vía por calle' };
  return { kind, from: from[0].id, via: via[0].id, to: to[0].id };
}

/** Arma el grafo con las líneas del OPL. */
export function buildGraph(lines) {
  const ways = [];
  const rels = [];
  const skipped = {};
  const uses = new Map();
  const cameras = [];
  const lights = [];
  for (const line of lines) {
    if (line[0] === 'n') {
      const f = fields(line);
      const t = tagsOf(f.T);
      const c = cameraFromTags(t, +f.y, +f.x);
      if (c) cameras.push(c);
      if (t.highway === 'traffic_signals' && Number.isFinite(+f.y) && Number.isFinite(+f.x)) lights.push([+f.y, +f.x]);
    } else if (line[0] === 'w') {
      const f = fields(line);
      const w = wayFromTags(tagsOf(f.T));
      if (!w || !f.N) continue;
      const pts = f.N.split(',').map((n) => {
        const m = /^n(\d+)x([-\d.]+)y([-\d.]+)$/.exec(n);
        return m ? [Number(m[1]), +m[3], +m[2]] : null;
      }).filter(Boolean);
      if (pts.length < 2) continue;
      ways.push({ id: Number(f.w), pts, ...w });
      for (const [id] of pts) uses.set(id, (uses.get(id) ?? 0) + 1);
    } else if (line[0] === 'r') {
      const f = fields(line);
      const members = (f.M ?? '').split(',').filter(Boolean).map((m) => {
        const at = m.indexOf('@');
        return { type: m[0], id: Number(m.slice(1, at)), role: unescape(m.slice(at + 1)) };
      });
      const r = restrictionFromRel(tagsOf(f.T), members);
      if (r?.skip) skipped[r.skip] = (skipped[r.skip] ?? 0) + 1;
      else if (r) rels.push(r);
    }
  }
  // Nodos y aristas, cortando cada calle en los cruces.
  const idx = new Map();
  const lat = [], lon = [];
  const node = (p) => {
    let i = idx.get(p[0]);
    if (i === undefined) {
      i = lat.length;
      idx.set(p[0], i);
      lat.push(p[1]);
      lon.push(p[2]);
    }
    return i;
  };
  const edges = []; // { a, b, len, speed, flags, mid: [[lat, lon]...] } de a hacia b
  const touching = new Map(); // `${way}:${nodo}` -> aristas de esa calle que tocan ese nodo
  const touch = (way, n, e) => {
    const k = `${way}:${n}`;
    const l = touching.get(k);
    if (l) l.push(e);
    else touching.set(k, [e]);
  };
  for (const w of ways) {
    let start = 0;
    const segs = [];
    for (let i = 1; i < w.pts.length; i++) {
      if (i < w.pts.length - 1 && uses.get(w.pts[i][0]) < 2) continue;
      const seg = w.pts.slice(start, i + 1);
      start = i;
      let len = 0;
      for (let k = 1; k < seg.length; k++) len += hav(seg[k - 1][1], seg[k - 1][2], seg[k][1], seg[k][2]);
      let a = node(seg[0]), b = node(seg.at(-1));
      if (a === b) continue; // vuelta cerrada sin salida
      let mid = seg.slice(1, -1).map((p) => [p[1], p[2]]);
      if (w.oneway === -1) {
        [a, b] = [b, a];
        mid = mid.reverse();
      }
      const e = edges.length;
      edges.push({ a, b, len, speed: w.speed, flags: w.cls | (w.oneway ? ONEWAY : 0) | (w.round ? ROUNDABOUT : 0) | (w.link ? LINK : 0), mid, name: w.name, maxSpeed: w.maxSpeed, info: [null, null] });
      segs.push(e);
      touch(w.id, a, e);
      touch(w.id, b, e);
    }
    if (!segs.length) continue;
    // Sentido de marcha a favor del camino de OSM: entra por el primer tramo y llega al fin por el último (al revés en mano -1, que se
    // guardó dado vuelta, y en el sentido contrario de una de doble mano, que es el estado 2e+1).
    const put = (e, d, x) => (edges[e].info[d] = { ...(edges[e].info[d] ?? { turn: '', dest: '', sign: '' }), ...x });
    const mark = (x, first, last, d) => {
      if (!x) return;
      if (x.turn || x.dest) put(last, d, { turn: x.turn, dest: x.dest });
      if (x.sign) put(first, d, { sign: x.sign });
    };
    if (w.oneway === -1) mark(w.fwd, segs.at(-1), segs[0], 0);
    else mark(w.fwd, segs[0], segs.at(-1), 0);
    mark(w.bwd, segs.at(-1), segs[0], 1);
  }

  // Giros: la arista de cada calle que llega al nodo de la vía; si hay dos (la calle sigue de largo), no se sabe cuál y se descarta.
  const turns = [];
  for (const r of rels) {
    const v = idx.get(r.via);
    const ef = v === undefined ? null : touching.get(`${r.from}:${v}`);
    const et = v === undefined ? null : touching.get(`${r.to}:${v}`);
    if (!ef || !et) skipped['fuera de la zona'] = (skipped['fuera de la zona'] ?? 0) + 1;
    else if (ef.length !== 1 || et.length !== 1) skipped['calle que sigue de largo'] = (skipped['calle que sigue de largo'] ?? 0) + 1;
    else turns.push({ from: ef[0], via: v, to: et[0], kind: r.kind });
  }

  // Componente conexa más grande, sin mirar las manos.
  const n0 = lat.length;
  const adj = Array.from({ length: n0 }, () => []);
  for (const e of edges) {
    adj[e.a].push(e.b);
    adj[e.b].push(e.a);
  }
  const comp = new Int32Array(n0).fill(-1);
  let best = -1, bestSize = 0;
  for (let s = 0, c = 0; s < n0; s++) {
    if (comp[s] >= 0) continue;
    const q = [s];
    comp[s] = c;
    for (let h = 0; h < q.length; h++) for (const v of adj[q[h]]) if (comp[v] < 0) (comp[v] = c), q.push(v);
    if (q.length > bestSize) (best = c), (bestSize = q.length);
    c++;
  }

  // Orden de los nodos por curva Z: los cercanos quedan juntos en el archivo (comprime mejor y el teléfono lee menos páginas).
  const keep = [...Array(n0).keys()].filter((i) => comp[i] === best);
  const z = (i) => morton(Math.round((lat[i] + 90) * 1e4), Math.round((lon[i] + 180) * 1e4));
  const zs = new Map(keep.map((i) => [i, z(i)]));
  keep.sort((x, y) => (zs.get(x) < zs.get(y) ? -1 : zs.get(x) > zs.get(y) ? 1 : 0));
  const newIdx = new Int32Array(n0).fill(-1);
  keep.forEach((old, i) => (newIdx[old] = i));
  const order = edges.map((e, i) => i).filter((i) => newIdx[edges[i].a] >= 0);
  order.sort((x, y) => newIdx[edges[x].a] - newIdx[edges[y].a] || newIdx[edges[x].b] - newIdx[edges[y].b]);
  const newEdge = new Int32Array(edges.length).fill(-1);
  order.forEach((old, i) => (newEdge[old] = i));

  return {
    lat: keep.map((i) => lat[i]),
    lon: keep.map((i) => lon[i]),
    edges: order.map((i) => ({ ...edges[i], a: newIdx[edges[i].a], b: newIdx[edges[i].b] })),
    turns: turns.filter((t) => newEdge[t.from] >= 0 && newEdge[t.to] >= 0).map((t) => ({ ...t, from: newEdge[t.from], to: newEdge[t.to], via: newIdx[t.via] })),
    cameras,
    lights,
    skipped,
    dropped: { nodes: n0 - keep.length, edges: edges.length - order.length },
  };
}

const R = 6371000, rad = Math.PI / 180;
function hav(la1, lo1, la2, lo2) {
  const dl = (la2 - la1) * rad, dn = (lo2 - lo1) * rad;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
// Intercala los bits de dos enteros de hasta 26 bits (BigInt: el resultado no entra en 53 bits).
function morton(a, b) {
  let r = 0n;
  for (let i = 25; i >= 0; i--) r = (r << 2n) | (BigInt((a >> i) & 1) << 1n) | BigInt((b >> i) & 1);
  return r;
}

export const MAGIC = 'VKRG';
export const VERSION = 2;
export const NO_NAME = 0xffffffff;

/** El binario del grafo (formato arriba). */
export function encode(g) {
  const N = g.lat.length, E = g.edges.length, Rn = g.turns.length;
  const S = g.edges.reduce((s, e) => s + e.mid.length, 0);
  const deg = (x) => Math.round(x * 1e6);
  const shapeStart = new Uint32Array(E + 1), sLat = new Int32Array(S), sLon = new Int32Array(S);
  let k = 0;
  g.edges.forEach((e, i) => {
    shapeStart[i] = k;
    for (const [a, b] of e.mid) (sLat[k] = deg(a)), (sLon[k] = deg(b)), k++;
  });
  shapeStart[E] = k;
  // Cada nombre una sola vez (una avenida larga son cientos de aristas).
  const names = [], nameIdx = new Map();
  const nameOf = Uint32Array.from(g.edges, (e) => {
    if (!e.name) return NO_NAME;
    let i = nameIdx.get(e.name);
    if (i === undefined) (i = names.length), nameIdx.set(e.name, i), names.push(e.name.replace(/\n/g, ' '));
    return i;
  });
  g.edges.forEach((e, i) => e.info?.forEach((x, d) => x && names.push(`\x01${2 * i + d}\t${x.turn}\t${x.dest}\t${x.sign}`.replace(/\n/g, ' '))));
  // Un semáforo cargado dos veces (o en el mismo nodo de dos caminos) va una sola vez.
  for (const k of new Set((g.lights ?? []).map(([la, lo]) => `${deg(la)}\t${deg(lo)}`))) names.push(`\x02${k}`);
  const text = Buffer.from(names.join('\n'), 'utf8');
  const cams = g.cameras ?? [];
  const parts = [
    Buffer.from(MAGIC, 'latin1'),
    new Uint32Array([VERSION, N, E, S, Rn, names.length, cams.length, text.length]),
    Int32Array.from(g.lat, deg),
    Int32Array.from(g.lon, deg),
    Uint32Array.from(g.edges, (e) => e.a),
    Uint32Array.from(g.edges, (e) => e.b),
    Uint32Array.from(g.edges, (e) => Math.round(e.len * 10)),
    shapeStart,
    sLat,
    sLon,
    Uint32Array.from(g.turns, (t) => t.from),
    Uint32Array.from(g.turns, (t) => t.via),
    Uint32Array.from(g.turns, (t) => t.to),
    nameOf,
    Int32Array.from(cams, (c) => deg(c.lat)),
    Int32Array.from(cams, (c) => deg(c.lon)),
    Uint8Array.from(g.edges, (e) => e.speed),
    Uint8Array.from(g.edges, (e) => e.flags),
    Uint8Array.from(g.edges, (e) => e.maxSpeed ?? 0),
    Uint8Array.from(g.turns, (t) => t.kind),
    Uint8Array.from(cams, (c) => c.speed),
    text,
  ];
  return Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p.buffer, p.byteOffset, p.byteLength))));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const lines = [];
  for await (const l of createInterface({ input: process.stdin, crlfDelay: Infinity })) if (l) lines.push(l);
  const g = buildGraph(lines);
  const bin = encode(g);
  process.stdout.write(bin);
  const km = g.edges.reduce((s, e) => s + e.len, 0) / 1000;
  const mb = (n) => (n / 1e6).toFixed(1) + ' MB';
  console.error(`nodos ${g.lat.length}, aristas ${g.edges.length} (${km.toFixed(0)} km), puntos de forma ${g.edges.reduce((s, e) => s + e.mid.length, 0)}, giros ${g.turns.length}, radares ${g.cameras.length}, semáforos ${g.lights.length}`);
  console.error(`fuera de la componente grande: ${g.dropped.nodes} nodos y ${g.dropped.edges} aristas; giros descartados: ${JSON.stringify(g.skipped)}`);
  console.error(`peso ${mb(bin.length)} · gzip ${mb(gzipSync(bin, { level: 9 }).length)} · brotli ${mb(brotliCompressSync(bin, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length)}`);
}
