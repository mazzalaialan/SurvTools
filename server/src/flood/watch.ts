import type { Db } from '../db.ts';
import { bearingDeg, distanceKm } from '../places.ts';
import type { PushSender, PushSubscriptionJson } from '../push.ts';
import { RIVER_RADIUS_KM, type PlaceRow } from '../rivers/watch.ts';
import { cellKey, fetchClimate, findCell, MIN_MEAN_M3S, type FloodDay, type ReturnLevels } from './glofas.ts';

/**
 * Avisa de una crecida pronosticada por GloFAS (ver glofas.ts) en el río que pasa cerca de un lugar: «donde estoy», los waypoints
 * con aviso, las reservas y la huerta (los mismos que los volcanes y los ríos), de los dispositivos con los peligros naturales prendidos.
 *
 * - Se avisa desde la crecida de 5 años (nivel 1) y otra vez si llega a la de 20 (nivel 2), con la mediana del ensamble: la de
 *   2 años salta sola en ríos con represas (el Neuquén la pasaba el día de la prueba) y daría avisos de más.
 * - Un aviso por crecida y lugar (hazard_notices, clave glofas:<celda>); cuando todo el pronóstico baja de la de 2 años se borra
 *   lo avisado y la próxima crecida avisa de nuevo.
 * - Los lugares a menos de RIVER_RADIUS_KM de una estación oficial con umbrales (INA, ANA) no se miran: manda la estación.
 */

/** Un lugar con río se vuelve a revisar al año (los umbrales cambian poco); uno sin río, a los 180 días. */
export const RIVER_RECHECK_MS = 365 * 86_400_000;
export const NO_RIVER_RECHECK_MS = 180 * 86_400_000;
/** Lugares nuevos que se resuelven por vuelta: la serie de umbrales cuenta como ~650 consultas de Open-Meteo. */
export const NEW_POINTS_PER_TICK = 2;
/** Cada cuánto se mira (GloFAS sale una vez por día). */
export const FLOOD_EVERY_MS = 6 * 3_600_000;

export const pointKey = (lat: number, lon: number): string => `${lat.toFixed(2)},${lon.toFixed(2)}`;

export interface FloodPoint extends ReturnLevels {
  cellLat: number;
  cellLon: number;
}

interface Row {
  point_key: string;
  cell_lat: number | null;
  cell_lon: number | null;
  mean: number | null;
  q2: number | null;
  q5: number | null;
  q20: number | null;
  checked_at: number;
}

/** Los lugares que se miran: sin los que tienen una estación oficial con umbrales a menos de RIVER_RADIUS_KM. */
export function floodPlaces(places: PlaceRow[], official: { lat: number; lon: number }[]): PlaceRow[] {
  return places.filter((p) => !official.some((s) => Math.abs(s.lat - p.lat) < 0.1 && distanceKm(p, s) <= RIVER_RADIUS_KM));
}

/** Lugares sin resolver todavía o vencidos (claves de pointKey, sin repetir). */
export function pendingPoints(db: Db, places: { lat: number; lon: number }[], now = new Date()): { key: string; lat: number; lon: number }[] {
  const get = db.prepare('SELECT cell_lat, checked_at FROM flood_points WHERE point_key = ?');
  const seen = new Set<string>();
  const out: { key: string; lat: number; lon: number }[] = [];
  for (const p of places) {
    const key = pointKey(p.lat, p.lon);
    if (seen.has(key)) continue;
    seen.add(key);
    const r = get.get(key) as Pick<Row, 'cell_lat' | 'checked_at'> | undefined;
    if (r && now.getTime() - r.checked_at < (r.cell_lat === null ? NO_RIVER_RECHECK_MS : RIVER_RECHECK_MS)) continue;
    out.push({ key, lat: +p.lat.toFixed(2), lon: +p.lon.toFixed(2) });
  }
  return out;
}

/** Busca la celda del río y sus umbrales de hasta `max` lugares pendientes y los guarda. Reusa los umbrales de una celda ya conocida. */
export async function resolvePoints(db: Db, points: { key: string; lat: number; lon: number }[], fetchImpl: typeof fetch = fetch, now = new Date(), max = NEW_POINTS_PER_TICK): Promise<number> {
  const save = db.prepare('INSERT OR REPLACE INTO flood_points (point_key, cell_lat, cell_lon, mean, q2, q5, q20, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const known = db.prepare('SELECT mean, q2, q5, q20 FROM flood_points WHERE abs(cell_lat - ?) < 0.001 AND abs(cell_lon - ?) < 0.001 AND q5 IS NOT NULL LIMIT 1');
  let done = 0;
  for (const p of points.slice(0, max)) {
    const cell = await findCell(p.lat, p.lon, fetchImpl);
    let levels: Pick<ReturnLevels, 'mean' | 'q2' | 'q5' | 'q20'> | null = null;
    if (cell) levels = (known.get(cell.lat, cell.lon) as Pick<ReturnLevels, 'mean' | 'q2' | 'q5' | 'q20'> | undefined) ?? (await fetchClimate(cell.lat, cell.lon, fetchImpl));
    if (cell && levels && levels.mean >= MIN_MEAN_M3S) save.run(p.key, cell.lat, cell.lon, levels.mean, levels.q2, levels.q5, levels.q20, now.getTime());
    else save.run(p.key, null, null, null, null, null, null, now.getTime());
    done++;
  }
  return done;
}

/** La celda y los umbrales de un lugar, si ya se resolvió y tiene río. */
export function pointFor(db: Db, p: { lat: number; lon: number }): FloodPoint | null {
  const r = db.prepare('SELECT * FROM flood_points WHERE point_key = ?').get(pointKey(p.lat, p.lon)) as Row | undefined;
  if (!r || r.cell_lat === null || r.cell_lon === null || r.q5 === null || r.q2 === null || r.q20 === null || r.mean === null) return null;
  return { cellLat: r.cell_lat, cellLon: r.cell_lon, mean: r.mean, q2: r.q2, q5: r.q5, q20: r.q20, years: 0 };
}

/** Las celdas que hay que pronosticar para estos lugares (sin repetir). */
export function cellsFor(db: Db, places: { lat: number; lon: number }[]): { lat: number; lon: number }[] {
  const out = new Map<string, { lat: number; lon: number }>();
  for (const p of places) {
    const f = pointFor(db, p);
    if (f) out.set(cellKey(f.cellLat, f.cellLon), { lat: f.cellLat, lon: f.cellLon });
  }
  return [...out.values()];
}

export interface FloodOutlook {
  /** 0 = nada, 1 = la mediana pasa la crecida de 5 años, 2 = la de 20 años. */
  level: 0 | 1 | 2;
  /** Primer día en que llega a ese nivel (AAAA-MM-DD). */
  date: string | null;
  /** Mayor mediana del pronóstico (m³/s). */
  peak: number;
  /** Todo el pronóstico por debajo de la crecida de 2 años: terminó el episodio. */
  calm: boolean;
}

export function outlook(days: FloodDay[], t: Pick<ReturnLevels, 'q2' | 'q5' | 'q20'>): FloodOutlook {
  const lvl = (q: number): 0 | 1 | 2 => (q >= t.q20 ? 2 : q >= t.q5 ? 1 : 0);
  let level: 0 | 1 | 2 = 0;
  let date: string | null = null;
  let peak = 0;
  for (const d of days) {
    const l = lvl(d.median);
    if (l > level) {
      level = l;
      date = d.date;
    }
    peak = Math.max(peak, d.median);
  }
  return { level, date, peak, calm: days.every((d) => d.median < t.q2) };
}

export async function runFloodWatch(db: Db, push: PushSender, places: PlaceRow[], forecasts: Map<string, FloodDay[]>, now = new Date()): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  const previous = db.prepare('SELECT level FROM hazard_notices WHERE device_id = ? AND place_id = ? AND event_key = ?');
  const mark = db.prepare('INSERT OR REPLACE INTO hazard_notices (device_id, place_id, event_key, level, notified_at) VALUES (?, ?, ?, ?, ?)');
  const clear = db.prepare('DELETE FROM hazard_notices WHERE event_key = ?');
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');

  type Hit = { row: PlaceRow; key: string; point: FloodPoint; o: FloodOutlook; km: number };
  const byDevice = new Map<string, Hit[]>();
  const calmKeys = new Set<string>();
  for (const row of places) {
    const point = pointFor(db, row);
    if (!point) continue;
    const ck = cellKey(point.cellLat, point.cellLon);
    const days = forecasts.get(ck);
    if (!days?.length) continue;
    const o = outlook(days, point);
    const key = `glofas:${ck}`;
    if (o.calm) calmKeys.add(key);
    if (!o.level) continue;
    const before = previous.get(row.device_id, row.place_id, key) as { level: number } | undefined;
    if (before && before.level >= o.level) continue;
    byDevice.set(row.device_id, [...(byDevice.get(row.device_id) ?? []), { row, key, point, o, km: distanceKm(row, { lat: point.cellLat, lon: point.cellLon }) }]);
  }
  for (const key of calmKeys) clear.run(key);

  for (const [deviceId, hits] of byDevice) {
    hits.sort((a, b) => b.o.level - a.o.level || a.km - b.km);
    const h = hits[0]!;
    const stock = [...new Set(hits.filter((x) => x.row.stock).map((x) => x.row.label ?? ''))].filter(Boolean);
    const today = forecasts.get(cellKey(h.point.cellLat, h.point.cellLon))?.[0]?.median ?? null;
    const delivered = await push.send(JSON.parse(h.row.subscription) as PushSubscriptionJson, {
      type: 'flood',
      flood: {
        placeId: h.row.place_id,
        label: h.row.label,
        fixAt: h.row.fix_at,
        level: h.o.level as 1 | 2,
        date: h.o.date!,
        peak: Math.round(h.o.peak),
        ...(today !== null ? { today: Math.round(today) } : {}),
        q5: Math.round(h.point.q5),
        q20: Math.round(h.point.q20),
        distanceKm: Math.round(h.km * 10) / 10,
        bearing: Math.round(bearingDeg(h.row, { lat: h.point.cellLat, lon: h.point.cellLon })),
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
