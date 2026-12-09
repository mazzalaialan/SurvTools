import { Capacitor, registerPlugin } from '@capacitor/core';
import { i18n } from '@/core/i18n/i18n';

/**
 * Balanza Xiaomi (punto 26), etapa 2: «guardar sola». El lado nativo (ScaleWatch.java) escucha la balanza recordada aunque la app esté
 * cerrada y junta las pesadas estables; acá se traen al abrir la ficha Peso (o al volver a la app con ella abierta) y se pasan al
 * historial cifrado, que el lado nativo no puede tocar.
 *
 * La balanza la puede usar cualquiera de la casa: una pesada lejos del último peso propio (más de {@link NEAR_KG} kg) no se guarda sola,
 * queda para que la persona diga si es suya.
 */

export interface ScaleWeighing {
  /** Clave que da el lado nativo (hora de la balanza + peso): la misma pesada repetida cae en la misma. */
  key: string;
  kg: number;
  impedance: number | null;
  /** Cuándo la escuchó el teléfono (ms). La hora de la balanza no sirve: suele estar sin poner (1970). */
  at: number;
}

interface WatchStatus {
  enabled: boolean;
  address: string | null;
  canScan: boolean;
  startError: number;
}

interface ScaleWatchPlugin {
  enable(o: { address: string; title: string; body: string; channel: string }): Promise<{ running: boolean }>;
  disable(): Promise<void>;
  status(): Promise<WatchStatus>;
  drain(o: { done?: string[] }): Promise<{ pending: Record<string, { kg: number; impedance?: number; at: number }> }>;
}

const plugin = () => registerPlugin<ScaleWatchPlugin>('ScaleWatch');

export const watchSupported = (): boolean => Capacitor.getPlatform() === 'android';

/** Hasta cuántos kg del último peso propio se guarda sola una pesada. */
export const NEAR_KG = 5;

/** Separa las pesadas que se guardan solas de las que hay que confirmar. Sin peso anterior, se guardan todas. */
export function sortWeighings(list: ScaleWeighing[], lastKg: number | null): { auto: ScaleWeighing[]; ask: ScaleWeighing[] } {
  const auto: ScaleWeighing[] = [];
  const ask: ScaleWeighing[] = [];
  let ref = lastKg;
  for (const w of [...list].sort((a, b) => a.at - b.at)) {
    if (ref === null || Math.abs(w.kg - ref) <= NEAR_KG) {
      auto.push(w);
      ref = w.kg;
    } else ask.push(w);
  }
  return { auto, ask };
}

export function toWeighings(pending: Record<string, { kg: number; impedance?: number; at: number }>): ScaleWeighing[] {
  return Object.entries(pending).map(([key, v]) => ({ key, kg: v.kg, impedance: v.impedance ?? null, at: v.at }));
}

/** Pesadas que juntó el lado nativo; con `done`, antes borra esas (ya guardadas o descartadas). */
export async function drainWeighings(done: string[] = []): Promise<ScaleWeighing[]> {
  if (!watchSupported()) return [];
  const { pending } = await plugin().drain({ done });
  return toWeighings(pending ?? {});
}

export async function watchStatus(): Promise<WatchStatus | null> {
  if (!watchSupported()) return null;
  return plugin().status();
}

/** Prende «guardar sola» con esta balanza (o la vuelve a pedir: el escaneo se corta al apagar el Bluetooth). */
export async function enableWatch(address: string): Promise<boolean> {
  const t = i18n.t.bind(i18n);
  const r = await plugin().enable({ address, title: t('scale.notifyTitle'), body: t('scale.notifyBody'), channel: t('scale.channel') });
  return r.running;
}

export async function disableWatch(): Promise<void> {
  if (watchSupported()) await plugin().disable();
}

/** Al abrir la app: si «guardar sola» está prendido, vuelve a pedir el escaneo (con los textos en el idioma de ahora). */
export async function resumeWatch(): Promise<void> {
  const s = await watchStatus();
  if (s?.enabled && s.address) await enableWatch(s.address);
}
