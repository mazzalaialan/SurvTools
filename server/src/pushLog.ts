import type { Db } from './db.ts';
import type { PushPayload, PushTarget } from './push.ts';

/**
 * Registro de los avisos mandados, para la pantalla «Avisos recibidos» de la app. En la APK el aviso de FCM llega sin texto (solo
 * «Tenés avisos nuevos», para que Google no vea el contenido: fcm.ts), así que la app consulta el detalle acá, a nuestro servidor.
 * Se guarda 7 días y se borra con la cuenta del dispositivo.
 */
export const PUSH_LOG_DAYS = 7;
const MAX_LISTED = 50;

// Sin importar isFcmTarget: push.ts importa este archivo.
export const pushTargetKey = (t: PushTarget): string => ('fcm' in t ? t.fcm : t.endpoint);

export function logPush(db: Db, target: PushTarget, payload: PushPayload, now = Date.now()): void {
  if (payload.type === 'test') return;
  db.prepare('DELETE FROM push_log WHERE sent_at < ?').run(now - PUSH_LOG_DAYS * 86_400_000);
  db.prepare('INSERT INTO push_log (target, sent_at, payload) VALUES (?, ?, ?)').run(pushTargetKey(target), now, JSON.stringify(payload));
}

/** Los últimos avisos de una suscripción, el más nuevo primero. */
export function recentPushes(db: Db, target: PushTarget, now = Date.now()): { sentAt: number; payload: PushPayload }[] {
  const rows = db
    .prepare('SELECT sent_at, payload FROM push_log WHERE target = ? AND sent_at >= ? ORDER BY sent_at DESC, id DESC LIMIT ?')
    .all(pushTargetKey(target), now - PUSH_LOG_DAYS * 86_400_000, MAX_LISTED) as { sent_at: number; payload: string }[];
  return rows.map((r) => ({ sentAt: r.sent_at, payload: JSON.parse(r.payload) as PushPayload }));
}

export function forgetPushes(db: Db, target: PushTarget): void {
  db.prepare('DELETE FROM push_log WHERE target = ?').run(pushTargetKey(target));
}
