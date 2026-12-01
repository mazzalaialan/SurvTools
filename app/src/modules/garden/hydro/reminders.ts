/**
 * Recordatorios de hidroponía con la app cerrada (pedido del dueño, 2026-12-01), por los mismos caminos del servidor que ya existen, sin
 * cambiar su base de datos:
 *
 * - **Medir y cambiar la solución:** van como tareas de la huerta (`garden_tasks`, aviso a la hora elegida, una vez cada una). Se mandan las
 *   fechas que tocan según la última anotación; al anotar, cambian.
 * - **Calor y helada del agua:** cada sistema con lugar va como un «corral» más del aviso de la Granja (`farm_places`: calor si la máxima de
 *   mañana llega al límite del agua; helada si la mínima llega a 0 °C, solo al aire libre). Su id empieza con `hydro:` y el aviso abre el
 *   sistema (sw.ts).
 */
import type { GardenBed, IsoDay, Waypoint } from '@/core/model/types';
import { lastOf } from './hydro';
import type { HydroData } from './hydroData';

const addDays = (d: IsoDay, n: number): IsoDay => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10) as IsoDay;
const coarse = (x: number) => Math.round(x * 100) / 100;
export const HYDRO_PLACE_PREFIX = 'hydro:';

const hydroBeds = (beds: Iterable<GardenBed>) => [...beds].filter((b) => b.kind === 'hydro' && b.hydro && !b.deletedAt);

/** Las tareas de medir y de cambiar la solución de cada sistema, con su fecha (la próxima que toca). */
export function hydroTasks(beds: Iterable<GardenBed>, data: HydroData, t: (key: string, opts?: Record<string, unknown>) => string): { id: string; text: string; date: string }[] {
  const out: { id: string; text: string; date: string }[] = [];
  for (const b of hydroBeds(beds)) {
    const info = data.systems.find((s) => s.id === b.hydro!.system);
    if (!info) continue;
    const since = b.createdAt.slice(0, 10) as IsoDay;
    const log = b.hydro!.log;
    const measure = addDays(lastOf(log, ['measure', 'change'])?.on ?? since, info.measureEveryDays);
    const change = addDays(lastOf(log, ['change'])?.on ?? since, info.changeEveryDays);
    out.push({ id: `hydro-${b.id}-measure-${measure}`, text: t('hydro.push.measure', { name: b.name }).slice(0, 200), date: measure });
    out.push({ id: `hydro-${b.id}-change-${change}`, text: t('hydro.push.change', { name: b.name }).slice(0, 200), date: change });
  }
  return out;
}

/** Los sistemas con lugar, como lugares del aviso de calor y frío de la Granja (mismo formato que sus corrales). */
export function hydroFarmPlaces(
  beds: Iterable<GardenBed>,
  waypoints: Map<string, Waypoint>,
  data: HydroData,
  waterName: string,
): { id: string; label: string | null; lat: number; lon: number; heat: { name: string; threshold: number }[]; cold: { name: string; threshold: number }[]; ith: { name: string; threshold: number }[] }[] {
  const hi = data.waterTempC.danger[1];
  const out = [];
  for (const b of hydroBeds(beds)) {
    const w = b.waypointId ? waypoints.get(b.waypointId) : undefined;
    if (!w) continue;
    const heat = hi !== null ? [{ name: waterName, threshold: hi }] : [];
    // Bajo techo o en invernadero no se avisa la helada (como en la huerta).
    const cold = b.greenhouse ? [] : [{ name: waterName, threshold: 0 }];
    if (!heat.length && !cold.length) continue;
    out.push({ id: `${HYDRO_PLACE_PREFIX}${b.id}`, label: b.name.slice(0, 300) || null, lat: coarse(w.lat), lon: coarse(w.lon), heat, cold, ith: [] });
  }
  return out;
}
