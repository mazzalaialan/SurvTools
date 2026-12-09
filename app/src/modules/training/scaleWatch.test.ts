import { describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
import { sortWeighings, toWeighings, type ScaleWeighing } from './scaleWatch';

const w = (key: string, kg: number, at: number): ScaleWeighing => ({ key, kg, impedance: null, at });

describe('balanza: guardar sola (etapa 2)', () => {
  it('guarda las pesadas cerca del último peso y pregunta las de otra persona', () => {
    const { auto, ask } = sortWeighings([w('b', 62.3, 2), w('a', 91.4, 1), w('c', 90.8, 3)], 91.5);
    expect(auto.map((x) => x.key)).toEqual(['a', 'c']);
    expect(ask.map((x) => x.key)).toEqual(['b']);
  });

  it('sin peso anterior guarda la primera y sigue desde esa', () => {
    const { auto, ask } = sortWeighings([w('a', 80, 1), w('b', 50, 2)], null);
    expect(auto.map((x) => x.key)).toEqual(['a']);
    expect(ask.map((x) => x.key)).toEqual(['b']);
  });

  it('lee lo que devuelve el lado nativo', () => {
    expect(toWeighings({ '07b2-18290': { kg: 91.45, impedance: 443, at: 5 }, x: { kg: 70, at: 6 } })).toEqual([
      { key: '07b2-18290', kg: 91.45, impedance: 443, at: 5 },
      { key: 'x', kg: 70, impedance: null, at: 6 },
    ]);
  });
});
