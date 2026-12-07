import { useSettings } from '@/core/settings/settings';

/**
 * Estado en vivo de los pasos internacionales de Argentina (abierto o cerrado ahora), para mostrarlo en el buscador del mapa al lado del
 * paso. Lo da el servidor propio (`GET /api/passes/status`, del listado del Ministerio de Seguridad Nacional, CC BY 4.0). Es solo con
 * conexión y servidor: sin ellos, el paso se encuentra igual, sin estado (el estado cambia en el día y guardado engañaría).
 */
export interface PassStatus {
  open: boolean;
  hours?: string;
}

interface StatusResponse {
  fetchedAt: number;
  stale?: boolean;
  passes: Record<string, PassStatus>;
}

const FRESH_MS = 5 * 60_000;
let cache: { at: number; base: string; data: StatusResponse } | null = null;
let inflight: Promise<StatusResponse | null> | null = null;

const base = () => useSettings.getState().settings.serverUrl?.trim().replace(/\/+$/, '') || null;

/** El estado de todos los pasos, o null sin servidor, sin conexión o si falla. Se pide una vez cada 5 minutos. */
export async function loadPassStatus(fetcher: typeof fetch = fetch, now: () => number = Date.now): Promise<StatusResponse | null> {
  const b = base();
  if (!b || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
  if (cache && cache.base === b && now() - cache.at < FRESH_MS) return cache.data;
  inflight ??= (async () => {
    try {
      const res = await fetcher(`${b}/api/passes/status`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const data = (await res.json()) as StatusResponse;
      if (!data || typeof data.passes !== 'object' || data.passes === null) return null;
      cache = { at: now(), base: b, data };
      return data;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Para las pruebas. */
export function resetPassStatus(): void {
  cache = null;
  inflight = null;
}
