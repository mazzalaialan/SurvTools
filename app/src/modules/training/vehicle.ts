import { distanceMeters } from '@/core/geo/geo';
import type { TrackPoint } from '@/modules/tracks/gpx';
import type { WorkoutKind } from '@/core/model/types';

/**
 * Vehículo durante un entrenamiento a pie (pendiente 29, etapa 1): detecta que la persona se subió a un auto, colectivo o tren sin terminar la
 * grabación y elige dónde cortar. Solo mira la velocidad del GPS y los pasos del contador del teléfono (sin red ni servicios de Google).
 *
 * Señal: la velocidad se mantiene por encima de lo posible a pie durante 90 s y, en ese rato, los pasos casi no suben. Un trote rápido no salta
 * porque los pasos siguen; sin contador de pasos (web, permiso negado) se usa solo la velocidad, con un umbral más alto. Las bicis, el remo y lo
 * de interior no entran: solo el grupo «a pie».
 *
 * Corte (decisión del dueño, 2026-12-09): en el último punto en que se movía a ritmo de pie antes del tramo rápido, así la espera en la parada
 * también queda afuera. El tramo recortado se borra.
 */

/** km/h por encima de los cuales ya no es a pie, con pasos que lo confirmen (umbrales aprobados por el dueño). */
const LIMIT_KMH = { walk: 12, trek: 12, run: 25 } as const;
/** Sin contador de pasos, solo la velocidad: más alto, para que no salte con un trote o una bajada. */
const LIMIT_NO_STEPS_KMH = { walk: 20, trek: 20, run: 32 } as const;
/** Cuánto tiene que durar el tramo rápido. */
export const SUSTAIN_S = 90;
/** Pasos por minuto por debajo de los cuales no se está caminando (en el vehículo casi no suben; caminando son 90-120). */
const STILL_SPM = 30;
/** Ventana para la velocidad de cada punto (como el ritmo en vivo). */
const WINDOW_S = 30;
/** Si no hay otro punto en la ventana, se usa el anterior si está a menos de esto (en la grabación, que tiene todos los puntos). */
const MAX_GAP_S = 120;
/**
 * Lo mismo en una sesión ya guardada (etapa 3): al guardar, el recorrido se simplifica (Douglas-Peucker a 3 m) y en una avenida recta quedan
 * puntos a varios minutos uno del otro. La velocidad entre dos puntos que quedaron sigue siendo el promedio real de ese tramo.
 */
export const SAVED_MAX_GAP_S = 600;
/** Menos que esto (m/s) es estar parado: no cuenta como «moviéndose a pie» para el corte. */
const STOPPED_MS = 0.5;

export interface VehicleHit {
  /** Hora (s desde 1970) en que arrancó el tramo rápido. */
  fastFromS: number;
  /** Hora en que se confirmó (90 s después, o más). */
  detectedS: number;
  /** Hora del corte: se conserva hasta este punto inclusive. */
  cutS: number;
  /** Si se bajó y siguió caminando: desde cuándo (lo de después queda como otra sesión). */
  resumeS?: number;
}

const isFoot = (kind: WorkoutKind | undefined): kind is 'walk' | 'trek' | 'run' => kind === 'walk' || kind === 'trek' || kind === 'run';

/** Si la actividad es de las que se vigilan. */
export const watchesVehicle = (kind: WorkoutKind | undefined): boolean => isFoot(kind);

interface Sample {
  t: number;
  /** Velocidad (m/s) en la ventana que termina en este punto; null si no hay con qué medirla. */
  v: number | null;
  /** Velocidad desde el punto anterior (m/s): para el corte, que la ventana de 30 s corre unos segundos. */
  step: number | null;
}

/** Velocidad de cada punto con hora de un tramo, con la ventana de 30 s hacia atrás. */
function speeds(seg: TrackPoint[], maxGapS = MAX_GAP_S): Sample[] {
  const out: Sample[] = [];
  const pts = seg.filter((p) => p[3] !== undefined);
  // Distancia acumulada, para medir cualquier ventana con una resta.
  const cum: number[] = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1]! + distanceMeters({ lat: pts[k - 1]![0], lon: pts[k - 1]![1] }, { lat: pts[k]![0], lon: pts[k]![1] }));
  let j = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = pts[i]![3]!;
    while (t - pts[j]![3]! > WINDOW_S) j++;
    let from = j;
    if (from === i && i > 0 && t - pts[i - 1]![3]! <= maxGapS) from = i - 1;
    const dt = t - pts[from]![3]!;
    const dPrev = i > 0 ? t - pts[i - 1]![3]! : 0;
    out.push({
      t,
      v: from < i && dt > 0 ? (cum[i]! - cum[from]!) / dt : null,
      step: dPrev > 0 && dPrev <= maxGapS ? (cum[i]! - cum[i - 1]!) / dPrev : null,
    });
  }
  return out;
}

/**
 * Pasos acumulados a la hora `t` según las muestras ([hora, acumulado, …]). Las muestras se guardan solo cuando llegan pasos (ver
 * `recorder.pullSteps`), así que entre dos muestras el valor es el de la anterior: un hueco largo es no haber caminado.
 */
function stepsAt(samples: number[], t: number): number {
  let v = 0;
  for (let i = 0; i < samples.length; i += 2) {
    if (samples[i]! > t) break;
    v = samples[i + 1]!;
  }
  return v;
}

/** Pasos por minuto entre dos horas; null sin contador de pasos. */
export function cadenceBetween(samples: number[] | undefined, a: number, b: number): number | null {
  if (!samples || samples.length < 2 || b <= a) return null;
  return ((stepsAt(samples, b) - stepsAt(samples, a)) / (b - a)) * 60;
}

/**
 * Busca el primer tramo en vehículo de una grabación a pie. `sinceS`: no mirar antes de esta hora (después de «Sigo a pie»). Devuelve null si
 * la actividad no se vigila o no hay tramo. `maxGapS`: `SAVED_MAX_GAP_S` en una sesión guardada (puntos simplificados).
 */
export function detectVehicle(segments: TrackPoint[][], kind: WorkoutKind | undefined, stepSamples?: number[], sinceS = 0, maxGapS = MAX_GAP_S): VehicleHit | null {
  if (!isFoot(kind)) return null;
  const hasSteps = (stepSamples?.length ?? 0) >= 2;
  const low = LIMIT_KMH[kind] / 3.6;
  const high = LIMIT_NO_STEPS_KMH[kind] / 3.6;
  for (let s = 0; s < segments.length; s++) {
    const sp = speeds(segments[s]!, maxGapS);
    let lowFrom: number | null = null;
    let highFrom: number | null = null;
    for (let i = 0; i < sp.length; i++) {
      const { t, v } = sp[i]!;
      if (t < sinceS) continue;
      lowFrom = v !== null && v > low ? (lowFrom ?? i) : null;
      highFrom = v !== null && v > high ? (highFrom ?? i) : null;
      if (lowFrom === null || t - sp[lowFrom]!.t < SUSTAIN_S) continue;
      let fromIdx: number | null = null;
      if (hasSteps) {
        const c = cadenceBetween(stepSamples, t - SUSTAIN_S, t);
        if (c !== null && c < STILL_SPM) fromIdx = lowFrom;
      } else if (highFrom !== null && t - sp[highFrom]!.t >= SUSTAIN_S) fromIdx = highFrom;
      if (fromIdx === null) continue;
      return { fastFromS: sp[fromIdx]!.t, detectedS: t, cutS: cutBefore(segments, s, sp, fromIdx, low, hasSteps ? stepSamples : undefined, maxGapS) };
    }
  }
  return null;
}

/**
 * Hora del último punto a pie antes del tramo rápido: se mueve (más de 0,5 m/s, no parado en la parada), por debajo del límite (en la ventana y
 * desde el punto anterior) y, con contador,
 * con pasos alrededor. Si no hay ninguno en ese tramo, mira los tramos anteriores (antes de una pausa); si tampoco, corta donde arrancó lo rápido.
 */
function cutBefore(segments: TrackPoint[][], segIdx: number, sp: Sample[], fromIdx: number, low: number, stepSamples: number[] | undefined, maxGapS: number): number {
  const onFoot = (x: Sample) =>
    x.v !== null && x.v > STOPPED_MS && x.v <= low && x.step !== null && x.step > STOPPED_MS && x.step <= low && (!stepSamples || (cadenceBetween(stepSamples, x.t - 45, x.t + 45) ?? 0) >= STILL_SPM);
  for (let i = fromIdx - 1; i >= 0; i--) if (onFoot(sp[i]!)) return sp[i]!.t;
  for (let s = segIdx - 1; s >= 0; s--) {
    const prev = speeds(segments[s]!, maxGapS);
    for (let i = prev.length - 1; i >= 0; i--) if (onFoot(prev[i]!)) return prev[i]!.t;
  }
  return sp[fromIdx]!.t;
}

/** Cuánto tiene que caminar seguido después del vehículo para que lo de después sea otra sesión (un colectivo lento en un embotellamiento no). */
export const RESUME_S = 120;

/**
 * La hora en que volvió a moverse a pie después de `afterS`: el comienzo de la primera racha a ritmo de pie (con pasos, si hay contador) de
 * al menos `minS`. Parado un rato (un semáforo) no corta la racha; rápido, sí. Sirve para «Sigo a pie» (30 s: desde ahí se vuelve a vigilar)
 * y para saber si se bajó del vehículo y siguió caminando (`RESUME_S`, decisión del dueño del 2026-12-09: lo de después es otra sesión).
 * Null mientras siga en el vehículo.
 */
export function resumedOnFootS(segments: TrackPoint[][], kind: WorkoutKind | undefined, stepSamples: number[] | undefined, afterS: number, minS = 30, maxGapS = MAX_GAP_S): number | null {
  if (!isFoot(kind)) return null;
  const low = LIMIT_KMH[kind] / 3.6;
  const steps = (stepSamples?.length ?? 0) >= 2 ? stepSamples : undefined;
  for (const seg of segments) {
    let from: number | null = null;
    for (const x of speeds(seg, maxGapS)) {
      if (x.t <= afterS || x.v === null) continue;
      if (x.v > low) {
        from = null;
        continue;
      }
      if (x.v <= STOPPED_MS) continue;
      // 60 s: las muestras de pasos van cada 30 s como mucho y, al arrancar después de un semáforo, la de 30 s todavía no llegó.
      const walking = !steps || (cadenceBetween(steps, x.t - 60, x.t) ?? 0) >= STILL_SPM;
      if (!walking) {
        from = null;
        continue;
      }
      from ??= x.t;
      if (x.t - from >= minS) return from;
    }
  }
  return null;
}

/** Distancia (m) entre el corte y `toS` (lo que se borra; sin `toS`, hasta el final). */
export function distanceAfter(segments: TrackPoint[][], cutS: number, toS = Infinity): number {
  let d = 0;
  for (const seg of segments) {
    for (let k = 1; k < seg.length; k++) {
      const a = seg[k - 1]!;
      const b = seg[k]!;
      if (b[3] === undefined || b[3] <= cutS || b[3] > toS) continue;
      d += distanceMeters({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
    }
  }
  return d;
}

interface Span {
  from: number;
  to: number;
  lat: number;
  lon: number;
  tail: boolean;
  head: boolean;
}

/**
 * Los recortes al terminar (`FinishOptions.trim`, ver tracks/idle.ts) con el del vehículo: un final desde `cutS` hasta ahora. Los descansos
 * elegidos que caen después del corte se sacan (ya se borran con él) y el que lo cruza termina en el corte, para no descontar dos veces.
 */
export function withVehicleCut<T extends Span>(spans: T[], cutS: number, nowS: number, at: { lat: number; lon: number }): Span[] {
  const before: Span[] = spans.filter((s) => s.from < cutS).map((s) => (s.to > cutS || s.tail ? { ...s, to: Math.min(s.to, cutS), tail: false } : s));
  return [...before, { from: cutS, to: Math.max(cutS, nowS), lat: at.lat, lon: at.lon, tail: true, head: false }];
}
