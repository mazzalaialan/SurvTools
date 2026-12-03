import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Bluetooth, BluetoothOff, Heart, HeartPulse } from 'lucide-react';
import { Dialog } from '@/ui/Dialog';
import { ScrubChart } from '@/ui/ScrubChart';
import { useRecorder } from '@/modules/tracks/recorder';
import { useSettings } from '@/core/settings/settings';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { hrZones, maxHrFromAge, type HrZone } from '../tools';
import { bandSupported, freshBpm, useBand } from './band';
import { heartRuns, heartSummary, zoneOf } from './hr';

/** Colores de las cinco zonas (de suave a fuerte), los mismos en la pantalla en vivo, el gráfico y las barras. */
export const ZONE_COLORS = ['#7aa6c2', '#5fae6e', '#d9b526', '#e98a2f', '#d8483b'];

/** Zonas con el máximo y el reposo de Ajustes o, si no hay máximo, el estimado por la edad de la ficha «Yo». */
export interface HrZonesInfo {
  zones: HrZone[] | null;
  /** true si el máximo no lo cargó la persona (se calculó). */
  estimated: boolean;
  max: number | null;
  rest: number | null;
  /** De dónde salen: a mano, por la edad o medido con la banda. */
  maxFrom: 'set' | 'age' | 'seen' | null;
  restFrom: 'set' | 'seen' | null;
}

/**
 * Máximo y reposo para las zonas: los cargados a mano mandan; si no, se calculan solos (pedido del dueño, 2026-12-03). El máximo es el
 * mayor entre el estimado por la edad (ficha «Yo») y el más alto medido en una sesión; el reposo, el más bajo medido en «Pulso en vivo».
 */
export function useHrZones(): HrZonesInfo {
  const st = useSettings((s) => s.settings);
  const { hrMax, hrRest, hrMaxSeen, hrRestSeen } = st;
  const profiles = useMedical((s) => s.profiles);
  return useMemo(() => {
    const me = [...profiles.values()].find((p) => p.isMe);
    const age = me?.birthDate ? Math.floor((Date.now() - Date.parse(me.birthDate)) / (365.25 * 86_400_000)) : null;
    const byAge = age ? maxHrFromAge(age) : null;
    let max: number | null = hrMax;
    let maxFrom: HrZonesInfo['maxFrom'] = hrMax ? 'set' : null;
    if (!max) {
      if (hrMaxSeen && (!byAge || hrMaxSeen > byAge)) [max, maxFrom] = [hrMaxSeen, 'seen'];
      else if (byAge) [max, maxFrom] = [byAge, 'age'];
    }
    const rest = hrRest ?? hrRestSeen ?? null;
    const restFrom: HrZonesInfo['restFrom'] = hrRest ? 'set' : hrRestSeen ? 'seen' : null;
    return { zones: max ? hrZones(max, rest) : null, estimated: maxFrom !== 'set', max, rest, maxFrom, restFrom };
  }, [hrMax, hrRest, hrMaxSeen, hrRestSeen, profiles]);
}

/** Vuelve a dibujar cada segundo (para que el pulso viejo se apague solo). */
function useSecond(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

/** Conectar, reconectando o cortar la banda, con el error si lo hubo. */
export function BandControls({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { status, error, battery, connect, reconnect, disconnect } = useBand();
  const saved = useSettings((s) => s.settings.hrBand);
  if (!bandSupported()) return <p className="hint" style={{ margin: 0 }} data-testid="hr-unsupported">{t('heartBand.unsupported')}</p>;
  const busy = status === 'connecting';
  return (
    <div className="stack" style={{ gap: '0.4rem' }}>
      <div className="row wrap">
        {status === 'off' && saved && (
          <button className="btn" type="button" onClick={() => void reconnect()} data-testid="hr-reconnect">
            <Bluetooth size={18} /> {t('heartBand.reconnect', { name: saved.name || t('heartBand.band') })}
          </button>
        )}
        {(status === 'off' || busy) && (
          <button className={saved ? 'btn' : 'btn btn-primary'} type="button" disabled={busy} onClick={() => void connect()} data-testid="hr-connect">
            <HeartPulse size={18} /> {busy ? t('heartBand.connecting') : saved ? t('heartBand.other') : t('heartBand.connect')}
          </button>
        )}
        {(status === 'connected' || status === 'reconnecting') && (
          <button className="btn" type="button" onClick={() => void disconnect()} data-testid="hr-disconnect">
            <BluetoothOff size={18} /> {t('heartBand.disconnect')}
          </button>
        )}
        {!compact && status === 'off' && saved && (
          <button className="btn" type="button" onClick={() => void disconnect(true)} data-testid="hr-forget">
            {t('heartBand.forget')}
          </button>
        )}
      </div>
      {status === 'reconnecting' && <p className="hint" style={{ margin: 0 }} data-testid="hr-reconnecting">{t('heartBand.reconnecting')}</p>}
      {status === 'connected' && !compact && (
        <p className="hint" style={{ margin: 0 }}>
          {t('heartBand.connected', { name: saved?.name || t('heartBand.band') })}
          {battery !== null ? ` · ${t('heartBand.battery', { pct: battery })}` : ''}
        </p>
      )}
      {error && error !== 'cancelled' && <p className="hint" style={{ margin: 0 }} role="alert" data-testid="hr-error">{t(`heartBand.error.${error}`)}</p>}
    </div>
  );
}

/** El pulso de ahora para la pantalla en vivo de una sesión: número, zona y, sin banda, el botón para conectarla. */
export function LiveHeartTile() {
  const { t } = useTranslation();
  const band = useBand();
  const now = useSecond(band.status !== 'off');
  const { zones } = useHrZones();
  const [open, setOpen] = useState(false);
  const bpm = freshBpm(band, now);
  if (band.status === 'off') {
    return (
      <div className="live-tile" style={{ gridColumn: '1 / -1' }}>
        <span className="live-label">{t('heartBand.pulse')}</span>
        <BandControls compact />
      </div>
    );
  }
  const z = bpm !== null && zones ? zoneOf(bpm, zones) : null;
  return (
    <>
      <button
        type="button"
        className="live-tile live-tile-btn"
        style={{ gridColumn: '1 / -1', ...(z ? { boxShadow: `inset 6px 0 0 ${ZONE_COLORS[z - 1]}` } : {}) }}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-testid="live-hr"
      >
        <span className="live-label">
          {t('heartBand.pulse')}
          {z ? ` · ${t('heartBand.zone', { n: z })}` : ''}
        </span>
        <span className="live-value" data-testid="live-hr-value">
          {bpm !== null && <Beat at={band.at} size={18} />}
          {bpm !== null ? `${bpm} ${t('training.bpm')}` : band.noContact ? t('heartBand.noContact') : band.status === 'reconnecting' ? t('heartBand.lost') : '—'}
        </span>
      </button>
      {open && <LiveHeartDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Detalle del pulso durante la sesión (pedido del dueño, 2026-12-03: tocar el pulso en la pantalla en vivo): el de ahora con su zona, el
 * gráfico de toda la sesión con el tiempo en cada zona, y la banda (batería, cortar).
 */
function LiveHeartDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const band = useBand();
  const now = useSecond(true);
  const { zones } = useHrZones();
  const series = useRecorder((s) => s.track?.heart);
  const bpm = freshBpm(band, now);
  const z = bpm !== null && zones ? zoneOf(bpm, zones) : null;
  const zone = z && zones ? zones[z - 1]! : null;
  return (
    <Dialog title={t('heartBand.sessionTitle')} onClose={onClose}>
      <div className="row" style={{ alignItems: 'center', gap: '0.6rem' }} data-testid="hr-detail">
        {bpm !== null && <Beat at={band.at} size={28} />}
        <span className="live-value" style={zone ? { color: ZONE_COLORS[zone.n - 1] } : undefined}>
          {bpm !== null ? `${bpm} ${t('training.bpm')}` : '—'}
        </span>
      </div>
      {zone && (
        <p className="hint" style={{ margin: 0 }}>
          {t('heartBand.zone', { n: zone.n })}: {t(`tools.zones.z${zone.n}`)} ({zone.fromBpm}–{zone.toBpm} {t('training.bpm')})
        </p>
      )}
      {series && series.length >= 4 ? <HeartChart series={series} /> : <p className="hint" style={{ margin: 0 }}>{t('heartBand.chartWaiting')}</p>}
      <BandControls compact />
    </Dialog>
  );
}

/**
 * Corazón que late con cada lectura nueva de la banda (pedido del dueño, 2026-12-03: si el pulso no cambia, no se notaba que seguía
 * llegando). El `key` con la hora de la lectura reinicia la animación cada vez.
 */
export function Beat({ at, size = 20 }: { at: number | null; size?: number }) {
  if (at === null) return null;
  return <Heart key={at} size={size} fill="currentColor" className="hr-beat" aria-hidden data-testid="hr-beat" />;
}

const fmtMin = (s: number) => {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};

/** Gráfico del pulso en el tiempo (los huecos sin banda quedan cortados) y el tiempo en cada zona. Al tocarlo, el pulso de ese momento. */
export function HeartChart({ series, live = false }: { series: number[] | undefined; live?: boolean }) {
  const { t, i18n } = useTranslation();
  const info = useHrZones();
  const { zones, estimated } = info;
  const chart = useMemo(() => {
    const runs = heartRuns(series);
    const pts = runs.flat();
    if (pts.length < 2) return null;
    const t0 = pts[0]![0], t1 = pts.at(-1)![0];
    const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
    const min = Math.max(30, lo - 5), max = hi + 5;
    const W = 300, H = 80;
    const x = (s: number) => ((s - t0) / Math.max(1, t1 - t0)) * W;
    const y = (b: number) => H - ((b - min) / Math.max(1, max - min)) * (H - 6) - 3;
    const bands = zones ? zones.map((z) => ({ n: z.n, y0: y(Math.min(max, z.toBpm)), y1: y(Math.max(min, z.fromBpm)) })).filter((b) => b.y1 > b.y0) : [];
    const lines = runs.filter((r) => r.length > 1).map((r) => r.map(([s, b]) => `${x(s).toFixed(1)},${y(b).toFixed(1)}`).join(' '));
    return { lines, min: lo, max: hi, t0, spanS: t1 - t0, bands, pts, xy: pts.map(([s, b]) => ({ x: x(s), y: y(b) })) };
  }, [series, zones]);
  const sum = useMemo(() => heartSummary(series, zones), [series, zones]);
  if (!chart || !sum) return null;
  return (
    <figure className="track-profile" data-testid="hr-chart" style={{ margin: 0 }}>
      <ScrubChart
        points={chart.xy}
        label={t('heartBand.chart')}
        testId="hr-chart"
        readout={(i) => {
          const [s, bpm] = chart.pts[i]!;
          const clock = new Date(s * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
          const text = live ? t('heartBand.atLive', { bpm, clock }) : t('heartBand.at', { bpm, clock, time: fmtMin(s - chart.t0) });
          return zones ? `${text} · ${t('heartBand.zone', { n: zoneOf(bpm, zones) })}` : text;
        }}
        caption={t(live ? 'heartBand.rangeLive' : 'heartBand.range', { min: chart.min, max: chart.max, avg: sum.avg, time: fmtMin(chart.spanS) })}
      >
        {chart.bands.map((b) => (
          <rect key={b.n} x={0} width={300} y={b.y0} height={b.y1 - b.y0} fill={ZONE_COLORS[b.n - 1]} opacity={0.14} />
        ))}
        {chart.lines.map((l, i) => (
          <polyline key={i} points={l} fill="none" stroke="#d8483b" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        ))}
      </ScrubChart>
      {sum.zoneS && zones && (
        <div className="stack" style={{ gap: '0.2rem', marginTop: '0.4rem' }} data-testid="hr-zone-bars">
          {zones.map((z, i) => {
            const s = sum.zoneS![i]!;
            const pct = sum.coveredS ? Math.round((s / sum.coveredS) * 100) : 0;
            return (
              <div key={z.n} className="row" style={{ gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ minWidth: '7.5rem' }}>
                  {t('heartBand.zone', { n: z.n })} ({z.fromBpm}–{z.toBpm})
                </span>
                <span style={{ flex: 1, background: 'var(--surface-2, rgba(127,127,127,0.15))', borderRadius: 4, height: 10, overflow: 'hidden' }}>
                  <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: ZONE_COLORS[i] }} />
                </span>
                <span style={{ minWidth: '5.5rem', textAlign: 'right' }}>
                  {fmtMin(s)} · {pct} %
                </span>
              </div>
            );
          })}
          {estimated && (
            <p className="hint" style={{ margin: 0 }}>
              {t('heartBand.maxIs', { n: info.max, from: t(`heartBand.from.${info.maxFrom}`) })} <Link to="/training/heart">{t('heartBand.zonesSet')}</Link>
            </p>
          )}
        </div>
      )}
    </figure>
  );
}
