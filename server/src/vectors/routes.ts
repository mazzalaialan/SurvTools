import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { infoDengueState } from './infodengue.ts';

/**
 * GET /api/vectors: enfermedades por mosquitos. Hoy, InfoDengue (`infodengue`): los municipios del sur de Brasil y Mato Grosso do Sul
 * con dengue, chikungunya o zika en nivel 2 a 4 en la última corrida semanal del modelo. null hasta la primera corrida completa.
 */
export function vectorRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/vectors', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return { infodengue: infoDengueState(db) };
  });
}
