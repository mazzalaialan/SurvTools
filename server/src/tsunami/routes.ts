import type { FastifyInstance } from 'fastify';
import { getSetting, setSetting, type Db } from '../db.ts';
import type { TsunamiBulletin } from './ptwc.ts';

/**
 * Boletines de tsunami del PTWC para el mapa (capa de sismos de la app). El servidor los lee cada 5
 * minutos (main.ts) y guarda acá el último de cada evento seguido: así el mapa los ve aunque nadie
 * tenga lugares con aviso, y sobreviven a un reinicio.
 */

const KEY = 'tsunami:ptwc';
/** Un boletín sin otro más nuevo durante un día ya no se muestra (el PTWC saca uno cada hora o menos mientras hay amenaza). */
export const TSUNAMI_SHOW_MS = 24 * 3_600_000;

export interface TsunamiState {
  /** ISO: cuándo se leyó el PTWC por última vez con éxito. */
  fetchedAt: string;
  bulletins: TsunamiBulletin[];
}

export function saveTsunamiState(db: Db, bulletins: TsunamiBulletin[], now = new Date()): void {
  setSetting(db, KEY, JSON.stringify({ fetchedAt: now.toISOString(), bulletins } satisfies TsunamiState));
}

/** Los vigentes: sin el mensaje final («ya no hay amenaza») y de menos de un día. */
export function activeBulletins(state: TsunamiState | null, now = Date.now()): TsunamiBulletin[] {
  return (state?.bulletins ?? []).filter((b) => !b.final && now - b.issuedAt <= TSUNAMI_SHOW_MS);
}

export function tsunamiState(db: Db): TsunamiState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as TsunamiState) : null;
}

/** GET /api/tsunami: los boletines vigentes del PTWC (vacío si no hay ninguno o si el servidor no lee el PTWC). */
export function tsunamiRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/tsunami', async (_req, reply) => {
    const state = tsunamiState(db);
    reply.header('cache-control', 'public, max-age=60');
    return { fetchedAt: state?.fetchedAt ?? null, source: 'NOAA/NWS Pacific Tsunami Warning Center (PTWC)', bulletins: activeBulletins(state) };
  });
}
