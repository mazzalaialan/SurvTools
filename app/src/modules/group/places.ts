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

/** Cerca de un compañero: a 300 m o menos avisa; vuelve a avisar recién después de alejarse a más de 500 m (NearWatch en GroupLinkService). */
export const NEAR_M = 300;
export const FAR_M = 500;
/** Más vieja que esto, una posición (propia o del compañero) no sirve para decir que están cerca. */
export const NEAR_MAX_AGE_S = 10 * 60;

/** El estado nuevo y si hay que avisar. Sin estado (la primera vez que se lo ve) no avisa: si salieron juntos, no es un encuentro. */
export function nearEvent(prev: boolean | undefined, meters: number): { near: boolean; notify: boolean } {
  if (meters <= NEAR_M) return { near: true, notify: prev === false };
  if (meters > FAR_M || prev === undefined) return { near: false, notify: false };
  return { near: prev, notify: false };
}
