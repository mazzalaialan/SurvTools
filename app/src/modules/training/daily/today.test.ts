import { describe, expect, it } from 'vitest';
import { distanceKm, hourly, mergedDays, missingDays, parseDays, prevDay, streakOf, weekAverage, type DayEntry } from './today';

const day = (steps: number, goal = 7500, phone = false): DayEntry => ({ steps, phone, goal });

describe('resumen del día: ficha Hoy y racha', () => {
  it('distancia por la altura', () => {
    expect(distanceKm(10000, 175)).toBeCloseTo(7.2625, 6);
    expect(distanceKm(10000, null)).toBeNull();
    expect(distanceKm(10000, 20)).toBeNull();
  });

  it('día anterior, también al cambiar de mes y de año', () => {
    expect(prevDay('2026-12-10')).toBe('2026-12-09');
    expect(prevDay('2026-03-01')).toBe('2026-02-28');
    expect(prevDay('2027-01-01')).toBe('2026-12-31');
  });

  it('lee el historial nativo e ignora lo raro', () => {
    const m = parseDays('{"2026-12-08":[8000,1,7500],"basura":[1],"2026-12-09":"x"}');
    expect([...m.keys()]).toEqual(['2026-12-08']);
    expect(m.get('2026-12-08')).toEqual({ steps: 8000, phone: true, goal: 7500 });
    expect(parseDays('no es json').size).toBe(0);
    expect(parseDays(null).size).toBe(0);
  });

  it('racha: hoy cuenta solo si ya llegó; cada día con su meta; un hueco la corta', () => {
    const days = new Map([
      ['2026-12-07', day(9000)],
      ['2026-12-08', day(8000)],
      ['2026-12-09', day(5200, 5000)],
    ]);
    expect(streakOf(days, '2026-12-10', 4000, 7500)).toEqual({ days: 3, todayDone: false, left: 3500 });
    expect(streakOf(days, '2026-12-10', 7500, 7500)).toEqual({ days: 4, todayDone: true, left: 0 });
    days.set('2026-12-08', day(7000));
    expect(streakOf(days, '2026-12-10', 0, 7500).days).toBe(1);
    expect(streakOf(new Map(), '2026-12-10', 0, 7500).days).toBe(0);
    // Ayer sin dato: no hay racha aunque antes hubiera.
    expect(streakOf(new Map([['2026-12-08', day(9000)]]), '2026-12-10', 0, 7500).days).toBe(0);
  });

  it('completa con Health Connect sin pisar lo cerrado ni tocar hoy', () => {
    const log = new Map([['2026-12-09', day(3000, 7500, true)]]);
    const hc = { '2026-12-08': 8000, '2026-12-09': 9999, '2026-12-10': 500, '2026-12-07': 0 };
    expect(missingDays(log, hc, '2026-12-10', 6000)).toEqual({ '2026-12-08': [8000, 6000] });
    const all = mergedDays(log, hc, '2026-12-10', 6000);
    expect(all.get('2026-12-09')!.steps).toBe(3000);
    expect(all.get('2026-12-08')).toEqual({ steps: 8000, phone: false, goal: 6000 });
    expect(all.has('2026-12-10')).toBe(false);
  });

  it('promedio de 7 días cerrados, sin hoy y sin días vacíos', () => {
    const days = new Map([
      ['2026-12-10', day(99999)],
      ['2026-12-09', day(6000)],
      ['2026-12-08', day(8000)],
      ['2026-12-02', day(1000)], // 8 días antes: fuera
    ]);
    expect(weekAverage(days, '2026-12-10')).toEqual({ avg: 7000, count: 2 });
    expect(weekAverage(new Map(), '2026-12-10')).toBeNull();
  });

  it('pasos por hora local', () => {
    const at = (h: number) => new Date(2026, 11, 10, h, 0).getTime();
    const out = hourly([at(8), 1200, at(9), 300, at(8), 100]);
    expect(out).toHaveLength(24);
    expect(out[8]).toBe(1300);
    expect(out[9]).toBe(300);
    expect(out[0]).toBe(0);
  });
});
