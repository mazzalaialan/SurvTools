import { describe, expect, it } from 'vitest';
import { parseRouteGraph, snapToGraph } from './graph';
import { encode } from './testGraph';
import { findRoute } from './search';
import { kindOf, maxAt, roundForSpeech, sameRoad, stageFor, stagesFrom, stepsOf } from './guide';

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
});
