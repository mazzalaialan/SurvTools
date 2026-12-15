import { useEffect } from 'react';
import { create } from 'zustand';
import type { Country } from '@/core/settings/settings';
import { downloadServerBinary, forgetDataFile, hasDataFile, hasServer, loadDataFile, readStoredBinary, REFRESH_EVERY_MS, storedBinaryDate, refreshDataFile } from '@/modules/emergency/dataFile';
import { isRouteGraph, parseRouteGraph, type RouteGraph } from './graph';

/**
 * Paquete «Rutas en auto» (punto 24, etapa 3): el grafo de calles de cada zona como descarga opcional del país, igual que las calles y
 * cruces (maps/streets.ts). Lo arma el servidor cada 3 a 6 meses (tools/route-graph/routes.sh, update-maps.sh) y lo sirve en /api/data:
 * no viene con la app. `routes-<PAÍS>.json` es la lista (nombre, peso y fecha de cada zona) y queda guardada para mostrarla sin conexión;
 * `routes-<PAÍS>-<ZONA>.bin` es cada zona, binaria (formato en tools/route-graph/build.mjs), guardada con la fecha de la lista.
 */

export const ROUTE_COUNTRIES: Country[] = ['AR'];
export const ROUTES_CREDIT = '© colaboradores de OpenStreetMap (ODbL)';

export interface RouteZoneInfo {
  region: string;
  name: string;
  file: string;
  bytes: number;
}

export interface RouteIndex {
  country: string;
  osmDate: string;
  generatedAt: string;
  license: string;
  regions: RouteZoneInfo[];
}

export const routeIndexFile = (c: Country) => `routes-${c}.json`;
const isZoneFile = (f: string) => /^routes-[A-Z]{2}-[A-Z0-9]{1,8}\.bin$/.test(f);

export type ZoneState = 'ready' | 'outdated' | 'missing';

interface RoutesState {
  index: Partial<Record<Country, RouteIndex | null>>;
  regions: Record<string, ZoneState>;
  busy: string | null;
  /** Mira las zonas guardadas; con `online` (por defecto) renueva antes la lista del servidor. */
  check: (online?: boolean) => Promise<void>;
  download: (file: string) => Promise<void>;
  downloadAll: (files: string[]) => Promise<void>;
  remove: (file: string) => Promise<void>;
}

async function loadIndex(c: Country, online = true): Promise<RouteIndex | null> {
  const file = routeIndexFile(c);
  if (!(await hasDataFile(file).catch(() => false)) && (!hasServer() || !navigator.onLine)) return null;
  // Con conexión, primero se renueva la lista guardada si el servidor tiene una más nueva (zonas nuevas, como las 25 de la 0.174.0).
  if (online) await refreshDataFile(file).catch(() => false);
  const d = await loadDataFile<RouteIndex>(file).catch(() => null);
  return d && Array.isArray(d.regions) ? d : null;
}

/** Fecha de la lista del país de una zona (con la que se guarda el binario). */
function dateFor(index: RoutesState['index'], file: string): string {
  return Object.values(index).find((i) => i?.regions.some((r) => r.file === file))?.generatedAt ?? '';
}

export const useRouteStore = create<RoutesState>((set, get) => ({
  index: {},
  regions: {},
  busy: null,
  async check(online = true) {
    for (const c of ROUTE_COUNTRIES) {
      const idx = await loadIndex(c, online);
      const regions: Record<string, ZoneState> = {};
      for (const r of idx?.regions ?? []) {
        const date = await storedBinaryDate(r.file).catch(() => null);
        regions[r.file] = date === null ? 'missing' : date < idx!.generatedAt ? 'outdated' : 'ready';
      }
      set((prev) => ({ index: { ...prev.index, [c]: idx }, regions: { ...prev.regions, ...regions } }));
    }
  },
  async download(file) {
    await get().downloadAll([file]);
  },
  async downloadAll(files) {
    const valid = files.filter(isZoneFile);
    if (!valid.length) return;
    for (const file of valid) {
      set({ busy: file });
      try {
        await downloadServerBinary(file, dateFor(get().index, file), isRouteGraph);
      } catch {
        // Una zona que falla no corta las demás: queda sin bajar y se puede reintentar.
      } finally {
        loaded.delete(file);
      }
    }
    set({ busy: null });
    await get().check();
  },
  async remove(file) {
    if (!isZoneFile(file)) return;
    set({ busy: file });
    try {
      await forgetDataFile(file);
    } finally {
      loaded.delete(file);
      set({ busy: null });
      await get().check();
    }
  },
}));

const ROUTES_REFRESHED = 'vikarg.routes.refreshedAt';

/**
 * Renueva la lista de zonas y vuelve a bajar las zonas guardadas que cambiaron, como mucho cada 12 horas (pedido del dueño, 2026-12-15:
 * antes solo a mano desde País). La llama `updateStored`, solo con Wi-Fi: una zona pesa hasta ~35 MB. Devuelve cuántas bajó.
 */
export async function updateRouteZones(): Promise<number> {
  try {
    if (Date.now() - Number(localStorage.getItem(ROUTES_REFRESHED) ?? 0) < REFRESH_EVERY_MS) return 0;
    localStorage.setItem(ROUTES_REFRESHED, String(Date.now()));
  } catch {
    /* sin almacenamiento: se revisa igual */
  }
  const st = useRouteStore.getState();
  await st.check();
  const old = Object.entries(useRouteStore.getState().regions).filter(([, z]) => z === 'outdated').map(([f]) => f);
  if (old.length) await st.downloadAll(old);
  return old.length;
}

/** Hay alguna zona de «Rutas en auto» bajada (aunque haya una más nueva): se puede ofrecer «Ir en auto». Mira las zonas la primera vez. */
export function useHasRouteZone(): boolean {
  const regions = useRouteStore((s) => s.regions);
  const empty = Object.keys(regions).length === 0;
  useEffect(() => {
    if (empty) void useRouteStore.getState().check();
  }, [empty]);
  return Object.values(regions).some((z) => z !== 'missing');
}

/** `?auto=` con esto: el mapa abre «En auto» sin destino, para elegirlo. */
export const CAR_PICK = 'elegir';
/** El mapa con «En auto» esperando el destino. */
export const carPickUrl = `/orientation/maps?auto=${CAR_PICK}`;

/** El mapa con la herramienta «En auto» y ese destino (`?auto=lat,lon&nombre=…`). */
export const carRouteUrl = (lat: number, lon: number, name: string) =>
  `/orientation/maps?auto=${lat.toFixed(6)},${lon.toFixed(6)}&nombre=${encodeURIComponent(name.trim().slice(0, 80))}`;

const loaded = new Map<string, Promise<RouteGraph | null>>();

/** El grafo de una zona guardada, leído una sola vez (queda en memoria hasta que se baja de nuevo o se borra). */
export function loadRouteGraph(file: string): Promise<RouteGraph | null> {
  let p = loaded.get(file);
  if (!p) {
    p = readStoredBinary(file)
      .then((b) => (b ? parseRouteGraph(b) : null))
      .catch(() => null);
    loaded.set(file, p);
  }
  return p;
}
