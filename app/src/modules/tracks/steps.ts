import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Pasos al grabar un recorrido (pedido del dueño, 2026-12-04). Los cuenta el contador de pasos por hardware del teléfono desde el lado
 * nativo (android/…/StepLogPlugin.java), que sigue con la pantalla apagada y la app cerrada. Solo en la APK de Android: el navegador no
 * tiene podómetro (contar con el acelerómetro solo anda con la pantalla prendida) y el iPhone queda para cuando haya app.
 * No se cuentan en el modo «Conducir».
 */
interface StepLogPlugin {
  status(): Promise<{ available: boolean; permission: string; running: boolean }>;
  requestPermission(): Promise<{ granted: boolean }>;
  start(o: { reset: boolean }): Promise<void>;
  stop(): Promise<void>;
  drain(): Promise<{ steps: number; running: boolean }>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<StepLogPlugin>('StepLog') : null;

export const nativeSteps = {
  available: plugin !== null,
  /**
   * Empieza a contar (con `reset`, desde cero: grabación nueva). Si el teléfono tiene sensor y todavía no se pidió el permiso, lo pide;
   * devuelve si quedó contando.
   */
  async start(reset: boolean): Promise<boolean> {
    if (!plugin) return false;
    try {
      const st = await plugin.status();
      if (!st.available) return false;
      if (st.permission !== 'granted') {
        if (st.permission === 'denied') return false;
        const r = await plugin.requestPermission();
        if (!r.granted) return false;
      }
      await plugin.start({ reset });
      return true;
    } catch {
      return false;
    }
  },
  /** Pide el permiso de «Actividad física» si falta (resumen del día: respaldo con el contador del teléfono). Devuelve si quedó dado. */
  async requestPermission(): Promise<boolean> {
    if (!plugin) return false;
    try {
      const st = await plugin.status();
      if (!st.available) return false;
      if (st.permission === 'granted') return true;
      if (st.permission === 'denied') return false;
      return (await plugin.requestPermission()).granted;
    } catch {
      return false;
    }
  },
  stop: () => plugin?.stop().catch(() => undefined) ?? Promise.resolve(),
  /** Los pasos nuevos desde el último pedido. */
  drain: async (): Promise<number> => (plugin ? ((await plugin.drain().catch(() => null))?.steps ?? 0) : 0),
};

/** Cada cuánto, como mucho, se guarda una muestra de pasos acumulados. */
export const SAMPLE_EVERY_S = 30;

/** Suma pasos nuevos al recorrido y, si pasó el tiempo, una muestra [hora, acumulado]. */
export function addSteps(prev: { steps?: number; stepSamples?: number[] }, added: number, atS: number): { steps: number; stepSamples: number[] } {
  const steps = (prev.steps ?? 0) + Math.max(0, Math.round(added));
  const samples = prev.stepSamples ?? [];
  const lastT = samples.length >= 2 ? samples[samples.length - 2]! : null;
  const stepSamples = lastT === null || atS - lastT >= SAMPLE_EVERY_S ? [...samples, atS, steps] : samples;
  return { steps, stepSamples };
}

/**
 * Cadencia de ahora (pasos por minuto): con las muestras de los últimos 2 minutos (al menos 30 s entre la primera y la última). Null si
 * no hay datos recientes (por ejemplo, parado hace rato o recién empezado).
 */
export function cadenceNow(samples: number[] | undefined, nowS: number): number | null {
  if (!samples || samples.length < 4) return null;
  const lastT = samples[samples.length - 2]!;
  const lastSteps = samples[samples.length - 1]!;
  if (nowS - lastT > 90) return null;
  for (let i = 0; i < samples.length - 2; i += 2) {
    const t = samples[i]!;
    if (lastT - t <= 120 && lastT - t >= 30) return Math.round(((lastSteps - samples[i + 1]!) / (lastT - t)) * 60);
  }
  return null;
}

/** Resumen de los pasos de un recorrido terminado: total, cadencia media (sobre el tiempo grabado) y largo medio del paso. */
export function stepSummary(t: { steps?: number; durationS?: number; distanceM: number }): { steps: number; cadence: number | null; strideM: number | null } | null {
  if (!t.steps) return null;
  const minutes = (t.durationS ?? 0) / 60;
  return {
    steps: t.steps,
    cadence: minutes >= 1 ? Math.round(t.steps / minutes) : null,
    // Con pocos pasos el largo sale muy errado (el GPS suma ruido): se muestra desde 100 pasos.
    strideM: t.steps >= 100 && t.distanceM > 0 ? Math.round((t.distanceM / t.steps) * 100) / 100 : null,
  };
}

/**
 * Pasos de lo que queda al recortar el final desde `cutS` (vehículo o final olvidado). Las muestras se guardan al llegar pasos y cada una
 * acumula lo de los últimos 30 s, así que se conserva hasta la primera muestra después del corte (lo caminado justo antes del corte llega en
 * esa): se pierde a lo sumo algún paso de más. Sin muestras después del corte, no cambia nada.
 */
export function trimStepsAfter(prev: { steps?: number; stepSamples?: number[] }, cutS: number): { steps?: number; stepSamples?: number[] } {
  const samples = prev.stepSamples;
  if (!samples?.length) return {};
  let i = 0;
  while (i < samples.length && samples[i]! <= cutS) i += 2;
  if (i >= samples.length) return {};
  return { steps: samples[i + 1]!, stepSamples: samples.slice(0, i + 2) };
}

/** Pasos desde `fromS`: los de después, sin los acumulados antes (ver steps.ts: cada muestra es [hora, acumulado]). */
export function stepsFrom(prev: { steps?: number; stepSamples?: number[] }, fromS: number): { steps?: number; stepSamples?: number[] } {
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
