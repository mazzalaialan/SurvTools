import { edgePoints, ONEWAY, segLen, type RouteGraph, type Snap } from './graph';

/**
 * Ruta en auto más rápida (punto 24, etapa 2): A* bidireccional sobre los estados «arista recorrida en un sentido», para poder respetar los
 * giros prohibidos. La búsqueda hacia adelante sale del origen y la de atrás, del destino; se cruzan en un nodo (una arista que llega y
 * otra que sale). Cortar en el primer cruce no da la ruta más rápida: se sigue hasta que la suma de las dos claves más chicas alcanza la
 * mejor ruta encontrada (Goldberg y Harrelson, con potenciales promedio: pf = (h(v,destino) − h(origen,v)) / 2 hacia adelante y −pf hacia
 * atrás, consistentes los dos). h es la distancia en línea recta a la velocidad más alta del grafo.
 *
 * Sin vueltas en U salvo en una calle sin salida. `penalty` multiplica el costo de cada arista (esquivar zonas, avoid.ts): solo encarece,
 * así que la estimación sigue siendo válida.
 */

export interface CarRoute {
  /** [lat, lon] desde el punto de partida (ya sobre la calle) hasta el de llegada. */
  points: [number, number][];
  meters: number;
  /** Tiempo estimado sin las penalidades (s). */
  seconds: number;
  /** Metros por aristas penalizadas (cerca de una zona a esquivar): 0 si la ruta las esquivó todas. */
  penalizedMeters: number;
  /** Estados sacados de las colas (para medir). */
  settled: number;
  /** Aristas que recorre, en orden (para las alternativas). */
  edges: number[];
}

export interface RouteOptions {
  penalty?: Float32Array;
  /** false: A* de un solo lado (para comparar en la medición). */
  bidirectional?: boolean;
}

class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  minKey() {
    return this.k.length ? this.k[0]! : Infinity;
  }
  push(key: number, val: number) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= key) break;
      k[i] = k[p]!;
      v[i] = v[p]!;
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const { k, v } = this;
    const top = v[0]!;
    const lk = k.pop()!, lv = v.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mk = lk;
        if (l < n && k[l]! < mk) (m = l), (mk = k[l]!);
        if (r < n && k[r]! < mk) m = r;
        if (m === i) break;
        k[i] = k[m]!;
        v[i] = v[m]!;
        i = m;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

const M_PER_DEG = 111_320;
const edgeOf = (d: number) => d >> 1;

export function findRoute(g: RouteGraph, s: Snap, t: Snap, opts: RouteOptions = {}): CarRoute | null {
  const bidi = opts.bidirectional ?? true;
  const pen = opts.penalty;
  const D = 2 * g.e;
  const cost = (d: number) => {
    const e = d >> 1;
    return ((g.len[e]! / 10) * 3.6 * (pen ? pen[e]! : 1)) / g.speed[e]!;
  };
  const head = (d: number) => (d & 1 ? g.from[d >> 1]! : g.to[d >> 1]!);
  const tail = (d: number) => (d & 1 ? g.to[d >> 1]! : g.from[d >> 1]!);
  const twoWay = (e: number) => !(g.flags[e]! & ONEWAY);
  const turnOk = (dIn: number, dOut: number, v: number) => {
    if (dOut === (dIn ^ 1)) return g.deg[v] === 1;
    const rs = g.turns.get(dIn >> 1);
    if (!rs) return true;
    let only = false;
    for (const r of rs) {
      if (r.via !== v) continue;
      if (r.to === dOut >> 1) return r.kind === 1;
      if (r.kind === 1) only = true;
    }
    return !only;
  };

  // Potenciales (s). El 0,99 cubre la diferencia entre la distancia plana y la de las aristas (haversine).
  const k = Math.cos((((s.lat + t.lat) / 2) * Math.PI) / 180);
  const h = (v: number, la: number, lo: number) => (0.99 * Math.hypot((g.lat[v]! / 1e6 - la) * M_PER_DEG, (g.lon[v]! / 1e6 - lo) * M_PER_DEG * k)) / g.vmax;
  const pf = bidi ? (v: number) => (h(v, t.lat, t.lon) - h(v, s.lat, s.lon)) / 2 : (v: number) => h(v, t.lat, t.lon);

  const df = new Float64Array(D).fill(Infinity), db = new Float64Array(D).fill(Infinity);
  const parF = new Int32Array(D).fill(-1), parB = new Int32Array(D).fill(-1);
  const doneF = new Uint8Array(D), doneB = new Uint8Array(D);
  const qf = new Heap(), qb = new Heap();

  // Arranque: el origen está a la fracción s.t de su arista; se puede salir hacia to (estado 2e) y, si es de doble mano, hacia from.
  const cS = cost(2 * s.e), cT = cost(2 * t.e);
  const startF = (d: number, c: number) => ((df[d] = c), qf.push(c + pf(head(d)), d));
  const startB = (d: number, c: number) => ((db[d] = c), bidi && qb.push(c - pf(tail(d)), d));
  startF(2 * s.e, (1 - s.t) * cS);
  if (twoWay(s.e)) startF(2 * s.e + 1, s.t * cS);
  startB(2 * t.e, t.t * cT);
  if (twoWay(t.e)) startB(2 * t.e + 1, (1 - t.t) * cT);

  let mu = Infinity, meetF = -1, meetB = -1;
  // La misma calle, sin pasar por ningún nodo.
  if (s.e === t.e) {
    if (t.t >= s.t) (mu = (t.t - s.t) * cS), (meetF = meetB = 2 * s.e);
    else if (twoWay(s.e)) (mu = (s.t - t.t) * cS), (meetF = meetB = 2 * s.e + 1);
  }

  let settled = 0;
  for (;;) {
    const kf = qf.minKey(), kb = bidi ? qb.minKey() : 0;
    if (kf === Infinity && (!bidi || kb === Infinity)) break;
    if (bidi ? kf + kb >= mu : kf >= mu) break;
    if (!bidi || kf <= kb) {
      const d = qf.pop();
      if (doneF[d]) continue;
      doneF[d] = 1;
      settled++;
      const v = head(d);
      for (let i = g.outStart[v]!; i < g.outStart[v + 1]!; i++) {
        const d2 = g.outD[i]!;
        if (!turnOk(d, d2, v)) continue;
        if (df[d]! + db[d2]! < mu) (mu = df[d]! + db[d2]!), (meetF = d), (meetB = d2);
        const nd = df[d]! + cost(d2);
        if (nd < df[d2]!) (df[d2] = nd), (parF[d2] = d), qf.push(nd + pf(head(d2)), d2);
      }
    } else {
      const d = qb.pop();
      if (doneB[d]) continue;
      doneB[d] = 1;
      settled++;
      const v = tail(d);
      for (let i = g.inStart[v]!; i < g.inStart[v + 1]!; i++) {
        const d0 = g.inD[i]!;
        if (!turnOk(d0, d, v)) continue;
        if (df[d0]! + db[d]! < mu) (mu = df[d0]! + db[d]!), (meetF = d0), (meetB = d);
        const nb = db[d]! + cost(d0);
        if (nb < db[d0]!) (db[d0] = nb), (parB[d0] = d), qb.push(nb - pf(tail(d0)), d0);
      }
    }
  }
  if (mu === Infinity) return null;

  // Los estados de punta a punta y la línea, con la primera y la última arista cortadas en el punto ajustado.
  const route: number[] = [];
  for (let d = meetF; d >= 0; d = parF[d]!) route.unshift(d);
  if (meetB !== meetF) for (let d = meetB; d >= 0; d = parB[d]!) route.push(d);
  return describe(g, route, s, t, pen, settled);
}

function describe(g: RouteGraph, route: number[], s: Snap, t: Snap, pen: Float32Array | undefined, settled: number): CarRoute {
  const points: [number, number][] = [[s.lat, s.lon]];
  let meters = 0, seconds = 0, penalizedMeters = 0;
  route.forEach((d, i) => {
    const e = edgeOf(d), fwd = !(d & 1);
    const all = edgePoints(g, e);
    const pts = fwd ? all : [...all].reverse();
    const nSeg = all.length - 1;
    // Fracción de la arista (en el sentido del recorrido) y segmentos que entran.
    let f0 = 0, f1 = 1, i0 = 0, i1 = nSeg;
    if (i === 0) (f0 = fwd ? s.t : 1 - s.t), (i0 = fwd ? s.seg + 1 : nSeg - s.seg);
    if (i === route.length - 1) (f1 = fwd ? t.t : 1 - t.t), (i1 = fwd ? t.seg : nSeg - 1 - t.seg);
    for (let k = i0; k <= i1; k++) points.push(pts[k]!);
    const m = (Math.max(0, f1 - f0) * g.len[e]!) / 10;
    meters += m;
    seconds += (m * 3.6) / g.speed[e]!;
    if (pen && pen[e]! > 1) penalizedMeters += m;
  });
  points.push([t.lat, t.lon]);
  return { points: dedupe(points), meters, seconds, penalizedMeters, settled, edges: route.map(edgeOf) };
}

/** Cada vuelta, las aristas de la última ruta encontrada cuestan esto veces más (método de penalidad). */
const ALT_PENALTY = 1.4;
/** Una alternativa vale si tarda hasta esto más que la mejor (con la penalidad de las zonas) y comparte menos de ALT_MAX_SHARED de su largo. */
const ALT_MAX_SLOWER = 1.4;
const ALT_MAX_SHARED = 0.7;

/**
 * La mejor ruta y hasta `max` alternativas (pedido del dueño, 2026-12-14), por el método de penalidad: se encarece la última ruta encontrada
 * y se busca de nuevo; se queda con las que no son mucho más lentas ni casi iguales a otra ya elegida. Como solo encarece, el A* sigue
 * siendo válido. Hasta 3·max búsquedas más (en AMBA, en la PC, de 20 a 150 ms en total).
 */
export function findRoutes(g: RouteGraph, s: Snap, t: Snap, opts: RouteOptions = {}, max = 2): CarRoute[] {
  const best = findRoute(g, s, t, opts);
  if (!best) return [];
  const base = opts.penalty;
  const cost = (r: CarRoute) => r.edges.reduce((sum, e) => sum + ((g.len[e]! / 10) * 3.6 * (base ? base[e]! : 1)) / g.speed[e]!, 0);
  const len = (edges: Set<number>, other?: Set<number>) => {
    let m = 0;
    for (const e of edges) if (!other || other.has(e)) m += g.len[e]! / 10;
    return m;
  };
  const out = [best];
  const sets = [new Set(best.edges)];
  const limit = cost(best) * ALT_MAX_SLOWER;
  const pen = base ? Float32Array.from(base) : new Float32Array(g.e).fill(1);
  let last = sets[0]!;
  for (let i = 0; i < 3 * max && out.length <= max; i++) {
    for (const e of last) pen[e]! *= ALT_PENALTY;
    const r = findRoute(g, s, t, { ...opts, penalty: pen });
    if (!r) break;
    last = new Set(r.edges);
    // Una lenta no corta: con más penalidad puede aparecer otra que sirva.
    if (cost(r) > limit) continue;
    const total = len(last) || 1;
    if (sets.every((o) => len(last, o) / total < ALT_MAX_SHARED)) {
      sets.push(last);
      // penalizedMeters, contra las zonas (no contra las otras rutas).
      out.push({ ...r, penalizedMeters: base ? r.edges.reduce((m, e) => m + (base[e]! > 1 ? g.len[e]! / 10 : 0), 0) : 0 });
    }
  }
  return out;
}

function dedupe(pts: [number, number][]): [number, number][] {
  return pts.filter((p, i) => i === 0 || segLen(pts[i - 1]!, p) > 0.05);
}
