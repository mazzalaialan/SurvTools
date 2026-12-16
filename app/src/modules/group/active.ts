import { useSyncExternalStore } from 'react';
import { i18n } from '@/core/i18n/i18n';
import { useSettings } from '@/core/settings/settings';
import { canShowLocal, notificationBackend } from '@/core/notifications/backend';
import { groupLink, NearbyTransport } from './nearby';
import { GroupDb, GroupSession, leaveGroup, loadGroup, type GroupRow, type MessageRow } from './session';
import { GROUP_PATH, messageText } from './text';
import { isUrgent, MsgType, QuickCode } from './wire';

/**
 * La sesión del grupo de toda la app (una sola): sigue recibiendo aunque se salga de la pantalla Grupo. En la web no hay radio: el grupo
 * se puede crear y ver, pero no conecta con nadie.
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
  const s = new GroupSession(groupDb, groupLink ? new NearbyTransport(groupLink) : null);
  session = s;
  s.subscribe(bump);
  s.onIncoming = (m, drained) => void incoming(m, drained);
  await s.start();
  const g = await loadGroup(groupDb);
  // El servicio guarda la elección de antes: puede ser de otro grupo.
  void groupLink?.setShareLocation({ share: g?.shareLocation !== false }).catch(() => undefined);
  void groupLink?.setRelay({ url: relayUrl(g) }).catch(() => undefined);
  unread = g?.unread ?? 0;
  unreadUrgent = !!g?.unreadUrgent;
  bump();
}

export async function stopGroup(): Promise<void> {
  const s = session;
  session = null;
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
  bump();
}

/** La dirección del relevo por internet (etapa 4b); vacía si el grupo no lo usa o no hay servidor en Ajustes. */
export function relayUrl(g: GroupRow | undefined): string {
  const server = useSettings.getState().settings.serverUrl?.trim().replace(/\/+$/, '');
  return g && g.relay !== false && server ? `${server}/api/group-relay` : '';
}

/** Usar o no internet cuando haya señal; no corta la conexión por Nearby. */
export async function setRelay(relay: boolean): Promise<void> {
  await groupDb.group.update('active', { relay });
  await groupLink?.setRelay({ url: relayUrl(await loadGroup(groupDb)) }).catch(() => undefined);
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
  const help = m.body.type === MsgType.quick && m.body.code === QuickCode.needHelp;
  // Un pedido de ayuda abre la pantalla Grupo estés donde estés en la app (con la app en segundo plano, queda abierta al volver).
  if (help && location.hash.split('?')[0] !== `#${GROUP_PATH}`) location.hash = GROUP_PATH;
  // En la APK, el pedido de ayuda lo avisa el servicio nativo como alarma (suena en silencio y con la app cerrada).
  if (drained || (help && groupLink) || onGroupScreen() || !canShowLocal()) return;
  const member = await groupDb.members.get(m.origin);
  const group = g;
  const t = i18n.t.bind(i18n);
  const name = member?.name ?? t('group.someone');
  const title = help ? t('group.notify.help', { name }) : m.body.type === MsgType.alert ? t('group.notify.alert', { name }) : t('group.notify.message', { group: group?.name ?? '' });
  const body = help ? t('group.notify.helpBody') : m.body.type === MsgType.alert ? messageText(t, m.body) : `${name}: ${messageText(t, m.body)}`;
  // Los comunes se reemplazan entre sí; los avisos y pedidos de ayuda quedan cada uno aparte, para que no se tapen.
  await notificationBackend()
    .showLocal({ title, body: body.slice(0, 120), tag: isUrgent(m.body) ? `group-${m.id}` : 'group', url: `#${GROUP_PATH}` })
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
