import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { isSplitPack, loadCatalog, mergeSpecies, type OwnSpecies } from '@/modules/species/shared';
import type { Country } from '@/core/settings/settings';

/**
 * Hongos de cada país (mortales, tóxicos y comestibles, con los registros de GBIF): docs/HONGOS.md. Van en un archivo aparte
 * (fungi-<PAÍS>.json, tools/fungi-data/build.mjs) que se baja JUNTO con las plantas silvestres (el mismo botón de la hoja en
 * Ajustes → País; ver plantsFiles en emergency/countryDownload.ts).
 *
 * Regla de la sección: los hongos NO son fáciles de identificar y no se comen por una foto. Los comestibles se muestran para
 * reconocerlos y siempre con qué mortales se confunden.
 */
export type FungusGroup = 'deadly' | 'toxic' | 'edible';
export interface Fungus {
  id: string;
  group: FungusGroup;
  name: { es: string; en?: string; pt?: string };
  aka?: string[];
  scientific?: string;
  family?: string;
  origin?: string;
  fields: [string, string][];
  /** `nonCommercial`: fuente de licencia no comercial (INFOR/FAO); el texto es propio y la fuente se marca para una copia paga. */
  sources: { org?: string; title?: string; url?: string; date?: string; license?: string; nonCommercial?: boolean }[];
  confidence?: string;
  image?: string;
  imageCredit?: { author?: string; license?: string; url?: string };
  presence?: Record<string, Record<string, number>>;
  /** Traducción de los textos de la ficha (inglés, portugués): automática, pendiente de revisión por una persona. */
  i18n?: Partial<Record<'en' | 'pt', { fields: Record<string, string>; origin?: string | null }>>;
}
export interface FungiData {
  date: string;
  presenceSource?: { name: string; date: string };
  /** Generalidades con fuente: por qué no hay «trucos», la latencia, qué llevar a la guardia… */
  general: { topic: string; text: string; sources: Fungus['sources'] }[];
  /** Los mismos puntos generales traducidos, en el mismo orden. */
  generalI18n?: Partial<Record<'en' | 'pt', { topic: string; text: string }[]>>;
  species: Fungus[];
}

/**
 * Paquete del país partido (versión 2; tools/fungi-data/build.mjs): los hongos con solo lo propio del país (dónde se los vio, nombres
 * locales, origen) y los puntos generales, que traen los teléfonos del país. La ficha y la foto están en el catálogo común
 * `fungi-especies.json` (modules/species/shared.ts). Un `fungi-AR.json` viejo, con todo adentro, sirve igual.
 */
export interface FungiCountryPack extends Omit<FungiData, 'species'> {
  version: 2;
  generatedAt: string;
  country: Country;
  catalog: string;
  species: OwnSpecies[];
}

export const FUNGI_COUNTRIES: Country[] = ['AR', 'CL'];
export const FUNGI_CATALOG = 'fungi-especies.json';

/** Campos de la ficha en el orden en que se muestran (FIELDS en tools/fungi-data/build.mjs); al unir, los del país vuelven a su lugar. */
export const FIELD_ORDER = [
  'como_reconocerlo',
  'se_confunde_con',
  'sindrome',
  'latencia',
  'sintomas',
  'que_hacer',
  'toxico_para_animales',
  'como_se_come',
  'precaucion',
  'donde_crece',
  'distribucion',
  'temporada',
  'normas',
  'en_supervivencia',
];
const fieldRank = (k: string) => (FIELD_ORDER.includes(k) ? FIELD_ORDER.indexOf(k) : FIELD_ORDER.length);

/**
 * Une el catálogo común y el paquete del país (docs/investigaciones/chile-hongos.md): los campos del país (qué hacer, distribución,
 * temporada, normas) se suman a los de la ficha y, si la ficha ya traía uno con la misma clave (un catálogo guardado viejo, o
 * `donde_crece` de Chile), gana el del país. Lo mismo con las traducciones: la de un campo que el país reemplaza sin traducirlo se
 * descarta, para no mostrar en inglés el teléfono de otro país.
 */
export function mergeFungi(catalog: Fungus[], pack: FungiCountryPack): FungiData {
  const commonById = new Map(catalog.map((c) => [c.id, c]));
  const ownById = new Map(pack.species.map((o) => [o.id, o as Partial<Fungus>]));
  return {
    date: pack.date,
    presenceSource: pack.presenceSource,
    general: pack.general,
    generalI18n: pack.generalI18n,
    species: mergeSpecies(catalog, pack.species).map((f) => {
      const common = commonById.get(f.id)!;
      const own = ownById.get(f.id)!;
      const mine = new Set((own.fields ?? []).map(([k]) => k));
      const fields = [...common.fields.filter(([k]) => !mine.has(k)), ...(own.fields ?? [])].sort((a, b) => fieldRank(a[0]) - fieldRank(b[0]));
      const i18n: Fungus['i18n'] = {};
      for (const l of ['en', 'pt'] as const) {
        const c = common.i18n?.[l];
        const o = own.i18n?.[l];
        if (!c && !o) continue;
        const kept = Object.fromEntries(Object.entries(c?.fields ?? {}).filter(([k]) => !mine.has(k)));
        i18n[l] = { fields: { ...kept, ...(o?.fields ?? {}) }, origin: o?.origin ?? (own.origin === undefined ? c?.origin : null) };
      }
      return { ...f, fields, sources: [...common.sources, ...(own.sources ?? [])], i18n };
    }),
  };
}
export const fungiFile = (country: Country) => `fungi-${country}.json`;

/** Los que pueden matar primero; después los tóxicos y al final los comestibles. */
export const FUNGUS_GROUPS: FungusGroup[] = ['deadly', 'toxic', 'edible'];

const cache = new Map<string, Promise<FungiData | null>>();
export function forgetLoadedFungi(): void {
  cache.clear();
}
export async function hasFungiData(country: Country): Promise<boolean> {
  return FUNGI_COUNTRIES.includes(country) && hasDataFile(fungiFile(country));
}
export function loadFungiData(country: Country): Promise<FungiData | null> {
  if (!FUNGI_COUNTRIES.includes(country)) return Promise.resolve(null);
  const file = fungiFile(country);
  let p = cache.get(file);
  if (!p) {
    p = loadDataFile<FungiData | FungiCountryPack>(file)
      .then(async (d) => (isSplitPack(d) ? mergeFungi((await loadCatalog<Fungus>(d.catalog)).species, d as FungiCountryPack) : (d as FungiData)))
      .catch(() => {
      cache.delete(file);
      return null;
    });
    cache.set(file, p);
  }
  return p;
}

/** Nombre en el idioma de la app (si la ficha no lo tiene, el castellano). */
export const fungusName = (f: Fungus, lang: string) => (lang.startsWith('en') ? f.name.en : lang.startsWith('pt') ? f.name.pt : undefined) ?? f.name.es;

/** Idioma de traducción de los datos para el idioma de la app (null = castellano, el original). */
export const dataLang = (lang: string): 'en' | 'pt' | null => (lang.startsWith('en') ? 'en' : lang.startsWith('pt') ? 'pt' : null);

/** Los campos de la ficha en el idioma de la app; lo que no esté traducido queda en castellano. */
export function fungusFields(f: Fungus, lang: string): [string, string][] {
  const tr = dataLang(lang) ? f.i18n?.[dataLang(lang)!] : undefined;
  return f.fields.map(([k, v]) => [k, tr?.fields[k] || v]);
}
