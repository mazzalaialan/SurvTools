import type { FastifyInstance } from 'fastify';
import { imageBounds, OZONE_HOLE_DU, ozoneImage, pointDays, type OzoneKind, type OzoneStore } from '../ozone/cams.ts';

/**
 * Ozono total e índice UV de CAMS para la capa del mapa del clima (ver ozone/cams.ts):
 * - `/api/ozone`: corrida, límites de las imágenes y los días con sus imágenes;
 * - `/api/ozone/:kind/:date.png`: la imagen del día (`ozone` en DU o `uv`, el máximo del día con nubes);
 * - `/api/ozone/point?lat=&lon=`: los números del lugar por día, para la ficha y para guardarlos sin red.
 * Sin token: son datos abiertos (CC BY 4.0). Los días ya pasados no se muestran.
 */
export function ozoneRoutes(app: FastifyInstance, store: OzoneStore, enabled: boolean): void {
  const today = () => new Date().toISOString().slice(0, 10);
  const days = () => (store.data?.days ?? []).filter((d) => d.date >= today());

  app.get('/api/ozone', async (_req, reply) => {
    reply.header('cache-control', 'no-store');
    const data = store.data;
    return {
      enabled,
      run: data ? `${data.run}:00:00Z` : null,
      fetchedAt: store.fetchedAt ? new Date(store.fetchedAt).toISOString() : null,
      bounds: data ? imageBounds(data.grid) : null,
      holeDu: OZONE_HOLE_DU,
      // La corrida en la dirección: cada corrida nueva tiene otra y no se confunde con la guardada.
      days: days().map((d) => ({
        date: d.date,
        ozone: `/api/ozone/ozone/${d.date}.png?r=${data!.run}`,
        uv: `/api/ozone/uv/${d.date}.png?r=${data!.run}`,
      })),
    };
  });

  app.get<{ Params: { kind: string; date: string } }>('/api/ozone/:kind/:date.png', async (req, reply) => {
    const { kind, date } = req.params;
    if ((kind !== 'ozone' && kind !== 'uv') || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return reply.code(400).send({ error: 'bad-request' });
    const png = ozoneImage(store, kind as OzoneKind, date);
    if (!png) return reply.code(404).send({ error: 'not-ready' });
    reply.header('cache-control', 'public, max-age=86400').type('image/png');
    return reply.send(png);
  });

  app.get<{ Querystring: { lat?: string; lon?: string } }>('/api/ozone/point', async (req, reply) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply.code(400).send({ error: 'bad-request' });
    if (!store.data) return reply.code(404).send({ error: 'not-ready' });
    const all = pointDays(store.data, lat, lon);
    if (!all) return reply.code(404).send({ error: 'outside' });
    reply.header('cache-control', 'public, max-age=1800');
    return { run: `${store.data.run}:00:00Z`, days: all.filter((d) => d.date >= today()) };
  });
}
