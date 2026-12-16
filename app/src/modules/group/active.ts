import { useSyncExternalStore } from 'react';
import { i18n } from '@/core/i18n/i18n';
import { canShowLocal, notificationBackend } from '@/core/notifications/backend';
import { groupLink, NearbyTransport } from './nearby';
import { GroupDb, GroupSession, leaveGroup, loadGroup, type MessageRow } from './session';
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
  s.onIncoming = (m) => void incoming(m);
  await s.start();
  unread = (await loadGroup(groupDb))?.unread ?? 0;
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

export async function exitGroup(): Promise<void> {
  await stopGroup();
  await leaveGroup(groupDb);
  bump();
}

/** Mensajes recibidos sin leer, para la barra. */
export function groupUnread(): number {
  return unread;
}

/** Al ver la pantalla Grupo: ya están leídos. */
export async function markGroupRead(): Promise<void> {
  if (!unread) return;
  unread = 0;
  await groupDb.group.update('active', { unread: 0 });
  bump();
}

const onGroupScreen = () => document.visibilityState === 'visible' && location.hash.split('?')[0] === `#${GROUP_PATH}`;

async function incoming(m: MessageRow) {
  if (m.body.type === MsgType.position) return;
  unread = (await loadGroup(groupDb))?.unread ?? unread + 1;
  bump();
  if (onGroupScreen() || !canShowLocal()) return;
  const [group, member] = await Promise.all([loadGroup(groupDb), groupDb.members.get(m.origin)]);
  const t = i18n.t.bind(i18n);
  const name = member?.name ?? t('group.someone');
  const help = m.body.type === MsgType.quick && m.body.code === QuickCode.needHelp;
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
