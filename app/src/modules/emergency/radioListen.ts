import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Escuchar la radio desde la app. Hay dos caminos, porque una app común no puede sintonizar el chip FM del teléfono (análisis en
 * docs/investigaciones/radio-fm.md):
 *
 * - **La radio del teléfono** (sin red): en la APK de Android se busca la app de radio FM del fabricante y se la abre (PhoneRadioPlugin.java).
 *   Ninguna de esas apps recibe la frecuencia desde otra app, así que se sintoniza a mano.
 * - **Por internet** (solo con red): la transmisión oficial de cada emisora de Radio Nacional (Argentina).
 */

interface PhoneRadioPlugin {
  find(): Promise<{ package?: string; label?: string }>;
  open(o: { package: string }): Promise<void>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<PhoneRadioPlugin>('PhoneRadio') : null;

export interface PhoneRadioApp {
  package: string;
  label: string;
}

/**
 * La app de radio del teléfono, si hay. `undefined`: no se puede saber, porque es la web o el iPhone y no se muestra nada. `null`: es la APK
 * y no hay ninguna, así que se explica por qué no aparece el botón.
 */
export async function findPhoneRadio(): Promise<PhoneRadioApp | null | undefined> {
  if (!plugin) return undefined;
  const r = await plugin.find().catch(() => ({}) as { package?: string; label?: string });
  return r.package ? { package: r.package, label: r.label || r.package } : null;
}

export function openPhoneRadio(app: PhoneRadioApp): Promise<boolean> {
  return plugin ? plugin.open({ package: app.package }).then(() => true, () => false) : Promise.resolve(false);
}

/**
 * Transmisión por internet de cada emisora de Radio Nacional, por su señal distintiva. Las URLs salen del reproductor oficial de cada
 * emisora (https://www.radionacional.com.ar/reproductor/reproductor_lraN_n.php). Se consultaron el 2026-12-03 y tres daban 404 ese día
 * (LRA 4, LRA 12 y LRA 19): se dejan igual, porque el error se muestra al tocar. El sitio no declara una licencia ni «derechos reservados»,
 * así que se usa con crédito visible (CLAUDE.md, política de datos). La mayoría siguen el patrón sc_radN; las excepciones vienen anotadas.
 * LRA 343 (Neuquén) no tiene reproductor propio.
 */
const STREAM_BASE = 'https://sa.mp3.icecast.magma.edge-access.net/sc_rad';
const STREAM_ID: Record<string, number> = {
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 53, 54, 55, 57, 58, 59].map((n) => [`LRA ${n}`, n])),
  'LRA 25': 72, // Tartagal
  'LRA 42': 31, // Gualeguaychú
  'LRA 51': 102, // Jáchal
  'LRA 52': 103, // Chos Malal
  'LRA 56': 34, // Perito Moreno
};

/** URL de la transmisión por internet de una emisora de Radio Nacional (solo Argentina), o null si no tiene. */
export function streamUrl(country: string, call: string): string | null {
  if (country !== 'AR') return null;
  const id = STREAM_ID[call];
  return id === undefined ? null : `${STREAM_BASE}${id}`;
}

/** La emisora con FM más cercana, para decir qué sintonizar en la radio del teléfono (la lista viene ordenada por distancia). */
export function nearestFm<T extends { fm: number | null }>(stations: T[]): (T & { fm: number }) | null {
  return (stations.find((s) => s.fm !== null) as (T & { fm: number }) | undefined) ?? null;
}
