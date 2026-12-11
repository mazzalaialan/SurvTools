import { strFromU8, strToU8 } from 'fflate';
import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { blobStore } from '@/core/db/repository';
import { distanceMeters, type LatLon } from '@/core/geo/geo';

/**
 * Propagación de HF por banda (punto 21): qué bandas abren a cada hora, cerca (NVIS, 0 a 400 km) y lejos (un salto de unos 3000 km).
 *
 * Datos: GET /api/hf del servidor propio (server/src/hf/ionosondes.ts). Por ionosonda: la última foF2 y MUF(3000) medidas y su
 * mediana por hora UTC de los últimos 27 días (el ciclo del día). Más el D-RAP del SWPC (absorción por una fulguración).
 * Cuenta, para cada hora de las próximas 24:
 * - Valor de la hora = mediana de esa hora × (última lectura / mediana de la hora de la lectura). El ajuste se va perdiendo en 12 h:
 *   el estado de hoy (una tormenta que bajó la foF2) pesa ahora y no mañana. Sin mediana todavía (servidor recién instalado), un ciclo
 *   típico según la altura del sol.
 * - Cerca abre con la frecuencia debajo de la foF2 y queda dudosa hasta un 15 % arriba (a 300 km la MUF es algo más que la foF2).
 * - Lejos abre debajo de la frecuencia óptima (85 % de la MUF(3000)) y queda dudosa hasta la MUF.
 * - Abajo corta la absorción de la capa D: de día, según la altura del sol; con una fulguración, el D-RAP (si es de la última hora).
 * Es una guía, no un pronóstico: la antena, la potencia y el ruido del lugar cambian todo.
 */

/** ⚠ Igual que `HfStationSummary` en server/src/hf/ionosondes.ts. */
export interface HfStation {
  code: string;
  name: string;
  lat: number;
  lon: number;
  last: { at: string; fof2: number; mufd: number } | null;
  fof2: (number | null)[];
  mufd: (number | null)[];
  days: number[];
}
export interface HfDrap {
  validAt: string;
  lats: number[];
  lons: number[];
  mhz: number[][];
}
export interface HfData {
  generatedAt: string;
  credits: string;
  stations: HfStation[];
  drap: HfDrap | null;
}

export type Band = { id: string; mhz: number };
/** Bandas de HF con la frecuencia de referencia (en el medio del tramo de fonía o de uso común). 11 m es la banda ciudadana. */
export const BANDS: Band[] = [
  { id: '160', mhz: 1.9 },
  { id: '80', mhz: 3.65 },
  { id: '40', mhz: 7.1 },
  { id: '30', mhz: 10.12 },
  { id: '20', mhz: 14.2 },
  { id: '17', mhz: 18.12 },
  { id: '15', mhz: 21.2 },
  { id: '11', mhz: 27.2 },
  { id: '10', mhz: 28.5 },
];

export type Reach = 'near' | 'far';
/** 2 abre, 1 dudosa, 0 cerrada. */
export type Openness = 0 | 1 | 2;

const HOUR = 3_600_000;
/** Más lejos que esto de toda ionosonda la cuenta no sirve. */
export const MAX_STATION_KM = 2500;
/** Con menos días que esto en una hora, se usa el ciclo típico. */
const MIN_DAYS = 3;

export async function fetchHf(serverUrl: string, fetcher: typeof fetch = fetch): Promise<HfData> {
  const res = await fetcher(`${serverUrl.replace(/\/+$/, '')}/api/hf`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const d = (await res.json()) as HfData;
  if (!Array.isArray(d?.stations)) throw new Error('respuesta inesperada');
  return d;
}

const CACHE_ID = 'hf-propagation-cache';
export async function cachedHf(): Promise<HfData | null> {
  const bytes = await blobStore.get(CACHE_ID);
  if (!bytes) return null;
  try {
    return JSON.parse(strFromU8(bytes)) as HfData;
  } catch {
    return null;
  }
}
export async function storeHf(d: HfData): Promise<void> {
  await blobStore.put(CACHE_ID, strToU8(JSON.stringify(d)) as Uint8Array<ArrayBuffer>);
}

/** Altura del sol en grados. */
export function sunElevation(p: LatLon, at: Date): number {
  const obs = new Observer(p.lat, p.lon, 0);
  const eq = Equator(Body.Sun, at, obs, true, true);
  return Horizon(at, obs, eq.ra, eq.dec, 'normal').altitude;
}

/** Ciclo típico de la foF2 según la altura del sol: 1 al mediodía, ~0,45 antes de amanecer (escala la última lectura sin historia). */
const typical = (elev: number) => 0.45 + 0.55 * Math.max(0, Math.sin((Math.max(-10, elev) + 10) * (Math.PI / 180) * (90 / 100)));

/** Las ionosondas que se usan para un lugar (hasta dos, a menos de 2500 km) y su peso (inverso de la distancia). */
export function nearStations(place: LatLon, stations: HfStation[]): { station: HfStation; km: number; w: number }[] {
  const near = stations
    .filter((s) => s.last)
    .map((s) => ({ station: s, km: distanceMeters(place, s) / 1000 }))
    .filter((s) => s.km <= MAX_STATION_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 2);
  const inv = near.map((s) => 1 / Math.max(50, s.km));
  const sum = inv.reduce((a, b) => a + b, 0);
  return near.map((s, i) => ({ ...s, w: inv[i]! / sum }));
}

/** foF2 y MUF(3000) estimadas de una estación en un momento: mediana de la hora con el ajuste de la última lectura. */
export function stationAt(s: HfStation, at: number): { fof2: number; mufd: number; measured: boolean } | null {
  if (!s.last) return null;
  const lastAt = Date.parse(s.last.at);
  const hour = (t: number) => new Date(t).getUTCHours();
  const keep = Math.max(0, 1 - Math.abs(at - lastAt) / (12 * HOUR));
  const pick = (key: 'fof2' | 'mufd'): number => {
    const med = s[key][hour(at)];
    const medLast = s[key][hour(lastAt)];
    const ok = med != null && medLast != null && s.days[hour(at)]! >= MIN_DAYS && s.days[hour(lastAt)]! >= MIN_DAYS;
    const base = ok
      ? med
      : s.last![key] * (typical(sunElevation(s, new Date(at))) / typical(sunElevation(s, new Date(lastAt))));
    const ratio = ok ? s.last![key] / medLast : 1;
    return base * (1 + (ratio - 1) * keep);
  };
  return { fof2: pick('fof2'), mufd: pick('mufd'), measured: s.fof2.some((v, h) => v != null && s.days[h]! >= MIN_DAYS) };
}

/** Frecuencia del D-RAP en el punto más cercano de la grilla, si es de la última hora (después de una fulguración baja sola). */
export function drapAt(d: HfDrap | null, p: LatLon, at: number): number {
  if (!d || Math.abs(at - Date.parse(d.validAt)) > HOUR) return 0;
  const near = (xs: number[], x: number) => xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best]! - x) ? i : best), 0);
  return d.mhz[near(d.lats, p.lat)]?.[near(d.lons, p.lon)] ?? 0;
}

/** Frecuencia más baja usable por la absorción de la capa D: de día crece con el sol; de noche no hay. */
export function lowestUsable(elev: number, drap: number, reach: Reach): number {
  const sun = elev > 0 ? 3.5 * Math.pow(Math.sin((elev * Math.PI) / 180), 0.75) : 0;
  // El camino oblicuo cruza más capa D que el vertical.
  return Math.max(drap, reach === 'far' ? sun * 1.5 : sun);
}

export function openness(mhz: number, ion: { fof2: number; mufd: number }, luf: number, reach: Reach): Openness {
  if (mhz < luf) return 0;
  const top = reach === 'near' ? ion.fof2 : ion.mufd * 0.85;
  const edge = reach === 'near' ? ion.fof2 * 1.15 : ion.mufd;
  const low = mhz < luf * 1.3;
  if (mhz <= top) return low ? 1 : 2;
  return mhz <= edge ? 1 : 0;
}

export interface HfForecast {
  stations: { name: string; km: number }[];
  /** true si alguna estación ya tiene su ciclo del día propio (si no, se usa el típico). */
  measured: boolean;
  /** Una columna por hora: el momento (ms) y, por banda, lo que da cerca y lejos. */
  hours: { at: number; foF2: number; muf: number; near: Openness[]; far: Openness[] }[];
}

/** El pronóstico de las próximas `count` horas (de a `stepH`) para un lugar; null si no hay ionosondas cerca. */
export function hfForecast(data: HfData, place: LatLon, now: number, count = 12, stepH = 2): HfForecast | null {
  const near = nearStations(place, data.stations);
  if (!near.length) return null;
  const start = Math.floor(now / HOUR) * HOUR;
  const hours: HfForecast['hours'] = [];
  let measured = false;
  for (let i = 0; i < count; i++) {
    const at = start + i * stepH * HOUR;
    let fof2 = 0;
    let mufd = 0;
    let w = 0;
    for (const n of near) {
      const v = stationAt(n.station, at);
      if (!v) continue;
      fof2 += v.fof2 * n.w;
      mufd += v.mufd * n.w;
      w += n.w;
      measured ||= v.measured;
    }
    if (!w) return null;
    const ion = { fof2: fof2 / w, mufd: mufd / w };
    const elev = sunElevation(place, new Date(at));
    const drap = drapAt(data.drap, place, at);
    hours.push({
      at,
      foF2: ion.fof2,
      muf: ion.mufd,
      near: BANDS.map((b) => openness(b.mhz, ion, lowestUsable(elev, drap, 'near'), 'near')),
      far: BANDS.map((b) => openness(b.mhz, ion, lowestUsable(elev, drap, 'far'), 'far')),
    });
  }
  return { stations: near.map((n) => ({ name: n.station.name, km: Math.round(n.km) })), measured, hours };
}
