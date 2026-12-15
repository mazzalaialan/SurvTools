import { describe, expect, it } from 'vitest';
import type { FarmEvent } from '@/core/model/types';
import { hiveAlerts, newHerd, varroaPct } from './herd';

describe('varroaPct', () => {
  it('ácaros ÷ abejas × 100 con un decimal', () => {
    expect(varroaPct({ mites: 6, bees: 300 })).toBe(2);
    expect(varroaPct({ mites: 1, bees: 312 })).toBe(0.3);
    expect(varroaPct({ mites: 0, bees: 280 })).toBe(0);
  });
  it('sin abejas o sin ácaros no hay porcentaje', () => {
    expect(varroaPct(undefined)).toBeNull();
    expect(varroaPct({ mites: 3 })).toBeNull();
    expect(varroaPct({ mites: 3, bees: 0 })).toBeNull();
    expect(varroaPct({ bees: 300 })).toBeNull();
  });
});

describe('hiveAlerts', () => {
  const ev = (date: string, kind: FarmEvent['kind'], hive?: FarmEvent['hive']): FarmEvent => ({ id: date + kind, date, kind, count: null, note: '', hive });
  const apiary = (events: FarmEvent[], startedOn = '2026-01-01') => newHerd('abeja', startedOn, { count: 4, events: events.sort((a, b) => b.date.localeCompare(a.date)) });
  const kinds = (a: ReturnType<typeof hiveAlerts>) => a.map((x) => x.kind);

  it('solo abejas y con colmenas', () => {
    expect(hiveAlerts(newHerd('gallina', '2026-01-01'), '2026-04-10')).toEqual([]);
    expect(hiveAlerts({ ...apiary([]), count: 0 }, '2026-04-10')).toEqual([]);
  });
  it('conteo alto sin tratamiento después; con tratamiento ese día o después, no', () => {
    const high = ev('2026-10-01', 'inspection', { mites: 6, bees: 300 });
    expect(hiveAlerts(apiary([high]), '2026-10-05')).toEqual([{ kind: 'high', pct: 2, date: '2026-10-01' }]);
    expect(hiveAlerts(apiary([high, ev('2026-10-01', 'treatment')]), '2026-10-05')).toEqual([]);
    expect(hiveAlerts(apiary([high, ev('2026-09-01', 'treatment')]), '2026-10-05')).toEqual([{ kind: 'high', pct: 2, date: '2026-10-01' }]);
  });
  it('más de 30 días sin contar varroa, salvo en invierno; una revisión sin frasco no cuenta', () => {
    expect(hiveAlerts(apiary([ev('2026-09-01', 'inspection', { mites: 0, bees: 300 })]), '2026-10-05')).toEqual([{ kind: 'monitor', days: 34 }]);
    expect(hiveAlerts(apiary([ev('2026-09-01', 'inspection', { mites: 0, bees: 300 }), ev('2026-10-01', 'inspection', { broodFrames: 5 })]), '2026-10-05')).toEqual([{ kind: 'monitor', days: 34 }]);
    expect(hiveAlerts(apiary([], '2026-09-20'), '2026-10-05')).toEqual([]);
    expect(hiveAlerts(apiary([], '2026-01-01'), '2026-10-05')).toEqual([{ kind: 'monitor', days: null }]);
    expect(hiveAlerts(apiary([], '2026-01-01'), '2026-07-05')).toEqual([]);
  });
  it('de marzo a mayo, sin tratamiento desde febrero', () => {
    const counted = ev('2026-03-20', 'inspection', { mites: 1, bees: 300 });
    expect(kinds(hiveAlerts(apiary([counted]), '2026-04-01'))).toEqual(['postHarvest']);
    expect(hiveAlerts(apiary([counted, ev('2026-02-15', 'treatment')]), '2026-04-01')).toEqual([]);
    expect(kinds(hiveAlerts(apiary([counted, ev('2025-11-15', 'treatment')]), '2026-04-01'))).toEqual(['postHarvest']);
    expect(hiveAlerts(apiary([ev('2026-06-01', 'inspection', { mites: 0, bees: 300 })]), '2026-06-10')).toEqual([]);
  });
});
