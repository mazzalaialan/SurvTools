import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import type { Country } from '@/core/settings/settings';

/**
 * Paquete de plantas silvestres de cada país (venenosas, comestibles y frutales, con los registros de GBIF): una descarga aparte, como
 * Fauna y Pesca (botón con una hoja en Ajustes → País). Lo arma tools/plants-data/build.mjs en public/data/plants-<PAÍS>.json.
 */
export type PlantGroup = 'poison' | 'edible' | 'fruit';
export interface Plant {
  id: string;
  group: PlantGroup;
  name: { es: string; en?: string; pt?: string };
  aka?: string[];
  scientific?: string;
  family?: string;
  origin?: string;
  fields: [string, string][];
  sources: { org?: string; title?: string; url?: string; date?: string; license?: string; nonCommercial?: boolean }[];
  /** Campos que salen de una fuente de uso no comercial (las provincias del catálogo del Cono Sur): se ocultan en una copia paga. */
  nonCommercialFields?: string[];
  confidence?: string;
  image?: string;
  imageCredit?: { author?: string; license?: string; url?: string };
  /** Fotos extra por parte (fruto, flor, hojas), además de la principal. */
  images?: { image: string; part: 'fruit' | 'flower' | 'leaves'; credit?: { author?: string; license?: string; url?: string } }[];
  presence?: Record<string, Record<string, number>>;
}
export interface PlantsData {
  date: string;
  presenceSource?: { name: string; date: string };
  species: Plant[];
}

export const PLANTS_COUNTRIES: Country[] = ['AR'];
export const plantsFile = (country: Country) => `plants-${country}.json`;

const cache = new Map<string, Promise<PlantsData | null>>();
/** Que la próxima lectura vuelva a leer lo guardado (después de bajar o borrar el paquete). */
export function forgetLoadedPlants(): void {
  cache.clear();
}
export async function hasPlantsData(country: Country): Promise<boolean> {
  return PLANTS_COUNTRIES.includes(country) && hasDataFile(plantsFile(country));
}
export function loadPlantsData(country: Country): Promise<PlantsData | null> {
  if (!PLANTS_COUNTRIES.includes(country)) return Promise.resolve(null);
  const file = plantsFile(country);
  let p = cache.get(file);
  if (!p) {
    p = loadDataFile<PlantsData>(file).catch(() => {
      cache.delete(file);
      return null;
    });
    cache.set(file, p);
  }
  return p;
}
