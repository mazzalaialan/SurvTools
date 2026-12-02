/**
 * «Cuánto plantar para comer» (pedido del dueño, 2026-12-02): cuántos m² de cada cultivo hacen falta para cubrir
 * las calorías y las proteínas de la familia durante unos meses, y qué cultivos conviene sumar si no alcanza.
 *
 * Los números salen de la investigación de `tools/garden-data/comer-investigacion.json` (rendimiento por m², parte
 * comestible, kcal y proteína cada 100 g, cuánto se conserva, necesidades por edad, sexo y actividad), con su fuente,
 * condensada en `food.json`. Es una cuenta orientativa: el rendimiento de una huerta familiar varía mucho con el suelo,
 * el riego y la experiencia; por eso se muestra un rango y los supuestos.
 */
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';
import { CROP_BY_ID } from './crops';

export interface Bi {
  es: string;
  en: string;
}

export type Sex = 'm' | 'f' | 'x';
export type Activity = 'low' | 'mid' | 'high';

export interface FoodCrop {
  /** Rendimiento de la parte cosechada por ciclo, kg/m². */
  yield: { min: number; max: number; typ: number };
  /** Ciclos razonables por año en el mismo lugar (1 en los de ciclo largo). */
  cycles: number;
  /** Parte comestible de lo cosechado (0 a 1). */
  edible: number;
  /** Por 100 g de parte comestible. */
  kcal: number;
  protein: number;
  /** Días que se conserva en casa sin heladera, en lugar fresco. */
  keeps: { min: number; max: number };
  confidence: 'high' | 'medium' | 'low';
  src: string[];
  note?: Bi;
}

export interface NeedRow {
  age: [number, number];
  /** Sin sexo: vale para los dos (niños). */
  sex?: 'm' | 'f';
  /** Sin actividad: vale para todas. */
  activity?: Activity;
  kcal: number;
  protein: number;
}

export interface FoodData {
  /** `nc`: licencia no comercial (se apaga en una copia paga). */
  sources: { id: string; name: string; url: string; license: string; date: string; nc?: boolean }[];
  crops: Record<string, FoodCrop>;
  needs: { src: string[]; rows: NeedRow[]; note?: Bi };
}

export interface Eater {
  age: number;
  sex: Sex;
  activity: Activity;
}

let cache: Promise<FoodData> | null = null;

/** Los datos se cargan bajo demanda (solo los usa el planificador y la ficha). */
export function loadFood(): Promise<FoodData> {
  cache ??= import('./food.json').then((m) => (COMMERCIAL_BUILD ? forCommercial(m.default as unknown as FoodData) : (m.default as unknown as FoodData)));
  return cache;
}

/**
 * Copia paga: la proteína necesaria sale de la OMS (CC BY-NC-SA 3.0 IGO), así que se apaga (queda en 0 y la pantalla
 * no la muestra); las calorías (FAO) siguen.
 */
export function forCommercial(d: FoodData): FoodData {
  const nc = new Set(d.sources.filter((s) => s.nc).map((s) => s.id));
  if (!d.needs.src.some((s) => nc.has(s))) return d;
  return {
    ...d,
    sources: d.sources.filter((s) => !nc.has(s.id)),
    needs: { ...d.needs, src: d.needs.src.filter((s) => !nc.has(s)), rows: d.needs.rows.map((r) => ({ ...r, protein: 0 })) },
  };
}

/** Días promedio de un mes (para pasar de meses a días). */
export const MONTH_DAYS = 30.4;

function rowFor(rows: NeedRow[], age: number, sex: 'm' | 'f', activity: Activity): NeedRow | null {
  const byAge = rows.filter((r) => age >= r.age[0] && age <= r.age[1] && (!r.sex || r.sex === sex));
  return byAge.find((r) => r.activity === activity) ?? byAge.find((r) => !r.activity) ?? byAge.find((r) => r.activity === 'mid') ?? byAge[0] ?? null;
}

/** Calorías y proteínas por día de una persona; sin sexo, el promedio de los dos. */
export function needOf(rows: NeedRow[], e: Eater): { kcal: number; protein: number } {
  const sexes: ('m' | 'f')[] = e.sex === 'x' ? ['m', 'f'] : [e.sex];
  const found = sexes.map((s) => rowFor(rows, Math.max(0, Math.round(e.age)), s, e.activity)).filter((r): r is NeedRow => !!r);
  if (!found.length) return { kcal: 0, protein: 0 };
  return {
    kcal: found.reduce((a, r) => a + r.kcal, 0) / found.length,
    protein: found.reduce((a, r) => a + r.protein, 0) / found.length,
  };
}

/** Lo que hay que cubrir en el período: calorías y proteínas totales (ya con la parte que se quiere cubrir). */
export function goalOf(rows: NeedRow[], eaters: Eater[], months: number, share: number): { kcal: number; protein: number; days: number } {
  const days = Math.max(0, months) * MONTH_DAYS;
  const day = eaters.reduce(
    (a, e) => {
      const n = needOf(rows, e);
      return { kcal: a.kcal + n.kcal, protein: a.protein + n.protein };
    },
    { kcal: 0, protein: 0 },
  );
  return { kcal: day.kcal * days * share, protein: day.protein * days * share, days };
}

/** Cuántas veces se puede sembrar en el mismo lugar dentro del período (al menos una). */
export function cyclesIn(fc: FoodCrop, months: number): number {
  return Math.max(1, Math.min(fc.cycles, Math.round((fc.cycles * months) / 12)));
}

export interface CropPlan {
  cropId: string;
  /** Parte de las calorías que se le pide a este cultivo (0 a 1). */
  part: number;
  /** Kg a cosechar (lo que sale de la tierra, antes de pelar o limpiar). */
  kg: number;
  /** m² de cantero: con el rendimiento típico y el rango (rinde alto → menos m²). */
  m2: number;
  m2Range: [number, number];
  cycles: number;
  /** Proteína (g) que da esa cosecha. */
  protein: number;
  /** No se guarda todo el período: hay que escalonar la siembra o conservarlo. */
  shortKeep: boolean;
}

/** Kcal de la cosecha de 1 m² en un ciclo, con el rendimiento típico. */
export const kcalPerM2 = (fc: FoodCrop) => fc.yield.typ * fc.edible * fc.kcal * 10;
export const proteinPerM2 = (fc: FoodCrop) => fc.yield.typ * fc.edible * fc.protein * 10;

/** El plan de un cultivo para cubrir `part` de las calorías de la meta. */
export function planCrop(cropId: string, fc: FoodCrop, goalKcal: number, part: number, months: number): CropPlan {
  const kcalKg = fc.edible * fc.kcal * 10;
  const kg = kcalKg > 0 ? (goalKcal * part) / kcalKg : 0;
  const cycles = cyclesIn(fc, months);
  const area = (y: number) => (y > 0 ? kg / y / cycles : 0);
  return {
    cropId,
    part,
    kg,
    m2: area(fc.yield.typ),
    m2Range: [area(fc.yield.max), area(fc.yield.min)],
    cycles,
    protein: kg * fc.edible * fc.protein * 10,
    shortKeep: cycles === 1 && fc.keeps.max < months * MONTH_DAYS,
  };
}

export interface Plan {
  crops: CropPlan[];
  m2: number;
  m2Range: [number, number];
  kcal: number;
  protein: number;
  goal: { kcal: number; protein: number; days: number };
}

/**
 * El plan completo: las calorías de la meta se reparten entre los cultivos elegidos según su parte (si no suman 1, se
 * normalizan; sin partes, en partes iguales).
 */
export function makePlan(data: FoodData, eaters: Eater[], months: number, share: number, chosen: { cropId: string; weight: number }[]): Plan {
  const goal = goalOf(data.needs.rows, eaters, months, share);
  const valid = chosen.filter((c) => data.crops[c.cropId] && c.weight > 0);
  const total = valid.reduce((a, c) => a + c.weight, 0);
  const crops = valid.map((c) => planCrop(c.cropId, data.crops[c.cropId]!, goal.kcal, total > 0 ? c.weight / total : 0, months));
  const sum = (f: (p: CropPlan) => number) => crops.reduce((a, p) => a + f(p), 0);
  return {
    crops,
    m2: sum((p) => p.m2),
    m2Range: [sum((p) => p.m2Range[0]), sum((p) => p.m2Range[1])],
    kcal: valid.length ? goal.kcal : 0,
    protein: sum((p) => p.protein),
    goal,
  };
}

export interface Suggestion {
  cropId: string;
  /** Por qué: rinde muchas calorías, muchas proteínas o se guarda meses. */
  reason: 'kcal' | 'protein';
  kcalM2: number;
  proteinM2: number;
  keeps: boolean;
}

/**
 * Cultivos para sumar: los que más calorías (o proteínas, si faltan) dan por m² entre los que se pueden hacer en la
 * zona (`inZone`), sin repetir los elegidos y sin los de datos dudosos (confianza baja). Primero los que se guardan al menos dos meses.
 */
export function suggest(data: FoodData, chosen: string[], inZone: (cropId: string) => boolean, proteinShort: boolean, n = 4): Suggestion[] {
  const pool = Object.entries(data.crops)
    .filter(([id, fc]) => fc.confidence !== 'low' && !chosen.includes(id) && CROP_BY_ID.has(id) && inZone(id))
    .map(([id, fc]) => ({ cropId: id, kcalM2: kcalPerM2(fc), proteinM2: proteinPerM2(fc), keeps: fc.keeps.max >= 60 }));
  const rank = (key: 'kcalM2' | 'proteinM2') => [...pool].sort((a, b) => Number(b.keeps) - Number(a.keeps) || b[key] - a[key]);
  const out: Suggestion[] = [];
  const add = (list: typeof pool, reason: Suggestion['reason'], max: number) => {
    for (const s of list) {
      if (out.length >= n || max <= 0) break;
      if (out.some((o) => o.cropId === s.cropId)) continue;
      out.push({ ...s, reason });
      max--;
    }
  };
  if (proteinShort) add(rank('proteinM2'), 'protein', 2);
  add(rank('kcalM2'), 'kcal', n);
  return out;
}

/** m² de los canteros y macetas de la persona (sin los sistemas hidropónicos). */
export function bedsArea(beds: Iterable<{ kind: string; widthCm: number; lengthCm: number }>): number {
  let a = 0;
  for (const b of beds) if (b.kind !== 'hydro') a += (b.widthCm * b.lengthCm) / 10_000;
  return a;
}
