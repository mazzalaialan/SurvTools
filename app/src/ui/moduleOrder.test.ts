import { describe, expect, it } from 'vitest';
import { applyOrder, moveId } from './moduleOrder';

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

describe('orden de las tarjetas', () => {
  it('sin orden guardado queda el de fábrica', () => {
    expect(applyOrder(items, undefined).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('aplica el orden guardado; cada nuevo va después del que lo precede de fábrica', () => {
    expect(applyOrder(items, ['c', 'a']).map((x) => x.id)).toEqual(['c', 'd', 'a', 'b']);
    expect(applyOrder(items, ['d', 'x', 'b']).map((x) => x.id)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('un módulo nuevo entra al lado del anterior aunque la grilla esté reacomodada', () => {
    const mods = ['workouts', 'outings', 'heart', 'sleep', 'stopwatch'].map((id) => ({ id }));
    expect(applyOrder(mods, ['stopwatch', 'heart', 'workouts', 'outings']).map((x) => x.id)).toEqual(['stopwatch', 'heart', 'sleep', 'workouts', 'outings']);
    expect(applyOrder(mods, ['workouts', 'outings', 'heart', 'stopwatch']).map((x) => x.id)).toEqual(['workouts', 'outings', 'heart', 'sleep', 'stopwatch']);
  });
  it('mover una tarjeta al lugar de otra', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    const same = ['a', 'b'];
    expect(moveId(same, 'a', 'z')).toBe(same);
  });
});
