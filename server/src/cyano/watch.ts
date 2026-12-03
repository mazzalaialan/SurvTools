import type { Db } from '../db.ts';
import { bearingDeg, distanceKm } from '../places.ts';
import type { PushSender, PushSubscriptionJson } from '../push.ts';
import { watchedPlaces } from '../rivers/watch.ts';
import type { CyanoPoint } from './pba.ts';

/**
 * Aviso push de cianobacterias (decisión del dueño, 2026-12-02): cuando un punto del cianosemáforo de la PBA o de las playas de
 * Montevideo está en naranja o rojo (bandera sanitaria) y un dispositivo tiene un lugar a menos de `CYANO_PUSH_RADIUS_KM` (su última
 * ubicación, un waypoint, una reserva o un cantero, los mismos lugares que los avisos de ríos y volcanes).
 *
 * Las fuentes publican una vez por semana y un naranja puede durar semanas: se avisa **una sola vez por punto y lugar** mientras dure
 * el episodio, y otra vez solo si pasa de naranja a rojo. Cuando el punto vuelve a verde o amarillo se borra lo avisado y el próximo
 * episodio avisa de nuevo. Un dato de más de `CYANO_PUSH_MAX_DAYS` días no avisa (ni da por terminado el episodio). El amarillo no
 * manda aviso: se ve en la app como precaución.
 */

/** Más cerca que esto, el punto «es tu agua»: el que tiene la última ubicación en Quilmes no recibe el aviso de una laguna de Chascomús. */
export const CYANO_PUSH_RADIUS_KM = 10;
/** Igual que el mapa de alertas (app/src/modules/navigation/cyano.ts, CYANO_MAP_MAX_DAYS). */
export const CYANO_PUSH_MAX_DAYS = 14;

export type CyanoSourceKey = 'pba' | 'montevideo' | 'aic' | 'uruguay';

const rank = (l: CyanoPoint['level']): number => (l === 'ROJO' ? 2 : l === 'NARANJA' ? 1 : 0);
const pointKey = (src: CyanoSourceKey, p: CyanoPoint) => `cyano:${src}:${p.municipio}|${p.punto}`;

export async function runCyanoWatch(
  db: Db,
  push: PushSender,
  sources: Partial<Record<CyanoSourceKey, CyanoPoint[]>>,
  now = new Date(),
  hereMaxAgeMs = 24 * 3_600_000,
): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  const fresh = (Object.entries(sources) as [CyanoSourceKey, CyanoPoint[]][]).flatMap(([src, pts]) =>
    pts.filter((p) => p.date && now.getTime() - Date.parse(`${p.date}T12:00:00-03:00`) <= CYANO_PUSH_MAX_DAYS * 86_400_000).map((p) => ({ src, p, key: pointKey(src, p) })),
  );
  if (!fresh.length) return result;

  // Verde o amarillo: terminó el episodio; el próximo naranja avisa de nuevo. «Sin datos» no cambia nada.
  const forget = db.prepare('DELETE FROM hazard_notices WHERE event_key = ?');
  for (const { p, key } of fresh) if (p.level === 'VERDE' || p.level === 'AMARILLO') forget.run(key);

  const alerts = fresh.filter(({ p }) => rank(p.level) > 0);
  if (!alerts.length) return result;
  const byDevice = new Map<string, ReturnType<typeof watchedPlaces>>();
  for (const r of watchedPlaces(db, now, hereMaxAgeMs)) byDevice.set(r.device_id, [...(byDevice.get(r.device_id) ?? []), r]);
  const previous = db.prepare('SELECT level FROM hazard_notices WHERE device_id = ? AND place_id = ? AND event_key = ?');
  const mark = db.prepare('INSERT OR REPLACE INTO hazard_notices (device_id, place_id, event_key, level, notified_at) VALUES (?, ?, ?, ?, ?)');
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');

  for (const [deviceId, places] of byDevice) {
    for (const { src, p, key } of alerts) {
      const hit = places
        .map((row) => ({ row, km: distanceKm(row, p) }))
        .filter(({ row, km }) => {
          if (km > CYANO_PUSH_RADIUS_KM) return false;
          const before = previous.get(deviceId, row.place_id, key) as { level: number } | undefined;
          return !before || before.level < rank(p.level);
        })
        .sort((a, b) => a.km - b.km);
      if (!hit.length) continue;
      const { row, km } = hit[0]!;
      const delivered = await push.send(JSON.parse(row.subscription) as PushSubscriptionJson, {
        type: 'cyano',
        cyano: {
          placeId: row.place_id,
          label: row.label,
          fixAt: row.fix_at,
          source: src,
          point: p.punto,
          area: p.municipio,
          level: p.level === 'ROJO' ? 'red' : 'orange',
          date: p.date,
          lat: p.lat,
          lon: p.lon,
          distanceKm: Math.round(km * 10) / 10,
          bearing: Math.round(bearingDeg(row, p)) % 360,
        },
      });
      if (!delivered) {
        removeDevice.run(deviceId);
        result.removed++;
        break;
      }
      for (const h of hit) mark.run(deviceId, h.row.place_id, key, rank(p.level), now.getTime());
      result.sent++;
    }
  }
  return result;
}
