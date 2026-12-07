import type { BrSector, Country } from '@/core/settings/settings';
import { BR_SECTOR_IDS } from '@/modules/emergency/sectors';

/**
 * Zonas con paquete propio de senderos (`trails-<zona>.json`) y de cerros, pasos, glaciares y lagos (`geo-<zona>.json`): un país, o un
 * sector en Brasil (como los demás datos de Brasil, ver emergency/sectors.ts). Los arman tools/osm-index/countries.sh y brazil.sh.
 */
export const PACK_AREAS: string[] = ['AR', 'CL', 'UY', 'PY', 'BO', 'PE', ...BR_SECTOR_IDS.map((id) => `BR-${id}`)];

/**
 * Zonas que baja un país: la suya; Argentina y Chile, las dos (por la cordillera); Brasil, los sectores elegidos. Lo que no tenga archivo
 * lo filtra quien llama (por el peso en data-sizes.json).
 */
export function areasOf(country: Country, brSectors: BrSector[] = []): string[] {
  if (country === 'AR' || country === 'CL') return ['AR', 'CL'];
  if (country === 'BR') return brSectors.map((id) => `BR-${id}`);
  return [country];
}

/**
 * Pasos internacionales oficiales de Argentina (Ministerio de Seguridad Nacional, CC BY 4.0; tools/emergency-data/passes-ar.mjs): rellenan
 * los que OpenStreetMap no marca como paso (Cristo Redentor, Jama, los puentes del Litoral). Un archivo para Argentina y sus cinco vecinos.
 */
export const PASSES_FILE = 'passes-AR.json';
export const PASSES_COUNTRIES: Country[] = ['AR', 'CL', 'UY', 'PY', 'BO', 'BR'];
