/**
 * Crecida pronosticada de GloFAS (Copernicus EMS) por la API de Open-Meteo Flood (`flood-api.open-meteo.com`, sin clave).
 * Datos CC BY 4.0; la API gratuita es solo para uso no comercial: en una copia paga se apaga (`COMMERCIAL=1`, ver config.ts).
 *
 * El modelo tiene celdas de unos 5 km y un lugar guardado casi nunca cae justo sobre el río (a la orilla del Paraná en
 * Rosario la celda da 0 m³/s): se busca la celda de más caudal en una grilla de 3 × 3 alrededor del lugar (±0,05°, unos 8 km).
 *
 * Los umbrales salen de la propia serie de GloFAS (reanálisis 2001-2025): el máximo de cada año y una Gumbel por momentos,
 * como hace GloFAS con sus períodos de retorno de 2, 5 y 20 años. Es una estimación propia, no un umbral oficial.
 */

export const FLOOD_API = 'https://flood-api.open-meteo.com';
/** Paso de la grilla de búsqueda (grados): la celda de GloFAS es de 0,05°. */
export const SEARCH_STEP = 0.05;
/** Por debajo de esto (m³/s, caudal medio) no se considera un río que el modelo resuelva bien. */
export const MIN_MEAN_M3S = 10;
/** Período de la serie para los umbrales: años completos y fijos, para que el cálculo se pueda repetir. */
export const CLIMATE_FROM = '2001-01-01';
export const CLIMATE_TO = '2025-12-31';
/** Hacen falta por lo menos estos años con datos para ajustar la Gumbel. */
export const MIN_YEARS = 15;
/** Días de pronóstico (hoy incluido). Más allá el ensamble pierde mucho. */
export const FORECAST_DAYS = 10;

export interface ReturnLevels {
  /** Caudal medio de la serie (m³/s). */
  mean: number;
  q2: number;
  q5: number;
  q20: number;
  years: number;
}

export interface FloodDay {
  /** AAAA-MM-DD (UTC). */
  date: string;
  /** Mediana del ensamble (m³/s). */
  median: number;
  p75: number | null;
  max: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const cellKey = (lat: number, lon: number): string => `${lat.toFixed(3)},${lon.toFixed(3)}`;

/** Caudal con período de retorno `years` de una Gumbel ajustada por momentos (media y desvío de los máximos anuales). */
function gumbel(mean: number, sd: number, years: number): number {
  const beta = (sd * Math.sqrt(6)) / Math.PI;
  const mu = mean - 0.5772 * beta;
  return mu - beta * Math.log(-Math.log(1 - 1 / years));
}

/** Umbrales de 2, 5 y 20 años de una serie diaria. Solo cuentan los años con 300 días o más; null si hay menos de MIN_YEARS. */
export function returnLevels(times: string[], values: unknown[]): ReturnLevels | null {
  const byYear = new Map<string, number[]>();
  let sum = 0;
  let n = 0;
  times.forEach((t, i) => {
    const v = num(values[i]);
    if (v === null || typeof t !== 'string') return;
    const y = t.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), v]);
    sum += v;
    n++;
  });
  const maxima = [...byYear.values()].filter((v) => v.length >= 300).map((v) => Math.max(...v));
  if (maxima.length < MIN_YEARS) return null;
  const m = maxima.reduce((a, b) => a + b, 0) / maxima.length;
  const sd = Math.sqrt(maxima.reduce((a, b) => a + (b - m) ** 2, 0) / (maxima.length - 1));
  return { mean: sum / n, q2: gumbel(m, sd, 2), q5: gumbel(m, sd, 5), q20: gumbel(m, sd, 20), years: maxima.length };
}

/** Los 9 puntos de la grilla de búsqueda alrededor de un lugar. */
export function searchGrid(lat: number, lon: number): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) out.push({ lat: +(lat + dy * SEARCH_STEP).toFixed(3), lon: +(lon + dx * SEARCH_STEP).toFixed(3) });
  return out;
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Open-Meteo Flood: HTTP ${res.status}`);
  return res.json();
}

/** Con varias coordenadas Open-Meteo devuelve una lista; con una sola, el objeto suelto. */
const asList = (d: unknown): Record<string, unknown>[] => (Array.isArray(d) ? d : [d]) as Record<string, unknown>[];

/** La celda de más caudal hoy alrededor del lugar, o null si en toda la grilla corre menos de 1 m³/s (no hay río). */
export function pickCell(response: unknown): { lat: number; lon: number; discharge: number } | null {
  let best: { lat: number; lon: number; discharge: number } | null = null;
  for (const r of asList(response)) {
    const lat = num(r.latitude);
    const lon = num(r.longitude);
    const q = num((r.daily as { river_discharge?: unknown[] } | undefined)?.river_discharge?.[0]);
    if (lat === null || lon === null || q === null) continue;
    if (!best || q > best.discharge) best = { lat, lon, discharge: q };
  }
  return best && best.discharge >= 1 ? best : null;
}

export async function findCell(lat: number, lon: number, fetchImpl: typeof fetch = fetch) {
  const g = searchGrid(lat, lon);
  const params = new URLSearchParams({ latitude: g.map((p) => p.lat).join(','), longitude: g.map((p) => p.lon).join(','), daily: 'river_discharge', forecast_days: '1' });
  return pickCell(await getJson(`${FLOOD_API}/v1/flood?${params}`, fetchImpl));
}

export function parseClimate(response: unknown): ReturnLevels | null {
  const d = asList(response)[0]?.daily as { time?: string[]; river_discharge?: unknown[] } | undefined;
  return d?.time && d.river_discharge ? returnLevels(d.time, d.river_discharge) : null;
}

/** La serie 2001-2025 de una celda (unos 200 KB; Open-Meteo la cuenta como ~650 consultas: por eso se guarda un año). */
export async function fetchClimate(lat: number, lon: number, fetchImpl: typeof fetch = fetch): Promise<ReturnLevels | null> {
  const params = new URLSearchParams({ latitude: String(lat), longitude: String(lon), daily: 'river_discharge', start_date: CLIMATE_FROM, end_date: CLIMATE_TO });
  return parseClimate(await getJson(`${FLOOD_API}/v1/flood?${params}`, fetchImpl));
}

/** Pronóstico por celda, con la clave de `cellKey` de las coordenadas pedidas (Open-Meteo las devuelve en el mismo orden). */
export function parseForecasts(cells: { lat: number; lon: number }[], response: unknown): Map<string, FloodDay[]> {
  const out = new Map<string, FloodDay[]>();
  asList(response).forEach((r, i) => {
    const cell = cells[i];
    const d = r.daily as { time?: string[]; river_discharge_median?: unknown[]; river_discharge_p75?: unknown[]; river_discharge_max?: unknown[] } | undefined;
    if (!cell || !d?.time) return;
    const days: FloodDay[] = [];
    d.time.forEach((date, j) => {
      const median = num(d.river_discharge_median?.[j]);
      if (median !== null) days.push({ date, median, p75: num(d.river_discharge_p75?.[j]), max: num(d.river_discharge_max?.[j]) });
    });
    if (days.length) out.set(cellKey(cell.lat, cell.lon), days);
  });
  return out;
}

/** Pronóstico de varias celdas, de a 50 por pedido (cada celda cuenta como una consulta). */
export async function fetchForecasts(cells: { lat: number; lon: number }[], fetchImpl: typeof fetch = fetch): Promise<Map<string, FloodDay[]>> {
  const out = new Map<string, FloodDay[]>();
  for (let i = 0; i < cells.length; i += 50) {
    const part = cells.slice(i, i + 50);
    const params = new URLSearchParams({
      latitude: part.map((c) => c.lat).join(','),
      longitude: part.map((c) => c.lon).join(','),
      daily: 'river_discharge_median,river_discharge_p75,river_discharge_max',
      forecast_days: String(FORECAST_DAYS),
    });
    for (const [k, v] of parseForecasts(part, await getJson(`${FLOOD_API}/v1/flood?${params}`, fetchImpl))) out.set(k, v);
  }
  return out;
}
