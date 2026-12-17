import { bearingDeg } from '@/core/geo/geo';
import { edgeName, edgePoints, LINK, ONEWAY, project, ROUNDABOUT, segLen, snapToGraph, type LaneInfo, type RouteGraph, type Snap } from './graph';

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
  /** Las mismas con su sentido (estado 2e hacia `to`, 2e+1 hacia `from`) y los puntos de partida y llegada: para combinar tramos (spliceRoute). */
  states: number[];
  start: Snap;
  end: Snap;
  /** Un tramo por arista, para el guiado (guide.ts): dónde empieza (m desde la partida), calle, máxima (0 sin dato) y giro al entrar. */
  legs: Leg[];
  /** Radares sobre la ruta: a cuántos metros de la partida, su máxima (0 sin dato) y dónde está (para el mapa). */
  cams: { at: number; speed: number; lat: number; lon: number }[];
  /** Semáforos sobre la ruta: metros desde la partida y dónde está. */
  lights: { at: number; lat: number; lon: number }[];
}

export interface Leg {
  at: number;
  name: string;
  max: number;
  /** Grados que gira al entrar en el tramo: positivo a la derecha, negativo a la izquierda. */
  turn: number;
  /** El tramo es parte de una rotonda. */
  round?: boolean;
  /** Al entrar en una rotonda: por qué salida se sale (1 la primera). */
  exit?: number;
  /** Ramal de autopista o de ruta (una bajada o una subida). */
  link?: boolean;
  /** En una bifurcación (otra rama que sale casi para el mismo lado): -1 se toma la de la izquierda, 1 la de la derecha. */
  fork?: -1 | 1;
  /** La otra rama de la bifurcación también es un camino (no una bajada): se avisa aunque el camino siga con el mismo nombre. */
  forkMajor?: boolean;
  /** Carriles al llegar al cruce donde empieza el tramo (los de la calle de antes, si termina a menos de FORK_LANES_M). */
  lanes?: LaneInfo;
  /** Cartel de la rama (destino). */
  sign?: string;
}

/** Hasta dónde atrás de un cruce se buscan los carriles: la etiqueta suele estar en un tramo que termina un poco antes. */
const FORK_LANES_M = 200;
/** Dos ramas que se separan menos que esto son una bifurcación («mantenete a la derecha»), no un giro. */
const FORK_DEG = 50;

export interface RouteOptions {
  penalty?: Float32Array;
  /** false: A* de un solo lado (para comparar en la medición). */
  bidirectional?: boolean;
  /** Sale de la partida o llega a la llegada solo en ese estado (arista y sentido): un punto de paso sin vuelta en U (spliceRoute). */
  startState?: number;
  endState?: number;
  /**
   * Búsqueda por jerarquía de calles (2026-12-15): las principales (clase 0 a 4) en todo el recorrido; las comunes (5 o más) solo a menos
   * de MINOR_NEAR_M de la salida o de la llegada y, con `penalty`, las penalizadas (cerca de un barrio, para rodearlo) antes de subir a una
   * autopista o autovía (clase 0 o 1) o después de bajar, no en el medio del viaje. Si no hay ruta así, quien llama busca con todas.
   */
  hierarchy?: boolean;
}

/** Hasta dónde de la salida y de la llegada se usan calles comunes en la búsqueda por jerarquía. */
export const MINOR_NEAR_M = 3000;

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

/** Si se puede pasar del estado dIn al dOut en el nodo v: giros prohibidos u obligatorios de OSM y vuelta en U solo en calle sin salida. */
function turnAllowed(g: RouteGraph, dIn: number, dOut: number, v: number) {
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
}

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
  const turnOk = (dIn: number, dOut: number, v: number) => turnAllowed(g, dIn, dOut, v);
  const hier = opts.hierarchy;
  const highway = (d: number) => +((g.flags[d >> 1]! & 15) <= 1);
  // El estado ya pasó por una autopista o autovía, contando desde la salida (F) o desde la llegada (B). shortcut: queda la marca del primer
  // camino que llega al estado, aunque otro un poco más caro sin autopista permitiría seguir por calles comunes; alcanza para rodear barrios.
  const hwyF = hier && pen ? new Uint8Array(D) : null, hwyB = hier && pen ? new Uint8Array(D) : null;

  // Potenciales (s). El 0,99 cubre la diferencia entre la distancia plana y la de las aristas (haversine).
  const k = Math.cos((((s.lat + t.lat) / 2) * Math.PI) / 180);
  const h = (v: number, la: number, lo: number) => (0.99 * Math.hypot((g.lat[v]! / 1e6 - la) * M_PER_DEG, (g.lon[v]! / 1e6 - lo) * M_PER_DEG * k)) / g.vmax;
  // Una calle común entra si alguna punta está cerca de la salida o de la llegada (distancia plana al cuadrado, en grados de latitud).
  const r2 = (MINOR_NEAR_M / M_PER_DEG) ** 2;
  const nearEnd = (v: number) => {
    const la = g.lat[v]! / 1e6, lo = g.lon[v]! / 1e6;
    return (la - s.lat) ** 2 + ((lo - s.lon) * k) ** 2 < r2 || (la - t.lat) ** 2 + ((lo - t.lon) * k) ** 2 < r2;
  };
  const usable = (e: number, hwy = 0) => !hier || (g.flags[e]! & 15) < 5 || nearEnd(g.from[e]!) || nearEnd(g.to[e]!) || (!hwy && !!pen && pen[e]! > 1);
  const pf = bidi ? (v: number) => (h(v, t.lat, t.lon) - h(v, s.lat, s.lon)) / 2 : (v: number) => h(v, t.lat, t.lon);

  const df = new Float64Array(D).fill(Infinity), db = new Float64Array(D).fill(Infinity);
  const parF = new Int32Array(D).fill(-1), parB = new Int32Array(D).fill(-1);
  const doneF = new Uint8Array(D), doneB = new Uint8Array(D);
  const qf = new Heap(), qb = new Heap();

  // Arranque: el origen está a la fracción s.t de su arista; se puede salir hacia to (estado 2e) y, si es de doble mano, hacia from.
  const cS = cost(2 * s.e), cT = cost(2 * t.e);
  const startF = (d: number, c: number) => (hwyF && (hwyF[d] = highway(d)), (df[d] = c), qf.push(c + pf(head(d)), d));
  const startB = (d: number, c: number) => (hwyB && (hwyB[d] = highway(d)), (db[d] = c), bidi && qb.push(c - pf(tail(d)), d));
  const okS = (d: number) => opts.startState === undefined || opts.startState === d;
  const okT = (d: number) => opts.endState === undefined || opts.endState === d;
  if (okS(2 * s.e)) startF(2 * s.e, (1 - s.t) * cS);
  if (twoWay(s.e) && okS(2 * s.e + 1)) startF(2 * s.e + 1, s.t * cS);
  if (okT(2 * t.e)) startB(2 * t.e, t.t * cT);
  if (twoWay(t.e) && okT(2 * t.e + 1)) startB(2 * t.e + 1, (1 - t.t) * cT);

  let mu = Infinity, meetF = -1, meetB = -1;
  // La misma calle, sin pasar por ningún nodo.
  if (s.e === t.e) {
    const fw = 2 * s.e, bw = fw + 1;
    if (t.t >= s.t && okS(fw) && okT(fw)) (mu = (t.t - s.t) * cS), (meetF = meetB = fw);
    else if (t.t < s.t && twoWay(s.e) && okS(bw) && okT(bw)) (mu = (s.t - t.t) * cS), (meetF = meetB = bw);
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
        // Antes de mirar si se puede usar: d2 ya alcanzado desde la llegada cumple las reglas de ese lado.
        if (df[d]! + db[d2]! < mu) (mu = df[d]! + db[d2]!), (meetF = d), (meetB = d2);
        if (!usable(d2 >> 1, hwyF?.[d])) continue;
        const nd = df[d]! + cost(d2);
        if (nd < df[d2]!) (df[d2] = nd), (parF[d2] = d), hwyF && (hwyF[d2] = hwyF[d]! | highway(d2)), qf.push(nd + pf(head(d2)), d2);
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
        if (!usable(d0 >> 1, hwyB?.[d])) continue;
        const nb = db[d]! + cost(d0);
        if (nb < db[d0]!) (db[d0] = nb), (parB[d0] = d), hwyB && (hwyB[d0] = hwyB[d]! | highway(d0)), qb.push(nb - pf(tail(d0)), d0);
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
  const legs: Leg[] = [];
  let lastBearing: number | null = null;
  // Largo de la línea dibujada hasta acá: el guiado mide el avance sobre ella (no con el largo de las aristas, que difiere un poco).
  let drawn = 0;
  const push = (p: [number, number]) => ((drawn += segLen(points.at(-1)!, p)), points.push(p));
  route.forEach((d, i) => {
    const e = edgeOf(d), fwd = !(d & 1);
    const all = edgePoints(g, e);
    const pts = fwd ? all : [...all].reverse();
    const nSeg = all.length - 1;
    // Fracción de la arista (en el sentido del recorrido) y segmentos que entran.
    let f0 = 0, f1 = 1, i0 = 0, i1 = nSeg;
    if (i === 0) (f0 = fwd ? s.t : 1 - s.t), (i0 = fwd ? s.seg + 1 : nSeg - s.seg);
    if (i === route.length - 1) (f1 = fwd ? t.t : 1 - t.t), (i1 = fwd ? t.seg : nSeg - 1 - t.seg);
    const at = drawn;
    for (let k = i0; k <= i1; k++) push(pts[k]!);
    const m = (Math.max(0, f1 - f0) * g.len[e]!) / 10;
    const turn = lastBearing === null ? 0 : ((bearingOf(pts[0]!, pts[1]!) - lastBearing + 540) % 360) - 180;
    lastBearing = bearingOf(pts.at(-2)!, pts.at(-1)!);
    const leg: Leg = { at, name: edgeName(g, e), max: g.maxSpeed?.[e] ?? 0, turn: Math.round(turn) };
    if (g.flags[e]! & ROUNDABOUT) leg.round = true;
    if (g.flags[e]! & LINK) leg.link = true;
    const sign = g.lanes.get(d)?.sign;
    if (sign) leg.sign = sign;
    if (i > 0) junction(g, route, i, turn, leg, at, legs);
    legs.push(leg);
    meters += m;
    seconds += (m * 3.6) / g.speed[e]!;
    if (pen && pen[e]! > 1) penalizedMeters += m;
  });
  push([t.lat, t.lon]);
  const line = dedupe(points);
  return { points: line, meters, seconds, penalizedMeters, settled, edges: route.map(edgeOf), states: route, start: s, end: t, legs, cams: camsAlong(g, line, new Set(route.map(edgeOf))), lights: lightsAlong(g, line) };
}

const nodeAtEnd = (g: RouteGraph, d: number) => (d & 1 ? g.from[edgeOf(d)]! : g.to[edgeOf(d)]!);
/** Rumbo con que sale el estado d de su nodo de partida. */
function startBearing(g: RouteGraph, d: number): number {
  const p = edgePoints(g, edgeOf(d));
  return d & 1 ? bearingOf(p.at(-1)!, p.at(-2)!) : bearingOf(p[0]!, p[1]!);
}

/** Lo que pasa en el cruce donde empieza el tramo i de la ruta: rotonda (salida), bifurcación (lado) y carriles. */
function junction(g: RouteGraph, route: number[], i: number, turn: number, leg: Leg, at: number, legs: Leg[]) {
  const d = route[i]!, prev = route[i - 1]!, v = nodeAtEnd(g, prev);
  const inBearing = startBearing(g, d) - turn;
  const others = [];
  for (let k = g.outStart[v]!; k < g.outStart[v + 1]!; k++) {
    const o = g.outD[k]!;
    if (o === d || o === (prev ^ 1)) continue;
    others.push(o);
  }
  // Rotonda: al entrar, se cuentan los cruces con alguna salida hasta la que toma la ruta.
  if (leg.round && !(g.flags[edgeOf(prev)]! & ROUNDABOUT)) {
    let exit = 1;
    for (let j = i; j < route.length - 1 && g.flags[edgeOf(route[j]!)]! & ROUNDABOUT; j++) {
      const w = nodeAtEnd(g, route[j]!), next = route[j + 1]!;
      if (!(g.flags[edgeOf(next)]! & ROUNDABOUT)) break;
      for (let k = g.outStart[w]!; k < g.outStart[w + 1]!; k++) {
        const o = g.outD[k]!;
        if (o !== next && o !== (route[j]! ^ 1) && !(g.flags[edgeOf(o)]! & ROUNDABOUT)) {
          exit++;
          break;
        }
      }
    }
    leg.exit = exit;
  }
  // Bifurcación: una sola rama más que sale para el mismo lado (las dos a menos de FORK_DEG del rumbo de llegada y entre sí).
  const cls = g.flags[edgeOf(prev)]! & 15;
  if (!leg.round && cls <= 3 && Math.abs(turn) < FORK_DEG) {
    const near = others.filter((o) => {
      const t = ((startBearing(g, o) - inBearing + 540) % 360) - 180;
      return Math.abs(t) < FORK_DEG && Math.abs(t - turn) < FORK_DEG;
    });
    if (near.length === 1) {
      const t = ((startBearing(g, near[0]!) - inBearing + 540) % 360) - 180;
      leg.fork = turn > t ? 1 : -1;
      // Solo en autopistas y autovías: en las avenidas las ramas parejas suelen ser la colectora y la central.
      if (cls <= 1 && !(g.flags[edgeOf(near[0]!)]! & LINK) && !leg.link) leg.forkMajor = true;
    }
  }
  // Carriles: los de la calle que llega al cruce, o de una un poco antes (si la etiqueta termina antes del cruce).
  for (let j = i - 1; j >= 0 && at - (legs[j + 1]?.at ?? at) <= FORK_LANES_M; j--) {
    const x = g.lanes.get(route[j]!);
    if (x?.turn || x?.dest) {
      leg.lanes = x;
      break;
    }
  }
}

/** Rumbo de a a b en grados (plano, alcanza para comparar dos tramos seguidos). */
function bearingOf(a: [number, number], b: [number, number]): number {
  const k = Math.cos((a[0] * Math.PI) / 180);
  return ((Math.atan2((b[1] - a[1]) * k, b[0] - a[0]) * 180) / Math.PI + 360) % 360;
}

/** Hasta esta distancia de la línea se mira un radar suelto (al costado de la calle, no un punto de ella). */
const CAM_NEAR_M = 20;

/**
 * Radares de la ruta, con los metros desde la partida, en orden. En AMBA 9 de cada 10 son un punto de la calle y caen sobre la línea;
 * uno suelto al costado (hasta CAM_NEAR_M) cuenta si la calle más cercana es de la ruta: así no entra el de la otra mano (2026-12-14).
 */
export function camsAlong(g: RouteGraph, line: [number, number][], edges: Set<number>): CarRoute['cams'] {
  const ours = (i: number, off: number) => off <= ON_LINE_M || edges.has(snapToGraph(g, g.camLat[i]! / 1e6, g.camLon[i]! / 1e6, CAM_NEAR_M)?.e ?? -1);
  return pointsAlong(g.camLat, g.camLon, line, CAM_NEAR_M, ours).map(({ i, at }) => ({ at, speed: g.camSpeed[i]!, lat: g.camLat[i]! / 1e6, lon: g.camLon[i]! / 1e6 }));
}

/**
 * Semáforos sobre la línea (metros desde la partida). El paquete guarda todos los puntos de cada calle, así que un semáforo de la calle
 * de la ruta cae sobre la línea; con 12 m entraban los de la otra mano, las colectoras y la calle que cruza (9 de Julio, 2026-12-14).
 */
export function lightsAlong(g: RouteGraph, line: [number, number][]): CarRoute['lights'] {
  return pointsAlong(g.lightLat, g.lightLon, line, ON_LINE_M).map(({ i, at }) => ({ at, lat: g.lightLat[i]! / 1e6, lon: g.lightLon[i]! / 1e6 }));
}

/** Un punto de la calle de la ruta cae sobre la línea (el paquete guarda todos los puntos de cada calle); 1 m por el redondeo. */
const ON_LINE_M = 1;
/** Celda de la grilla con que pointsAlong descarta los puntos lejos de la línea (grados, ~200 m). */
const LINE_CELL_DEG = 0.002;

/** Puntos (millonésimas de grado) a menos de `nearM` de la línea, en orden; dos casi en el mismo lugar (uno por mano, o cargados dos veces) van una vez. */
function pointsAlong(lat: Int32Array, lon: Int32Array, line: [number, number][], nearM: number, keep = (_i: number, _off: number) => true): { i: number; at: number }[] {
  if (!lat.length || line.length < 2) return [];
  const pad = nearM / M_PER_DEG;
  let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
  for (const [la, lo] of line) (la0 = Math.min(la0, la)), (la1 = Math.max(la1, la)), (lo0 = Math.min(lo0, lo)), (lo1 = Math.max(lo1, lo));
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + segLen(line[i - 1]!, line[i]!));
  // Celdas que toca la línea, con las vecinas: un viaje largo tiene todo AMBA en su rectángulo, y medir cada semáforo contra toda la línea
  // tardaba ~0,9 s en la PC (Hurlingham → Mendoza, 2026-12-15). La celda (~200 m) es mucho más grande que nearM.
  const cell = (la: number, lo: number) => Math.floor(la / LINE_CELL_DEG) * 1e6 + Math.floor(lo / LINE_CELL_DEG);
  const cells = new Set<number>();
  for (let i = 1; i < line.length; i++) {
    const [aLa, aLo] = line[i - 1]!, [bLa, bLo] = line[i]!;
    const n = Math.ceil(Math.max(Math.abs(bLa - aLa), Math.abs(bLo - aLo)) / LINE_CELL_DEG);
    for (let j = 0; j <= n; j++) {
      const la = aLa + ((bLa - aLa) * j) / (n || 1), lo = aLo + ((bLo - aLo) * j) / (n || 1);
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) cells.add(cell(la + y * LINE_CELL_DEG, lo + x * LINE_CELL_DEG));
    }
  }
  const out: { i: number; at: number }[] = [];
  for (let c = 0; c < lat.length; c++) {
    const p: [number, number] = [lat[c]! / 1e6, lon[c]! / 1e6];
    if (p[0] < la0 - pad || p[0] > la1 + pad || p[1] < lo0 - 2 * pad || p[1] > lo1 + 2 * pad || !cells.has(cell(p[0], p[1]))) continue;
    const near = alongLine(line, cum, p);
    if (near.off <= nearM && keep(c, near.off)) out.push({ i: c, at: near.along });
  }
  return out.sort((a, b) => a.at - b.at).filter((c, i, l) => i === 0 || c.at - l[i - 1]!.at > 30);
}

/** El punto de la línea más cercano a p: metros desde el principio (`along`) y distancia a la línea (`off`). `cum`: largo acumulado. */
export function alongLine(line: [number, number][], cum: number[], p: [number, number], from = 0, to = line.length - 1): { along: number; off: number; seg: number } {
  const k = Math.cos((p[0] * Math.PI) / 180);
  let best = { along: 0, off: Infinity, seg: from };
  for (let i = Math.max(1, from + 1); i <= to; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const dx = (b[1] - a[1]) * k, dy = b[0] - a[0], px = (p[1] - a[1]) * k, py = p[0] - a[0];
    const l2 = dx * dx + dy * dy;
    const u = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
    const off = Math.hypot(px - u * dx, py - u * dy) * M_PER_DEG;
    if (off < best.off) best = { along: cum[i - 1]! + u * (cum[i]! - cum[i - 1]!), off, seg: i - 1 };
  }
  return best;
}

/**
 * Rumbo de la ruta (línea en [lat, lon]) desde el punto más cercano a p hasta `aheadM` metros más adelante, o null si p está a más de
 * `maxOffM` de la línea. Mirar un poco adelante suaviza las curvas y las esquinas cortas.
 */
export function routeBearing(line: [number, number][], cum: number[], p: [number, number], maxOffM: number, aheadM = 40): number | null {
  if (line.length < 2) return null;
  const near = alongLine(line, cum, p);
  if (near.off > maxOffM) return null;
  const target = Math.min(near.along + aheadM, cum[cum.length - 1]!);
  let i = near.seg + 1;
  while (i < line.length - 1 && cum[i]! < target) i++;
  const a = line[i - 1]!, b = line[i]!;
  const u = cum[i]! > cum[i - 1]! ? Math.max(0, Math.min(1, (target - cum[i - 1]!) / (cum[i]! - cum[i - 1]!))) : 1;
  const to: [number, number] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  // Desde el punto sobre la línea (no desde p): el GPS corrido a un costado no tuerce el rumbo.
  const s = line[near.seg]!, e = line[near.seg + 1]!, k = cum[near.seg + 1]! - cum[near.seg]!;
  const f = k > 0 ? (near.along - cum[near.seg]!) / k : 0;
  const from: [number, number] = [s[0] + (e[0] - s[0]) * f, s[1] + (e[1] - s[1]) * f];
  if (from[0] === to[0] && from[1] === to[1]) return bearingDeg({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
  return bearingDeg({ lat: from[0], lon: from[1] }, { lat: to[0], lon: to[1] });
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
  const out = [best];
  for (const r of alternativeRoutes(g, s, t, best, opts, max)) if (r) out.push(r);
  return out;
}

/**
 * Las alternativas de `best`, una búsqueda por paso (null si esa no sirvió), para que el worker muestre primero la mejor y las calcule después
 * entre mensajes: en el Motorola, Hurlingham → Mendoza tarda ~3 s la mejor y ~9 s más las alternativas (2026-12-15).
 */
export function* alternativeRoutes(g: RouteGraph, s: Snap, t: Snap, best: CarRoute, opts: RouteOptions = {}, max = 2): Generator<CarRoute | null> {
  const base = opts.penalty;
  const cost = (r: CarRoute) => r.edges.reduce((sum, e) => sum + ((g.len[e]! / 10) * 3.6 * (base ? base[e]! : 1)) / g.speed[e]!, 0);
  const len = (edges: Set<number>, other?: Set<number>) => {
    let m = 0;
    for (const e of edges) if (!other || other.has(e)) m += g.len[e]! / 10;
    return m;
  };
  let found = 0;
  const sets = [new Set(best.edges)];
  const limit = cost(best) * ALT_MAX_SLOWER;
  const pen = base ? Float32Array.from(base) : new Float32Array(g.e).fill(1);
  let last = sets[0]!;
  for (let i = 0; i < 3 * max && found < max; i++) {
    for (const e of last) pen[e]! *= ALT_PENALTY;
    const r = findRoute(g, s, t, { ...opts, penalty: pen });
    if (!r) return;
    last = new Set(r.edges);
    // Una lenta no corta: con más penalidad puede aparecer otra que sirva.
    const total = len(last) || 1;
    if (cost(r) <= limit && sets.every((o) => len(last, o) / total < ALT_MAX_SHARED)) {
      sets.push(last);
      found++;
      // penalizedMeters, contra las zonas (no contra las otras rutas).
      yield { ...r, penalizedMeters: base ? r.edges.reduce((m, e) => m + (base[e]! > 1 ? g.len[e]! / 10 : 0), 0) : 0 };
    } else yield null;
  }
}

/** Cuánto más cuesta, al pasar por un tramo tocado, una calle que no es de ninguna de las dos rutas: se usan solo para conectarlas. */
const DETOUR = 3;

/**
 * La ruta `a` pasando por el tramo de `b` que se tocó en `tap` (pedido del dueño, 2026-12-15): dos búsquedas, de la partida al punto tocado
 * y de ahí a la llegada, en el sentido de `b`, con las calles de `a` y `b` a precio normal y las demás DETOUR veces más caras. Así sigue la
 * violeta y la gris y usa otra calle solo para unirlas (la bajada entre el Acceso Oeste y la General Paz, que no es de ninguna de las dos).
 * 'shared' si el tramo tocado ya es de `a`; null si no hay camino.
 */
export function spliceRoute(g: RouteGraph, a: CarRoute, b: CarRoute, tap: [number, number], pen?: Float32Array): CarRoute | 'shared' | null {
  // El estado de b más cercano al toque y el punto de su calle.
  let best: { d: number; seg: number; u: number; q: [number, number]; dist: number } | null = null;
  for (const d of b.states) {
    const pts = edgePoints(g, edgeOf(d));
    for (let j = 1; j < pts.length; j++) {
      const pr = project(tap, pts[j - 1]!, pts[j]!);
      if (!best || pr.d < best.dist) best = { d, seg: j - 1, u: pr.u, q: pr.q, dist: pr.d };
    }
  }
  if (!best) return null;
  const e = edgeOf(best.d);
  if (a.edges.includes(e)) return 'shared';
  const pts = edgePoints(g, e);
  const cum = [0];
  for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1]! + segLen(pts[j - 1]!, pts[j]!));
  const total = cum.at(-1)!;
  const x: Snap = { e, seg: best.seg, t: total ? (cum[best.seg]! + (cum[best.seg + 1]! - cum[best.seg]!) * best.u) / total : 0, lat: best.q[0], lon: best.q[1], distM: best.dist };
  const cost = new Float32Array(g.e).fill(DETOUR);
  for (const r of [a, b]) for (const f of r.edges) cost[f] = 1;
  if (pen) for (let i = 0; i < g.e; i++) cost[i]! *= pen[i]!;
  const first = findRoute(g, a.start, x, { penalty: cost, endState: best.d });
  const second = first && findRoute(g, x, a.end, { penalty: cost, startState: best.d });
  if (!first || !second) return null;
  return describe(g, [...first.states, ...second.states.slice(1)], a.start, a.end, pen, first.settled + second.settled);
}

function dedupe(pts: [number, number][]): [number, number][] {
  return pts.filter((p, i) => i === 0 || segLen(pts[i - 1]!, p) > 0.05);
}
