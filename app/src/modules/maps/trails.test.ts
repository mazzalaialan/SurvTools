import { describe, expect, it } from 'vitest';
import { mergeTrailPacks, type TrailPack } from './trails';

const pack = (country: string, features: TrailPack['features']): TrailPack => ({ type: 'FeatureCollection', country, generatedAt: '2026-12-06', osmDate: '2026-12-05', features });
const f = (id: string, km: number, extra: Partial<TrailPack['features'][number]['properties']> = {}, x = -72.9) => ({
  type: 'Feature' as const,
  properties: { id, km, k: 'route' as const, ...extra },
  geometry: { type: 'MultiLineString' as const, coordinates: [[[x, -49.3], [x + 0.01, -49.31]]] },
});

describe('senderos', () => {
  it('junta un sendero partido por la frontera y deja los demás como están', () => {
    const fc = mergeTrailPacks([
      pack('AR', [f('r302249', 12.1, { n: 'Travesía Paso de las Nubes', sac: 2 }), f('w1', 3, { k: 'path' })]),
      pack('CL', [f('r302249', 14.2, { n: 'Travesía Paso de las Nubes', sac: 1, o: 'CONAF', k: 'official' }, -73)]),
    ]);
    expect(fc.features).toHaveLength(2);
    const nubes = fc.features.find((x) => x.properties.id === 'r302249')!;
    expect(nubes.properties).toMatchObject({ km: 26.3, sac: 2, o: 'CONAF', k: 'official' });
    expect(nubes.geometry.coordinates).toHaveLength(2);
  });

  it('no modifica los paquetes originales', () => {
    const ar = pack('AR', [f('r1', 1)]);
    mergeTrailPacks([ar, pack('CL', [f('r1', 2)])]);
    expect(ar.features[0]!.properties.km).toBe(1);
    expect(ar.features[0]!.geometry.coordinates).toHaveLength(1);
  });
});
