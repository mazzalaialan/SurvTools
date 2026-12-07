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
 * Pasos internacionales oficiales que rellenan los que OpenStreetMap no marca como paso (Cristo Redentor, Jama, los puentes del Litoral):
 * - `passes-AR.json`: los 155 de Argentina con sus cinco vecinos (Ministerio de Seguridad Nacional, CC BY 4.0; tools/emergency-data/passes-ar.mjs).
 * - `passes-CL.json`: los de Chile con Perú y Bolivia (Unidad de Pasos Fronterizos de Chile; tools/emergency-data/passes-cl.mjs).
 * - `passes-BR.json` y `passes-PE.json`: los de Brasil (Receita Federal) y Perú (Migraciones) con los demás vecinos
 *   (tools/emergency-data/passes-br-pe.mjs), y `passes-PY.json`, el de Paraguay con Bolivia (Migraciones de Paraguay; la misma herramienta).
 * Cada archivo, con los países que lo bajan.
 */
export const PASS_FILES: Record<string, Country[]> = {
  'passes-AR.json': ['AR', 'CL', 'UY', 'PY', 'BO', 'BR'],
  'passes-CL.json': ['CL', 'PE', 'BO'],
  'passes-BR.json': ['BR', 'BO', 'PE', 'PY', 'UY'],
  'passes-PE.json': ['PE', 'BO', 'BR'],
  'passes-PY.json': ['PY', 'BO'],
};
