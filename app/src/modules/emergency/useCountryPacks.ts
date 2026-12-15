import { useEffect } from 'react';
import { create } from 'zustand';
import { COUNTRIES, useSettings, type BrSector, type Country } from '@/core/settings/settings';
import { downloadCountryPack } from './country';
import { deleteCountryPack, deleteFaunaPack, deleteFishPack, deletePlantsPack, deleteSector, downloadFaunaPack, downloadFishPack, downloadPlantsPack, downloadSector } from './countryDelete';
import { countryPackState, faunaPackState, fishPackState, plantsPackState, sectorPackState, type PackState } from './countryDownload';
import { BR_SECTOR_IDS } from './sectors';

export interface Pack {
  state: PackState;
  bytes: number;
}

/** Un paquete o sector de Brasil: además de lo que falta bajar (`bytes`), cuánto pesa entero (lo que se baja o se libera al borrarlo). */
export interface SectorPack extends Pack {
  total: number;
}

/**
 * Lo que ocupa en el dispositivo un paquete bajado (al día o viejo); uno sin bajar, nada (aunque ya estén sus archivos compartidos, que
 * trajo otro país: restarlos del total contaba de más).
 * shortcut: los archivos que comparten dos países bajados (parques de Chile y Argentina) se cuentan en los dos; si se nota, sumar por archivo.
 */
export const storedBytes = (p: SectorPack): number => (p.state === 'missing' ? 0 : p.total);

interface PacksState {
  packs: Partial<Record<Country, SectorPack>>;
  /** Paquete de pesca de cada país que lo tiene (descarga aparte). */
  fish: Partial<Record<Country, SectorPack>>;
  busyFish: Country | null;
  downloadFish: (c: Country) => Promise<void>;
  removeFish: (c: Country) => Promise<void>;
  /** Paquete de fauna de cada país que lo tiene (descarga aparte, como pesca). */
  fauna: Partial<Record<Country, SectorPack>>;
  busyFauna: Country | null;
  downloadFauna: (c: Country) => Promise<void>;
  removeFauna: (c: Country) => Promise<void>;
  /** Paquete de plantas silvestres de cada país que lo tiene (descarga aparte, con una hoja). */
  plants: Partial<Record<Country, SectorPack>>;
  busyPlants: Country | null;
  downloadPlants: (c: Country) => Promise<void>;
  removePlants: (c: Country) => Promise<void>;
  sectors: Partial<Record<BrSector, SectorPack>>;
  busy: Country | null;
  busySector: BrSector | null;
  check: (force?: boolean) => Promise<void>;
  download: (c: Country) => Promise<void>;
  downloadSector: (id: BrSector) => Promise<void>;
  remove: (c: Country) => Promise<void>;
  removeSector: (id: BrSector) => Promise<void>;
}

/** Un solo estado para todos los que lo muestran (el selector de Ajustes y el mapa de países): si uno baja un país, el otro se entera. */
export const useCountryPackStore = create<PacksState>((set, get) => ({
  packs: {},
  fish: {},
  busyFish: null,
  fauna: {},
  busyFauna: null,
  plants: {},
  busyPlants: null,
  sectors: {},
  busy: null,
  busySector: null,
  async check(force = false) {
    for (const c of COUNTRIES) {
      // Brasil se baja por sectores: sin ninguno elegido no hay nada bajado.
      const p = c === 'BR' && useSettings.getState().settings.brSectors.length === 0 ? { state: 'missing' as PackState, bytes: 0, total: 0 } : await countryPackState(c, force).catch(() => null);
      if (p) set((prev) => ({ packs: { ...prev.packs, [c]: { state: p.state, bytes: p.bytes, total: p.total } } }));
    }
    for (const c of COUNTRIES) {
      const f = await fishPackState(c, force).catch(() => null);
      if (f) set((prev) => ({ fish: { ...prev.fish, [c]: f } }));
      const a = await faunaPackState(c, force).catch(() => null);
      if (a) set((prev) => ({ fauna: { ...prev.fauna, [c]: a } }));
      const pl = await plantsPackState(c, force).catch(() => null);
      if (pl) set((prev) => ({ plants: { ...prev.plants, [c]: pl } }));
    }
    for (const id of BR_SECTOR_IDS) {
      const p = await sectorPackState(id, force).catch(() => null);
      if (p) set((prev) => ({ sectors: { ...prev.sectors, [id]: { state: p.state, bytes: p.bytes, total: p.total } } }));
    }
  },
  async download(c) {
    set({ busy: c });
    try {
      await downloadCountryPack(c);
    } finally {
      set({ busy: null });
      void get().check(true);
    }
  },
  async downloadFish(c) {
    set({ busyFish: c });
    try {
      await downloadFishPack(c);
    } finally {
      set({ busyFish: null });
      void get().check(true);
    }
  },
  async removeFish(c) {
    set({ busyFish: c });
    try {
      await deleteFishPack(c);
    } finally {
      set({ busyFish: null });
      void get().check(true);
    }
  },
  async downloadFauna(c) {
    set({ busyFauna: c });
    try {
      await downloadFaunaPack(c);
    } finally {
      set({ busyFauna: null });
      void get().check(true);
    }
  },
  async removeFauna(c) {
    set({ busyFauna: c });
    try {
      await deleteFaunaPack(c);
    } finally {
      set({ busyFauna: null });
      void get().check(true);
    }
  },
  async downloadPlants(c) {
    set({ busyPlants: c });
    try {
      await downloadPlantsPack(c);
    } finally {
      set({ busyPlants: null });
      void get().check(true);
    }
  },
  async removePlants(c) {
    set({ busyPlants: c });
    try {
      await deletePlantsPack(c);
    } finally {
      set({ busyPlants: null });
      void get().check(true);
    }
  },
  async downloadSector(id) {
    set({ busySector: id });
    try {
      await downloadSector(id);
    } finally {
      set({ busySector: null });
      void get().check(true);
    }
  },
  async remove(c) {
    set({ busy: c });
    try {
      await deleteCountryPack(c);
    } finally {
      set({ busy: null });
      void get().check(true);
    }
  },
  async removeSector(id) {
    set({ busySector: id });
    try {
      await deleteSector(id);
    } finally {
      set({ busySector: null });
      void get().check(true);
    }
  },
}));

/**
 * Estado del paquete de datos sin conexión de cada país (al día, hay una versión nueva o falta) y de cada sector de Brasil, y la descarga y el
 * borrado de uno. Se revisa al abrir y cuando vuelve la conexión.
 */
export function useCountryPacks() {
  const store = useCountryPackStore();
  const { check } = store;
  useEffect(() => {
    void check();
    const again = () => void check(true);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [check]);
  return store;
}
