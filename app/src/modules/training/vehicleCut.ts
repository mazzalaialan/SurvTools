import { newEntity } from '@/core/model/entity';
import type { Track, Workout, WorkoutKind } from '@/core/model/types';
import { migrateElevation, withFixedElevation } from '@/modules/tracks/elevationFix';
import { trackStats, type TrackPoint } from '@/modules/tracks/gpx';
import { stepsFrom, trimStepsAfter } from '@/modules/tracks/steps';
import { useTracks } from '@/modules/tracks/store';
import { heartSummary } from './heart/hr';
import { recalculated } from './history';
import { analyzeRecording } from './stats';
import { useTraining, workoutFromRecording } from './store';
import { detectVehicle, RESUME_S, resumedOnFootS, SAVED_MAX_GAP_S, type VehicleHit } from './vehicle';

/**
 * Vehículo en una sesión ya guardada (pendiente 29, etapa 3): buscar los tramos en vehículo del recorrido guardado y recortarlos. Como en la
 * grabación (decisión del dueño, 2026-12-09), el tramo se borra; si después se bajó y siguió, lo de después queda como otra sesión («nombre (2)»).
 * El recorte a mano usa lo mismo, con cualquier actividad (también bici o remo).
 *
 * El recorrido guardado está simplificado, así que las estadísticas de lo que queda se recalculan con esos puntos: la distancia y los parciales
 * pueden cambiar unos metros aunque esa parte no se toque (los puntos originales no se guardan).
 */

/** Como mucho, cuántos tramos se buscan en una sesión (para no quedar en un bucle con una traza rara). */
const MAX_HITS = 10;

/** Todos los tramos en vehículo de una sesión guardada, en orden. Cada uno, con `resumeS` si después siguió a pie. */
export function savedVehicleHits(track: Pick<Track, 'segments' | 'stepSamples'>, kind: WorkoutKind | undefined): VehicleHit[] {
  const out: VehicleHit[] = [];
  let since = 0;
  for (let n = 0; n < MAX_HITS; n++) {
    const hit = detectVehicle(track.segments, kind, track.stepSamples, since, SAVED_MAX_GAP_S);
    if (!hit) break;
    const resumeS = resumedOnFootS(track.segments, kind, track.stepSamples, hit.detectedS, RESUME_S, SAVED_MAX_GAP_S);
    // El corte de un segundo vehículo no puede caer antes de la bajada del primero.
    const cutS = Math.max(hit.cutS, since);
    out.push(resumeS === null ? { ...hit, cutS } : { ...hit, cutS, resumeS });
    if (resumeS === null) break;
    since = resumeS;
  }
  return out;
}

/** Horas del primer y el último punto con hora (para los deslizadores del recorte a mano). */
export function timeRange(segments: TrackPoint[][]): [number, number] | null {
  const ts = segments.flat().flatMap((p) => (p[3] === undefined ? [] : [p[3]]));
  return ts.length >= 2 ? [Math.min(...ts), Math.max(...ts)] : null;
}

const sameShape = (segments: TrackPoint[][], ground: number[][] | undefined): ground is number[][] =>
  !!ground && ground.length === segments.length && ground.every((g, i) => g.length === segments[i]!.length);

/** Los puntos (y su altura del suelo, en paralelo) cuya hora cumple `keep`. Un punto sin hora va con el anterior. Tramos de un punto, fuera. */
function pick(track: Track, keep: (t: number) => boolean): { segments: TrackPoint[][]; ground?: number[][] } {
  const ground = sameShape(track.segments, track.ground) ? track.ground : undefined;
  const segments: TrackPoint[][] = [];
  const heights: number[][] = [];
  let last = -Infinity;
  track.segments.forEach((seg, s) => {
    const pts: TrackPoint[] = [];
    const hs: number[] = [];
    seg.forEach((p, i) => {
      if (p[3] !== undefined) last = p[3];
      if (!keep(last)) return;
      pts.push(p);
      if (ground) hs.push(ground[s]![i]!);
    });
    if (pts.length > 1) {
      segments.push(pts);
      heights.push(hs);
    }
  });
  return ground ? { segments, ground: heights } : { segments };
}

/** Tiempo grabando de esos tramos: del primer al último punto de cada uno (entre tramos hubo una pausa). */
function activeS(segments: TrackPoint[][]): number {
  let s = 0;
  for (const seg of segments) {
    const ts = seg.flatMap((p) => (p[3] === undefined ? [] : [p[3]]));
    if (ts.length >= 2) s += ts.at(-1)! - ts[0]!;
  }
  return Math.round(s);
}

/**
 * La parte que queda, con sus números: distancia y desnivel de nuevo. Con la altura del suelo guardada, el desnivel sale de ahí; si no la tenía,
 * queda con el GPS y en la versión 5, así el arreglo del desnivel (`migrateElevation`) la vuelve a probar con el suelo y corrige la actividad.
 */
function part(base: Track, picked: { segments: TrackPoint[][]; ground?: number[][] }, fields: Partial<Track>): Track {
  const { ground: _g, drive: _d, ...rest } = base;
  const t: Track = { ...rest, ...fields, ...trackStats(picked.segments), segments: picked.segments, recording: false, recKey: undefined };
  return withFixedElevation(t, picked.ground ? { status: 'ok', heights: picked.ground } : { status: 'retry' });
}

/** Lo de desde `resumeS` (inclusive): pulso, pasos (sin los de antes) y cortes de pantalla; las vueltas se van (contaban desde el principio). */
function fromOn(track: Track, resumeS: number): Partial<Track> {
  return {
    heart: track.heart?.filter((_, i, h) => (i % 2 === 0 ? h[i]! >= resumeS : h[i - 1]! >= resumeS)),
    steps: undefined,
    stepSamples: undefined,
    ...stepsFrom(track, resumeS),
    laps: [],
    gaps: track.gaps?.filter((g) => g.from / 1000 >= resumeS),
  };
}

/**
 * Recorta una sesión guardada: se queda con lo grabado hasta `cutS` (inclusive) y, si se da `resumeS`, arma otra sesión con lo de desde ahí
 * (inclusive). Lo del medio se borra: puntos, pulso, pasos, vueltas y cortes de pantalla. Si antes del corte no hay nada (recorte a mano del
 * principio), la misma sesión pasa a empezar en `resumeS` (`head`). `first` o `rest` son null si no quedó nada.
 */
export function cutSavedTrack(track: Track, cutS: number, resumeS?: number | null): { first: Track | null; rest: Track | null; head: boolean } {
  const a = pick(track, (t) => t <= cutS);
  const b = resumeS === null || resumeS === undefined ? null : pick(track, (t) => t >= resumeS);
  if (!a.segments.length) {
    if (!b?.segments.length) return { first: null, rest: null, head: false };
    const moved = { ...track, createdAt: new Date(resumeS! * 1000).toISOString() };
    return { first: part(moved, b, { ...fromOn(track, resumeS!), durationS: activeS(b.segments) }), rest: null, head: true };
  }
  const firstS = Math.min(track.durationS ?? Infinity, activeS(a.segments));
  const first = part(track, a, {
    durationS: firstS,
    heart: track.heart?.filter((_, i, h) => (i % 2 === 0 ? h[i]! <= cutS : h[i - 1]! <= cutS)),
    steps: track.steps,
    stepSamples: track.stepSamples,
    ...trimStepsAfter(track, cutS),
    laps: track.laps?.filter((l) => l.elapsedS <= firstS),
    // Un corte de pantalla que cruza el recorte se va: su recta llega a un punto borrado.
    gaps: track.gaps?.filter((g) => g.to / 1000 <= cutS),
  });
  if (!b?.segments.length) return { first, rest: null, head: false };
  const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = track;
  const fresh = newEntity<Track>({ ...fields, ...fromOn(track, resumeS!), name: `${track.name} (2)` });
  const rest = part({ ...fresh, createdAt: new Date(resumeS! * 1000).toISOString() }, b, { durationS: activeS(b.segments) });
  return { first, rest, head: false };
}

/** La actividad con los números del recorrido recortado (las calorías, con el mismo peso y la misma mochila). */
export function workoutAfterCut(w: Workout, track: Track): Workout {
  const stats = analyzeRecording(track.segments);
  const totalS = track.durationS ?? stats.totalS;
  const hr = track.heart ? heartSummary(track.heart) : undefined;
  const next: Workout = {
    ...w,
    trackId: track.id,
    totalS,
    movingS: stats.movingS,
    distanceM: Math.round(stats.distanceM),
    ascentM: track.ascentM,
    descentM: track.descentM,
    minEle: track.minEle,
    maxEle: track.maxEle,
    avgSpeedKmh: stats.avgSpeedKmh,
    paceSPerKm: stats.paceSPerKm,
    maxSpeedKmh: stats.maxSpeedKmh,
    splitsS: stats.splitsS,
    ...(w.laps ? { laps: w.laps.filter((l) => l.elapsedS <= totalS) } : {}),
    ...(hr !== undefined ? { avgHr: hr?.avg ?? null, maxHr: hr?.max ?? null } : {}),
  };
  return recalculated(next, w.weightKg, w.packKg);
}

/** La segunda sesión (lo de después de bajarse): misma actividad, salida, terreno y equipo; sin notas, sin cómo te sentiste ni clima. */
export function restWorkout(w: Workout, rest: Track): Workout {
  const base = workoutFromRecording(w.kind, rest.name, rest, analyzeRecording(rest.segments), Date.parse(rest.createdAt), w.weightKg, w.packKg);
  return workoutAfterCut({ ...base, outingId: w.outingId, terrain: w.terrain ?? null, gearId: w.gearId ?? null, laps: [] }, rest);
}

/**
 * Aplica el recorte a una sesión guardada y a su recorrido: guarda la primera parte en los mismos (mismo id) y, si siguió a pie, la segunda como
 * recorrido y sesión nuevos. Después, el arreglo del desnivel con el suelo para lo que no tenía la altura guardada. Devuelve la sesión nueva, si
 * la hay; null si no quedó nada (no se toca nada).
 */
export async function applySavedCut(w: Workout, track: Track, cutS: number, resumeS?: number | null): Promise<{ rest: Workout | null } | null> {
  const { first, rest, head } = cutSavedTrack(track, cutS, resumeS);
  if (!first) return null;
  await useTracks.getState().saveTrack(first);
  // Sin el principio, la sesión empieza donde quedó su primer punto; sus vueltas contaban desde el principio y se van.
  await useTraining.getState().saveWorkout(workoutAfterCut(head ? { ...w, startedAt: first.createdAt, laps: [] } : w, first));
  let second: Workout | null = null;
  if (rest) {
    await useTracks.getState().saveTrack(rest);
    second = await useTraining.getState().saveWorkout(restWorkout(w, rest));
  }
  void migrateElevation().catch(() => undefined);
  return { rest: second };
}
