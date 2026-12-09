import type { FastifyInstance } from 'fastify';
import { covers, severityRank, type OfficialAlert } from './cap.ts';
import type { VolcanoAlert } from '../volcanoes/oavv.ts';

/** Alertas oficiales vigentes que leyó el servidor (para el mapa de la app). */
export interface OfficialStore {
  alerts: OfficialAlert[];
  /** Volcanes con alerta técnica distinta de verde (OAVV). */
  volcanoes: VolcanoAlert[];
  updatedAt: number;
  /** Fuentes que fallaron en la última vuelta (la app avisa que puede faltar alguna). */
  failed: string[];
}

export const createOfficialStore = (): OfficialStore => ({ alerts: [], volcanoes: [], updatedAt: 0, failed: [] });

/** Douglas-Peucker sobre un anillo [lat, lon]; tolerancia en grados (~500 m). */
export function simplifyRing(ring: [number, number][], tol = 0.005): [number, number][] {
  if (ring.length <= 8) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  // Anillo cerrado: se parte en dos para que los extremos no coincidan.
  const mid = Math.floor(ring.length / 2);
  keep[mid] = 1;
  const stack: [number, number][] = [
    [0, mid],
    [mid, ring.length - 1],
  ];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ay, ax] = ring[a]!;
    const [by, bx] = ring[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-12;
    let max = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (ring[i]![1] - ax) - dx * (ring[i]![0] - ay)) / len;
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  return ring.filter((_, i) => keep[i]).map(([lat, lon]) => [r3(lat), r3(lon)]);
}

/** Lo que necesita la notificación del resumen del día: las alertas de un punto, sin las zonas. */
export interface AlertAt {
  source: OfficialAlert['source'];
  senderName: string;
  event: string;
  severity: OfficialAlert['severity'];
  onset: string;
  expires: string;
}

/**
 * Alertas vigentes (o por empezar) cuya zona incluye el punto, las más graves primero. Para el resumen del día de la APK (etapa 4,
 * «Mañana en casa»): el teléfono pregunta por un solo punto y no tiene que bajarse todos los polígonos.
 */
export function alertsAt(alerts: OfficialAlert[], lat: number, lon: number, now = Date.now()): AlertAt[] {
  return alerts
    .filter((a) => Date.parse(a.expires) > now && covers(a, lat, lon))
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || Date.parse(a.onset) - Date.parse(b.onset))
    .map(({ source, senderName, event, severity, onset, expires }) => ({ source, senderName, event, severity, onset, expires }));
}

/**
 * GET /api/alerts: alertas oficiales vigentes (SMN, DMC, INUMET y SIGMET de
 * ceniza) con sus zonas simplificadas, y el nivel de los volcanes (OAVV). Sin token: son datos públicos de los organismos.
 */
export function officialRoutes(app: FastifyInstance, store: OfficialStore): void {
  app.get('/api/alerts', async (_req, reply) => {
    const now = Date.now();
    reply.header('cache-control', 'no-store');
    return {
      updatedAt: store.updatedAt ? new Date(store.updatedAt).toISOString() : null,
      failed: store.failed,
      volcanoes: store.volcanoes,
      alerts: store.alerts
        .filter((a) => Date.parse(a.expires) > now)
        .map((a) => ({ ...a, areas: a.areas.map((area) => ({ desc: area.desc, polygons: area.polygons.map((p) => simplifyRing(p)) })) })),
    };
  });

  /** GET /api/alerts/at?lat=&lon=: las del punto, sin zonas (ver alertsAt). La app manda el punto redondeado a ~1 km. */
  app.get<{ Querystring: { lat?: string; lon?: string } }>('/api/alerts/at', async (req, reply) => {
    const lat = Number(req.query.lat), lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply.code(400).send({ error: 'lat-lon' });
    reply.header('cache-control', 'no-store');
    return { updatedAt: store.updatedAt ? new Date(store.updatedAt).toISOString() : null, failed: store.failed, alerts: alertsAt(store.alerts, lat, lon) };
  });
}
