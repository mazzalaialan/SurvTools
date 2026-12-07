import type { Db } from '../db.ts';
import type { PushSender, PushSubscriptionJson } from '../push.ts';
import type { PlaceRow } from '../rivers/watch.ts';

/**
 * Calidad del aire y humo de incendios: PM2.5 pronosticado por CAMS (Copernicus) a través de la API de Open-Meteo Air Quality
 * (`air-quality-api.open-meteo.com`, sin clave). Datos CC BY 4.0; la API gratuita es solo no comercial: se apaga con COMMERCIAL=1.
 *
 * El humo de los incendios entra por acá: CAMS incluye sus emisiones (GFAS) y el PM2.5 lo muestra (Viña del Mar, 2024-02-04:
 * 105 µg/m³ de promedio diario, contra 8 el día anterior; Porto Velho, septiembre de 2024: hasta 202). El NOAA HMS, que era la
 * idea original para el humo, no cubre Sudamérica (ver docs/FUENTES-DE-DATOS.md).
 *
 * Se avisa con el promedio de 24 horas más alto del pronóstico, con los cortes de la EPA (revisión 2024): 55,5 insalubre (1),
 * 125,5 muy insalubre (2) y 225,5 peligroso (3). Un aviso por episodio y lugar; otro si sube el nivel; cuando todo el pronóstico
 * baja de 35,5 se borra lo avisado. Es un modelo, no una medición: el aviso lo dice.
 */

export const AIR_API = 'https://air-quality-api.open-meteo.com';
export const AIR_LEVELS = [55.5, 125.5, 225.5] as const;
/** Por debajo de esto (moderado de la EPA) terminó el episodio. */
export const AIR_CALM = 35.5;
export const AIR_FORECAST_DAYS = 4;
export const AIR_EVERY_MS = 6 * 3_600_000;

/** Los lugares se agrupan de a 0,1° (la grilla de CAMS es de 0,4°): menos consultas y la misma respuesta. */
export const airKey = (lat: number, lon: number): string => `${lat.toFixed(1)},${lon.toFixed(1)}`;

export interface AirHour {
  /** ms (UTC). */
  t: number;
  pm25: number;
  pm10: number | null;
  dust: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseAir(points: { lat: number; lon: number }[], response: unknown): Map<string, AirHour[]> {
  const out = new Map<string, AirHour[]>();
  (Array.isArray(response) ? response : [response]).forEach((r: Record<string, unknown>, i) => {
    const p = points[i];
    const h = r?.hourly as { time?: string[]; pm2_5?: unknown[]; pm10?: unknown[]; dust?: unknown[] } | undefined;
    if (!p || !h?.time) return;
    const hours: AirHour[] = [];
    h.time.forEach((time, j) => {
      const pm25 = num(h.pm2_5?.[j]);
      if (pm25 !== null) hours.push({ t: Date.parse(`${time}Z`), pm25, pm10: num(h.pm10?.[j]), dust: num(h.dust?.[j]) });
    });
    if (hours.length) out.set(airKey(p.lat, p.lon), hours);
  });
  return out;
}

/** Pronóstico horario de varios puntos, de a 50 por pedido (cada punto cuenta como una consulta). */
export async function fetchAir(points: { lat: number; lon: number }[], fetchImpl: typeof fetch = fetch): Promise<Map<string, AirHour[]>> {
  const out = new Map<string, AirHour[]>();
  for (let i = 0; i < points.length; i += 50) {
    const part = points.slice(i, i + 50);
    const params = new URLSearchParams({
      latitude: part.map((p) => p.lat).join(','),
      longitude: part.map((p) => p.lon).join(','),
      hourly: 'pm2_5,pm10,dust',
      forecast_days: String(AIR_FORECAST_DAYS),
      timezone: 'GMT',
    });
    const res = await fetchImpl(`${AIR_API}/v1/air-quality?${params}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Open-Meteo Air Quality: HTTP ${res.status}`);
    for (const [k, v] of parseAir(part, await res.json())) out.set(k, v);
  }
  return out;
}

/** Los puntos (sin repetir, de a 0,1°) que hay que pedir para estos lugares. */
export function airPoints(places: { lat: number; lon: number }[]): { lat: number; lon: number }[] {
  const m = new Map<string, { lat: number; lon: number }>();
  for (const p of places) m.set(airKey(p.lat, p.lon), { lat: +p.lat.toFixed(1), lon: +p.lon.toFixed(1) });
  return [...m.values()];
}

export interface AirOutlook {
  /** 0 = nada, 1 a 3 según AIR_LEVELS. */
  level: 0 | 1 | 2 | 3;
  /** Promedio de 24 h más alto (µg/m³). */
  peak: number;
  /** Comienzo de la primera ventana de 24 h que llega a ese nivel (ms). */
  from: number | null;
  /** Más de la mitad del PM10 es polvo (del desierto o levantado por el viento), no humo. */
  dust: boolean;
  calm: boolean;
}

/** Promedios de 24 h corridos desde ahora (las horas pasadas no cuentan). */
export function airOutlook(hours: AirHour[], now = Date.now()): AirOutlook {
  const h = hours.filter((x) => x.t >= now - 3_600_000).sort((a, b) => a.t - b.t);
  const lvl = (v: number) => (v >= AIR_LEVELS[2] ? 3 : v >= AIR_LEVELS[1] ? 2 : v >= AIR_LEVELS[0] ? 1 : 0) as 0 | 1 | 2 | 3;
  let level: AirOutlook['level'] = 0;
  let peak = 0;
  let from: number | null = null;
  let dust = false;
  for (let i = 0; i + 24 <= h.length; i++) {
    const w = h.slice(i, i + 24);
    const mean = w.reduce((a, x) => a + x.pm25, 0) / 24;
    if (mean > peak) {
      peak = mean;
      const pm10 = w.reduce((a, x) => a + (x.pm10 ?? x.pm25), 0);
      dust = pm10 > 0 && w.reduce((a, x) => a + (x.dust ?? 0), 0) / pm10 > 0.5;
    }
    const l = lvl(mean);
    if (l > level) {
      level = l;
      from = w[0]!.t;
    }
  }
  return { level, peak, from, dust, calm: h.length >= 24 && peak < AIR_CALM };
}

export async function runAirWatch(db: Db, push: PushSender, places: PlaceRow[], forecasts: Map<string, AirHour[]>, now = new Date()): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  const previous = db.prepare('SELECT level FROM hazard_notices WHERE device_id = ? AND place_id = ? AND event_key = ?');
  const mark = db.prepare('INSERT OR REPLACE INTO hazard_notices (device_id, place_id, event_key, level, notified_at) VALUES (?, ?, ?, ?, ?)');
  const clear = db.prepare('DELETE FROM hazard_notices WHERE event_key = ?');
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');

  const outlooks = new Map<string, AirOutlook>();
  for (const [k, hours] of forecasts) {
    const o = airOutlook(hours, now.getTime());
    outlooks.set(k, o);
    if (o.calm) clear.run(`air:${k}`);
  }
  type Hit = { row: PlaceRow; key: string; o: AirOutlook };
  const byDevice = new Map<string, Hit[]>();
  for (const row of places) {
    const k = airKey(row.lat, row.lon);
    const o = outlooks.get(k);
    if (!o?.level) continue;
    const key = `air:${k}`;
    const before = previous.get(row.device_id, row.place_id, key) as { level: number } | undefined;
    if (before && before.level >= o.level) continue;
    byDevice.set(row.device_id, [...(byDevice.get(row.device_id) ?? []), { row, key, o }]);
  }
  for (const [deviceId, hits] of byDevice) {
    hits.sort((a, b) => b.o.level - a.o.level || b.o.peak - a.o.peak);
    const h = hits[0]!;
    const stock = [...new Set(hits.filter((x) => x.row.stock).map((x) => x.row.label ?? ''))].filter(Boolean);
    const delivered = await push.send(JSON.parse(h.row.subscription) as PushSubscriptionJson, {
      type: 'air',
      air: {
        placeId: h.row.place_id,
        label: h.row.label,
        fixAt: h.row.fix_at,
        level: h.o.level as 1 | 2 | 3,
        pm25: Math.round(h.o.peak),
        from: new Date(h.o.from!).toISOString(),
        ...(h.o.dust ? { dust: true } : {}),
        ...(stock.length ? { stock } : {}),
      },
    });
    if (!delivered) {
      removeDevice.run(deviceId);
      result.removed++;
      continue;
    }
    for (const x of hits) mark.run(deviceId, x.row.place_id, x.key, x.o.level, now.getTime());
    result.sent++;
  }
  return result;
}
