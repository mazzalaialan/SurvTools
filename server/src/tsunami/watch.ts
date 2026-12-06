import { readFileSync } from 'node:fs';
import type { Db } from '../db.ts';
import { distanceKm, withoutDuplicateHere } from '../places.ts';
import type { PushSender, PushSubscriptionJson } from '../push.ts';
import type { TsunamiBulletin, TsunamiLevel } from './ptwc.ts';

/**
 * Avisa de un boletín de tsunami del PTWC a los lugares que están cerca de la costa de un país
 * amenazado: «donde estoy», los waypoints con aviso, las reservas y la huerta (los mismos que los
 * volcanes), de los dispositivos que no apagaron los peligros naturales.
 *
 * - Un aviso por evento y dispositivo, y otro si sube el nivel (en hazard_notices, clave ptwc:<evento>).
 * - Cuando el PTWC da por terminada la amenaza, un aviso de «terminó» a quien había recibido uno.
 * - «Cerca de la costa» es a menos de COAST_KM de la costa de ese país (tsunami/coasts.json, que
 *   arma tools/geo-data/tsunami-coasts.mjs). Hoy: Chile, Perú, Ecuador y el Pacífico de Colombia.
 */

/** Hasta dónde tierra adentro se avisa. Un tsunami entra pocos km, pero el lugar guardado puede ser una ciudad entera o un camino. */
export const COAST_KM = 20;

type Point = [number, number];
const COASTS = (JSON.parse(readFileSync(new URL('./coasts.json', import.meta.url), 'utf8')) as { countries: Record<string, Point[]> }).countries;

/** Distancia (km) del lugar a la costa de ese país, o null si el país no está en el archivo de costas. */
export function coastKm(country: string, p: { lat: number; lon: number }): number | null {
  const pts = COASTS[country];
  if (!pts) return null;
  let best = Infinity;
  for (const [lon, lat] of pts) {
    // Descarte rápido por latitud (1° ≈ 111 km) antes de la cuenta exacta.
    if (Math.abs(lat - p.lat) > Math.min(best, 500) / 111) continue;
    const d = distanceKm(p, { lat, lon });
    if (d < best) best = d;
  }
  return best;
}

interface PlaceRow {
  device_id: string;
  place_id: string;
  label: string | null;
  lat: number;
  lon: number;
  fix_at: string | null;
  subscription: string;
  stock: number;
}

interface Hit {
  row: PlaceRow;
  country: string;
  level: TsunamiLevel;
  possible: boolean;
  coastKm: number;
}

/** Qué amenaza del boletín le toca a un lugar (la de nivel más alto), o null. */
export function threatFor(b: TsunamiBulletin, p: { lat: number; lon: number }): Omit<Hit, 'row'> | null {
  let best: Omit<Hit, 'row'> | null = null;
  for (const t of b.threats) {
    const km = coastKm(t.country, p);
    if (km === null || km > COAST_KM) continue;
    // «Costas a menos de N km del epicentro»: el lugar también tiene que estar dentro de ese radio.
    if (t.withinKm && b.lat !== undefined && b.lon !== undefined && distanceKm(p, { lat: b.lat, lon: b.lon }) > t.withinKm + COAST_KM) continue;
    if (!best || t.level > best.level || (t.level === best.level && km < best.coastKm)) best = { country: t.country, level: t.level, possible: t.possible === true, coastKm: km };
  }
  return best;
}

/** La llegada estimada más cercana al lugar (a menos de 300 km), si el boletín trae la tabla. */
function nearestEta(b: TsunamiBulletin, p: { lat: number; lon: number }) {
  return b.etas
    .map((e) => ({ e, km: distanceKm(p, e) }))
    .filter(({ km }) => km <= 300)
    .sort((a, c) => a.km - c.km)[0]?.e;
}

export async function runTsunamiWatch(db: Db, push: PushSender, bulletins: TsunamiBulletin[], now = new Date(), hereMaxAgeMs = 24 * 3_600_000): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  if (!bulletins.length) return result;
  const rows = [
    ...withoutDuplicateHere(
      db
        .prepare(`SELECT p.device_id, p.place_id, p.label, p.lat, p.lon, p.fix_at, d.subscription, 0 AS stock FROM rain_places p JOIN devices d ON d.id = p.device_id WHERE d.hazards = 1`)
        .all() as unknown as PlaceRow[],
    ).filter((r) => r.fix_at === null || now.getTime() - Date.parse(r.fix_at) <= hereMaxAgeMs),
    ...(db
      .prepare(
        `SELECT s.device_id, 'stock:' || s.place_id AS place_id, s.label, s.lat, s.lon, NULL AS fix_at, d.subscription, 1 AS stock FROM stock_places s JOIN devices d ON d.id = s.device_id WHERE d.hazards = 1
         UNION ALL
         SELECT g.device_id, 'garden:' || g.place_id AS place_id, g.label, g.lat, g.lon, NULL AS fix_at, d.subscription, 0 AS stock FROM garden_places g JOIN devices d ON d.id = g.device_id WHERE d.hazards = 1`,
      )
      .all() as unknown as PlaceRow[]),
  ];
  const byDevice = new Map<string, PlaceRow[]>();
  for (const r of rows) byDevice.set(r.device_id, [...(byDevice.get(r.device_id) ?? []), r]);
  const previous = db.prepare('SELECT level FROM hazard_notices WHERE device_id = ? AND place_id = ? AND event_key = ?');
  const anyNotice = db.prepare('SELECT place_id FROM hazard_notices WHERE device_id = ? AND event_key = ? AND level > 0 LIMIT 1');
  const mark = db.prepare('INSERT OR REPLACE INTO hazard_notices (device_id, place_id, event_key, level, notified_at) VALUES (?, ?, ?, ?, ?)');
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');

  for (const [deviceId, places] of byDevice) {
    for (const b of bulletins) {
      const key = `ptwc:${b.eventId}`;
      const base = { magnitude: b.magnitude, location: b.location, url: b.url };
      let payload: Parameters<PushSender['send']>[1];
      let marks: [string, number][];
      if (b.final) {
        // Terminó: se avisa una vez, solo a quien había recibido un aviso de este evento.
        const before = anyNotice.get(deviceId, key) as { place_id: string } | undefined;
        if (!before || previous.get(deviceId, '*', `${key}:end`)) continue;
        const row = places.find((p) => p.place_id === before.place_id) ?? places[0]!;
        payload = { type: 'tsunami', tsunami: { placeId: row.place_id, label: row.label, fixAt: row.fix_at, country: '', level: 1, ended: true, ...base } };
        marks = [['*', 0]];
      } else {
        const hits = places
          .map((row) => {
            const t = threatFor(b, row);
            return t ? { row, ...t } : null;
          })
          .filter((h): h is Hit => {
            if (!h) return false;
            const before = previous.get(deviceId, h.row.place_id, key) as { level: number } | undefined;
            return !before || before.level < h.level;
          })
          .sort((a, c) => c.level - a.level || a.coastKm - c.coastKm);
        if (!hits.length) continue;
        const h = hits[0]!;
        const eta = nearestEta(b, h.row);
        const stock = [...new Set(hits.filter((x) => x.row.stock).map((x) => x.row.label ?? ''))].filter(Boolean);
        payload = {
          type: 'tsunami',
          tsunami: {
            placeId: h.row.place_id,
            label: h.row.label,
            fixAt: h.row.fix_at,
            country: h.country,
            level: h.level,
            ...(h.possible ? { possible: true } : {}),
            ...(eta ? { eta: new Date(eta.at).toISOString(), etaPlace: eta.place } : {}),
            ...(stock.length ? { stock } : {}),
            ...base,
          },
        };
        marks = hits.map((x) => [x.row.place_id, x.level]);
      }
      const row = places[0]!;
      const delivered = await push.send(JSON.parse(row.subscription) as PushSubscriptionJson, payload);
      if (!delivered) {
        removeDevice.run(deviceId);
        result.removed++;
        break;
      }
      for (const [placeId, level] of marks) mark.run(deviceId, placeId, b.final ? `${key}:end` : key, level, now.getTime());
      result.sent++;
    }
  }
  return result;
}
