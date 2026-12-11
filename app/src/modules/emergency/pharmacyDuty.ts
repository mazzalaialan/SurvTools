import type { Feature, FeatureCollection, Point } from 'geojson';
import { distanceMeters } from '@/core/geo/geo';
import type { Country } from '@/core/settings/settings';
import { loadDataFile } from './dataFile';
import sizes from './data-sizes.json';

/**
 * Farmacias de turno sin conexión (pendiente 22; investigación y etapas en docs/investigaciones/farmacias-de-turno.md). Los calendarios
 * que publican los Colegios de Farmacéuticos se guardan en `pharmacy-duty-<país>.json` (tools/pharmacy-duty/build.mjs): un turno por
 * día, que se calcula en el teléfono con el ciclo del calendario (Rosario: 26 turnos que rotan de a uno por día) o, si no hay ciclo, con
 * la lista de días. El turno cambia a la hora `changeHour` (8 de la mañana en Rosario): de 0 a 8 sigue el del día anterior.
 *
 * Es información informativa: el turno puede cambiar a último momento, y la app lo dice con la fuente y el año del calendario.
 */

export interface DutyPharmacy {
  name: string;
  address: string;
  /** Sección de la ciudad del turnero («1», «Subcom. 21»). */
  section?: string;
  lat?: number;
  lon?: number;
  /** De OpenStreetMap, cuando la farmacia está cargada ahí a menos de 150 m. */
  phone?: string;
}

export interface DutyScheme {
  id: string;
  city: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  /** Año (o período) del calendario, para mostrarlo. */
  calendar: string;
  validFrom: string;
  validTo: string;
  /** Hora del cambio de turno, hora local (8 en Rosario, 8.5 = 8:30 en Hurlingham). */
  changeHour: number;
  /**
   * Hora en que termina el turno, si no dura hasta el cambio del día siguiente (San Luis: de 8 a 24, `endHour` 24). Entre `endHour` y
   * `changeHour` no hay farmacia de turno: solo las de 24 horas.
   */
  endHour?: number;
  /** El ciclo se dedujo de un calendario corto (Hurlingham: un mes): la app pide confirmarlo por teléfono. */
  inferred?: boolean;
  source: string;
  sourceUrl: string;
  document?: string;
  /** Turno de una fecha: (días desde `refDate` + `refTurn` − 1) mod `length` + 1. */
  cycle?: { length: number; refDate: string; refTurn: number };
  /** Sin ciclo: el turno de cada fecha (AAAA-MM-DD). */
  days?: Record<string, number>;
  /**
   * Con ciclo: los días que el calendario publicado se aparta de él (feriados, canjes entre farmacias), fecha → turno; esos turnos van al
   * final de `turns`, después de los `cycle.length` del ciclo. Una versión vieja de la app no lo lee y usa el ciclo.
   */
  exceptions?: Record<string, number>;
  /** `turns[n - 1]` son las farmacias del turno n. */
  turns: DutyPharmacy[][];
  /** Abiertas siempre (las 24 horas, todos los días). */
  allDay: DutyPharmacy[];
  /**
   * Solo la lista de las abiertas las 24 horas de una ciudad (la publica un Colegio o un municipio, sin calendario de turnos): un ciclo de 1
   * con el turno vacío, así una versión vieja de la app la muestra igual. La tarjeta no dice turno ni hora de cambio.
   */
  allDayOnly?: boolean;
  /** Lista «solo hoy» que bajó el servidor (server/src/pharmacy/today.ts): vale únicamente para su día (`days`). */
  today?: boolean;
  /** Cuándo la armó el servidor (ISO). */
  fetchedAt?: string;
}

export interface DutyData {
  country: Country;
  generatedAt: string;
  source: string;
  schemes: DutyScheme[];
}

export const dutyFile = (country: Country) => `pharmacy-duty-${country}.json`;
/** Si esta copia de la app trae calendarios de ese país. */
export const hasDuty = (country: Country): boolean => ((sizes as Record<string, number>)[dutyFile(country)] ?? 0) > 0;

const loaded = new Map<Country, Promise<DutyData | null>>();
/** Los calendarios del país (null si no hay o no se pudieron leer). Una carga por sesión. */
export function loadDuty(country: Country): Promise<DutyData | null> {
  if (!hasDuty(country)) return Promise.resolve(null);
  let p = loaded.get(country);
  if (!p) {
    p = loadDataFile<DutyData>(dutyFile(country)).then(
      (d) => (Array.isArray(d?.schemes) ? d : null),
      () => null,
    );
    loaded.set(country, p);
    void p.then((d) => d ?? loaded.delete(country));
  }
  return p;
}

export const forgetLoadedDuty = (country: Country): void => void loaded.delete(country);

/**
 * Las listas «solo hoy» del servidor (La Plata, Mar del Plata, Berazategui, Jujuy: ciudades sin calendario publicado) y los calendarios
 * del mes que arma el servidor (Río Negro; `today: false`, server/src/pharmacy/month.ts). Con conexión se piden y se
 * guardan; sin conexión (o si el servidor no responde) se usa la última guardada. Cada una trae su único día en `days`, así que `dutyNow`
 * la muestra solo durante ese turno: nunca aparece una lista vieja.
 */
const TODAY_KEY = 'vikarg.pharmacyToday';
const isScheme = (x: unknown): x is DutyScheme => {
  const s = x as DutyScheme;
  return !!s && typeof s.id === 'string' && typeof s.city === 'string' && !!s.center && Array.isArray(s.turns) && Array.isArray(s.allDay) && !!s.days;
};
const readTodayCache = (): DutyScheme[] => {
  try {
    const list = JSON.parse(localStorage.getItem(TODAY_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(isScheme) : [];
  } catch {
    return [];
  }
};
export async function loadDutyToday(country: Country, serverUrl: string | undefined, timeoutMs = 8000): Promise<DutyScheme[]> {
  if (country !== 'AR') return [];
  const base = serverUrl?.trim().replace(/\/+$/, '');
  if (!base || (typeof navigator !== 'undefined' && navigator.onLine === false)) return readTodayCache();
  try {
    const res = await fetch(`${base}/api/pharmacy/today`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return readTodayCache();
    const json = (await res.json()) as { schemes?: unknown };
    const list = Array.isArray(json.schemes) ? json.schemes.filter(isScheme).map((s) => ({ ...s, today: s.today !== false })) : null;
    if (!list) return readTodayCache();
    // Se suman a las guardadas (otra ciudad puede no tener la de hoy todavía) y se descartan las de días viejos.
    const yesterday = isoOf(new Date(Date.now() - 2 * 86_400_000));
    const merged = new Map([...readTodayCache(), ...list].filter((s) => s.validTo >= yesterday).map((s) => [s.id, s]));
    try {
      localStorage.setItem(TODAY_KEY, JSON.stringify([...merged.values()]));
    } catch {
      // Sin lugar: se usa igual.
    }
    return [...merged.values()];
  } catch {
    return readTodayCache();
  }
}

/** La ciudad de una lista del servidor: «today-la-plata» y «month-la-plata-2026-12» → «la-plata» (el id del calendario de la app). */
const cityId = (id: string) => id.replace(/^today-/, '').replace(/^month-(.+)-\d{4}-\d{2}$/, '$1');

/**
 * Los calendarios de la app más las listas del servidor («solo hoy» y calendarios del mes). Cuando una ciudad tiene varias, mientras rige
 * la más precisa se usa solo ella: primero la lista del día (nombre, teléfono y coordenadas), después el calendario del mes que bajó el
 * servidor (La Plata: el PDF del mes) y por último el calendario que trae la app; sin conexión o pasado su turno vuelve el siguiente.
 */
export function mergeDuty(calendar: DutyScheme[], today: DutyScheme[], now: Date): DutyScheme[] {
  const live = today.filter((s) => dutyNow(s, now));
  const liveAny = new Set(live.map((s) => cityId(s.id)));
  const liveDay = new Set(live.filter((s) => s.id.startsWith('today-')).map((s) => cityId(s.id)));
  return [...calendar.filter((s) => !liveAny.has(s.id)), ...today.filter((s) => !(s.id.startsWith('month-') && liveDay.has(cityId(s.id))))];
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** «AAAA-MM-DD» → [año, mes (0-11), día]. */
const partsOf = (iso: string): [number, number, number] => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return [y, m - 1, d];
};
const utcDay = (iso: string) => Date.UTC(...partsOf(iso)) / 86_400_000;

/** La fecha del turno vigente a esa hora (hora local): antes de `changeHour` sigue el del día anterior. */
export function dutyDate(scheme: Pick<DutyScheme, 'changeHour'>, now: Date): string {
  const d = new Date(now);
  if (d.getHours() + d.getMinutes() / 60 < scheme.changeHour) d.setDate(d.getDate() - 1);
  return isoOf(d);
}

/** El turno (1…n) de una fecha, o null si el calendario no lo dice. */
export function turnOn(scheme: Pick<DutyScheme, 'cycle' | 'days' | 'exceptions'>, date: string): number | null {
  if (scheme.days) return scheme.days[date] ?? null;
  const special = scheme.exceptions?.[date];
  if (special) return special;
  const c = scheme.cycle;
  if (!c) return null;
  const n = Math.round(utcDay(date) - utcDay(c.refDate));
  return ((((n + c.refTurn - 1) % c.length) + c.length) % c.length) + 1;
}

export interface DutyNow {
  scheme: DutyScheme;
  turn: number;
  /** Fecha del turno (empieza ese día a `changeHour`). */
  date: string;
  /** Hasta cuándo rige (el día siguiente a `changeHour`, o `endHour`). Si `closed`, cuándo empieza el turno siguiente. */
  until: Date;
  /** Pasó `endHour` y todavía no empezó el turno siguiente: no hay de turno (`pharmacies` vacía), solo las de 24 horas. */
  closed?: boolean;
  /** La fecha está fuera del período del calendario: el ciclo se sigue calculando, pero puede haber cambiado. */
  expired: boolean;
  pharmacies: DutyPharmacy[];
}

const at = (y: number, m: number, d: number, hour: number) => new Date(y, m, d, Math.floor(hour), Math.round((hour % 1) * 60));

/**
 * El turno vigente de un calendario; null si el calendario no tiene esa fecha. Con `endHour`, pasada esa hora y hasta el cambio del día
 * siguiente da `closed` (sin farmacias de turno, `until` = cuándo empieza el próximo), o null si el calendario tampoco tiene de 24 horas.
 */
export function dutyNow(scheme: DutyScheme, now: Date): DutyNow | null {
  const date = dutyDate(scheme, now);
  const turn = turnOn(scheme, date);
  const pharmacies = turn ? scheme.turns[turn - 1] : undefined;
  if (!turn || !pharmacies) return null;
  const [y, m, d] = partsOf(date);
  const next = at(y, m, d + 1, scheme.changeHour);
  const expired = date < scheme.validFrom || date > scheme.validTo;
  if (scheme.endHour != null) {
    const end = at(y, m, d, scheme.endHour);
    if (end < next && now >= end) return scheme.allDay.length ? { scheme, turn, date, until: next, expired, pharmacies: [], closed: true } : null;
    if (end < next) return { scheme, turn, date, until: end, expired, pharmacies };
  }
  return { scheme, turn, date, until: next, expired, pharmacies };
}

/**
 * Los calendarios que cubren ese lugar, del más cercano al más lejano. En el oeste del conurbano cada localidad tiene el suyo (Castelar,
 * Morón, Haedo, Ituzaingó…) y la farmacia de turno más cercana puede ser la de la localidad vecina: se muestran todos juntos.
 */
export function schemesAt(data: DutyData | null, lat: number, lon: number): DutyScheme[] {
  if (!data) return [];
  const here = { lat, lon };
  const near = data.schemes.map((s) => ({ s, d: distanceMeters(here, s.center) })).filter((x) => x.d <= x.s.radiusKm * 1000);
  near.sort((a, b) => a.d - b.d);
  return near.map((x) => x.s);
}

/** El calendario que cubre ese lugar (el más cercano, si hubiera dos). */
export function schemeAt(data: DutyData | null, lat: number, lon: number): DutyScheme | null {
  return schemesAt(data, lat, lon)[0] ?? null;
}

export interface DutyItem extends DutyPharmacy {
  /** Distancia en metros (null si no se pudo ubicar). */
  distance: number | null;
  /** Abierta las 24 horas (de la lista fija), no por el turno. */
  allDay: boolean;
  /** La localidad del calendario (para la dirección y, si hay varios, para distinguirlas). */
  city: string;
  /** Abierta las 24 horas según OpenStreetMap (`opening_hours=24/7`), no por una lista oficial (NearbyPage). */
  osm?: boolean;
}

/**
 * Suma a las de turno y las de 24 horas de los calendarios las abiertas las 24 horas según OpenStreetMap, sin repetir: una de OSM a menos de
 * 80 m de una de la lista (la misma farmacia) no se agrega. De la más cercana a la más lejana.
 */
export function withOsm24(items: DutyItem[], osm: { name: string; address: string; phone?: string; lat: number; lon: number; distance: number }[]): DutyItem[] {
  const placed = items.filter((p) => p.lat != null && p.lon != null);
  const extra = osm
    .filter((o) => !placed.some((p) => distanceMeters({ lat: p.lat!, lon: p.lon! }, o) < 80))
    .map((o): DutyItem => ({ name: o.name, address: o.address, ...(o.phone ? { phone: o.phone } : {}), lat: o.lat, lon: o.lon, distance: o.distance, allDay: true, city: '', osm: true }));
  return [...items, ...extra].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

/** Las de turno y las de 24 horas de uno o varios calendarios, de la más cercana a la más lejana (las que no se ubicaron, al final). Sin repetir. */
export function dutyItems(duty: DutyNow | DutyNow[], lat: number, lon: number): DutyItem[] {
  const here = { lat, lon };
  const seen = new Set<string>();
  const items: DutyItem[] = [];
  for (const d of Array.isArray(duty) ? duty : [duty]) {
    for (const [list, allDay] of [
      [d.pharmacies, false],
      [d.scheme.allDay, true],
    ] as const) {
      for (const p of list) {
        const key = `${p.name}|${p.address}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ ...p, allDay, city: d.scheme.city, distance: p.lat != null && p.lon != null ? distanceMeters(here, { lat: p.lat, lon: p.lon }) : null });
      }
    }
  }
  return items.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

/** Lo que lleva cada punto de la capa «Farmacias de turno» del mapa principal (MapView). */
export interface DutyPointProps {
  name: string;
  address: string;
  city: string;
  phone?: string;
  /** Abierta las 24 horas (lista fija), no por el turno. */
  allDay: boolean;
  /** El calendario (`DutyScheme.id`): de ahí salen la fuente, el año y los avisos de la ficha. Vacío en las de OpenStreetMap. */
  scheme: string;
  /** Abierta las 24 horas según OpenStreetMap (`opening_hours=24/7`), no por una lista oficial. */
  osm?: boolean;
}

/**
 * Las de turno ahora y las de 24 horas de todos los calendarios, para el mapa (solo las que tienen coordenadas). Una farmacia que figura
 * en dos listas (de turno y 24 horas, o en dos localidades vecinas) se dibuja una vez, con la primera que aparece: de turno antes que 24 h.
 * Al final, las abiertas las 24 horas según OpenStreetMap (`osm24`), salvo las que están a menos de 80 m de una de las listas (la misma).
 */
export function dutyLayer(nows: DutyNow[], osm24: { name: string; address?: string; phone?: string; lat: number; lon: number }[] = []): FeatureCollection<Point, DutyPointProps> {
  const seen = new Set<string>();
  const features: Feature<Point, DutyPointProps>[] = [];
  for (const allDay of [false, true]) {
    for (const d of nows) {
      for (const p of allDay ? d.scheme.allDay : d.pharmacies) {
        if (p.lat == null || p.lon == null) continue;
        const key = `${p.name}|${p.address}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const props: DutyPointProps = { name: p.name, address: p.address, city: d.scheme.city, allDay, scheme: d.scheme.id };
        if (p.phone) props.phone = p.phone;
        features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: props });
      }
    }
  }
  const listed = features.map((f) => ({ lon: f.geometry.coordinates[0]!, lat: f.geometry.coordinates[1]! }));
  for (const o of osm24) {
    if (listed.some((p) => distanceMeters(p, o) < 80)) continue;
    const props: DutyPointProps = { name: o.name, address: o.address ?? '', city: '', allDay: true, scheme: '', osm: true };
    if (o.phone) props.phone = o.phone;
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon, o.lat] }, properties: props });
  }
  return { type: 'FeatureCollection', features };
}

/** Cuántas de turno ahora no tienen coordenadas (no van al mapa; están en Buscar cercanos). */
export function dutyUnplaced(nows: DutyNow[]): number {
  return nows.reduce((n, d) => n + d.pharmacies.filter((p) => p.lat == null || p.lon == null).length, 0);
}

/** El próximo cambio de turno de esos calendarios (el `until` más cercano), para volver a calcular la capa justo ahí. */
export function nextDutyChange(nows: DutyNow[]): Date | null {
  return nows.reduce<Date | null>((min, d) => (!min || d.until < min ? d.until : min), null);
}
