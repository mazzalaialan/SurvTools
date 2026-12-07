import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { healthConnect, type HcSleep } from '../heart/healthConnect';
import { averageOf, nightsOf, recommendedHours, type Night, type StageKey } from './sleep';

/**
 * Colores de las etapas: variables de cada tema (theme.css, `--stage-*`). En el rojo nocturno son solo rojos, del más oscuro (profundo)
 * al más claro (despierto), para no perder la visión de noche; en los otros, con contraste de 3:1 o más sobre la tarjeta.
 * «Sin detalle» (dormido sin etapa) va además rayado, para no depender solo del color.
 */
export const stageColor = (k: StageKey) => `var(--stage-${k})`;
/** De arriba abajo, como el hipnograma de un laboratorio de sueño: el mismo orden en el gráfico y en la lista de etapas. */
const ROWS: StageKey[] = ['awake', 'rem', 'light', 'asleep', 'deep'];
/** Health Connect da solo los últimos 30 días antes de dar el permiso: más atrás no hay. */
const DAYS = 30;
/** Noches en las barras y en la lista (antes de «Ver todas»). */
const SHOWN = 14;

type State = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'noAccess' } | { kind: 'error' } | { kind: 'ready'; records: HcSleep[] };

/**
 * Sueño (pedido del dueño, 2026-12-07): las noches que el reloj dejó en Health Connect (Mi Fitness, por ejemplo), con sus etapas, el
 * promedio de la semana y las últimas dos semanas. Se lee del teléfono cada vez que se abre: no se guarda copia ni sale del dispositivo.
 * Solo en la APK de Android 14 o más nuevo. Mejoras de UX y diseño del 2026-12-07 (agentes vikarg-ux y vikarg-disenador).
 */
export function SleepPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  const load = useCallback(async (ask: boolean) => {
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
  // Actualizar deja los datos a la vista mientras lee (no se pierde el lugar en la página).
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load(false);
    setRefreshing(false);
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
            <button className="btn-link" type="button" onClick={() => void healthConnect.openSettings()}>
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
      {state.kind === 'ready' && <SleepData records={state.records} selected={selected} onSelect={setSelected} onRefresh={() => void refresh()} refreshing={refreshing} />}
    </div>
  );
}

interface DataProps {
  records: HcSleep[];
  selected: number | null;
  onSelect: (start: number) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

function SleepData({ records, selected, onSelect, onRefresh, refreshing }: DataProps) {
  const { t, i18n } = useTranslation();
  const profiles = useMedical((s) => s.profiles);
  const { nights, naps, ignored } = useMemo(() => nightsOf(records), [records]);
  const avg = useMemo(() => averageOf(nights), [nights]);
  const [all, setAll] = useState(false);
  const nightCard = useRef<HTMLElement>(null);
  const me = [...profiles.values()].find((p) => p.isMe);
  const age = me?.birthDate ? Math.floor((Date.now() - Date.parse(me.birthDate)) / (365.25 * 86_400_000)) : null;
  const [lo, hi] = recommendedHours(age);
  const night = nights.find((n) => n.start === selected) ?? nights[0];
  const dur = useDuration();
  const clock = (min: number) => t('sleep.clock', { time: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}` });
  const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
  // Elegir una noche abajo la muestra en la tarjeta de arriba: se lleva la vista hasta ahí (si no, el toque parece no hacer nada).
  const choose = (n: Night) => {
    onSelect(n.start);
    requestAnimationFrame(() => {
      nightCard.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nightCard.current?.focus({ preventScroll: true });
    });
  };

  if (!nights.length && !naps.length) {
    return (
      <section className="card stack">
        <p style={{ margin: 0 }}>{t('sleep.none')}</p>
        {ignored > 0 && <p className="hint" style={{ margin: 0 }}>{t('sleep.ignored', { count: ignored })}</p>}
        <div className="row-end">
          <RefreshButton onClick={onRefresh} busy={refreshing} />
        </div>
      </section>
    );
  }

  const listed = all ? nights : nights.slice(0, SHOWN);
  return (
    <>
      {night && (
        <section ref={nightCard} tabIndex={-1} className="card stack sleep-card" data-testid="sleep-night" aria-labelledby="sleep-night-title">
          <h2 id="sleep-night-title" className="section-title" style={{ margin: 0 }}>
            {night === nights[0] ? t('sleep.lastNight') : t('sleep.nightOf', { day: dayName(night.day) })}
          </h2>
          <p className="sleep-total">
            <strong data-testid="sleep-asleep">{dur(night.asleepMs)}</strong> <span>{t('sleep.asleep')}</span>
          </p>
          <p className="sleep-span">
            {t('sleep.span', { from: timeOf(night.start, i18n.language), to: timeOf(night.end, i18n.language) })}
            {' · '}
            {t('sleep.wakeUps', { count: night.wakeUps })}
          </p>
          <Hypnogram night={night} label={stagesText(night, t, dur)} />
          {night.detailed ? (
            <>
              <StageShare night={night} />
              <dl className="track-stats sleep-stages">
                {ROWS.filter((k) => night.byStage[k] > 0).map((k) => (
                  <div key={k}>
                    <dt>
                      <span className={`sleep-dot sleep-dot-${k}`} aria-hidden /> {t(`sleep.stage.${k}`)}
                    </dt>
                    <dd>
                      {dur(night.byStage[k])}
                      {share(night, k) !== null && <span className="sleep-pct"> · {share(night, k)} %</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              {night.byStage.asleep > 0 && <p className="hint" style={{ margin: 0 }}>{t('sleep.noDetailHint')}</p>}
            </>
          ) : (
            <p className="hint" style={{ margin: 0 }}>{t('sleep.noStages')}</p>
          )}
          {ignored > 0 && <p className="hint" style={{ margin: 0 }} data-testid="sleep-ignored">{t('sleep.ignored', { count: ignored })}</p>}
        </section>
      )}

      {avg && (
        <section className="card stack" aria-labelledby="sleep-avg-title" data-testid="sleep-avg">
          <h2 id="sleep-avg-title" className="section-title" style={{ margin: 0 }}>
            {t('sleep.average', { count: avg.n })}
          </h2>
          <p className="sleep-verdict" data-testid="sleep-verdict">
            {t(avg.asleepMs < lo * 3600_000 ? 'sleep.below' : avg.asleepMs > hi * 3600_000 ? 'sleep.above' : 'sleep.within', { lo, hi })}
          </p>
          <RangeStrip hours={avg.asleepMs / 3600_000} lo={lo} hi={hi} />
          <dl className="track-stats sleep-avg-grid">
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
          <p className="hint" style={{ margin: 0 }}>{t('sleep.source')}</p>
        </section>
      )}

      {nights.length > 1 && (
        <section className="card stack" aria-labelledby="sleep-weeks-title">
          <h2 id="sleep-weeks-title" className="section-title" style={{ margin: 0 }}>
            {t('sleep.lastNights')}
          </h2>
          <NightBars nights={nights.slice(0, SHOWN)} lo={lo} hi={hi} selected={night?.start ?? null} onSelect={choose} dayName={dayName} dur={dur} />
          <ol className="sleep-list" data-testid="sleep-list">
            {listed.map((n) => (
              <li key={n.start}>
                <button type="button" className="sleep-row" onClick={() => choose(n)} aria-current={n === night ? 'true' : undefined}>
                  <span>{dayName(n.day)}</span>
                  <strong>{dur(n.asleepMs)}</strong>
                </button>
              </li>
            ))}
          </ol>
          {nights.length > SHOWN && (
            <button className="btn-link" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? t('sleep.showLess') : t('sleep.showAll', { count: nights.length })}
            </button>
          )}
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
        <p className="hint" style={{ margin: 0 }}>{t('sleep.about')}</p>
        <div className="row-end wrap" style={{ alignItems: 'center' }}>
          <button className="btn-link" type="button" onClick={() => void healthConnect.openSettings()}>
            {t('training.watch.settings')}
          </button>
          <RefreshButton onClick={onRefresh} busy={refreshing} />
        </div>
      </section>
    </>
  );
}

function RefreshButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  const { t } = useTranslation();
  return (
    <button className="btn" type="button" onClick={onClick} disabled={busy} data-testid="sleep-refresh">
      <RefreshCw size={18} className={busy ? 'spin' : undefined} /> {busy ? t('sleep.refreshing') : t('sleep.refresh')}
    </button>
  );
}

const timeOf = (ms: number, lang: string) => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

/** Parte de una etapa en el sueño con etapas (profundo, liviano y REM, sin lo «sin detalle» ni lo despierto), en %; null si no corresponde. */
function share(n: Night, k: StageKey): number | null {
  if (k !== 'deep' && k !== 'light' && k !== 'rem') return null;
  const staged = n.byStage.deep + n.byStage.light + n.byStage.rem;
  return staged > 0 ? Math.round((n.byStage[k] / staged) * 100) : null;
}

/** La noche en palabras, para el lector de pantalla del gráfico. */
function stagesText(n: Night, t: (k: string) => string, dur: (ms: number) => string): string {
  return ROWS.filter((k) => n.byStage[k] > 0)
    .map((k) => `${t(`sleep.stage.${k}`)} ${dur(n.byStage[k])}`)
    .join(', ');
}

function useDuration() {
  const { t } = useTranslation();
  return (ms: number) => {
    const m = Math.round(ms / 60_000);
    return m >= 60 ? t('sleep.hm', { h: Math.floor(m / 60), m: m % 60 }) : t('sleep.m', { m });
  };
}

/** Rayado de «Sin detalle», en el color de la etapa. */
function NoDetailPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={5} height={5} fill={stageColor('asleep')} opacity={0.45} />
        <rect width={2.2} height={5} fill={stageColor('asleep')} />
      </pattern>
    </defs>
  );
}
const fillOf = (k: StageKey, patternId: string) => (k === 'asleep' ? `url(#${patternId})` : stageColor(k));

/** Proporción de cada etapa en una franja: el «de un vistazo» de la noche. */
function StageShare({ night }: { night: Night }) {
  const parts = ROWS.filter((k) => k !== 'awake' && night.byStage[k] > 0).reverse();
  return (
    <div className="sleep-share" aria-hidden>
      {parts.map((k) => (
        <span key={k} className={`sleep-share-${k}`} style={{ flex: night.byStage[k], background: k === 'asleep' ? undefined : stageColor(k) }} />
      ))}
    </div>
  );
}

/** La noche en el tiempo, una fila por etapa (con su nombre), con un trazo que une los tramos como en un estudio de sueño. */
function Hypnogram({ night, label }: { night: Night; label: string }) {
  const { t } = useTranslation();
  const W = 340, L = 74, H = 120, axis = 18;
  const used = ROWS.filter((k) => night.stages.some((s) => s.key === k));
  const rowH = (H - axis) / Math.max(1, used.length);
  const x = (ms: number) => L + ((ms - night.start) / Math.max(1, night.end - night.start)) * (W - L);
  const mid = (k: StageKey) => used.indexOf(k) * rowH + rowH / 2;
  let path = '';
  night.stages.forEach((s, i) => {
    const y = mid(s.key);
    path += i === 0 ? `M${x(s.start)} ${y}` : `V${y}`;
    path += `H${x(s.end)}`;
  });
  // Horas enteras en el eje (cada 2 h si la noche es larga).
  const ticks: number[] = [];
  const step = night.end - night.start > 8 * 3600_000 ? 2 : 1;
  const first = new Date(night.start);
  first.setMinutes(0, 0, 0);
  for (let ms = first.getTime() + 3600_000; ms < night.end; ms += 3600_000) if (new Date(ms).getHours() % step === 0) ticks.push(ms);
  return (
    <svg className="sleep-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${t('sleep.chart')}: ${label}`} data-testid="sleep-hypnogram">
      <NoDetailPattern id="sleep-nodetail-h" />
      {used.map((k) => (
        <g key={k}>
          <line x1={L} x2={W} y1={mid(k)} y2={mid(k)} stroke="currentColor" opacity={0.12} />
          <text x={0} y={mid(k) + 4} fontSize={11} fill="currentColor" opacity={0.85}>
            {t(`sleep.stage.${k}`)}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="currentColor" strokeWidth={1} opacity={0.35} />
      {night.stages.map((s, i) => {
        const r = used.indexOf(s.key);
        return <rect key={i} x={x(s.start)} y={r * rowH + 2} width={Math.max(1, x(s.end) - x(s.start))} height={rowH - 4} fill={fillOf(s.key, 'sleep-nodetail-h')} stroke="var(--surface)" strokeWidth={0.5} rx={2} />;
      })}
      {ticks.map((ms) => (
        <g key={ms}>
          <line x1={x(ms)} x2={x(ms)} y1={H - axis} y2={H - axis + 3} stroke="currentColor" opacity={0.4} />
          <text x={x(ms)} y={H - 3} fontSize={11} fill="currentColor" opacity={0.85} textAnchor="middle">
            {new Date(ms).getHours()}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Dónde cae el promedio respecto de lo recomendado: una regla de 4 a 11 h con la franja y una marca. */
function RangeStrip({ hours, lo, hi }: { hours: number; lo: number; hi: number }) {
  const W = 340, from = 4, to = 11;
  const x = (h: number) => ((Math.min(to, Math.max(from, h)) - from) / (to - from)) * W;
  return (
    <svg className="sleep-svg" viewBox={`0 0 ${W} 34`} width="100%" aria-hidden>
      <rect x={0} y={8} width={W} height={6} rx={3} fill="currentColor" opacity={0.12} />
      <rect x={x(lo)} y={8} width={x(hi) - x(lo)} height={6} fill="var(--ok, #4caf50)" opacity={0.7} />
      <circle cx={x(hours)} cy={11} r={6} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
      {[from, lo, hi, to].map((h) => (
        <text key={h} x={x(h)} y={31} fontSize={11} fill="currentColor" opacity={0.85} textAnchor={h === from ? 'start' : h === to ? 'end' : 'middle'}>
          {h} h
        </text>
      ))}
    </svg>
  );
}

interface BarsProps {
  nights: Night[];
  lo: number;
  hi: number;
  selected: number | null;
  onSelect: (n: Night) => void;
  dayName: (d: string) => string;
  dur: (ms: number) => string;
}

/** Horas dormidas de cada noche (de la más vieja a la más nueva), por etapa, con la franja recomendada. Cada columna entera se toca. */
function NightBars({ nights, lo, hi, selected, onSelect, dayName, dur }: BarsProps) {
  const { t } = useTranslation();
  const list = [...nights].reverse();
  const W = 340, H = 140, top = 6, bottom = 18, left = 26;
  const maxH = Math.max(hi + 1, ...list.map((n) => n.asleepMs / 3600_000));
  const y = (h: number) => top + (1 - h / maxH) * (H - top - bottom);
  const bw = (W - left) / list.length;
  const key = (e: KeyboardEvent, n: Night) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(n);
    }
  };
  return (
    <svg className="sleep-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={t('sleep.barsLabel', { lo, hi })} data-testid="sleep-bars">
      <NoDetailPattern id="sleep-nodetail-b" />
      <rect x={left} y={y(hi)} width={W - left} height={y(lo) - y(hi)} fill="currentColor" opacity={0.12} />
      <line x1={left} x2={W} y1={y(lo)} y2={y(lo)} stroke="currentColor" opacity={0.35} strokeDasharray="3 3" />
      {[lo, hi].map((h) => (
        <text key={h} x={0} y={y(h) + 4} fontSize={11} fill="currentColor" opacity={0.85}>
          {h} h
        </text>
      ))}
      {list.map((n, i) => {
        let acc = 0;
        const keys: StageKey[] = n.detailed ? ['deep', 'light', 'rem', 'asleep'] : ['asleep'];
        const parts = keys.map((k) => {
          const h = (k === 'asleep' && !n.detailed ? n.asleepMs : n.byStage[k]) / 3600_000;
          const r = { k, y0: y(acc + h), h: y(acc) - y(acc + h) };
          acc += h;
          return r;
        });
        const x0 = left + i * bw;
        const isSel = selected === n.start;
        return (
          <g
            key={n.start}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            aria-label={`${dayName(n.day)}: ${dur(n.asleepMs)}`}
            onClick={() => onSelect(n)}
            onKeyDown={(e) => key(e, n)}
            className="sleep-bar"
            opacity={selected === null || isSel ? 1 : 0.7}
          >
            {/* Toda la columna responde al toque, no solo la parte pintada. */}
            <rect x={x0} y={0} width={bw} height={H} fill="transparent" />
            {parts.map((p) => (
              <rect key={p.k} x={x0 + bw * 0.11} y={p.y0} width={bw * 0.78} height={Math.max(0, p.h)} fill={fillOf(p.k, 'sleep-nodetail-b')} stroke="var(--surface)" strokeWidth={1} />
            ))}
            {isSel && <rect x={x0 + bw * 0.06} y={y(acc) - 3} width={bw * 0.88} height={y(0) - y(acc) + 3} fill="none" stroke="currentColor" strokeWidth={1.5} rx={2} />}
            <text x={x0 + bw / 2} y={H - 4} fontSize={11} fill="currentColor" opacity={0.85} textAnchor="middle">
              {Number(n.day.slice(8))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
