/**
 * Hidroponía y acuaponía (pedido del dueño, 2026-11-30): la lógica que no depende de los datos de la investigación. Un sistema es un
 * cantero de tipo `hydro` (`GardenBed.hydro`); sus lugares son macetines numerados torre por torre, nivel por nivel (de arriba hacia
 * abajo) y macetín por macetín. Las fichas de sistemas, los rangos de pH y EC por cultivo y las fórmulas de solución vienen de
 * `hydro-AR.json` (ver `hydroData.ts`).
 */
import type { GardenBed, HydroLogEntry, HydroSetup, IsoDay, Planting } from '@/core/model/types';

/** Total de lugares (macetines) del sistema. */
export const slotCount = (h: Pick<HydroSetup, 'towers' | 'levels' | 'slotsPerLevel'>): number =>
  Math.max(0, Math.floor(h.towers)) * Math.max(0, Math.floor(h.levels)) * Math.max(0, Math.floor(h.slotsPerLevel));

/** Dónde queda un macetín: torre, nivel (0 = el de arriba) y posición en el nivel. */
export function slotPosition(h: Pick<HydroSetup, 'levels' | 'slotsPerLevel'>, slot: number): { tower: number; level: number; pos: number } {
  const perTower = h.levels * h.slotsPerLevel;
  const tower = Math.floor(slot / perTower);
  const inTower = slot % perTower;
  return { tower, level: Math.floor(inTower / h.slotsPerLevel), pos: inTower % h.slotsPerLevel };
}

export const slotIndex = (h: Pick<HydroSetup, 'levels' | 'slotsPerLevel'>, tower: number, level: number, pos: number): number =>
  (tower * h.levels + level) * h.slotsPerLevel + pos;

/** Qué siembra ocupa cada macetín (las terminadas no ocupan). */
export function slotOwners(bed: GardenBed, plantings: Iterable<Planting>): Map<number, Planting> {
  const out = new Map<number, Planting>();
  for (const p of plantings) {
    if (p.bedId !== bed.id || p.deletedAt || p.status === 'done') continue;
    for (const c of p.cells) out.set(c, p);
  }
  return out;
}

/** Los macetines libres, en orden. */
export function freeSlots(bed: GardenBed, plantings: Iterable<Planting>): number[] {
  if (!bed.hydro) return [];
  const used = slotOwners(bed, plantings);
  return Array.from({ length: slotCount(bed.hydro) }, (_, i) => i).filter((i) => !used.has(i));
}

/** Un rango [mín, máx]; cualquiera de los dos puede faltar. */
export type Range = [number | null, number | null];

export type ReadingState = 'ok' | 'low' | 'high' | 'unknown';

export function rangeState(value: number | null | undefined, range: Range | null | undefined): ReadingState {
  if (value === null || value === undefined || !Number.isFinite(value) || !range) return 'unknown';
  const [lo, hi] = range;
  if (lo !== null && value < lo) return 'low';
  if (hi !== null && value > hi) return 'high';
  return 'ok';
}

/**
 * El rango que sirve para todo lo plantado a la vez: el cruce de los rangos de cada cultivo (comparten la misma solución). Si no se
 * cruzan (por ejemplo, un cultivo pide EC baja y otro alta), `conflict` y el rango del primero.
 */
export function sharedRange(ranges: Range[]): { range: Range | null; conflict: boolean } {
  const list = ranges.filter((r) => r[0] !== null || r[1] !== null);
  if (!list.length) return { range: null, conflict: false };
  const lo = Math.max(...list.map((r) => r[0] ?? -Infinity));
  const hi = Math.min(...list.map((r) => r[1] ?? Infinity));
  const range: Range = [Number.isFinite(lo) ? lo : null, Number.isFinite(hi) ? hi : null];
  if (range[0] !== null && range[1] !== null && range[0] > range[1]) return { range: list[0]!, conflict: true };
  return { range, conflict: false };
}

const days = (from: IsoDay, to: IsoDay) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** La última anotación de alguno de estos tipos. */
export function lastOf(log: HydroLogEntry[], kinds: HydroLogEntry['kind'][]): HydroLogEntry | null {
  return [...log].filter((e) => kinds.includes(e.kind)).sort((a, b) => b.on.localeCompare(a.on))[0] ?? null;
}

/**
 * Qué toca hacer hoy: medir (cada `measureEveryDays`) y cambiar toda la solución (cada `changeEveryDays`). Sin anotaciones, se cuenta
 * desde que se armó el sistema (`since`). Devuelve los días de atraso (0 = toca hoy) o null si todavía no toca.
 */
export function dueActions(
  log: HydroLogEntry[],
  today: IsoDay,
  since: IsoDay,
  every: { measureEveryDays: number; changeEveryDays: number },
): { measure: number | null; change: number | null } {
  const lastMeasure = lastOf(log, ['measure', 'change'])?.on ?? since;
  const lastChange = lastOf(log, ['change'])?.on ?? since;
  const m = days(lastMeasure, today) - every.measureEveryDays;
  const c = days(lastChange, today) - every.changeEveryDays;
  return { measure: m >= 0 ? m : null, change: c >= 0 ? c : null };
}

/** Cuánto de cada concentrado poner para un volumen, a partir de la dosis por litro (ml o g por litro de agua). */
export function doseFor(liters: number, perLiter: number): number {
  if (!Number.isFinite(liters) || liters <= 0 || !Number.isFinite(perLiter)) return 0;
  return Math.round(liters * perLiter * 10) / 10;
}
