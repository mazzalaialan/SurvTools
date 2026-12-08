import { useCallback, useEffect, useState } from 'react';
import { useSettings } from '@/core/settings/settings';
import { healthConnect } from '../heart/healthConnect';
import { nightsOf, type Night } from '../sleep/sleep';
import { dailySummaryStatus, seedDailyDays, syncDailySummary } from './dailySummary';
import { hourly, localDay, prevDay, mergedDays, missingDays, parseDays, streakOf, weekAverage, type DayEntry, type Streak } from './today';

/** Health Connect da solo los últimos 30 días antes de dar el permiso: más atrás no hay. */
const DAYS = 30;

export interface TodayData {
  today: string;
  steps: number;
  /** 24 casilleros, hora local. */
  hours: number[];
  days: Map<string, DayEntry>;
  streak: Streak;
  average: { avg: number; count: number } | null;
  /** La última noche, si terminó hoy o ayer (de madrugada la de hoy todavía no pasó); null si no hay o falta el permiso del sueño (acá no se pide). */
  night: Night | null;
}

export type TodayState = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'noAccess' } | { kind: 'error' } | { kind: 'ready'; data: TodayData };

/**
 * Lo del día para la ficha «Hoy» y la racha del inicio: pasos por hora desde la medianoche, los últimos 30 días y el historial que el teléfono
 * cierra a la medianoche (donde falta, se completa con Health Connect y se le pasa al lado nativo, así la notificación cuenta la misma
 * racha). Se lee del teléfono cada vez: no se guarda copia. `ask` pide el permiso de pasos si falta (solo desde la ficha, no en el inicio).
 */
export function useToday(): { state: TodayState; load: (ask: boolean) => Promise<void> } {
  const goal = useSettings((s) => s.settings.stepGoal);
  const [state, setState] = useState<TodayState>({ kind: 'loading' });

  const load = useCallback(
    async (ask: boolean) => {
      try {
        let st = await healthConnect.status();
        if (!st.available) return setState({ kind: 'unavailable' });
        if (st.permissions?.steps !== 'granted' && ask) st = await healthConnect.requestSteps();
        if (st.permissions?.steps !== 'granted') return setState({ kind: 'noAccess' });
        const now = Date.now();
        const today = localDay(now);
        const midnight = new Date(now);
        midnight.setHours(0, 0, 0, 0);
        const [buckets, byDay, status, sleep] = await Promise.all([
          healthConnect.stepsByHour(midnight.getTime(), now),
          healthConnect.stepsByDay(DAYS),
          dailySummaryStatus(),
          st.permissions?.sleep === 'granted' ? healthConnect.sleep(now - 60 * 3600_000, now).catch(() => []) : Promise.resolve([]),
        ]);
        const log = parseDays(status?.days);
        const missing = missingDays(log, byDay, today, goal);
        if (status) void seedDailyDays(missing);
        // Al arrancar la app la bóveda está cerrada y no se ve la altura de la ficha médica: se reenvía acá, para la distancia del aviso.
        if (status?.enabled) void syncDailySummary().catch(() => undefined);
        const days = mergedDays(log, byDay, today, goal);
        const hours = hourly(buckets);
        // El total por hora y el del día pueden diferir en algún paso por redondeo de Health Connect: manda el del día.
        const steps = byDay[today] ?? hours.reduce((a, b) => a + b, 0);
        const last = nightsOf(sleep).nights[0];
        const night = last && (last.day === today || last.day === prevDay(today)) ? last : null;
        setState({ kind: 'ready', data: { today, steps, hours, days, streak: streakOf(days, today, steps, goal), average: weekAverage(days, today), night } });
      } catch {
        setState({ kind: 'error' });
      }
    },
    [goal],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  return { state, load };
}
