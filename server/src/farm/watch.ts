import type { Db } from '../db.ts';
import type { PushPayload, PushSender, PushSubscriptionJson } from '../push.ts';
import { localParts } from '../time.ts';

/**
 * Avisos de la granja con la app cerrada (docs/GRANJA.md, etapa 3): calor y frío por corral según el pronóstico del lugar y el límite
 * de cada especie que tiene, y para las vacas el índice temperatura-humedad (ITH). La app manda un lugar por corral con lugar
 * (coordenadas redondeadas a ~1 km, el nombre del corral y, por especie, solo el nombre y los límites); nada más sale del dispositivo.
 * Un aviso por lugar, tipo y día. Siempre informativo, según el pronóstico.
 */

export interface FarmDay {
  date: string;
  max: number;
  min: number;
  /** ITH máximo del día (de la temperatura y la humedad de cada hora), o null si faltan datos. */
  ith: number | null;
}

export type FarmWeatherSource = (lat: number, lon: number) => Promise<FarmDay[] | null>;

/**
 * Índice temperatura-humedad (fórmula de Thom adaptada, la que usa la UNL): ITH = 1,8·T + 32 − (0,55 − 0,55·HR)·(1,8·T − 26), con T en
 * °C y HR en decimal. Umbral de confort de la vaca lechera: 72; de carne: 76 (INTA/UNL; escala INTA hasta 84 = emergencia).
 * ⚠ La misma cuenta está en app/src/modules/farm/weather.ts.
 */
export const ith = (tempC: number, rhPct: number) => 1.8 * tempC + 32 - (0.55 - 0.55 * (rhPct / 100)) * (1.8 * tempC - 26);

export function openMeteoFarm(baseUrl: string, fetchImpl: typeof fetch = fetch): FarmWeatherSource {
  const base = baseUrl.replace(/\/+$/, '');
  return async (lat, lon) => {
    const params = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      daily: 'temperature_2m_max,temperature_2m_min',
      hourly: 'temperature_2m,relative_humidity_2m',
      timezone: 'auto',
      forecast_days: '3',
    });
    try {
      const res = await fetchImpl(`${base}/v1/forecast?${params}`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      return parseFarmWeather((await res.json()) as FarmApi);
    } catch {
      return null;
    }
  };
}

export interface FarmApi {
  daily?: { time?: unknown[]; temperature_2m_max?: unknown[]; temperature_2m_min?: unknown[] };
  hourly?: { time?: unknown[]; temperature_2m?: unknown[]; relative_humidity_2m?: unknown[] };
}

export function parseFarmWeather(j: FarmApi): FarmDay[] | null {
  const d = j.daily;
  if (!d?.time) return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  // ITH máximo de cada día, hora por hora.
  const ithByDay = new Map<string, number>();
  const h = j.hourly;
  h?.time?.forEach((t, i) => {
    const temp = num(h.temperature_2m?.[i]);
    const rh = num(h.relative_humidity_2m?.[i]);
    if (typeof t !== 'string' || temp === null || rh === null) return;
    const day = t.slice(0, 10);
    ithByDay.set(day, Math.max(ithByDay.get(day) ?? -Infinity, ith(temp, rh)));
  });
  const out: FarmDay[] = [];
  d.time.forEach((date, i) => {
    const max = num(d.temperature_2m_max?.[i]);
    const min = num(d.temperature_2m_min?.[i]);
    if (typeof date === 'string' && max !== null && min !== null) out.push({ date, max, min, ith: ithByDay.get(date) ?? null });
  });
  return out.length ? out : null;
}

export interface FarmLimit {
  name: string;
  threshold: number;
}

interface PlaceRow {
  device_id: string;
  place_id: string;
  label: string | null;
  lat: number;
  lon: number;
  heat: string;
  cold: string;
  ith: string;
  heat_notified_date: string | null;
  cold_notified_date: string | null;
  ith_notified_date: string | null;
  subscription: string;
  timezone: string;
  notify_hour: number;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Revisa los corrales a partir de la hora de aviso de cada dispositivo y avisa lo de mañana (calor, frío o ITH alto), una vez por
 * lugar, tipo y fecha. Devuelve cuántos avisos salieron y cuántos dispositivos se borraron (suscripción vencida).
 */
export async function runFarmWatch(db: Db, push: PushSender, source: FarmWeatherSource, now = new Date()): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  const gone = new Set<string>();
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');
  async function send(row: { device_id: string; subscription: string }, payload: PushPayload): Promise<boolean> {
    if (gone.has(row.device_id)) return false;
    const ok = await push.send(JSON.parse(row.subscription) as PushSubscriptionJson, payload);
    if (!ok) {
      removeDevice.run(row.device_id);
      gone.add(row.device_id);
      result.removed++;
      return false;
    }
    result.sent++;
    return true;
  }
  const rows = db.prepare('SELECT f.*, d.subscription, d.timezone, d.notify_hour FROM farm_places f JOIN devices d ON d.id = f.device_id').all() as unknown as PlaceRow[];
  const weather = new Map<string, Promise<FarmDay[] | null>>();
  const weatherOf = (lat: number, lon: number) => {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (!weather.has(key)) weather.set(key, source(lat, lon));
    return weather.get(key)!;
  };
  const mark = {
    heat: db.prepare('UPDATE farm_places SET heat_notified_date = ? WHERE device_id = ? AND place_id = ?'),
    cold: db.prepare('UPDATE farm_places SET cold_notified_date = ? WHERE device_id = ? AND place_id = ?'),
    ith: db.prepare('UPDATE farm_places SET ith_notified_date = ? WHERE device_id = ? AND place_id = ?'),
  };
  for (const row of rows) {
    const { day, hour } = localParts(now, row.timezone);
    if (hour < row.notify_hour) continue;
    const tomorrow = addDays(day, 1);
    const heat = JSON.parse(row.heat) as FarmLimit[];
    const cold = JSON.parse(row.cold) as FarmLimit[];
    const ithL = JSON.parse(row.ith) as FarmLimit[];
    const want = { heat: heat.length > 0 && row.heat_notified_date !== tomorrow, cold: cold.length > 0 && row.cold_notified_date !== tomorrow, ith: ithL.length > 0 && row.ith_notified_date !== tomorrow };
    if (!want.heat && !want.cold && !want.ith) continue;
    const days = await weatherOf(row.lat, row.lon);
    const d = days?.find((x) => x.date === tomorrow);
    if (!d) continue;
    const base = { placeId: row.place_id, label: row.label, date: tomorrow };
    if (want.heat) {
      const hit = heat.filter((s) => d.max >= s.threshold).map((s) => s.name);
      if (hit.length && (await send(row, { type: 'garden', garden: { kind: 'farmHeat', ...base, temp: Math.round(d.max), species: [...new Set(hit)] } }))) mark.heat.run(tomorrow, row.device_id, row.place_id);
    }
    if (want.cold) {
      const hit = cold.filter((s) => d.min <= s.threshold).map((s) => s.name);
      if (hit.length && (await send(row, { type: 'garden', garden: { kind: 'farmCold', ...base, temp: Math.round(d.min), species: [...new Set(hit)] } }))) mark.cold.run(tomorrow, row.device_id, row.place_id);
    }
    if (want.ith && d.ith !== null) {
      const hit = ithL.filter((s) => d.ith! >= s.threshold).map((s) => s.name);
      if (hit.length && (await send(row, { type: 'garden', garden: { kind: 'farmIth', ...base, ith: Math.round(d.ith), species: [...new Set(hit)] } }))) mark.ith.run(tomorrow, row.device_id, row.place_id);
    }
  }
  return result;
}
