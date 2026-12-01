import type { GardenBed, IsoDay, Planting, SoilKind } from '@/core/model/types';
import { cropCalendar, type Zone } from './calendar';
import { CELL_CM, CROP_BY_ID, CROPS, type Crop, type RootDepth, OTHER_CROP_ID } from './crops';

/** Lógica de la huerta sin pantalla (ARQUITECTURA §10.1). */

export const DAY_MS = 86_400_000;

export function addDays(day: IsoDay, n: number): IsoDay {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: IsoDay, to: IsoDay): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

const month = (day: IsoDay) => Number(day.slice(5, 7));

// ---------------------------------------------------------------- grilla

export function gridSize(bed: Pick<GardenBed, 'widthCm' | 'lengthCm'>): { cols: number; rows: number } {
  return { cols: Math.max(1, Math.round(bed.widthCm / CELL_CM)), rows: Math.max(1, Math.round(bed.lengthCm / CELL_CM)) };
}

/** Qué siembra ocupa cada cuadro del cantero (solo las que siguen en la tierra). */
export function cellOwners(bed: GardenBed, plantings: Iterable<Planting>): Map<number, Planting> {
  const out = new Map<number, Planting>();
  for (const p of plantings) {
    if (p.bedId !== bed.id || p.status === 'done' || p.deletedAt) continue;
    for (const c of p.cells) out.set(c, p);
  }
  return out;
}

/**
 * Cuántas plantas entran en tantos cuadros, por superficie real: un cuadro mide 30 × 30 cm y
 * cada planta ocupa distancia × distancia (tomate a 40 cm = 6,25 plantas por m², no una por cuadro).
 */
export function plantsFor(crop: Crop, cells: number): number {
  if (cells <= 0) return 0;
  return Math.max(1, Math.floor((cells * CELL_CM * CELL_CM) / (crop.spacingCm * crop.spacingCm)));
}

// ---------------------------------------------------------------- tareas

export type TaskKind = 'transplant' | 'harvest' | 'finish';

export interface GardenTask {
  /** `${plantingId}:${kind}` */
  id: string;
  kind: TaskKind;
  planting: Planting;
  crop: Crop;
  /** Desde cuándo corresponde. */
  date: IsoDay;
}

/** Cuándo empieza la cosecha de una siembra. */
export function harvestStart(p: Planting, crop: Crop): IsoDay {
  const from = p.method === 'nursery' ? (p.transplantedOn ?? addDays(p.sownOn, crop.nurseryDays?.[0] ?? 30)) : p.sownOn;
  return addDays(from, crop.daysToHarvest[0]);
}

/** Hasta cuándo se cosecha, aproximadamente. */
export function harvestEnd(p: Planting, crop: Crop): IsoDay {
  const span = crop.daysToHarvest[1] - crop.daysToHarvest[0] + Math.round(crop.harvestMonths * 30);
  // Una perenne rinde unos años (la frutilla se renueva a los 3); sin dato, se la deja de por vida.
  return addDays(harvestStart(p, crop), crop.perennial ? 365 * (crop.productiveYears ?? 50) : span);
}

/** La próxima tarea de cada siembra activa. */
export function plantingTasks(plantings: Iterable<Planting>): GardenTask[] {
  const out: GardenTask[] = [];
  for (const p of plantings) {
    const crop = CROP_BY_ID.get(p.cropId);
    // «Otra planta»: no se sabe cuándo se cosecha ni cuánto dura: sin tareas.
    if (!crop || p.status === 'done' || p.deletedAt || p.cropId === OTHER_CROP_ID) continue;
    const base = { planting: p, crop };
    if (p.status === 'nursery') {
      out.push({ ...base, id: `${p.id}:transplant`, kind: 'transplant', date: addDays(p.sownOn, crop.nurseryDays?.[0] ?? 30) });
    } else if (p.status === 'growing') {
      out.push({ ...base, id: `${p.id}:harvest`, kind: 'harvest', date: harvestStart(p, crop) });
    } else if (!crop.perennial) {
      out.push({ ...base, id: `${p.id}:finish`, kind: 'finish', date: harvestEnd(p, crop) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Las que ya corresponden (hoy o antes). */
export function dueTasks(plantings: Iterable<Planting>, today: IsoDay): GardenTask[] {
  return plantingTasks(plantings).filter((t) => t.date <= today);
}

// ---------------------------------------------------------- recomendaciones

export interface BedRecommendation {
  crop: Crop;
  /** Qué se puede hacer ahora: sembrar directo, trasplantar o hacer el almácigo. */
  action: 'sow' | 'transplant' | 'nursery';
  /** Este mes (0) o el que viene (1). */
  when: 0 | 1;
  score: number;
  /** Se lleva bien con lo que ya hay en el cantero. */
  friends: Crop[];
  /** Se lleva mal con lo que ya hay. */
  foes: Crop[];
  /** Su familia ya ocupó este cantero en el último año. */
  sameFamilyRecently: boolean;
  /** Fue precedido por un grupo que le conviene (rotación). */
  goodRotation: boolean;
}

export interface RecommendOptions {
  zone: Zone;
  today: IsoDay;
  /** "MM-DD": los sensibles al aire libre no se recomiendan antes de esta fecha. */
  lastFrost: string | null;
}

/** Antes de la última helada de primavera (entre julio y esa fecha). */
export function beforeLastFrost(today: IsoDay, lastFrost: string | null): boolean {
  if (!lastFrost) return false;
  const md = today.slice(5);
  return md >= '07-01' && md < lastFrost;
}

/**
 * Qué conviene poner en un cantero ahora o el mes que viene, según la zona,
 * el sol, la helada, lo que ya tiene plantado (asociaciones) y lo que tuvo
 * antes (rotación). Lo mejor primero.
 */
export function recommendForBed(bed: GardenBed, plantings: Planting[], opts: RecommendOptions): BedRecommendation[] {
  const here = plantings.filter((p) => p.bedId === bed.id && !p.deletedAt);
  const current = here.filter((p) => p.status !== 'done').map((p) => CROP_BY_ID.get(p.cropId)).filter((c): c is Crop => !!c);
  const yearAgo = addDays(opts.today, -365);
  const recent = here
    .filter((p) => p.status === 'done' && (p.endedOn ?? p.sownOn) >= yearAgo)
    .map((p) => CROP_BY_ID.get(p.cropId))
    .filter((c): c is Crop => !!c);
  const thisMonth = month(opts.today);
  // Lo sensible al frío no se recomienda antes de la última helada: ni ahora ni para el mes que viene (se mide a mitad de ese mes).
  const frostWaitAt = (when: 0 | 1) => {
    if (bed.greenhouse) return false;
    if (when === 0) return beforeLastFrost(opts.today, opts.lastFrost);
    const nextMonth = (thisMonth % 12) + 1;
    return beforeLastFrost(`${opts.today.slice(0, 4)}-${String(nextMonth).padStart(2, '0')}-15`, opts.lastFrost);
  };

  const out: BedRecommendation[] = [];
  for (const crop of CROPS) {
    const cal = cropCalendar(opts.zone, crop.id);
    if (!cal) continue;
    if (bed.kind === 'pot' && !crop.container) continue;
    if (bed.sunHours < 6 && !crop.shade) continue;
    // En la zona va bajo cubierta: solo en invernadero.
    if (cal.cover && !bed.greenhouse) continue;
    let pick: Pick<BedRecommendation, 'action' | 'when'> | null = null;
    for (const when of [0, 1] as const) {
      const m = ((thisMonth - 1 + when) % 12) + 1;
      const tender = crop.frost === 'tender' && frostWaitAt(when);
      if (cal.sow.has(m) && !tender) pick = { action: 'sow', when };
      else if (cal.transplant.has(m) && !tender) pick = { action: 'transplant', when };
      else if (cal.nursery.has(m)) pick = { action: 'nursery', when };
      if (pick) break;
    }
    if (!pick) continue;
    const friends = current.filter((c) => crop.companions.includes(c.id) || c.companions.includes(crop.id));
    const foes = current.filter((c) => crop.avoid.includes(c.id) || c.avoid.includes(crop.id));
    const sameFamilyRecently = recent.some((c) => c.family === crop.family) || current.some((c) => c.family === crop.family);
    const goodRotation = recent.some((c) => crop.rotateAfter.includes(c.group));
    const score = (pick.when === 0 ? 2 : 0) + (pick.action === 'nursery' ? 0 : 1) + friends.length * 2 - foes.length * 4 - (sameFamilyRecently ? 3 : 0) + (goodRotation ? 2 : 0);
    out.push({ crop, ...pick, score, friends, foes, sameFamilyRecently, goodRotation });
  }
  return out.sort((a, b) => b.score - a.score || a.crop.name.es.localeCompare(b.crop.name.es));
}

// ------------------------------------------------------------- agua y helada

/**
 * Lo que hay plantado al aire libre (los canteros en invernadero no cuentan para la helada ni para el riego por lluvia).
 * Un almácigo cuenta solo si se marcó que está afuera y en qué lugar (`nurseryWaypointId`): puede estar adentro de casa.
 */
export interface PlantedEntry {
  planting: Planting;
  crop: Crop;
  waypointId?: string;
  soil?: SoilKind;
  /** En maceta: guarda mucha menos agua que un cantero. */
  pot?: boolean;
}

export function outdoorPlantings(beds: Map<string, GardenBed>, plantings: Iterable<Planting>): PlantedEntry[] {
  return plantedIn(beds, plantings, false);
}

/** Lo plantado en canteros de invernadero: no tiene helada ni lluvia, pero igual se seca (riego propio). */
export function greenhousePlantings(beds: Map<string, GardenBed>, plantings: Iterable<Planting>): PlantedEntry[] {
  return plantedIn(beds, plantings, true);
}

function plantedIn(beds: Map<string, GardenBed>, plantings: Iterable<Planting>, greenhouse: boolean): PlantedEntry[] {
  const out: PlantedEntry[] = [];
  for (const p of plantings) {
    if (p.deletedAt || p.status === 'done') continue;
    const crop = CROP_BY_ID.get(p.cropId);
    if (!crop) continue;
    if (p.status === 'nursery') {
      // Un almácigo afuera cuenta como al aire libre (en el invernadero no se lleva la cuenta de almácigos).
      if (!greenhouse && p.nurseryWaypointId) out.push({ planting: p, crop, waypointId: p.nurseryWaypointId });
      continue;
    }
    if (!p.bedId) continue;
    const bed = beds.get(p.bedId);
    if (!bed || bed.deletedAt || bed.greenhouse !== greenhouse) continue;
    // La hidroponía no se riega por la lluvia ni el suelo: sus avisos son los de la solución (modules/garden/hydro).
    if (bed.kind === 'hydro') continue;
    out.push({ planting: p, crop, soil: bed.soil, ...(bed.kind === 'pot' && { pot: true }) });
  }
  return out;
}

/** Mínima a partir de la cual se quema: los sensibles con 2 °C (helada en el pasto), los semirresistentes con −2 °C. */
export function frostThreshold(crop: Crop): number | null {
  if (crop.frost === 'tender') return 2;
  if (crop.frost === 'half') return -2;
  return null;
}

export interface FrostRisk {
  date: IsoDay;
  min: number;
  crops: Crop[];
  /** Noche despejada y sin viento: escarcha con una mínima más alta que el umbral. */
  clearCalm?: boolean;
}

/**
 * Noche despejada y sin viento: el suelo y las hojas irradian calor al cielo y quedan 2 a 4 °C más fríos que el aire
 * a 2 m (la mínima del pronóstico): aparece escarcha aunque la mínima no llegue al umbral. Se mira la nubosidad
 * media del día y el viento máximo (datos diarios: es una aproximación de la noche).
 */
export const CLEAR_CLOUD_PCT = 30;
export const CALM_WIND_KMH = 10;
export const RADIATIVE_MARGIN = 2;
export const isClearCalm = (d: { cloud?: number | null; wind?: number | null }) =>
  d.cloud != null && d.wind != null && d.cloud < CLEAR_CLOUD_PCT && d.wind < CALM_WIND_KMH;

/** Primera noche (hoy o mañana) en que la mínima pronosticada quema algo de lo plantado al aire libre. */
export function frostRisk(outdoor: { crop: Crop }[], days: { date: IsoDay; min: number; cloud?: number | null; wind?: number | null }[], today: IsoDay): FrostRisk | null {
  const tomorrow = addDays(today, 1);
  for (const d of days) {
    if (d.date < today || d.date > tomorrow) continue;
    const clearCalm = isClearCalm(d);
    const felt = d.min - (clearCalm ? RADIATIVE_MARGIN : 0);
    const hit = [...new Map(outdoor.map((o) => [o.crop.id, o.crop])).values()].filter((c) => {
      const t = frostThreshold(c);
      return t !== null && felt <= t;
    });
    if (hit.length) return { date: d.date, min: d.min, crops: hit, ...(clearCalm && { clearCalm: true }) };
  }
  return null;
}

/** Agua que la planta saca sin esfuerzo de la zona de raíces, mm (FAO-56: ~40 % del agua útil de un suelo franco). */
export const READILY_AVAILABLE_MM: Record<RootDepth, number> = { shallow: 15, medium: 25, deep: 35 };

/**
 * Cuánta agua guarda cada tierra respecto de una franca (FAO-56, tabla 19: agua útil de ~95 mm por metro en una arena,
 * ~155 en una franca y ~165 en una franco-arcillosa): en una arenosa la reserva es menor y conviene regar más seguido.
 */
export const SOIL_FACTOR: Record<SoilKind, number> = { sandy: 0.6, loam: 1, clay: 1.1 };

/**
 * En una maceta las raíces tienen pocos litros de tierra y la maceta se calienta por los costados: se seca bastante
 * antes que un cantero con el mismo cultivo. Se toma la mitad de la reserva (aproximación; una maceta chica, aún menos).
 */
export const POT_FACTOR = 0.5;

/** Reserva fácilmente aprovechable de un cultivo (mm) en esa tierra (y en maceta, si lo está). */
export function readilyAvailableMm(crop: Crop, soil?: SoilKind, pot = false): number {
  return Math.round(READILY_AVAILABLE_MM[crop.rootDepth] * SOIL_FACTOR[soil ?? 'loam'] * (pot ? POT_FACTOR : 1) * 10) / 10;
}

/** Coeficiente de cultivo según la etapa: inicio, desarrollo pleno o final. */
export function cropKc(p: Planting, crop: Crop, today: IsoDay): number {
  if (p.status === 'harvesting') return crop.kc[2];
  const start = p.transplantedOn ?? p.sownOn;
  const total = daysBetween(start, harvestStart(p, crop));
  const done = daysBetween(start, today);
  return total > 0 && done / total < 0.3 ? crop.kc[0] : crop.kc[1];
}

export interface WaterDay {
  date: IsoDay;
  /** Evapotranspiración de referencia (FAO-56), mm. */
  et0: number;
  rain: number;
}

export interface WaterBalance {
  /** Cuánto le falta al suelo, mm. */
  deficitMm: number;
  /** Desde cuánto conviene regar, mm. */
  thresholdMm: number;
  needsWater: boolean;
  kc: number;
  /** Lluvia contada en el período, mm. */
  rainMm: number;
  /** Desde qué día se cuenta. */
  since: IsoDay;
}

/** Lluvias de menos de 2 mm mojan las hojas y se evaporan: no llegan a las raíces. */
const RAIN_LOSS_MM = 2;

/**
 * Balance de agua del suelo desde el último riego (o desde hace 10 días, lo
 * que sea más reciente): cada día se pierde ET0 × Kc y se suma la lluvia útil.
 * El suelo no guarda más que lo que entra en la zona de raíces (lo que sobra
 * escurre). Avisa cuando falta más que lo fácilmente aprovechable de las
 * raíces más cortas que haya.
 */
/**
 * Bajo plástico o vidrio la evapotranspiración es menor que afuera (menos radiación y viento): se toma el 70 % de la
 * ET0 de afuera (FAO-56 y manuales de cultivo protegido dan entre 60 y 80 %).
 */
export const GREENHOUSE_ET_FACTOR = 0.7;

export function waterBalance(
  outdoor: { planting: Planting; crop: Crop; soil?: SoilKind; pot?: boolean }[],
  days: WaterDay[],
  today: IsoDay,
  wateredOn: IsoDay | null,
  { greenhouse = false }: { greenhouse?: boolean } = {},
): WaterBalance | null {
  if (!outdoor.length) return null;
  const kc = Math.max(...outdoor.map((o) => cropKc(o.planting, o.crop, today)));
  const thresholdMm = Math.min(...outdoor.map((o) => readilyAvailableMm(o.crop, o.soil, o.pot)));
  const tenDaysAgo = addDays(today, -10);
  const since = wateredOn && wateredOn > tenDaysAgo ? wateredOn : tenDaysAgo;
  let deficit = 0;
  let rainMm = 0;
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    // El día del riego cuenta desde después de regar: se empieza al día siguiente.
    if (d.date <= since || d.date > today) continue;
    // En el invernadero no llueve adentro y se evapora menos.
    const rain = greenhouse ? 0 : d.rain;
    const useful = Math.max(0, rain - RAIN_LOSS_MM);
    rainMm += rain;
    deficit = Math.max(0, deficit + d.et0 * (greenhouse ? GREENHOUSE_ET_FACTOR : 1) * kc - useful);
    // Más de lo que entra en las raíces no se acumula como falta: el suelo ya está seco.
    deficit = Math.min(deficit, thresholdMm * 3);
  }
  return { deficitMm: Math.round(deficit * 10) / 10, thresholdMm, needsWater: deficit >= thresholdMm, kc, rainMm: Math.round(rainMm * 10) / 10, since };
}
