import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { useSettings } from '@/core/settings/settings';

/**
 * Capa «Barrios populares» del mapa (pendiente 18, pedido del dueño del 2026-12-07; docs/investigaciones/zonas-peligrosas.md): contorno,
 * nombre y clase oficial de villas, asentamientos y conjuntos habitacionales de la Argentina, armado por
 * tools/crime-data/barrios-populares.mjs con el RENABAP (CC BY), BA Data para la Ciudad (CC BY 2.5 AR) y OpenStreetMap (ODbL) para los
 * conjuntos habitacionales como Fuerte Apache; Chile con el Catastro de Campamentos del MINVU y Uruguay con el registro del MVOT, más OSM.
 * Un paquete por país, con los datos de ese país. Solo el lugar: no dice que sea peligroso (eso lo muestra la capa de delitos).
 */

export const POPULAR_COUNTRIES = ['AR', 'CL', 'UY'] as const;
export const popularFile = (country: string) => `popular-${country}.json`;
export const POPULAR_FILES = POPULAR_COUNTRIES.map(popularFile);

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

let pending: Promise<PopularPack[]> | null = null;

/**
 * Los paquetes guardados de cualquier país y el del país elegido (si no se bajó todavía, se lee de la app y queda guardado). Vacío si no
 * se pudo.
 */
export function loadPopular(): Promise<PopularPack[]> {
  const mine = popularFile(useSettings.getState().settings.country);
  pending ??= Promise.all(
    POPULAR_FILES.map(async (f) => (f === mine || (await hasDataFile(f)) ? loadDataFile<PopularPack>(f).catch(() => null) : null)),
  ).then((packs) => {
    const ok = packs.filter((p): p is PopularPack => !!p);
    if (!ok.length) pending = null;
    return ok;
  });
  return pending;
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
  pending = null;
}
