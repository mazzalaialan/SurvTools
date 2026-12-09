import { describe, expect, it } from 'vitest';
import { ageAt, estimateComposition } from './bodyComp';

describe('composición corporal estimada (Sun y otros 2003)', () => {
  it('hombre: con la pesada real de la balanza (91,45 kg, 443 Ω) y 175 cm', () => {
    // A²/R = 30625/443 = 69,13 → MLG = −10,68 + 44,94 + 23,78 + 8,86 = 66,9 kg
    const c = estimateComposition({ kg: 91.45, cm: 175, ohm: 443, sex: 'm', age: 40 })!;
    expect(c.ffmKg).toBe(66.9);
    expect(c.fatKg).toBe(24.6);
    expect(c.fatPct).toBe(26.9);
  });

  it('mujer, con sus coeficientes', () => {
    // A²/R = 26244/550 = 47,72 → MLG = −9,53 + 32,92 + 11,05 + 11 = 45,4 kg
    const c = estimateComposition({ kg: 65, cm: 162, ohm: 550, sex: 'f', age: 35 })!;
    expect(c.ffmKg).toBe(45.4);
    expect(c.fatPct).toBe(30.1);
  });

  it('sin resultado fuera de la fórmula o con medidas raras', () => {
    expect(estimateComposition({ kg: 30, cm: 130, ohm: 600, sex: 'm', age: 10 })).toBeNull();
    expect(estimateComposition({ kg: 80, cm: 175, ohm: 65534, sex: 'm', age: 40 })).toBeNull();
    expect(estimateComposition({ kg: 45, cm: 190, ohm: 250, sex: 'm', age: 40 })).toBeNull(); // daría grasa negativa
  });

  it('edad cumplida', () => {
    expect(ageAt('1985-12-10', '2026-12-09')).toBe(40);
    expect(ageAt('1985-12-09', '2026-12-09')).toBe(41);
  });
});
