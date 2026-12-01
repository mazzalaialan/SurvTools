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

// ------------------------------------------------------------- asistente «armá tu sistema»

export interface WizardAnswers {
  areaM2: number;
  /** Va adentro de casa (balcón cerrado, cocina, galpón). */
  indoor: boolean;
  /** Hay electricidad confiable para una bomba o un aireador. */
  power: boolean;
  budget: 'bajo' | 'medio' | 'alto';
  skill: 'facil' | 'media' | 'dificil';
  /** Quiere criar peces (acuaponía). */
  fish: boolean;
}

export interface WizardSystem {
  id: string;
  needsPower: boolean;
  minAreaM2: number;
  cost: 'bajo' | 'medio' | 'alto';
  skill: 'facil' | 'media' | 'dificil';
  indoor: boolean;
}

export type WizardReason = 'pricier' | 'harder' | 'aqua' | 'noPowerNeeded';
const LEVEL = { bajo: 0, medio: 1, alto: 2, facil: 0, media: 1, dificil: 2 } as const;

/**
 * Qué sistemas convienen, del mejor al peor, con el porqué. Se descartan los que necesitan luz sin electricidad, los que no entran en el
 * espacio, los que no van adentro si se pidió adentro y la acuaponía si no se quieren peces. Lo más caro o más difícil de lo pedido resta
 * puntos (no se descarta: puede valer la pena igual); no depender de la luz suma (aguanta un corte).
 */
export function rankSystems<T extends WizardSystem>(systems: T[], a: WizardAnswers): { system: T; score: number; reasons: WizardReason[] }[] {
  const out: { system: T; score: number; reasons: WizardReason[] }[] = [];
  for (const s of systems) {
    const aqua = s.id.startsWith('acuaponia');
    if (s.needsPower && !a.power) continue;
    if (s.minAreaM2 > a.areaM2) continue;
    if (a.indoor && !s.indoor) continue;
    if (aqua && !a.fish) continue;
    const reasons: WizardReason[] = [];
    let score = 10;
    if (LEVEL[s.cost] > LEVEL[a.budget]) {
      score -= 3 * (LEVEL[s.cost] - LEVEL[a.budget]);
      reasons.push('pricier');
    }
    if (LEVEL[s.skill] > LEVEL[a.skill]) {
      score -= 3 * (LEVEL[s.skill] - LEVEL[a.skill]);
      reasons.push('harder');
    }
    if (!s.needsPower) {
      score += 2;
      reasons.push('noPowerNeeded');
    }
    if (aqua) {
      score += 3;
      reasons.push('aqua');
    }
    out.push({ system: s, score, reasons });
  }
  return out.sort((x, y) => y.score - x.score);
}

// ------------------------------------------------------------- siembra escalonada

const addDays = (d: IsoDay, n: number): IsoDay => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10) as IsoDay;

/**
 * Siembra escalonada para tener cosecha continua: sembrar `batch` macetines cada `everyDays`. Con el cultivo tardando hasta
 * `daysToHarvest` días, a la vez hay `ceil(daysToHarvest / everyDays) + 1` tandas ocupando lugar. Devuelve las próximas fechas, los
 * macetines que hacen falta y si entran en los libres.
 */
export function staggeredPlan(o: { today: IsoDay; daysToHarvest: number; everyDays: number; batch: number; free: number; count?: number }): {
  dates: IsoDay[];
  slotsNeeded: number;
  fits: boolean;
} {
  const every = Math.max(1, Math.round(o.everyDays));
  const batches = Math.ceil(Math.max(1, o.daysToHarvest) / every) + 1;
  const slotsNeeded = batches * Math.max(1, o.batch);
  const dates = Array.from({ length: o.count ?? 6 }, (_, i) => addDays(o.today, i * every));
  return { dates, slotsNeeded, fits: slotsNeeded <= o.free };
}

// ------------------------------------------------------------- peces: alimento

/**
 * Alimento por día para los peces: el porcentaje del peso según la temperatura del agua (0 = no alimentar) y, como control, la regla de la
 * FAO de gramos por m² de cama de cultivo. Sin temperatura, se usa la banda más prudente (la de menos alimento).
 */
export function feedPerDay(
  o: { fishCount: number; avgWeightG: number; waterC: number | null; growAreaM2: number },
  bands: { tempC: Range; percentBodyWeight: number; timesPerDay: number }[],
  feedPerM2: Range,
): { grams: number; timesPerDay: number; byArea: Range; band: number | null } {
  const biomass = Math.max(0, o.fishCount) * Math.max(0, o.avgWeightG);
  const w = o.waterC;
  let band: number | null = null;
  if (w !== null && Number.isFinite(w)) {
    const i = bands.findIndex((b) => (b.tempC[0] === null || w >= b.tempC[0]) && (b.tempC[1] === null || w < b.tempC[1]));
    band = i >= 0 ? i : null;
  }
  const pick = band !== null ? bands[band] : [...bands].sort((a, b) => a.percentBodyWeight - b.percentBodyWeight)[0];
  const grams = pick ? Math.round((biomass * pick.percentBodyWeight) / 100) : 0;
  const area = Math.max(0, o.growAreaM2);
  const byArea: Range = [feedPerM2[0] !== null ? Math.round(feedPerM2[0] * area) : null, feedPerM2[1] !== null ? Math.round(feedPerM2[1] * area) : null];
  return { grams, timesPerDay: pick?.timesPerDay ?? 0, byArea, band };
}

// ------------------------------------------------------------- el agua y el pronóstico

/**
 * Aviso del agua por el pronóstico de los próximos 3 días: calor (la máxima del aire llega al límite de calor del agua: un tanque al sol
 * se calienta) o helada (al aire libre, mínimas de 0 °C o menos). Es una estimación: el agua tarda en seguir al aire. Devuelve el primer
 * día de cada riesgo.
 */
export function waterWeatherRisk(
  days: { date: IsoDay; min: number; max?: number | null }[],
  today: IsoDay,
  danger: Range,
  greenhouse: boolean,
): { heat: { date: IsoDay; max: number } | null; frost: { date: IsoDay; min: number } | null } {
  const next = days.filter((d) => d.date >= today).slice(0, 3);
  const hi = danger[1];
  const heatDay = hi === null ? undefined : next.find((d) => typeof d.max === 'number' && d.max >= hi);
  const frostDay = greenhouse ? undefined : next.find((d) => d.min <= 0);
  return {
    heat: heatDay ? { date: heatDay.date, max: heatDay.max as number } : null,
    frost: frostDay ? { date: frostDay.date, min: frostDay.min } : null,
  };
}

// ------------------------------------------------------------- acuaponía: ciclado

/**
 * En qué paso del ciclado está el sistema, según la última medición de amoníaco, nitritos y nitratos: 0 = arrancando (hay amoníaco, no
 * nitritos), 1 = aparecen los nitritos, 2 = listo (amoníaco y nitritos en cero o casi, y hay nitratos). null sin mediciones.
 */
export function cycleStage(log: HydroLogEntry[]): 0 | 1 | 2 | null {
  const last = [...log].filter((e) => e.ammonia != null || e.nitrite != null || e.nitrate != null).sort((a, b) => b.on.localeCompare(a.on))[0];
  if (!last) return null;
  const nh3 = last.ammonia ?? 0;
  const no2 = last.nitrite ?? 0;
  const no3 = last.nitrate ?? 0;
  if (nh3 <= 0.5 && no2 <= 0.5 && no3 > 0) return 2;
  if (no2 > 0.5) return 1;
  return 0;
}
