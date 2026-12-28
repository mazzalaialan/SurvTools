import type { FastifyInstance } from 'fastify';
import {
  RADARS,
  RADAR_ATTRIBUTION,
  RADAR_RANGE_KM,
  radarBounds,
  stateOf,
  stampToUtcMs,
  type RadarStore,
  RADAR_IMAGE_VERSION,
} from '../radar/sinarame.ts';
import { checkRadar, type RadarCheckDeps } from '../rain/radarCheck.ts';

/**
 * Imágenes de los radares argentinos para el mapa de la app. `GET /api/radar` lista los radares (con su posición y los límites de su imagen);
 * con `?ids=RMA1,RMA10` además dice qué imágenes hay de esos (la tarea las baja siempre, de todos: radarTick). Sin tope de cantidad: con el país
 * entero a la vista la app pide los 19, y hasta la 0.194 un tope de 8 dejaba sin imágenes a los últimos (Salta y Jujuy, por ejemplo). `GET /api/radar/:id/:stamp.png` es la imagen. Sin clave: son datos públicos (CC BY 4.0, con atribución).
 */
export function radarRoutes(app: FastifyInstance, store: RadarStore, enabled = true, check?: RadarCheckDeps): void {
  app.get('/api/radar', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (!enabled) return { enabled: false, attribution: RADAR_ATTRIBUTION, rangeKm: RADAR_RANGE_KM, radars: [] };
    const wanted = new Set(
      String((req.query as { ids?: string }).ids ?? '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((id) => RADARS.some((r) => r.id === id)),
    );
    return {
      enabled: true,
      attribution: RADAR_ATTRIBUTION,
      rangeKm: RADAR_RANGE_KM,
      radars: RADARS.map((r) => {
        const frames = wanted.has(r.id) ? stateOf(store, r.id).frames : [];
        return {
          id: r.id,
          name: r.name,
          lat: r.lat,
          lon: r.lon,
          bounds: radarBounds(r),
          frames: frames.map((f) => ({ at: new Date(f.at).toISOString(), url: `/api/radar/${r.id}/${f.stamp}.png?v=${RADAR_IMAGE_VERSION}.${f.rev ?? 0}` })),
        };
      }),
    };
  });
  /**
   * Doble chequeo de un aviso de lluvia para la app abierta: `?lat=&lon=&state=raining|soon&minutes=`. Responde `{ verdict: 'clear' | 'echo' | 'unknown' }`;
   * solo `clear` (hay radar con imágenes recientes y no ve nada cerca) permite descartar el aviso, todo lo demás lo deja como está.
   */
  app.get('/api/radar/check', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const q = req.query as { lat?: string; lon?: string; state?: string; minutes?: string };
    const lat = Number(q.lat);
    const lon = Number(q.lon);
    const minutes = Number(q.minutes ?? 0);
    if (!enabled || !check) return { verdict: 'unknown' };
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (q.state !== 'raining' && q.state !== 'soon') || !Number.isFinite(minutes)) {
      return reply.code(400).send({ error: 'invalid-query' });
    }
    const outlook = q.state === 'raining' ? ({ state: 'raining', mm: 0, peakMmH: 0 } as const) : ({ state: 'soon', inMinutes: minutes, startsAt: '', mm: 0, peakMmH: 0 } as const);
    return { verdict: checkRadar(check, lat, lon, outlook) };
  });
  app.get('/api/radar/:id/:file', async (req, reply) => {
    const { id, file } = req.params as { id: string; file: string };
    const stamp = file.replace(/\.png$/, '');
    if (!enabled || !RADARS.some((r) => r.id === id) || stampToUtcMs(stamp) === null) return reply.code(404).send({ error: 'not-found' });
    const frame = stateOf(store, id).frames.find((f) => f.stamp === stamp);
    if (!frame) return reply.code(404).send({ error: 'not-found' });
    // Cada versión de cada imagen tiene su propia dirección (hora en el nombre y `?v=` con la versión): se puede guardar mucho tiempo.
    reply.header('cache-control', 'public, max-age=86400, immutable').type('image/png');
    return reply.send(frame.png);
  });
}
