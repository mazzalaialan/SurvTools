import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useWakeLock } from '@/core/power/useWakeLock';
import { useSettings } from '@/core/settings/settings';
import { useRecorder } from '@/modules/tracks/recorder';
import { freshBpm, useBand } from './band';
import { appendSample, newRest, restFromSeries, zoneOf } from './hr';
import { BandControls, Beat, HeartChart, useHrZones, ZONE_COLORS } from './HeartViews';

/** Cuánto se ve en el gráfico de esta pantalla (sin grabar no se guarda nada: es solo para mirar). */
const WINDOW_S = 10 * 60;

/**
 * «Pulso en vivo» (pedido del dueño, 2026-12-02): conectar la banda y ver el pulso y la zona sin grabar un recorrido, con un gráfico de los
 * últimos 10 minutos. Los números de las zonas (máximo y reposo) se guardan acá y valen también para el resumen de cada sesión.
 */
export function HeartPage() {
  const { t } = useTranslation();
  const band = useBand();
  const recording = useRecorder((s) => s.status !== 'idle');
  const info = useHrZones();
  const { zones } = info;
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const [now, setNow] = useState(Date.now());
  const [series, setSeries] = useState<number[]>([]);
  const lastAt = useRef<number | null>(null);
  useWakeLock(band.status === 'connected');

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // Una muestra por segundo para el gráfico, solo en memoria.
  useEffect(() => {
    if (band.at === null || band.bpm === null || band.at === lastAt.current) return;
    lastAt.current = band.at;
    const s = band.at / 1000;
    setSeries((prev) => {
      const next = appendSample(prev, s, band.bpm!, 1);
      let cut = 0;
      while (cut < next.length && next[cut]! < s - WINDOW_S) cut += 2;
      return cut ? next.slice(cut) : next;
    });
  }, [band.at, band.bpm]);

  // El reposo se mide solo mirando esta pantalla sin grabar (un minuto seguido): se guarda si es más bajo que el anterior o si ese es viejo.
  useEffect(() => {
    if (recording) return;
    const measured = restFromSeries(series);
    const { hrRestSeen, hrRestSeenAt } = useSettings.getState().settings;
    if (newRest(hrRestSeen, hrRestSeenAt, measured)) void update({ hrRestSeen: measured, hrRestSeenAt: new Date().toISOString() });
  }, [series, recording, update]);

  const bpm = freshBpm(band, now);
  const z = bpm !== null && zones ? zoneOf(bpm, zones) : null;
  const num = (v: string): number | null => {
    const n = Math.round(Number(v));
    return v.trim() && n > 0 ? n : null;
  };

  return (
    <div className="stack">
      <section className="card stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <div className="row" style={{ alignItems: 'center', gap: '0.6rem' }}>
        {bpm !== null && <Beat at={band.at} size={32} />}
        <p className="live-clock" data-testid="hr-now" style={{ margin: 0, ...(z ? { color: ZONE_COLORS[z - 1] } : {}) }}>
          {bpm !== null ? bpm : '—'}
        </p>
        </div>
        <p style={{ margin: 0 }}>
          {t('training.bpm')}
          {z ? ` · ${t('heartBand.zone', { n: z })}: ${t(`tools.zones.z${z}`)}` : ''}
        </p>
        {band.noContact && <p className="hint" style={{ margin: 0 }}>{t('heartBand.noContactHint')}</p>}
        <BandControls />
      </section>

      {(band.status !== 'off' || series.length > 0) && (
        <section className="card stack" data-testid="hr-live-chart">
          <h2 className="section-title" style={{ margin: 0 }}>{t('heartBand.chartTitle')}</h2>
          {series.length >= 4 ? <HeartChart series={series} live /> : <p className="hint" style={{ margin: 0 }}>{t('heartBand.chartWaiting')}</p>}
        </section>
      )}

      {recording && (
        <p className="hint" style={{ margin: 0 }}>
          {t('heartBand.recordingNow')} <Link to="/training/live">{t('heartBand.toLive')}</Link>
        </p>
      )}

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('heartBand.zonesTitle')}</h2>
        <p className="hint" style={{ margin: 0 }} data-testid="hrb-max-info">
          {info.max ? t('heartBand.maxIs', { n: info.max, from: t(`heartBand.from.${info.maxFrom}`) }) : t('heartBand.maxNone')}
        </p>
        <p className="hint" style={{ margin: 0 }} data-testid="hrb-rest-info">
          {info.rest
            ? t('heartBand.restIs', { n: info.rest, from: info.restFrom === 'set' ? t('heartBand.from.set') : t('heartBand.from.restSeen', { date: settings.hrRestSeenAt ? new Date(settings.hrRestSeenAt).toLocaleDateString() : '' }) })
            : t('heartBand.restNone')}
        </p>
        <p className="hint" style={{ margin: 0 }}>{t('heartBand.zonesAuto')}</p>
        <div className="row wrap">
          <div className="field" style={{ flex: 1, minWidth: 110 }}>
            <label htmlFor="hrb-max">{t('tools.zones.max')}</label>
            <input id="hrb-max" className="input" inputMode="numeric" defaultValue={settings.hrMax ?? ''} placeholder={info.max && info.maxFrom !== 'set' ? String(info.max) : ''} onBlur={(e) => void update({ hrMax: num(e.target.value) })} data-testid="hrb-max" />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 110 }}>
            <label htmlFor="hrb-rest">{t('tools.zones.rest')}</label>
            <input id="hrb-rest" className="input" inputMode="numeric" defaultValue={settings.hrRest ?? ''} placeholder={info.rest && info.restFrom !== 'set' ? String(info.rest) : ''} onBlur={(e) => void update({ hrRest: num(e.target.value) })} data-testid="hrb-rest" />
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('heartBand.howTitle')}</h2>
        <p className="hint" style={{ margin: 0 }}>{t('heartBand.how')}</p>
        <p className="hint" style={{ margin: 0 }}>{t('heartBand.screenOff')}</p>
      </section>
    </div>
  );
}
