import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Lado nativo del pulso (android/…/HeartLogPlugin.java): guarda las lecturas de la banda mientras se graba, también con la app cerrada,
 * porque al cerrarla se destruye la parte web y lo que llega por Bluetooth se pierde. Solo en la APK de Android; en la web no hace nada.
 */
interface HeartLogPlugin {
  start(o: { deviceId: string }): Promise<void>;
  stop(): Promise<void>;
  drain(): Promise<{ samples: number[]; running: boolean }>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<HeartLogPlugin>('HeartLog') : null;

export const nativeHeart = {
  available: plugin !== null,
  start: (deviceId: string) => plugin?.start({ deviceId }).catch(() => undefined) ?? Promise.resolve(),
  stop: () => plugin?.stop().catch(() => undefined) ?? Promise.resolve(),
  /** Las muestras guardadas desde la última vez (`[ms, lpm, …]`), y las borra. */
  drain: async (): Promise<number[]> => (plugin ? ((await plugin.drain().catch(() => null))?.samples ?? []) : []),
};
