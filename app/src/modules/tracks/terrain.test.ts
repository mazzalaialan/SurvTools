import { describe, expect, it } from 'vitest';
import type { Track } from '@/core/model/types';
import type { ServerArchive } from '@/modules/maps/sources';
import { ELEVATION_V, needsElevationFix, withFixedElevation } from './elevationFix';
import { terrainClimb, type TrackPoint } from './gpx';
import { trackTerrain, type TerrainDeps } from './terrain';

const AR: ServerArchive = { minZoom: 12, maxZoom: 12, bounds: [-81.5, -56, -40, 0], updatedAt: '2026-12-09T00:00:00Z' };
/** Una tesela del suelo donde la altura sube 1 m por cada píxel hacia el este (~31 m a esta latitud). */
const ramp = () => Float32Array.from({ length: 256 * 256 }, (_, i) => 10 + (i % 256));
const deps = (over: Partial<TerrainDeps> = {}): TerrainDeps => ({ archive: async () => AR, load: async () => ramp(), ...over });

/** Un punto cada ~30 m hacia el este, a la latitud de la barranca, con la altura del GPS plana y ruidosa. */
const east = (n: number, lon0 = -58.6): TrackPoint[] => Array.from({ length: n }, (_, i) => [-34.5, lon0 + i * 0.0003, 20 + ((i * 7) % 5), 1_000_000 + i * 10] as TrackPoint);

const track = (over: Partial<Track>): Track =>
  ({ id: 't', name: 'Caminata', desc: '', source: '', link: null, segments: [], waypoints: [], distanceM: 0, ascentM: 0, descentM: 0, minEle: null, maxEle: null, notes: '', recorded: true, recording: false, ...over }) as unknown as Track;

describe('desnivel con la altura del suelo', () => {
  it('cuenta la subida del suelo y no el ruido; sin altura en algún punto no opina', () => {
    const seg = east(20);
    // Sube 1 m por punto: 19 m en total.
    const up = terrainClimb([seg], [seg.map((_, i) => 100 + i)])!;
    expect(up.ascentM).toBeGreaterThanOrEqual(18);
    expect(up.ascentM).toBeLessThanOrEqual(19);
    expect(up.descentM).toBe(0);
    // Ondas de ±0,5 m del modelo en lo llano: menos que el escalón de 2 m, no suman.
    expect(terrainClimb([seg], [seg.map((_, i) => 50 + (i % 2) * 0.5)])!.ascentM).toBeLessThanOrEqual(1);
    expect(terrainClimb([seg], [seg.map((_, i) => (i === 3 ? null : 50))])).toBeNull();
  });

  it('trae la altura del suelo de cada punto y distingue «no hay acá» de «ahora no se pudo»', async () => {
    const seg = east(5);
    const ok = await trackTerrain([seg], deps());
    expect(ok.status).toBe('ok');
    if (ok.status === 'ok') expect(ok.heights[0]![4]! - ok.heights[0]![0]!).toBeGreaterThan(3);
    expect((await trackTerrain([seg], deps({ archive: async () => null }))).status).toBe('retry');
    expect((await trackTerrain([seg], deps({ load: async () => Promise.reject(new Error('sin red')) }))).status).toBe('retry');
    expect((await trackTerrain([seg], deps({ load: async () => null }))).status).toBe('none'); // mar
    expect((await trackTerrain([east(5, -30)], deps())).status).toBe('none'); // fuera de la zona del servidor
  });

  it('el recorrido queda con el desnivel del suelo, o con el del GPS para siempre o hasta volver a probar', async () => {
    const seg = east(40);
    const t = track({ segments: [seg], ascentM: 99, descentM: 99 });
    const withTerrain = withFixedElevation(t, await trackTerrain([seg], deps()));
    expect(withTerrain.ascentSource).toBe('terrain');
    expect(withTerrain.ascentM).toBeGreaterThan(30); // ~39 píxeles de rampa
    expect(withTerrain.descentM).toBe(0);
    expect(needsElevationFix(withTerrain)).toBe(false);
    const sea = withFixedElevation(t, { status: 'none' });
    expect(sea.ascentSource).toBe('gps');
    expect(sea.elevationV).toBe(ELEVATION_V);
    const offline = withFixedElevation(t, { status: 'retry' });
    expect(offline.ascentSource).toBe('gps');
    expect(needsElevationFix(offline)).toBe(true);
    // Con el suelo, la altura mínima y máxima salen del suelo guardado (etapa C1); sin él, del GPS.
    expect(withTerrain.ground![0]).toHaveLength(seg.length);
    expect(withTerrain.maxEle! - withTerrain.minEle!).toBeGreaterThan(30);
    expect(offline.ground).toBeUndefined();
  });
});
