import { describe, expect, it } from 'vitest';
import { vectorMapPoints, type DiseaseLevel, type VectorSet } from './vectors';

const lv = (nivel: DiseaseLevel['nivel'], weekStart = '2026-11-22'): DiseaseLevel => ({ nivel, se: 202647, weekStart, casosEst: 3, inc100k: 1.2 });
const NOW = Date.parse('2026-12-03T12:00:00-03:00');
const set = (levels: Record<string, DiseaseLevel>): VectorSet => ({
  infodengue: { source: 's', viewer: 'v', fetchedAt: '2026-12-02T00:00:00Z', total: 1270, points: [{ code: '5002704', municipio: 'Campo Grande', uf: 'MS', lat: -20.47, lon: -54.62, levels }] },
});

describe('enfermedades por mosquitos en el mapa', () => {
  it('el color es el nivel más alto entre las enfermedades', () => {
    const [p] = vectorMapPoints(set({ dengue: lv(2), chikungunya: lv(3), zika: lv(1) }), NOW);
    expect(p!.top).toBe(3);
  });
  it('el verde no se dibuja', () => {
    expect(vectorMapPoints(set({ dengue: lv(1), chikungunya: lv(1) }), NOW)).toEqual([]);
  });
  it('una semana de hace más de 28 días no cuenta', () => {
    expect(vectorMapPoints(set({ dengue: lv(4, '2026-10-25') }), NOW)).toEqual([]);
    const [p] = vectorMapPoints(set({ dengue: lv(4, '2026-10-25'), zika: lv(2) }), NOW);
    expect(p!.top).toBe(2);
    expect(p!.levels.dengue).toBeUndefined();
  });
  it('sin datos o en una copia comercial que apaga la fuente, nada', () => {
    expect(vectorMapPoints(null, NOW)).toEqual([]);
    expect(vectorMapPoints({ infodengue: null }, NOW)).toEqual([]);
  });
});
