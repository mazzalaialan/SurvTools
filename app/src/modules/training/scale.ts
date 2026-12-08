import { Capacitor } from '@capacitor/core';

/**
 * Balanza Xiaomi Mi Body Composition Scale 2 (XMTZC05HM) por Bluetooth (pedido del dueño, 2026-12-08), etapa 1: con la ficha Peso abierta,
 * la app escucha el anuncio BLE que la balanza manda al pesar (sin emparejar ni conectarse: no molesta a Zepp Life). Zepp Life y Mi Fitness
 * no pasan el peso a Health Connect, por eso se lee directo.
 *
 * Formato del anuncio (Service Data con el UUID 0x181B, 13 bytes; especificación pública de ESPHome `xiaomi_miscale`, sin copiar código):
 * byte 0 unidad (0x02 kg, 0x03 lb), byte 1 banderas (bit 1 trae impedancia, bit 5 peso estable, bit 7 se bajó de la balanza), bytes 2-3 año
 * (LE), 4 mes, 5 día, 6 hora, 7 minuto, 8 segundo, 9-10 impedancia (LE) y 11-12 peso (LE; ×0,01 y, en kg, ÷2).
 */

export const SCALE_SERVICE = '0000181b-0000-1000-8000-00805f9b34fb';

export interface ScaleReading {
  kg: number;
  /** La balanza dice que el peso ya no cambia. */
  stable: boolean;
  /** La persona se bajó (la balanza repite la última pesada un rato). */
  removed: boolean;
  /** Ohm, si la midió (con los pies descalzos); null si no. */
  impedance: number | null;
  /** Hora que manda la balanza (la suya, puede estar corrida); null si no tiene sentido. */
  at: string | null;
}

const LB = 0.45359237;

/** Lee un anuncio de 13 bytes; null si no es de la balanza o no se entiende. */
export function parseScale(b: Uint8Array): ScaleReading | null {
  if (b.length !== 13) return null;
  const unit = b[0]!;
  const flags = b[1]!;
  const raw = b[11]! | (b[12]! << 8);
  let kg: number;
  if (unit === 0x02) kg = (raw * 0.01) / 2;
  else if (unit === 0x03) kg = raw * 0.01 * LB;
  else return null;
  if (!(kg > 0) || kg > 250) return null;
  const imp = b[9]! | (b[10]! << 8);
  const year = b[2]! | (b[3]! << 8);
  const two = (n: number) => String(n).padStart(2, '0');
  const at = year >= 2000 && year < 2100 && b[4]! >= 1 && b[4]! <= 12 && b[5]! >= 1 && b[5]! <= 31 ? `${year}-${two(b[4]!)}-${two(b[5]!)}T${two(b[6]!)}:${two(b[7]!)}:${two(b[8]!)}` : null;
  return {
    kg: Math.round(kg * 100) / 100,
    stable: (flags & 0x20) !== 0,
    removed: (flags & 0x80) !== 0,
    // 0 o desde 3000 es «sin medir» (calzado, o todavía midiendo).
    impedance: (flags & 0x02) !== 0 && imp > 0 && imp < 3000 ? imp : null,
    at,
  };
}

export const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

/** Solo la APK: el navegador no deja escuchar anuncios Bluetooth sin elegir un dispositivo. */
export const scaleSupported = (): boolean => Capacitor.isNativePlatform();

export type ScaleError = 'unsupported' | 'denied' | 'disabled' | 'failed';

/**
 * Empieza a escuchar; cada anuncio de la balanza llega a `onReading` (con los bytes, para verificar el formato). Devuelve cómo parar.
 * Escucha todos los anuncios y se queda con los que traen el servicio 0x181B (con filtro por servicio, algunos teléfonos no los entregan).
 */
export async function listenScale(onReading: (r: ScaleReading, raw: Uint8Array, device: string) => void): Promise<() => Promise<void>> {
  const { BleClient, ScanMode } = await import('@capacitor-community/bluetooth-le');
  // Sin androidNeverForLocation: con esa marca Android filtra algunos anuncios de balizas (y la balanza es eso).
  await BleClient.initialize();
  if (!(await BleClient.isEnabled())) throw Object.assign(new Error('disabled'), { code: 'disabled' });
  await BleClient.requestLEScan({ allowDuplicates: true, scanMode: ScanMode.SCAN_MODE_LOW_LATENCY }, (res) => {
    const data = res.serviceData?.[SCALE_SERVICE];
    if (!data) return;
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const r = parseScale(bytes);
    if (r) onReading(r, bytes, res.device.deviceId);
  });
  return () => BleClient.stopLEScan().catch(() => undefined);
}
