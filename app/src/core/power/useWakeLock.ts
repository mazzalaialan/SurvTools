import { useEffect } from 'react';
import { registerPlugin } from '@capacitor/core';
import { isNativePlatform } from '@/core/platform';

const SystemColor = registerPlugin<{ setKeepAwake(o: { enabled: boolean }): Promise<void> }>('SystemColor');

// En la APK, cuántas pantallas piden ahora mismo que no se apague (puede haber varias a la vez, como grabar y manejar).
let nativeHolders = 0;

function holdNative(on: boolean): void {
  nativeHolders += on ? 1 : -1;
  if (on ? nativeHolders === 1 : nativeHolders === 0) void SystemColor.setKeepAwake({ enabled: on }).catch(() => undefined);
}

/** Que la pantalla no se apague mientras `enabled` (si el navegador lo permite). */
export function useWakeLock(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    // En la APK, navigator.wakeLock no alcanzaba (la pantalla del Motorola se apagaba igual, 2026-12-16): se usa la ventana nativa.
    if (isNativePlatform()) {
      holdNative(true);
      return () => holdNative(false);
    }
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const request = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (active) lock = l;
          else void l.release();
        },
        () => undefined,
      );
    };
    request();
    // El navegador la suelta al ir a segundo plano: se pide de nuevo al volver.
    document.addEventListener('visibilitychange', request);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [enabled]);
}
