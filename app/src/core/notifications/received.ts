type Lang = 'es' | 'en' | 'pt';
import {
  airNotification,
  alertsNotification,
  cyanoNotification,
  floodNotification,
  gardenNotification,
  hazardNotification,
  lightningNotification,
  officialNotification,
  rainNotification,
  riverNotification,
  spaceNotification,
  tsunamiNotification,
  updateNotification,
  volcanoNotification,
  type AirPush,
  type AlertSummary,
  type CyanoPush,
  type FloodPush,
  type GardenPush,
  type HazardPush,
  type LightningPush,
  type OfficialPush,
  type RainPush,
  type RiverPush,
  type SpacePush,
  type TsunamiPush,
  type UpdatePush,
  type VolcanoPush,
} from './format';
import { readNotificationState } from './state';
import { today } from '@/modules/inventory/domain/dates';

/**
 * «Avisos recibidos»: en la APK el aviso de FCM llega sin texto («Tenés avisos nuevos», para que Google no vea el contenido) y el detalle
 * se consulta a nuestro servidor, que guarda 7 días lo que mandó a este dispositivo (server/src/pushLog.ts).
 */
export interface ServerPush {
  type?: string;
  alerts?: AlertSummary[];
  rain?: RainPush;
  lightning?: LightningPush;
  update?: UpdatePush;
  hazard?: HazardPush;
  garden?: GardenPush;
  official?: OfficialPush;
  volcano?: VolcanoPush;
  tsunami?: TsunamiPush;
  space?: SpacePush;
  flood?: FloodPush;
  air?: AirPush;
  river?: RiverPush;
  cyano?: CyanoPush;
  outing?: { outingId: string; title: string; body: string };
}

export interface ReceivedPush {
  sentAt: number;
  title: string;
  body: string;
  /** Pantalla que abre, como al tocar el aviso en la web (sw.ts). */
  url: string;
}

/** Texto y pantalla de un aviso, con las mismas funciones que la web; `at` es la hora del envío, para que «en 20 minutos» se lea bien. */
export function describePush(p: ServerPush, lang: Lang, at: number): Omit<ReceivedPush, 'sentAt'> | null {
  if (p.type === 'rain' && p.rain) return { ...rainNotification(p.rain, lang, at), url: '#/weather/forecast' };
  if (p.type === 'lightning' && p.lightning) return { ...lightningNotification(p.lightning, lang, at), url: '#/weather/forecast' };
  if (p.type === 'hazard' && p.hazard) return { ...hazardNotification(p.hazard, lang, at), url: '#/weather/map' };
  if (p.type === 'official' && p.official) return { ...officialNotification(p.official, lang, at), url: '#/weather/map' };
  if (p.type === 'volcano' && p.volcano) return { ...volcanoNotification(p.volcano, lang, at), url: '#/weather/map' };
  if (p.type === 'tsunami' && p.tsunami) return { ...tsunamiNotification(p.tsunami, lang, at), url: '#/weather/map' };
  if (p.type === 'space' && p.space) return { ...spaceNotification(p.space, lang), url: '#/weather' };
  if (p.type === 'flood' && p.flood) return { ...floodNotification(p.flood, lang, at), url: '#/weather/navigation' };
  if (p.type === 'air' && p.air) return { ...airNotification(p.air, lang, at), url: '#/weather' };
  if (p.type === 'river' && p.river) return { ...riverNotification(p.river, lang, at), url: '#/weather/navigation' };
  if (p.type === 'cyano' && p.cyano) {
    const c = p.cyano;
    return { ...cyanoNotification(c, lang, at), url: `#/weather/navigation?lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}` };
  }
  if (p.type === 'garden' && p.garden) {
    const g = p.garden;
    const url = 'placeId' in g && g.placeId.startsWith('hydro:') ? `#/garden/hydro/${g.placeId.slice(6)}` : g.kind.startsWith('farm') ? '#/farm/herd' : '#/garden/beds';
    return { ...gardenNotification(g, lang), url };
  }
  if (p.type === 'outing' && p.outing) return { title: p.outing.title, body: p.outing.body, url: `#/training/outings/${encodeURIComponent(p.outing.outingId)}` };
  if (p.type === 'update' && p.update) return { ...updateNotification(p.update, lang), url: '#/' };
  if (p.type === 'alerts' && p.alerts?.length) return { ...alertsNotification(p.alerts, lang, today()), url: '#/inventory/alerts' };
  return null; // un tipo que esta versión de la app no conoce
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
