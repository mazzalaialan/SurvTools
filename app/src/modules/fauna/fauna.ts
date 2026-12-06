/**
 * Datos de la sección Fauna (tools/fauna-data/build.mjs): caza deportiva por provincia (zonas, temporadas, cupos, permisos, áreas
 * protegidas, fuentes) y fichas de las especies. Todo es informativo: la norma vigente manda.
 *
 * Vienen en tres archivos que se unen al leerlos (`mergeFauna`), así el resto de la app ve una sola forma (`FaunaData`):
 * - `fauna-especies.json`: catálogo común a todos los países (ficha, foto, traducciones, UICN). Una sola ficha y una sola foto por
 *   especie: el puma es el mismo en Neuquén y en Aysén;
 * - `fauna-<país>.json`: lo propio del país (qué especies están, dónde se las vio, nombres locales, caza, amenaza nacional);
 * - `limites-<país>.json`: los departamentos (modules/regions/limits.ts), que comparten Plantas, Hongos y Granja.
 * Un teléfono puede tener guardado todavía el `fauna-AR.json` viejo, con todo adentro (versión 1): se usa tal cual hasta que se actualice.
 */
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import type { Country } from '@/core/settings/settings';
import { limitsFile, locateIn, type LimitsData } from '@/modules/regions/limits';
import { commercialPhotos, mergeSpecies, type OwnSpecies } from '@/modules/species/shared';

/** Estado de la norma de caza de la provincia (lo decide quien relevó las fuentes, en tools/fauna-data/status.json). */
export type ProvinceStatus = 'vigente' | 'vieja' | 'prohibida' | 'sin-norma' | 'judicializada';

export interface ZoneSpecies {
  id: string;
  /** Cupo (por día o por excursión: lo aclara `note`). */
  bag?: number;
  sex?: string;
  note?: string;
  /** Temporada propia de la especie, si difiere de la de la zona. */
  from?: string;
  to?: string;
  /** Cupo compartido entre las especies del mismo grupo (p. ej. anátidos). */
  group?: string;
  groupTotal?: number;
  perVehicle?: number;
}

export interface HuntZone {
  id: string;
  name: string;
  /** Límites tal como los describe la norma (por rutas y departamentos: ninguna provincia publica coordenadas). */
  limits?: string;
  /** Texto de la norma (literal o resumido). */
  text?: string;
  methods?: string;
  reserves?: string;
  closed: boolean | null;
  /** Qué departamentos toca la zona según la norma (nombres del IGN). `rest`: qué pasa con los que no nombra. */
  departments?: { total: string[]; partial: Record<string, string>; closed: string[]; rest: 'total' | 'veda' | null; note?: string; approx?: boolean; urban?: Record<string, string>; /** Por qué está en veda (p. ej. pedida por el municipio). */ closedNotes?: Record<string, string> };
  season?: { from?: string; to?: string; note?: string };
  species: ZoneSpecies[];
}

export interface HuntProvince {
  name: string;
  region: string;
  status: ProvinceStatus;
  /** Año de la norma cargada, cuando no es la de este año. */
  normYear?: number;
  /** Aviso destacado (caza judicializada, prohibida, sin norma…). */
  warning?: string;
  zones: HuntZone[];
  /** Departamentos de la provincia (IGN, CC BY 4.0), con sus anillos [lon, lat, …], para el mapa de caza. */
  departments?: { name: string; rings: number[][]; /** Vecinos como «Provincia|Departamento». */ neighbors?: string[] }[];
  permit?: {
    buyUrl?: string;
    infoUrl?: string;
    phone?: string[];
    email?: string[];
    where?: string;
    prices?: { type: string; price: string }[];
    priceDate?: string;
    requirements?: string[];
  };
  protected: { name: string; rule?: string; source?: string }[];
  /** Especies que la norma da como cazables y también como protegidas: se toman como protegidas (no se cazan). */
  protectedSpecies?: { id: string; note: string }[];
  sources: { title: string; org?: string; url?: string; date?: string; validUntil?: string; confidence?: string }[];
}

/** Ficha de una especie. Los campos vienen del relevamiento (texto en español) y pueden faltar. */
export interface FaunaSpecies {
  id: string;
  group: 'mammal' | 'bird' | 'reptile' | 'amphibian' | 'arthropod' | 'shellfish';
  /** Crustáceos y moluscos: su ficha completa (reglas y marea roja) está en Pesca. */
  fishLink?: string;
  redTide?: boolean;
  invasive?: boolean;
  nombre: { es: string; en?: string; pt?: string };
  otros_nombres?: string[];
  cientifico?: string;
  origen?: string;
  image?: string;
  /** Categoría nacional de amenaza (p. ej. «Amenazada»): la caza no está permitida en ningún lado. */
  threatened?: string;
  /** Especie protegida que no se caza en ningún lado (amenazada o monumento natural): se muestra para reconocerla. */
  protectedOnly?: boolean;
  /** Monumento natural (nacional o provincial), con su norma. */
  naturalMonument?: string;
  /** Por qué está en la lista (p. ej. «se confunde con el guazuncho»). */
  whyListed?: string;
  /** Aprovechamiento regulado (solo programas o cupos habilitados, no caza deportiva), p. ej. el lagarto overo. */
  regulated?: boolean;
  /** Venenosa (yarará, cascabel, coral): se marca y la ficha muestra qué hacer ante una mordedura. */
  venomous?: boolean;
  /** Registros de GBIF por provincia y departamento (nombres del IGN): dónde se la vio. */
  presence?: Record<string, Record<string, number>>;
  /** Enfermedad que transmite (vinchuca, mosquitos, garrapatas): cómo se contagia, síntomas y prevención (fuente oficial). */
  vector?: string;
  /** Primeros auxilios ante una mordedura (fuente oficial). */
  bite?: string;
  [field: string]: unknown;
}

export interface FaunaData {
  version: number;
  generatedAt: string;
  provinces: HuntProvince[];
  species: FaunaSpecies[];
  /** De dónde salen los registros de «Dónde se encuentra» y cuándo se consultaron. */
  presenceSource?: { name: string; date: string };
}

/** Catálogo común de especies (`fauna-especies.json`): lo que no depende del país. */
export interface FaunaCatalog {
  version: number;
  generatedAt: string;
  species: FaunaSpecies[];
}

/** Paquete de un país (`fauna-<país>.json`, versión 2): las provincias sin sus límites y, por especie, solo los campos del país. */
export interface FaunaCountryPack {
  version: 2;
  generatedAt: string;
  country: Country;
  catalog: string;
  limits: string;
  provinces: HuntProvince[];
  species: (Partial<FaunaSpecies> & { id: string })[];
  presenceSource?: { name: string; date: string };
}

export const FAUNA_COUNTRIES: Country[] = ['AR', 'CL'];

/**
 * Encuadre de los mapas del país (oeste, norte, sur, este) y la latitud con que se corrige el ancho. Deja afuera las islas lejanas, que
 * achicarían todo lo demás: Malvinas en el mapa base de Argentina; Pascua y Juan Fernández en Chile (siguen en las listas para elegir).
 */
export interface MapFrame {
  w: number;
  n: number;
  s: number;
  e: number;
  lat: number;
}
export const MAP_FRAME: Partial<Record<Country, MapFrame>> = {
  AR: { w: -74, n: -21.7, s: -55.2, e: -53.5, lat: 38 },
  CL: { w: -76, n: -17.4, s: -56, e: -66.3, lat: 37 },
};

/** ¿Algún punto del anillo [lon, lat, …] cae dentro del encuadre? Sin encuadre, sí. */
export function ringInFrame(ring: number[], f: MapFrame | undefined): boolean {
  if (!f) return true;
  for (let i = 0; i < ring.length; i += 2) if (ring[i]! >= f.w && ring[i]! <= f.e && ring[i + 1]! >= f.s && ring[i + 1]! <= f.n) return true;
  return false;
}

/** Recuadro de los anillos de unos departamentos (sin los que quedan fuera del encuadre), con la corrección del ancho por la latitud. */
export function deptsBox(depts: { rings: number[][] }[], frame?: MapFrame): { w: number; e: number; s: number; n: number; k: number } {
  let w = 180, e = -180, s = 90, n = -90;
  for (const d of depts)
    for (const r of d.rings) {
      if (!ringInFrame(r, frame)) continue;
      for (let i = 0; i < r.length; i += 2) {
        w = Math.min(w, r[i]!); e = Math.max(e, r[i]!); s = Math.min(s, r[i + 1]!); n = Math.max(n, r[i + 1]!);
      }
    }
  return { w, e, s, n, k: Math.cos((((s + n) / 2) * Math.PI) / 180) };
}
export const faunaFile = (country: Country) => `fauna-${country}.json`;
export const FAUNA_CATALOG = 'fauna-especies.json';

/** ¿Es el paquete del país separado (versión 2) o el viejo, con todo adentro? */
export const isCountryPack = (d: FaunaData | FaunaCountryPack): d is FaunaCountryPack => d.version === 2;

/**
 * Une el catálogo común, el paquete del país y sus límites en la forma de siempre. Las especies quedan en el orden del paquete del país
 * y cada una lleva la ficha común con lo del país encima; del estado de conservación, la UICN (común) va primero y después lo nacional.
 * Las fuentes del país (p. ej. las del hábitat en Chile) se suman al final de las comunes.
 */
export function mergeFauna(catalog: FaunaCatalog, pack: FaunaCountryPack, limits: LimitsData | null): FaunaData {
  const species = commercialPhotos(mergeSpecies(catalog.species, pack.species as OwnSpecies[], { nested: ['estado_conservacion'], append: ['fuentes'] }));
  const depts = new Map((limits?.regions ?? []).map((r) => [r.name, r.depts]));
  const provinces = pack.provinces.map((p) => (depts.has(p.name) ? { ...p, departments: depts.get(p.name) } : p));
  return { version: pack.version, generatedAt: pack.generatedAt, provinces, species, presenceSource: pack.presenceSource };
}

const cache = new Map<string, Promise<FaunaData | null>>();

/** Que la próxima lectura vuelva a leer lo guardado (después de bajar o borrar el paquete de fauna). */
export function forgetLoadedFauna(): void {
  cache.clear();
}

export async function hasFaunaData(country: Country): Promise<boolean> {
  return FAUNA_COUNTRIES.includes(country) && hasDataFile(faunaFile(country));
}

/** Los datos de fauna del país (se bajan la primera vez y quedan guardados), o `null` si no hay. */
export function loadFaunaData(country: Country): Promise<FaunaData | null> {
  if (!FAUNA_COUNTRIES.includes(country)) return Promise.resolve(null);
  const file = faunaFile(country);
  let p = cache.get(file);
  if (!p) {
    p = loadDataFile<FaunaData | FaunaCountryPack>(file)
      .then(async (d) => {
        if (!isCountryPack(d)) return d;
        const [catalog, limits] = await Promise.all([loadDataFile<FaunaCatalog>(d.catalog || FAUNA_CATALOG), loadDataFile<LimitsData>(d.limits || limitsFile(country)).catch(() => null)]);
        return mergeFauna(catalog, d, limits);
      })
      .catch(() => {
      cache.delete(file);
      return null;
    });
    cache.set(file, p);
  }
  return p;
}

/** Color del mapa para cada estado (variables del tema; el rojo es para «prohibida», el naranja para «judicializada»). */
export const STATUS_COLOR: Record<ProvinceStatus, string> = {
  vigente: 'var(--ok)',
  vieja: 'var(--warn)',
  judicializada: 'var(--fauna-legal, #e08a2c)',
  prohibida: 'var(--danger)',
  'sin-norma': 'var(--text-muted)',
};

/** Orden de los estados en la leyenda. */
export const STATUSES: ProvinceStatus[] = ['vigente', 'vieja', 'judicializada', 'prohibida', 'sin-norma'];

export const provinceSlug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

export function provinceBySlug(data: FaunaData, slug: string): HuntProvince | undefined {
  return data.provinces.find((p) => provinceSlug(p.name) === slug);
}

export function speciesById(data: FaunaData, id: string): FaunaSpecies | undefined {
  return data.species.find((s) => s.id === id);
}

export function faunaName(sp: FaunaSpecies | undefined, id: string, lang: string): string {
  if (!sp) return id.replace(/-/g, ' ');
  const n = sp.nombre;
  return (lang.startsWith('en') ? n.en : lang.startsWith('pt') ? n.pt : undefined) ?? n.es;
}

/** Provincias donde hay alguna zona con esa especie, con la zona. */
export function whereHunted(data: FaunaData, id: string): { province: HuntProvince; zone: HuntZone; rule: ZoneSpecies }[] {
  return data.provinces.flatMap((p) => p.zones.flatMap((z) => z.species.filter((s) => s.id === id).map((rule) => ({ province: p, zone: z, rule }))));
}

/** Texto de un campo de la ficha: acepta texto o un objeto de textos (p. ej. `como_reconocerla` de las aves). */
export function fieldText(v: unknown): { label?: string; text: string }[] {
  if (typeof v === 'string') return v.trim() ? [{ text: v }] : [];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string').map((text) => ({ text }));
  if (v && typeof v === 'object')
    return Object.entries(v as Record<string, unknown>).flatMap(([label, x]) => (typeof x === 'string' && x.trim() ? [{ label, text: x }] : []));
  return [];
}

export type DeptState = 'total' | 'partial' | 'urban' | 'closed' | 'unknown';

/** Estado de un departamento para una zona: habilitado entero, en parte, en veda o sin dato. */
export function deptState(zone: HuntZone | undefined, name: string): { state: DeptState; text?: string } {
  const d = zone?.departments;
  if (!d) return { state: 'unknown' };
  if (d.closed.includes(name)) return { state: 'closed', text: d.closedNotes?.[name] };
  if (d.urban && name in d.urban) return { state: 'urban', text: d.urban[name] };
  if (d.total.includes(name)) return { state: 'total' };
  if (name in d.partial) return { state: 'partial', text: d.partial[name] };
  if (d.rest === 'total') return { state: 'total' };
  if (d.rest === 'veda') return { state: 'closed' };
  return { state: 'unknown' };
}

/** Provincia y departamento (partido en Buenos Aires) donde cae un punto, o `null` si está fuera de los cargados. */
export function locateDept(data: FaunaData, lat: number, lon: number): { province: HuntProvince; dept: string } | null {
  const hit = locateIn({ regions: data.provinces.map((p) => ({ name: p.name, depts: p.departments ?? [] })) }, lat, lon);
  const province = hit && data.provinces.find((p) => p.name === hit.region);
  return province ? { province, dept: hit.dept } : null;
}

/** ¿La caza de esta especie no está permitida en ningún lado? (amenazada en la categorización nacional o protegida). */
export const isBanned = (sp: FaunaSpecies): boolean => !!sp.threatened || !!sp.protectedOnly;
