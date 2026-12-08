import { describe, expect, it } from 'vitest';
import type { WeightEntry } from '@/core/model/types';
import { bodyWeightOf } from './weight';

const entry = (day: string, kg: number, updatedAt = `${day}T10:00:00Z`) => ({ id: day, day, kg, createdAt: updatedAt, updatedAt, deletedAt: null }) as WeightEntry;

describe('bodyWeightOf', () => {
  it('usa el peso de la ficha propia', () => {
    expect(bodyWeightOf([{ isMe: true, weightKg: 80 }], [entry('2026-12-01', 75)])).toBe(80);
  });
  it('sin ficha propia, usa el último del historial de Peso', () => {
    expect(bodyWeightOf([{ isMe: false, weightKg: 60 }], [entry('2026-12-05', 77), entry('2026-11-01', 79)])).toBe(77);
  });
  it('con ficha propia sin peso, también va al historial', () => {
    expect(bodyWeightOf([{ isMe: true, weightKg: null }], [entry('2026-12-05', 77)])).toBe(77);
  });
  it('sin ficha ni historial: null', () => {
    expect(bodyWeightOf([], [])).toBeNull();
  });
});
