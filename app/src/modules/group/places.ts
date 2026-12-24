import { distanceMeters } from '@/core/geo/geo';
import type { Waypoint } from '@/core/model/types';

/** A menos de esto de un waypoint propio, el compañero «está en» ese lugar; se va al pasar PLACE_OUT_M (el GPS salta y no avisa de más). */
export const PLACE_IN_M = 100;
export const PLACE_OUT_M = 150;

/** En qué waypoint propio está una posición: sigue en el de antes hasta alejarse 150 m; si no, el más cercano a menos de 100 m. */
export function placeFor(p: { lat: number; lon: number }, currentId: string | undefined, waypoints: Iterable<Waypoint>): Waypoint | null {
  const list = [...waypoints];
  const current = currentId ? list.find((w) => w.id === currentId) : undefined;
  if (current && distanceMeters(current, p) <= PLACE_OUT_M) return current;
  let best: Waypoint | null = null;
  let bestM = PLACE_IN_M;
  for (const w of list) {
    const m = distanceMeters(w, p);
    if (m <= bestM) [best, bestM] = [w, m];
  }
  return best;
}

/** Qué avisar al cambiar de lugar: nada la primera vez que se mira a un compañero (no es una llegada) ni si sigue en el mismo. */
export function placeEvent(prev: { placeId?: string; placeChecked?: boolean }, place: { id: string } | null): 'arrived' | 'left' | null {
  if (!prev.placeChecked || place?.id === prev.placeId) return null;
  return place ? 'arrived' : 'left';
}
