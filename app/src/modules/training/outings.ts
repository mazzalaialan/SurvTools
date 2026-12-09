import { newEntity } from '@/core/model/entity';
import type { Outing, Track, Workout } from '@/core/model/types';
import { groundFits } from '@/modules/tracks/gpx';
import { totalsOf } from './history';

export function blankOuting(name: string): Outing {
  return newEntity<Outing>({ name, notes: '' });
}

/**
 * Un track virtual con los recorridos de todas las actividades de la salida,
 * en el orden en que se hicieron: sirve para el perfil de altura y el mapa de
 * toda la salida.
 */
export function outingTrack(workouts: Workout[], tracks: Map<string, Track>): Track | null {
  const parts = [...workouts]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((w) => (w.trackId ? tracks.get(w.trackId) : undefined))
    .filter((tr): tr is Track => !!tr);
  const segments = parts.flatMap((tr) => tr.segments).filter((s) => s.length > 1);
  if (!segments.length) return null;
  const t = totalsOf(workouts);
  // La altura del suelo de la salida, solo si todos los recorridos la tienen (si no, el perfil entero va con la del GPS, sin mezclar).
  const ground = parts.every((tr) => groundFits(tr.segments, tr.ground))
    ? parts.flatMap((tr) => tr.ground!.filter((_, k) => tr.segments[k]!.length > 1))
    : undefined;
  return { id: 'outing', name: '', desc: '', source: '', link: null, segments, ...(ground ? { ground } : {}), waypoints: [], distanceM: t.distanceM, ascentM: t.ascentM, descentM: t.descentM, minEle: t.minEle, maxEle: t.maxEle, notes: '' } as unknown as Track;
}
