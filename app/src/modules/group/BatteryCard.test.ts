import { describe, expect, it } from 'vitest';
import { brandOf } from './BatteryCard';

describe('marca para los pasos del ahorro de batería', () => {
  it('Xiaomi, Redmi y POCO van juntos; Samsung aparte; el resto, los pasos generales', () => {
    expect(brandOf('xiaomi')).toBe('xiaomi');
    expect(brandOf('Redmi')).toBe('xiaomi');
    expect(brandOf('POCO')).toBe('xiaomi');
    expect(brandOf('samsung')).toBe('samsung');
    expect(brandOf('motorola')).toBe('other');
  });
});
