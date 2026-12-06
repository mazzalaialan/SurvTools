import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { commercialPhotos, isSplitPack, loadCatalog, mergeSpecies, type OwnSpecies } from '@/modules/species/shared';
import type { Country } from '@/core/settings/settings';

/**
 * Pesca (ver docs/PESCA.md): qué peces se pueden pescar en cada tramo de río o lago, con su veda, cupo y talla, y las carnadas
 * orientativas de cada especie. Los datos salen del reglamento de pesca vigente (normativa pública, con atribución) y los tramos
 * se ubicaron a mano sobre los ríos de OpenStreetMap (ODbL). Todo es **informativo**: la app siempre remite al reglamento vigente.
 * Un archivo por país (`fish-<CC>.json`) que se baja con los demás datos del país y sirve sin conexión.
 */

/** Modalidades de pesca que nombra el reglamento. */
export type Modality = 'fly' | 'spinning' | 'trolling' | 'bait' | 'boat' | 'shore';

export interface FishSource {
  id: string;
  name: string;
  url: string;
  license: string;
  date: string;
}

export interface FishSpecies {
  id: string;
  scientific: string;
  native: boolean;
  name: { es: string; en?: string; pt?: string };
  /** Ambiente: aguas continentales (ríos, lagos, lagunas y embalses, dulces o salobres) y/o mar (costa, estuario, embarcado). */
  habitat?: ('continental' | 'marine')[];
  /** Otros nombres comunes regionales («patí blanco», «patí canal»…), para mostrarlos y para el buscador. */
  aka?: string[];
  /** Tamaño típico en la región (texto propio, p. ej. «30–50 cm»). */
  size?: string;
  /** Resumen propio de la dieta. */
  diet?: string;
  bestSeason?: string;
  bestTime?: string;
  /** Imagen del pez (ilustración o foto con licencia libre, en `public/fish/`), con su crédito. */
  image?: FishImage;
  /** Riesgo al manipularlo (dientes, púas, aguijón) y cómo agarrarlo. */
  danger?: { level?: string; text: string };
  /** Para una emergencia de supervivencia (cuando ya no rigen los reglamentos): carnadas naturales según lo que come y un consejo. */
  survival?: { baits: string[]; tip?: string };
  /** Carnadas orientativas (tabla propia de VikArg: dieta de FishBase y experiencia de pescadores). */
  baits?: { natural?: string[]; lures?: string[]; fly?: string[]; confidence?: 'high' | 'medium' | 'low' };
}

/** Reglas para una especie en un tramo. `limit` 0 = solo devolución. */
export interface SectorSpecies {
  id: string;
  limit?: number | null;
  minSizeCm?: number | null;
  maxSizeCm?: number | null;
  /** Prohibida todo el año (pacú y manguruyú en Santa Fe, veda absoluta de la CARU…). */
  forbidden?: boolean;
  /** Vedas de la especie que se repiten cada año («MM-DD»). */
  closures?: { from: string; to: string }[];
  /** Aclaración de la norma para esta especie. */
  note?: string;
  /** El dato sale de la autoridad citada en prensa o de una fuente secundaria, no del texto oficial. */
  unconfirmed?: boolean;
  /** Desde esta fecha («AAAA-MM-DD»), solo devolución («A partir del 02/05/2027: devolución obligatoria…»). */
  releaseFrom?: string;
  /** Hasta esta fecha («AAAA-MM-DD», sin incluirla), solo devolución (Tierra del Fuego: la arco iris hasta el 01/01/2027). */
  releaseUntil?: string;
  /** El cupo es en total para varias especies («1 trucha», «2 salmónidos»), no uno por especie. */
  groupLimit?: boolean;
  /**
   * Temporada propia de la especie en el tramo, cuando no es la del tramo (Chile: salmónidos del segundo viernes de noviembre al primer
   * domingo de mayo, pejerrey del 16 de diciembre al 15 de agosto, percatrucha del 1 de enero al 15 de abril). Fuera de ella, en veda.
   */
  season?: Season;
  /** Períodos que se repiten cada año en que la especie va solo con devolución (Aysén: del 12 de octubre al 9 de noviembre…). */
  releaseWindows?: { from: string; to: string }[];
}

/**
 * ¿Venció la norma cargada? Cada tramo (y cada bloque de un ambiente compartido) trae `validUntil`: pasada esa fecha, si el paquete no se
 * actualizó con la norma nueva, no se muestran reglas viejas como si valieran: se dice «Sin regla específica encontrada» y que se consulte
 * la norma vigente. El servidor vigila las normas (server/src/fishing/watch.ts) y avisa si cambió la fuente o no apareció la nueva.
 */
export function rulesExpired(x: { validUntil?: string }, now: Date = new Date()): boolean {
  if (!x.validUntil) return false;
  const [y, m, d] = x.validUntil.split('-').map(Number);
  return now > new Date(y!, m! - 1, d!, 23, 59, 59);
}

/** ¿Ya rige la devolución obligatoria por fecha? */
export function releaseActive(sp: SectorSpecies, now: Date = new Date()): boolean {
  const day = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y!, m! - 1, d!);
  };
  if (sp.releaseUntil && now < day(sp.releaseUntil)) return true;
  if (sp.releaseWindows?.some((w) => seasonStatus(w, now).state === 'open')) return true;
  return !!sp.releaseFrom && now >= day(sp.releaseFrom);
}

/** ¿Está la especie en veda hoy? Devuelve hasta cuándo, si está. */
export function speciesClosedUntil(sp: SectorSpecies, now: Date = new Date()): Date | null {
  if (sp.season) {
    const st = seasonStatus(sp.season, now);
    if (st.state === 'closed' && st.from) return st.from;
  }
  for (const c of sp.closures ?? []) {
    const st = seasonStatus({ from: c.from, to: c.to }, now);
    if (st.state === 'open' && st.until) return st.until;
  }
  return null;
}

/** Veda total del tramo vigente hoy (fechas «AAAA-MM-DD» o «MM-DD»), si hay. */
export function sectorClosure(s: Pick<FishSector, 'closures'>, now: Date = new Date()): { until: Date; note?: string } | null {
  for (const c of s.closures ?? []) {
    const st = seasonStatus({ from: c.from, to: c.to }, now);
    if (st.state === 'open' && st.until) return { until: st.until, note: c.note };
  }
  return null;
}

/**
 * Temporada: fechas «MM-DD» (se repiten cada año) o «AAAA-MM-DD» (una temporada concreta). Sin fechas = todo el año. Un día de la semana
 * del mes se escribe como regla y se calcula cada año (Chile, DS 320/1981): «11-fri2» es el segundo viernes de noviembre, «05-sun1» el
 * primer domingo de mayo y «05-sunL» el último domingo de mayo.
 */
export interface Season {
  from?: string;
  to?: string;
  allYear?: boolean;
  /** Otros períodos abiertos («y durante octubre de 2027»). */
  also?: { from: string; to: string }[];
}

/** Filtro de ambiente de la lista de peces. */
export type HabitatFilter = 'all' | 'continental' | 'marine';
export const habitatOf = (sp: FishSpecies): ('continental' | 'marine')[] => sp.habitat ?? ['continental'];
export const matchesHabitat = (sp: FishSpecies, f: HabitatFilter): boolean => f === 'all' || habitatOf(sp).includes(f);

export interface FishSector {
  /** Lugar de pesca de mar (costa atlántica): se muestran las mareas del puerto más cercano. */
  marine?: boolean;
  /** Ambiente continental de agua salobre o salada (laguna Mar Chiquita, La Salina…). */
  brackish?: boolean;
  /** Aviso fijo de la jurisdicción para todos sus tramos (p. ej. especies vedadas que no son peces: cangrejos en Mendoza). */
  alert?: string;
  /** Hasta cuándo vale la norma cargada (ver `rulesExpired`). */
  validUntil?: string;
  id: string;
  region: string;
  /** Nombre del río, arroyo o lago. */
  water: string;
  /** Descripción del tramo tal como la da el reglamento («desde … hasta …»). */
  name: string;
  geometry: { type: 'LineString'; coordinates: [number, number][] } | { type: 'MultiLineString'; coordinates: [number, number][][] } | { type: 'Polygon'; coordinates: [number, number][][] } | { type: 'MultiPolygon'; coordinates: [number, number][][][] };
  season?: Season;
  modality?: Modality[];
  catchAndRelease?: boolean;
  species: SectorSpecies[];
  /** Prohibiciones y aclaraciones del reglamento para este tramo (el texto literal). */
  notes?: string;
  /** Pesca no autorizada en este tramo (todo el año). */
  closed?: boolean;
  /** Vedas totales del tramo con fecha (p. ej. la veda de Misiones en el Paraná). */
  closures?: { from: string; to: string; note?: string }[];
  /** La ubicación del tramo es aproximada (qué se aproximó). */
  approx?: string;
  /**
   * Ambiente compartido entre jurisdicciones: el reglamento de cada una, con a quién pertenece (la ficha los muestra todos). En ese
   * caso `species` junta las especies de todas, con la regla más estricta, para el mapa y las listas.
   */
  rules?: (Partial<Omit<FishSector, 'rules' | 'geometry' | 'water' | 'id'>> & { region: string; regionName: string; species: SectorSpecies[] })[];
  source: string;
  /** Página, artículo o anexo del reglamento. */
  ref?: string;
}

/** Un permiso de pesca de la jurisdicción (tipo, quién, precio). */
export interface FishPermit {
  type: string;
  who?: string;
  price?: string;
}

export interface FishZone {
  id: string;
  name: { es: string; en?: string; pt?: string };
}

export interface FishRegion {
  /** Hasta cuándo vale la norma cargada. */
  validUntil?: string;
  id: string;
  name: string;
  /** Zona (cuenca) a la que pertenece: Patagonia, Litoral… */
  zone?: string;
  /** Cómo sacar el permiso de pesca: tipos y precios, enlace oficial de compra y otros lugares de venta. */
  /** `legal`: avisos legales de la autoridad (p. ej. que pescar sin licencia es infracción), destacados en la tarjeta del permiso. */
  permit?: { legal?: string[]; items: FishPermit[]; extra?: string[]; buyUrl?: string; infoUrl?: string; phone?: string[]; email?: string[]; where?: string; requirements?: string; source?: string; date?: string };
  /** Reglas generales de la jurisdicción (texto del reglamento, resumido). */
  rules?: string[];
  season?: Season;
  source: string;
}

/** Un crustáceo o molusco (cangrejo, camarón, almeja, mejillón…), con los textos del relevamiento en español. */
export interface ShellfishSpecies {
  id: string;
  grupo: 'crustacean' | 'mollusc' | 'echinoderm' | 'tunicate';
  agua: 'dulce' | 'mar' | 'ambas';
  invasora?: boolean;
  /** Bivalvo o caracol que acumula la toxina de la marea roja. */
  marea_roja?: boolean;
  nombre: { es: string; en?: string; pt?: string };
  cientifico?: string;
  origen?: string;
  image?: string;
  imageCredit?: { author?: string; license?: string; url?: string };
  [field: string]: unknown;
}

/** Tipo de área del mapa de pesca (Chile): AMERB, parque marino, reserva marina, área costera de usos múltiples o caleta artesanal. */
export type FishAreaKind = 'amerb' | 'park' | 'reserve' | 'multiuse' | 'caleta';

/**
 * Capa de áreas del mapa (tools/fishing-data/build-cl.mjs): no son tramos, así que no entran en las listas de aguas ni en la búsqueda
 * por pez. El texto legal de cada tipo va una sola vez en `kinds`; cada área lleva solo lo suyo.
 */
export interface FishAreas {
  kinds: Partial<Record<FishAreaKind, { closed?: boolean; text: string; source: string }>>;
  items: {
    /** Repetido en las partes de un área de varios polígonos: al tocar cualquiera sale la misma. */
    id: string;
    kind: FishAreaKind;
    name: string;
    region?: string;
    /** Lo propio del área (organización, recursos, decreto, lo que desembarca la caleta). */
    details?: string;
    /** Tramo con los peces y las reglas que valen ahí (la costa de la región, en las caletas). */
    sector?: string;
    /** Las caletas son un punto: el mapa dibuja un círculo chico alrededor. */
    geometry: { type: 'Polygon'; coordinates: [number, number][][] } | { type: 'Point'; coordinates: [number, number] };
  }[];
}

export interface FishData {
  version: number;
  /** AMERB, áreas marinas protegidas y caletas (solo Chile). */
  areas?: FishAreas;
  /** País del paquete (los paquetes de una sola pieza no lo traen: son de Argentina). */
  country?: Country;
  generatedAt: string;
  /** Nombre de la temporada del reglamento (p. ej. «2025/2026»). */
  seasonLabel?: string;
  /** Zonas por cuenca (la app muestra lo de la zona donde estás). */
  zones?: FishZone[];
  sources: FishSource[];
  species: FishSpecies[];
  regions: FishRegion[];
  sectors: FishSector[];
  /** Crustáceos y moluscos: fichas, reglas por jurisdicción y marea roja (tools/fishing-data/shellfish.mjs). */
  shellfish?: {
    species: ShellfishSpecies[];
    rules: { jurisdiction: string; rules: { species: string[]; topic?: string; summary: string; norm?: string; article?: string; date?: string; url?: string }[] }[];
    redTide: { text: string; status: { jurisdiction: string; status: string; url?: string; date?: string }[]; agencies: { name: string; role?: string; pages: string[] }[]; date: string };
  };
}

export const fishFile = (country: Country) => `fish-${country}.json`;
export const FISH_CATALOG = 'fish-especies.json';

/**
 * Paquete del país partido (versión 2; tools/fishing-data/split.mjs): zonas, tramos, normas y permisos, y de cada pez solo lo propio del
 * país (nombres locales, si es nativo). La ficha y la foto están en el catálogo común `fish-especies.json`; las de los crustáceos y
 * moluscos, en el de Fauna (`fauna-especies.json`, foto en public/fauna/), sin repetirlas (modules/species/shared.ts).
 */
export interface FishCountryPack extends Omit<FishData, 'species' | 'shellfish'> {
  version: 2;
  country: Country;
  catalog: string;
  species: OwnSpecies[];
  shellfish?: Omit<NonNullable<FishData['shellfish']>, 'species'> & { catalog: string; species: OwnSpecies[] };
}

/** Une el catálogo de peces, el de Fauna (para los mariscos) y el paquete del país en la forma de siempre. */
/** Foto de un pez con su crédito. `nonCommercial`: licencia no comercial; en una copia paga va `commercial` (la libre) o ninguna. */
export interface FishImage {
  file: string;
  credit: string;
  license: string;
  url: string;
  nonCommercial?: boolean;
  commercial?: Omit<FishImage, 'commercial' | 'nonCommercial'>;
}

export function mergeFish(fish: FishSpecies[], fauna: ShellfishSpecies[] | null, pack: FishCountryPack): FishData {
  const { catalog: _c, shellfish, species, ...rest } = pack;
  const out: FishData = { ...rest, species: commercialPhotos(mergeSpecies(fish, species)) };
  if (shellfish) {
    const { catalog: _f, species: own, ...sh } = shellfish;
    out.shellfish = { ...sh, species: commercialPhotos(mergeSpecies(fauna ?? [], own, { nested: ['estado_conservacion'] })) };
  }
  return out;
}

/** Dirección de la foto de un marisco: la de Fauna (una sola para las dos secciones); la de Pesca si viene de un paquete viejo. */
export const shellfishPhoto = (image: string) => `${import.meta.env.BASE_URL}${image.startsWith('shellfish-') ? 'fish' : 'fauna'}/${image}`;

/** Países con datos de pesca (los demás muestran «todavía no hay datos»). */
export const FISH_COUNTRIES: Country[] = ['AR', 'CL'];

const cache = new Map<string, Promise<FishData | null>>();

/** Los datos de pesca del país, o `null` si no se bajaron o no hay. */
/** Que la próxima lectura vuelva a leer lo guardado (después de bajar o borrar el paquete de pesca). */
export function forgetLoadedFish(): void {
  cache.clear();
}

export function loadFishData(country: Country): Promise<FishData | null> {
  if (!FISH_COUNTRIES.includes(country)) return Promise.resolve(null);
  const file = fishFile(country);
  let p = cache.get(file);
  if (!p) {
    p = (async () => {
      try {
        const d = await loadDataFile<FishData | FishCountryPack>(file);
        if (!isSplitPack(d)) return { ...(d as FishData), species: commercialPhotos((d as FishData).species) };
        const pack = d as FishCountryPack;
        const [fish, fauna] = await Promise.all([loadCatalog<FishSpecies>(pack.catalog), pack.shellfish ? loadCatalog<ShellfishSpecies>(pack.shellfish.catalog) : null]);
        return mergeFish(fish.species, fauna?.species ?? null, pack);
      } catch {
        // Sin el archivo guardado y sin conexión: se reintenta la próxima vez.
        cache.delete(file);
        return null;
      }
    })();
    cache.set(file, p);
  }
  return p;
}

export async function hasFishData(country: Country): Promise<boolean> {
  return FISH_COUNTRIES.includes(country) && hasDataFile(fishFile(country));
}

// --- Temporada ------------------------------------------------------------------------------------------------------------------

export type SeasonStatus = { state: 'open'; until?: Date } | { state: 'closed'; from?: Date } | { state: 'forbidden' } | { state: 'unknown' };

/** Fecha local a medianoche. */
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** «MM-<día><n>» (n de 1 a 5, o «L» para el último) → la fecha de ese año. `null` si no es una regla. */
export function nthWeekday(md: string, year: number): Date | null {
  const m = /^(\d{2})-(sun|mon|tue|wed|thu|fri|sat)([1-5L])$/.exec(md);
  if (!m) return null;
  const month = Number(m[1]);
  const wd = WEEKDAYS.indexOf(m[2]!);
  if (m[3] === 'L') {
    const last = day(year, month + 1, 0);
    return day(year, month, last.getDate() - ((last.getDay() - wd + 7) % 7));
  }
  const first = day(year, month, 1);
  return day(year, month, 1 + ((wd - first.getDay() + 7) % 7) + (Number(m[3]) - 1) * 7);
}

function parse(s: string, year: number): Date {
  const rule = nthWeekday(s, year);
  if (rule) return rule;
  const p = s.split('-').map(Number);
  return p.length === 3 ? day(p[0]!, p[1]!, p[2]!) : day(year, p[0]!, p[1]!);
}

/**
 * ¿Está abierta la temporada en `now`? Con fechas «MM-DD» la temporada se repite cada año y puede cruzar el año (noviembre a
 * mayo). Devuelve hasta cuándo sigue abierta o desde cuándo abre; el último día cuenta como abierto.
 */
export function seasonStatus(season: Season | undefined, now: Date = new Date()): SeasonStatus {
  if (!season) return { state: 'unknown' };
  // Con otros períodos (p. ej. «y durante octubre»): abierta si alguno lo está; si no, en veda hasta el próximo que abra.
  if (season.also?.length) {
    const all = [{ from: season.from, to: season.to }, ...season.also].map((p) => seasonStatus({ from: p.from, to: p.to }, now));
    const open = all.find((x) => x.state === 'open');
    if (open) return open;
    const next = all.filter((x): x is { state: 'closed'; from: Date } => x.state === 'closed' && !!x.from).sort((a, b) => a.from.getTime() - b.from.getTime())[0];
    return next ?? { state: 'closed' };
  }
  if (season.allYear) return { state: 'open' };
  if (!season.from || !season.to) return { state: 'unknown' };
  const today = day(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const fixed = season.from.split('-').length === 3;
  if (fixed) {
    const from = parse(season.from, 0);
    const to = parse(season.to, 0);
    if (today < from) return { state: 'closed', from };
    if (today > to) return { state: 'closed' };
    return { state: 'open', until: to };
  }
  const y = today.getFullYear();
  // Se prueban la temporada que empezó el año pasado y la de este año (por las que cruzan el año).
  for (const start of [y - 1, y]) {
    const from = parse(season.from, start);
    let to = parse(season.to, start);
    if (to < from) to = parse(season.to, start + 1);
    if (today >= from && today <= to) return { state: 'open', until: to };
  }
  let next = parse(season.from, y);
  if (next < today) next = parse(season.from, y + 1);
  return { state: 'closed', from: next };
}

/** La temporada que rige un tramo: la propia o, si no tiene, la de su jurisdicción. */
export function sectorSeason(data: FishData, sector: FishSector): Season | undefined {
  return sector.season ?? data.regions.find((r) => r.id === sector.region)?.season;
}

// --- Búsquedas ------------------------------------------------------------------------------------------------------------------

export const speciesById = (data: FishData, id: string) => data.species.find((s) => s.id === id);

/** Tramos donde está la especie. */
export function sectorsWithSpecies(data: FishData, speciesId: string): FishSector[] {
  return data.sectors.filter((s) => s.species.some((x) => x.id === speciesId));
}

/** Nombre común en el idioma pedido (o en español si no hay). */
export function speciesName(sp: FishSpecies, lang: string): string {
  const l = lang.slice(0, 2) as 'es' | 'en' | 'pt';
  return sp.name[l] ?? sp.name.es;
}

/** Ríos y lagos con sus tramos, ordenados por nombre. */
export function waters(data: FishData): { water: string; sectors: FishSector[] }[] {
  const by = new Map<string, FishSector[]>();
  for (const s of data.sectors) by.set(s.water, [...(by.get(s.water) ?? []), s]);
  return [...by.entries()].map(([water, sectors]) => ({ water, sectors })).sort((a, b) => a.water.localeCompare(b.water, 'es'));
}

function lines(g: FishSector['geometry']): [number, number][][] {
  if (g.type === 'LineString') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates.flat();
  return g.coordinates;
}

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distancia en metros de un punto a un segmento (proyección equirrectangular, buena para distancias cortas). */
function pointSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const k = Math.cos(rad(p[1]));
  const ax = (a[0] - p[0]) * k, ay = a[1] - p[1];
  const bx = (b[0] - p[0]) * k, by = b[1] - p[1];
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
  const x = ax + t * dx, y = ay + t * dy;
  return rad(Math.hypot(x, y)) * R;
}

function insideRing(p: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distancia en metros de un punto (lon, lat) a un tramo (0 si está dentro de un lago). */
export function distanceToSector(p: [number, number], s: FishSector): number {
  if (s.geometry.type === 'Polygon' && insideRing(p, s.geometry.coordinates[0]!)) return 0;
  if (s.geometry.type === 'MultiPolygon' && s.geometry.coordinates.some((poly) => insideRing(p, poly[0]!))) return 0;
  let best = Infinity;
  for (const line of lines(s.geometry)) {
    for (let i = 1; i < line.length; i++) best = Math.min(best, pointSegment(p, line[i - 1]!, line[i]!));
    if (line.length === 1) best = Math.min(best, pointSegment(p, line[0]!, line[0]!));
  }
  return best;
}

/** Tramos a menos de `radiusM` del punto, del más cercano al más lejano. */
export function sectorsNear(data: FishData, p: [number, number], radiusM: number): { sector: FishSector; distanceM: number }[] {
  return data.sectors
    .map((sector) => ({ sector, distanceM: distanceToSector(p, sector) }))
    .filter((x) => x.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM);
}

/** GeoJSON de los tramos para el mapa (cada tramo con su id y cuántas especies tiene). */
export function sectorsGeoJSON(sectors: FishSector[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: sectors.map((s) => ({
      type: 'Feature',
      id: s.id,
      properties: { id: s.id, water: s.water, count: s.species.length },
      geometry: s.geometry as GeoJSON.Geometry,
    })),
  };
}

/** Datos de más de un año: se avisa que se confirme la normativa. */
export function isStale(data: FishData, now: Date = new Date()): boolean {
  return now.getTime() - new Date(data.generatedAt).getTime() > 365 * 86_400_000;
}

// --- Zonas -----------------------------------------------------------------------------------------------------------------------

/** Zona de un tramo (la de su jurisdicción). */
export function sectorZone(data: FishData, s: FishSector): string | undefined {
  return data.regions.find((r) => r.id === s.region)?.zone;
}

/** Tramos de una zona (sin zona elegida, todos). */
export function sectorsInZone(data: FishData, zone: string | null): FishSector[] {
  return zone ? data.sectors.filter((s) => sectorZone(data, s) === zone) : data.sectors;
}

/** Peces de una zona, en orden alfabético. */
export function speciesInZone(data: FishData, zone: string | null): FishSpecies[] {
  const sectors = sectorsInZone(data, zone);
  const count = (id: string) => sectors.filter((s) => s.species.some((x) => x.id === id)).length;
  return data.species.filter((sp) => count(sp.id) > 0).sort((a, b) => a.name.es.localeCompare(b.name.es, 'es'));
}

/** A cuánto tiene que estar el tramo más cercano para que su zona cuente como «la del lugar» (si no, se ven todas). */
export const NEAR_ZONE_M = 50_000;

/** La zona del tramo más cercano a un punto (lon, lat), o `null` si no hay datos o el tramo más cercano queda a más de `maxM` metros. */
export function zoneNear(data: FishData, p: [number, number], maxM = Infinity): string | null {
  let best: FishSector | null = null;
  let bd = Infinity;
  for (const s of data.sectors) {
    const d = distanceToSector(p, s);
    if (d < bd) (bd = d), (best = s);
  }
  return best && bd <= maxM ? (sectorZone(data, best) ?? null) : null;
}

export const zoneName = (z: FishZone, lang: string) => z.name[lang.slice(0, 2) as 'es' | 'en' | 'pt'] ?? z.name.es;
