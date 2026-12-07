import type { FeatureCollection, MultiLineString } from 'geojson';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { PACK_AREAS } from './packAreas';

/**
 * Senderos conocidos (pendiente 19): rutas de senderismo y senderos de montaña de OpenStreetMap por país, armados por
 * tools/osm-index/trails.mjs (recorte por frontera en tools/osm-index/countries.sh). Vienen con el paquete del país (Argentina y Chile
 * bajan los dos por la cordillera) y se ven sin conexión. No hay una capa oficial descargable (docs/investigaciones/senderos.md): la
 * marca «oficial» es solo que en OSM figura un organismo público como operador.
 */

export const TRAIL_FILES = PACK_AREAS.map((a) => `trails-${a}.json`);
export const TRAILS_CREDIT = '© colaboradores de OpenStreetMap (ODbL)';

/** official = operador público declarado en OSM; route = ruta señalizada (relación de senderismo); path = solo el camino. */
export type TrailKind = 'official' | 'route' | 'path';

export interface TrailProps {
  /** Id de OSM: r<relación> o w<primer tramo>. */
  id: string;
  n?: string;
  o?: string;
  net?: string;
  /** Dificultad SAC: 1 senderismo … 6 alpinismo difícil. */
  sac?: number;
  /** Visibilidad de la huella: 1 excelente … 6 sin huella. */
  vis?: number;
  km: number;
  k: TrailKind;
}

export interface TrailPack extends FeatureCollection<MultiLineString, TrailProps> {
  country: string;
  generatedAt: string;
  osmDate: string | null;
}

/**
 * Une los paquetes guardados. Un sendero que cruza la frontera queda partido (cada país trae sus tramos, con el mismo id): se juntan en
 * una sola entrada con todos los tramos y la suma de los km.
 */
export function mergeTrailPacks(packs: TrailPack[]): FeatureCollection<MultiLineString, TrailProps> {
  const byId = new Map<string, GeoJSON.Feature<MultiLineString, TrailProps>>();
  for (const p of packs)
    for (const f of p.features) {
      const prev = byId.get(f.properties.id);
      if (!prev) {
        byId.set(f.properties.id, { ...f, properties: { ...f.properties }, geometry: { ...f.geometry, coordinates: [...f.geometry.coordinates] } });
        continue;
      }
      prev.geometry.coordinates.push(...f.geometry.coordinates);
      prev.properties.km = Math.round((prev.properties.km + f.properties.km) * 10) / 10;
      prev.properties.sac = Math.max(prev.properties.sac ?? 0, f.properties.sac ?? 0) || undefined;
      prev.properties.vis = Math.max(prev.properties.vis ?? 0, f.properties.vis ?? 0) || undefined;
      prev.properties.o ??= f.properties.o;
      if (f.properties.k === 'official') prev.properties.k = 'official';
    }
  return { type: 'FeatureCollection', features: [...byId.values()] };
}

let pending: Promise<FeatureCollection<MultiLineString, TrailProps> | null> | null = null;

/** Los senderos de los paquetes guardados en el dispositivo; null si no hay ninguno (no se baja nada acá). */
export function loadTrails(): Promise<FeatureCollection<MultiLineString, TrailProps> | null> {
  pending ??= (async () => {
    const packs: TrailPack[] = [];
    for (const f of TRAIL_FILES) if (await hasDataFile(f)) packs.push(await loadDataFile<TrailPack>(f));
    if (!packs.length) {
      pending = null;
      return null;
    }
    return mergeTrailPacks(packs);
  })().catch(() => {
    pending = null;
    return null;
  });
  return pending;
}

/** Baja los paquetes de senderos (para los datos del país: Argentina y Chile bajan los dos) y deja la capa lista para volver a leerlos. */
export async function downloadTrails(files: string[]): Promise<void> {
  await Promise.all(files.map((f) => loadDataFile<TrailPack>(f)));
  pending = null;
  // El mapa, si está abierto, los vuelve a leer (ver MapsPage).
  window.dispatchEvent(new Event(TRAILS_UPDATED));
}

/** Evento de `window` cuando se bajaron los senderos. */
export const TRAILS_UPDATED = 'vikarg:trails-updated';

/** Para volver a leer después de bajar o borrar el paquete de un país. */
export function resetTrails(): void {
  pending = null;
}
