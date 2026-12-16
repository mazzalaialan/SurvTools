import { useSyncExternalStore } from 'react';
import { groupLink, NearbyTransport } from './nearby';
import { GroupDb, GroupSession, leaveGroup, loadGroup } from './session';

/**
 * La sesión del grupo de toda la app (una sola): sigue recibiendo aunque se salga de la pantalla Grupo. En la web no hay radio: el grupo
 * se puede crear y ver, pero no conecta con nadie.
 */
export const groupDb = new GroupDb();

let session: GroupSession | null = null;
let version = 0;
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
  await s.start();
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
