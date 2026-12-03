import { describe, expect, it } from 'vitest';
import { nearestIndex } from './ScrubChart';

describe('gráfico que se toca: el punto más cercano', () => {
  const pts = [0, 10, 25, 60, 300].map((x) => ({ x, y: 0 }));
  it('elige el de x más cercana, en los bordes y entre medio', () => {
    expect(nearestIndex(pts, -5)).toBe(0);
    expect(nearestIndex(pts, 17)).toBe(1);
    expect(nearestIndex(pts, 18)).toBe(2);
    expect(nearestIndex(pts, 299)).toBe(4);
    expect(nearestIndex(pts, 1000)).toBe(4);
    expect(nearestIndex([{ x: 5, y: 0 }], 200)).toBe(0);
    expect(nearestIndex([], 10)).toBeNull();
  });
});
