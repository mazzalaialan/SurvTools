import { Capacitor, registerPlugin } from '@capacitor/core';
import { i18n } from '@/core/i18n/i18n';
import { useSettings } from '@/core/settings/settings';

/**
 * Resumen del día (pedido del dueño, 2026-12-08): a la hora elegida (21 por defecto, hora del teléfono) una notificación con los pasos del
 * día que juntó Health Connect (reloj y teléfono) contra la meta (7.500 por defecto). Lo hace el lado nativo con la app cerrada
 * (android/…/DailySummary.java): acá solo se le pasan el ajuste y los textos ya traducidos. Solo en la APK de Android 14 o más nuevo.
 * Etapa 2: hora y meta elegibles, y respaldo con el contador del teléfono si Health Connect falla o da 0 (PhoneSteps.java). La meta se
 * cumple o no hasta las 00 (aunque el aviso sea antes): a la medianoche el teléfono cierra el día en el historial `days`, para la racha.
 */

export interface DailySummaryStatus {
  enabled: boolean;
  /** Próxima alarma (ms) o 0. */
  nextAt: number;
  /** Última corrida (ms) o 0; pasos -1 si no se pudieron leer, con el motivo en `lastError`. */
  lastRun: number;
  lastSteps: number;
  lastError: string | null;
  /** El número salió del contador del teléfono (Health Connect falló o dio 0). */
  lastPhone?: boolean;
  /** Días cerrados a la medianoche, JSON `{"AAAA-MM-DD": [pasos, 1 si del teléfono, meta]}` (DayLog.java): base de la racha. */
  days?: string;
}

interface DailySummaryPlugin {
  configure(o: { enabled: boolean; hour: number; goal: number; lang: string; channel: string; title: string; body: string; bodyFailed: string; fromPhone: string }): Promise<DailySummaryStatus>;
  test(o: { seconds: number }): Promise<void>;
  status(): Promise<DailySummaryStatus>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<DailySummaryPlugin>('DailySummary') : null;

export const dailySummaryNative = plugin !== null;

/** Pasa al lado nativo el ajuste y los textos en el idioma actual. Se llama al arrancar la app y al cambiar el ajuste. */
export async function syncDailySummary(): Promise<DailySummaryStatus | null> {
  if (!plugin) return null;
  const { dailySummary, dailySummaryHour, stepGoal } = useSettings.getState().settings;
  const t = i18n.t.bind(i18n);
  const language = i18n.language === 'pt' ? 'pt-BR' : i18n.language;
  return plugin.configure({
    enabled: dailySummary,
    hour: dailySummaryHour,
    goal: stepGoal,
    lang: language,
    channel: t('dailySummary.channel'),
    title: t('dailySummary.title'),
    // {steps}, {pct} y {goal} los completa el lado nativo, con los números en el formato del idioma.
    body: t('dailySummary.body'),
    bodyFailed: t('dailySummary.bodyFailed'),
    fromPhone: t('dailySummary.fromPhone'),
  });
}

export const dailySummaryStatus = async (): Promise<DailySummaryStatus | null> => (plugin ? plugin.status().catch(() => null) : null);

/** Un resumen de prueba dentro de un minuto, para cerrar la app y ver que llega. */
export const testDailySummary = async (): Promise<void> => plugin?.test({ seconds: 60 });
