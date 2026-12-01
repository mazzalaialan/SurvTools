import { describe, expect, it } from 'vitest';
import type { GardenBed, HydroLogEntry, Planting } from '@/core/model/types';
import { cycleStage, doseFor, dueActions, feedPerDay, freeSlots, rangeState, rankSystems, sharedRange, slotCount, slotIndex, slotPosition, staggeredPlan, waterWeatherRisk } from './hydro';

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

  it('asistente: descarta lo que no se puede (sin luz, sin espacio, adentro, sin peces) y ordena por costo, dificultad y corte de luz', () => {
    const systems = [
      { id: 'kratky', needsPower: false, minAreaM2: 0.2, cost: 'bajo', skill: 'facil', indoor: true },
      { id: 'nft', needsPower: true, minAreaM2: 1, cost: 'medio', skill: 'media', indoor: true },
      { id: 'acuaponia', needsPower: true, minAreaM2: 4, cost: 'alto', skill: 'dificil', indoor: false },
      { id: 'sustrato', needsPower: false, minAreaM2: 1, cost: 'bajo', skill: 'facil', indoor: false },
    ] as const;
    const base = { areaM2: 2, indoor: false, power: true, budget: 'medio', skill: 'media', fish: false } as const;
    expect(rankSystems([...systems], { ...base, power: false }).map((r) => r.system.id)).toEqual(['kratky', 'sustrato']);
    expect(rankSystems([...systems], { ...base, indoor: true }).map((r) => r.system.id)).toEqual(['kratky', 'nft']);
    expect(rankSystems([...systems], { ...base, areaM2: 10, fish: true }).some((r) => r.system.id === 'acuaponia')).toBe(true);
    const aqua = rankSystems([...systems], { ...base, areaM2: 10, fish: true }).find((r) => r.system.id === 'acuaponia')!;
    expect(aqua.reasons).toEqual(expect.arrayContaining(['pricier', 'harder', 'aqua']));
  });

  it('siembra escalonada: tandas a la vez, macetines que hacen falta y fechas', () => {
    const p = staggeredPlan({ today: '2026-12-01', daysToHarvest: 45, everyDays: 14, batch: 4, free: 20 });
    expect(p.slotsNeeded).toBe(20);
    expect(p.fits).toBe(true);
    expect(p.dates.slice(0, 3)).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
    expect(staggeredPlan({ today: '2026-12-01', daysToHarvest: 45, everyDays: 14, batch: 4, free: 12 }).fits).toBe(false);
  });

  it('alimento de los peces según la temperatura, y la regla por m² como control', () => {
    const bands = [
      { tempC: [null, 15], percentBodyWeight: 0, timesPerDay: 0 },
      { tempC: [15, 22], percentBodyWeight: 1, timesPerDay: 1 },
      { tempC: [22, null], percentBodyWeight: 2, timesPerDay: 2 },
    ] as { tempC: [number | null, number | null]; percentBodyWeight: number; timesPerDay: number }[];
    expect(feedPerDay({ fishCount: 20, avgWeightG: 200, waterC: 25, growAreaM2: 2 }, bands, [40, 60])).toEqual({ grams: 80, timesPerDay: 2, byArea: [80, 120], band: 2 });
    expect(feedPerDay({ fishCount: 20, avgWeightG: 200, waterC: 12, growAreaM2: 2 }, bands, [40, 60]).grams).toBe(0);
    // Sin temperatura, lo más prudente.
    expect(feedPerDay({ fishCount: 20, avgWeightG: 200, waterC: null, growAreaM2: 2 }, bands, [40, 60]).grams).toBe(0);
  });

  it('aviso del agua por el pronóstico: calor y helada (en invernadero no hay helada)', () => {
    const days = [
      { date: '2026-11-30', min: 5, max: 20 },
      { date: '2026-12-01', min: 12, max: 31 },
      { date: '2026-12-02', min: -1, max: 18 },
    ] as { date: `${number}-${number}-${number}`; min: number; max: number }[];
    expect(waterWeatherRisk(days, '2026-12-01', [10, 30], false)).toEqual({ heat: { date: '2026-12-01', max: 31 }, frost: { date: '2026-12-02', min: -1 } });
    expect(waterWeatherRisk(days, '2026-12-01', [10, 30], true).frost).toBeNull();
    expect(waterWeatherRisk(days, '2026-12-01', [10, null], false).heat).toBeNull();
  });

  it('ciclado: en qué paso está según la última medición', () => {
    const e = (on: string, ammonia: number, nitrite: number, nitrate: number) => ({ id: on, on, kind: 'fish', ammonia, nitrite, nitrate, notes: '' }) as HydroLogEntry;
    expect(cycleStage([])).toBeNull();
    expect(cycleStage([e('2026-11-01', 2, 0, 0)])).toBe(0);
    expect(cycleStage([e('2026-11-01', 2, 0, 0), e('2026-11-10', 1, 2, 5)])).toBe(1);
    expect(cycleStage([e('2026-11-10', 1, 2, 5), e('2026-11-25', 0, 0, 20)])).toBe(2);
  });

  it('la dosis del concentrado según los litros del tanque', () => {
    expect(doseFor(40, 5)).toBe(200);
    expect(doseFor(12.5, 2)).toBe(25);
    expect(doseFor(0, 5)).toBe(0);
  });
});
