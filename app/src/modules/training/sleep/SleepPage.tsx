import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { healthConnect, type HcSleep } from '../heart/healthConnect';
import { averageOf, nightsOf, recommendedHours, type Night, type StageKey } from './sleep';

/** Colores de las etapas (fijos, como los de las zonas de pulso: se leen en los tres temas). */
export const STAGE_COLORS: Record<StageKey, string> = { deep: '#3f5fbf', light: '#7fa8e0', rem: '#a173d6', asleep: '#6f93b8', awake: '#e3a33b' };
const STAGE_ORDER: StageKey[] = ['deep', 'light', 'rem', 'asleep', 'awake'];
/** Health Connect da solo los últimos 30 días antes de dar el permiso: más atrás no hay. */
const DAYS = 30;

type State = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'noAccess' } | { kind: 'error' } | { kind: 'ready'; records: HcSleep[] };

/**
 * Sueño (pedido del dueño, 2026-12-07): las noches que el reloj dejó en Health Connect (Mi Fitness, por ejemplo), con sus etapas, el
 * promedio de la semana y las últimas dos semanas. Se lee del teléfono cada vez que se abre: no se guarda copia ni sale del dispositivo.
 * Solo en la APK de Android 14 o más nuevo.
 */
export function SleepPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async (ask: boolean) => {
    setState({ kind: 'loading' });
    try {
      let st = await healthConnect.status();
      if (!st.available) return setState({ kind: 'unavailable' });
      if (st.permissions?.sleep !== 'granted' && ask) st = await healthConnect.requestSleep();
      if (st.permissions?.sleep !== 'granted') return setState({ kind: 'noAccess' });
      const now = Date.now();
      setState({ kind: 'ready', records: await healthConnect.sleep(now - DAYS * 86_400_000, now) });
    } catch {
      setState({ kind: 'error' });
    }
  }, []);
  useEffect(() => {
    void load(false);
  }, [load]);

  return (
    <div className="stack">
      <h1 className="page-title">{t('sleep.title')}</h1>
      {state.kind === 'loading' && <p className="hint">{t('sleep.loading')}</p>}
      {state.kind === 'unavailable' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('sleep.unavailable')}</p>
        </section>
      )}
      {state.kind === 'noAccess' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('sleep.intro')}</p>
          <div className="row-end wrap">
            <button className="btn" type="button" onClick={() => void healthConnect.openSettings()}>
              {t('training.watch.settings')}
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void load(true)} data-testid="sleep-allow">
              {t('sleep.allow')}
            </button>
          </div>
        </section>
      )}
      {state.kind === 'error' && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t('training.watch.error')}</p>
        </section>
      )}
      {state.kind === 'ready' && <SleepData records={state.records} selected={selected} onSelect={setSelected} onRefresh={() => void load(false)} />}
    </div>
  );
}

function SleepData({ records, selected, onSelect, onRefresh }: { records: HcSleep[]; selected: string | null; onSelect: (day: string) => void; onRefresh: () => void }) {
  const { t, i18n } = useTranslation();
  const profiles = useMedical((s) => s.profiles);
  const { nights, naps, ignored } = useMemo(() => nightsOf(records), [records]);
  const avg = useMemo(() => averageOf(nights), [nights]);
  const me = [...profiles.values()].find((p) => p.isMe);
  const age = me?.birthDate ? Math.floor((Date.now() - Date.parse(me.birthDate)) / (365.25 * 86_400_000)) : null;
  const [lo, hi] = recommendedHours(age);
  const night = nights.find((n) => n.day === selected) ?? nights[0];
  const dur = useDuration();
  const clock = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
  const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });

  if (!nights.length && !naps.length) {
    return (
      <section className="card stack">
        <p style={{ margin: 0 }}>{t('sleep.none')}</p>
        <div className="row-end">
          <RefreshButton onClick={onRefresh} />
        </div>
      </section>
    );
  }

  return (
    <>
      {night && (
        <section className="card stack" data-testid="sleep-night" aria-labelledby="sleep-night-title">
          <h2 id="sleep-night-title" className="section-title" style={{ margin: 0 }}>
            {night === nights[0] ? t('sleep.lastNight') : t('sleep.nightOf', { day: dayName(night.day) })}
          </h2>
          <p className="sleep-total" style={{ margin: 0 }}>
            <strong data-testid="sleep-asleep">{dur(night.asleepMs)}</strong> <span className="hint">{t('sleep.asleep')}</span>
          </p>
          <p className="hint" style={{ margin: 0 }}>
            {t('sleep.span', { from: timeOf(night.start, i18n.language), to: timeOf(night.end, i18n.language) })}
            {' · '}
            {t('sleep.wakeUps', { count: night.wakeUps })}
          </p>
          <Hypnogram night={night} />
          {night.detailed ? (
            <dl className="track-stats">
              {STAGE_ORDER.filter((k) => night.byStage[k] > 0).map((k) => (
                <div key={k}>
                  <dt>
                    <span className="sleep-dot" style={{ background: STAGE_COLORS[k] }} aria-hidden /> {t(`sleep.stage.${k}`)}
                  </dt>
                  <dd>
                    {dur(night.byStage[k])}
                    {k !== 'awake' && night.asleepMs > 0 && <span className="hint"> · {Math.round((night.byStage[k] / night.asleepMs) * 100)} %</span>}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="hint" style={{ margin: 0 }}>{t('sleep.noStages')}</p>
          )}
        </section>
      )}

      {avg && (
        <section className="card stack" aria-labelledby="sleep-avg-title" data-testid="sleep-avg">
          <h2 id="sleep-avg-title" className="section-title" style={{ margin: 0 }}>
            {t('sleep.average', { count: avg.n })}
          </h2>
          <dl className="track-stats">
            <div>
              <dt>{t('sleep.asleepAvg')}</dt>
              <dd>{dur(avg.asleepMs)}</dd>
            </div>
            <div>
              <dt>{t('sleep.bedAvg')}</dt>
              <dd>{clock(avg.bedMin)}</dd>
            </div>
            <div>
              <dt>{t('sleep.wakeAvg')}</dt>
              <dd>{clock(avg.wakeMin)}</dd>
            </div>
            {avg.deepShare !== null && (
              <div>
                <dt>{t('sleep.stage.deep')}</dt>
                <dd>{Math.round(avg.deepShare * 100)} %</dd>
              </div>
            )}
            {avg.remShare !== null && (
              <div>
                <dt>{t('sleep.stage.rem')}</dt>
                <dd>{Math.round(avg.remShare * 100)} %</dd>
              </div>
            )}
          </dl>
          <p className="hint" style={{ margin: 0 }}>
            {t(avg.asleepMs < lo * 3600_000 ? 'sleep.below' : avg.asleepMs > hi * 3600_000 ? 'sleep.above' : 'sleep.within', { lo, hi })} {t('sleep.source')}
          </p>
        </section>
      )}

      {nights.length > 1 && (
        <section className="card stack" aria-labelledby="sleep-weeks-title">
          <h2 id="sleep-weeks-title" className="section-title" style={{ margin: 0 }}>
            {t('sleep.lastNights')}
          </h2>
          <NightBars nights={nights.slice(0, 14)} lo={lo} hi={hi} selected={night?.day ?? null} onSelect={onSelect} dayName={dayName} />
          <ol className="splits" data-testid="sleep-list">
            {nights.map((n) => (
              <li key={n.start}>
                <button className="btn-link" type="button" onClick={() => onSelect(n.day)} aria-pressed={n === night}>
                  {dayName(n.day)}
                </button>
                <strong>{dur(n.asleepMs)}</strong>
              </li>
            ))}
          </ol>
        </section>
      )}

      {naps.length > 0 && (
        <section className="card stack" aria-labelledby="sleep-naps-title">
          <h2 id="sleep-naps-title" className="section-title" style={{ margin: 0 }}>
            {t('sleep.naps')}
          </h2>
          <ol className="splits">
            {naps.map((n) => (
              <li key={n.start}>
                <span>
                  {dayName(n.day)} · {timeOf(n.start, i18n.language)}
                </span>
                <strong>{dur(n.asleepMs)}</strong>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="card stack">
        <p className="hint" style={{ margin: 0 }}>
          {t('sleep.about')}
          {ignored > 0 && ` ${t('sleep.ignored', { count: ignored })}`}
        </p>
        <div className="row-end wrap">
          <button className="btn" type="button" onClick={() => void healthConnect.openSettings()}>
            {t('training.watch.settings')}
          </button>
          <RefreshButton onClick={onRefresh} />
        </div>
      </section>
    </>
  );
}

function RefreshButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button className="btn" type="button" onClick={onClick}>
      <RefreshCw size={18} /> {t('sleep.refresh')}
    </button>
  );
}

const timeOf = (ms: number, lang: string) => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

function useDuration() {
  const { t } = useTranslation();
  return (ms: number) => {
    const m = Math.round(ms / 60_000);
    return m >= 60 ? t('sleep.hm', { h: Math.floor(m / 60), m: m % 60 }) : t('sleep.m', { m });
  };
}

/** La noche en el tiempo: una franja por etapa, de arriba (despierto) a abajo (profundo), como el hipnograma de un laboratorio de sueño. */
function Hypnogram({ night }: { night: Night }) {
  const { t, i18n } = useTranslation();
  const W = 320, H = 96, rows: StageKey[] = ['awake', 'rem', 'light', 'asleep', 'deep'];
  const used = rows.filter((k) => night.stages.some((s) => s.key === k));
  const rowH = (H - 14) / Math.max(1, used.length);
  const x = (ms: number) => ((ms - night.start) / Math.max(1, night.end - night.start)) * W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t('sleep.chart')} data-testid="sleep-hypnogram">
      {night.stages.map((s, i) => {
        const r = used.indexOf(s.key);
        return <rect key={i} x={x(s.start)} y={r * rowH} width={Math.max(0.5, x(s.end) - x(s.start))} height={rowH - 2} fill={STAGE_COLORS[s.key]} rx={1} />;
      })}
      <text x={0} y={H - 2} fontSize={10} fill="currentColor" opacity={0.7}>
        {timeOf(night.start, i18n.language)}
      </text>
      <text x={W} y={H - 2} fontSize={10} fill="currentColor" opacity={0.7} textAnchor="end">
        {timeOf(night.end, i18n.language)}
      </text>
    </svg>
  );
}

/** Horas dormidas de cada noche (de la más vieja a la más nueva), por etapa, con la franja recomendada. Tocar una barra la abre arriba. */
function NightBars({ nights, lo, hi, selected, onSelect, dayName }: { nights: Night[]; lo: number; hi: number; selected: string | null; onSelect: (d: string) => void; dayName: (d: string) => string }) {
  const { t } = useTranslation();
  const list = [...nights].reverse();
  const W = 320, H = 120, top = 4, bottom = 16;
  const maxH = Math.max(hi + 1, ...list.map((n) => n.asleepMs / 3600_000));
  const y = (h: number) => top + (1 - h / maxH) * (H - top - bottom);
  const bw = W / list.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t('sleep.barsLabel', { lo, hi })} data-testid="sleep-bars">
      <rect x={0} y={y(hi)} width={W} height={y(lo) - y(hi)} fill="currentColor" opacity={0.08} />
      {[lo, hi].map((h) => (
        <text key={h} x={W - 2} y={y(h) - 2} fontSize={9} fill="currentColor" opacity={0.6} textAnchor="end">
          {h} h
        </text>
      ))}
      {list.map((n, i) => {
        let acc = 0;
        const parts = (n.detailed ? (['deep', 'light', 'rem', 'asleep'] as StageKey[]) : (['asleep'] as StageKey[])).map((k) => {
          const h = (k === 'asleep' && !n.detailed ? n.asleepMs : n.byStage[k]) / 3600_000;
          const r = { k, y0: y(acc + h), h: y(acc) - y(acc + h) };
          acc += h;
          return r;
        });
        return (
          <g key={n.start} onClick={() => onSelect(n.day)} style={{ cursor: 'pointer' }} opacity={selected === null || selected === n.day ? 1 : 0.55}>
            <title>{dayName(n.day)}</title>
            {parts.map((p) => (
              <rect key={p.k} x={i * bw + bw * 0.15} y={p.y0} width={bw * 0.7} height={Math.max(0, p.h)} fill={STAGE_COLORS[p.k]} />
            ))}
            <text x={i * bw + bw / 2} y={H - 4} fontSize={9} fill="currentColor" opacity={0.7} textAnchor="middle">
              {Number(n.day.slice(8))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
