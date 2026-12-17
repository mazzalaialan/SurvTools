/**
 * Orden de las tarjetas de cada grilla (inicio y secciones), elegido por la persona manteniendo apretada una tarjeta y arrastrándola
 * (pedido del dueño, 2026-12-05). Se guarda solo en este dispositivo (localStorage): no viaja al servidor ni a las copias.
 * Clave de cada grilla: «sección/grupo» (p. ej. `garden/wild`); los módulos que no están en el orden guardado (nuevos de una versión
 * posterior) quedan en su lugar de siempre, después de los ordenados.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'vikarg.moduleOrder';
type Orders = Record<string, string[]>;

function read(): Orders {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const o = v as Orders;
    // Comunicaciones salió de Emergencias (2026-12-17): hereda el orden que la persona le había dado a esas tarjetas.
    if (!o['comms/'] && o['firstAid/']) o['comms/'] = o['firstAid/'];
    return o;
  } catch {
    return {};
  }
}

let orders: Orders = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function write(next: Orders): void {
  orders = next;
  try {
    if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento: vale hasta cerrar la app */
  }
  emit();
}

/**
 * Ordena `items` según el orden guardado `saved` (ids). Una tarjeta que no está en `saved` (un módulo nuevo,
 * sumado después de que la persona reacomodó la grilla) va justo después de la que la precede en el orden de
 * fábrica, y al principio si no la precede ninguna: así Sueño aparece al lado de Pulso en vivo y no al final.
 */
export function applyOrder<T extends { id: string }>(items: T[], saved: string[] | undefined): T[] {
  if (!saved?.length) return items;
  const byId = new Map(items.map((m) => [m.id, m]));
  const out = saved.filter((id, i) => byId.has(id) && saved.indexOf(id) === i).map((id) => byId.get(id)!);
  items.forEach((m, i) => {
    if (out.includes(m)) return;
    const prev = i > 0 ? out.indexOf(items[i - 1]!) : -1;
    out.splice(prev + 1, 0, m);
  });
  return out;
}

/** Mueve `id` al lugar de `over` dentro de `ids` (devuelve una lista nueva; igual si alguno no está). */
export function moveId(ids: string[], id: string, over: string): string[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(over);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export function saveModuleOrder(grid: string, ids: string[]): void {
  write({ ...orders, [grid]: ids });
}

/** Vuelve al orden de fábrica en todas las grillas. */
export function resetModuleOrder(): void {
  write({});
}

export const hasCustomOrder = (): boolean => Object.keys(orders).length > 0;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** El orden guardado de todas las grillas (se vuelve a pintar cuando cambia). */
export function useModuleOrders(): Orders {
  return useSyncExternalStore(subscribe, () => orders);
}
