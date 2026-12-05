import { describe, expect, it } from 'vitest';
import { applyOrder, moveId } from './moduleOrder';

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

describe('orden de las tarjetas', () => {
  it('sin orden guardado queda el de fábrica', () => {
    expect(applyOrder(items, undefined).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('aplica el orden guardado; los nuevos van al final en su orden', () => {
    expect(applyOrder(items, ['c', 'a']).map((x) => x.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(applyOrder(items, ['d', 'x', 'b']).map((x) => x.id)).toEqual(['d', 'b', 'a', 'c']);
  });
  it('mover una tarjeta al lugar de otra', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    const same = ['a', 'b'];
    expect(moveId(same, 'a', 'z')).toBe(same);
  });
});
