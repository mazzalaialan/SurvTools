import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Health Connect (android/…/HealthLinkPlugin.java, Android 14 o más nuevo): lo que un reloj dejó guardado, para sumarlo a una salida.
 * Con el Redmi Watch 5 Lite, Mi Fitness escribe el pulso (uno por segundo) y la ruta del GPS del reloj solo de los entrenamientos iniciados
 * en el reloj, con horas de atraso: sirve después de la salida, no en vivo (para eso, la banda de pecho). Todo queda en el teléfono.
 * Solo en la APK de Android; en la web y en iPhone `available` es false.
 */

export type HcPermission = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';

export interface HcStatus {
  available: boolean;
  permissions?: { exercise: HcPermission; heartRate: HcPermission; routes: HcPermission; sleep?: HcPermission; steps?: HcPermission; background?: HcPermission };
}

export interface HcSession {
  id: string;
  /** Paquete de la app que lo escribió (Mi Fitness: com.xiaomi.wearable). */
  origin: string;
  /** Tipo de ejercicio de Health Connect (android.health.connect.datatypes.ExerciseSessionType: 53 caminata, 33 correr, 21 senderismo, 4 bicicleta…). */
  type: number;
  title: string | null;
  start: number;
  end: number;
  hasRoute: boolean;
}

/** Una noche (o siesta) de sueño: etapas aplanadas `[inicio ms, fin ms, tipo, …]` (tipos en sleep.ts). */
export interface HcSleep {
  id: string;
  origin: string;
  start: number;
  end: number;
  stages: number[];
}

/** Punto de ruta: [ms, lat, lon, altura en m | null, precisión horizontal en m | null]. */
export type HcRoutePoint = [number, number, number, number | null, number | null];

interface HealthLinkPlugin {
  status(): Promise<HcStatus>;
  requestAccess(o?: { only?: 'sleep' | 'steps' }): Promise<HcStatus>;
  openSettings(): Promise<void>;
  readSessions(o: { from: number; to: number }): Promise<{ sessions: HcSession[] }>;
  readHeartRate(o: { from: number; to: number }): Promise<{ samples: number[] }>;
  readRoute(o: { id: string; start: number; end: number }): Promise<{ points: HcRoutePoint[]; declined?: boolean }>;
  readSleep(o: { from: number; to: number }): Promise<{ nights: HcSleep[] }>;
  readStepsByHour(o: { from: number; to: number }): Promise<{ buckets: number[] }>;
  readStepsByDay(o: { days: number }): Promise<{ days: Record<string, number> }>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<HealthLinkPlugin>('HealthLink') : null;

export const healthConnect = {
  /** Que haya plugin no quiere decir que haya Health Connect: eso lo dice `status().available`. */
  native: plugin !== null,
  status: async (): Promise<HcStatus> => (plugin ? plugin.status().catch(() => ({ available: false })) : { available: false }),
  requestAccess: async (): Promise<HcStatus> => (plugin ? plugin.requestAccess() : { available: false }),
  /** Solo el permiso del sueño (ficha Sueño). */
  requestSleep: async (): Promise<HcStatus> => (plugin ? plugin.requestAccess({ only: 'sleep' }) : { available: false }),
  /** Los pasos y leerlos con la app cerrada (resumen del día). */
  requestSteps: async (): Promise<HcStatus> => (plugin ? plugin.requestAccess({ only: 'steps' }) : { available: false }),
  sleep: async (from: number, to: number): Promise<HcSleep[]> => (plugin ? (await plugin.readSleep({ from, to })).nights : []),
  /** Pasos por hora entre from y to, aplanados `[inicio ms, pasos, …]` (solo horas con datos). Pide el permiso de pasos. */
  stepsByHour: async (from: number, to: number): Promise<number[]> => (plugin ? (await plugin.readStepsByHour({ from, to })).buckets : []),
  /** Pasos de cada día de los últimos `days` (hoy incluido), `{"AAAA-MM-DD": pasos}`. Pide el permiso de pasos. */
  stepsByDay: async (days: number): Promise<Record<string, number>> => (plugin ? (await plugin.readStepsByDay({ days })).days : {}),
  openSettings: async (): Promise<void> => plugin?.openSettings(),
  sessions: async (from: number, to: number): Promise<HcSession[]> => (plugin ? (await plugin.readSessions({ from, to })).sessions : []),
  /** Pulso aplanado `[ms, lpm, …]`, el mismo formato que la banda (nativeLog.ts). */
  heartRate: async (from: number, to: number): Promise<number[]> => (plugin ? (await plugin.readHeartRate({ from, to })).samples : []),
  /** Puede mostrar el cartel del sistema para aceptar la ruta; `points` vacío si no se aceptó o no hay. */
  route: async (s: Pick<HcSession, 'id' | 'start' | 'end'>): Promise<{ points: HcRoutePoint[]; declined: boolean }> => {
    if (!plugin) return { points: [], declined: false };
    const r = await plugin.readRoute({ id: s.id, start: s.start, end: s.end });
    return { points: r.points, declined: r.declined === true };
  },
};

/**
 * El entrenamiento del reloj que corresponde a una salida [start, end] (ms): el que más se cruza, si cubre al menos la mitad de la
 * salida (así una caminata de 10 minutos dentro de una salida de 5 horas no se toma como la salida, y sí un reloj iniciado tarde o un
 * entrenamiento largo que contiene a la salida). null si no hay.
 */
export function matchSession(sessions: HcSession[], start: number, end: number): HcSession | null {
  let best: HcSession | null = null;
  let bestOverlap = 0;
  for (const s of sessions) {
    const overlap = Math.min(end, s.end) - Math.max(start, s.start);
    if (overlap <= 0 || overlap < (end - start) / 2) continue;
    if (overlap > bestOverlap) {
      best = s;
      bestOverlap = overlap;
    }
  }
  return best;
}
