import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useSettings } from '@/core/settings/settings';
import { nativeSteps } from '@/modules/tracks/steps';
import { homeWaypoint } from '@/modules/waypoints/roles';
import { useWaypoints } from '@/modules/waypoints/store';
import { healthConnect, type HcStatus } from '../heart/healthConnect';
import { dailySummaryNative, dailySummaryStatus, syncDailySummary, testDailySummary, type DailySummaryStatus } from './dailySummary';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
/** Metas para elegir (7.500 por defecto). */
export const STEP_GOALS = [3000, 4000, 5000, 6000, 7000, 7500, 8000, 9000, 10000, 12000, 15000, 20000];

const hhmm = (ms: number, lang: string) => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

/**
 * Prender el resumen del día (dentro de Notificaciones, como el aviso del barómetro). Solo en la APK con Health Connect: pide los pasos y
 * leerlos con la app cerrada, y el permiso de notificaciones. Muestra la próxima, la última corrida y un botón para probarlo en un minuto.
 */
export function DailySummaryControl() {
  const { t, i18n } = useTranslation();
  const { dailySummary, dailySummaryHour, stepGoal, dailyForecast } = useSettings((s) => s.settings);
  const home = useWaypoints((s) => homeWaypoint(s.waypoints.values()));
  const update = useSettings((s) => s.update);
  const [hc, setHc] = useState<HcStatus | null>(null);
  const [status, setStatus] = useState<DailySummaryStatus | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!dailySummaryNative) return;
    void healthConnect.status().then(setHc);
    void dailySummaryStatus().then(setStatus);
  }, [dailySummary]);

  if (!dailySummaryNative || !hc?.available) return null;

  async function toggle(on: boolean) {
    setNoAccess(false);
    if (on) {
      const st = await healthConnect.requestSteps();
      setHc(st);
      if (st.permissions?.steps !== 'granted') return setNoAccess(true);
      await LocalNotifications.requestPermissions().catch(() => undefined);
      // Respaldo con el contador del teléfono: si no lo da, el resumen anda igual solo con Health Connect.
      await nativeSteps.requestPermission();
    }
    await update({ dailySummary: on });
    setStatus(await syncDailySummary());
  }

  async function change(changes: { dailySummaryHour?: number; stepGoal?: number; dailyForecast?: boolean }) {
    await update(changes);
    setStatus(await syncDailySummary());
  }

  const lang = i18n.language;
  const goal = stepGoal.toLocaleString(lang);
  return (
    <div className="stack" style={{ gap: 4 }} data-testid="daily-summary">
      <label className="check">
        <input type="checkbox" checked={dailySummary} onChange={(e) => void toggle(e.target.checked)} />
        {t('dailySummary.enable', { hour: `${String(dailySummaryHour).padStart(2, '0')}:00` })}
      </label>
      <p className="hint" style={{ margin: 0 }}>{t('dailySummary.how', { goal })}</p>
      {dailySummary && (
        <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          <div className="field">
            <label htmlFor="daily-hour">{t('dailySummary.hour')}</label>
            <select id="daily-hour" className="select" value={dailySummaryHour} onChange={(e) => void change({ dailySummaryHour: Number(e.target.value) })}>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="daily-goal">{t('dailySummary.goal')}</label>
            <select id="daily-goal" className="select" value={stepGoal} onChange={(e) => void change({ stepGoal: Number(e.target.value) })}>
              {(STEP_GOALS.includes(stepGoal) ? STEP_GOALS : [...STEP_GOALS, stepGoal].sort((a, b) => a - b)).map((g) => (
                <option key={g} value={g}>
                  {t('dailySummary.goalOption', { steps: g.toLocaleString(lang) })}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {dailySummary && <p className="hint" style={{ margin: 0 }}>{t('dailySummary.untilMidnight')}</p>}
      {dailySummary && (
        <div className="stack" style={{ gap: 4 }} data-testid="daily-forecast">
          <label className="check">
            <input type="checkbox" checked={dailyForecast} onChange={(e) => void change({ dailyForecast: e.target.checked })} />
            {t('dailySummary.forecastEnable')}
          </label>
          <p className="hint" style={{ margin: 0 }}>
            {t('dailySummary.forecastHow')} {home ? t('dailySummary.forecastHome', { name: home.name }) : t('dailySummary.forecastNoHome')}
          </p>
        </div>
      )}
      {noAccess && <p className="error" style={{ margin: 0 }}>{t('dailySummary.noAccess')}</p>}
      {dailySummary && hc.permissions?.background !== 'granted' && <p className="hint" style={{ margin: 0 }}>{t('dailySummary.noBackground')}</p>}
      {dailySummary && status && (
        <p className="hint" style={{ margin: 0 }} data-testid="daily-summary-status">
          {status.nextAt > 0 && t('dailySummary.next', { time: hhmm(status.nextAt, lang) })}
          {status.lastRun > 0 &&
            ` · ${status.lastSteps >= 0 ? t(status.lastPhone ? 'dailySummary.lastPhone' : 'dailySummary.last', { time: hhmm(status.lastRun, lang), steps: status.lastSteps.toLocaleString(lang) }) : t('dailySummary.lastFailed', { time: hhmm(status.lastRun, lang), error: status.lastError ?? '?' })}`}
        </p>
      )}
      {dailySummary && (
        <div className="row-end">
          <button className="btn" type="button" onClick={() => void testDailySummary().then(() => setTesting(true))}>
            {t('dailySummary.test')}
          </button>
        </div>
      )}
      {testing && <p className="hint" role="status" style={{ margin: 0 }}>{t('dailySummary.testHint')}</p>}
    </div>
  );
}
