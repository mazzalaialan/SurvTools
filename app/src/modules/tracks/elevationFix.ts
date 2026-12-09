import { repos } from '@/core/db/repository';
import { touch } from '@/core/model/entity';
import type { Track } from '@/core/model/types';
import { recalculated } from '@/modules/training/history';
import { useTraining } from '@/modules/training/store';
import { terrainClimb, trackStats } from './gpx';
import { useTracks } from './store';
import { trackTerrain, type TerrainDeps, type TerrainResult } from './terrain';

/**
 * Versión actual del cálculo del desnivel: 6 = con la altura del suelo (GEDTM30) donde el servidor la tiene, y si no, con la del GPS alisada
 * (ver `trackStats` y `terrainClimb`). La 5 era todo con el GPS.
 */
export const ELEVATION_V = 6;

/** ¿Hay que recalcular el desnivel de este recorrido? Solo los grabados con la app (con el GPS del celular, que es el ruidoso) y todavía con el cálculo viejo. */
export const needsElevationFix = (t: Track): boolean => t.recorded === true && !t.recording && t.elevationV !== ELEVATION_V;

/**
 * El recorrido con el desnivel recalculado a partir de sus puntos guardados. Con la altura del suelo (`ok`), el desnivel sale de ahí; si no, del GPS.
 * Con `retry` (ahora no se pudo bajar el suelo) queda con el GPS y en la versión 5, para volver a probar. La altura mínima y máxima siguen siendo
 * las del GPS (las que midió el teléfono).
 */
export function withFixedElevation(t: Track, terrain: TerrainResult = { status: 'none' }): Track {
  const stats = trackStats(t.segments);
  const climb = terrain.status === 'ok' ? terrainClimb(t.segments, terrain.heights) : null;
  // `terrain` quedó de una prueba vieja que guardaba la altura del mapa en el recorrido: se descarta.
  const { terrain: _unused, ...rest } = t as Track & { terrain?: unknown };
  return {
    ...rest,
    ascentM: climb?.ascentM ?? stats.ascentM,
    descentM: climb?.descentM ?? stats.descentM,
    minEle: stats.minEle,
    maxEle: stats.maxEle,
    ascentSource: climb ? 'terrain' : 'gps',
    elevationV: terrain.status === 'retry' ? 5 : ELEVATION_V,
  };
}

let running: Promise<void> | null = null;

/**
 * Recalcula el desnivel de los recorridos grabados que lo necesiten (al abrir la app y al terminar una grabación) y corrige también la actividad de
 * Entrenamiento que lo usa (con sus calorías). Los que no pudieron bajar el suelo (sin red) quedan con el GPS y se vuelven a probar la próxima vez.
 */
export function migrateElevation(deps?: TerrainDeps): Promise<void> {
  running ??= run(deps).finally(() => (running = null));
  return running;
}

async function run(deps?: TerrainDeps): Promise<void> {
  const { tracks, saveTrack } = useTracks.getState();
  const fixed = new Map<string, Track>();
  for (const t of [...tracks.values()].filter(needsElevationFix)) {
    const next = withFixedElevation(t, await trackTerrain(t.segments, deps));
    // Un `retry` que no cambia nada no se vuelve a guardar en cada arranque.
    if (next.elevationV === t.elevationV && next.ascentM === t.ascentM && next.descentM === t.descentM && next.ascentSource === t.ascentSource) continue;
    fixed.set(t.id, next);
  }
  if (fixed.size === 0) return;
  for (const t of fixed.values()) await saveTrack(t);
  const workouts = await repos.workouts.loadAll();
  let touched = false;
  for (const w of workouts) {
    const t = w.trackId ? fixed.get(w.trackId) : undefined;
    if (!t || (w.ascentM === t.ascentM && w.descentM === t.descentM && w.minEle === t.minEle && w.maxEle === t.maxEle)) continue;
    const next = { ...w, ascentM: t.ascentM, descentM: t.descentM, minEle: t.minEle, maxEle: t.maxEle };
    // Las calorías estimadas usan la subida: con el peso que tenía la actividad, se recalculan (sin peso quedan como estaban).
    await repos.workouts.put(touch(w.weightKg ? recalculated(next, w.weightKg, w.packKg) : next));
    touched = true;
  }
  if (touched && useTraining.getState().loaded) await useTraining.getState().load();
}
