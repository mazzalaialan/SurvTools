import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { HF_CREDITS, hfSummary, loadDrap } from './ionosondes.ts';

/** GET /api/hf: las ionosondas de Sudamérica (última lectura y ciclo del día) y el D-RAP recortado. La app lo guarda para usarlo sin conexión. */
export function hfRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/hf', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    const drap = loadDrap(db);
    return { generatedAt: new Date().toISOString(), credits: HF_CREDITS, stations: hfSummary(db), drap: drap ? { ...drap, validAt: new Date(drap.validAt).toISOString() } : null };
  });
}
