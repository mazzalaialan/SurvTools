import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import type { Country } from '@/core/settings/settings';
import { isSplitPack, loadCatalog, mergeSpecies, type OwnSpecies } from '@/modules/species/shared';

/**
 * Paquete de plantas silvestres de cada país (venenosas, comestibles y frutales, con los registros de GBIF): una descarga aparte, como
 * Fauna y Pesca (botón con una hoja en Ajustes → País). Lo arma tools/plants-data/build.mjs en dos archivos que se unen al leerlos
 * (modules/species/shared.ts): el catálogo común `plants-especies.json` y el paquete del país `plants-<PAÍS>.json` (qué plantas, dónde
 * se las vio, nombres locales, origen y las provincias del Catálogo del Cono Sur). Un `plants-AR.json` viejo, con todo adentro, sirve igual.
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

/** Paquete del país partido (versión 2): las plantas con solo lo propio del país. */
export interface PlantsCountryPack {
  version: 2;
  generatedAt: string;
  date: string;
  country: Country;
  catalog: string;
  presenceSource?: { name: string; date: string };
  species: OwnSpecies[];
}

export const PLANTS_COUNTRIES: Country[] = ['AR', 'CL'];
export const PLANTS_CATALOG = 'plants-especies.json';

/**
 * Orden en que se muestran los campos de una ficha (el mismo de tools/plants-data/build.mjs). Los del país (qué hacer, hábitat,
 * temporada y provincias) vienen en su paquete y se ubican acá en su lugar.
 */
export const FIELD_ORDER = [
  'como_reconocerla',
  'partes_toxicas',
  'sintomas',
  'que_hacer',
  'toxica_para_animales',
  'partes_comestibles',
  'como_se_come',
  'precaucion',
  'habitat_distribucion',
  'temporada',
  'en_supervivencia',
  'provincias',
];
const fieldRank = (k: string) => (FIELD_ORDER.includes(k) ? FIELD_ORDER.indexOf(k) : FIELD_ORDER.length);

/**
 * Une el catálogo común y el paquete del país: los campos y las fuentes del país se suman a los de la ficha. Si el catálogo guardado es
 * de antes de que un campo pasara al país (tenía «qué hacer» con el teléfono de Argentina), gana el del paquete: no se repite.
 */
export function mergePlants(catalog: Plant[], pack: PlantsCountryPack): PlantsData {
  const commonById = new Map(catalog.map((c) => [c.id, c]));
  const ownById = new Map(pack.species.map((o) => [o.id, o as Partial<Plant>]));
  return {
    date: pack.date,
    presenceSource: pack.presenceSource,
    species: mergeSpecies(catalog, pack.species).map((p) => {
      const common = commonById.get(p.id)!;
      const own = ownById.get(p.id)!;
      const mine = new Set((own.fields ?? []).map(([k]) => k));
      const fields = [...common.fields.filter(([k]) => !mine.has(k)), ...(own.fields ?? [])].sort((a, b) => fieldRank(a[0]) - fieldRank(b[0]));
      return { ...p, fields, sources: [...common.sources, ...(own.sources ?? [])] };
    }),
  };
}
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
    p = loadDataFile<PlantsData | PlantsCountryPack>(file)
      .then(async (d) => (isSplitPack(d) ? mergePlants((await loadCatalog<Plant>(d.catalog)).species, d as PlantsCountryPack) : (d as PlantsData)))
      .catch(() => {
      cache.delete(file);
      return null;
    });
    cache.set(file, p);
  }
  return p;
}
