import { afterEach, describe, expect, it, vi } from 'vitest';

// Servidor de mentira: el suelo existe al oeste de x = 1300 (en x = 1250 es mar: 204, sin datos); el relieve de AWS, en todos lados.
vi.mock('./sources', () => ({
  archiveContains: () => false,
  fetchTile: vi.fn(async (kind: string, _z: number, x: number) => {
    if (kind === 'terrain') {
      if (x >= 1300) throw new Error('fuera de la zona del suelo');
      return { data: x === 1250 ? null : new TextEncoder().encode('suelo').buffer, from: 'server' };
    }
    return { data: new TextEncoder().encode('aws').buffer, from: 'public' };
  }),
}));
vi.mock('./imported', () => ({ importedTile: async () => undefined }));

/** Cache Storage de mentira, con lo que haya bajado la zona. */
function fakeCaches(stored: Record<string, string> = {}) {
  vi.stubGlobal('caches', { open: async () => ({ match: async (k: string) => (k in stored ? new Response(stored[k]) : undefined) }) });
}
const text = (b: ArrayBuffer | null) => (b ? new TextDecoder().decode(b) : null);

describe('relieve del mapa con el suelo (zoom 12)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('en el zoom 12 usa el suelo; fuera de su zona, sobre el mar o en otros zooms, el relieve de siempre', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    fakeCaches();
    const { mapTile } = await import('./tiles');
    expect(text(await mapTile('dem', 12, 1229, 2400))).toBe('suelo');
    expect(text(await mapTile('dem', 12, 1250, 2400))).toBe('aws'); // mar
    expect(text(await mapTile('dem', 12, 1400, 2400))).toBe('aws'); // fuera de la zona del suelo
    expect(text(await mapTile('dem', 11, 614, 1200))).toBe('aws');
  });

  it('sin conexión usa el suelo bajado con la zona y, si la zona no lo tiene (o lo guardó vacío), la elevación bajada', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    fakeCaches({
      'https://vikarg.local/terrain/12/1229/2400.png': 'suelo bajado',
      'https://vikarg.local/terrain/12/1250/2400.png': '',
      'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/1250/2400.png': 'aws bajado',
      'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/1260/2400.png': 'aws bajado',
    });
    const { mapTile } = await import('./tiles');
    expect(text(await mapTile('dem', 12, 1229, 2400))).toBe('suelo bajado');
    expect(text(await mapTile('dem', 12, 1250, 2400))).toBe('aws bajado');
    expect(text(await mapTile('dem', 12, 1260, 2400))).toBe('aws bajado');
  });
});
