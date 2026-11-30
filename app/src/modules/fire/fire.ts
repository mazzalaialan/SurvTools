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
  /** Provincias que entran en la región (para elegir la de tu ubicación). */
  provinces: string[];
  context?: string;
  woods: Wood[];
  tinder: Wood[];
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
}

/** Minutos de hervor para una altura (m): el CDC da 1 minuto y 3 por encima de unos 2000 m; sin altura, el más largo. */
export function boilMinutes(byAltitude: FireData['boil']['byAltitude'], altitudeM: number | null): number {
  if (altitudeM === null || !Number.isFinite(altitudeM)) return Math.max(...byAltitude.map((b) => b.minutes));
  const hit = byAltitude.find((b) => b.upToM === undefined || altitudeM <= b.upToM);
  return hit ? hit.minutes : Math.max(...byAltitude.map((b) => b.minutes));
}

/** La región de leñas de una provincia (por nombre), o null. */
export function regionOf(regions: WoodRegion[], province: string | null): WoodRegion | null {
  if (!province) return null;
  const p = province.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return regions.find((r) => r.provinces.some((x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() === p)) ?? null;
}
