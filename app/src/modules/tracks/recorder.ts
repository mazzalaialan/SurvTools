import { useEffect } from 'react';
import { idleSeconds, trimIdle, type IdleSpan } from './idle';
import { create } from 'zustand';
import { recordingLocation, type Fix } from '@/core/geo/locationBackend';
import type { GeoError } from '@/core/geo/useGeolocation';
import { i18n } from '@/core/i18n/i18n';
import { newEntity } from '@/core/model/entity';
import type { Id, Track, VehicleKind, WorkoutKind } from '@/core/model/types';
import { isUnlocked } from '@/core/security/session';
import { workoutFromRecording } from '@/modules/training/store';
import { currentBodyWeight } from '@/modules/training/format';
import { appendSample, heartSummary, mergeHeart, sustainedMax, trimHeart } from '@/modules/training/heart/hr';
import { nativeHeart } from '@/modules/training/heart/nativeLog';
import { useTraining } from '@/modules/training/store';
import type { IntervalPlan } from '@/modules/training/intervals';
import { analyzeRecording } from '@/modules/training/stats';
import { trackStats, type TrackPoint } from './gpx';
import { bridgeAlongTracks, isSignalJump, withBridge, type CandidateLine } from './bridge';
import { driveSummary } from './drive';
import { addLocked, clearLocked, newRecKey, prepareLocked, readLocked } from './lockedBuffer';
import { addPoint, closeGap, dropOpenGap, finishedTrack, MAX_ACCURACY_M, openGap, SAVER_STEP_M, shouldAdd } from './record';
import { useSettings } from '@/core/settings/settings';
import { useTracks } from './store';
import { addSteps, nativeSteps, trimStepsAfter } from './steps';

/**
 * Grabación del recorrido propio. Sigue andando al cambiar de pantalla (mapa,
 * seguir un track, lo que sea) y se guarda cifrada a medida que avanza: si la
 * app se cierra o se bloquea, al volver la grabación aparece en pausa.
 */

export type RecStatus = 'idle' | 'recording' | 'paused';

/** Cada cuánto se guarda lo grabado (y siempre al pausar o ir a segundo plano). */
const SAVE_EVERY_MS = 20_000;

/** Lo que se pide al terminar para que lo grabado valga como recorrido y como sesión de Entrenamiento. */
export interface FinishOptions {
  kind?: WorkoutKind;
  packKg?: number | null;
  /** Peso de quien entrena, si no hay ficha médica con peso (solo para las calorías de esta sesión). */
  weightKg?: number | null;
  /** Descansos (o el final olvidado) que la persona eligió recortar al guardar (idle.ts). */
  trim?: IdleSpan[];
  /**
   * Se bajó de un vehículo y siguió caminando (pendiente 29, decisión del dueño del 2026-12-09): lo grabado desde esta hora (s) queda como
   * otra sesión (recorrido y actividad nuevos, «nombre (2)»). El tramo en vehículo lo saca el final recortado de `trim`.
   */
  restFromS?: number;
}

interface RecorderState {
  status: RecStatus;
  /** El track que se está grabando (igual al guardado, con los puntos que llegaron después). */
  track: Track | null;
  /** Tiempo grabado antes del tramo actual. */
  elapsedMs: number;
  /** Cuándo arrancó el tramo actual (grabando). */
  since: number | null;
  error: GeoError | null;
  /** Ya leyó el aviso de que con el celular bloqueado no se graba. */
  warned: boolean;
  /** Segundos que estuvo con la pantalla apagada (sin grabar), para avisarlo al volver. */
  gapS: number | null;
  /** Desde y hasta cuándo (ms) fue ese corte. */
  gapFrom: number | null;
  gapTo: number | null;
  /** Qué se hizo con ese corte: siempre se une con una recta (que suma su distancia y se dibuja en otro color). Los tracks viejos pueden haber quedado con hueco. */
  gapJoined: boolean | null;
  /** Precisión de la última posición del GPS (para mostrar por qué todavía no graba). */
  accuracy: number | null;
  /** Cuándo (ms) llegó la última posición del GPS: sin posiciones nuevas por un rato, la señal se da por perdida. */
  lastFixAt: number | null;
  /** Última posición del GPS con su velocidad, rumbo y altura (solo en modo «Conducir»: el GPS da la velocidad de ahora mejor que los puntos guardados). */
  fix: { speedMs: number | null; heading: number | null; altitude: number | null; at: number } | null;
  /** Empieza a grabar; con `kind` es una sesión de Entrenamiento (al terminar crea la actividad). */
  start: (name: string, opts?: { kind?: WorkoutKind; packKg?: number | null; intervals?: IntervalPlan | null; vehicle?: VehicleKind }) => Promise<void>;
  /** La actividad que creó la última grabación terminada (para abrirla al terminar). */
  lastWorkoutId: Id | null;
  pause: () => Promise<void>;
  resume: () => void;
  /** Termina y guarda (con ese nombre, si se da); devuelve el track, o null si no llegó a grabar nada. Con `kind` queda también como sesión de Entrenamiento. */
  finish: (name?: string, opts?: FinishOptions) => Promise<Id | null>;
  /** Elige (o cambia) la actividad de lo que se está grabando: sigue siendo un recorrido, y además una sesión de Entrenamiento. */
  setActivity: (kind: WorkoutKind | null, packKg?: number | null) => void;
  /** Marca una vuelta (botón de la pantalla en vivo): guarda el tiempo y la distancia acumulados. */
  lap: () => void;
  /** Pulso de la banda (training/heart/band.ts): mientras se graba (no en pausa) suma una muestra cada 5 s al recorrido. */
  heart: (bpm: number, atMs?: number) => void;
  /** Junta al recorrido el pulso que guardó el lado nativo (con la app cerrada). */
  pullHeart: () => Promise<void>;
  /** Junta al recorrido los pasos que contó el lado nativo desde el último pedido (ver steps.ts). */
  pullSteps: () => Promise<void>;
}

const IDLE = { status: 'idle', track: null, elapsedMs: 0, since: null, error: null, warned: false, gapS: null, gapFrom: null, gapTo: null, gapJoined: null, accuracy: null, lastFixAt: null, fix: null, lastWorkoutId: null } as const;

/** Más que esto con la pantalla apagada, se avisa que no se grabó. */
const GAP_NOTICE_MS = 20_000;
let hiddenAt: number | null = null;

// Batería baja (20 % o menos y sin cargar): se toman menos puntos. Con el tema de ahorro, siempre.
let batteryLow = false;
let batteryWatched = false;
function watchBattery() {
  if (batteryWatched) return;
  batteryWatched = true;
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener: (e: string, f: () => void) => void }> };
  void nav.getBattery?.().then((b) => {
    const update = () => {
      batteryLow = !b.charging && b.level <= 0.2;
    };
    update();
    b.addEventListener('levelchange', update);
    b.addEventListener('chargingchange', update);
  }).catch(() => undefined);
}
function lowPower(): boolean {
  return batteryLow || useSettings.getState().settings.theme === 'saver';
}
let lastSaved = 0;

export function elapsedS(s: Pick<RecorderState, 'elapsedMs' | 'since'>, now = Date.now()): number {
  return Math.round((s.elapsedMs + (s.since !== null ? now - s.since : 0)) / 1000);
}

async function persist() {
  const s = useRecorder.getState();
  if (!s.track || !isUnlocked()) return;
  lastSaved = Date.now();
  await useTracks.getState().saveTrack({ ...s.track, durationS: elapsedS(s) });
}

function onPosition(p: Fix) {
  const s = useRecorder.getState();
  if (s.status !== 'recording' || !s.track) return;
  const fix = { lat: p.lat, lon: p.lon, accuracy: p.accuracy };
  useRecorder.setState({ error: null, accuracy: fix.accuracy, lastFixAt: Date.now() });
  // Conduciendo: la velocidad y el rumbo salen del GPS en cada posición (aunque no se guarde el punto), para mostrarlos de ahora.
  if (s.track.vehicle && fix.accuracy <= MAX_ACCURACY_M) {
    const speedMs = p.speed !== null ? Math.max(0, p.speed) : null;
    useRecorder.setState({ fix: { speedMs, heading: p.heading, altitude: p.altitude, at: p.timestamp } });
  }
  const segments = s.track.segments;
  if (!shouldAdd(segments[segments.length - 1]?.at(-1), fix, lowPower() ? SAVER_STEP_M : undefined)) return;
  // Con la hora (segundos): de ahí salen el tiempo en movimiento, el ritmo y los parciales del Entrenamiento.
  const point: TrackPoint = [fix.lat, fix.lon, p.altitude, Math.round(p.timestamp / 1000)];
  // Si venía un corte (pantalla apagada), este primer punto cierra su recta: queda en el mismo tramo y suma su distancia.
  let gaps = closeGap(s.track.gaps, point);
  const last = segments[segments.length - 1]?.at(-1);
  const closing = gaps !== s.track.gaps;
  let next = segments;
  // Si el corte (pantalla apagada o GPS tapado) termina sobre un track cargado, se sigue ese track por el camino más corto en vez de la recta.
  const bridge = last && (closing || isSignalJump(last, point)) ? bridgeAlongTracks(loadedLines(), { lat: last[0], lon: last[1] }, fix) : null;
  if (bridge && last) {
    for (const mid of bridge.points) next = addPoint(next, mid);
    gaps = withBridge(gaps, closing, last, point, bridge);
  }
  next = addPoint(next, point);
  useRecorder.setState({ track: { ...s.track, segments: next, ...trackStats(next), ...(gaps ? { gaps } : {}) } });
  // Bloqueada no se puede cifrar con la bóveda: va cifrado con la clave de la grabación.
  if (!isUnlocked()) {
    if (s.track.recKey) addLocked(s.track.id, s.track.recKey, point);
  } else if (Date.now() - lastSaved >= SAVE_EVERY_MS) void persist();
}

/** Los tracks cargados (no grabados con la app) con sus tramos, para cerrar un corte siguiendo uno. */
function loadedLines(): CandidateLine[] {
  const out: CandidateLine[] = [];
  for (const t of useTracks.getState().tracks.values()) {
    if (t.recording || t.recorded || t.deletedAt) continue;
    for (const seg of t.segments) if (seg.length > 1) out.push({ id: t.id, name: t.name, line: seg });
  }
  return out;
}

function startWatch() {
  stopWatch();
  watchBattery();
  // La implementación es la del navegador (se corta con la pantalla apagada) o, en la app nativa, el servicio en primer plano.
  void recordingLocation().start(onPosition, (code) => useRecorder.setState({ error: code }), {
    title: i18n.t('recorder.bgTitle'),
    message: i18n.t('recorder.bgMessage'),
  });
}

/** Deja de grabar y espera a que lo último pendiente (el registro nativo) llegue a la grabación. */
function stopWatch(): Promise<void> {
  return recordingLocation().stop();
}

/**
 * Lo grabado desde `fromS` como un recorrido nuevo (la caminata después de bajarse de un vehículo, pendiente 29): sus puntos, pulso,
 * pasos (descontando los de antes) y cortes de pantalla, con su propio comienzo. Con los descansos elegidos de esa parte ya recortados.
 */
function restOf(track: Track, fromS: number, trim: IdleSpan[]): Track {
  let segments = track.segments.map((seg) => seg.filter((p) => p[3] !== undefined && p[3] >= fromS)).filter((seg) => seg.length > 0);
  let heart = track.heart?.filter((_, i, a) => (i % 2 === 0 ? a[i]! >= fromS : a[i - 1]! >= fromS));
  if (trim.length) {
    segments = trimIdle(segments, trim);
    if (heart) heart = trimHeart(heart, trim);
  }
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = track;
  const fresh = newEntity<Track>({ ...rest, laps: [], gaps: track.gaps?.filter((g) => g.from / 1000 >= fromS), ...(heart ? { heart } : {}), ...stepsFrom(track, fromS), segments, recording: true, recKey: undefined });
  return { ...fresh, createdAt: new Date(fromS * 1000).toISOString() };
}

/** Pasos desde `fromS`: los de después, sin los acumulados antes (ver steps.ts: cada muestra es [hora, acumulado]). */
function stepsFrom(prev: { steps?: number; stepSamples?: number[] }, fromS: number): { steps?: number; stepSamples?: number[] } {
  const samples = prev.stepSamples;
  if (!samples?.length || prev.steps === undefined) return {};
  let base = 0;
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += 2) {
    if (samples[i]! < fromS) base = samples[i + 1]!;
    else out.push(samples[i]!, samples[i + 1]! - base);
  }
  return { steps: Math.max(0, prev.steps - base), stepSamples: out };
}

/**
 * Guarda un recorrido terminado y, si tiene actividad, su sesión de Entrenamiento (con el pulso, las vueltas y el clima después). Null si no
 * quedó nada que guardar.
 */
async function saveRecorded(track: Track, durationS: number, finalName: string, opts: FinishOptions | undefined): Promise<{ trackId: Id; workoutId: Id | null } | null> {
  // Las estadísticas de la actividad, con todos los puntos y sus horas (antes de simplificar el recorrido).
  const raw = track.segments.map((seg) => (seg.length > 1 ? seg : []));
  const activity = opts?.kind ?? track.activity;
  const stats = activity ? analyzeRecording(raw) : null;
  const drive = track.vehicle ? driveSummary(raw, durationS) : undefined;
  const finished = finishedTrack({ ...track, name: finalName, ...(activity ? { activity, activityPackKg: opts?.packKg ?? track.activityPackKg ?? null } : {}), ...(drive ? { drive } : {}) }, durationS);
  // La clave de la grabación ya no hace falta.
  const done = finished && { ...finished, recKey: undefined };
  if (!done) return null;
  const kind = activity;
  const packKg = opts?.packKg ?? track.activityPackKg ?? null;
  await useTracks.getState().saveTrack(done);
  if (!kind || !stats) return { trackId: done.id, workoutId: null };
  const hr = heartSummary(done.heart);
  // El máximo medido sube el de las zonas si supera al que ya se vio (solo cuenta si no se cargó uno a mano: ver useHrZones).
  const seen = sustainedMax(done.heart);
  const prevSeen = useSettings.getState().settings.hrMaxSeen;
  if (seen !== null && (prevSeen === null || seen > prevSeen)) void useSettings.getState().update({ hrMaxSeen: seen });
  const workout = {
    ...workoutFromRecording(kind, finalName, done, stats, Date.parse(track.createdAt), currentBodyWeight() ?? opts?.weightKg ?? null, packKg),
    intervals: track.intervals ?? null,
    laps: track.laps ?? [],
    ...(hr ? { avgHr: hr.avg, maxHr: hr.max } : {}),
  };
  const saved = await useTraining.getState().saveWorkout(workout);
  // El clima se agrega después, sin demorar: si hay internet, queda en la actividad.
  const start = done.segments.flat()[0];
  if (start) {
    void import('@/modules/training/weather').then(async ({ weatherAt }) => {
      const weather = await weatherAt(start[0], start[1]);
      const current = useTraining.getState().workouts.get(saved.id);
      if (weather && current) await useTraining.getState().saveWorkout({ ...current, weather });
    });
  }
  return { trackId: done.id, workoutId: workout.id };
}

export const useRecorder = create<RecorderState>((set, get) => ({
  ...IDLE,

  async start(name, opts) {
    if (get().status !== 'idle') return;
    const track = newEntity<Track>({
      name,
      desc: '',
      source: '',
      link: null,
      segments: [[]],
      waypoints: [],
      distanceM: 0,
      ascentM: 0,
      descentM: 0,
      minEle: null,
      maxEle: null,
      notes: '',
      recorded: true,
      recording: true,
      durationS: 0,
      ...(opts?.kind ? { activity: opts.kind, activityPackKg: opts.packKg ?? null, intervals: opts.intervals ?? null } : {}),
      // Conducir y entrenar son excluyentes: un recorrido en vehículo nunca es una sesión de Entrenamiento.
      ...(!opts?.kind && opts?.vehicle ? { vehicle: opts.vehicle } : {}),
      recKey: await newRecKey(),
    });
    prepareLocked(track.recKey!);
    set({ status: 'recording', track, elapsedMs: 0, since: Date.now(), error: null, warned: false, gapS: null, accuracy: null, lastFixAt: null, lastWorkoutId: null });
    await persist();
    startWatch();
  },

  async pause() {
    if (get().status !== 'recording') return;
    await stopWatch();
    const s = get();
    if (s.status !== 'recording') return;
    // Un corte que todavía no tiene el punto de después no se une con lo que se camine en pausa.
    const gaps = s.track ? dropOpenGap(s.track.gaps) : undefined;
    // Queda anotado que la pausa fue a propósito: al reabrir la app (nativa) no se reanuda sola.
    set({ status: 'paused', elapsedMs: s.elapsedMs + (s.since !== null ? Date.now() - s.since : 0), since: null, error: null, ...(s.track ? { track: { ...s.track, ...(gaps ? { gaps } : {}), recPaused: true } } : {}) });
    await persist();
  },

  resume() {
    const s = get();
    if (s.status !== 'paused' || !s.track) return;
    // Lo que se camine en pausa no se une con una recta: arranca un tramo nuevo.
    const segments = s.track.segments.at(-1)?.length ? [...s.track.segments, []] : s.track.segments;
    set({ status: 'recording', track: { ...s.track, segments, recPaused: false }, since: Date.now() });
    startWatch();
  },

  setActivity(kind, packKg) {
    const s = get();
    if (!s.track) return;
    const { activity: _a, activityPackKg: _p, ...rest } = s.track;
    set({ track: { ...rest, ...(kind ? { activity: kind, activityPackKg: packKg ?? s.track.activityPackKg ?? null } : {}) } });
    void persist();
  },

  lap() {
    const s = get();
    if (s.status !== 'recording' || !s.track) return;
    const mark = { elapsedS: elapsedS(s), distanceM: Math.round(s.track.distanceM) };
    set({ track: { ...s.track, laps: [...(s.track.laps ?? []), mark] } });
    void persist();
  },

  heart(bpm, atMs = Date.now()) {
    const s = get();
    if (s.status !== 'recording' || !s.track || s.track.vehicle) return;
    const next = appendSample(s.track.heart, atMs / 1000, bpm);
    if (next !== s.track.heart) set({ track: { ...s.track, heart: next } });
  },

  async pullHeart() {
    const extra = await nativeHeart.drain();
    const s = get();
    if (!extra.length || s.status === 'idle' || !s.track || s.track.vehicle) return;
    const heart = mergeHeart(s.track.heart, extra);
    if (heart !== s.track.heart) set({ track: { ...s.track, heart } });
  },

  async pullSteps() {
    const added = await nativeSteps.drain();
    const s = get();
    if (added <= 0 || s.status === 'idle' || !s.track || s.track.vehicle) return;
    set({ track: { ...s.track, ...addSteps(s.track, added, Math.round(Date.now() / 1000)) } });
  },

  async finish(name, opts) {
    if (!get().track) return null;
    await get().pullHeart();
    await get().pullSteps();
    await stopWatch();
    const s0 = get();
    if (!s0.track) return null;
    const nowS = Date.now() / 1000;
    const elapsed = elapsedS(s0);
    // Vehículo en el medio (pendiente 29): lo de después de bajarse queda como otra sesión, armada antes de recortar.
    const restFrom = opts?.restFromS ?? null;
    const restTrim = restFrom === null ? [] : (opts?.trim ?? []).filter((sp) => sp.from >= restFrom);
    const rest = restFrom === null ? null : restOf(s0.track, restFrom, restTrim);
    // Recortar los descansos elegidos: fuera los puntos de adentro y su tiempo de la duración.
    const trim = (opts?.trim ?? []).filter((sp) => restFrom === null || sp.from < restFrom);
    const s = trim.length ? { ...s0, track: { ...s0.track, segments: trimIdle(s0.track.segments, trim), ...(s0.track.heart ? { heart: trimHeart(s0.track.heart, trim) } : {}) } } : s0;
    const durationS = Math.max(0, elapsed - idleSeconds(trim));
    // Un final recortado (vehículo o final olvidado): fuera también los pasos, las vueltas y los cortes de después.
    const tailFrom = trim.filter((sp) => sp.tail).reduce<number | null>((m, sp) => (m === null ? sp.from : Math.min(m, sp.from)), null);
    const track =
      tailFrom === null
        ? s.track!
        : {
            ...s.track!,
            ...trimStepsAfter(s.track!, tailFrom),
            ...(s.track!.laps ? { laps: s.track!.laps.filter((l) => l.elapsedS <= durationS) } : {}),
            ...(s.track!.gaps ? { gaps: s.track!.gaps.filter((g) => g.from / 1000 <= tailFrom) } : {}),
          };
    const finalName = name?.trim() || track.name;
    set({ ...IDLE });
    void clearLocked();
    const first = await saveRecorded(track, durationS, finalName, opts);
    if (!first) await useTracks.getState().deleteTrack(track.id);
    // La segunda sesión: el tiempo desde que se bajó (sin contar sus descansos recortados), nunca más que lo grabado.
    const second = rest && restFrom !== null ? await saveRecorded(rest, Math.max(0, Math.min(elapsed, nowS - restFrom) - idleSeconds(restTrim)), `${finalName} (2)`, opts) : null;
    const workoutId = first?.workoutId ?? second?.workoutId ?? null;
    if (workoutId) set({ lastWorkoutId: workoutId });
    // El desnivel con la altura del suelo (si hay red y el servidor la tiene), del recorrido y de su actividad; sin esperar.
    void import('./elevationFix').then((m) => m.migrateElevation()).catch(() => undefined);
    return first?.trackId ?? second?.trackId ?? null;
  },
}));

// Al ir a segundo plano se guarda enseguida (el navegador puede cerrar la app sin avisar).
// Con la pantalla apagada el navegador no da posiciones: al volver se avisa cuánto no se grabó.
document.addEventListener('visibilitychange', () => {
  const recording = useRecorder.getState().status === 'recording';
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    if (recording) void persist();
    return;
  }
  // Lo que guardó el lado nativo del pulso (y los pasos) mientras la app no se veía.
  if (recording) void useRecorder.getState().pullHeart();
  if (recording) void useRecorder.getState().pullSteps();
  if (recording && !recordingLocation().background && hiddenAt !== null && Date.now() - hiddenAt >= GAP_NOTICE_MS) {
    const s = useRecorder.getState();
    const gapS = Math.round((Date.now() - hiddenAt) / 1000);
    // Un corte siempre se une con una recta, en el mismo tramo: suma su distancia (menos de lo que se caminó, pero no se descarta) y se
    // dibuja en otro color. Se anota desde dónde sale; el punto de llegada lo cierra el primer fix que llegue (ver `onPosition`).
    const gap = { from: hiddenAt, to: Date.now() };
    const last = s.track?.segments.at(-1)?.at(-1);
    useRecorder.setState({
      gapS,
      gapFrom: gap.from,
      gapTo: gap.to,
      gapJoined: true,
      ...(s.track ? { track: { ...s.track, gaps: openGap(s.track.gaps, gap, last) } } : {}),
    });
  }
  hiddenAt = null;
});

// Con la app bloqueada se sigue grabando: los puntos van cifrados con la clave
// de la grabación (lockedBuffer) y, al desbloquear, pasan al track.
useTracks.subscribe((s, prev) => {
  if (!s.loaded || prev.loaded) return;
  if (useRecorder.getState().status !== 'idle') {
    // Siguió andando: los puntos ya están en memoria.
    void persist().then(clearLocked);
    return;
  }
  const open = [...s.tracks.values()].find((t) => t.recording);
  if (open) void restore(open);
});

/**
 * La grabación que quedó abierta (la app se cerró) vuelve con lo grabado mientras estaba bloqueada o cerrada. En la app nativa, donde el servicio en
 * primer plano sigue grabando con la app cerrada, SE REANUDA SOLA (salvo que la persona la haya pausado a propósito: `recPaused`); en el navegador, que
 * no graba con la app cerrada, vuelve en pausa.
 */
async function restore(open: Track) {
  const locked = await readLocked(open.id, open.recKey);
  let segments = open.segments.length ? open.segments : [[]];
  for (const p of locked) segments = addPoint(segments, p);
  // App nativa: lo que se grabó con el servicio en primer plano y no llegó a la grabación (la app se cerró) queda en el registro nativo.
  const recovered: Fix[] = [];
  await recordingLocation().recover?.((f) => recovered.push(f));
  for (const f of recovered) {
    const point: TrackPoint = [f.lat, f.lon, f.altitude, Math.round(f.timestamp / 1000)];
    if (shouldAdd(segments.at(-1)?.at(-1), { lat: f.lat, lon: f.lon, accuracy: f.accuracy })) segments = addPoint(segments, point);
  }
  const recKey = open.recKey ?? (await newRecKey());
  prepareLocked(recKey);
  if (useRecorder.getState().status !== 'idle') return;
  if (recordingLocation().background && !open.recPaused) {
    // El rato que la app estuvo cerrada cuenta siempre (no se pausó): antes contaba solo si el servicio había mandado posiciones, y sin
    // señal GPS (adentro, 2026-12-03) el reloj volvía al minuto en que se cerró la app. El recorrido sigue en el mismo tramo.
    const now = Date.now();
    const closedMs = Math.max(0, now - Date.parse(open.updatedAt));
    useRecorder.setState({
      status: 'recording',
      track: { ...open, segments, ...trackStats(segments), recKey, recPaused: false },
      elapsedMs: (open.durationS ?? 0) * 1000 + closedMs,
      since: now,
      error: null,
      accuracy: null,
      lastFixAt: null,
    });
    await persist();
    await clearLocked();
    startWatch();
    await useRecorder.getState().pullHeart();
    return;
  }
  useRecorder.setState({
    status: 'paused',
    track: { ...open, segments, ...trackStats(segments), recKey },
    elapsedMs: (open.durationS ?? 0) * 1000,
    since: null,
    error: null,
  });
  await persist();
  await clearLocked();
}

/**
 * Pasos (APK de Android): el contador nativo arranca al grabar a pie (de cero si la grabación es nueva) y para al pausar o terminar, después
 * de pasar lo contado al recorrido. Con la app a la vista se juntan cada 30 s (para no perderlos si la app se cierra); la pantalla en vivo
 * los pide cada 1 s mientras está abierta (`useLiveSteps`), para que el número suba de a uno (con 15 s subía de a 20 o 30 juntos, prueba
 * del dueño del 2026-12-04). Con la pantalla apagada no se pide nada: al volver se juntan de una. En el modo «Conducir» no se cuentan.
 */
const STEPS_PULL_MS = 30_000;
let stepsTimer: ReturnType<typeof setInterval> | null = null;
useRecorder.subscribe((s, prev) => {
  if (s.status === prev.status || !nativeSteps.available) return;
  if (s.status === 'recording' && s.track && !s.track.vehicle) {
    // Nueva = sin pasos todavía y empezando desde «idle»; si se reanuda o vuelve tras cerrar la app, sigue sumando sin borrar lo pendiente.
    const fresh = prev.status === 'idle' && !s.track.steps && s.track.segments.flat().length === 0;
    void nativeSteps.start(fresh);
    stepsTimer ??= setInterval(() => {
      if (document.visibilityState === 'visible') void useRecorder.getState().pullSteps();
    }, STEPS_PULL_MS);
  } else if (prev.status === 'recording') {
    if (stepsTimer) clearInterval(stepsTimer);
    stepsTimer = null;
    // Al terminar ya los pasó `finish`; en pausa, se pasan antes de parar.
    void (s.status === 'paused' ? useRecorder.getState().pullSteps() : Promise.resolve()).then(() => nativeSteps.stop());
  }
});

/** Pantalla en vivo: mientras está abierta y se graba a pie, pide los pasos cada 1 s. */
export function useLiveSteps(active: boolean) {
  useEffect(() => {
    if (!active || !nativeSteps.available) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void useRecorder.getState().pullSteps();
    }, 1_000);
    return () => clearInterval(id);
  }, [active]);
}
