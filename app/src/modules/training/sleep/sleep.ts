import type { HcSleep } from '../heart/healthConnect';

/**
 * Sueño (ficha Sueño de Entrenamiento y Salud): las noches que el reloj dejó en Health Connect, con sus etapas. Se lee cada vez del
 * teléfono (no se guarda copia en la app) y nada sale del dispositivo.
 *
 * Etapas de Health Connect (SleepSessionRecord.StageType): 1 despierto, 2 dormido sin detalle, 3 fuera de la cama, 4 liviano, 5 profundo,
 * 6 REM, 7 despierto en la cama, 0 desconocido.
 */

export type StageKey = 'deep' | 'light' | 'rem' | 'asleep' | 'awake';

/** Etapa de Health Connect → la que se muestra. Lo desconocido cuenta como dormido sin detalle. */
export function stageKey(type: number): StageKey {
  switch (type) {
    case 4:
      return 'light';
    case 5:
      return 'deep';
    case 6:
      return 'rem';
    case 1:
    case 3:
    case 7:
      return 'awake';
    default:
      return 'asleep';
  }
}

export interface Stage {
  start: number;
  end: number;
  key: StageKey;
}

export interface Night {
  /** Día en que terminó (AAAA-MM-DD, hora local): la noche del 6 al 7 es la del 7. */
  day: string;
  start: number;
  end: number;
  /** Dormido (sin lo despierto), en ms. */
  asleepMs: number;
  /** Ms por etapa. */
  byStage: Record<StageKey, number>;
  /** Veces que se despertó entre dos tramos de sueño. */
  wakeUps: number;
  stages: Stage[];
  /** Si el reloj dio las etapas de verdad: profundo, liviano o REM (Mi Fitness marca los ratos sueltos con una sola etapa «desconocida»). */
  detailed: boolean;
  origin: string;
}

/** Siesta: un grupo con menos de esto dormido (varias siestas de una tarde quedan juntas); se cuenta aparte y no entra en los promedios de las noches. */
const NAP_MAX_MS = 3 * 3600_000;
/** Dos registros con menos de esto entre medio son la misma noche (el reloj a veces la corta en dos). */
const SAME_NIGHT_GAP_MS = 2 * 3600_000;

const localDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function isNap(n: Pick<Night, 'asleepMs'>): boolean {
  return n.asleepMs < NAP_MAX_MS;
}

/**
 * Sin las versiones repetidas: Mi Fitness guarda la misma noche varias veces mientras la va completando (mismo inicio y un fin cada vez más
 * tarde: el 2026-11-08, 01:02→02:02, 01:02→07:46 y 01:02→11:03, cada una con sus etapas), y además tramos sueltos sin etapas que caen
 * adentro. Se queda el registro más largo y se descarta todo lo que está contenido en otro.
 */
export function withoutDuplicates(records: HcSleep[]): HcSleep[] {
  const sorted = [...records].sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: HcSleep[] = [];
  for (const r of sorted) if (!kept.some((k) => r.start >= k.start && r.end <= k.end)) kept.push(r);
  return kept;
}

function stagesOf(r: HcSleep): Stage[] {
  const out: Stage[] = [];
  for (let i = 0; i + 2 < r.stages.length; i += 3) {
    const start = Math.max(r.stages[i]!, r.start), end = Math.min(r.stages[i + 1]!, r.end);
    if (end > start) out.push({ start, end, key: stageKey(r.stages[i + 2]!) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Resumen de un conjunto de registros que forman una sola noche (o siesta). */
export function summarize(records: HcSleep[]): Night {
  const sorted = [...records].sort((a, b) => a.start - b.start);
  const start = sorted[0]!.start;
  const end = Math.max(...sorted.map((r) => r.end));
  const byStage: Record<StageKey, number> = { deep: 0, light: 0, rem: 0, asleep: 0, awake: 0 };
  const stages: Stage[] = [];
  for (const r of sorted) {
    const st = stagesOf(r);
    // Sin etapas, todo el registro es «dormido».
    stages.push(...(st.length ? st : [{ start: r.start, end: r.end, key: 'asleep' as const }]));
  }
  for (const s of stages) byStage[s.key] += s.end - s.start;
  // Despertares: un tramo despierto entre dos de sueño, o el hueco entre dos registros.
  let wakeUps = 0;
  for (let i = 1; i < stages.length - 1; i++) if (stages[i]!.key === 'awake' && stages[i - 1]!.key !== 'awake') wakeUps++;
  wakeUps += sorted.length - 1;
  const asleepMs = byStage.deep + byStage.light + byStage.rem + byStage.asleep;
  return { day: localDay(end), start, end, asleepMs, byStage, wakeUps, stages, detailed: stages.some((x) => x.key === 'deep' || x.key === 'light' || x.key === 'rem'), origin: sorted[0]!.origin };
}

/**
 * Las noches (de la más nueva a la más vieja) y las siestas, sin versiones repetidas y con los registros de una misma noche juntos.
 * Un rato corto sin etapas no se toma como sueño (`ignored`): Mi Fitness marca así un rato quieto, por ejemplo sentado frente a la
 * computadora (el dueño no duerme siesta y tenía 16 en un mes, todas sin etapas). Una siesta cuenta solo si el reloj dio sus etapas.
 */
export function nightsOf(records: HcSleep[]): { nights: Night[]; naps: Night[]; ignored: number } {
  const groups: HcSleep[][] = [];
  for (const r of withoutDuplicates(records)) {
    const last = groups.at(-1);
    const lastEnd = last ? Math.max(...last.map((x) => x.end)) : -Infinity;
    if (last && r.start - lastEnd < SAME_NIGHT_GAP_MS) last.push(r);
    else groups.push([r]);
  }
  const all = groups.map(summarize).reverse();
  const short = all.filter((n) => isNap(n));
  return { nights: all.filter((n) => !isNap(n)), naps: short.filter((n) => n.detailed), ignored: short.filter((n) => !n.detailed).length };
}

export interface SleepAverage {
  n: number;
  asleepMs: number;
  /** Hora de acostarse y de levantarse promedio, en minutos desde la medianoche (local). */
  bedMin: number;
  wakeMin: number;
  /** Parte del sueño en profundo y REM (0 a 1), solo de las noches con etapas; null si ninguna las tiene. */
  deepShare: number | null;
  remShare: number | null;
}

/**
 * Minutos desde la medianoche, con las horas desde `pivotH` como negativas (las 23:30 son -30), para promediar cerca de la medianoche:
 * al acostarse se da la vuelta al mediodía; al levantarse, a las 18 (levantarse a las 12:06 no es «a las 11:54 de la noche anterior»).
 */
const aroundMidnight = (ms: number, pivotH: number) => {
  const d = new Date(ms);
  const m = d.getHours() * 60 + d.getMinutes();
  return m >= pivotH * 60 ? m - 24 * 60 : m;
};
const backToClock = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440;

/** Promedio de las últimas `n` noches (las primeras de la lista). */
export function averageOf(nights: Night[], n = 7): SleepAverage | null {
  const list = nights.slice(0, n);
  if (!list.length) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const detailed = list.filter((x) => x.detailed && x.asleepMs > 0);
  const share = (k: StageKey) => (detailed.length ? mean(detailed.map((x) => x.byStage[k] / x.asleepMs)) : null);
  return {
    n: list.length,
    asleepMs: mean(list.map((x) => x.asleepMs)),
    bedMin: backToClock(mean(list.map((x) => aroundMidnight(x.start, 12)))),
    wakeMin: backToClock(mean(list.map((x) => aroundMidnight(x.end, 18)))),
    deepShare: share('deep'),
    remShare: share('rem'),
  };
}

/** Recomendado para adultos (National Sleep Foundation, 2015): 7 a 9 h de 18 a 64 años; 7 a 8 h desde los 65. */
export function recommendedHours(age: number | null): [number, number] {
  return age !== null && age >= 65 ? [7, 8] : [7, 9];
}
