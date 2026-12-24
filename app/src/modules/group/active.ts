import { useEffect, useSyncExternalStore } from 'react';
import { i18n } from '@/core/i18n/i18n';
import { useSettings } from '@/core/settings/settings';
import { currentPosition, lastKnownPosition, type GeoFix } from '@/core/geo/useGeolocation';
import { canShowLocal, notificationBackend } from '@/core/notifications/backend';
import { groupLink, NearbyTransport } from './nearby';
import { RelayTransport } from './relay';
import { syncArrivalPlaces } from './arrivalPlaces';
import { distanceMeters } from '@/core/geo/geo';
import { NEAR_MAX_AGE_S, nearEvent, placeEvent, placeFor } from './places';
import { useWaypoints } from '@/modules/waypoints/store';
import { GroupDb, GroupSession, leaveGroup, loadGroup, sameSpot, WATCH_S, type GroupRow, type MessageRow } from './session';
import { countryName, GROUP_PATH, messageText, QUICK_KEY } from './text';
import { isHelp, isUrgent, MsgType, QuickCode } from './wire';

/**
 * La sesión del grupo de toda la app (una sola): sigue recibiendo aunque se salga de la pantalla Grupo. En la web no hay radio: solo
 * internet, por el relevo del servidor, si el grupo lo usa y hay servidor en Ajustes (etapa 4b).
 */
export const groupDb = new GroupDb();

let session: GroupSession | null = null;
let version = 0;
let unread = 0;
let unreadUrgent = false;
const listeners = new Set<() => void>();

function bump() {
  version++;
  listeners.forEach((l) => l());
}

export function currentSession(): GroupSession | null {
  return session;
}

export async function startGroup(): Promise<void> {
  await stopGroup();
  const g = await loadGroup(groupDb);
  // En la APK, Nearby (y el lado nativo suma internet); en la web, solo internet si el grupo lo usa y hay servidor.
  const relay = relayUrl(g);
  const s = new GroupSession(groupDb, groupLink ? new NearbyTransport(groupLink) : relay ? new RelayTransport(relay) : null);
  session = s;
  s.subscribe(bump);
  s.onIncoming = (m, drained) => void incoming(m, drained);
  s.onPosition = (origin, drained) => {
    void checkPlace(s, origin, drained);
    void checkNear(s, origin, drained);
  };
  s.onWatch = () => {
    const wasFast = Date.now() < fastUntil;
    fastUntil = Date.now() + WATCH_S * 1000;
    if (!wasFast && webBeacon !== undefined && session === s) startWebBeacon(s); // sale enseguida y sigue cada 15 s
  };
  await s.start();
  // El servicio guarda la elección de antes: puede ser de otro grupo.
  void groupLink?.setShareLocation({ share: g?.shareLocation !== false }).catch(() => undefined);
  void groupLink?.setRelay({ url: relay }).catch(() => undefined);
  void groupLink?.setImpactDetection({ on: !!g?.detectImpact }).catch(() => undefined);
  void syncArrivalPlaces();
  void applyArrivals(g?.arrivals !== false);
  void syncMyPlaces();
  void groupLink?.setNearAlerts({ on: g?.nearAlerts !== false }).catch(() => undefined);
  unread = g?.unread ?? 0;
  unreadUrgent = !!g?.unreadUrgent;
  if (!groupLink && relay) startWebBeacon(s);
  bump();
}

/** Como BEACON_EVERY_MS y BEACON_FAST_MS de GroupLinkService.java. */
const WEB_BEACON_MS = 3 * 60_000;
const FAST_BEACON_MS = 15_000;
let webBeacon: ReturnType<typeof setTimeout> | undefined;
/** Hasta cuándo alguien mira el mapa de compañeros (MsgType.watch): la posición sale cada 15 s. */
let fastUntil = 0;
/** La última posición propia que dio el GPS (se haya mandado o no), para «estás cerca de…» en la web. */
let myFix: { lat: number; lon: number; time: number } | null = null;
/** Quieto en el lugar, igual sale una cada tanto: antes de los 30 min el punto de los demás queda gris (STALE_S). */
const STILL_KEEPALIVE_MS = 20 * 60_000;
/** La última posición mandada; null = la próxima sale aunque no se haya movido (al arrancar, volver a la página o pedirla alguien). */
let lastSent: { lat: number; lon: number; at: number } | null = null;

/**
 * En la web la posición sale cada 3 min solo con la página a la vista: el navegador no da el GPS en segundo plano (eso lo hace la APK).
 * Arranca con una enseguida; sin permiso o sin GPS no sale nada.
 */
function startWebBeacon(s: GroupSession) {
  clearTimeout(webBeacon);
  lastSent = null;
  const tick = async () => {
    if (document.visibilityState !== 'visible' || session !== s) return;
    if ((await loadGroup(groupDb))?.shareLocation === false) return;
    const f = await currentPosition().catch(() => null);
    if (!f || session !== s) return;
    myFix = { lat: f.lat, lon: f.lon, time: Math.round(f.timestamp / 1000) };
    for (const p of await groupDb.positions.toArray()) void checkNear(s, p.origin, false);
    // Quieto (menos de 100 m): no hace falta mandarla; los demás ven «está aquí desde…».
    if (lastSent && sameSpot(lastSent, f, f.accuracy) && Date.now() - lastSent.at < STILL_KEEPALIVE_MS) return;
    lastSent = { lat: f.lat, lon: f.lon, at: Date.now() };
    await s.send({ type: MsgType.beacon, lat: f.lat, lon: f.lon, alt: f.alt, accuracy: f.accuracy, time: Math.round(f.timestamp / 1000), battery: null }).catch(() => 0);
  };
  const next = () => {
    webBeacon = setTimeout(() => {
      next();
      void tick();
    }, Date.now() < fastUntil ? FAST_BEACON_MS : WEB_BEACON_MS);
  };
  next();
  document.addEventListener('visibilitychange', onVisible); // el mismo listener no se suma dos veces
  void tick();
}

// Al volver a la página, la posición sale enseguida (con la pantalla apagada no salió ninguna).
function onVisible() {
  if (session && webBeacon !== undefined && document.visibilityState === 'visible') startWebBeacon(session);
}

export async function stopGroup(): Promise<void> {
  const s = session;
  session = null;
  clearTimeout(webBeacon);
  webBeacon = undefined;
  fastUntil = 0;
  myFix = null;
  await s?.stop();
}

/** Al abrir la app: si había un grupo, vuelve a conectarse. */
export async function resumeGroup(): Promise<void> {
  if (session) return;
  const group = await loadGroup(groupDb);
  if (group && !group.paused) await startGroup();
}

/** Pausar apaga la radio y el servicio nativo sin salir del grupo; reanudar vuelve a conectarse. */
export async function setGroupPaused(paused: boolean): Promise<void> {
  await groupDb.group.update('active', { paused });
  if (paused) await stopGroup();
  else await startGroup();
  bump();
}

/** Compartir o no la posición propia con el grupo (el mapa de los compañeros); no corta la conexión. */
export async function setShareLocation(share: boolean): Promise<void> {
  await groupDb.group.update('active', { shareLocation: share });
  await groupLink?.setShareLocation({ share }).catch(() => undefined);
  if (share && session && webBeacon !== undefined) startWebBeacon(session);
  bump();
}

/** Más vieja que esto, la última posición conocida puede ser otro lugar (caminando, ~1 km): no se manda. */
const LAST_POSITION_MAX_AGE_MS = 15 * 60_000;

/**
 * Manda un mensaje rápido. Un pedido de ayuda sale enseguida; atrás, la última posición conocida (inmediata, aunque sea vieja) y después
 * la nueva si el GPS la da en 30 s. Bajo techo y en modo avión el GPS no respondía y no salía ninguna (prueba del 2026-12-16).
 * Sin grupo activo (o en pausa) no hace nada.
 */
export async function sendQuick(code: QuickCode): Promise<void> {
  const s = session;
  if (!s) return;
  const sendPosition = (f: GeoFix) =>
    s.send({ type: MsgType.position, lat: f.lat, lon: f.lon, alt: f.alt, accuracy: f.accuracy, time: Math.round(f.timestamp / 1000), battery: null }).catch(() => 0);
  void s.send({ type: MsgType.quick, code }).catch(() => 0);
  if (!isHelp({ type: MsgType.quick, code })) return;
  const last = await lastKnownPosition();
  if (last && Date.now() - last.timestamp <= LAST_POSITION_MAX_AGE_MS) void sendPosition(last);
  const fresh = await currentPosition().catch(() => null);
  if (fresh && fresh.timestamp !== last?.timestamp) void sendPosition(fresh);
}

/** Cada cuánto se repite el «mirando el mapa» (vale WATCH_S). */
const WATCH_EVERY_MS = 60_000;

/**
 * Mientras el mapa de compañeros está a la vista (on), le pide al grupo que mande la posición cada 15 s; al cerrarlo, o con la pantalla
 * apagada, deja de pedir y en 90 s todos vuelven al ritmo de siempre. Va por Nearby y por internet, como cualquier mensaje.
 */
export function useWatchMates(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const ask = () => {
      if (document.visibilityState === 'visible') void session?.send({ type: MsgType.watch }).catch(() => 0);
    };
    ask();
    const id = setInterval(ask, WATCH_EVERY_MS);
    document.addEventListener('visibilitychange', ask);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [on]);
}

/** La dirección del relevo por internet (etapa 4b); vacía si el grupo no lo usa o no hay servidor en Ajustes. */
export function relayUrl(g: GroupRow | undefined): string {
  const server = useSettings.getState().settings.serverUrl?.trim().replace(/\/+$/, '');
  return g && g.relay !== false && server ? `${server}/api/group-relay` : '';
}

/** Usar o no internet cuando haya señal; no corta la conexión por Nearby. */
export async function setRelay(relay: boolean): Promise<void> {
  await groupDb.group.update('active', { relay });
  const g = await loadGroup(groupDb);
  if (groupLink) await groupLink.setRelay({ url: relayUrl(g) }).catch(() => undefined);
  else if (g && !g.paused) await startGroup(); // en la web, internet es el transporte
  bump();
}

/** Avisos de llegada y salida de los compañeros a mis waypoints; no corta la conexión. */
export async function setPlaceAlerts(on: boolean): Promise<void> {
  await groupDb.group.update('active', { placeAlerts: on });
  await syncMyPlaces();
  bump();
}

/** Avisos de «estás cerca de…»; en la APK los da el servicio (también con la app cerrada). */
export async function setNearAlerts(on: boolean): Promise<void> {
  await groupDb.group.update('active', { nearAlerts: on });
  await groupLink?.setNearAlerts({ on }).catch(() => undefined);
  bump();
}

/**
 * ¿Quedé a menos de 300 m de un compañero? Solo en la web sin la APK (en la APK lo mira el servicio con su propio GPS, NearWatch).
 * Las dos posiciones tienen que ser de los últimos 10 min.
 */
async function checkNear(s: GroupSession, origin: string, drained: boolean) {
  if (groupLink || !myFix || session !== s) return;
  const row = await groupDb.positions.get(origin);
  const now = Date.now() / 1000;
  if (!row || now - row.time > NEAR_MAX_AGE_S || now - myFix.time > NEAR_MAX_AGE_S) return;
  const meters = distanceMeters(myFix, row);
  const { near, notify } = nearEvent(row.near, meters);
  if (near !== row.near) await groupDb.positions.update(origin, { near });
  const g = await loadGroup(groupDb);
  if (!notify || drained || g?.nearAlerts === false || !canShowLocal()) return;
  const t = i18n.t.bind(i18n);
  const name = (await groupDb.members.get(origin))?.name ?? t('group.someone');
  await notificationBackend()
    .showLocal({ title: t('group.notify.near', { name, meters: Math.round(meters / 10) * 10 }), body: t('group.notify.message', { group: g?.name ?? '' }), tag: `group-near-${origin}`, url: `#${GROUP_PATH}` })
    .catch(() => undefined);
}

/**
 * En la APK, le pasa mis waypoints al servicio para avisar con la app cerrada (GroupMyPlaces.java); con los avisos apagados, los borra
 * de ahí. Con la bóveda cerrada no hay waypoints: queda la lista de antes.
 */
async function syncMyPlaces(): Promise<void> {
  if (!groupLink) return;
  const on = (await loadGroup(groupDb))?.placeAlerts !== false;
  const { loaded, waypoints } = useWaypoints.getState();
  if (on && !loaded) return;
  const clean = (s: string) => s.replace(/[\t\n\r]+/g, ' ').trim();
  const text = [...waypoints.values()].map((w) => `${w.id}\t${w.lat}\t${w.lon}\t${clean(w.name)}`).join('\n');
  await groupLink.setMyPlaces({ text, on }).catch(() => undefined);
}

// Al abrir la bóveda o cambiar un waypoint, el servicio recibe la lista nueva.
useWaypoints.subscribe((st, prev) => {
  if (session && (st.waypoints !== prev.waypoints || st.loaded !== prev.loaded)) void syncMyPlaces();
});

/**
 * ¿El compañero llegó a uno de mis waypoints o se fue? Se anota en su posición («está en Casa») y, con los avisos prendidos, sale
 * «Alan llegó a Casa» o «Alan se fue de Casa». La primera posición de cada uno solo se anota: no es una llegada. Con la bóveda cerrada
 * no hay waypoints y no se mira (si no, parecería que todos se fueron).
 */
async function checkPlace(s: GroupSession, origin: string, drained: boolean) {
  const { loaded, waypoints } = useWaypoints.getState();
  if (!loaded || session !== s) return;
  const row = await groupDb.positions.get(origin);
  if (!row) return;
  const place = placeFor(row, row.placeId, waypoints.values());
  const event = placeEvent(row, place);
  if (row.placeChecked && !event) return;
  await groupDb.positions.update(origin, { placeId: place?.id, placeName: place?.name, placeChecked: true });
  bump();
  const g = await loadGroup(groupDb);
  // Lo que llegó con la app cerrada ya lo avisó el servicio nativo (checkMyPlace): acá solo se anota.
  if (!event || drained || g?.placeAlerts === false || !canShowLocal()) return;
  const t = i18n.t.bind(i18n);
  const name = (await groupDb.members.get(origin))?.name ?? t('group.someone');
  // Si pasó de un lugar a otro sin salir (dos waypoints cerca), avisa la llegada al nuevo.
  const title = event === 'arrived' && place ? t('group.notify.placeArrived', { name, place: place.name }) : t('group.notify.placeLeft', { name, place: waypoints.get(row.placeId!)?.name ?? row.placeName ?? '' });
  await notificationBackend()
    .showLocal({ title, body: t('group.notify.message', { group: g?.name ?? '' }), tag: `group-place-${origin}`, url: `#${GROUP_PATH}` })
    .catch(() => undefined);
}

/** Detectar caídas y choques en este teléfono (solo la APK); no corta la conexión. */
export async function setDetectImpact(on: boolean): Promise<void> {
  await groupDb.group.update('active', { detectImpact: on });
  await groupLink?.setImpactDetection({ on }).catch(() => undefined);
  bump();
}

/** Avisos de llegada (solo la APK): el servicio los manda solo; hace falta el permiso de actividad para saber si va en un vehículo. */
async function applyArrivals(on: boolean): Promise<void> {
  if (!groupLink) return;
  await groupLink.setArrivals({ on }).catch(() => undefined);
  if (on) await groupLink.requestActivity().catch(() => undefined);
}

export async function setArrivals(on: boolean): Promise<void> {
  await groupDb.group.update('active', { arrivals: on });
  await applyArrivals(on);
  bump();
}

/** Ocultar o volver a mostrar mensajes de la lista (no se borran). */
export async function hideMessages(ids: string[], hidden: boolean): Promise<void> {
  await groupDb.messages.where(':id').anyOf(ids).modify({ hidden });
  bump();
}

export async function exitGroup(): Promise<void> {
  await stopGroup();
  await groupLink?.forget().catch(() => undefined);
  await leaveGroup(groupDb);
  bump();
}

/** Mensajes recibidos sin leer, para la barra. */
export function groupUnread(): { count: number; urgent: boolean } {
  return { count: unread, urgent: unreadUrgent };
}

/** Al ver la pantalla Grupo: ya están leídos. */
export async function markGroupRead(): Promise<void> {
  if (!unread) return;
  unread = 0;
  unreadUrgent = false;
  await groupDb.group.update('active', { unread: 0, unreadUrgent: false });
  void groupLink?.clearHelp().catch(() => undefined);
  bump();
}

/** «Visto» en el pedido urgente: deja de mostrarse arriba (sigue en la lista). */
export async function markUrgentSeen(created: number): Promise<void> {
  await groupDb.group.update('active', { urgentSeenAt: created });
  void groupLink?.clearHelp().catch(() => undefined);
  bump();
}

const onGroupScreen = () => document.visibilityState === 'visible' && location.hash.split('?')[0] === `#${GROUP_PATH}`;

async function incoming(m: MessageRow, drained: boolean) {
  if (m.body.type === MsgType.position) return;
  const g = await loadGroup(groupDb);
  unread = g?.unread ?? unread + 1;
  unreadUrgent = !!g?.unreadUrgent;
  bump();
  const help = isHelp(m.body);
  // Un pedido de ayuda abre la pantalla Grupo estés donde estés en la app (con la app en segundo plano, queda abierta al volver).
  if (help && location.hash.split('?')[0] !== `#${GROUP_PATH}`) location.hash = GROUP_PATH;
  // En la APK, el pedido de ayuda lo avisa el servicio nativo como alarma (suena en silencio y con la app cerrada).
  if (drained || (help && groupLink) || onGroupScreen() || !canShowLocal()) return;
  const member = await groupDb.members.get(m.origin);
  const group = g;
  const t = i18n.t.bind(i18n);
  const name = member?.name ?? t('group.someone');
  // «Alan llamó a emergencias» o «Alan pide ayuda».
  const helpKey = m.body.type === MsgType.quick && m.body.code !== QuickCode.needHelp ? QUICK_KEY[m.body.code] : 'help';
  const arrival = m.body.type === MsgType.arrival ? m.body : null;
  const title = help
    ? t(`group.notify.${helpKey}`, { name })
    : arrival
      ? 'from' in arrival
        ? t('group.notify.flight', { name, from: arrival.from, to: arrival.to })
        : 'airport' in arrival
          ? arrival.city
            ? t('group.notify.landedCity', { name, city: arrival.city, airport: arrival.airport, country: countryName(arrival.country, i18n.language) })
            : t('group.notify.landed', { name, airport: arrival.airport, country: countryName(arrival.country, i18n.language) })
          : t(arrival.boat ? 'group.notify.boat' : 'group.notify.arrived', { name, place: arrival.country ? `${arrival.place}, ${countryName(arrival.country, i18n.language)}` : arrival.place })
      : m.body.type === MsgType.alert ? t('group.notify.alert', { name }) : t('group.notify.message', { group: group?.name ?? '' });
  const body = help ? t('group.notify.helpBody') : arrival ? t('group.notify.message', { group: group?.name ?? '' }) : m.body.type === MsgType.alert ? messageText(t, m.body) : `${name}: ${messageText(t, m.body)}`;
  // Los comunes se reemplazan entre sí; los avisos y pedidos de ayuda quedan cada uno aparte, para que no se tapen.
  await notificationBackend()
    .showLocal({ title, body: body.slice(0, 120), tag: isUrgent(m.body) ? `group-${m.id}` : arrival ? `group-arrival-${m.origin}` : 'group', url: `#${GROUP_PATH}` })
    .catch(() => undefined);
}

/** Cambia con cada mensaje, vecino o error: para volver a leer la base. */
export function useGroupVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
}
