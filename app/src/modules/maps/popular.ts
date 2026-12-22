import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { hasDataFile, loadDataFile, peekDataFile } from '@/modules/emergency/dataFile';
import { useSettings } from '@/core/settings/settings';

/**
 * Capa «Barrios populares» del mapa (pendiente 18, pedido del dueño del 2026-12-07; docs/investigaciones/zonas-peligrosas.md): contorno,
 * nombre y clase oficial de villas, asentamientos y conjuntos habitacionales de la Argentina, armado por
 * tools/crime-data/barrios-populares.mjs con el RENABAP (CC BY), BA Data para la Ciudad (CC BY 2.5 AR) y OpenStreetMap (ODbL) para los
 * conjuntos habitacionales como Fuerte Apache; Chile con el Catastro de Campamentos del MINVU y Uruguay con el registro del MVOT, más OSM.
 * Un paquete por país, con los datos de ese país. Solo el lugar: no dice que sea peligroso (eso lo muestra la capa de delitos).
 */

export const popularFile = (country: string) => `popular-${country}.json`;
/**
 * Paquete de cada país y la caja que cubren sus barrios [oeste, sur, este, norte] con un margen: el mapa lee el del lugar que se está
 * mirando, aunque no sea el país elegido (una prueba comprueba que cada paquete real entre en su caja).
 */
export const POPULAR_PACKS: { file: string; box: [number, number, number, number] }[] = [
  { file: popularFile('AR'), box: [-73.6, -55.2, -53.4, -21.7] },
  { file: popularFile('CL'), box: [-76, -56, -66.8, -17.4] },
  { file: popularFile('UY'), box: [-58.7, -35.2, -53, -30] },
  { file: popularFile('PE'), box: [-81.5, -18.5, -68.6, 0.1] },
  { file: popularFile('PY'), box: [-62.7, -27.7, -54.2, -19.2] },
  { file: popularFile('BO'), box: [-69.7, -23, -57.4, -9.6] },
  // Brasil, por sector (como el resto de sus datos; ver modules/emergency/sectors.ts).
  { file: popularFile('BR-sul'), box: [-58, -33.8, -48, -22.4] },
  { file: popularFile('BR-sudeste'), box: [-53.2, -25.4, -39, -14.2] },
  { file: popularFile('BR-centro-oeste'), box: [-61.7, -24.1, -45.8, -7.3] },
  { file: popularFile('BR-nordeste'), box: [-48.8, -18.4, -34.4, -1] },
  { file: popularFile('BR-norte'), box: [-74, -13.7, -46, 5.3] },
];
export const POPULAR_FILES = POPULAR_PACKS.map((p) => p.file);

export type PopularClass = 'villa' | 'asentamiento' | 'conjunto' | 'otro';
/** renabap y caba (Argentina), minvu (Chile), mvot (Uruguay) y osm (los tres). */
export type PopularSource = string;

export interface PopularProps {
  /** Nombre oficial (o el de OSM). */
  n: string | null;
  /** Otro nombre (en OSM, por ejemplo «Fuerte Apache»). */
  a?: string;
  c: PopularClass;
  /** Tipo tal como lo da BA Data (núcleo habitacional transitorio, barrio municipal…). */
  t?: string;
  /** Localidad, partido y provincia. */
  l?: string;
  s: PopularSource;
}

export interface PopularPack extends FeatureCollection<Polygon | MultiPolygon, PopularProps> {
  country: string;
  generatedAt: string;
  sources: Record<string, { name: string; url: string; license: string; date: string }>;
}

/** Paquetes ya leídos (o en camino), por archivo. */
const loaded = new Map<string, Promise<PopularPack | null>>();

/** ¿La caja de un paquete toca la zona que se mira (centro del mapa con ~2° de margen)? */
export function popularFilesNear(lat: number, lon: number): string[] {
  const m = 2;
  return POPULAR_PACKS.filter(({ box: [w, s, e, n] }) => lon + m >= w && lon - m <= e && lat + m >= s && lat - m <= n).map((p) => p.file);
}

/**
 * Los paquetes guardados de cualquier país, el del país elegido (se guarda: es de sus datos) y los del lugar que se está mirando: esos se
 * leen de la app sin guardarlos, para no dejar un país a medio bajar (aviso del dueño, 2026-12-07). Sin conexión y sin bajar, ese país
 * queda sin barrios.
 */
export async function loadPopular(center?: { lat: number; lon: number }): Promise<PopularPack[]> {
  const mine = popularFile(useSettings.getState().settings.country);
  const near = new Set(center ? popularFilesNear(center.lat, center.lon) : []);
  // Cada archivo devuelve su propia lectura: si `resetPopular` vacía la lista mientras tanto (al terminar de bajar el país, justo después
  // de crear la bóveda), leer `loaded` al final daba cero barrios y el mapa decía «bajalos desde Emergencias» (e2e que fallaba de a ratos).
  const packs = await Promise.all(
    POPULAR_FILES.map(async (f) => {
      const cur = loaded.get(f);
      if (cur) return cur;
      const stored = await hasDataFile(f);
      if (!stored && f !== mine && !near.has(f)) return null;
      const read = (stored || f === mine ? loadDataFile<PopularPack>(f) : peekDataFile<PopularPack>(f)).catch(() => {
        loaded.delete(f);
        return null;
      });
      loaded.set(f, read);
      return read;
    }),
  );
  return packs.filter((p): p is PopularPack => !!p);
}

/** Todos los barrios juntos, para el mapa. */
export function popularLayer(packs: PopularPack[]): FeatureCollection<Polygon | MultiPolygon, PopularProps> | null {
  if (!packs.length) return null;
  return { type: 'FeatureCollection', features: packs.flatMap((p) => p.features) };
}

/** Crédito de la fuente de un barrio: organismo, licencia y fecha del dato (de la primera copia que la tenga). */
export function popularCredit(packs: PopularPack[], source: PopularSource): string {
  const s = packs.find((p) => p.sources[source])?.sources[source];
  return s ? `${s.name} (${s.license}, ${s.date}), ${s.url}` : '';
}

/** Crédito de todas las fuentes de los paquetes leídos, para la leyenda (OSM una sola vez). */
export function popularCredits(packs: PopularPack[]): string {
  const keys = [...new Set(packs.flatMap((p) => Object.keys(p.sources)))];
  return keys.map((s) => popularCredit(packs, s)).join('; ');
}

/** Para volver a leer después de bajar o borrar el paquete de un país. */
export function resetPopular(): void {
  loaded.clear();
}
