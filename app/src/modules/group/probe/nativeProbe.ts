import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Celular a celular, etapa 0 (prueba de campo de Nearby Connections, docs/investigaciones/celular-a-celular.md §6). El trabajo lo hace el lado
 * nativo (android/…/NearbyProbe.java y NearbyProbeService.java), que sigue con la app cerrada; la web solo lo maneja y lee el registro.
 * Solo en la APK de Android.
 */
export interface ProbePeer {
  name: string;
  connected: boolean;
  pending: boolean;
  /** Segundos conectado, o -1. */
  connectedFor: number;
  /** Segundos desde el último mensaje recibido, o -1. */
  lastRxAgo: number;
  /** Metros a ese teléfono según los dos GPS, o -1. */
  distance: number;
  /** Ida y vuelta del último ping, en ms, o -1. */
  rtt: number;
  quality: string;
}

export interface ProbeStatus {
  googlePlay: boolean;
  bluetooth: boolean;
  wifi: boolean;
  location: boolean;
  batteryExempt: boolean;
  permissions: boolean;
  running: boolean;
  discovering: boolean;
  name: string;
  discoverAlways: boolean;
  lowPower: boolean;
  wakeLock: boolean;
  model: string;
  android: number;
  peers: ProbePeer[];
  recent: string[];
}

export interface ProbeOptions {
  name: string;
  discoverAlways: boolean;
  lowPower: boolean;
  wakeLock: boolean;
}

export type SettingsTarget = 'battery' | 'bluetooth' | 'wifi' | 'location';

interface NearbyProbePlugin {
  status(): Promise<ProbeStatus>;
  requestAll(): Promise<{ granted?: boolean }>;
  start(o: ProbeOptions): Promise<void>;
  stop(): Promise<void>;
  readLog(): Promise<{ text: string }>;
  clearLog(): Promise<void>;
  openSettings(o: { which: SettingsTarget }): Promise<void>;
}

export const nearbyProbe: NearbyProbePlugin | null = Capacitor.getPlatform() === 'android' ? registerPlugin<NearbyProbePlugin>('NearbyProbe') : null;
