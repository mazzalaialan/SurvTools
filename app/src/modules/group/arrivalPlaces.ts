import { useSettings } from '@/core/settings/settings';
import { loadCountryData } from '@/modules/emergency/country';
import type { PlaceMatch } from '@/modules/emergency/places';
import { loadService, type ServiceData } from '@/modules/emergency/services';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { areasOf } from '@/modules/maps/packAreas';
import { groupLink } from './nearby';

/** Vías de tren y subte de una zona (tools/osm-index/rails.mjs): cada tramo, [lat × 1e5, lon × 1e5, …]. */
export interface RailPack {
  generatedAt: string;
  lines: number[][];
}

/**
 * Lugares que necesita el servicio nativo para los avisos de llegada (viajes, etapa 2): con la app cerrada no hay JS, así que se le pasa
 * una lista compacta del país actual y él busca el más cercano (GroupPlaces.java). Una línea por lugar, separada por tabuladores:
 * `t lat lon nombre` (localidad, «Hurlingham, Buenos Aires»), `b lat lon nombre` (terminal de ómnibus), `p lat lon nombre` (terminal de ferry), `f lat lon` (estación de servicio: una parada ahí no es una llegada) y `s lat lon` (boca o estación
 * de subte: para saber si va en subte, TripWatch.onRailFix). Las vías, `l` y los enteros del tramo separados por comas (para saber si va en tren).
 */
export function arrivalPlacesText(country: string, towns: PlaceMatch[], transport: ServiceData | null, fuel: ServiceData | null, rails: RailPack[] = []): string {
  const clean = (s: string) => s.replace(/[\t\n\r]+/g, ' ').trim();
  // `h`: el país elegido; fuera de él, el servicio nombra la llegada con las ciudades del mundo que trae la APK («Valparaíso, Chile»).
  const lines = [`h\t${country}`, ...towns.map((t) => `t\t${t.lat}\t${t.lon}\t${clean(t.label)}`)];
  // Los aeropuertos no van: el servicio usa la lista mundial que trae la APK (con el país, para «aterrizó en España»).
  for (const p of transport?.places ?? []) {
    if (p.type === 'Terminal de ferry') lines.push(`p\t${p.lat}\t${p.lon}\t${clean(p.name)}`);
    else if (p.type === 'Boca de subte' || p.type === 'Estación de subte') lines.push(`s\t${p.lat}\t${p.lon}`);
    // Solo las terminales de ómnibus: las estaciones de tren y de subte no son una llegada de viaje largo (todavía).
    else if (!p.code && !/^(Estación|Boca) de/.test(p.type ?? '')) lines.push(`b\t${p.lat}\t${p.lon}\t${clean(p.name)}`);
  }
  for (const p of fuel?.places ?? []) lines.push(`f\t${p.lat}\t${p.lon}`);
  for (const pack of rails) for (const l of pack.lines) lines.push(`l\t${l.join(',')}`);
  return lines.join('\n');
}

/** Le pasa al servicio los lugares del país actual si cambiaron (país, sectores de Brasil o fecha de los archivos). Falla en silencio. */
export async function syncArrivalPlaces(): Promise<void> {
  if (!groupLink) return;
  try {
    const { country, brSectors } = useSettings.getState().settings;
    const quiet = <T>(p: Promise<T>) => p.catch(() => null);
    const railFiles = (await Promise.all(areasOf(country, brSectors).map(async (a) => ((await hasDataFile(`rails-${a}.json`)) ? `rails-${a}.json` : null)))).filter((f) => f !== null);
    const [data, transport, fuel, rails] = await Promise.all([
      loadCountryData(country),
      quiet(loadService('transport', country)),
      quiet(loadService('fuel', country)),
      Promise.all(railFiles.map((f) => quiet(loadDataFile<RailPack>(f)))),
    ]);
    const railPacks = rails.filter((r) => r !== null);
    const towns = data.places.towns();
    // «s2»: desde que van las bocas de subte (0.182.0); obliga a mandar la lista de nuevo aunque los paquetes no hayan cambiado.
    const key = ['s2', country, country === 'BR' ? brSectors.join(',') : '', towns.length, transport?.generatedAt ?? '', fuel?.generatedAt ?? '', ...railPacks.map((r) => r.generatedAt)].join('|');
    if ((await groupLink.placesKey()).key === key) return;
    await groupLink.setPlaces({ key, text: arrivalPlacesText(country, towns, transport, fuel, railPacks) });
  } catch {
    /* sin paquete del país todavía: se reintenta la próxima vez que arranque el grupo */
  }
}
