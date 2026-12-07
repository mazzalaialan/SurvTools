import { create } from 'zustand';
import type { Country } from '@/core/settings/settings';
import { downloadServerFile, forgetDataFile, hasDataFile, hasServer, loadDataFile, readStoredFile, storedDate } from '@/modules/emergency/dataFile';

/**
 * Calles y cruces de calles de OpenStreetMap para el buscador del mapa (pendiente 20, etapa a2), como descarga opcional del país y de a
 * una provincia o región (Buenos Aires sola pesa 13 MB). Los arma el servidor cada mes (tools/osm-index/streets.sh, update-maps.sh) y los
 * sirve en /api/data: no vienen con la app. `streets-<PAÍS>.json` es la lista (nombre y peso de cada provincia) y queda guardada para
 * mostrarla sin conexión; `streets-<ISO 3166-2>.json` es cada provincia. Formato en tools/osm-index/streets.mjs.
 */

// Todos los países (Brasil por estado, no por sector: un sector entero es demasiado grande). Si el servidor no tiene la lista, no aparece.
export const STREET_COUNTRIES: Country[] = ['AR', 'CL', 'UY', 'PY', 'BO', 'PE', 'BR'];
export const STREETS_CREDIT = '© colaboradores de OpenStreetMap (ODbL)';

export interface StreetRegionInfo {
  /** Código ISO 3166-2 (AR-B, CL-RM). */
  region: string;
  name: string;
  file: string;
  bytes: number;
}

export interface StreetIndex {
  country: string;
  osmDate: string;
  generatedAt: string;
  license: string;
  regions: StreetRegionInfo[];
}

/** Una provincia. Coordenadas enteras en cien milésimas de grado; índices a `names` y `places` (-1 sin localidad cerca). */
export interface StreetPack {
  country: string;
  region: string;
  regionName: string;
  generatedAt: string;
  osmDate?: string;
  places: string[];
  names: string[];
  /** [nombre, lat, lon, localidad, …], de a 4. */
  streets: number[];
  /** [nombre, nombre, lat, lon, localidad, …], de a 5. */
  crossings: number[];
}

export const streetIndexFile = (c: Country) => `streets-${c}.json`;
const isRegionFile = (f: string) => /^streets-[A-Z]{2}-[A-Z0-9]{1,3}\.json$/.test(f);

export type RegionState = 'ready' | 'outdated' | 'missing';

interface StreetsState {
  /** Lista de provincias de cada país; null si no se pudo leer (sin servidor y sin una copia guardada). */
  index: Partial<Record<Country, StreetIndex | null>>;
  /** Estado de cada archivo de provincia. */
  regions: Record<string, RegionState>;
  busy: string | null;
  check: () => Promise<void>;
  download: (file: string) => Promise<void>;
  /** Baja de a una las provincias que faltan o están viejas (botón «bajar todas», pedido del dueño del 2026-12-07). */
  downloadAll: (files: string[]) => Promise<void>;
  remove: (file: string) => Promise<void>;
}

/** La lista del país: la guardada (y se actualiza sola en segundo plano) o, con servidor y conexión, la del servidor. */
async function loadIndex(c: Country): Promise<StreetIndex | null> {
  const file = streetIndexFile(c);
  if (!(await hasDataFile(file).catch(() => false)) && (!hasServer() || !navigator.onLine)) return null;
  const d = await loadDataFile<StreetIndex>(file).catch(() => null);
  return d && Array.isArray(d.regions) ? d : null;
}

/** Evento de `window` cuando cambian las provincias bajadas (el buscador vuelve a leerlas). */
export const STREETS_UPDATED = 'vikarg:streets-updated';

export const useStreetStore = create<StreetsState>((set, get) => ({
  index: {},
  regions: {},
  busy: null,
  async check() {
    for (const c of STREET_COUNTRIES) {
      const idx = await loadIndex(c);
      const regions: Record<string, RegionState> = {};
      for (const r of idx?.regions ?? []) {
        const date = await storedDate(r.file).catch(() => null);
        regions[r.file] = date === null ? 'missing' : date < idx!.generatedAt ? 'outdated' : 'ready';
      }
      set((prev) => ({ index: { ...prev.index, [c]: idx }, regions: { ...prev.regions, ...regions } }));
    }
  },
  async download(file) {
    if (!isRegionFile(file)) return;
    set({ busy: file });
    try {
      await downloadServerFile(file);
    } finally {
      set({ busy: null });
      forgetStreetPack(file);
      await get().check();
    }
  },
  async downloadAll(files) {
    for (const file of files) {
      if (!isRegionFile(file)) continue;
      set({ busy: file });
      try {
        await downloadServerFile(file);
      } catch {
        // Una provincia que falla no corta las demás: queda sin bajar y se puede reintentar.
      } finally {
        forgetStreetPack(file);
      }
    }
    set({ busy: null });
    await get().check();
  },
  async remove(file) {
    if (!isRegionFile(file)) return;
    set({ busy: file });
    try {
      await forgetDataFile(file);
    } finally {
      set({ busy: null });
      forgetStreetPack(file);
      await get().check();
    }
  },
}));

// ---- Lectura para el buscador ----

const loaded = new Map<string, Promise<StreetPack | null>>();

/** Archivos de provincia guardados en el dispositivo, según las listas guardadas de cada país. */
export async function storedStreetFiles(): Promise<string[]> {
  const out: string[] = [];
  for (const c of STREET_COUNTRIES) {
    const idx = await readStoredFile<StreetIndex>(streetIndexFile(c)).catch(() => null);
    for (const r of idx?.regions ?? []) if (await hasDataFile(r.file).catch(() => false)) out.push(r.file);
  }
  return out;
}

/** Una provincia guardada, leída una sola vez (queda en memoria hasta que se baja de nuevo o se borra). */
export function loadStreetPack(file: string): Promise<StreetPack | null> {
  let p = loaded.get(file);
  if (!p) {
    p = readStoredFile<StreetPack>(file)
      .then((d) => (d && Array.isArray(d.names) && Array.isArray(d.streets) ? d : null))
      .catch(() => null);
    loaded.set(file, p);
  }
  return p;
}

export function forgetStreetPack(file: string): void {
  loaded.delete(file);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(STREETS_UPDATED));
}
