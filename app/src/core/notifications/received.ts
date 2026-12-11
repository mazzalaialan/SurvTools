type Lang = 'es' | 'en' | 'pt';
import { pushNotice, type ServerPush } from './format';
import { readNotificationState } from './state';
import { today } from '@/modules/inventory/domain/dates';

/**
 * «Avisos recibidos»: en la APK el aviso de FCM llega sin texto («Tenés avisos nuevos», para que Google no vea el contenido) y el detalle
 * se consulta a nuestro servidor, que guarda 7 días lo que mandó a este dispositivo (server/src/pushLog.ts).
 */
export type { ServerPush };

export interface ReceivedPush {
  sentAt: number;
  title: string;
  body: string;
  /** Pantalla que abre, como al tocar el aviso en la web (sw.ts). */
  url: string;
}

/** Texto y pantalla de un aviso, con la misma tabla que la web; `at` es la hora del envío, para que «en 20 minutos» se lea bien. */
export function describePush(p: ServerPush, lang: Lang, at: number): Omit<ReceivedPush, 'sentAt'> | null {
  const n = p.type === 'test' ? null : pushNotice(p, lang, at, today());
  return n && { title: n.title, body: n.body, url: n.url };
}

/** `null` si no hay servidor configurado; lanza si no se pudo consultar (sin conexión, servidor caído). */
export async function fetchReceivedPushes(lang: Lang): Promise<ReceivedPush[] | null> {
  const { push } = await readNotificationState();
  if (!push) return null;
  const res = await fetch(`${push.serverUrl}/api/devices/${push.deviceId}/notifications`, { headers: { authorization: `Bearer ${push.token}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { notifications } = (await res.json()) as { notifications: { sentAt: number; payload: ServerPush }[] };
  return notifications.flatMap((n) => {
    const d = describePush(n.payload, lang, n.sentAt);
    return d ? [{ sentAt: n.sentAt, ...d }] : [];
  });
}
