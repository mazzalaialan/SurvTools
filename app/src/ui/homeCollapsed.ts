/**
 * Categorías del inicio contraídas (pedido del dueño, 2026-12-13): secciones («orientation») y grupos de una sección («garden/wild»).
 * Se guardan solo en este dispositivo (localStorage), como el orden de las tarjetas.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'vikarg.homeCollapsed';

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

let collapsed = read();
const listeners = new Set<() => void>();

export function toggleCollapsed(id: string): void {
  collapsed = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id];
  try {
    localStorage.setItem(KEY, JSON.stringify(collapsed));
  } catch {
    /* sin almacenamiento: vale hasta cerrar la app */
  }
  listeners.forEach((l) => l());
}

export function useCollapsed(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => collapsed,
  );
}
