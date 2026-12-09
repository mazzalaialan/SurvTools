import { describe, expect, it, vi } from 'vitest';
import type { Track } from '@/core/model/types';
import { ELEVATION_V, needsElevationFix, recalcWithGround, withFileElevation, withFixedElevation } from './elevationFix';
import type { TrackPoint } from './gpx';

// Las actividades de Entrenamiento están en la bóveda (cifrada): para los reintentos alcanza con que no haya ninguna.
vi.mock('@/core/db/repository', () => ({ repos: { workouts: { loadAll: async () => [], put: async () => undefined } } }));

/** Desnivel con el cálculo viejo (altura cruda, umbral de 5 m), para comprobar que el problema existía con estos puntos. */
function trackStatsRaw(seg: TrackPoint[]): number {
  let ref = seg[0]![2]!;
  let up = 0;
  for (const p of seg) {
    const e = p[2]!;
    if (e - ref >= 5) {
      up += e - ref;
      ref = e;
    } else if (ref - e >= 5) ref = e;
  }
  return up;
}

const track = (over: Partial<Track>): Track =>
  ({ id: 't', name: 'Caminata', desc: '', source: '', link: null, segments: [], waypoints: [], distanceM: 0, ascentM: 121, descentM: 126, minEle: null, maxEle: null, notes: '', recorded: true, recording: false, ...over }) as unknown as Track;

describe('desnivel de los recorridos ya grabados', () => {
  it('solo se recalculan los grabados con la app, terminados y con el cálculo viejo', () => {
    expect(needsElevationFix(track({}))).toBe(true);
    expect(needsElevationFix(track({ elevationV: ELEVATION_V }))).toBe(false);
    expect(needsElevationFix(track({ recording: true }))).toBe(false);
    const withHeights: TrackPoint[][] = [[[-34.6, -58.4, 1500], [-34.61, -58.4, 1600]]];
    const noHeights: TrackPoint[][] = [[[-34.6, -58.4, null], [-34.61, -58.4, null]]];
    expect(needsElevationFix(track({ recorded: false, segments: withHeights }))).toBe(false); // un GPX con altura: se respeta
    expect(needsElevationFix(track({ recorded: false, segments: noHeights }))).toBe(true); // sin altura: toma el suelo
    expect(needsElevationFix(track({ recorded: false, segments: noHeights, elevationV: ELEVATION_V }))).toBe(false);
    expect(needsElevationFix(track({ recorded: false, segments: withHeights, source: 'OpenStreetMap' }))).toBe(true); // sendero: altura del relieve del mapa
  });

  it('«Recalcular con el suelo» guarda el desnivel del archivo y se puede volver a él', async () => {
    const seg: TrackPoint[] = Array.from({ length: 20 }, (_, i) => [-34.6 - i * 0.0005, -58.4, 100 + i * 3] as TrackPoint);
    const t = track({ recorded: false, segments: [seg], ascentM: 57, descentM: 0, minEle: 100, maxEle: 157 });
    const archive = { minZoom: 12, maxZoom: 12, bounds: [-81.5, -56, -40, 0] as [number, number, number, number], updatedAt: '' };
    const flat = { archive: async () => archive, load: async () => new Float32Array(256 * 256).fill(20) };
    const r = await recalcWithGround(t, flat);
    if (!('track' in r)) throw new Error('sin suelo');
    expect(r.track).toMatchObject({ ascentSource: 'terrain', ascentM: 0, fileElevation: { ascentM: 57, maxEle: 157 } });
    expect(r.track.maxEle).toBeCloseTo(20, 5);
    const back = withFileElevation(r.track);
    expect(back).toMatchObject({ ascentM: 57, minEle: 100, maxEle: 157 });
    expect(back.ground).toBeUndefined();
    expect(back.ascentSource).toBeUndefined();
    expect(await recalcWithGround(t, { ...flat, archive: async () => null })).toEqual({ error: 'retry' });
    expect(await recalcWithGround(t, { ...flat, load: async () => null })).toEqual({ error: 'none' });
  });

  it('un recorrido llano con la altura ruidosa pasa de cientos de metros a casi nada, con altura mínima y máxima alisadas, y queda marcado', () => {
    // Un punto cada ~33 m con la altura moviéndose al azar (ruido repetible) como en una caminata real en terreno llano: error fijo, deriva lenta y ruido rápido.
    let seed = 5;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296 - 0.5;
    };
    const seg: TrackPoint[] = Array.from({ length: 100 }, (_, i) => [-34.58 - i * 0.0003, -58.63, 30 + 8 * Math.sin(i / 7) + rnd() * 14, 1_000_000 + i * 20] as TrackPoint);
    const fixed = withFixedElevation(track({ segments: [seg], ascentM: 300, descentM: 300 }));
    expect(trackStatsRaw(seg)).toBeGreaterThan(150); // el cálculo viejo sumaba cientos de metros con estos mismos puntos
    expect(fixed.ascentM).toBeLessThan(40);
    expect(fixed.descentM).toBeLessThan(40);
    expect(fixed.elevationV).toBe(ELEVATION_V);
    expect(needsElevationFix(fixed)).toBe(false);
  });

  it('con el suelo guarda la altura de cada punto y la mínima y la máxima salen de ahí (no del GPS, que da ~17 m de más)', () => {
    const seg: TrackPoint[] = Array.from({ length: 20 }, (_, i) => [-34.58 - i * 0.0003, -58.63, 30 + i, 1_000_000 + i * 20] as TrackPoint);
    const heights = [seg.map((_, i) => 10 + i * 0.5 + 0.04)];
    const fixed = withFixedElevation(track({ segments: [seg], ground: [[1]] }), { status: 'ok', heights });
    expect(fixed.ascentSource).toBe('terrain');
    expect(fixed.ground![0]![0]).toBe(10); // redondeada a 0,1 m
    expect(fixed.ground![0]!).toHaveLength(seg.length);
    expect(fixed.minEle!).toBeGreaterThan(9.9);
    expect(fixed.maxEle!).toBeLessThan(19.6);
    // Sin el suelo (fuera de la zona) no queda una altura del suelo vieja que ya no corresponde.
    const gps = withFixedElevation(fixed, { status: 'none' });
    expect(gps.ground).toBeUndefined();
    expect(gps.minEle!).toBeGreaterThan(29);
  });
});

describe('reintentos del suelo', () => {
  const seg: TrackPoint[] = [
    [-34.6, -58.4, 10, 0],
    [-34.601, -58.4, 12, 60],
  ];
  const archive = { minZoom: 12, maxZoom: 12, bounds: [-81.5, -56, -40, 0] as [number, number, number, number], updatedAt: '' };

  it('reintenta solo mientras falte y deja de intentar cuando lo corrigió', async () => {
    vi.useFakeTimers();
    const { useTracks } = await import('./store');
    const { migrateElevation, retryElevation, RETRY_DELAYS_MS } = await import('./elevationFix');
    const saved: Track[] = [];
    useTracks.setState({
      loaded: true,
      tracks: new Map([['t', track({ segments: [seg], elevationV: 5 })]]),
      saveTrack: async (t: Track) => {
        saved.push(t);
        useTracks.setState({ tracks: new Map([[t.id, t]]) });
      },
    } as never);
    let online = false;
    const deps = { archive: vi.fn(async () => (online ? archive : null)), load: vi.fn(async () => new Float32Array(256 * 256).fill(20)) };

    await migrateElevation(deps); // sin red: queda pendiente
    expect(deps.archive).toHaveBeenCalledTimes(1);
    expect(saved.every((t) => t.elevationV === 5 && t.ascentSource === 'gps')).toBe(true);

    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]!); // primer reintento, todavía sin red
    expect(deps.archive).toHaveBeenCalledTimes(2);

    online = true;
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1]!); // segundo reintento: ya hay suelo, se corrige
    expect(deps.archive).toHaveBeenCalledTimes(3);
    expect(saved.at(-1)).toMatchObject({ elevationV: ELEVATION_V, ascentSource: 'terrain' });

    await vi.advanceTimersByTimeAsync(60 * 60_000); // corregido: no se intenta más
    retryElevation(); // lo que hace al volver la conexión o a la app
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.archive).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it('uno que ya tenía el desnivel con el suelo no vuelve al GPS si ahora no hay red', async () => {
    vi.useFakeTimers();
    const { useTracks } = await import('./store');
    const { migrateElevation } = await import('./elevationFix');
    const saved: Track[] = [];
    useTracks.setState({
      loaded: true,
      tracks: new Map([['t', track({ segments: [seg], elevationV: 6, ascentSource: 'terrain', ascentM: 194 })]]),
      saveTrack: async (t: Track) => void saved.push(t),
    } as never);
    await migrateElevation({ archive: async () => null, load: async () => null });
    expect(saved).toHaveLength(0);
    vi.useRealTimers();
  });
});
