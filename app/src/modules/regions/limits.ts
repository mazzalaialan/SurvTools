/**
 * Límites de 2.º nivel de un país (departamentos o partidos en Argentina; más adelante comunas, municipios…): `limites-<país>.json`,
 * que arma tools/fauna-data/build.mjs. Es un archivo aparte, propio del país, porque lo usan varias secciones: Fauna (mapa de caza y
 * «en mi zona»), Plantas y Hongos («en mi zona») y Granja (mapa de distribución). Viaja con el paquete de fauna y con el de plantas
 * (modules/emergency/countryDownload.ts): con cualquiera de los dos, esas pantallas andan.
 */
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import type { Country } from '@/core/settings/settings';

/** Un departamento: nombre (como lo usa la fuente oficial), anillos [lon, lat, …] y vecinos como «Región|Departamento». */
export interface Dept {
  name: string;
  rings: number[][];
  neighbors?: string[];
}

export interface LimitsData {
  version: number;
  generatedAt: string;
  country: Country;
  /** Cómo se llaman el 1.º y el 2.º nivel en el país (p. ej. «provincia», «departamento»). */
  levels: [string, string];
  /** Fuente de los límites (crédito visible). */
  source: { name: string; license: string; url?: string; date?: string };
  regions: { name: string; depts: Dept[] }[];
}

export const LIMITS_COUNTRIES: Country[] = ['AR', 'CL'];
export const limitsFile = (country: Country) => `limites-${country}.json`;

const cache = new Map<string, Promise<LimitsData | null>>();

/** Que la próxima lectura vuelva a leer lo guardado (después de bajar o borrar un paquete que los trae). */
export function forgetLoadedLimits(): void {
  cache.clear();
}

export async function hasLimits(country: Country): Promise<boolean> {
  return LIMITS_COUNTRIES.includes(country) && hasDataFile(limitsFile(country));
}

/** Los límites del país, o `null` si no hay. */
export function loadLimits(country: Country): Promise<LimitsData | null> {
  if (!LIMITS_COUNTRIES.includes(country)) return Promise.resolve(null);
  const file = limitsFile(country);
  let p = cache.get(file);
  if (!p) {
    p = loadDataFile<LimitsData>(file).catch(() => {
      cache.delete(file);
      return null;
    });
    cache.set(file, p);
  }
  return p;
}

/** Los departamentos de una región (provincia). */
export const deptsOf = (limits: LimitsData, region: string): Dept[] => limits.regions.find((r) => r.name === region)?.depts ?? [];

/** Un departamento por región y nombre. */
export const findDept = (limits: LimitsData, region: string, dept: string): Dept | undefined => deptsOf(limits, region).find((d) => d.name === dept);

/** Todos los departamentos del país, con su región. */
export const allDepts = (limits: LimitsData): (Dept & { prov: string })[] => limits.regions.flatMap((r) => r.depts.map((d) => ({ prov: r.name, ...d })));

/** ¿El punto cae dentro del anillo [lon, lat, …]? (rayo horizontal; alcanza con los contornos simplificados). */
function inRing(ring: number[], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Región y departamento (partido en Buenos Aires) donde cae un punto, o `null` si está fuera de los cargados. */
export function locateIn(limits: Pick<LimitsData, 'regions'>, lat: number, lon: number): { region: string; dept: string } | null {
  for (const r of limits.regions) for (const d of r.depts) if (d.rings.some((ring) => inRing(ring, lon, lat))) return { region: r.name, dept: d.name };
  return null;
}
