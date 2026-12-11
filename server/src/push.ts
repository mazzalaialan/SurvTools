import webpush from 'web-push';
import { getSetting, setSetting, type Db } from './db.ts';
import type { FcmSender, FcmTarget } from './fcm.ts';
import { logPush } from './pushLog.ts';
import { localParts } from './time.ts';
import { inTimeZone, pushNotice, type PushNotice } from '../../app/src/core/notifications/format.ts';

export interface PushSubscriptionJson {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export type GardenPush =
  | { kind: 'frost'; placeId: string; label: string | null; date: string; min: number; crops: string[] }
  | { kind: 'water'; placeId: string; label: string | null; mm: number; rain: number }
  | { kind: 'tasks'; tasks: string[] }
  // Granja (farm/watch.ts): calor o frío de mañana en un corral, o índice temperatura-humedad alto para las vacas.
  | { kind: 'farmHeat'; placeId: string; label: string | null; date: string; temp: number; species: string[] }
  | { kind: 'farmCold'; placeId: string; label: string | null; date: string; temp: number; species: string[] }
  | { kind: 'farmIth'; placeId: string; label: string | null; date: string; ith: number; species: string[] };

/** Contenido de la notificación; la app la arma en el idioma del usuario (ver app/src/sw.ts). */
export interface PushPayload {
  type: 'alerts' | 'rain' | 'lightning' | 'test' | 'update' | 'hazard' | 'garden' | 'official' | 'volcano' | 'river' | 'outing' | 'cyano' | 'tsunami' | 'space' | 'flood' | 'air';
  alerts?: { itemName: string; kind: string; dueDate: string | null }[];
  /** Aviso de lluvia en un lugar; `label` null = "donde estoy", y `fixAt` es de cuándo es esa ubicación. */
  rain?: { placeId: string; label: string | null; state: 'raining' | 'soon'; inMinutes: number; mm: number; fixAt: string | null; observedMmH?: number; stronger?: boolean; startsAt?: number; update?: boolean; clear?: boolean };
  /** Rayo cercano: distancia (km) y rumbo (grados desde el lugar hacia el rayo). */
  lightning?: { placeId: string; label: string | null; distanceKm: number; bearing: number; fixAt: string | null };
  /** Peligro natural cerca: sismo (USGS) o evento de GDACS, con distancia y rumbo desde el lugar. */
  hazard?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    kind: 'quake' | 'TC' | 'FL' | 'WF' | 'VO';
    name: string;
    distanceKm: number;
    bearing: number;
    magnitude?: number;
    tsunami?: boolean;
    level?: 'Green' | 'Orange' | 'Red';
    /** Ubicaciones con reserva del inventario dentro del radio: hay que ponerla a resguardo. */
    stock?: string[];
    url: string;
  };
  /**
   * Alerta oficial de un servicio meteorológico (SMN, DMC, INUMET) que incluye un lugar del dispositivo
   * (ver official/watch.ts). El texto es el del organismo; la app solo lo muestra.
   */
  official?: {
    key: string;
    source: 'SMN' | 'DMC' | 'INUMET' | 'INMET' | 'SENAMHI_BO' | 'SENAMHI_PE' | 'SIGMET';
    senderName: string;
    event: string;
    headline: string;
    severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
    onset: string;
    expires: string;
    /** Incluye "donde estoy". */
    here: boolean;
    fixAt: string | null;
    /** Waypoints, reservas o canteros con nombre dentro de la zona. */
    places: string[];
    stock: string[];
    url: string;
  };
  /** Volcán que subió su nivel de alerta técnica (OAVV) cerca de un lugar (ver volcanoes/watch.ts). */
  volcano?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    name: string;
    level: 'yellow' | 'orange' | 'red';
    distanceKm: number;
    bearing: number;
    stock?: string[];
    url: string;
    /** Organismo que da el nivel: OAVV (Argentina) o CENVUL (Perú). Sin él, OAVV. */
    source?: 'OAVV' | 'CENVUL';
  };
  /** Un río llegó al nivel de alerta o de evacuación de su estación (o bajó a aguas bajas) cerca de un lugar (ver rivers/watch.ts). */
  river?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    station: string;
    river: string;
    state: 'attention' | 'alert' | 'evac' | 'low';
    /** Organismo del dato: ANA (Brasil). Sin él, el INA. En Brasil `attention` es «atención», `alert` «alerta» y `evac` «inundación». */
    source?: 'ANA';
    level: number;
    threshold: number;
    /** Cuándo se midió (ISO); si es un aviso anticipado, cuándo el pronóstico indica que llegará. */
    at: string;
    /** Aviso anticipado: el INA pronostica que llegará a ese nivel (`level` es la altura prevista). */
    forecast?: boolean;
    distanceKm: number;
    bearing: number;
    stock?: string[];
  };
  /** Cianobacterias en naranja o rojo cerca de un lugar (ver cyano/watch.ts). */
  cyano?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    source: 'pba' | 'montevideo' | 'aic' | 'uruguay';
    point: string;
    area: string;
    level: 'orange' | 'red';
    /** Fecha del dato (AAAA-MM-DD). */
    date: string | null;
    lat: number;
    lon: number;
    distanceKm: number;
    bearing: number;
  };
  /**
   * Boletín de tsunami del PTWC que amenaza la costa de un país cerca de un lugar (ver tsunami/watch.ts). `level`: 1 = de 0,3 a 1 m
   * (o «olas peligrosas posibles» con `possible`), 2 = de 1 a 3 m, 3 = más de 3 m. `ended`: el PTWC dio por terminada la amenaza.
   */
  tsunami?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    /** Como lo escribe el boletín (en inglés y mayúsculas): «CHILE», «PERU». Vacío si `ended`. */
    country: string;
    level: 1 | 2 | 3;
    possible?: boolean;
    ended?: boolean;
    magnitude?: number;
    /** Dónde fue el sismo, como lo escribe el boletín. */
    location: string;
    /** Llegada estimada de la primera ola al punto de la tabla más cercano (ISO) y ese punto. */
    eta?: string;
    etaPlace?: string;
    stock?: string[];
    url: string;
  };
  /**
   * Tormenta solar del SWPC (ver spaceweather/swpc.ts), una por dispositivo, no por lugar. `kind`: G = tormenta geomagnética en
   * curso, R = apagón de radio en curso, Gwatch = tormenta geomagnética pronosticada para `date` (AAAA-MM-DD, UTC). `level`: 3 a 5.
   */
  space?: { kind: 'G' | 'R' | 'Gwatch'; level: number; date?: string; url: string };
  /**
   * Crecida pronosticada por GloFAS en el río más cercano a un lugar (ver flood/watch.ts). `level`: 1 = la mediana del ensamble pasa
   * la crecida de 5 años (`q5`), 2 = la de 20 años (`q20`); `date`, el primer día (AAAA-MM-DD); caudales en m³/s; `distanceKm` y
   * `bearing`, del lugar al centro de la celda del río. Es un aviso anticipado, no urgente.
   */
  flood?: {
    placeId: string;
    label: string | null;
    fixAt: string | null;
    level: 1 | 2;
    date: string;
    peak: number;
    today?: number;
    q5: number;
    q20: number;
    distanceKm: number;
    bearing: number;
    stock?: string[];
  };
  /**
   * Aire insalubre pronosticado (PM2.5 de CAMS por Open-Meteo, ver airquality/watch.ts): humo de incendios, contaminación o polvo.
   * `level`: 1 = promedio de 24 h desde 55,5 µg/m³, 2 = desde 125,5, 3 = desde 225,5 (EPA 2024). `from`: desde cuándo (ISO).
   * `dust`: más de la mitad es polvo, no humo.
   */
  air?: { placeId: string; label: string | null; fixAt: string | null; level: 1 | 2 | 3; pm25: number; from: string; dust?: boolean; stock?: string[] };
  /** Huerta: helada (por lugar), riego (por lugar) o las tareas del día juntas (ver garden/watch.ts). */
  garden?: GardenPush;
  /** Pasó la hora límite de regreso de una salida: el texto ya viene escrito por la app en su idioma (ver outings/watch.ts). */
  outing?: { outingId: string; title: string; body: string };
  /** Actualización importante: la app muestra el texto en su idioma (ver announce.ts). */
  update?: { version: string; title: { es: string; en: string }; body: { es: string; en: string } };
}

/**
 * A dónde se manda el aviso de un dispositivo (se guarda como JSON en `devices.subscription`, sin cambiar el esquema): la suscripción de
 * Web Push de un navegador o, en la app nativa, el token de FCM. El envío elige el camino por la forma del dato.
 */
export type PushTarget = PushSubscriptionJson | FcmTarget;
export const isFcmTarget = (t: PushTarget): t is FcmTarget => typeof (t as FcmTarget).fcm === 'string';

export interface PushSender {
  publicKey: string;
  /** ¿Hay una cuenta de FCM configurada? Sin ella, los dispositivos nativos no se registran. */
  fcmEnabled?: boolean;
  /** Devuelve `false` si la suscripción ya no existe (el dispositivo desinstaló o revocó el permiso). */
  send(subscription: PushTarget, payload: PushPayload): Promise<boolean>;
}

/** Prioridad del push (RFC 8030): alta para lo que no puede esperar. */
export function urgencyOf(payload: PushPayload): 'high' | 'normal' {
  return payload.type === 'outing' || payload.type === 'hazard' || payload.type === 'tsunami' || payload.type === 'official' || payload.type === 'volcano' || payload.type === 'river' || payload.type === 'cyano' || payload.type === 'lightning' || payload.type === 'rain' || payload.garden?.kind === 'frost' ? 'high' : 'normal';
}

/**
 * Texto del aviso para la APK que lo recibe cifrado: el mismo que muestra la web (app/src/core/notifications/format.ts, compartido; la imagen
 * Docker lo copia), en el idioma y la zona horaria del dispositivo. `undefined` si el tipo no tiene texto: va el aviso genérico.
 */
export function nativeNotice(db: Db, fcmToken: string, payload: PushPayload, now = Date.now()): PushNotice | undefined {
  const row = db.prepare("SELECT language, timezone FROM devices WHERE json_extract(subscription, '$.fcm') = ?").get(fcmToken) as { language: 'es' | 'en' | 'pt'; timezone: string } | undefined;
  if (!row) return undefined;
  return inTimeZone(row.timezone, () => pushNotice(payload, row.language, now, localParts(new Date(now), row.timezone).day)) ?? undefined;
}

/** Claves VAPID: se generan en el primer arranque y se guardan en la base. */
export function createPushSender(db: Db, subject: string, fcm: FcmSender | null = null): PushSender {
  let publicKey = getSetting(db, 'vapid_public');
  let privateKey = getSetting(db, 'vapid_private');
  if (!publicKey || !privateKey) {
    ({ publicKey, privateKey } = webpush.generateVAPIDKeys());
    setSetting(db, 'vapid_public', publicKey);
    setSetting(db, 'vapid_private', privateKey);
  }
  const details = { subject, publicKey, privateKey };

  return {
    publicKey,
    fcmEnabled: fcm !== null,
    async send(subscription, payload) {
      if (isFcmTarget(subscription)) {
        // Un dispositivo nativo sin FCM configurado (se quitó la cuenta): es un error de configuración, no un token vencido; no se borra el dispositivo.
        if (!fcm) throw new Error('fcm-not-configured');
        const delivered = await fcm.send(subscription, payload, urgencyOf(payload), subscription.key ? nativeNotice(db, subscription.fcm, payload) : undefined);
        if (delivered) logPush(db, subscription, payload);
        return delivered;
      }
      try {
        // El contenido viaja cifrado de punta a punta (RFC 8291): el servicio push no lo puede leer.
        // Lo urgente con prioridad alta: si no, Android puede demorarlo mientras el celular está en reposo.
        await webpush.sendNotification(subscription, JSON.stringify(payload), { vapidDetails: details, TTL: 24 * 3600, urgency: urgencyOf(payload) });
        logPush(db, subscription, payload);
        return true;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) return false;
        throw err;
      }
    },
  };
}
