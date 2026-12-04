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

export const FAUNA_COUNTRIES: Country[] = ['AR'];
export const faunaFile = (country: Country) => `fauna-${country}.json`;
export const FAUNA_CATALOG = 'fauna-especies.json';

/** ¿Es el paquete del país separado (versión 2) o el viejo, con todo adentro? */
export const isCountryPack = (d: FaunaData | FaunaCountryPack): d is FaunaCountryPack => d.version === 2;

/**
 * Une el catálogo común, el paquete del país y sus límites en la forma de siempre. Las especies quedan en el orden del paquete del país
 * y cada una lleva la ficha común con lo del país encima; del estado de conservación, la UICN (común) va primero y después lo nacional.
 */
export function mergeFauna(catalog: FaunaCatalog, pack: FaunaCountryPack, limits: LimitsData | null): FaunaData {
  const byId = new Map(catalog.species.map((s) => [s.id, s]));
  const species = pack.species.flatMap((own) => {
    const common = byId.get(own.id);
    if (!common) return [];
    const merged: FaunaSpecies = { ...common, ...own };
    const ec = common.estado_conservacion, ecOwn = own.estado_conservacion;
    if (ec && typeof ec === 'object' && ecOwn && typeof ecOwn === 'object') merged.estado_conservacion = { ...ec, ...ecOwn };
    return [merged];
  });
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

/**
 * Las fotos que nombran los paquetes de fauna guardados, de todos los países: son las que se bajan (core/storage/packPhotos.ts). Una
 * especie que está en dos países tiene una sola foto y se baja una vez. `null` si algún paquete guardado no se pudo leer (entonces no
 * se sabe cuáles hacen falta y no se filtra ni se borra nada).
 */
export async function faunaPhotoNames(): Promise<Set<string> | null> {
  // Se lee lo guardado (no lo ya unido en memoria, que puede ser de antes de actualizar), sin unir todo: solo ids e imágenes.
  const out = new Set<string>();
  let catalog: Map<string, string | undefined> | null = null;
  for (const c of FAUNA_COUNTRIES) {
    if (!(await hasFaunaData(c))) continue;
    const d = await loadDataFile<FaunaData | FaunaCountryPack>(faunaFile(c)).catch(() => null);
    if (!d) return null;
    if (!isCountryPack(d)) {
      for (const sp of d.species) if (sp.image) out.add(sp.image);
      continue;
    }
    if (!catalog) {
      const cat = await loadDataFile<FaunaCatalog>(d.catalog || FAUNA_CATALOG).catch(() => null);
      if (!cat) return null;
      catalog = new Map(cat.species.map((s) => [s.id, s.image]));
    }
    for (const sp of d.species) {
      const img = catalog.get(sp.id);
      if (img) out.add(img);
    }
  }
  return out;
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
