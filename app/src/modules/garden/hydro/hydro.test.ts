import { describe, expect, it } from 'vitest';
import type { GardenBed, HydroLogEntry, Planting } from '@/core/model/types';
import { doseFor, dueActions, freeSlots, rangeState, sharedRange, slotCount, slotIndex, slotPosition } from './hydro';

const setup = { system: 'torre' as const, towers: 2, levels: 3, slotsPerLevel: 4, tankLiters: 40, log: [] };
const bed = { id: 'b1', kind: 'hydro', hydro: setup } as unknown as GardenBed;

describe('hidroponía', () => {
  it('cuenta los macetines y los ubica por torre, nivel y posición', () => {
    expect(slotCount(setup)).toBe(24);
    expect(slotPosition(setup, 0)).toEqual({ tower: 0, level: 0, pos: 0 });
    expect(slotPosition(setup, 13)).toEqual({ tower: 1, level: 0, pos: 1 });
    expect(slotIndex(setup, 1, 2, 3)).toBe(23);
    for (let i = 0; i < 24; i++) {
      const p = slotPosition(setup, i);
      expect(slotIndex(setup, p.tower, p.level, p.pos)).toBe(i);
    }
  });

  it('los macetines libres no cuentan las siembras terminadas', () => {
    const ps = [
      { id: 'p1', bedId: 'b1', cells: [0, 1], status: 'growing' },
      { id: 'p2', bedId: 'b1', cells: [2], status: 'done' },
      { id: 'p3', bedId: 'otro', cells: [3], status: 'growing' },
    ] as unknown as Planting[];
    const free = freeSlots(bed, ps);
    expect(free).toHaveLength(22);
    expect(free.slice(0, 3)).toEqual([2, 3, 4]);
  });

  it('una medición dentro, por debajo o por encima del rango', () => {
    expect(rangeState(6.0, [5.5, 6.5])).toBe('ok');
    expect(rangeState(5.0, [5.5, 6.5])).toBe('low');
    expect(rangeState(7.2, [5.5, 6.5])).toBe('high');
    expect(rangeState(null, [5.5, 6.5])).toBe('unknown');
    expect(rangeState(2, [null, 1.8])).toBe('high');
  });

  it('el rango compartido es el cruce de los de cada cultivo; si no se cruzan, avisa', () => {
    expect(sharedRange([[1.2, 2.0], [1.5, 2.4]])).toEqual({ range: [1.5, 2.0], conflict: false });
    expect(sharedRange([[0.8, 1.2], [2.0, 3.5]]).conflict).toBe(true);
    expect(sharedRange([])).toEqual({ range: null, conflict: false });
  });

  it('qué toca hacer: medir y cambiar la solución según los días', () => {
    const log = [
      { id: 'a', on: '2026-11-20', kind: 'change', notes: '' },
      { id: 'b', on: '2026-11-27', kind: 'measure', notes: '' },
    ] as HydroLogEntry[];
    const every = { measureEveryDays: 3, changeEveryDays: 14 };
    expect(dueActions(log, '2026-11-29', '2026-11-01', every)).toEqual({ measure: null, change: null });
    expect(dueActions(log, '2026-11-30', '2026-11-01', every)).toEqual({ measure: 0, change: null });
    expect(dueActions(log, '2026-12-05', '2026-11-01', every)).toEqual({ measure: 5, change: 1 });
    expect(dueActions([], '2026-11-02', '2026-11-01', every)).toEqual({ measure: null, change: null });
  });

  it('la dosis del concentrado según los litros del tanque', () => {
    expect(doseFor(40, 5)).toBe(200);
    expect(doseFor(12.5, 2)).toBe(25);
    expect(doseFor(0, 5)).toBe(0);
  });
});
