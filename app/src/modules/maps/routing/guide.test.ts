import { describe, expect, it } from 'vitest';
import { parseRouteGraph, snapToGraph } from './graph';
import { encode } from './testGraph';
import { findRoute } from './search';
import { kindOf, laneHint, maxAt, pickLanes, roundForSpeech, sameRoad, stageFor, stagesFrom, stepsOf } from './guide';

// Hacia el este por Rivadavia (0→1→2, ~900 m cada una) y al norte por Acoyte (2→3).
const nodes: [number, number][] = [[-34.6, -58.42], [-34.6, -58.41], [-34.6, -58.4], [-34.59, -58.4]];
const edges = [
  { a: 0, b: 1, speed: 40, name: 'Av. Rivadavia', max: 60 },
  { a: 1, b: 2, speed: 40, name: 'Av. Rivadavia', max: 40 },
  { a: 2, b: 3, speed: 30, name: 'Acoyte' },
];
// Un radar sobre Rivadavia y otro a 60 m, en la mano de una calle paralela (no cuenta).
const g = parseRouteGraph(encode(nodes, edges, [], { cams: [[-34.6, -58.405, 40], [-34.6005, -58.415, 60]] }));
const snap = (v: number) => snapToGraph(g, nodes[v]![0], nodes[v]![1])!;

describe('guiado en auto', () => {
  const r = findRoute(g, snap(0), snap(3))!;

  it('anota cada tramo con calle, máxima y giro, y los radares sobre la ruta', () => {
    expect(r.legs.map((l) => [l.name, l.max, l.turn])).toEqual([
      ['Av. Rivadavia', 60, 0],
      ['Av. Rivadavia', 40, 0],
      ['Acoyte', 0, -90],
    ]);
    expect(r.legs[2]!.at).toBeGreaterThan(1800);
    expect(r.cams).toHaveLength(1);
    expect(r.cams[0]!.speed).toBe(40);
    expect(r.cams[0]!.at).toBeCloseTo(r.legs[1]!.at + (r.legs[2]!.at - r.legs[1]!.at) / 2, -1);
  });

  it('en una avenida doble mano no toma el radar de la otra mano (ni el suelto al costado de ella)', () => {
    // Dos manos de una sola dirección a 15 m: se va por la de arriba, de oeste a este.
    const n: [number, number][] = [[-34.6, -58.42], [-34.6, -58.41], [-34.60013, -58.41], [-34.60013, -58.42]];
    const e = [{ a: 0, b: 1, speed: 40, oneway: true, name: 'Este' }, { a: 2, b: 3, speed: 40, oneway: true, name: 'Oeste' }];
    // Suelto a 4 m de la mano propia (va), sobre la otra mano (no va) y suelto a 4 m de la otra (no va).
    const h = parseRouteGraph(encode(n, e, [], { cams: [[-34.59996, -58.418, 40], [-34.60013, -58.416, 50], [-34.60009, -58.414, 60]] }));
    const q = findRoute(h, snapToGraph(h, n[0]![0], n[0]![1])!, snapToGraph(h, n[1]![0], n[1]![1])!)!;
    expect(q.cams.map((c) => c.speed)).toEqual([40]);
  });

  it('una maniobra donde cambia la calle, del lado correcto', () => {
    expect(stepsOf(r.legs)).toEqual([{ at: r.legs[2]!.at, kind: 'left', name: 'Acoyte' }]);
    expect(stepsOf([{ at: 0, name: 'A', max: 0, turn: 0 }, { at: 50, name: '', max: 0, turn: 10 }, { at: 90, name: '', max: 0, turn: 95 }, { at: 140, name: 'A', max: 0, turn: 0 }])).toEqual([
      { at: 90, kind: 'right', name: '' },
      { at: 140, kind: 'straight', name: 'A' },
    ]);
    expect(['straight', 'slightRight', 'right', 'sharpLeft', 'uturn']).toEqual([5, 30, 90, -150, 178].map(kindOf));
  });

  it('no repite «seguí por» cuando cambia solo la forma de escribir el camino', () => {
    expect(sameRoad('RN8;RN93', 'Autopista Ruta Nacional 8')).toBe(true);
    expect(sameRoad('Ruta Nacional 7', 'Ruta Nacional 7 Libertador General San Martín')).toBe(true);
    expect(sameRoad('Avenida J. J. Urquiza', 'Avenida Justo José de Urquiza')).toBe(true);
    expect(sameRoad('Ruta Nacional 7', 'Ruta Nacional 8')).toBe(false);
    expect(sameRoad('Acceso Norte', 'Acceso Norte Ramal Pilar')).toBe(false);
    const L = (at: number, name: string, turn = 0) => ({ at, name, max: 0, turn });
    // RN 7 con dos nombres, un pueblo de 100 m que vuelve a la ruta y un desvío de verdad.
    expect(stepsOf([L(0, 'Ruta Nacional 7'), L(1000, 'Ruta Nacional 7 Libertador'), L(2000, 'RN7'), L(3000, 'Pedro Molina'), L(3100, 'Ruta Nacional 7'), L(5000, 'Ruta Provincial 60', 80)])).toEqual([
      { at: 5000, kind: 'right', name: 'Ruta Provincial 60' },
    ]);
  });

  it('cuándo se dice y qué máxima rige', () => {
    expect([700, 500, 100, 20].map(stageFor)).toEqual([null, 'far', 'near', 'now']);
    expect(stagesFrom('near')).toEqual(['near', 'far']);
    expect([0, 1000, 2500].map((a) => maxAt(r.legs, a))).toEqual([60, 40, 0]);
    expect([4, 123, 480, 1234].map(roundForSpeech)).toEqual([10, 120, 500, 1200]);
  });

  // Panamericana hacia el norte (0→1) que se abre en Panamericana (1→2, a la izquierda) y Ramal Pilar (1→3, a la derecha); antes del
  // cruce, una bajada sin nombre (4→5, con cartel) que lleva a la Au La Plata (5→6). Los carriles de 0→1: dos derecho, dos a la derecha.
  const fork = parseRouteGraph(encode(
    [[-34.6, -58.5], [-34.58, -58.5], [-34.57, -58.503], [-34.57, -58.497], [-34.59, -58.5], [-34.585, -58.4985], [-34.578, -58.497]],
    [
      { a: 0, b: 4, speed: 90, cls: 0, oneway: true, name: 'Panamericana' },
      { a: 4, b: 1, speed: 90, cls: 0, oneway: true, name: 'Panamericana' },
      { a: 1, b: 2, speed: 90, cls: 0, oneway: true, name: 'Panamericana' },
      { a: 1, b: 3, speed: 90, cls: 0, oneway: true, name: 'Ramal Pilar' },
      { a: 4, b: 5, speed: 60, cls: 0, oneway: true, link: true },
      { a: 5, b: 6, speed: 90, cls: 0, oneway: true, name: 'Autopista Buenos Aires - La Plata' },
    ],
    [],
    { cams: [], lanes: [[2, 'none|none|slight_right|slight_right', '', ''], [8, '', '', 'La Plata']] },
  ));
  const fsnap = (v: number) => snapToGraph(fork, [-34.6, -34.58, -34.57, -34.57, -34.59, -34.585, -34.578][v]!, [-58.5, -58.5, -58.503, -58.497, -58.5, -58.4985, -58.497][v]!)!;
  const route = (to: number) => stepsOf(findRoute(fork, fsnap(0), fsnap(to))!.legs);

  it('bifurcación de dos caminos: «mantenete» a un lado, con los carriles que sirven', () => {
    const left = route(2), right = route(3);
    expect(left.map((s) => [s.kind, s.name])).toEqual([['keepLeft', 'Panamericana']]);
    expect(left[0]!.lanes!.map((l) => l.good)).toEqual([true, true, false, false]);
    expect(right.map((s) => [s.kind, s.name])).toEqual([['keepRight', 'Ramal Pilar']]);
    expect(right[0]!.lanes!.map((l) => l.good)).toEqual([false, false, true, true]);
    expect(laneHint(right[0]!.lanes!)).toEqual({ where: 'right', count: 2 });
  });

  it('bajada sin nombre: se avisa en la bifurcación con el cartel y no se repite al llegar; pasar de largo no se avisa', () => {
    expect(route(6).map((s) => [s.kind, s.name])).toEqual([['keepRight', 'La Plata']]);
    expect(route(2).length).toBe(1);
  });

  it('carriles por destino («Paseo del Bajo|La Plata|La Plata») antes que por flecha', () => {
    const l = pickLanes({ turn: 'none|none|none', dest: 'Paseo del Bajo|La Plata|La Plata', sign: '' }, 'straight', ['Autopista Buenos Aires - La Plata']);
    expect(l!.map((x) => x.good)).toEqual([false, true, true]);
    expect(pickLanes({ turn: 'through|through', dest: '', sign: '' }, 'straight', [])).toBeUndefined();
  });

  it('rotonda: un solo paso con la salida y la calle de después', () => {
    // Rotonda de mano contraria al reloj (S→E→N→O) con una calle en cada punto; se entra por el sur y se sale por el oeste.
    const c = [-34.6, -58.4], d = 0.001;
    const nodes: [number, number][] = [[c[0]! - d, c[1]!], [c[0]!, c[1]! + d], [c[0]! + d, c[1]!], [c[0]!, c[1]! - d], [c[0]! - 3 * d, c[1]!], [c[0]!, c[1]! + 3 * d], [c[0]! + 3 * d, c[1]!], [c[0]!, c[1]! - 3 * d]];
    const ring = [0, 1, 2, 3].map((i) => ({ a: i, b: (i + 1) % 4, speed: 20, oneway: true, round: true }));
    const spokes = ['Sur', 'Este', 'Norte', 'Oeste'].map((name, i) => ({ a: i + 4, b: i, speed: 30, name }));
    const rg = parseRouteGraph(encode(nodes, [...ring, ...spokes], [], { cams: [] }));
    const steps = stepsOf(findRoute(rg, snapToGraph(rg, ...nodes[4]!)!, snapToGraph(rg, ...nodes[7]!)!)!.legs);
    expect(steps).toEqual([{ at: expect.any(Number), kind: 'roundabout', exit: 3, name: 'Oeste' }]);
  });
});
