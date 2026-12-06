import { strFromU8, strToU8 } from 'fflate';
import { blobStore } from '@/core/db/repository';

/**
 * Clima espacial del SWPC (NOAA): índice Kp y escalas G (tormenta geomagnética), S (radiación
 * solar) y R (apagón de radio). La app lo pide directo a la NOAA (CORS abierto, sin clave, dominio
 * público) y guarda la última lectura para verla sin conexión. Los avisos push con G3 o R3 o más
 * los manda el servidor propio (server/src/spaceweather/swpc.ts).
 */

export const SWPC_SCALES_URL = 'https://services.swpc.noaa.gov/products/noaa-scales.json';
export const SWPC_KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
export const SWPC_PAGE = 'https://www.swpc.noaa.gov/';

/** Con conexión, una lectura más vieja que esto se vuelve a pedir (el SWPC actualiza cada pocos minutos; Kp, cada 3 h). */
export const SPACE_STALE_MS = 30 * 60_000;
const CACHE_ID = 'space-weather-cache';
const FETCH_TIMEOUT_MS = 20_000;

export interface SpaceWeather {
  /** Escalas observadas ahora (0 a 5). */
  now: { g: number; s: number; r: number };
  /** Último Kp observado (o estimado) y de cuándo es (ISO, UTC). */
  kp: { value: number; at: string } | null;
  /** Kp máximo pronosticado de los próximos días, cuándo y su escala G. */
  kpMax: { value: number; at: string; g: number } | null;
  /** Probabilidades (%) para mañana (UTC): apagón R1-R2, R3 o más, y tormenta de radiación S1 o más. */
  tomorrow: { rMinor: number | null; rMajor: number | null; s: number | null; g: number } | null;
  fetchedAt: string;
}

const scale = (v: unknown) => {
  const n = v === null || v === undefined ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
};
const prob = (v: unknown) => {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Escala G que corresponde a un Kp: 5 = G1 … 9 = G5. */
export const gOfKp = (kp: number) => Math.max(0, Math.min(5, Math.floor(kp + 0.001) - 4));

interface RawScale {
  DateStamp?: string;
  R?: { Scale?: string | null; MinorProb?: string | null; MajorProb?: string | null };
  S?: { Scale?: string | null; Prob?: string | null };
  G?: { Scale?: string | null };
}
interface RawKp {
  time_tag: string;
  kp: number;
  observed: string;
}

export function parseSpaceWeather(scalesJson: unknown, kpJson: unknown, now = new Date()): SpaceWeather {
  const s = scalesJson as Record<string, RawScale>;
  const cur = s?.['0'];
  if (!cur?.G || !cur.R || !cur.S) throw new Error('noaa-scales.json sin la entrada "0"');
  const t1 = s['1'];
  const rows = Array.isArray(kpJson) ? (kpJson as RawKp[]).filter((r) => typeof r?.kp === 'number' && typeof r.time_tag === 'string') : [];
  const past = rows.filter((r) => r.observed !== 'predicted');
  const last = past[past.length - 1];
  const nowIso = now.toISOString().slice(0, 19);
  let kpMax: SpaceWeather['kpMax'] = null;
  for (const r of rows) {
    if (r.observed !== 'predicted' || r.time_tag < nowIso.slice(0, 13)) continue;
    if (!kpMax || r.kp > kpMax.value) kpMax = { value: r.kp, at: `${r.time_tag}Z`, g: gOfKp(r.kp) };
  }
  return {
    now: { g: scale(cur.G.Scale), s: scale(cur.S.Scale), r: scale(cur.R.Scale) },
    kp: last ? { value: last.kp, at: `${last.time_tag}Z` } : null,
    kpMax,
    tomorrow: t1 ? { rMinor: prob(t1.R?.MinorProb), rMajor: prob(t1.R?.MajorProb), s: prob(t1.S?.Prob), g: scale(t1.G?.Scale) } : null,
    fetchedAt: now.toISOString(),
  };
}

export async function fetchSpaceWeather(fetchImpl: typeof fetch = fetch, now = new Date()): Promise<SpaceWeather> {
  const get = async (url: string) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json() as Promise<unknown>;
  };
  const [scales, kp] = await Promise.all([get(SWPC_SCALES_URL), get(SWPC_KP_URL).catch(() => [])]);
  return parseSpaceWeather(scales, kp, now);
}

export async function cachedSpaceWeather(): Promise<SpaceWeather | null> {
  const bytes = await blobStore.get(CACHE_ID);
  if (!bytes) return null;
  try {
    return JSON.parse(strFromU8(bytes)) as SpaceWeather;
  } catch {
    return null;
  }
}

export async function storeSpaceWeather(sw: SpaceWeather): Promise<void> {
  await blobStore.put(CACHE_ID, strToU8(JSON.stringify(sw)) as Uint8Array<ArrayBuffer>);
}
