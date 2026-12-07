import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { PACK_AREAS, PASS_FILES } from './packAreas';

/**
 * Cerros, volcanes, pasos, glaciares y lagos con nombre (pendiente 20, etapa b), para el buscador del mapa sin conexión. Salen de
 * OpenStreetMap (ODbL) con tools/osm-index/features.mjs, un paquete por país; vienen con el paquete del país y, por la cordillera, Argentina y
 * Chile bajan los dos (como los senderos). Investigación y medidas: docs/investigaciones/buscador-geografia.md.
 */

export const GEO_FILES = PACK_AREAS.map((a) => `geo-${a}.json`);

export type GeoKind = 'peak' | 'volcano' | 'pass' | 'glacier' | 'lake';

/** [nombre, clase, lat, lon, altura en m o null, caja [s, w, n, e] de glaciares y lagos]. */
export type GeoItem = [string, GeoKind, number, number, (number | null)?, [number, number, number, number]?];

export interface GeoPack {
  country: string;
  generatedAt: string;
  osmDate: string | null;
  license: string;
  items: GeoItem[];
}

const KINDS = new Set<GeoKind>(['peak', 'volcano', 'pass', 'glacier', 'lake']);

/**
 * Une los paquetes guardados. Lo que está en la frontera (Lanín, Ojos del Salado, el Glaciar Perito Moreno) viene en los dos países: queda
 * uno por clase y nombre en ~2 km. Un paso del listado oficial (`extra`, después) no entra si ya hay uno de OpenStreetMap con el mismo nombre
 * a menos de ~40 km: el oficial marca el complejo fronterizo y el de OSM, el portezuelo (Cardenal Samoré, a 11 km uno del otro).
 */
export function mergeGeoPacks(packs: GeoPack[], extra: GeoPack[] = []): GeoItem[] {
  const seen = new Set<string>();
  const out: GeoItem[] = [];
  const valid = (it: GeoItem) => Array.isArray(it) && typeof it[0] === 'string' && KINDS.has(it[1]) && Number.isFinite(it[2]) && Number.isFinite(it[3]);
  for (const p of packs)
    for (const it of p.items ?? []) {
      if (!valid(it)) continue;
      const key = `${it[1]}|${it[0].toLowerCase()}|${Math.round(it[2] * 50)}|${Math.round(it[3] * 50)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(it);
    }
  const passes = out.filter((it) => it[1] === 'pass');
  const near = (a: GeoItem, b: GeoItem) => a[0].toLowerCase() === b[0].toLowerCase() && Math.abs(a[2] - b[2]) < 0.4 && Math.abs(a[3] - b[3]) < 0.4;
  for (const p of extra)
    for (const it of p.items ?? []) {
      if (!valid(it) || passes.some((o) => near(o, it))) continue;
      passes.push(it);
      out.push(it);
    }
  return out;
}

/** Los paquetes guardados en el dispositivo (los que no están no se bajan acá). */
export async function loadGeoItems(): Promise<GeoItem[]> {
  const packs: GeoPack[] = [];
  for (const f of GEO_FILES) if (await hasDataFile(f).catch(() => false)) packs.push(await loadDataFile<GeoPack>(f));
  const extra: GeoPack[] = [];
  for (const f of Object.keys(PASS_FILES)) if (await hasDataFile(f).catch(() => false)) extra.push(await loadDataFile<GeoPack>(f));
  return mergeGeoPacks(packs, extra);
}
