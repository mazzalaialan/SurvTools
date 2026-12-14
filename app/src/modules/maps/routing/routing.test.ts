import { describe, expect, it } from 'vitest';
import { ONEWAY, parseRouteGraph, segLen, snapToGraph, type RouteGraph } from './graph';
import { findRoute } from './search';
import { zonePenalty, type Ring } from './avoid';

interface TEdge {
  a: number;
  b: number;
  speed: number;
  oneway?: boolean;
  mid?: [number, number][];
  /** Clase (0 autopista); 6 (residencial) si falta. */
  cls?: number;
}

/** Arma el binario como tools/route-graph/build.mjs (formato VKRG v1). */
function encode(nodes: [number, number][], edges: TEdge[], turns: { from: number; via: number; to: number; kind: number }[] = []): ArrayBuffer {
  const N = nodes.length, E = edges.length, R = turns.length;
  const mids = edges.flatMap((e) => e.mid ?? []);
  const S = mids.length;
  const bytes = 24 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R) + 2 * E + R;
  const buf = new ArrayBuffer(bytes);
  new Uint8Array(buf, 0, 4).set([...'VKRG'].map((c) => c.charCodeAt(0)));
  new Uint32Array(buf, 4, 5).set([1, N, E, S, R]);
  let off = 24;
  const put = <T extends Int32Array | Uint32Array | Uint8Array>(C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }, vals: number[]) => {
    new C(buf, off, vals.length).set(vals);
    off += vals.length * C.BYTES_PER_ELEMENT;
  };
  const deg = (x: number) => Math.round(x * 1e6);
  put(Int32Array, nodes.map((n) => deg(n[0])));
  put(Int32Array, nodes.map((n) => deg(n[1])));
  put(Uint32Array, edges.map((e) => e.a));
  put(Uint32Array, edges.map((e) => e.b));
  put(Uint32Array, edges.map((e) => {
    const pts = [nodes[e.a]!, ...(e.mid ?? []), nodes[e.b]!];
    return Math.round(pts.slice(1).reduce((s, p, i) => s + segLen(pts[i]!, p), 0) * 10);
  }));
  let k = 0;
  put(Uint32Array, [...edges.map((e) => ((k += e.mid?.length ?? 0), k - (e.mid?.length ?? 0))), S]);
  put(Int32Array, mids.map((p) => deg(p[0])));
  put(Int32Array, mids.map((p) => deg(p[1])));
  put(Uint32Array, turns.map((t) => t.from));
  put(Uint32Array, turns.map((t) => t.via));
  put(Uint32Array, turns.map((t) => t.to));
  put(Uint8Array, edges.map((e) => e.speed));
  put(Uint8Array, edges.map((e) => (e.oneway ? ONEWAY : 0) | (e.cls ?? 6)));
  put(Uint8Array, turns.map((t) => t.kind));
  return buf;
}

const STEP = 0.001; // ~111 m de latitud
/** Grilla de n×n nodos (índice fila*n+col), con calles horizontales y verticales. */
function grid(n: number, edgeOf: (a: number, b: number, i: number) => Partial<TEdge> = () => ({})) {
  const nodes: [number, number][] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) nodes.push([-34.6 + r * STEP, -58.4 + c * STEP]);
  const edges: TEdge[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const v = r * n + c;
      if (c + 1 < n) edges.push({ a: v, b: v + 1, speed: 30, ...edgeOf(v, v + 1, edges.length) });
      if (r + 1 < n) edges.push({ a: v, b: v + n, speed: 30, ...edgeOf(v, v + n, edges.length) });
    }
  return { nodes, edges };
}

const at = (g: RouteGraph, v: number) => snapToGraph(g, g.lat[v]! / 1e6, g.lon[v]! / 1e6)!;
const route = (g: RouteGraph, a: number, b: number, opts = {}) => findRoute(g, at(g, a), at(g, b), opts);

describe('grafo de rutas en auto', () => {
  it('rechaza lo que no es un grafo o está cortado', () => {
    expect(() => parseRouteGraph(new ArrayBuffer(30))).toThrow('no es un grafo');
    const ok = encode([[0, 0], [0, 0.001]], [{ a: 0, b: 1, speed: 30 }]);
    expect(() => parseRouteGraph(ok.slice(0, ok.byteLength - 1))).toThrow('cortado');
  });

  it('ajusta el punto a la calle, no al nodo más cercano, y nada más lejos que el máximo', () => {
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.6, -58.39]], [{ a: 0, b: 1, speed: 30, mid: [[-34.601, -58.395]] }]));
    const s = snapToGraph(g, -34.6015, -58.395)!;
    expect(s.seg).toBe(0);
    expect(s.distM).toBeLessThan(60);
    expect(s.t).toBeGreaterThan(0.45);
    expect(s.t).toBeLessThan(0.55);
    expect(snapToGraph(g, -34.7, -58.395, 1000)).toBeNull();
  });

  it('prefiere una calle común a una autopista un poco más cerca', () => {
    // Autopista en -34.600 y calle en -34.602; el punto a 55 m de la autopista y a 167 m de la calle.
    const nodes: [number, number][] = [[-34.6, -58.4], [-34.6, -58.39], [-34.602, -58.4], [-34.602, -58.39]];
    const g = parseRouteGraph(encode(nodes, [{ a: 0, b: 1, speed: 90, oneway: true, cls: 0 }, { a: 2, b: 3, speed: 30 }]));
    expect(snapToGraph(g, -34.6005, -58.395)!.e).toBe(1);
    expect(snapToGraph(g, -34.60005, -58.395)!.e).toBe(0); // sobre la autopista, la autopista
  });
});

describe('ruta más rápida', () => {
  it('va por la avenida aunque sea más larga', () => {
    // 0 —(calle lenta, recta)— 1; 0 — 2 — 1 por una avenida que da un rodeo.
    const nodes: [number, number][] = [[-34.6, -58.4], [-34.6, -58.39], [-34.603, -58.395]];
    const g = parseRouteGraph(encode(nodes, [{ a: 0, b: 1, speed: 10 }, { a: 0, b: 2, speed: 60 }, { a: 2, b: 1, speed: 60 }]));
    const r = route(g, 0, 1)!;
    expect(r.points.some(([la]) => la < -34.602)).toBe(true);
    expect(r.meters).toBeGreaterThan(segLen(nodes[0]!, nodes[1]!));
  });

  it('respeta la mano única y los giros prohibidos u obligatorios', () => {
    // Grilla de 3×3; la calle de 0 a 1 es de mano única hacia 0.
    const { nodes, edges } = grid(3, (a, b) => (a === 0 && b === 1 ? { a: 1, b: 0, oneway: true } : {}));
    const g = parseRouteGraph(encode(nodes, edges));
    expect(route(g, 1, 0)!.meters).toBeLessThan(120);
    expect(route(g, 0, 1)!.meters).toBeGreaterThan(300); // da la vuelta a la manzana
    // Prohibido doblar en 4 (el centro) de la arista 3→4 a la 4→5: se llega por otro lado.
    const e34 = edges.findIndex((e) => e.a === 3 && e.b === 4), e45 = edges.findIndex((e) => e.a === 4 && e.b === 5);
    const free = parseRouteGraph(encode(nodes, edges));
    const banned = parseRouteGraph(encode(nodes, edges, [{ from: e34, via: 4, to: e45, kind: 0 }]));
    expect(route(free, 3, 5)!.meters).toBeLessThan(250);
    expect(route(banned, 3, 5)!.meters).toBeGreaterThan(300);
    // Obligatorio: de 3→4 solo se puede seguir hacia 7 (abajo); para ir a 5 hay que dar otra vuelta.
    const e47 = edges.findIndex((e) => e.a === 4 && e.b === 7);
    const only = parseRouteGraph(encode(nodes, edges, [{ from: e34, via: 4, to: e47, kind: 1 }]));
    expect(route(only, 3, 5)!.meters).toBeGreaterThan(300);
  });

  it('sin vuelta en U a mitad de cuadra, salvo en una calle sin salida', () => {
    // Calle sin salida 0—1—2 (2 es el fondo): ir del medio de 0-1 hacia 0 y volver a 2 se puede (pega la vuelta en 2 o arranca hacia 1).
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.6, -58.399], [-34.6, -58.398]], [{ a: 0, b: 1, speed: 30 }, { a: 1, b: 2, speed: 30 }]));
    expect(route(g, 0, 2)).not.toBeNull();
    expect(route(g, 2, 0)).not.toBeNull();
  });

  it('la misma cuadra: de un punto a otro sin pasar por un nodo', () => {
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.6, -58.39]], [{ a: 0, b: 1, speed: 36 }]));
    const r = findRoute(g, snapToGraph(g, -34.6, -58.398)!, snapToGraph(g, -34.6, -58.392)!)!;
    expect(r.meters).toBeGreaterThan(540);
    expect(r.meters).toBeLessThan(560);
    expect(r.seconds).toBeCloseTo(r.meters / 10, 1);
    expect(r.points[0]![1]).toBeCloseTo(-58.398, 6);
    expect(r.points.at(-1)![1]).toBeCloseTo(-58.392, 6);
  });

  it('bidireccional da lo mismo que A* de un solo lado (grilla al azar con manos, velocidades y giros)', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const n = 14;
    const { nodes, edges } = grid(n, (a, b) => {
      const ow = rnd() < 0.3;
      const flip = rnd() < 0.5;
      return { speed: [15, 25, 40, 60][Math.floor(rnd() * 4)]!, oneway: ow, ...(ow && flip ? { a: b, b: a } : {}) };
    });
    const turns = [];
    for (let i = 0; i < 40; i++) {
      const v = Math.floor(rnd() * nodes.length);
      const inc = edges.map((e, k) => (e.a === v || e.b === v ? k : -1)).filter((k) => k >= 0);
      if (inc.length >= 2) turns.push({ from: inc[0]!, via: v, to: inc[1]!, kind: rnd() < 0.2 ? 1 : 0 });
    }
    const g = parseRouteGraph(encode(nodes, edges, turns));
    let compared = 0;
    for (let i = 0; i < 80; i++) {
      const s = snapToGraph(g, -34.6 + rnd() * (n - 1) * STEP, -58.4 + rnd() * (n - 1) * STEP)!;
      const t = snapToGraph(g, -34.6 + rnd() * (n - 1) * STEP, -58.4 + rnd() * (n - 1) * STEP)!;
      const bi = findRoute(g, s, t), uni = findRoute(g, s, t, { bidirectional: false });
      expect(bi === null).toBe(uni === null);
      if (!bi || !uni) continue;
      expect(bi.seconds).toBeCloseTo(uni.seconds, 6);
      compared++;
    }
    expect(compared).toBeGreaterThan(60);
  });
});

describe('esquivar zonas', () => {
  // Grilla de 5×5; la zona es una manzana chica pegada al camino recto de 10 a 14 (fila del medio).
  const { nodes, edges } = grid(5);
  const g = parseRouteGraph(encode(nodes, edges));
  const zone: Ring = [[-58.398, -34.5985], [-58.397, -34.5985], [-58.397, -34.5982], [-58.398, -34.5982], [-58.398, -34.5985]];

  it('da un rodeo para pasar lejos y avisa si no puede', () => {
    const plain = route(g, 10, 14)!;
    const pen = zonePenalty(g, [zone], 50);
    const avoided = route(g, 10, 14, { penalty: pen })!;
    expect(plain.meters).toBeLessThan(450);
    expect(avoided.meters).toBeGreaterThan(plain.meters + 150);
    expect(avoided.penalizedMeters).toBe(0);
    // Con un margen enorme no hay camino sin pasar cerca: sale igual, con los metros penalizados.
    const all = route(g, 10, 14, { penalty: zonePenalty(g, [zone], 5000) })!;
    expect(all.meters).toBeLessThan(450);
    expect(all.penalizedMeters).toBeGreaterThan(0);
  });

  it('las autopistas y autovías no se penalizan aunque pasen al lado', () => {
    const hw = grid(5, () => ({ cls: 0 }));
    const gh = parseRouteGraph(encode(hw.nodes, hw.edges));
    expect([...zonePenalty(gh, [zone], 50)].every((x) => x === 1)).toBe(true);
  });

  it('el margen cuenta: lejos de la zona no se penaliza', () => {
    const pen = zonePenalty(g, [zone], 50);
    const e04 = edges.findIndex((e) => e.a === 0 && e.b === 1);
    expect(pen[e04]).toBe(1);
    expect([...pen].filter((x) => x > 1).length).toBeGreaterThan(0);
  });
});
