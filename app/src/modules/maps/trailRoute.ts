/**
 * El recorrido para seguir un sendero: sus tramos de OSM vienen sueltos, desordenados, en cualquier sentido y a veces se empalman en T
 * (un tramo llega a la mitad de otro). Se arma la red (los puntos compartidos y los empalmes a menos de `joinM` se unen, también a la mitad
 * de un segmento; los huecos de hasta BRIDGE_M entre partes se cruzan en recta) y se toma el camino más largo entre dos puntas: el «diámetro» de la red (dos búsquedas del punto más lejano). En un
 * sendero con ramales, es el recorrido principal; los ramales cortos quedan afuera. Sin dependencias de la app (se prueba con datos reales).
 */

export type Pt = [number, number]; // [lon, lat]

const M_PER_DEG = 111_320;
export const distM = (a: Pt, b: Pt) => Math.hypot((a[1] - b[1]) * M_PER_DEG, (a[0] - b[0]) * M_PER_DEG * Math.cos((a[1] * Math.PI) / 180));
export const lengthM = (l: Pt[]) => l.reduce((n, p, i) => (i ? n + distM(l[i - 1]!, p) : 0), 0);

/** Proyección de p sobre el segmento a-b: el punto y su distancia (m). */
function project(p: Pt, a: Pt, b: Pt): { q: Pt; d: number; t: number } {
  const k = Math.cos((p[1] * Math.PI) / 180);
  const ax = a[0] * k;
  const bx = b[0] * k;
  const px = p[0] * k;
  const dx = bx - ax;
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { q, d: distM(p, q), t };
}

export interface TrailRoute {
  /** Recorrido continuo más largo. */
  route: Pt[];
  /** Largo de todo el sendero (m) y del recorrido. */
  totalM: number;
  routeM: number;
  /** Partes que no se tocan (huecos de más de `joinM` en OSM). */
  pieces: number;
}

/**
 * Huecos de OSM entre partes del mismo sendero (un tramo que no llega al siguiente): hasta esto se cruzan en línea recta para poder seguirlo
 * de corrido (el Circuito O tiene huecos de 74 a 260 m). Más largo ya sería inventar el sendero: queda partido.
 */
export const BRIDGE_M = 300;

export function longestRoute(input: Pt[][], joinM = 25, bridgeM = BRIDGE_M): TrailRoute {
  const lines = input.filter((l) => l.length >= 2).map((l) => l.map((p) => [p[0], p[1]] as Pt));
  const totalM = lines.reduce((n, l) => n + lengthM(l), 0);
  // 1. Empalmes: cada punta que no coincide con un punto de otro tramo se une al punto más cercano de otro tramo (vértice o mitad de un
  //    segmento, que se parte), si está a menos de joinM.
  for (let li = 0; li < lines.length; li++) {
    for (const end of [0, -1]) {
      const l = lines[li]!;
      const p = end === 0 ? l[0]! : l[l.length - 1]!;
      let best: { lj: number; seg: number; q: Pt; d: number; t: number } | null = null;
      for (let lj = 0; lj < lines.length; lj++) {
        if (lj === li) continue;
        const m = lines[lj]!;
        for (let s = 1; s < m.length; s++) {
          const pr = project(p, m[s - 1]!, m[s]!);
          if (pr.d <= joinM && (!best || pr.d < best.d)) best = { lj, seg: s, ...pr };
        }
      }
      if (!best || best.d === 0) continue;
      const m = lines[best.lj]!;
      // Sobre un vértice existente: la punta se mueve ahí; a la mitad: se agrega el punto al segmento.
      const target: Pt = best.t <= 0 ? m[best.seg - 1]! : best.t >= 1 ? m[best.seg]! : best.q;
      if (best.t > 0 && best.t < 1) m.splice(best.seg, 0, target);
      if (end === 0) l[0] = target;
      else l[l.length - 1] = target;
    }
  }
  // 2. Red: un nodo por punto (los iguales se juntan) y una arista por segmento.
  const key = (p: Pt) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const index = new Map<string, number>();
  const pts: Pt[] = [];
  const adj: [number, number][][] = [];
  const node = (p: Pt) => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = pts.length;
      index.set(k, i);
      pts.push(p);
      adj.push([]);
    }
    return i;
  };
  for (const l of lines)
    for (let s = 1; s < l.length; s++) {
      const a = node(l[s - 1]!);
      const b = node(l[s]!);
      if (a === b) continue;
      const w = distM(pts[a]!, pts[b]!);
      adj[a]!.push([b, w]);
      adj[b]!.push([a, w]);
    }
  if (!pts.length) return { route: [], totalM, routeM: 0, pieces: 0 };
  // 2b. Puentes: mientras haya partes separadas por menos de bridgeM (de una punta a cualquier punto de otra parte), se unen por el par más cercano.
  const compOf = () => {
    const comp = new Int32Array(pts.length).fill(-1);
    let n = 0;
    for (let s = 0; s < pts.length; s++) {
      if (comp[s] !== -1) continue;
      const stack = [s];
      comp[s] = n;
      while (stack.length) for (const [v] of adj[stack.pop()!]!) if (comp[v] === -1) { comp[v] = n; stack.push(v); }
      n++;
    }
    return { comp, n };
  };
  for (let { comp, n } = compOf(); n > 1; ({ comp, n } = compOf())) {
    let best: { a: number; b: number; d: number } | null = null;
    for (let a = 0; a < pts.length; a++) {
      if (adj[a]!.length !== 1) continue; // solo desde las puntas
      for (let b = 0; b < pts.length; b++) {
        if (comp[b] === comp[a]) continue;
        const d = distM(pts[a]!, pts[b]!);
        if (d <= bridgeM && (!best || d < best.d)) best = { a, b, d };
      }
    }
    if (!best) break;
    adj[best.a]!.push([best.b, best.d]);
    adj[best.b]!.push([best.a, best.d]);
  }
  // 3. Dijkstra (montículo binario): distancias y de dónde se llegó.
  const dijkstra = (src: number) => {
    const dist = new Float64Array(pts.length).fill(Infinity);
    const prev = new Int32Array(pts.length).fill(-1);
    dist[src] = 0;
    const heap: [number, number][] = [[0, src]];
    const pushH = (e: [number, number]) => {
      heap.push(e);
      for (let i = heap.length - 1; i > 0; ) {
        const pa = (i - 1) >> 1;
        if (heap[pa]![0] <= heap[i]![0]) break;
        [heap[pa], heap[i]] = [heap[i]!, heap[pa]!];
        i = pa;
      }
    };
    const popH = () => {
      const top = heap[0]!;
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
          if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i]!, heap[m]!];
          i = m;
        }
      }
      return top;
    };
    while (heap.length) {
      const [d, u] = popH();
      if (d > dist[u]!) continue;
      for (const [v, w] of adj[u]!)
        if (d + w < dist[v]!) {
          dist[v] = d + w;
          prev[v] = u;
          pushH([d + w, v]);
        }
    }
    return { dist, prev };
  };
  // 4. Por cada parte de la red, su diámetro; se queda el más largo.
  const seen = new Uint8Array(pts.length);
  let best: { route: number[]; len: number } = { route: [], len: -1 };
  let pieces = 0;
  for (let s = 0; s < pts.length; s++) {
    if (seen[s]) continue;
    pieces++;
    const first = dijkstra(s);
    let a = s;
    first.dist.forEach((d, i) => {
      if (d !== Infinity) {
        seen[i] = 1;
        if (d > first.dist[a]!) a = i;
      }
    });
    const second = dijkstra(a);
    let b = a;
    second.dist.forEach((d, i) => {
      if (d !== Infinity && d > second.dist[b]!) b = i;
    });
    if (second.dist[b]! > best.len) {
      const route: number[] = [];
      for (let v = b; v !== -1; v = second.prev[v]!) route.push(v);
      best = { route, len: second.dist[b]! };
    }
  }
  return { route: best.route.map((i) => pts[i]!), totalM, routeM: Math.max(0, best.len), pieces };
}
