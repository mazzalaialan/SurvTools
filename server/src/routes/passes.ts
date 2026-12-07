import type { FastifyInstance } from 'fastify';

/**
 * `GET /api/passes/status`: si cada paso internacional de Argentina está abierto o cerrado ahora, según el listado del Ministerio de
 * Seguridad Nacional (https://www.argentina.gob.ar/seguridad/pasosinternacionales, CC BY 4.0; el mismo de tools/emergency-data/passes-ar.mjs).
 * El buscador del mapa lo muestra al lado del paso cuando hay conexión; sin ella, el paso se encuentra igual, sin estado. Se guarda
 * 10 minutos y, si el Ministerio no responde, se devuelve el último (hasta 6 horas) marcado `stale`. Chile no publica el estado (lo avisa
 * por WhatsApp y X): sus pasos con Perú y Bolivia no tienen.
 */
export const PASSES_LIST_URL = 'https://www.argentina.gob.ar/seguridad/pasosinternacionales/listado';
const FRESH_MS = 10 * 60_000;
const STALE_MS = 6 * 3_600_000;

export interface PassStatus {
  /** true abierto, false cerrado (estado_prioridad del Ministerio). */
  open: boolean;
  /** Horario del día como lo da el Ministerio (formato opening_hours de OSM, con notas entre comillas), si lo trae. */
  hours?: string;
}

export interface PassesStatus {
  fetchedAt: number;
  /** Por nombre, el mismo que usa passes-AR.json («Paso Jama»). */
  passes: Record<string, PassStatus>;
}

/** «Jama» → «Paso Jama»; «Sistema Cristo Redentor» → «Paso Cristo Redentor» (igual que passes-ar.mjs). */
export function passName(raw: string): string {
  const n = String(raw).replace(/\s+/g, ' ').trim().replace(/^Sistema /, '');
  return /^paso\b/i.test(n) ? n : `Paso ${n}`;
}

export function parsePassesList(list: unknown, now: number): PassesStatus {
  if (!Array.isArray(list) || list.length < 50) throw new Error('listado de pasos vacío o con otro formato');
  const passes: Record<string, PassStatus> = {};
  for (const p of list as { nombre_paso?: unknown; estado_prioridad?: unknown; fecha_schema?: unknown }[]) {
    if (typeof p?.nombre_paso !== 'string') continue;
    const estado = String(p.estado_prioridad ?? '').toUpperCase();
    if (estado !== 'ABIERTO' && estado !== 'CERRADO') continue;
    const hours = typeof p.fecha_schema === 'string' && p.fecha_schema.trim() ? p.fecha_schema.trim().slice(0, 200) : undefined;
    passes[passName(p.nombre_paso)] = { open: estado === 'ABIERTO', ...(hours ? { hours } : {}) };
  }
  if (Object.keys(passes).length < 50) throw new Error('listado de pasos sin estados');
  return { fetchedAt: now, passes };
}

export async function fetchPassesStatus(fetcher: typeof fetch = fetch, now: () => number = Date.now): Promise<PassesStatus> {
  const res = await fetcher(PASSES_LIST_URL, { headers: { 'User-Agent': 'VikArg-Prepping-Tools/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`listado de pasos: HTTP ${res.status}`);
  return parsePassesList(await res.json(), now());
}

export function passesRoutes(app: FastifyInstance, source: () => Promise<PassesStatus> = () => fetchPassesStatus(), now: () => number = Date.now): void {
  let cache: PassesStatus | null = null;
  let inflight: Promise<PassesStatus> | null = null;
  app.get('/api/passes/status', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    if (cache && now() - cache.fetchedAt < FRESH_MS) return { ...cache, stale: false };
    try {
      inflight ??= source().finally(() => (inflight = null));
      cache = await inflight;
      return { ...cache, stale: false };
    } catch (err) {
      app.log.warn({ err: String(err) }, 'no se pudo leer el estado de los pasos internacionales');
      if (cache && now() - cache.fetchedAt < STALE_MS) return { ...cache, stale: true };
      return reply.code(503).send({ error: 'unavailable' });
    }
  });
}
