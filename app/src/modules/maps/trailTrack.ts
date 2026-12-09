import type { Feature, MultiLineString } from 'geojson';
import { newEntity } from '@/core/model/entity';
import type { Track } from '@/core/model/types';
import { trackStats } from '@/modules/tracks/gpx';
import { elevationAt } from './measure';
import type { TrailProps } from './trails';
import { longestRoute, type Pt } from './trailRoute';

/**
 * Seguir un sendero de la capa (como un track importado): se sigue el recorrido continuo más largo de su red (trailRoute.ts; los ramales
 * cortos y los miradores quedan afuera). Las alturas salen del relieve guardado (zona descargada); sin él, el seguimiento anda igual, sin
 * desnivel.
 */

/** Enlace al objeto en OpenStreetMap (relación o tramo). */
export const osmLink = (id: string) => `https://www.openstreetmap.org/${id.startsWith('r') ? 'relation' : 'way'}/${id.slice(1)}`;

/** El track de un sendero: el recorrido continuo más largo, con alturas del relieve si está guardado. `leftOutKm`: lo que quedó afuera (ramales y partes sueltas). */
export async function trackFromTrail(f: Feature<MultiLineString, TrailProps>, unnamed: string, existing?: Track, height: (p: { lat: number; lon: number }) => Promise<number | null> = elevationAt): Promise<{ track: Track; leftOutKm: number }> {
  const { route: main, totalM, routeM } = longestRoute(f.geometry.coordinates as Pt[][]);
  const points: Track['segments'][number] = await Promise.all(
    main.map(async ([lon, lat]) => {
      const ele = await height({ lat, lon }).catch(() => null);
      return [lat, lon, ele === null ? null : Math.round(ele)] as [number, number, number | null];
    }),
  );
  const segments = [points];
  const base =
    existing ??
    newEntity<Track>({ name: '', desc: '', source: 'OpenStreetMap', link: null, segments, waypoints: [], distanceM: 0, ascentM: 0, descentM: 0, minEle: null, maxEle: null, notes: '' });
  // Las alturas se rehicieron con el relieve del mapa: la del suelo se vuelve a calcular sola (ver tracks/elevationFix, `takesGround`).
  const { ground: _g, elevationV: _v, ascentSource: _s, ...rest } = base;
  return { track: { ...rest, name: f.properties.n ?? unnamed, source: 'OpenStreetMap', link: osmLink(f.properties.id), segments, ...trackStats(segments) }, leftOutKm: Math.round((totalM - routeM) / 100) / 10 };
}
