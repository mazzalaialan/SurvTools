import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { loadDataFile } from '@/modules/emergency/dataFile';

/**
 * Capa «Barrios populares» del mapa (pendiente 18, pedido del dueño del 2026-12-07; docs/investigaciones/zonas-peligrosas.md): contorno,
 * nombre y clase oficial de villas, asentamientos y conjuntos habitacionales de la Argentina, armado por
 * tools/crime-data/barrios-populares.mjs con el RENABAP (CC BY), BA Data para la Ciudad (CC BY 2.5 AR) y OpenStreetMap (ODbL) para los
 * conjuntos habitacionales como Fuerte Apache. Solo el lugar: no dice que sea peligroso (eso lo muestra la capa de delitos).
 */

export const POPULAR_FILES = ['popular-AR.json'];

export type PopularClass = 'villa' | 'asentamiento' | 'conjunto' | 'otro';
export type PopularSource = 'renabap' | 'caba' | 'osm';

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
  sources: Record<PopularSource, { name: string; url: string; license: string; date: string }>;
}

let pending: Promise<PopularPack[]> | null = null;

/** Los paquetes guardados (o, la primera vez, leídos de la app y guardados). Vacío si no se pudo. */
export function loadPopular(): Promise<PopularPack[]> {
  pending ??= Promise.all(POPULAR_FILES.map((f) => loadDataFile<PopularPack>(f).catch(() => null))).then((packs) => {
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

/** Crédito de la fuente de un barrio: organismo, licencia y fecha del dato. */
export function popularCredit(pack: PopularPack | undefined, source: PopularSource): string {
  const s = pack?.sources[source];
  return s ? `${s.name} (${s.license}, ${s.date}), ${s.url}` : '';
}

/** Crédito de todas las fuentes, para la leyenda. */
export function popularCredits(pack: PopularPack | undefined): string {
  return pack ? (['renabap', 'caba', 'osm'] as const).map((s) => popularCredit(pack, s)).join('; ') : '';
}
