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
  /** Giros por arista de llegada. */
  turns: Map<number, Turn[]>;
  /** Estados que salen de cada nodo (`outD[outStart[v]..outStart[v+1]]`) y que llegan a él. */
  outStart: Uint32Array;
  outD: Uint32Array;
  inStart: Uint32Array;
  inD: Uint32Array;
  /** Aristas que tocan cada nodo, hasta 255 (1 = calle sin salida: ahí se puede pegar la vuelta). */
  deg: Uint8Array;
  /** Velocidad más alta del grafo, en m/s (para la estimación de A*). */
  vmax: number;
  grid: { lat0: number; lon0: number; w: number; h: number; start: Uint32Array; edges: Uint32Array };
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
  const speed = take(Uint8Array, e), flags = take(Uint8Array, e);
  const maxSpeed = v2 ? take(Uint8Array, e) : null;
  const rKind = take(Uint8Array, r), camSpeed = take(Uint8Array, h.c);
  const names = h.k ? new TextDecoder().decode(new Uint8Array(buf, off, h.b)).split('\n') : [];

  const turns = new Map<number, Turn[]>();
  for (let i = 0; i < r; i++) {
    const t = { via: rVia[i]!, to: rTo[i]!, kind: rKind[i]! };
    const l = turns.get(rFrom[i]!);
    if (l) l.push(t);
    else turns.set(rFrom[i]!, [t]);
  }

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

  const g = { n, e, lat, lon, from, to, len, shapeStart, shapeLat, shapeLon, speed, flags, nameOf, names, maxSpeed, camLat, camLon, camSpeed, turns, outStart, outD, inStart, inD, deg, vmax } as RouteGraph;
  g.grid = buildGrid(g);
  return g;
}

/** Los puntos de la arista de from a to, en grados [lat, lon]. */
/** Nombre de la calle de una arista ('' si no tiene o el paquete es de la versión 1). */
export function edgeName(g: RouteGraph, e: number): string {
  const i = g.nameOf?.[e];
  return i === undefined || i === NO_NAME ? '' : (g.names[i] ?? '');
}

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
  const w = Math.max(1, Math.floor((lo1 / 1e6 - lon0) / CELL_DEG) + 1), h = Math.max(1, Math.floor((la1 / 1e6 - lat0) / CELL_DEG) + 1);
  // Dos pasadas: contar y llenar. Una arista entra en cada celda que toca la caja de alguno de sus segmentos.
  const visit = (fn: (cell: number, e: number) => void) => {
    for (let e = 0; e < g.e; e++) {
      const pts = edgePoints(g, e);
      let last = -1;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1]!, pts[i]!];
        const y0 = Math.floor((Math.min(a[0], b[0]) - lat0) / CELL_DEG), y1 = Math.floor((Math.max(a[0], b[0]) - lat0) / CELL_DEG);
        const x0 = Math.floor((Math.min(a[1], b[1]) - lon0) / CELL_DEG), x1 = Math.floor((Math.max(a[1], b[1]) - lon0) / CELL_DEG);
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const c = y * w + x;
            if (c !== last) fn(c, e);
            last = c;
          }
      }
    }
  };
  const start = new Uint32Array(w * h + 1);
  visit((c) => start[c + 1]!++);
  for (let c = 0; c < w * h; c++) start[c + 1]! += start[c]!;
  const edges = new Uint32Array(start[w * h]!);
  const fill = start.slice(0, w * h);
  visit((c, e) => (edges[fill[c]!++] = e));
  return { lat0, lon0, w, h, start, edges };
}

/** Aristas con algún segmento en las celdas que tocan la caja (con repetidas). */
export function edgesInBox(g: RouteGraph, latMin: number, latMax: number, lonMin: number, lonMax: number, fn: (e: number) => void) {
  const { lat0, lon0, w, h, start, edges } = g.grid;
  const y0 = Math.max(0, Math.floor((latMin - lat0) / CELL_DEG)), y1 = Math.min(h - 1, Math.floor((latMax - lat0) / CELL_DEG));
  const x0 = Math.max(0, Math.floor((lonMin - lon0) / CELL_DEG)), x1 = Math.min(w - 1, Math.floor((lonMax - lon0) / CELL_DEG));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let k = start[y * w + x]!; k < start[y * w + x + 1]!; k++) fn(edges[k]!);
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
function project(p: [number, number], a: [number, number], b: [number, number]) {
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
