import { describe, expect, it } from 'vitest';
import { osmLink, trackFromTrail } from './trailTrack';

describe('seguir un sendero', () => {
  it('arma el track con alturas, distancia, nombre y enlace a OSM', async () => {
    const f = {
      type: 'Feature' as const,
      properties: { id: 'r302249', n: 'Laguna de los Tres', km: 2, k: 'route' as const },
      geometry: { type: 'MultiLineString' as const, coordinates: [[[-72.9, -49.3], [-72.9, -49.29]], [[-72.9, -49.28], [-72.9, -49.29]]] },
    };
    const heights = [400, 450, 520];
    let i = 0;
    const { track, leftOutKm } = await trackFromTrail(f, 'Sendero', undefined, async () => heights[i++] ?? null);
    expect(leftOutKm).toBe(0);
    expect(track.name).toBe('Laguna de los Tres');
    expect(track.source).toBe('OpenStreetMap');
    expect(track.link).toBe('https://www.openstreetmap.org/relation/302249');
    expect(track.segments[0]!.map((p) => p[1])).toEqual([-72.9, -72.9, -72.9]);
    expect(track.segments[0]!.map((p) => p[2])).toEqual([400, 450, 520]);
    expect(track.distanceM).toBeGreaterThan(2000);
    expect(track.ascentM).toBeGreaterThanOrEqual(0);
    expect(osmLink('w123')).toBe('https://www.openstreetmap.org/way/123');
  });

  it('sin relieve guardado, el track queda sin alturas', async () => {
    const f = { type: 'Feature' as const, properties: { id: 'w1', km: 1, k: 'path' as const }, geometry: { type: 'MultiLineString' as const, coordinates: [[[-72.9, -49.3], [-72.9, -49.29]]] } };
    const { track } = await trackFromTrail(f, 'Sendero sin nombre', undefined, async () => {
      throw new Error('sin relieve');
    });
    expect(track.name).toBe('Sendero sin nombre');
    expect(track.segments[0]!.every((p) => p[2] === null)).toBe(true);
  });
});
