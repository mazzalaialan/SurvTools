import { describe, expect, it } from 'vitest';
import type { HcSleep } from '../heart/healthConnect';
import { averageOf, isNap, nightsOf, recommendedHours, stageKey, summarize, withoutDuplicates } from './sleep';

/** Hora local (las pruebas no dependen de la zona horaria). */
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const MIN = 60_000;

function rec(start: number, end: number, stages: [number, number, number][] = [], id = String(start)): HcSleep {
  return { id, origin: 'com.xiaomi.wearable', start, end, stages: stages.flat() };
}

describe('sueño', () => {
  it('pasa las etapas de Health Connect a las que se muestran', () => {
    expect([4, 5, 6, 2, 0, 1, 3, 7].map(stageKey)).toEqual(['light', 'deep', 'rem', 'asleep', 'asleep', 'awake', 'awake', 'awake']);
  });

  it('suma cada etapa, no cuenta lo despierto y cuenta los despertares', () => {
    const s = at(6, 23, 30);
    const n = summarize([
      rec(s, s + 480 * MIN, [
        [s, s + 60 * MIN, 4],
        [s + 60 * MIN, s + 150 * MIN, 5],
        [s + 150 * MIN, s + 160 * MIN, 1],
        [s + 160 * MIN, s + 400 * MIN, 4],
        [s + 400 * MIN, s + 480 * MIN, 6],
      ]),
    ]);
    expect(n.day).toBe('2026-12-07');
    expect(n.byStage.deep).toBe(90 * MIN);
    expect(n.byStage.light).toBe(300 * MIN);
    expect(n.byStage.rem).toBe(80 * MIN);
    expect(n.byStage.awake).toBe(10 * MIN);
    expect(n.asleepMs).toBe(470 * MIN);
    expect(n.wakeUps).toBe(1);
    expect(n.detailed).toBe(true);
  });

  it('sin etapas, todo el registro es dormido', () => {
    const n = summarize([rec(at(6, 23), at(7, 7))]);
    expect(n.asleepMs).toBe(8 * 60 * MIN);
    expect(n.detailed).toBe(false);
  });

  it('une la noche cortada en dos y separa las siestas', () => {
    const { nights, naps } = nightsOf([rec(at(6, 23), at(7, 3)), rec(at(7, 3, 40), at(7, 7)), rec(at(7, 15), at(7, 16), [[at(7, 15), at(7, 16), 4]]), rec(at(5, 0, 30), at(5, 8))]);
    expect(nights.map((n) => n.day)).toEqual(['2026-12-07', '2026-12-05']);
    expect(nights[0]!.asleepMs).toBe((4 * 60 + 200) * MIN);
    expect(nights[0]!.wakeUps).toBe(1);
    expect(naps).toHaveLength(1);
    expect(isNap({ asleepMs: 4 * 3600_000 })).toBe(false);
  });

  it('se queda con la versión más larga de la noche (Mi Fitness guarda varias) y descarta lo que cae adentro', () => {
    const s = at(8, 1, 2);
    const recs = [
      rec(s, s + 60 * MIN, [[s, s + 60 * MIN, 0]], 'a'),
      rec(s, at(8, 7, 46), [[s, at(8, 7, 46), 4]], 'b'),
      rec(s, at(8, 11, 3), [[s, at(8, 11, 3), 4]], 'c'),
      rec(at(8, 3, 49), at(8, 4, 49), [[at(8, 3, 49), at(8, 4, 49), 0]], 'd'),
    ];
    expect(withoutDuplicates(recs).map((r) => r.id)).toEqual(['c']);
    const { nights } = nightsOf(recs);
    expect(nights).toHaveLength(1);
    expect(nights[0]!.asleepMs).toBe(at(8, 11, 3) - s);
  });

  it('un tramo corto de noche, lejos del sueño largo, es una siesta', () => {
    const { nights, naps } = nightsOf([rec(at(14, 21, 43), at(14, 23, 7), [[at(14, 21, 43), at(14, 23, 7), 4]]), rec(at(15, 2, 15), at(15, 8, 46))]);
    expect(nights.map((n) => n.day)).toEqual(['2026-12-15']);
    expect(naps.map((n) => n.day)).toEqual(['2026-12-14']);
  });

  it('los ratos cortos sin etapas (quieto frente a la compu) no son sueño, aunque sean varios en una tarde', () => {
    const { nights, naps, ignored } = nightsOf([rec(at(26, 13, 46), at(26, 14, 21), [[at(26, 13, 46), at(26, 14, 21), 0]]), rec(at(26, 15, 12), at(26, 15, 45)), rec(at(26, 17, 28), at(26, 18, 16))]);
    expect(nights).toHaveLength(0);
    expect(naps).toHaveLength(0);
    expect(ignored).toBe(1);
  });

  it('levantarse pasado el mediodía cuenta como de día', () => {
    const { nights } = nightsOf([rec(at(27, 2, 0), at(27, 12, 0)), rec(at(28, 2, 0), at(28, 10, 0))]);
    expect(averageOf(nights)!.wakeMin).toBe(11 * 60);
  });

  it('promedia las horas de acostarse cerca de la medianoche', () => {
    const { nights } = nightsOf([rec(at(5, 23, 30), at(6, 7)), rec(at(7, 0, 30), at(7, 8))]);
    const a = averageOf(nights)!;
    expect(a.n).toBe(2);
    expect(a.bedMin).toBe(0);
    expect(a.wakeMin).toBe(7 * 60 + 30);
    expect(a.asleepMs).toBe(7.5 * 60 * MIN);
    expect(a.deepShare).toBeNull();
  });

  it('recomendado: 7 a 9 h, y 7 a 8 h desde los 65', () => {
    expect(recommendedHours(null)).toEqual([7, 9]);
    expect(recommendedHours(70)).toEqual([7, 8]);
  });
});
