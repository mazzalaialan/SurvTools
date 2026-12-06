/**
 * Capa «Ozono y UV» del mapa del clima: pronóstico de CAMS (Copernicus Atmosphere Monitoring Service, CC BY 4.0) que baja y recorta el
 * servidor propio (ver server/src/ozone/cams.ts y docs/investigaciones/ozono.md). Por día: una imagen del índice UV máximo con nubes y
 * otra del ozono total en unidades Dobson, más los números del lugar de la persona. Todo se guarda en el teléfono (las imágenes como
 * data URL) para verlo sin conexión, con la fecha de la corrida a la vista.
 */

export interface OzoneDay {
  date: string;
  /** Dirección completa de la imagen, o data URL si ya se guardó para ver sin red. */
  ozone: string;
  uv: string;
  /** Gráfico del agujero: el hemisferio sur visto desde el polo (servidor desde la 0.149), con el mínimo del día y la superficie bajo 220 DU. */
  polar?: string;
  polarMinDu?: number | null;
  holeMkm2?: number | null;
}

/** Cómo está armada la vista polar: latitud del borde y longitud que queda arriba (la misma cuenta que `polarXY` del servidor). */
export interface PolarView {
  edgeLat: number;
  upLon: number;
}

export interface OzoneMap {
  /** Corrida del pronóstico (ISO, UTC). */
  run: string;
  bounds: { west: number; east: number; south: number; north: number };
  days: OzoneDay[];
  polarView?: PolarView;
}

/** Punto de la vista polar en coordenadas de 0 a 1 (x a la derecha, y hacia abajo); el este va en el sentido del reloj. */
export function polarXY(view: PolarView, lat: number, lon: number): { x: number; y: number } {
  const r = (lat + 90) / (view.edgeLat + 90) / 2;
  const t = ((lon - view.upLon) * Math.PI) / 180;
  return { x: 0.5 + r * Math.sin(t), y: 0.5 - r * Math.cos(t) };
}

export interface OzonePointDay {
  date: string;
  uvMax: number | null;
  uvClearMax: number | null;
  ozoneDu: number | null;
}

export interface OzonePoint {
  lat: number;
  lon: number;
  run: string;
  days: OzonePointDay[];
}

/** Lo que se guarda para ver sin conexión. */
export interface OzoneCache {
  fetchedAt: string;
  map: OzoneMap;
  point?: OzonePoint;
}

/** Por debajo de 220 DU se habla de «agujero de ozono». */
export const OZONE_HOLE_DU = 220;

const TIMEOUT_MS = 20_000;
const trim = (url: string) => url.replace(/\/+$/, '');

/** Metadatos de la capa; `null` si el servidor no tiene la capa o la clave de CAMS, o todavía no bajó ninguna corrida. */
export async function fetchOzoneMap(serverUrl: string, fetcher: typeof fetch = fetch): Promise<OzoneMap | null> {
  const base = trim(serverUrl);
  const res = await fetcher(`${base}/api/ozone`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  // Un servidor de antes de la capa (hasta la 0.147) no tiene la ruta: es lo mismo que no tener la clave.
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ozone ${res.status}`);
  const data = (await res.json()) as { enabled?: boolean; run?: string | null; bounds?: OzoneMap['bounds'] | null; days?: OzoneDay[]; polarView?: PolarView };
  if (!data.enabled || !data.run || !data.bounds || !data.days?.length) return null;
  return {
    run: data.run,
    bounds: data.bounds,
    days: data.days.map((d) => ({
      date: d.date,
      ozone: `${base}${d.ozone}`,
      uv: `${base}${d.uv}`,
      ...(d.polar ? { polar: `${base}${d.polar}`, polarMinDu: d.polarMinDu ?? null, holeMkm2: d.holeMkm2 ?? null } : {}),
    })),
    ...(data.polarView ? { polarView: data.polarView } : {}),
  };
}

/** Los números de un lugar; `null` fuera del recorte de CAMS (América del Sur y la Antártida de este lado) o sin datos. */
export async function fetchOzonePoint(serverUrl: string, lat: number, lon: number, fetcher: typeof fetch = fetch): Promise<OzonePoint | null> {
  const res = await fetcher(`${trim(serverUrl)}/api/ozone/point?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ozone point ${res.status}`);
  const data = (await res.json()) as { run: string; days: OzonePointDay[] };
  return { lat, lon, run: data.run, days: data.days };
}

/** Una imagen como data URL, para guardarla junto con el resto del caché del mapa. */
export async function imageAsDataUrl(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`ozone image ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(bin)}`;
}

/** Baja las imágenes de todos los días y las deja como data URL (las que fallan quedan con su dirección). */
export async function offlineMap(map: OzoneMap, fetcher: typeof fetch = fetch): Promise<OzoneMap> {
  const keep = (url: string) => imageAsDataUrl(url, fetcher).catch(() => url);
  const days = await Promise.all(map.days.map(async (d) => ({ ...d, ozone: await keep(d.ozone), uv: await keep(d.uv), ...(d.polar ? { polar: await keep(d.polar) } : {}) })));
  return { ...map, days };
}

/** Los días de hoy en adelante (lo guardado puede tener días que ya pasaron). */
export function currentDays<T extends { date: string }>(days: T[], today: string): T[] {
  return days.filter((d) => d.date >= today);
}

export type UvCategory = 'low' | 'moderate' | 'high' | 'veryHigh' | 'extreme';

/** Categorías de la OMS: 0-2 bajo, 3-5 moderado, 6-7 alto, 8-10 muy alto, 11 o más extremo (sobre el valor redondeado). */
export function uvCategory(uv: number): UvCategory {
  const r = Math.round(uv);
  if (r <= 2) return 'low';
  if (r <= 5) return 'moderate';
  if (r <= 7) return 'high';
  if (r <= 10) return 'veryHigh';
  return 'extreme';
}

/** Los mismos colores que las imágenes del servidor (server/src/ozone/cams.ts), sin transparencia, para la leyenda. */
export const UV_COLORS: Record<UvCategory, string> = {
  low: '#5aaf46',
  moderate: '#f5d728',
  high: '#f5871e',
  veryHigh: '#d72828',
  extreme: '#9146c8',
};

/** Degradé de la leyenda, de 150 a 430 DU, con los mismos cortes que el servidor (220 DU cae al 25 %). */
export const OZONE_GRADIENT =
  'linear-gradient(90deg, #5a006e 0%, #961eaa 17.9%, #be50d2 25%, #465adc 32.1%, #2896dc 42.9%, #3cb982 53.6%, #d7cd46 64.3%, #f08c28 78.6%, #d73c28 100%)';

/** Fecha local AAAA-MM-DD (para comparar con los días del pronóstico). */
export function localDay(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
