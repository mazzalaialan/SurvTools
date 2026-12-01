import { useEffect } from 'react';
import { i18n } from '@/core/i18n/i18n';
import type { FarmHerd, FarmPen, Location, Waypoint } from '@/core/model/types';
import { readNotificationState, updateNotificationState } from '@/core/notifications/state';
import { useSettings } from '@/core/settings/settings';
import { placeWaypointOf } from '@/modules/inventory/domain/locations';
import { useInventory } from '@/modules/inventory/store';
import { useWaypoints } from '@/modules/waypoints/store';
import { useHerds } from './herd';
import { useGarden } from '@/modules/garden/store';

/**
 * Avisos de la granja con la app cerrada, desde el servidor propio (si hay uno registrado en Notificaciones): por cada corral con lugar
 * (waypoint propio o el de su ubicación del Inventario), las coordenadas redondeadas a ~1 km, el nombre del corral y, por especie que
 * tiene, solo el nombre y sus límites de calor, frío e ITH. Nada más de los animales sale del dispositivo (ni cantidades ni producción).
 */

export interface FarmLimit {
  name: string;
  threshold: number;
}
export interface FarmServerBody {
  places: { id: string; label: string | null; lat: number; lon: number; heat: FarmLimit[]; cold: FarmLimit[]; ith: FarmLimit[] }[];
}
interface Stress {
  heat?: { value: number };
  cold?: { value: number };
}

/** ITH de confort de la vaca lechera (INTA/UNL); para carne es 76. Se usa el de lechera: el aviso es para cuidarlas antes. */
export const COW_ITH = 72;
const coarse = (x: number) => Math.round(x * 100) / 100;

export function farmServerBody(
  pens: Map<string, FarmPen>,
  herds: Map<string, FarmHerd>,
  locations: Map<string, Location>,
  waypoints: Map<string, Waypoint>,
  stress: Record<string, Stress>,
  nameOf: (speciesId: string) => string,
): FarmServerBody {
  const places: FarmServerBody['places'] = [];
  for (const pen of pens.values()) {
    const wid = placeWaypointOf(pen, locations);
    const w = wid ? waypoints.get(wid) : undefined;
    if (!w) continue;
    const species = [...new Set([...herds.values()].filter((h) => h.penId === pen.id && h.count > 0).map((h) => h.speciesId))];
    const heat: FarmLimit[] = [];
    const cold: FarmLimit[] = [];
    const ith: FarmLimit[] = [];
    for (const s of species) {
      const st = stress[s];
      const name = nameOf(s).slice(0, 80);
      if (st?.heat) heat.push({ name, threshold: st.heat.value });
      if (st?.cold) cold.push({ name, threshold: st.cold.value });
      if (s === 'vaca') ith.push({ name, threshold: COW_ITH });
    }
    if (heat.length || cold.length || ith.length) places.push({ id: pen.id, label: pen.name.slice(0, 300) || null, lat: coarse(w.lat), lon: coarse(w.lon), heat, cold, ith });
  }
  return { places: places.slice(0, 20) };
}

/** Manda los corrales al servidor. Sin servidor registrado, o sin la granja cargada, no hace nada. */
export async function syncFarm(): Promise<void> {
  const { push } = await readNotificationState();
  if (!push || !navigator.onLine) return;
  // Los sistemas de hidroponía con lugar van por el mismo aviso de calor y frío (garden/hydro/reminders.ts). Como el envío reemplaza todo,
  // hacen falta los corrales cargados: si hay sistemas y la granja no se cargó todavía, se carga.
  const garden = useGarden.getState();
  const hasHydro = garden.loaded && [...garden.beds.values()].some((b) => b.kind === 'hydro' && b.waypointId && !b.deletedAt);
  if (!useHerds.getState().loaded && hasHydro) await useHerds.getState().load();
  const farm = useHerds.getState();
  if (!farm.loaded) return;
  // Los límites y los nombres vienen con los datos de Granja: se cargan solo acá (no van en el paquete principal de la app).
  const [{ farmPlan }, { speciesName }] = await Promise.all([import('./plan'), import('./FarmToolsPages')]);
  const body = farmServerBody(farm.pens, farm.herds, useInventory.getState().locations, useWaypoints.getState().waypoints, farmPlan.stress ?? {}, (id) => speciesName(id, i18n.language));
  if (hasHydro) {
    const [{ hydroFarmPlaces }, hydro] = await Promise.all([import('@/modules/garden/hydro/reminders'), import('@/modules/garden/hydro/hydro-AR.json')]);
    const extra = hydroFarmPlaces(garden.beds.values(), useWaypoints.getState().waypoints, hydro.default as unknown as import('@/modules/garden/hydro/hydroData').HydroData, i18n.t('hydro.push.water') as string);
    // El servidor acepta hasta 20 lugares: primero los corrales.
    body.places = [...body.places, ...extra].slice(0, 20);
  }
  const res = await fetch(`${push.serverUrl}/api/devices/${push.deviceId}/farm`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${push.token}` },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (res?.status === 401) await updateNotificationState({ push: null });
}

/** Se monta una vez en la app desbloqueada (junto a la de la huerta): sincroniza cuando cambian los corrales o los animales. */
export function useFarmServerSync() {
  const pens = useHerds((s) => s.pens);
  const herds = useHerds((s) => s.herds);
  const loaded = useHerds((s) => s.loaded);
  const waypoints = useWaypoints((s) => s.waypoints);
  const locations = useInventory((s) => s.locations);
  const notificationsEnabled = useSettings((s) => s.settings.notificationsEnabled);
  const language = useSettings((s) => s.settings.language);
  // Los sistemas de hidroponía también van por acá (calor y helada del agua).
  const beds = useGarden((s) => s.beds);
  useEffect(() => {
    const timer = setTimeout(() => void syncFarm(), 2000);
    return () => clearTimeout(timer);
  }, [pens, herds, loaded, waypoints, locations, notificationsEnabled, language, beds]);
}
