import { describe, expect, it, vi } from 'vitest';

// El suelo (servidor propio) y el relieve del mapa, de mentira: el suelo solo existe al oeste de -71,89.
vi.mock('./sources', () => ({
  fetchTile: vi.fn(async (_k: string, _z: number, x: number) => {
    if (x > 1229) throw new Error('fuera de la zona del suelo');
    return { data: new ArrayBuffer(8), from: 'server' };
  }),
}));
vi.mock('./slope', async (orig) => ({ ...(await orig<typeof import('./slope')>()), decodeTerrarium: async () => new Float32Array(256 * 256).fill(10) }));
vi.mock('./tiles', async (orig) => ({ ...(await orig<typeof import('./tiles')>()), mapTile: async () => new ArrayBuffer(8) }));

describe('desnivel de un recorrido dibujado', () => {
  it('con la altura del suelo si la hay para todo el recorrido; si no, con el relieve del mapa, sin mezclar', async () => {
    const { summarizePath } = await import('./measure');
    const inGround = await summarizePath([{ lat: -41.15, lon: -71.95 }, { lat: -41.15, lon: -71.94 }]);
    expect(inGround.ground).toBe(true);
    expect(inGround.max).toBeCloseTo(10, 5);
    const across = await summarizePath([{ lat: -41.15, lon: -71.95 }, { lat: -41.15, lon: -71.0 }]);
    expect(across.ground).toBe(false);
    expect(across.ascent).toBe(0);
  });
});
