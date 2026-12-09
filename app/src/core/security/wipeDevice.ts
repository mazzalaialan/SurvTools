import { Capacitor, registerPlugin } from '@capacitor/core';
import { db } from '@/core/db/db';
import { listArchives } from './vaultArchive';
import { lockVault } from './vault';

/**
 * «Borrar todos mis datos de este teléfono» (Ajustes › Eliminar mi cuenta; pedido del dueño, 2026-12-09). Deja la app como recién
 * instalada: sin bóveda (datos cifrados, fotos, ficha de la pantalla de bloqueo, bóvedas guardadas aparte), sin ajustes ni estados
 * guardados en el almacenamiento local, sin mapas bajados (su lista estaba en la bóveda: dicen por dónde anda la persona) y sin lo que
 * guarda el lado nativo (pasos, casa, balanza). La cuenta del servidor la borra antes quien llama (AccountSection), si la hay.
 *
 * Opcional: conservar las descargas públicas y pesadas (paquetes por país, libros, fotos de especies y, en la APK, los modelos de voz),
 * y borrar la carpeta Documentos/VikArg del teléfono (copias automáticas y lo exportado a mano).
 *
 * En la APK sin conservar descargas es el borrado de Android («Borrar datos» de la app): no deja nada y cierra la app.
 */

export interface WipeOptions {
  /** Conservar paquetes por país, libros, fotos de especies y modelos de voz. */
  keepDownloads: boolean;
  /** Borrar también Documentos/VikArg (solo la APK). */
  documents: boolean;
}

interface AppDataPlugin {
  clearAll(): Promise<void>;
  clearPersonal(): Promise<void>;
}

const native = Capacitor.isNativePlatform();
const appData = Capacitor.getPlatform() === 'android' ? registerPlugin<AppDataPlugin>('AppData') : null;

/**
 * Cachés con descargas públicas que se pueden conservar (los mismos nombres que DATA_CACHE, BOOKS_CACHE, la lista de la biblioteca y
 * PHOTO_CACHE; wipeDevice.test.ts comprueba que coincidan). Los mapas (`vikarg-maps`) no: su lista vivía en la bóveda.
 */
export const DOWNLOAD_CACHES = ['vikarg-country', 'vikarg-library-books', 'vikarg-library', 'vikarg-photos'];

/** Qué cachés se borran: las de la app (`vikarg-…`), salvo las descargas si se conservan. La del service worker (la app misma) queda. */
export function cachesToDelete(names: string[], keepDownloads: boolean): string[] {
  return names.filter((n) => n.startsWith('vikarg-') && !(keepDownloads && DOWNLOAD_CACHES.includes(n)));
}

/** Bases del navegador que se borran: la de los datos, las bóvedas guardadas aparte y cualquier otra de la app. */
export function databasesToDelete(listed: string[], archives: string[]): string[] {
  return [...new Set([db.name, ...archives, ...listed.filter((n) => n.startsWith('vikarg-'))])];
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = () => resolve();
    // Una conexión abierta en otra pestaña la deja «bloqueada»: se borra cuando se cierre; no se espera.
    req.onblocked = () => resolve();
  });
}

async function deleteDocuments(): Promise<void> {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  await Filesystem.rmdir({ path: 'VikArg', directory: Directory.Documents, recursive: true }).catch(() => undefined);
}

async function cancelLocalNotifications(): Promise<void> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { notifications } = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map((n) => ({ id: n.id })) }).catch(() => undefined);
}

/** Borra todo y vuelve a cargar la app desde cero. No se puede deshacer. */
export async function wipeDevice(o: WipeOptions): Promise<void> {
  lockVault();
  if (native && o.documents) await deleteDocuments();
  // Lo más completo: Android borra todo lo de la app y la cierra (no vuelve de acá).
  if (appData && !o.keepDownloads) {
    await appData.clearAll();
    return;
  }
  if (native) await cancelLocalNotifications();
  if (appData) await appData.clearPersonal().catch(() => undefined);
  const archives = listArchives().map((a) => a.dbName);
  db.close();
  const listed = typeof indexedDB.databases === 'function' ? (await indexedDB.databases().catch(() => [])).map((d) => d.name ?? '') : [];
  await Promise.all(databasesToDelete(listed, archives).map(deleteDatabase));
  if ('caches' in globalThis) await Promise.all(cachesToDelete(await caches.keys(), o.keepDownloads).map((n) => caches.delete(n)));
  localStorage.clear();
  sessionStorage.clear();
  location.replace(`${location.pathname}${location.search}#/`);
  location.reload();
}
