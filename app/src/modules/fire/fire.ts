/**
 * Sección Fuego (pedido del dueño, 2026-11-30): cómo encender, armar, mantener y apagar un fuego, las normas y teléfonos de cada
 * provincia, leñas y yescas por región, y usos (hervir agua, señales, calor, carbón). Los datos van dentro de la app (`fire-AR.json`,
 * pesa poco y tiene que estar siempre, sin conexión); los arma `tools/fire-data/build.mjs` desde la investigación en
 * `~/vikarg-fishing-work/fuego/`. Cada texto trae su confianza y sus fuentes.
 */

/** Qué respalda un dato: un organismo argentino o una norma, un manual técnico (FM 3-05.70, CDC) o práctica común sin verificar. */
export type Confidence = 'oficial' | 'tecnica' | 'sin-confirmar';

export interface FireSource {
  id: string;
  name: string;
  url?: string;
  license: string;
  /** Fecha de consulta, AAAA-MM-DD. */
  date: string;
}

/** Un texto con su respaldo. `page`: página del FM 3-05.70 («7-6»), si sale de ahí. */
export interface Item {
  text: string;
  conf: Confidence;
  src: string[];
  page?: string;
}

export interface Technique {
  /** Coincide con el dibujo (`FireFigure`). */
  id: string;
  name: string;
  aka?: string;
  /** Para qué sirve (lays) o qué tan confiable es (methods). */
  use: string;
  /** Contras o cuidados. */
  cons?: string;
  /** Piezas que hacen falta (arco y taladro, por ejemplo). */
  parts?: string[];
  steps: string[];
  conf: Confidence;
  src: string[];
  page?: string;
}

export interface Phone {
  /** Lo que se marca: «103», «0800-333-2386», «(0294) 443-7417». */
  number: string;
  label: string;
  conf: Confidence;
  src: string[];
}

export interface ProvinceFire {
  /** Nombre como en la app («Río Negro»). */
  name: string;
  organism?: string;
  rules: Item[];
  phones: Phone[];
  season?: string;
  /** Lo que no se encontró o se contradice, para mostrar con honestidad. */
  gaps?: string[];
}

export interface Wood {
  name: string;
  sci?: string;
  burn: string;
  restriction?: string;
  conf: Confidence;
  src: string[];
}

export interface WoodRegion {
  id: string;
  name: string;
  /** Provincias argentinas que entran en la región (para elegir la de tu ubicación). */
  provinces: string[];
  /**
   * Regiones de otros países con el mismo monte, como «CL:La Araucanía» (las leñas van por ecorregión, no por país; los nombres son los del
   * mapa base y se repiten entre países: Misiones, Río Negro, Amazonas).
   */
  areas?: string[];
  context?: string;
  woods: Wood[];
  tinder: Wood[];
}

/** Lo que cambia por país fuera de Argentina (Argentina usa `law`, `parks`, `seasons`, `nationalPhones` y `provinces`). */
export interface CountryFire {
  /** Quién fija las reglas de fuego y combate los incendios forestales. */
  authority: Item;
  law: Item[];
  parks: Item[];
  seasons?: { region: string; provinces: string[]; months: string }[];
  phones: Phone[];
  /** Primer paso de «si se escapa tu fuego» (el de Argentina nombra sus números). */
  escapedCall?: Item;
}

export interface FireData {
  generatedAt: string;
  sources: FireSource[];
  /** Aviso fijo de la sección. */
  notice: string;
  triangle: Item;
  place: Item[];
  materials: { name: string; what: string; size: string; examples: string[]; conf: Confidence; src: string[]; page?: string }[];
  lays: Technique[];
  methods: Technique[];
  conditions: { id: 'rain' | 'wind' | 'snow' | 'altitude'; tips: Item[] }[];
  keep: Item[];
  bank: Technique;
  carry: Technique;
  out: { rule: string; steps: Item[]; never: Item[] };
  mistakes: Item[];
  noBurn: { name: string; why: string; conf: Confidence; src: string[] }[];
  regions: WoodRegion[];
  woodRules: Item[];
  boil: { rule: Item; steps: Item[]; /** Minutos según la altura: el primer tramo cuyo `upToM` alcanza (sin `upToM` = el resto). */ byAltitude: { upToM?: number; minutes: number }[] };
  cook: Item[];
  signals: Item[];
  warmth: Item[];
  charcoal: { warning: string; steps: Item[] };
  law: Item[];
  parks: Item[];
  nationalPhones: Phone[];
  provinces: Record<string, ProvinceFire>;
  seasons: { region: string; provinces: string[]; months: string }[];
  /** Si se escapa tu fuego (oficial). */
  escaped: Item[];
  /** Si te alcanza un incendio: lo oficial y lo complementario sin revisar por un brigadista (se muestra con aviso, decisión del dueño). */
  wildfire: { official: Item[]; unreviewed: Item[] };
  /** Normas, temporadas y teléfonos de los demás países, donde hay fuente (docs/investigaciones/cobertura-por-pais.md, punto 2). */
  countries?: Partial<Record<string, CountryFire>>;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Minutos de hervor para una altura (m): el CDC da 1 minuto y 3 por encima de unos 2000 m; sin altura, el más largo. */
export function boilMinutes(byAltitude: FireData['boil']['byAltitude'], altitudeM: number | null): number {
  if (altitudeM === null || !Number.isFinite(altitudeM)) return Math.max(...byAltitude.map((b) => b.minutes));
  const hit = byAltitude.find((b) => b.upToM === undefined || altitudeM <= b.upToM);
  return hit ? hit.minutes : Math.max(...byAltitude.map((b) => b.minutes));
}

/** La región de leñas de una provincia (por nombre) del país, o null. Fuera de Argentina se busca en `areas` («CL:La Araucanía»). */
export function regionOf(regions: WoodRegion[], province: string | null, country = 'AR'): WoodRegion | null {
  if (!province) return null;
  const p = fold(province);
  if (country === 'AR') return regions.find((r) => r.provinces.some((x) => fold(x) === p)) ?? null;
  const key = `${country}:${p}`;
  return regions.find((r) => r.areas?.some((x) => fold(x) === key.toLowerCase())) ?? null;
}

/** Las normas y teléfonos de un país que no es Argentina, si están cargados. */
export function countryFire(data: FireData, country: string): CountryFire | undefined {
  return country === 'AR' ? undefined : data.countries?.[country];
}

/** Las 24 provincias argentinas, para elegir la tuya (aunque no tenga reglas cargadas, sirve para la región de leñas y la temporada). */
export const AR_PROVINCES = [
  'Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Ciudad de Buenos Aires', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja',
  'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
];

/** Las reglas y teléfonos cargados de una provincia (por nombre), si los hay. */
export function provinceFire(data: FireData, name: string): ProvinceFire | undefined {
  if (!name) return undefined;
  return Object.values(data.provinces).find((p) => fold(p.name) === fold(name));
}

/** ¿El punto está dentro del anillo? Anillo como [lon, lat, lon, lat, …] (formato del mapa base). */
function inRing(lon: number, lat: number, r: number[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i]!;
    const yi = r[i + 1]!;
    const xj = r[j]!;
    const yj = r[j + 1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * La provincia (región, estado o departamento) del país donde cae un punto, con los contornos del mapa base que viene en la app (Natural
 * Earth, sin conexión y sin paquete): `null` fuera de ese país. Los agujeros (anillos dentro de otro) se cuentan con la regla par-impar.
 */
export function provinceAt(regions: { country: string; name: string; rings: number[][] }[], lat: number, lon: number, country = 'AR'): string | null {
  for (const r of regions) {
    if (r.country !== country || r.name === 'Islas Malvinas') continue;
    let n = 0;
    for (const ring of r.rings) if (inRing(lon, lat, ring)) n++;
    if (n % 2 === 1) return r.name;
  }
  return null;
}
