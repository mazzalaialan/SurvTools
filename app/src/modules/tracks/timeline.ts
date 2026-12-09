import { bearingDeg, distanceMeters } from '@/core/geo/geo';
import { displayHeights, type TrackPoint } from './gpx';

/**
 * Línea de tiempo de un recorrido en el mapa (pendiente 28, pedido del dueño del 2026-12-08): dónde estabas en cada momento.
 *
 * Si todos los puntos traen la hora (lo grabado con la app y los GPX que la tienen) se recorre el tiempo; si no (muchos recorridos bajados),
 * la distancia. Varios recorridos (una salida de Entrenamiento) van uno detrás del otro, por su hora de inicio. Entre un tramo y el siguiente
 * (un corte con la pantalla apagada, o entre dos recorridos) la marca avanza en línea recta, como la recta punteada del corte.
 */

export interface TimelinePoint {
  lat: number;
  lon: number;
  /** Altura alisada, la misma del perfil (la del suelo si el recorrido la tiene guardada; si no, la del GPS), o null. */
  ele: number | null;
  /** Distancia desde el inicio (m). */
  d: number;
  /** Hora (s desde 1970), si el recorrido la trae. */
  t: number | null;
  /** Tramo al que pertenece (para no dibujar como recorrido la recta de un corte). */
  seg: number;
}

export interface Timeline {
  by: 'time' | 'distance';
  points: TimelinePoint[];
  /** Primer y último valor del eje (hora o distancia). */
  start: number;
  end: number;
  /** Pulso de todos los recorridos: [hora, lpm, hora, lpm, …], ordenado por hora. */
  heart: number[];
}

export interface TimelineInput {
  segments: TrackPoint[][];
  heart?: number[];
  /** Altura del suelo de cada punto (`Track.ground`). */
  ground?: number[][];
}

export function buildTimeline(tracks: TimelineInput[]): Timeline | null {
  // La altura de cada punto se calcula antes de sacar los tramos vacíos, para que la del suelo siga correspondiendo punto por punto.
  const withPts = tracks
    .map((t) => {
      const { heights } = displayHeights(t.segments, t.ground);
      const keep = t.segments.map((s) => s.length > 0);
      return { ...t, segments: t.segments.filter((_, k) => keep[k]), heights: heights.filter((_, k) => keep[k]) };
    })
    .filter((t) => t.segments.length > 0);
  if (withPts.length === 0) return null;
  const timed = withPts.every((t) => t.segments.every((s) => s.every((p) => p[3] !== undefined)));
  if (timed) withPts.sort((a, b) => a.segments[0]![0]![3]! - b.segments[0]![0]![3]!);
  const points: TimelinePoint[] = [];
  let seg = 0;
  for (const t of withPts)
    for (const [k, s] of t.segments.entries()) {
      const smooth = t.heights[k]!;
      s.forEach((p, i) => {
        const prev = points.at(-1);
        const d = prev ? prev.d + distanceMeters(prev, { lat: p[0], lon: p[1] }) : 0;
        points.push({ lat: p[0], lon: p[1], ele: smooth[i] ?? null, d, t: timed ? p[3]! : null, seg });
      });
      seg++;
    }
  if (points.length < 2) return null;
  const by = timed ? 'time' : 'distance';
  const axis = (p: TimelinePoint) => (by === 'time' ? p.t! : p.d);
  const pairs: [number, number][] = [];
  for (const t of withPts) for (let i = 0; i + 1 < (t.heart?.length ?? 0); i += 2) pairs.push([t.heart![i]!, t.heart![i + 1]!]);
  pairs.sort((a, b) => a[0] - b[0]);
  const start = axis(points[0]!);
  const end = axis(points.at(-1)!);
  if (!(end > start)) return null;
  return { by, points, start, end, heart: pairs.flat() };
}

const axisOf = (tl: Timeline, p: TimelinePoint) => (tl.by === 'time' ? p.t! : p.d);

/** Índice del último punto con el eje ≤ v (búsqueda binaria; el eje no baja). */
function indexAt(tl: Timeline, v: number): number {
  let lo = 0;
  let hi = tl.points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (axisOf(tl, tl.points[mid]!) <= v) lo = mid;
    else hi = mid;
  }
  return axisOf(tl, tl.points[hi]!) <= v ? hi : lo;
}

export interface TimelinePosition {
  lat: number;
  lon: number;
  ele: number | null;
  d: number;
  t: number | null;
  /** Índice del punto de antes (la marca está entre este y el siguiente). */
  i: number;
  /** Está en la recta de un corte (sin puntos medidos ahí). */
  inGap: boolean;
}

export function positionAt(tl: Timeline, value: number): TimelinePosition {
  const v = Math.max(tl.start, Math.min(tl.end, value));
  const i = Math.min(indexAt(tl, v), tl.points.length - 2);
  const a = tl.points[i]!;
  const b = tl.points[i + 1]!;
  const span = axisOf(tl, b) - axisOf(tl, a);
  const f = span > 0 ? Math.max(0, Math.min(1, (v - axisOf(tl, a)) / span)) : 0;
  const mix = (x: number, y: number) => x + (y - x) * f;
  return {
    lat: mix(a.lat, b.lat),
    lon: mix(a.lon, b.lon),
    ele: a.ele !== null && b.ele !== null ? mix(a.ele, b.ele) : (a.ele ?? b.ele),
    d: mix(a.d, b.d),
    t: a.t !== null && b.t !== null ? mix(a.t, b.t) : null,
    i,
    inGap: a.seg !== b.seg,
  };
}

/** Velocidad (m/s) alrededor de ese momento: lo recorrido en ±15 s (no punto a punto, que tiembla con el GPS). null si se recorre la distancia o en un corte. */
export function speedAt(tl: Timeline, value: number, halfS = 15): number | null {
  if (tl.by !== 'time') return null;
  const a = positionAt(tl, value - halfS);
  const b = positionAt(tl, value + halfS);
  if (a.inGap || b.inGap || !(b.t! > a.t!)) return null;
  return (b.d - a.d) / (b.t! - a.t!);
}

/** El pulso más cercano a esa hora (hasta 15 s de diferencia), o null. */
export function heartAt(heart: number[], t: number | null, maxGapS = 15): number | null {
  if (t === null || heart.length < 2) return null;
  let lo = 0;
  let hi = heart.length / 2 - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (heart[mid * 2]! <= t) lo = mid;
    else hi = mid;
  }
  const best = Math.abs(heart[lo * 2]! - t) <= Math.abs(heart[hi * 2]! - t) ? lo : hi;
  return Math.abs(heart[best * 2]! - t) <= maxGapS ? heart[best * 2 + 1]! : null;
}

/** Lo ya recorrido hasta la marca, por tramo, en [lon, lat] (sin las rectas de los cortes). */
export function playedLines(tl: Timeline, pos: TimelinePosition): [number, number][][] {
  const lines: [number, number][][] = [];
  let cur: [number, number][] = [];
  let seg = -1;
  for (let k = 0; k <= pos.i; k++) {
    const p = tl.points[k]!;
    if (p.seg !== seg) {
      if (cur.length > 1) lines.push(cur);
      cur = [];
      seg = p.seg;
    }
    cur.push([p.lon, p.lat]);
  }
  if (!pos.inGap) cur.push([pos.lon, pos.lat]);
  if (cur.length > 1) lines.push(cur);
  return lines;
}

/**
 * Rumbo hacia donde se iba en ese momento: de la marca al punto del recorrido unos `aheadM` metros más adelante (no al punto siguiente, que con
 * el ruido del GPS haría temblar la cámara de la vista desde atrás). Cerca del final, el de los últimos metros. null si no se movió.
 */
export function bearingAhead(tl: Timeline, pos: TimelinePosition, aheadM = 40): number | null {
  const at = (d: number) => {
    let lo = 0;
    let hi = tl.points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (tl.points[mid]!.d <= d) lo = mid;
      else hi = mid;
    }
    const a = tl.points[lo]!;
    const b = tl.points[hi]!;
    const f = b.d > a.d ? Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d))) : 0;
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
  };
  const total = tl.points.at(-1)!.d;
  const from = pos.d + aheadM <= total ? { lat: pos.lat, lon: pos.lon } : at(Math.max(0, total - aheadM));
  const to = pos.d + aheadM <= total ? at(pos.d + aheadM) : at(total);
  if (distanceMeters(from, to) < 3) return null;
  return bearingDeg(from, to);
}
