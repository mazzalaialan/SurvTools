import type { Db } from '../db.ts';
import type { PushSender, PushSubscriptionJson } from '../push.ts';

/**
 * Tormentas solares del Space Weather Prediction Center (SWPC, NOAA): las escalas G (tormenta
 * geomagnética), S (radiación solar) y R (apagón de radio) de `products/noaa-scales.json`.
 * Gobierno de EE. UU. (dominio público); crédito «NOAA Space Weather Prediction Center».
 *
 * No dependen del lugar: una tormenta G3 o un apagón R3 afectan a todo el lado del planeta que
 * corresponda. Por eso se avisa una vez por dispositivo (decisión del dueño del 2026-12-06,
 * docs/investigaciones/alertas-nuevas.md), solo con G3 o más (GPS con errores, radio HF que se
 * corta) o R3 o más (apagón de HF de una hora en el lado de día).
 *
 * Qué trae el archivo (1 KB, se actualiza cada pocos minutos):
 * - "-1": las últimas 24 h del día anterior; "0": lo observado ahora (el máximo de las últimas horas).
 * - "1", "2", "3": los próximos tres días (UTC). G trae la escala pronosticada; R y S, solo
 *   probabilidades (MinorProb, MajorProb, Prob), sin escala.
 */

export const SWPC_SCALES = 'https://services.swpc.noaa.gov/products/noaa-scales.json';
export const SWPC_PAGE = 'https://www.swpc.noaa.gov/';

/** Desde qué nivel se avisa (G3 «fuerte» y R3 «fuerte» en las escalas de la NOAA). */
export const SPACE_MIN_LEVEL = 3;
/** Mientras la misma escala siga en el mismo nivel no se repite el aviso; pasado este tiempo, sí (una tormenta larga). */
export const SPACE_REPEAT_MS = 48 * 3_600_000;

export interface SpaceScales {
  /** Lo observado ahora: 0 a 5 cada una. */
  now: { g: number; s: number; r: number };
  /** El máximo G pronosticado de los próximos tres días y su fecha (AAAA-MM-DD, UTC), si hay. */
  gForecast?: { level: number; date: string };
  /** Cuándo lo publicó el SWPC (ms). */
  issuedAt: number;
}

interface RawEntry {
  DateStamp?: string;
  TimeStamp?: string;
  R?: { Scale?: string | null };
  S?: { Scale?: string | null };
  G?: { Scale?: string | null };
}

const scale = (v: string | null | undefined) => {
  const n = v === null || v === undefined ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
};

export function parseSpaceScales(json: unknown): SpaceScales {
  const data = json as Record<string, RawEntry>;
  const cur = data?.['0'];
  if (!cur?.DateStamp || !cur.G || !cur.R || !cur.S) throw new Error('noaa-scales.json sin la entrada "0"');
  const issuedAt = Date.parse(`${cur.DateStamp}T${cur.TimeStamp ?? '00:00:00'}Z`);
  let gForecast: SpaceScales['gForecast'];
  for (const k of ['1', '2', '3']) {
    const e = data[k];
    const level = scale(e?.G?.Scale);
    if (e?.DateStamp && level > 0 && (!gForecast || level > gForecast.level)) gForecast = { level, date: e.DateStamp };
  }
  return { now: { g: scale(cur.G.Scale), s: scale(cur.S.Scale), r: scale(cur.R.Scale) }, ...(gForecast ? { gForecast } : {}), issuedAt: Number.isFinite(issuedAt) ? issuedAt : Date.now() };
}

export async function fetchSpaceScales(fetchImpl: typeof fetch = fetch): Promise<SpaceScales> {
  const res = await fetchImpl(SWPC_SCALES, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg (servidor propio)' } });
  if (!res.ok) throw new Error(`${SWPC_SCALES}: ${res.status}`);
  return parseSpaceScales(await res.json());
}

/** Qué se avisa: tormenta geomagnética en curso, apagón de radio en curso o tormenta pronosticada. */
export type SpaceKind = 'G' | 'R' | 'Gwatch';

interface Notice {
  kind: SpaceKind;
  level: number;
  /** Solo para la pronosticada. */
  date?: string;
}

export function spaceNotices(s: SpaceScales): Notice[] {
  const out: Notice[] = [];
  if (s.now.g >= SPACE_MIN_LEVEL) out.push({ kind: 'G', level: s.now.g });
  if (s.now.r >= SPACE_MIN_LEVEL) out.push({ kind: 'R', level: s.now.r });
  // La pronosticada solo si todavía no está pasando con ese nivel.
  if (s.gForecast && s.gForecast.level >= SPACE_MIN_LEVEL && s.gForecast.level > s.now.g) out.push({ kind: 'Gwatch', level: s.gForecast.level, date: s.gForecast.date });
  return out;
}

/**
 * Manda el aviso a cada dispositivo que no apagó los peligros naturales. En hazard_notices, con
 * place_id «*» y clave swpc:<G|R|Gwatch>: se repite si sube el nivel o si pasaron SPACE_REPEAT_MS.
 */
export async function runSpaceWeatherWatch(db: Db, push: PushSender, s: SpaceScales, now = new Date()): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  const notices = spaceNotices(s);
  if (!notices.length) return result;
  const devices = db.prepare('SELECT id, subscription FROM devices WHERE hazards = 1').all() as unknown as { id: string; subscription: string }[];
  const previous = db.prepare("SELECT level, notified_at FROM hazard_notices WHERE device_id = ? AND place_id = '*' AND event_key = ?");
  const mark = db.prepare("INSERT OR REPLACE INTO hazard_notices (device_id, place_id, event_key, level, notified_at) VALUES (?, '*', ?, ?, ?)");
  const removeDevice = db.prepare('DELETE FROM devices WHERE id = ?');
  for (const d of devices) {
    for (const n of notices) {
      const key = `swpc:${n.kind}`;
      const before = previous.get(d.id, key) as { level: number; notified_at: number } | undefined;
      if (before && before.level >= n.level && now.getTime() - before.notified_at < SPACE_REPEAT_MS) continue;
      const delivered = await push.send(JSON.parse(d.subscription) as PushSubscriptionJson, {
        type: 'space',
        space: { kind: n.kind, level: n.level, ...(n.date ? { date: n.date } : {}), url: SWPC_PAGE },
      });
      if (!delivered) {
        removeDevice.run(d.id);
        result.removed++;
        break;
      }
      mark.run(d.id, key, n.level, now.getTime());
      result.sent++;
    }
  }
  return result;
}
