import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { iatFecalState } from './iat.ts';
import { imaFecalState } from './ima.ts';
import { mvdFecalState } from './montevideo.ts';

/**
 * GET /api/fecal: lo último leído de cada fuente de balneabilidad (bacterias fecales): IMA Santa Catarina (`ima`), IAT Paraná (`iat`)
 * y la bandera sanitaria de las playas de Montevideo (`montevideo`). Cada una es null hasta la primera lectura buena.
 */
export function fecalRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/fecal', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=1800');
    return { ima: imaFecalState(db), iat: iatFecalState(db), montevideo: mvdFecalState(db) };
  });
}
