import { describe, expect, it } from 'vitest';
import { varroaPct } from './herd';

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
