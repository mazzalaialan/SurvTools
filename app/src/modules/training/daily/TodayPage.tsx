import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Flame, RefreshCw } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { useTraining } from '../store';
import { useTrainingFormat } from '../format';
import { healthConnect } from '../heart/healthConnect';
import { distanceKm, localDay, prevDay, type DayEntry } from './today';
import { useToday, type TodayData } from './useToday';

/**
 * Ficha «Hoy» (resumen del día, etapa 3; adonde lleva la notificación): pasos contra la meta, distancia estimada por la altura, racha,
 * pasos por hora, los últimos 7 días con su promedio, las sesiones de hoy y la noche anterior. Todo de Health Connect y de lo guardado
 * en el teléfono; no se guarda copia. Solo en la APK de Android 14 o más nuevo.
 */
export function TodayPage() {
  const { t } = useTranslation();
  const { state, load } = useToday();
  return (
    <div className="stack">
      <h1 className="page-title">{t('today.title')}</h1>
      {state.kind === 'loading' && <p className="hint">{t('sleep.loading')}</p>}
      {state.kind === 'unavailable' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('today.unavailable')}</p>
        </section>
      )}
      {state.kind === 'noAccess' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('today.intro')}</p>
          <div className="row-end wrap">
            <button className="btn-link" type="button" onClick={() => void healthConnect.openSettings()}>
              {t('training.watch.settings')}
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void load(true)} data-testid="today-allow">
              {t('today.allow')}
            </button>
          </div>
        </section>
      )}
      {state.kind === 'error' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('training.watch.error')}</p>
        </section>
      )}
      {state.kind === 'ready' && <TodayView data={state.data} onRefresh={() => void load(false)} />}
    </div>
  );
}

function TodayView({ data, onRefresh }: { data: TodayData; onRefresh: () => void }) {
  const { t, i18n } = useTranslation();
  const f = useTrainingFormat();
  const goal = useSettings((s) => s.settings.stepGoal);
  const settingsHeight = useSettings((s) => s.settings.heightCm);
  const me = useMedical((s) => [...s.profiles.values()].find((p) => p.isMe));
  const heightCm = me?.heightCm ?? settingsHeight;
  const workouts = useTraining((s) => s.workouts);
  const lang = i18n.language;
  const n = (x: number) => x.toLocaleString(lang);
  const km = distanceKm(data.steps, heightCm);
  const pct = goal > 0 ? Math.round((data.steps / goal) * 100) : 0;
  const sessions = useMemo(
    () => [...workouts.values()].filter((w) => localDay(new Date(w.startedAt)) === data.today).sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    [workouts, data.today],
  );
  const { streak } = data;

  return (
    <>
      <section className="card stack" data-testid="today-steps">
        <p className="sleep-total">
          <strong>{n(data.steps)}</strong>
          <span>{t('today.ofGoal', { goal: n(goal), pct: n(pct) })}</span>
        </p>
        <span className="progress">
          <span className="progress-bar" data-done={streak.todayDone} style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
        <p style={{ margin: 0 }}>{streak.todayDone ? t('today.done') : t('today.left', { steps: n(streak.left) })}</p>
        {km !== null ? (
          <p style={{ margin: 0 }}>{t('today.distance', { distance: f.distance(km * 1000) })}</p>
        ) : (
          <p className="hint" style={{ margin: 0 }}>
            {t('today.noHeight')} <Link to="/training/weight">{t('today.setHeight')}</Link>
          </p>
        )}
        {streak.days > 0 && (
          <p className="today-streak" style={{ margin: 0 }} data-testid="today-streak">
            <Flame size={18} aria-hidden /> {t('today.streak', { count: streak.days })}
          </p>
        )}
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('today.byHour')}</h2>
        <HourBars hours={data.hours} />
      </section>

      <section className="card stack" data-testid="today-week">
        <h2 className="section-title" style={{ margin: 0 }}>{t('today.week')}</h2>
        {data.average ? (
          <p style={{ margin: 0 }}>{t('today.average', { count: data.average.count, steps: n(data.average.avg) })}</p>
        ) : (
          <p className="hint" style={{ margin: 0 }}>{t('today.noWeek')}</p>
        )}
        <WeekBars days={data.days} today={data.today} todaySteps={data.steps} goal={goal} />
      </section>

      <section className="card stack" data-testid="today-sessions">
        <h2 className="section-title" style={{ margin: 0 }}>{t('today.sessions')}</h2>
        {sessions.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            {t('today.noSessions')} <Link to="/training/workouts">{t('today.record')}</Link>
          </p>
        ) : (
          <ul className="sleep-list">
            {sessions.map((w) => (
              <li key={w.id}>
                <Link className="sleep-row" to={`/training/workouts/${w.id}`}>
                  <span>
                    {new Date(w.startedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })} · {w.name || f.kindName(w.kind)}
                  </span>
                  <strong>{w.distanceM > 0 ? f.distance(w.distanceM) : f.clock(w.totalS)}</strong>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card stack" data-testid="today-night">
        <h2 className="section-title" style={{ margin: 0 }}>{t('today.night')}</h2>
        {data.night ? (
          <p style={{ margin: 0 }}>
            {t(data.night.day === data.today ? 'today.slept' : 'today.sleptOn', {
              day: new Date(`${data.night.day}T12:00:00`).toLocaleDateString(lang, { weekday: 'long', day: 'numeric' }),
              time: t('sleep.hm', { h: Math.floor(data.night.asleepMs / 3600_000), m: Math.round((data.night.asleepMs % 3600_000) / 60_000) }),
              from: new Date(data.night.start).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
              to: new Date(data.night.end).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
            })}
          </p>
        ) : (
          <p className="hint" style={{ margin: 0 }}>{t('today.noNight')}</p>
        )}
        <div className="row-end">
          <Link to="/training/sleep">{t('today.seeSleep')}</Link>
        </div>
      </section>

      <p className="hint">{t('today.about')}</p>
      <div className="row-end">
        <button className="btn" type="button" onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden /> {t('sleep.refresh')}
        </button>
      </div>
    </>
  );
}

/** Pasos de cada hora del día (0 a 23), con las horas marcadas cada 6. */
function HourBars({ hours }: { hours: number[] }) {
  const { t, i18n } = useTranslation();
  const W = 340, H = 110, top = 6, bottom = 16;
  const max = Math.max(1, ...hours);
  const bw = W / 24;
  const busiest = hours.indexOf(Math.max(...hours));
  const label = hours.some((h) => h > 0)
    ? t('today.byHourLabel', { hour: `${String(busiest).padStart(2, '0')}:00`, steps: hours[busiest]!.toLocaleString(i18n.language) })
    : t('today.byHourEmpty');
  return (
    <svg className="sleep-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} data-testid="today-hours">
      {hours.map((v, h) => {
        const bh = (v / max) * (H - top - bottom);
        return <rect key={h} x={h * bw + bw * 0.12} y={H - bottom - bh} width={bw * 0.76} height={bh} fill="var(--accent)" rx={1} />;
      })}
      <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="currentColor" opacity={0.35} />
      {[0, 6, 12, 18].map((h) => (
        <text key={h} x={h * bw + 1} y={H - 3} fontSize={11} fill="currentColor" opacity={0.85}>
          {String(h).padStart(2, '0')}
        </text>
      ))}
    </svg>
  );
}

/** Los últimos 7 días (hoy a la derecha, hasta ahora) contra la meta: la línea es la meta de hoy; un día que la cumplió va en verde. */
function WeekBars({ days, today, todaySteps, goal }: { days: Map<string, DayEntry>; today: string; todaySteps: number; goal: number }) {
  const { t, i18n } = useTranslation();
  const list: { day: string; steps: number; met: boolean }[] = [];
  for (let d = today, i = 0; i < 7; d = prevDay(d), i++) {
    const e = d === today ? { steps: todaySteps, goal } : days.get(d);
    list.unshift({ day: d, steps: e?.steps ?? 0, met: !!e && e.goal > 0 && e.steps >= e.goal });
  }
  const W = 340, H = 120, top = 6, bottom = 18;
  const max = Math.max(goal * 1.15, ...list.map((x) => x.steps), 1);
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  const bw = W / 7;
  const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'narrow' });
  return (
    <svg className="sleep-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={list.map((x) => `${x.day}: ${x.steps.toLocaleString(i18n.language)}`).join(', ')} data-testid="today-week-bars">
      {list.map((x, i) => (
        <g key={x.day}>
          <rect x={i * bw + bw * 0.18} y={y(x.steps)} width={bw * 0.64} height={y(0) - y(x.steps)} fill={x.met ? 'var(--ok)' : 'var(--accent)'} opacity={x.day === today ? 0.75 : 1} rx={2} />
          <text x={i * bw + bw / 2} y={H - 4} fontSize={11} fill="currentColor" opacity={0.85} textAnchor="middle">
            {x.day === today ? t('today.todayShort') : weekday(x.day)}
          </text>
        </g>
      ))}
      <line x1={0} x2={W} y1={y(goal)} y2={y(goal)} stroke="currentColor" opacity={0.5} strokeDasharray="3 3" />
    </svg>
  );
}
