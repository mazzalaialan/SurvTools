import type { Track, Workout } from '@/core/model/types';
import { newEntity } from '@/core/model/entity';
import { elevationAt, type HeightLoader } from '@/modules/maps/measure';
import { simplify, type TrackPoint } from '@/modules/tracks/gpx';
import { analyzeRecording } from '../stats';
import { recalculated } from '../history';
import { appendSample, heartSummary } from './hr';
import { distanceMeters } from '@/core/geo/geo';
import { matchSession, type HcRoutePoint, type HcSession } from './healthConnect';

/**
 * «Traer del reloj» (etapa 2 del reloj por Health Connect): el pulso y la ruta que un reloj dejó en Health Connect, sumados a una
 * actividad ya guardada. Mi Fitness escribe con horas de atraso, por eso se hace desde el resumen y no al terminar de grabar.
 *
 * - Pulso: si la actividad ya tiene el de la banda de pecho, manda la banda (es más precisa) y no se trae.
 * - Ruta: la del GPS del reloj viene sin altura; se pone la del relieve (las teselas de elevación de las zonas descargadas o, con
 *   conexión, las públicas). Sin relieve queda sin altura, y sin desnivel.
 */

/** Sin una hora de fin (actividad cargada a mano sin duración): el entrenamiento que empezó más cerca, hasta 3 h antes o después. */
const NEAR_START_MS = 3 * 3600_000;

/** El entrenamiento del reloj que corresponde a la actividad (ver `matchSession`). */
export function findWatchSession(sessions: HcSession[], w: Pick<Workout, 'startedAt' | 'totalS'>): HcSession | null {
  const start = Date.parse(w.startedAt);
  if (w.totalS > 0) return matchSession(sessions, start, start + w.totalS * 1000);
  let best: HcSession | null = null;
  for (const s of sessions) {
    const d = Math.abs(s.start - start);
    if (d <= NEAR_START_MS && (!best || d < Math.abs(best.start - start))) best = s;
  }
  return best;
}

/** Una parte termina «en el mismo punto» donde empieza la siguiente si están a menos de esto (el GPS del reloj tarda en fijar al arrancar). */
export const JOIN_M = 200;

/** El entrenamiento del reloj para la actividad, ya unido si el reloj lo guardó en partes; `points` es la ruta ya leída de las partes. */
export interface WatchOuting {
  session: HcSession;
  parts: number;
  points?: HcRoutePoint[];
}

/** Entre el fin de una parte y el comienzo de la siguiente, como mucho esto (un descanso largo, el reloj que se cortó y se volvió a iniciar). */
export const JOIN_GAP_MS = 2 * 3600_000;

/**
 * Une las partes en que el reloj cortó una salida (pedido del dueño, 2026-12-11: la caminata del 08/12 quedó en dos): de la misma app,
 * una después de la otra (hasta `maxGapMs` entre ellas) y cada una empezando donde terminó la anterior. Para saber dónde empiezan y
 * terminan se leen las rutas (`readRoute`), solo de las que podrían unirse; sin ruta, una parte queda sola. Devuelve todas, unidas o no.
 */
export async function joinWatchParts(
  sessions: HcSession[],
  readRoute: (s: HcSession) => Promise<{ points: HcRoutePoint[] }>,
  maxGapMs = JOIN_GAP_MS,
): Promise<WatchOuting[]> {
  const sorted = [...sessions].sort((a, b) => a.start - b.start);
  // Primero por horario: grupos de partes seguidas de la misma app.
  const groups: HcSession[][] = [];
  for (const s of sorted) {
    const g = groups.at(-1);
    const prev = g?.at(-1);
    if (g && prev && prev.hasRoute && s.hasRoute && prev.origin === s.origin && s.start >= prev.end && s.start - prev.end <= maxGapMs) g.push(s);
    else groups.push([s]);
  }
  const out: WatchOuting[] = [];
  for (const g of groups) {
    if (g.length === 1) {
      out.push({ session: g[0]!, parts: 1 });
      continue;
    }
    const routes = await Promise.all(g.map((s) => readRoute(s).then((r) => [...r.points].sort((a, b) => a[0] - b[0])).catch(() => [] as HcRoutePoint[])));
    let cur: WatchOuting | null = null;
    g.forEach((s, i) => {
      const pts = routes[i]!;
      const last = cur?.points?.at(-1);
      const first = pts[0];
      if (cur && last && first && distanceMeters({ lat: last[1], lon: last[2] }, { lat: first[1], lon: first[2] }) <= JOIN_M) {
        cur = { session: { ...cur.session, id: `${cur.session.id}+${s.id}`, end: s.end }, parts: cur.parts + 1, points: [...cur.points!, ...pts] };
      } else {
        if (cur) out.push(cur);
        cur = { session: s, parts: 1, ...(pts.length ? { points: pts } : {}) };
      }
    });
    if (cur) out.push(cur);
  }
  return out;
}

/** Como `findWatchSession`, pero con las partes de la salida ya unidas (solo las que caen dentro de la actividad). */
export async function findWatchOuting(
  sessions: HcSession[],
  w: Pick<Workout, 'startedAt' | 'totalS'>,
  readRoute: (s: HcSession) => Promise<{ points: HcRoutePoint[] }>,
): Promise<WatchOuting | null> {
  const start = Date.parse(w.startedAt);
  const end = start + w.totalS * 1000;
  const inside = w.totalS > 0 ? sessions.filter((s) => s.hasRoute && s.end > start && s.start < end) : [];
  const multi = inside.length > 1 ? (await joinWatchParts(inside, readRoute, Infinity)).filter((j) => j.parts > 1) : [];
  const used = new Set(multi.flatMap((j) => j.session.id.split('+')));
  const pool = [...sessions.filter((s) => !used.has(s.id)), ...multi.map((j) => j.session)];
  const best = findWatchSession(pool, w);
  if (!best) return null;
  return multi.find((j) => j.session === best) ?? { session: best, parts: 1 };
}

/**
 * Actividad nueva a partir de un entrenamiento del reloj que el teléfono no grabó: la ruta (con la altura del relieve) y el pulso. El tipo
 * lo elige la persona (el de Health Connect no se usa: cada app lo escribe a su manera).
 */
export function workoutFromWatch(base: Workout, outing: WatchOuting, segments: TrackPoint[][], heart: number[]): { workout: Workout; track?: Track } {
  const w: Workout = { ...base, source: 'watch', startedAt: new Date(outing.session.start).toISOString(), totalS: Math.round((outing.session.end - outing.session.start) / 1000) };
  const routed = segments.length ? withWatchRoute(w, undefined, segments, outing.session) : { workout: w, track: undefined };
  if (heart.length < 4) return routed;
  return withWatchHeart(routed.workout, routed.track, heart);
}

/** Ventana donde buscar los entrenamientos del reloj: la actividad con medio día de margen a cada lado. */
export function searchWindow(w: Pick<Workout, 'startedAt' | 'totalS'>): { from: number; to: number } {
  const start = Date.parse(w.startedAt);
  return { from: start - 12 * 3600_000, to: start + w.totalS * 1000 + 12 * 3600_000 };
}

/** El pulso del reloj (`[ms, lpm, …]`, una lectura por segundo) en el formato del recorrido: `[s, lpm, …]`, una muestra cada 5 s, como la banda. */
export function heartFromWatch(samples: number[]): number[] {
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < samples.length; i += 2) {
    const bpm = samples[i + 1]!;
    if (bpm >= 25 && bpm <= 250) pairs.push([samples[i]! / 1000, bpm]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  let out: number[] = [];
  for (const [t, bpm] of pairs) out = appendSample(out, t, bpm);
  return out;
}

/**
 * Un punto de la ruta cada tantos segundos. El reloj da uno por segundo y, a esa frecuencia, el temblor del GPS (unos metros) se suma
 * como distancia y como velocidad: con la caminata del 13/11, 89 km/h de máxima y 5,81 km; un punto cada 5 s da 8,9 km/h y 5,70 km.
 */
export const ROUTE_EVERY_S = 5;

/** Los puntos del reloj como recorrido `[lat, lon, altura, s]` (uno cada `ROUTE_EVERY_S`), con la altura del relieve donde la haya (la del reloj, si la trae). */
export async function segmentsFromWatch(points: HcRoutePoint[], load?: HeightLoader): Promise<TrackPoint[][]> {
  const all = points.filter((p) => Number.isFinite(p[1]) && Number.isFinite(p[2])).sort((a, b) => a[0] - b[0]);
  const sorted: HcRoutePoint[] = [];
  for (const p of all) if (!sorted.length || p[0] - sorted.at(-1)![0] >= ROUTE_EVERY_S * 1000) sorted.push(p);
  if (all.length && sorted.at(-1) !== all.at(-1)) sorted.push(all.at(-1)!);
  const heights = await Promise.all(sorted.map((p) => (p[3] !== null ? Promise.resolve(p[3]) : elevationAt({ lat: p[1], lon: p[2] }, load).catch(() => null))));
  const seg: TrackPoint[] = sorted.map((p, i) => [p[1], p[2], heights[i] === null || heights[i] === undefined ? null : Math.round(heights[i]! * 10) / 10, Math.round(p[0] / 1000)]);
  return seg.length > 1 ? [seg] : [];
}

/** Pulso del reloj en la actividad: promedio y máximo. El recorrido (si lo hay) guarda la serie; si no, la actividad. */
export function withWatchHeart(w: Workout, track: Track | undefined, heart: number[]): { workout: Workout; track?: Track } {
  const hr = heartSummary(heart);
  const workout: Workout = { ...w, ...(hr ? { avgHr: hr.avg, maxHr: hr.max } : {}), ...(track ? {} : { heart }) };
  return track ? { workout, track: { ...track, heart } } : { workout };
}

/**
 * La ruta del reloj en la actividad: reemplaza la del teléfono (se queda con su id, su pulso y sus pasos) o arma un recorrido nuevo
 * si la actividad no tenía (cargada a mano). Los datos (tiempo, distancia, desnivel, parciales, calorías) salen de todos los puntos.
 */
export function withWatchRoute(w: Workout, track: Track | undefined, segments: TrackPoint[][], session: HcSession): { workout: Workout; track: Track } {
  const stats = analyzeRecording(segments);
  const totalS = stats.totalS || Math.round((session.end - session.start) / 1000);
  const fields = {
    segments: segments.map((s) => simplify(s)),
    distanceM: stats.distanceM,
    ascentM: stats.ascentM,
    descentM: stats.descentM,
    minEle: stats.minEle,
    maxEle: stats.maxEle,
    durationS: totalS,
    gaps: undefined,
  };
  const next: Track = track
    ? { ...track, ...fields }
    : newEntity<Track>({
        name: w.name,
        desc: '',
        source: 'Health Connect',
        link: null,
        waypoints: [],
        notes: '',
        activity: w.kind,
        ...(w.heart ? { heart: w.heart } : {}),
        ...fields,
      } as Partial<Track> as Track);
  const base: Workout = {
    ...w,
    source: 'watch',
    trackId: next.id,
    startedAt: new Date(segments[0]?.[0]?.[3] !== undefined ? segments[0][0][3]! * 1000 : session.start).toISOString(),
    totalS,
    movingS: stats.movingS,
    distanceM: Math.round(stats.distanceM),
    ascentM: stats.ascentM,
    descentM: stats.descentM,
    minEle: stats.minEle,
    maxEle: stats.maxEle,
    avgSpeedKmh: stats.avgSpeedKmh,
    paceSPerKm: stats.paceSPerKm,
    maxSpeedKmh: stats.maxSpeedKmh,
    splitsS: stats.splitsS,
    heart: undefined,
  };
  const workout = w.weightKg ? recalculated(base, w.weightKg, w.packKg) : base;
  return { workout, track: next };
}
