import { describe, expect, it } from 'vitest';
import { edgeName, mergeRouteGraphs, parseRouteGraph, roadSpeeds, segLen, snapToGraph, type RouteGraph } from './graph';
import { encode, type TEdge } from './testGraph';
import { findRoute, findRoutes, routeBearing, spliceRoute, type CarRoute } from './search';
import { zonePenalty, type Ring } from './avoid';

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

  it('versión 2: nombres, máximas y radares; la 1 sigue andando sin ellos', () => {
    const nodes: [number, number][] = [[-34.6, -58.4], [-34.6, -58.39], [-34.59, -58.39]];
    const edges = [{ a: 0, b: 1, speed: 30, name: 'Av. Rivadavia', max: 60 }, { a: 1, b: 2, speed: 30, name: 'Av. Rivadavia' }, { a: 2, b: 0, speed: 20 }];
    const g = parseRouteGraph(encode(nodes, edges, [], { cams: [[-34.6, -58.395, 60]] }));
    expect([0, 1, 2].map((e) => edgeName(g, e))).toEqual(['Av. Rivadavia', 'Av. Rivadavia', '']);
    expect(g.names).toEqual(['Av. Rivadavia']);
    expect([...g.maxSpeed!]).toEqual([60, 0, 0]);
    expect([g.camLat[0], g.camLon[0], g.camSpeed[0]]).toEqual([-34_600_000, -58_395_000, 60]);
    const v1 = parseRouteGraph(encode(nodes, edges));
    expect(edgeName(v1, 0)).toBe('');
    expect(v1.maxSpeed).toBeNull();
    expect(v1.camLat.length).toBe(0);
    const ok = encode(nodes, edges, [], { cams: [] });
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

describe('rutas alternativas', () => {
  it('dos caminos parecidos dan una alternativa distinta; la mejor va primero', () => {
    // Un rectángulo: por arriba o por abajo, casi lo mismo; el medio cortado.
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.599, -58.4], [-34.599, -58.39], [-34.6, -58.39], [-34.601, -58.4], [-34.601, -58.39]], [
      { a: 0, b: 1, speed: 30 }, { a: 1, b: 2, speed: 30 }, { a: 2, b: 3, speed: 30 },
      { a: 0, b: 4, speed: 30 }, { a: 4, b: 5, speed: 28 }, { a: 5, b: 3, speed: 30 },
    ]));
    const rs = findRoutes(g, at(g, 0), at(g, 3));
    expect(rs).toHaveLength(2);
    expect(rs[0]!.seconds).toBeLessThanOrEqual(rs[1]!.seconds);
    expect(new Set(rs[0]!.edges)).not.toEqual(new Set(rs[1]!.edges));
  });

  it('sin otro camino razonable, sola la mejor', () => {
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.6, -58.39], [-34.59, -58.4], [-34.59, -58.39]], [
      { a: 0, b: 1, speed: 30 }, { a: 0, b: 2, speed: 30 }, { a: 2, b: 3, speed: 30 }, { a: 3, b: 1, speed: 30 },
    ]));
    expect(findRoutes(g, at(g, 0), at(g, 1))).toHaveLength(1);
  });
});

describe('combinar tramos de dos rutas', () => {
  // Grilla de 4×4: la ruta A va por la fila de arriba (0-1-2-3); la B se desvía por abajo dos veces (0-4-5-1-2-6-7-3).
  const { nodes, edges } = grid(4);
  const id = (a: number, b: number) => edges.findIndex((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
  const mid = (g: RouteGraph, a: number, b: number): [number, number] => [(g.lat[a]! + g.lat[b]!) / 2e6, (g.lon[a]! + g.lon[b]!) / 2e6];
  /** La ruta que pasa por esos nodos: todo lo demás cuesta 100 veces más. */
  const via = (g: RouteGraph, path: number[]) => {
    const pen = new Float32Array(g.e).fill(100);
    for (let i = 1; i < path.length; i++) pen[id(path[i - 1]!, path[i]!)] = 1;
    return findRoute(g, at(g, path[0]!), at(g, path.at(-1)!), { penalty: pen })!;
  };

  it('pasa por el tramo tocado siguiendo las dos rutas', () => {
    const g = parseRouteGraph(encode(nodes, edges));
    const a = via(g, [0, 1, 2, 3]), b = via(g, [0, 4, 5, 1, 2, 6, 7, 3]);
    const first = spliceRoute(g, a, b, mid(g, 4, 5)) as CarRoute;
    // (La partida cae en el extremo de una calle: puede sumar un tramo de 0 m; por eso se compara el largo y las calles que importan.)
    expect(first.meters).toBeCloseTo(via(g, [0, 4, 5, 1, 2, 3]).meters, 3);
    expect(first.edges).toEqual(expect.arrayContaining([id(4, 5), id(5, 1), id(2, 3)]));
    expect(first.points[0]).toEqual(a.points[0]);
    expect(first.points.at(-1)).toEqual(a.points.at(-1));
    const second = spliceRoute(g, first, b, mid(g, 6, 7)) as CarRoute;
    expect(second.edges).toContain(id(6, 7));
    // Un tramo que ya es de A no cambia nada.
    expect(spliceRoute(g, a, b, mid(g, 1, 2))).toBe('shared');
  });

  it('une las rutas por otra calle si no comparten un nodo (la bajada de un distribuidor)', () => {
    // A va derecho al este (0-1-2-3); B da una vuelta por el sur (0-4-5-6-3) y pasa a 111 m de 1, unida por una bajada corta (1-5).
    const g = parseRouteGraph(encode([[-34.6, -58.4], [-34.6, -58.39], [-34.6, -58.38], [-34.6, -58.37], [-34.63, -58.4], [-34.601, -58.39], [-34.601, -58.38]], [
      { a: 0, b: 1, speed: 30 }, { a: 1, b: 2, speed: 30 }, { a: 2, b: 3, speed: 30 },
      { a: 0, b: 4, speed: 30 }, { a: 4, b: 5, speed: 30 }, { a: 5, b: 6, speed: 30 }, { a: 6, b: 3, speed: 30 }, { a: 1, b: 5, speed: 30 },
    ]));
    const a = findRoute(g, at(g, 0), at(g, 3))!;
    const pen = new Float32Array(g.e).fill(1);
    for (const e of [0, 1, 2, 7]) pen[e] = 100;
    const b = findRoute(g, at(g, 0), at(g, 3), { penalty: pen })!;
    expect(b.edges).toEqual(expect.arrayContaining([3, 4, 5, 6]));
    // Tocando B entre 5 y 6: sale por A, baja por 1-5 y sigue por B, sin la vuelta larga por el sur.
    const r = spliceRoute(g, a, b, [-34.601, -58.385]) as CarRoute;
    expect(r.edges).toEqual(expect.arrayContaining([0, 7, 5, 6]));
    // (El 0-4 puede aparecer con 0 m: la partida cae en el extremo de esa calle.)
    expect(r.meters).toBeLessThan(b.meters / 2);
  });

  it('respeta un giro prohibido al unirlas', () => {
    const free = parseRouteGraph(encode(nodes, edges));
    const a = via(free, [0, 1, 2, 3]), b = via(free, [0, 4, 5, 1, 2, 3]);
    // El mismo grafo con el giro de 5-1 a 1-2 prohibido: no puede volver a A por ahí.
    const banned = parseRouteGraph(encode(nodes, edges, [{ from: id(5, 1), via: 1, to: id(1, 2), kind: 0 }]));
    const r = spliceRoute(banned, a, b, mid(banned, 4, 5)) as CarRoute;
    expect(r.edges).toContain(id(4, 5));
    const i = r.edges.indexOf(id(5, 1));
    expect(i < 0 || r.edges[i + 1] !== id(1, 2)).toBe(true);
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

describe('viajes entre zonas', () => {
  // Zona oeste (0→1) y zona este (1→2) comparten el cruce 1; la red del país repite 0→1 y llega a 3, fuera de las dos.
  const P: [number, number][] = [[-34.6, -58.42], [-34.6, -58.41], [-34.6, -58.4], [-34.6, -58.39]];
  const west = parseRouteGraph(encode([P[0]!, P[1]!], [{ a: 0, b: 1, speed: 30, name: 'Oeste' }], [], { cams: [] }));
  // Semáforos en el este: uno sobre la calle y dos que no van: a 6 m (la otra mano o la calle que cruza) y a 50 m, en una paralela.
  const east = parseRouteGraph(encode([P[1]!, P[2]!], [{ a: 0, b: 1, speed: 30, name: 'Este' }], [], { cams: [[-34.6, -58.405, 60]], lights: [[-34.6, -58.403], [-34.60005, -58.403], [-34.6005, -58.402]] }));
  const red = parseRouteGraph(encode([P[0]!, P[1]!, P[2]!, P[3]!], [{ a: 0, b: 1, speed: 80, name: 'Ruta 7' }, { a: 1, b: 2, speed: 80, name: 'Ruta 7' }, { a: 2, b: 3, speed: 80, name: 'Ruta 7' }], [], { cams: [] }));

  it('une las zonas por el cruce común y de la red toma solo lo que queda afuera', () => {
    const g = mergeRouteGraphs([{ g: red, base: true }, { g: west }, { g: east }]);
    expect([g.n, g.e]).toEqual([4, 3]);
    expect([0, 1, 2].map((e) => edgeName(g, e))).toEqual(['Oeste', 'Este', 'Ruta 7']);
    expect(g.camLat.length).toBe(1);
    const snap = (p: [number, number]) => snapToGraph(g, p[0], p[1])!;
    const r = findRoute(g, snap(P[0]!), snap(P[3]!))!;
    expect(r.meters).toBeGreaterThan(2700);
    expect(r.legs.map((l) => l.name)).toEqual(['Oeste', 'Este', 'Ruta 7']);
    expect(r.cams).toHaveLength(1);
    expect(g.lightLat.length).toBe(3);
    expect(r.lights).toHaveLength(1);
    expect(r.lights[0]!.at).toBeCloseTo(1558, -1);
    expect(r.lights[0]!.lon).toBeCloseTo(-58.403, 5); // 0,017° de longitud a 34,6° S
  });

  it('la misma calle de borde en dos zonas entra una vez', () => {
    const g = mergeRouteGraphs([{ g: west }, { g: west }]);
    expect([g.n, g.e]).toEqual([2, 1]);
  });
});

describe('velocidad en ruta', () => {
  it('sube primarias y autopistas fuera de la ciudad, nunca baja', () => {
    // primaria corta sin máxima, primaria larga sin máxima, primaria con 110, residencial larga, autopista con máxima urbana de 60
    const len = Uint32Array.from([5_000, 30_000, 5_000, 30_000, 30_000]);
    const flags = Uint8Array.from([2, 2, 2, 6, 0]);
    const speed = Uint8Array.from([45, 45, 45, 22, 60]);
    roadSpeeds(len, flags, speed, Uint8Array.from([0, 0, 110, 0, 60]));
    expect([...speed]).toEqual([45, 80, 99, 22, 60]);
  });
});

describe('búsqueda por jerarquía de calles', () => {
  // A ─ P ─ Q ─ C en línea recta (~12 km, calles comunes; P y Q a más de 3 km de las puntas) y A ─ X ─ C por arriba, una avenida más lenta.
  // Con autopistas S ─ A y C ─ B en las puntas.
  const nodes: [number, number][] = [[-34.6, -58.5], [-34.6, -58.452], [-34.6, -58.418], [-34.6, -58.37], [-34.57, -58.435], [-34.6, -58.55], [-34.6, -58.32]];
  const line: TEdge[] = [{ a: 0, b: 1, speed: 60 }, { a: 1, b: 2, speed: 60 }, { a: 2, b: 3, speed: 60 }];
  const avenue: TEdge[] = [{ a: 0, b: 4, speed: 30, cls: 4 }, { a: 4, b: 3, speed: 30, cls: 4 }];
  const motorways: TEdge[] = [{ a: 5, b: 0, speed: 100, cls: 0 }, { a: 3, b: 6, speed: 100, cls: 0 }];
  const g = parseRouteGraph(encode(nodes, [...line, ...avenue, ...motorways]));
  // La línea pasa cerca de un barrio (penalidad apenas mayor que 1, para que no cambie el tiempo).
  const pen = new Float32Array(g.e).fill(1);
  pen[0] = pen[1] = pen[2] = 1.0001;

  it('las calles comunes solo cerca de las puntas, o de un barrio fuera de la autopista', () => {
    expect(route(g, 0, 3)!.edges).toContain(1);
    expect(route(g, 0, 3, { hierarchy: true })!.edges).not.toContain(1);
    expect(route(g, 0, 3, { hierarchy: true, penalty: pen })!.edges).toContain(1);
    // Entre dos autopistas, el barrio no habilita las calles comunes: va por la avenida.
    expect(route(g, 5, 6, { penalty: pen })!.edges).toContain(1);
    expect(route(g, 5, 6, { hierarchy: true, penalty: pen })!.edges).not.toContain(1);
    // Sin avenida no hay ruta por jerarquía (el worker vuelve a buscar con todas).
    expect(route(parseRouteGraph(encode(nodes, line)), 0, 3, { hierarchy: true })).toBeNull();
  });
});

describe('routeBearing', () => {
  // Una L: 200 m al norte y después al este.
  const line: [number, number][] = [[-34.6, -58.4], [-34.6 + 200 / 111_320, -58.4], [-34.6 + 200 / 111_320, -58.4 + 200 / 91_700]];
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + segLen(line[i - 1]!, line[i]!));

  it('mira hacia donde sigue la calle aunque el GPS esté corrido a un costado', () => {
    const b = routeBearing(line, cum, [-34.6 + 50 / 111_320, -58.4 + 10 / 91_700], 30)!;
    expect(Math.min(b, 360 - b)).toBeLessThan(2);
  });
  it('cerca de la esquina ya mira hacia la calle siguiente', () => {
    const b = routeBearing(line, cum, [-34.6 + 190 / 111_320, -58.4], 30, 40)!;
    expect(b).toBeGreaterThan(45);
    expect(b).toBeLessThan(91);
  });
  it('lejos de la ruta no da rumbo', () => {
    expect(routeBearing(line, cum, [-34.6, -58.4 + 100 / 91_700], 30)).toBeNull();
  });
});
