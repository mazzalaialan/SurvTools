import type { Feature, MultiLineString } from 'geojson';
import { newEntity } from '@/core/model/entity';
import type { Track } from '@/core/model/types';
import { trackStats } from '@/modules/tracks/gpx';
import { elevationAt } from './measure';
import type { TrailProps } from './trails';

/**
 * Seguir un sendero de la capa (como un track importado): los tramos de OSM vienen sueltos, desordenados y cada uno en cualquier
 * sentido, así que se encadenan en recorridos continuos y se sigue el más largo (un sendero con ramales o miradores deja afuera los
 * ramales). Las alturas salen del relieve guardado (zona descargada); sin él, el seguimiento anda igual, sin desnivel.
 */

type Pt = [number, number]; // [lon, lat]

/** Dos puntas a menos de esto (m) son el mismo punto: en OSM los tramos comparten el nodo, pero dos archivos o un corte pueden separarlos un poco. */
const JOIN_M = 25;
const M_PER_DEG = 111_320;
const distM = (a: Pt, b: Pt) => Math.hypot((a[1] - b[1]) * M_PER_DEG, (a[0] - b[0]) * M_PER_DEG * Math.cos((a[1] * Math.PI) / 180));
const lengthM = (l: Pt[]) => l.reduce((n, p, i) => (i ? n + distM(l[i - 1]!, p) : 0), 0);

/** Encadena los tramos por sus puntas (dando vuelta los que hagan falta). Devuelve las cadenas, la más larga primero. */
export function chainLines(lines: Pt[][]): Pt[][] {
  const left = lines.filter((l) => l.length >= 2).map((l) => [...l]);
  const chains: Pt[][] = [];
  while (left.length) {
    // Se arranca por el tramo más largo y se crece por las dos puntas mientras haya un tramo que empalme.
    left.sort((a, b) => lengthM(b) - lengthM(a));
    let chain = left.shift()!;
    for (let grew = true; grew; ) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const l = left[i]!;
        const head = chain[0]!;
        const tail = chain[chain.length - 1]!;
        let next: Pt[] | null = null;
        if (distM(tail, l[0]!) <= JOIN_M) next = [...chain, ...l.slice(1)];
        else if (distM(tail, l[l.length - 1]!) <= JOIN_M) next = [...chain, ...[...l].reverse().slice(1)];
        else if (distM(head, l[l.length - 1]!) <= JOIN_M) next = [...l.slice(0, -1), ...chain];
        else if (distM(head, l[0]!) <= JOIN_M) next = [...[...l].reverse().slice(0, -1), ...chain];
        if (next) {
          chain = next;
          left.splice(i, 1);
          grew = true;
          break;
        }
      }
    }
    chains.push(chain);
  }
  return chains.sort((a, b) => lengthM(b) - lengthM(a));
}

/** Enlace al objeto en OpenStreetMap (relación o tramo). */
export const osmLink = (id: string) => `https://www.openstreetmap.org/${id.startsWith('r') ? 'relation' : 'way'}/${id.slice(1)}`;

/** El track de un sendero: el recorrido continuo más largo, con alturas del relieve si está guardado. `branches`: cadenas que quedaron afuera. */
export async function trackFromTrail(f: Feature<MultiLineString, TrailProps>, unnamed: string, existing?: Track, height: (p: { lat: number; lon: number }) => Promise<number | null> = elevationAt): Promise<{ track: Track; branches: number }> {
  const chains = chainLines(f.geometry.coordinates as Pt[][]);
  const main = chains[0] ?? [];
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
  return { track: { ...base, name: f.properties.n ?? unnamed, source: 'OpenStreetMap', link: osmLink(f.properties.id), segments, ...trackStats(segments) }, branches: chains.length - 1 };
}
