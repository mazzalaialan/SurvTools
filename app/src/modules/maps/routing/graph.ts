/**
 * Grafo de calles para rutas en auto sin conexión (punto 24, etapa 2): lee el binario de tools/route-graph/build.mjs (el formato está
 * descripto ahí) y ajusta un punto a la calle más cercana. Sin dependencias de la app, para poder usarlo en un worker.
 *
 * Estados de la búsqueda: cada arista e se recorre en dos sentidos, `2e` (de from a to) y `2e+1` (de to a from, solo si es de doble mano).
 */

export const ROUTE_MAGIC = 'VKRG';
/** Versión que arma el generador; la 1 (sin nombres, máximas ni radares) se sigue leyendo. */
export const ROUTE_VERSION = 2;
export const NO_NAME = 0xffffffff;
export const ONEWAY = 16;
export const ROUNDABOUT = 32;
/** Ramal de autopista o de ruta (`*_link`): una bajada o una subida. */
export const LINK = 64;
const CELL_DEG = 0.002; // celdas de ~200 m para buscar la calle más cercana
/**
 * Al ajustar un punto, una autopista (clase 0, con sus accesos) cuenta como si estuviera esto más lejos: desde una mano de autopista solo
 * se sale para un lado, y un punto al costado (un aeropuerto, una casa) casi nunca está sobre ella. Aeroparque caía en la autopista a 281 m
 * y la ruta pasaba de largo hasta el retorno.
 */
export const MOTORWAY_SNAP_EXTRA_M = 150;
const M_PER_DEG = 111_320;

export interface Turn {
  via: number;
  to: number;
  /** 0 prohibido, 1 obligatorio (desde esta arista solo se puede seguir por `to`). */
  kind: number;
}

export interface RouteGraph {
  n: number;
  e: number;
  /** Millonésimas de grado. */
  lat: Int32Array;
  lon: Int32Array;
  from: Uint32Array;
  to: Uint32Array;
  /** Decímetros. */
  len: Uint32Array;
  shapeStart: Uint32Array;
  shapeLat: Int32Array;
  shapeLon: Int32Array;
  /** km/h. */
  speed: Uint8Array;
  flags: Uint8Array;
  /** Nombre de cada arista (índice en `names`, NO_NAME si no tiene); null en un paquete de la versión 1. */
  nameOf: Uint32Array | null;
  names: string[];
  /** Máxima cargada en OSM (km/h, 0 si no tiene); null en la versión 1. */
  maxSpeed: Uint8Array | null;
  /** Radares de velocidad: millonésimas de grado y máxima (0 si no se sabe). Vacíos en la versión 1. */
  camLat: Int32Array;
  camLon: Int32Array;
  camSpeed: Uint8Array;
  /** Semáforos (millonésimas de grado), de las entradas '\x02' del texto de los nombres; vacíos en paquetes viejos. */
  lightLat: Int32Array;
  lightLon: Int32Array;
  /** Giros por arista de llegada. */
  turns: Map<number, Turn[]>;
  /** Carriles y cartel por estado (2e o 2e+1), de las entradas '\x01' del texto de los nombres (build.mjs). */
  lanes: Map<number, LaneInfo>;
  /** Estados que salen de cada nodo (`outD[outStart[v]..outStart[v+1]]`) y que llegan a él. */
  outStart: Uint32Array;
  outD: Uint32Array;
  inStart: Uint32Array;
  inD: Uint32Array;
  /** Aristas que tocan cada nodo, hasta 255 (1 = calle sin salida: ahí se puede pegar la vuelta). */
  deg: Uint8Array;
  /** Velocidad más alta del grafo, en m/s (para la estimación de A*). */
  vmax: number;
  /** Celdas con alguna calle (dispersa: la red de todo el país en celdas de 200 m llenaría cientos de MB), ordenadas, y sus aristas. */
  grid: { lat0: number; lon0: number; w: number; h: number; cells: Uint32Array; start: Uint32Array; edges: Uint32Array };
}

/** `turn` y `dest`: giro y destino de cada carril de izquierda a derecha, separados por '|' ('' si no están); `sign`: el cartel de la rama. */
export interface LaneInfo {
  turn: string;
  dest: string;
  sign: string;
}

interface Header {
  version: number;
  n: number;
  e: number;
  s: number;
  r: number;
  /** Nombres, radares y bytes del texto (0 en la versión 1). */
  k: number;
  c: number;
  b: number;
  size: number;
}

/** La cabecera; tira un error si no es un grafo de rutas, es de otra versión o está cortado. */
function header(buf: ArrayBuffer): Header {
  if (buf.byteLength < 24 || new TextDecoder('latin1').decode(new Uint8Array(buf, 0, 4)) !== ROUTE_MAGIC) throw new Error('no es un grafo de rutas');
  const version = new Uint32Array(buf, 4, 1)[0]!;
  if (version !== 1 && version !== 2) throw new Error(`versión de grafo ${version} no soportada`);
  const v2 = version === 2;
  if (v2 && buf.byteLength < 36) throw new Error('grafo de rutas cortado');
  const [n, e, s, r, k, c, b] = [...new Uint32Array(buf, 8, v2 ? 7 : 4), 0, 0, 0] as number[] as [number, number, number, number, number, number, number];
  const size = v2 ? 36 + 4 * (2 * n + 3 * e + (e + 1) + 2 * s + 3 * r + e + 2 * c) + 3 * e + r + c + b : 24 + 4 * (2 * n + 3 * e + (e + 1) + 2 * s + 3 * r) + 2 * e + r;
  if (buf.byteLength !== size) throw new Error('grafo de rutas cortado');
  return { version, n, e, s, r, k, c, b, size };
}

/** ¿Es un grafo de rutas completo y de esta versión? (para no guardar una descarga cortada). */
export function isRouteGraph(buf: ArrayBuffer): boolean {
  try {
    header(buf);
    return true;
  } catch {
    return false;
  }
}

/** Lee el binario. Tira un error si no es un grafo de rutas o está cortado. */
export function parseRouteGraph(buf: ArrayBuffer): RouteGraph {
  const h = header(buf);
  const { n, e, s, r } = h;
  const v2 = h.version === 2;
  let off = v2 ? 36 : 24;
  const take = <T extends Int32Array | Uint32Array | Uint8Array>(C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }, count: number): T => {
    const a = new C(buf, off, count);
    off += count * C.BYTES_PER_ELEMENT;
    return a;
  };
  const lat = take(Int32Array, n), lon = take(Int32Array, n);
  const from = take(Uint32Array, e), to = take(Uint32Array, e), len = take(Uint32Array, e), shapeStart = take(Uint32Array, e + 1);
  const shapeLat = take(Int32Array, s), shapeLon = take(Int32Array, s);
  const rFrom = take(Uint32Array, r), rVia = take(Uint32Array, r), rTo = take(Uint32Array, r);
  const nameOf = v2 ? take(Uint32Array, e) : null;
  const camLat = take(Int32Array, h.c), camLon = take(Int32Array, h.c);
  const speed = Uint8Array.from(take(Uint8Array, e)), flags = take(Uint8Array, e);
  const maxSpeed = v2 ? take(Uint8Array, e) : null;
  roadSpeeds(len, flags, speed, maxSpeed);
  const rKind = take(Uint8Array, r), camSpeed = take(Uint8Array, h.c);
  const names = h.k ? new TextDecoder().decode(new Uint8Array(buf, off, h.b)).split('\n') : [];
  const lanes = new Map<number, LaneInfo>();
  const lights: number[] = [];
  for (const x of names) {
    if (x[0] === '\x02') lights.push(...x.slice(1).split('\t').map(Number));
    if (x[0] !== '\x01') continue;
    const [d, turn = '', dest = '', sign = ''] = x.slice(1).split('\t');
    lanes.set(Number(d), { turn, dest, sign });
  }

  const turns = new Map<number, Turn[]>();
  for (let i = 0; i < r; i++) {
    const t = { via: rVia[i]!, to: rTo[i]!, kind: rKind[i]! };
    const l = turns.get(rFrom[i]!);
    if (l) l.push(t);
    else turns.set(rFrom[i]!, [t]);
  }
  return indexGraph({ n, e, lat, lon, from, to, len, shapeStart, shapeLat, shapeLon, speed, flags, nameOf, names, maxSpeed, camLat, camLon, camSpeed, lightLat: Int32Array.from(lights.filter((_, i) => i % 2 === 0)), lightLon: Int32Array.from(lights.filter((_, i) => i % 2 === 1)), turns, lanes });
}

/** Velocidad en ruta por clase (autopista, autovía, primaria, secundaria), para tramos largos sin máxima cargada. */
const RURAL_KMH = [110, 90, 80, 70];
const RURAL_LEN_DM = 15_000; // 1,5 km sin cruces: fuera de la ciudad
/**
 * Las velocidades del paquete son promedios de ciudad (una primaria a 45 km/h) y en la ruta daban viajes un tercio más largos
 * (Hurlingham → Mendoza 14,9 h). En autopistas, autovías, primarias y secundarias: si la máxima cargada es de ruta (70 o más) se toma el
 * 90 % de ella, y si no tiene máxima y el tramo es largo, la de ruta de su clase. Nunca la baja.
 */
export function roadSpeeds(len: Uint32Array, flags: Uint8Array, speed: Uint8Array, maxSpeed: Uint8Array | null): void {
  for (let i = 0; i < speed.length; i++) {
    const cls = flags[i]! & 15;
    if (cls > 3) continue;
    const max = maxSpeed?.[i] ?? 0;
    const road = max >= 70 ? Math.round(max * 0.9) : !max && len[i]! >= RURAL_LEN_DM ? RURAL_KMH[cls]! : 0;
    if (road > speed[i]!) speed[i] = road;
  }
}

/** Lo que trae el binario; el resto (listas por nodo, grilla) lo arma indexGraph. */
type RawGraph = Pick<RouteGraph, 'n' | 'e' | 'lat' | 'lon' | 'from' | 'to' | 'len' | 'shapeStart' | 'shapeLat' | 'shapeLon' | 'speed' | 'flags' | 'nameOf' | 'names' | 'maxSpeed' | 'camLat' | 'camLon' | 'camSpeed' | 'lightLat' | 'lightLon' | 'turns' | 'lanes'>;

function indexGraph(raw: RawGraph): RouteGraph {
  const { n, e, from, to, flags, speed } = raw;

  // Listas de salida y de llegada de cada nodo (CSR).
  const outStart = new Uint32Array(n + 1), inStart = new Uint32Array(n + 1), deg = new Uint8Array(n);
  let vmax = 1;
  for (let i = 0; i < e; i++) {
    const a = from[i]!, b = to[i]!;
    outStart[a + 1]!++;
    inStart[b + 1]!++;
    if (!(flags[i]! & ONEWAY)) (outStart[b + 1]!++, inStart[a + 1]!++);
    deg[a] = Math.min(255, deg[a]! + 1);
    deg[b] = Math.min(255, deg[b]! + 1);
    vmax = Math.max(vmax, speed[i]! / 3.6);
  }
  for (let v = 0; v < n; v++) (outStart[v + 1]! += outStart[v]!, inStart[v + 1]! += inStart[v]!);
  const outD = new Uint32Array(outStart[n]!), inD = new Uint32Array(inStart[n]!);
  const of = outStart.slice(0, n), inf = inStart.slice(0, n);
  for (let i = 0; i < e; i++) {
    const a = from[i]!, b = to[i]!;
    outD[of[a]!++] = 2 * i;
    inD[inf[b]!++] = 2 * i;
    if (!(flags[i]! & ONEWAY)) (outD[of[b]!++] = 2 * i + 1, inD[inf[a]!++] = 2 * i + 1);
  }

  const g = { ...raw, outStart, outD, inStart, inD, deg, vmax } as RouteGraph;
  // La grilla se arma recién al usarla: de las zonas que se unen solo se usa la del grafo unido (en la PC era la mitad de unir).
  let grid: RouteGraph['grid'] | undefined;
  Object.defineProperty(g, 'grid', { get: () => (grid ??= buildGrid(g)), enumerable: true });
  return g;
}

/**
 * Une varios grafos en uno, para viajar entre zonas (Hurlingham → Mendoza): los nodos con las mismas coordenadas son el mismo cruce (todas
 * las zonas salen del mismo extracto de OSM). Una arista repetida (una calle del borde, que entra entera en las dos zonas) queda una vez.
 * De un grafo `base` (la red vial del país) solo entran las aristas con algún extremo fuera de las zonas detalladas: adentro ya está esa
 * calle, con todos sus cruces.
 * Los cruces se buscan en una tabla de números (NodeTable) y las aristas por el par de nodos: con texto, unir AMBA y la red tardaba ~7 s en
 * el Motorola (2026-12-15).
 */
export function mergeRouteGraphs(parts: { g: RouteGraph; base?: boolean }[]): RouteGraph {
  const ordered = [...parts.filter((p) => !p.base), ...parts.filter((p) => p.base)];
  const total = parts.reduce((sum, p) => sum + p.g.n, 0);
  const nodeOf = new NodeTable(total);
  const lat: number[] = [], lon: number[] = [];
  const from: number[] = [], to: number[] = [], len: number[] = [], shapeStart: number[] = [], shapeLat: number[] = [], shapeLon: number[] = [];
  const speed: number[] = [], flags: number[] = [], nameOf: number[] = [], maxSpeed: number[] = [];
  const names: string[] = [], nameIdx = new Map<string, number>();
  const camLat: number[] = [], camLon: number[] = [], camSpeed: number[] = [];
  const lightLat: number[] = [], lightLon: number[] = [];
  const turns = new Map<number, Turn[]>();
  const lanes = new Map<number, LaneInfo>();
  // Arista ya cargada: par de nodos → largo; si el par se repite con otro largo (dos calles entre los mismos cruces), van a `seenMore`.
  const seen = new Map<number, number>(), seenMore = new Set<string>();
  let detailed = 0;
  for (const { g, base } of ordered) {
    if (!base) detailed = Infinity;
    else if (detailed === Infinity) detailed = lat.length;
    const node = (v: number) => {
      let i = nodeOf.get(g.lat[v]!, g.lon[v]!);
      if (i < 0) (nodeOf.set(g.lat[v]!, g.lon[v]!, (i = lat.length)), lat.push(g.lat[v]!), lon.push(g.lon[v]!));
      return i;
    };
    const inDetailed = (v: number) => {
      const i = nodeOf.get(g.lat[v]!, g.lon[v]!);
      return i >= 0 && i < detailed;
    };
    const edgeMap = new Int32Array(g.e).fill(-1);
    for (let e = 0; e < g.e; e++) {
      if (base && inDetailed(g.from[e]!) && inDetailed(g.to[e]!)) continue;
      const a = node(g.from[e]!), b = node(g.to[e]!);
      const pair = a * total + b, prev = seen.get(pair);
      if (prev === g.len[e]) continue;
      if (prev === undefined) seen.set(pair, g.len[e]!);
      else {
        const more = `${pair},${g.len[e]}`;
        if (seenMore.has(more)) continue;
        seenMore.add(more);
      }
      edgeMap[e] = from.length;
      from.push(a), to.push(b), len.push(g.len[e]!), shapeStart.push(shapeLat.length);
      for (let k = g.shapeStart[e]!; k < g.shapeStart[e + 1]!; k++) shapeLat.push(g.shapeLat[k]!), shapeLon.push(g.shapeLon[k]!);
      speed.push(g.speed[e]!), flags.push(g.flags[e]!), maxSpeed.push(g.maxSpeed?.[e] ?? 0);
      const nm = edgeName(g, e);
      let ni = nm ? nameIdx.get(nm) : NO_NAME;
      if (ni === undefined) (nameIdx.set(nm, (ni = names.length)), names.push(nm));
      nameOf.push(ni);
    }
    for (const [d, x] of g.lanes) if (edgeMap[d >> 1]! >= 0) lanes.set(2 * edgeMap[d >> 1]! + (d & 1), x);
    for (const [fe, list] of g.turns) {
      const nf = edgeMap[fe]!;
      if (nf < 0) continue;
      for (const t of list) {
        const nt = edgeMap[t.to]!, via = nodeOf.get(g.lat[t.via]!, g.lon[t.via]!);
        if (nt < 0 || via < 0) continue;
        const l = turns.get(nf);
        if (l) l.push({ via, to: nt, kind: t.kind });
        else turns.set(nf, [{ via, to: nt, kind: t.kind }]);
      }
    }
    for (let c = 0; c < g.camLat.length; c++) camLat.push(g.camLat[c]!), camLon.push(g.camLon[c]!), camSpeed.push(g.camSpeed[c]!);
    for (let c = 0; c < g.lightLat.length; c++) lightLat.push(g.lightLat[c]!), lightLon.push(g.lightLon[c]!);
  }
  shapeStart.push(shapeLat.length);
  return indexGraph({
    n: lat.length, e: from.length, lat: Int32Array.from(lat), lon: Int32Array.from(lon), from: Uint32Array.from(from), to: Uint32Array.from(to),
    len: Uint32Array.from(len), shapeStart: Uint32Array.from(shapeStart), shapeLat: Int32Array.from(shapeLat), shapeLon: Int32Array.from(shapeLon),
    speed: Uint8Array.from(speed), flags: Uint8Array.from(flags), nameOf: Uint32Array.from(nameOf), names, maxSpeed: Uint8Array.from(maxSpeed),
    camLat: Int32Array.from(camLat), camLon: Int32Array.from(camLon), camSpeed: Uint8Array.from(camSpeed), lightLat: Int32Array.from(lightLat), lightLon: Int32Array.from(lightLon), turns, lanes,
  });
}

/** Tabla de cruces por coordenadas (millonésimas de grado) → índice, con direccionamiento abierto; -1 si no está. */
export class NodeTable {
  private la: Int32Array;
  private lo: Int32Array;
  private val: Int32Array;
  private mask: number;
  constructor(max: number) {
    let cap = 16;
    while (cap < 2 * max) cap *= 2;
    this.la = new Int32Array(cap);
    this.lo = new Int32Array(cap);
    this.val = new Int32Array(cap).fill(-1);
    this.mask = cap - 1;
  }
  private slot(lat: number, lon: number): number {
    let h = (Math.imul(lat, 0x9e3779b1) ^ Math.imul(lon ^ (lon >>> 16), 0x85ebca6b)) >>> 0;
    h = (h ^ (h >>> 13)) & this.mask;
    while (this.val[h] !== -1 && (this.la[h] !== lat || this.lo[h] !== lon)) h = (h + 1) & this.mask;
    return h;
  }
  get(lat: number, lon: number): number {
    return this.val[this.slot(lat, lon)]!;
  }
  set(lat: number, lon: number, i: number) {
    const h = this.slot(lat, lon);
    (this.la[h] = lat), (this.lo[h] = lon), (this.val[h] = i);
  }
}

/** Nombre de la calle de una arista ('' si no tiene o el paquete es de la versión 1). */
export function edgeName(g: RouteGraph, e: number): string {
  const i = g.nameOf?.[e];
  return i === undefined || i === NO_NAME ? '' : (g.names[i] ?? '');
}

/** Los puntos de la arista de from a to, en grados [lat, lon]. */
export function edgePoints(g: RouteGraph, e: number): [number, number][] {
  const pts: [number, number][] = [[g.lat[g.from[e]!]! / 1e6, g.lon[g.from[e]!]! / 1e6]];
  for (let k = g.shapeStart[e]!; k < g.shapeStart[e + 1]!; k++) pts.push([g.shapeLat[k]! / 1e6, g.shapeLon[k]! / 1e6]);
  pts.push([g.lat[g.to[e]!]! / 1e6, g.lon[g.to[e]!]! / 1e6]);
  return pts;
}

function buildGrid(g: RouteGraph): RouteGraph['grid'] {
  let la0 = Infinity, lo0 = Infinity, la1 = -Infinity, lo1 = -Infinity;
  for (let i = 0; i < g.n; i++) {
    la0 = Math.min(la0, g.lat[i]!);
    la1 = Math.max(la1, g.lat[i]!);
    lo0 = Math.min(lo0, g.lon[i]!);
    lo1 = Math.max(lo1, g.lon[i]!);
  }
  for (let k = 0; k < g.shapeLat.length; k++) {
    la0 = Math.min(la0, g.shapeLat[k]!);
    la1 = Math.max(la1, g.shapeLat[k]!);
    lo0 = Math.min(lo0, g.shapeLon[k]!);
    lo1 = Math.max(lo1, g.shapeLon[k]!);
  }
  const lat0 = la0 / 1e6, lon0 = lo0 / 1e6;
  const w = Math.max(1, Math.floor((lo1 - lo0) / (CELL_DEG * 1e6)) + 1), h = Math.max(1, Math.floor((la1 - la0) / (CELL_DEG * 1e6)) + 1);
  // Pares (celda, arista) en un solo número, ordenados: celda·2^24 + arista entra en 53 bits con celdas < 2^29 (Argentina entera ~1,8·10^8).
  if (w * h >= 2 ** 29 || g.e >= 2 ** 24) throw new Error('grafo de rutas demasiado grande');
  // En millonésimas de grado y en un arreglo que crece, sin copiar los puntos de cada arista (era la mitad del tiempo de unir).
  const C = CELL_DEG * 1e6;
  let keys = new Float64Array(1 << 16), nk = 0;
  for (let e = 0; e < g.e; e++) {
    const k1 = g.shapeStart[e + 1]!;
    let pla = g.lat[g.from[e]!]!, plo = g.lon[g.from[e]!]!, last = -1;
    for (let k = g.shapeStart[e]!; k <= k1; k++) {
      const la = k < k1 ? g.shapeLat[k]! : g.lat[g.to[e]!]!, lo = k < k1 ? g.shapeLon[k]! : g.lon[g.to[e]!]!;
      const y0 = Math.floor((Math.min(pla, la) - la0) / C), y1 = Math.floor((Math.max(pla, la) - la0) / C);
      const x0 = Math.floor((Math.min(plo, lo) - lo0) / C), x1 = Math.floor((Math.max(plo, lo) - lo0) / C);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const c = y * w + x;
          if (c === last) continue;
          if (nk === keys.length) {
            const bigger = new Float64Array(nk * 2);
            bigger.set(keys);
            keys = bigger;
          }
          keys[nk++] = c * 2 ** 24 + e;
          last = c;
        }
      (pla = la), (plo = lo);
    }
  }
  const sorted = keys.subarray(0, nk).sort();
  const cellList: number[] = [], start: number[] = [];
  const edges = new Uint32Array(nk);
  let lastCell = -1;
  for (let i = 0; i < nk; i++) {
    const c = Math.floor(sorted[i]! / 2 ** 24);
    if (c !== lastCell) (cellList.push(c), start.push(i), (lastCell = c));
    edges[i] = sorted[i]! - c * 2 ** 24;
  }
  start.push(nk);
  return { lat0, lon0, w, h, cells: Uint32Array.from(cellList), start: Uint32Array.from(start), edges };
}

/** Aristas con algún segmento en las celdas que tocan la caja (con repetidas). */
export function edgesInBox(g: RouteGraph, latMin: number, latMax: number, lonMin: number, lonMax: number, fn: (e: number) => void) {
  const { lat0, lon0, w, h, cells, start, edges } = g.grid;
  const find = (c: number) => {
    let lo = 0, hi = cells.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (cells[m]! < c) lo = m + 1;
      else if (cells[m]! > c) hi = m - 1;
      else return m;
    }
    return -1;
  };
  const y0 = Math.max(0, Math.floor((latMin - lat0) / CELL_DEG)), y1 = Math.min(h - 1, Math.floor((latMax - lat0) / CELL_DEG));
  const x0 = Math.max(0, Math.floor((lonMin - lon0) / CELL_DEG)), x1 = Math.min(w - 1, Math.floor((lonMax - lon0) / CELL_DEG));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = find(y * w + x);
      if (i >= 0) for (let k = start[i]!; k < start[i + 1]!; k++) fn(edges[k]!);
    }
}

/** Un punto ajustado a una arista: en el segmento `seg` (entre los puntos seg y seg+1 de edgePoints) y a la fracción `t` del largo. */
export interface Snap {
  e: number;
  seg: number;
  t: number;
  lat: number;
  lon: number;
  /** Distancia del punto pedido a la calle (m). */
  distM: number;
}

/** Proyección en metros (plana, con el coseno de la latitud de `p`): punto más cercano del segmento a-b y su parámetro. */
export function project(p: [number, number], a: [number, number], b: [number, number]) {
  const k = Math.cos((p[0] * Math.PI) / 180);
  const ax = a[1] * k, bx = b[1] * k, px = p[1] * k;
  const dx = bx - ax, dy = b[0] - a[0];
  const l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (p[0] - a[0]) * dy) / l2)) : 0;
  const q: [number, number] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  return { q, u, d: Math.hypot((q[0] - p[0]) * M_PER_DEG, (q[1] - p[1]) * M_PER_DEG * k) };
}

/** La calle más cercana a menos de `maxM` (las autopistas, con MOTORWAY_SNAP_EXTRA_M de más), o null. */
export function snapToGraph(g: RouteGraph, lat: number, lon: number, maxM = 1000): Snap | null {
  const dLat = maxM / M_PER_DEG, dLon = maxM / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
  // shortcut: revisa todas las celdas hasta maxM (unas 100 con 1 km); si se nota lento en el teléfono, buscar por anillos.
  let best: Snap | null = null;
  let bestScore = Infinity;
  const seen = new Set<number>();
  edgesInBox(g, lat - dLat, lat + dLat, lon - dLon, lon + dLon, (e) => {
    if (seen.has(e)) return;
    seen.add(e);
    const pts = edgePoints(g, e);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + segLen(pts[i - 1]!, pts[i]!));
    const extra = (g.flags[e]! & 15) === 0 ? MOTORWAY_SNAP_EXTRA_M : 0;
    for (let i = 1; i < pts.length; i++) {
      const pr = project([lat, lon], pts[i - 1]!, pts[i]!);
      if (pr.d <= maxM && pr.d + extra < bestScore) {
        bestScore = pr.d + extra;
        const total = cum.at(-1)!;
        const t = total ? (cum[i - 1]! + (cum[i]! - cum[i - 1]!) * pr.u) / total : 0;
        best = { e, seg: i - 1, t, lat: pr.q[0], lon: pr.q[1], distM: pr.d };
      }
    }
  });
  return best;
}

/** Largo de un segmento en metros (plano). */
export function segLen(a: [number, number], b: [number, number]): number {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * M_PER_DEG, (b[1] - a[1]) * M_PER_DEG * k);
}
