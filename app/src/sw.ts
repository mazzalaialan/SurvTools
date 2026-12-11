/// <reference lib="webworker" />
import { PrecacheController, PrecacheRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { SERVER_PAGES } from './core/portable/swRoutes';
import { db } from '@/core/db/db';
import { alertsNotification, pushNotice, type ServerPush } from '@/core/notifications/format';
import { selectNotifiable } from '@/core/notifications/notifiable';
import { readNotificationState, updateNotificationState } from '@/core/notifications/state';
import type { Settings } from '@/core/settings/settings';
import { today } from '@/modules/inventory/domain/dates';

declare const self: ServiceWorkerGlobalScope;

export const PERIODIC_SYNC_TAG = 'vikarg-alerts';
const ICON = 'brand/icon-192.png';
const ALERTS_URL = '#/inventory/alerts';

// ---------- Offline ----------

// El precache se maneja a mano (en vez de `precacheAndRoute`) para poder DEJAR PARA DESPUÉS la descarga de una versión nueva: la primera
// instalación baja todo sola (sin eso no habría app sin conexión), pero una actualización pregunta antes de bajar (ver `onInstall`).
const precacheProgress = { active: false, total: 0, done: 0, files: 0, filesDone: 0, sizes: {} as Record<string, number> };
const scopePath = new URL(self.registration.scope).pathname;
/** Ruta relativa al scope, como figura en `update-info.json` y en el manifiesto de Workbox. */
const relative = (url: string) => new URL(url, self.registration.scope).pathname.slice(scopePath.length);

const precache = new PrecacheController({
  plugins: [
    {
      // Cuenta cada archivo que termina de bajar durante la actualización confirmada, para la barra de progreso.
      fetchDidSucceed: async ({ request, response }) => {
        if (precacheProgress.active) {
          precacheProgress.filesDone += 1;
          precacheProgress.done += precacheProgress.sizes[relative(request.url)] ?? 0;
          void broadcast({ type: 'UPDATE_PROGRESS', ...progressMessage() });
        }
        return response;
      },
    },
  ],
});
precache.addToCacheList(self.__WB_MANIFEST);
registerRoute(new PrecacheRoute(precache));

type ClientMessage = { type: 'UPDATE_PENDING' | 'UPDATE_PROGRESS'; bytes: number | null; done?: number; files: number; filesDone?: number };
const progressMessage = () => ({ bytes: precacheProgress.total || null, done: precacheProgress.done, files: precacheProgress.files, filesDone: precacheProgress.filesDone });

// Canal entre el service worker nuevo y las páginas abiertas (BroadcastChannel): un worker que todavía se está instalando no recibe de forma
// confiable los `postMessage` de la página, y así tampoco hace falta saber qué pestañas hay.
const updateChannel = new BroadcastChannel('vikarg-update');
async function broadcast(message: ClientMessage): Promise<void> {
  updateChannel.postMessage(message);
}
updateChannel.onmessage = (event: MessageEvent) => {
  const type = (event.data as { type?: string } | undefined)?.type;
  // La página responde a «hay una versión nueva» (si ninguna responde, baja solo), confirma la descarga o pregunta cómo está.
  if (type === 'UPDATE_ACK') for (const resolve of ackResolvers.splice(0)) resolve();
  if (type === 'UPDATE_START') for (const resolve of startResolvers.splice(0)) resolve();
  if (type === 'UPDATE_QUERY') {
    if (awaitingPlan) void broadcast({ type: 'UPDATE_PENDING', bytes: awaitingPlan.bytes, files: awaitingPlan.files });
    else if (precacheProgress.active) void broadcast({ type: 'UPDATE_PROGRESS', ...progressMessage() });
  }
};

/** Qué archivos de la versión nueva todavía no están guardados y cuánto pesan (null si no se pudo saber el peso). */
async function planUpdate(): Promise<{ files: number; bytes: number | null }> {
  const cache = await caches.open(precache.strategy.cacheName);
  const pending: string[] = [];
  for (const [url, key] of precache.getURLsToCacheKeys()) if (!(await cache.match(key))) pending.push(url);
  let sizes: Record<string, number> = {};
  try {
    const res = await fetch(new URL(`update-info.json?v=${Date.now()}`, self.registration.scope), { cache: 'no-store' });
    if (res.ok) sizes = ((await res.json()) as { files?: Record<string, number> }).files ?? {};
  } catch {
    /* sin el archivo de pesos se baja igual: solo no se puede decir cuánto */
  }
  precacheProgress.sizes = sizes;
  // Los pocos archivos sin peso (como el manifiesto) son chicos: el total es «hasta» la suma de los que sí lo tienen. Sin archivo de pesos, no se sabe.
  const known = Object.keys(sizes).length > 0;
  precacheProgress.files = pending.length;
  precacheProgress.total = known ? pending.reduce((n, u) => n + (sizes[relative(u)] ?? 0), 0) : 0;
  return { files: pending.length, bytes: known ? precacheProgress.total : null };
}

/** La actualización que está esperando la confirmación (para volver a avisar si la página se recarga mientras tanto). */
let awaitingPlan: { files: number; bytes: number | null } | null = null;
let ackResolvers: (() => void)[] = [];
let startResolvers: (() => void)[] = [];
const waitFor = (list: 'ack' | 'start', ms?: number) =>
  new Promise<boolean>((resolve) => {
    const done = () => resolve(true);
    (list === 'ack' ? ackResolvers : startResolvers).push(done);
    if (ms) setTimeout(() => resolve(false), ms);
  });

/**
 * Instalación de la versión nueva. Primera instalación: baja todo. Actualización: si hay algo para bajar, le avisa a la página y ESPERA a que
 * la persona confirme (la versión vieja sigue funcionando; mientras el worker espera en «installing» no se puede activar a medias). Si ninguna
 * página responde (una versión vieja de la app que no sabe preguntar), baja todo solo como siempre.
 */
async function onInstall(event: ExtendableEvent): Promise<unknown> {
  const isUpdate = !!self.registration.active;
  if (!isUpdate) return precache.install(event);
  let plan: { files: number; bytes: number | null };
  try {
    plan = await planUpdate();
  } catch {
    return precache.install(event);
  }
  if (plan.files === 0) return precache.install(event);
  // La espera de la respuesta se arma antes de avisar, para no perder una respuesta rápida.
  const answered = waitFor('ack', 4000);
  await broadcast({ type: 'UPDATE_PENDING', bytes: plan.bytes, files: plan.files });
  if (!(await answered)) return precache.install(event);
  awaitingPlan = plan;
  await waitFor('start');
  awaitingPlan = null;
  precacheProgress.active = true;
  await broadcast({ type: 'UPDATE_PROGRESS', ...progressMessage() });
  try {
    return await precache.install(event);
  } finally {
    precacheProgress.active = false;
  }
}
self.addEventListener('install', (event) => event.waitUntil(onInstall(event)));
// Al activarse se borra lo viejo del precache (solo entonces: antes la versión vieja lo necesita).
self.addEventListener('activate', (event) => event.waitUntil(precache.activate(event)));

// Toda navegación devuelve la app (`index.html`), salvo las páginas que sirve el servidor propio en el mismo sitio: la ubicación en vivo (`/l/<id>`), la
// salida compartida (`/o/<id>`) y la API. Sin esta excepción, abrir uno de esos enlaces mostraba la app en vez del recorrido (ver `core/portable/swRoutes.ts`).
registerRoute(new NavigationRoute(precache.createHandlerBoundToURL('index.html'), { denylist: [SERVER_PAGES] }));

// La app pide activar la versión nueva cuando el usuario toca "Actualizar".
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// Al activarse toma las pestañas abiertas: en la primera visita la página no queda sin
// service worker hasta recargar (lo necesitan el lector de libros y los mapas sin conexión).
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// ---------- Notificaciones ----------

async function language(): Promise<'es' | 'en' | 'pt'> {
  const settings = (await db.settings.get('app'))?.value as Partial<Settings> | undefined;
  return settings?.language === 'en' || settings?.language === 'pt' ? settings.language : 'es';
}

async function show(title: string, body: string, url = ALERTS_URL) {
  await self.registration.showNotification(title, { body, icon: ICON, badge: ICON, tag: 'vikarg-alerts', data: { url } });
}

/** Push del servidor propio: el contenido llega cifrado de punta a punta. */
self.addEventListener('push', (event) => {
  const payload = (event.data?.json() ?? {}) as ServerPush;
  event.waitUntil(
    (async () => {
      const lang = await language();
      // Un tipo que esta versión no conoce: se muestra la prueba (el navegador exige mostrar algo por cada push).
      const n = pushNotice(payload, lang, Date.now(), today()) ?? pushNotice({ type: 'test' }, lang, Date.now(), today())!;
      const data = payload.type === 'rain' && payload.rain ? { url: n.url, state: payload.rain.state, startsAt: payload.rain.startsAt ?? null } : { url: n.url };
      await self.registration.showNotification(n.title, {
        body: n.close ? undefined : n.body,
        icon: ICON,
        badge: ICON,
        tag: n.tag,
        silent: n.silent,
        renotify: n.renotify,
        vibrate: n.vibrate,
        requireInteraction: n.sticky,
        data,
      } as NotificationOptions);
      // Dejó de llover: se muestra y se cierra enseguida, sin sonar.
      if (n.close) for (const shown of await self.registration.getNotifications({ tag: n.tag })) shown.close();
    })(),
  );
});

/**
 * Aviso diario sin servidor (Periodic Background Sync, Chrome en Android).
 * Lee el índice de alertas en claro: no necesita desbloquear la bóveda.
 */
async function checkLocalAlerts() {
  const state = await readNotificationState();
  // Con servidor configurado avisa el servidor: evita notificaciones duplicadas.
  if (state.push) return;
  const day = today();
  if (state.lastLocalNotifiedDay === day) return;
  const pending = selectNotifiable(await db.alertIndex.toArray(), day, state.lastLocalNotifiedDay);
  if (pending.length > 0) {
    const { title, body } = alertsNotification(pending, await language(), day);
    await show(title, body);
  }
  await updateNotificationState({ lastLocalNotifiedDay: day });
}

interface PeriodicSyncEvent extends ExtendableEvent {
  tag: string;
}

self.addEventListener('periodicsync' as keyof ServiceWorkerGlobalScopeEventMap, (event) => {
  const e = event as unknown as PeriodicSyncEvent;
  if (e.tag === PERIODIC_SYNC_TAG) e.waitUntil(checkLocalAlerts());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data as { url?: string } | undefined)?.url ?? '', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows[0];
      if (existing) {
        await existing.navigate(target);
        return existing.focus();
      }
      return self.clients.openWindow(target);
    })(),
  );
});
