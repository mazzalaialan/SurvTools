/**
 * Resumen del día, etapa 3 (pedido del dueño, 2026-12-08): las cuentas de la ficha «Hoy» y de la racha del inicio. Sin red ni servidor:
 * todo sale de Health Connect (pasos por hora y por día) y del historial que el teléfono cierra a la medianoche (`days`, DayLog.java).
 */

/** Un día del historial: pasos, si los contó el teléfono (respaldo) y la meta que tenía ese día. */
export interface DayEntry {
  steps: number;
  phone: boolean;
  goal: number;
}

/** Largo del paso estimado: 41,5 % de la altura (la estimación habitual de los podómetros). El mismo que DailySummary.java. */
export const STRIDE_OF_HEIGHT = 0.415;

/** Kilómetros caminados estimados por los pasos y la altura (cm); null sin altura válida. */
export function distanceKm(steps: number, heightCm: number | null): number | null {
  if (!heightCm || heightCm < 50 || heightCm > 250) return null;
  return (steps * (heightCm / 100) * STRIDE_OF_HEIGHT) / 1000;
}

/** Día local `AAAA-MM-DD` de una fecha (o de un ms). */
export function localDay(d: Date | number = new Date()): string {
  const x = typeof d === 'number' ? new Date(d) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** El día anterior a `day` (`AAAA-MM-DD`), sin depender de la zona horaria. */
export function prevDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d) - 86_400_000);
  return t.toISOString().slice(0, 10);
}

/** Lee el historial nativo (`{"AAAA-MM-DD": [pasos, 1 si del teléfono, meta]}`); lo que no se entiende se ignora. */
export function parseDays(json: string | null | undefined): Map<string, DayEntry> {
  const out = new Map<string, DayEntry>();
  if (!json) return out;
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    return out;
  }
  if (!o || typeof o !== 'object') return out;
  for (const [day, v] of Object.entries(o as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(v) || typeof v[0] !== 'number') continue;
    out.set(day, { steps: v[0], phone: v[1] === 1, goal: typeof v[2] === 'number' ? v[2] : 0 });
  }
  return out;
}

/**
 * Los días que faltan en el historial, con lo que tiene Health Connect (para sembrarlo, ver DayLog.seed): solo días anteriores a hoy,
 * con la meta de ahora. Los cerrados a la medianoche no se tocan.
 */
export function missingDays(log: Map<string, DayEntry>, hc: Record<string, number>, today: string, goal: number): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [day, steps] of Object.entries(hc)) {
    if (day >= today || log.has(day) || !(steps > 0)) continue;
    out[day] = [Math.round(steps), goal];
  }
  return out;
}

/** El historial completo: el cerrado a la medianoche y, donde falta, Health Connect con la meta de ahora. */
export function mergedDays(log: Map<string, DayEntry>, hc: Record<string, number>, today: string, goal: number): Map<string, DayEntry> {
  const out = new Map(log);
  for (const [day, [steps, g]] of Object.entries(missingDays(log, hc, today, goal))) out.set(day, { steps, phone: false, goal: g });
  return out;
}

export interface Streak {
  /** Días seguidos con la meta: hasta ayer y, si ya la cumplió, hoy. */
  days: number;
  /** Hoy ya cumplió la meta. */
  todayDone: boolean;
  /** Pasos que faltan hoy (0 si ya la cumplió). */
  left: number;
}

/**
 * Racha de días seguidos con la meta cumplida (la meta se cierra a las 00, pedido del dueño): hoy cuenta si ya llegó; hacia atrás desde
 * ayer, cada día con su propia meta, hasta el primero que no llegó o no tiene dato. La misma cuenta que DayLog.streak (Java).
 */
export function streakOf(days: Map<string, DayEntry>, today: string, todaySteps: number, goal: number): Streak {
  const todayDone = goal > 0 && todaySteps >= goal;
  let n = todayDone ? 1 : 0;
  for (let d = prevDay(today), guard = 0; guard < 1000; d = prevDay(d), guard++) {
    const e = days.get(d);
    if (!e || e.goal <= 0 || e.steps < e.goal) break;
    n++;
  }
  return { days: n, todayDone, left: todayDone ? 0 : Math.max(0, goal - todaySteps) };
}

/**
 * Promedio de pasos de los últimos 7 días cerrados (sin hoy, que todavía no terminó). Los días sin dato no cuentan (reloj sin sincronizar o
 * antes de empezar a usarlo); null si no hay ninguno.
 */
export function weekAverage(days: Map<string, DayEntry>, today: string, n = 7): { avg: number; count: number } | null {
  let sum = 0;
  let count = 0;
  for (let d = prevDay(today), i = 0; i < n; d = prevDay(d), i++) {
    const e = days.get(d);
    if (!e || e.steps <= 0) continue;
    sum += e.steps;
    count++;
  }
  return count === 0 ? null : { avg: Math.round(sum / count), count };
}

/** Pasos por hora del día (24 casilleros, hora local) desde los tramos `[inicio ms, pasos, …]` de Health Connect. */
export function hourly(buckets: number[]): number[] {
  const out = new Array<number>(24).fill(0);
  for (let i = 0; i + 1 < buckets.length; i += 2) {
    const h = new Date(buckets[i]!).getHours();
    out[h]! += buckets[i + 1]!;
  }
  return out;
}
