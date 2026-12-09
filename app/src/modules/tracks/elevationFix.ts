import { repos } from '@/core/db/repository';
import { touch } from '@/core/model/entity';
import type { Track } from '@/core/model/types';
import { recalculated } from '@/modules/training/history';
import { useTraining } from '@/modules/training/store';
import { displayHeights, heightRange, terrainClimb, trackStats } from './gpx';
import { useTracks } from './store';
import { trackTerrain, type TerrainDeps, type TerrainResult } from './terrain';

/**
 * Versión actual del cálculo del desnivel: 7 = como la 6 y además guarda la altura del suelo de cada punto (`Track.ground`) para el perfil, la altura
 * mínima y máxima y la línea de tiempo (pendiente 27, etapa C1). 6 = desnivel con la altura del suelo (GEDTM30) donde el servidor la tiene, y si no,
 * con la del GPS alisada (ver `trackStats` y `terrainClimb`). La 5 era todo con el GPS.
 */
export const ELEVATION_V = 7;

/**
 * ¿Este recorrido no grabado toma la altura del suelo solo (pendiente 27, etapa C2)? Los que no traen ninguna altura (muchos GPX, KML y las rutas
 * planificadas) y los senderos de OpenStreetMap (su altura sale del relieve del mapa, que es la superficie con árboles y techos). Los que traen
 * altura del archivo (barómetro, Wikiloc) se respetan: la ficha ofrece «Recalcular con el suelo».
 */
export const takesGround = (t: Track): boolean => t.recorded !== true && (t.source === 'OpenStreetMap' || t.segments.every((s) => s.every((p) => p[2] === null)));

/**
 * ¿Hay que recalcular el desnivel de este recorrido? Los grabados con la app (con el GPS del celular, que es el ruidoso) y los que toman el suelo
 * solos (`takesGround`), todavía con el cálculo viejo.
 */
export const needsElevationFix = (t: Track): boolean => !t.recording && t.elevationV !== ELEVATION_V && (t.recorded === true || takesGround(t));

/**
 * «Recalcular con el suelo» en un recorrido importado con altura: con el suelo, guarda el desnivel del archivo para poder volver (`withFileElevation`).
 * Devuelve null si no se pudo (`retry`: sin red o sin servidor) o si no hay suelo para ese lugar (`none`).
 */
export async function recalcWithGround(t: Track, deps?: TerrainDeps): Promise<{ track: Track } | { error: 'retry' | 'none' }> {
  const terrain = await trackTerrain(t.segments, deps);
  if (terrain.status !== 'ok') return { error: terrain.status };
  const fileElevation = t.fileElevation ?? { ascentM: t.ascentM, descentM: t.descentM, minEle: t.minEle, maxEle: t.maxEle };
  return { track: { ...withFixedElevation(t, terrain), fileElevation } };
}

/** Vuelve a la altura que traía el archivo (deshace `recalcWithGround`). */
export function withFileElevation(t: Track): Track {
  const { ground: _g, fileElevation, ascentSource: _s, elevationV: _v, ...rest } = t;
  return fileElevation ? { ...rest, ...fileElevation } : t;
}

/**
 * El recorrido con el desnivel recalculado a partir de sus puntos guardados. Con la altura del suelo (`ok`), el desnivel, la altura mínima y la máxima
 * salen de ahí, y la altura de cada punto queda guardada (`ground`, para mostrarla sin red); si no, todo del GPS. Con `retry` (ahora no se pudo bajar
 * el suelo) queda con el GPS y en la versión 5, para volver a probar.
 */
export function withFixedElevation(t: Track, terrain: TerrainResult = { status: 'none' }): Track {
  const stats = trackStats(t.segments);
  const climb = terrain.status === 'ok' ? terrainClimb(t.segments, terrain.heights) : null;
  const ground = climb && terrain.status === 'ok' ? terrain.heights.map((seg) => seg.map((h) => Math.round(h * 10) / 10)) : undefined;
  const range = ground ? heightRange(displayHeights(t.segments, ground).heights) : stats;
  // `terrain` quedó de una prueba vieja que guardaba la altura del mapa en el recorrido: se descarta. `ground` se rehace siempre.
  const { terrain: _unused, ground: _old, ...rest } = t as Track & { terrain?: unknown };
  return {
    ...rest,
    ...(ground ? { ground } : {}),
    ascentM: climb?.ascentM ?? stats.ascentM,
    descentM: climb?.descentM ?? stats.descentM,
    minEle: range.minEle,
    maxEle: range.maxEle,
    ascentSource: climb ? 'terrain' : 'gps',
    elevationV: terrain.status === 'retry' ? 5 : ELEVATION_V,
  };
}

let running: Promise<void> | null = null;

/**
 * Reintentos cuando el suelo no se pudo bajar (sin red o el servidor no respondió a tiempo): a los 1, 5 y 15 minutos de cada intento fallido,
 * y además al volver la conexión o al volver a la app. Solo mientras quede algún recorrido pendiente: cuando todos quedaron corregidos (o
 * fuera de la zona del suelo, que también cierra el caso), no se intenta más.
 */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];
/** Entre dos intentos disparados por la conexión o por volver a la app, al menos esto. */
const RETRY_MIN_GAP_MS = 60_000;

export const hasPendingElevation = (tracks: Iterable<Track>): boolean => [...tracks].some(needsElevationFix);

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let lastTry = 0;
let listening = false;
/** Las dependencias del último intento (en la app, las de siempre; en las pruebas, las de mentira). */
let lastDeps: TerrainDeps | undefined;

function pending(): boolean {
  const { loaded, tracks } = useTracks.getState();
  return loaded && hasPendingElevation(tracks.values());
}

/** Vuelve a probar si quedó algo pendiente (y no se probó hace menos de un minuto). Lo llaman la conexión y la vuelta a la app. */
export function retryElevation() {
  if (!pending() || Date.now() - lastTry < RETRY_MIN_GAP_MS) return;
  void migrateElevation(lastDeps).catch(() => undefined);
}

function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('online', retryElevation);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') retryElevation();
  });
}

/** Después de cada intento: si quedó algo pendiente, se agenda el próximo; si no, se cancela todo lo agendado. */
function afterRun() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (!pending()) {
    failures = 0;
    return;
  }
  listen();
  const delay = RETRY_DELAYS_MS[failures++];
  if (delay !== undefined) retryTimer = setTimeout(retryElevation, delay);
}

/**
 * Recalcula el desnivel de los recorridos grabados que lo necesiten (al abrir la app y al terminar una grabación) y corrige también la actividad de
 * Entrenamiento que lo usa (con sus calorías). Los que no pudieron bajar el suelo (sin red) quedan con el GPS y se vuelven a probar solos
 * (`afterRun`).
 */
export function migrateElevation(deps?: TerrainDeps): Promise<void> {
  if (!running) {
    lastTry = Date.now();
    lastDeps = deps;
    running = run(deps).finally(() => {
      running = null;
      afterRun();
    });
  }
  return running;
}

async function run(deps?: TerrainDeps): Promise<void> {
  const { tracks, saveTrack } = useTracks.getState();
  const fixed = new Map<string, Track>();
  for (const t of [...tracks.values()].filter(needsElevationFix)) {
    const terrain = await trackTerrain(t.segments, deps);
    // Uno que ya tenía el desnivel con el suelo (versión 6) no vuelve al GPS porque ahora no haya red: queda como estaba y se reintenta.
    if (terrain.status === 'retry' && t.ascentSource === 'terrain') continue;
    const next = withFixedElevation(t, terrain);
    // Un `retry` que no cambia nada no se vuelve a guardar en cada arranque.
    if (next.elevationV === t.elevationV && next.ascentM === t.ascentM && next.descentM === t.descentM && next.ascentSource === t.ascentSource && next.minEle === t.minEle && next.maxEle === t.maxEle) continue;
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
