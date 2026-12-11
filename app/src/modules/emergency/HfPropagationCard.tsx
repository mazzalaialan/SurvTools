import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioTower, RefreshCw } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { useOnline } from '@/core/useOnline';
import type { LatLon } from '@/core/geo/geo';
import { BANDS, cachedHf, fetchHf, hfForecast, storeHf, type HfData, type Openness, type Reach } from './hfPropagation';

/** Con conexión, lo guardado más viejo que esto se vuelve a pedir (el servidor lee las ionosondas cada 15 min). */
const STALE_MS = 30 * 60_000;
/** Cuadradito de la grilla: abre en verde, dudosa en amarillo, cerrada vacío (app.css, .hf-cell). */
const Cell = ({ o }: { o: Openness }) => <span className="hf-cell" data-o={o} aria-hidden />;

/**
 * Propagación de HF por banda en Radio: qué bandas abren en las próximas 24 h, cerca (NVIS) o lejos (un salto de ~3000 km),
 * según las ionosondas más cercanas al lugar elegido. Necesita el servidor propio una vez; después anda sin conexión.
 */
export function HfPropagationCard({ place }: { place: LatLon | null }) {
  const { t, i18n } = useTranslation();
  const serverUrl = useSettings((s) => s.settings.serverUrl)?.trim() ?? '';
  const online = useOnline();
  const [data, setData] = useState<HfData | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reach, setReach] = useState<Reach>('near');

  const refresh = useCallback(async () => {
    if (!serverUrl) return;
    setLoading(true);
    setFailed(false);
    try {
      const fresh = await fetchHf(serverUrl);
      await storeHf(fresh);
      setData(fresh);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [serverUrl]);

  useEffect(() => {
    let cancelled = false;
    void cachedHf().then((cached) => {
      if (cancelled) return;
      setData(cached);
      if ((!cached || Date.now() - Date.parse(cached.generatedAt) > STALE_MS) && online) void refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [refresh, online]);

  const forecast = useMemo(() => (data && place ? hfForecast(data, place, Date.now()) : null), [data, place]);
  const hour = (ms: number) => new Date(ms).toLocaleTimeString(i18n.language, { hour: '2-digit' });
  const num = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });

  if (!serverUrl && !data) return null;
  return (
    <section className="card stack" aria-labelledby="hf-title" data-testid="hf-propagation">
      <h2 id="hf-title" className="section-title" style={{ margin: 0 }}>
        <RadioTower size={18} aria-hidden /> {t('hf.title')}
      </h2>
      <div className="segmented" role="group" aria-label={t('hf.reachLabel')}>
        {(['near', 'far'] as const).map((r) => (
          <button key={r} type="button" aria-pressed={reach === r} onClick={() => setReach(r)} data-testid={`hf-${r}`}>
            {t(`hf.${r}`)}
          </button>
        ))}
      </div>
      {!place && <p className="empty">{t('hf.noPlace')}</p>}
      {place && data && !forecast && <p className="empty">{t('hf.noStation')}</p>}
      {forecast && (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table className="hf-grid" data-testid="hf-grid">
              <caption className="sr-only">{t(`hf.${reach}`)}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('hf.band')}</th>
                  {forecast.hours.map((h) => (
                    <th key={h.at} scope="col">{hour(h.at)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BANDS.map((b, i) => (
                  <tr key={b.id}>
                    <th scope="row">{t('hf.meters', { m: b.id })}</th>
                    {forecast.hours.map((h) => {
                      const o = h[reach][i]!;
                      return (
                        <td key={h.at} title={t(`hf.open.${o}`)} data-o={o}>
                          <Cell o={o} />
                          <span className="sr-only">{t(`hf.open.${o}`)}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            {([2, 1, 0] as const).map((o) => (
              <span key={o} className="hf-key">
                <Cell o={o} /> {t(`hf.open.${o}`)}
              </span>
            ))}
            {t('hf.localTime')} {t(reach === 'near' ? 'hf.nowNear' : 'hf.nowFar', { mhz: num.format(reach === 'near' ? forecast.hours[0]!.foF2 : forecast.hours[0]!.muf) })}
          </p>
          <p className="hint" style={{ margin: 0 }} data-testid="hf-stations">
            {t('hf.stations', { count: forecast.stations.length, list: forecast.stations.map((s) => t('hf.station', { name: s.name, km: s.km })).join(', ') })}
            {!forecast.measured && ` ${t('hf.typical')}`}
          </p>
          <p className="hint" style={{ margin: 0 }}>{t('hf.guide')}</p>
        </>
      )}
      {failed && <p className={data ? 'hint' : 'empty'} role="status">{t(data ? 'hf.showingCached' : 'hf.noData')}</p>}
      {serverUrl && (
        <div className="weather-status">
          <span className="hint">{loading ? t('weather.loading') : data ? t('hf.read', { when: new Date(data.generatedAt).toLocaleString(i18n.language, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) }) : null}</span>
          <button className="btn" type="button" onClick={() => void refresh()} disabled={loading || !online} aria-label={t('hf.refresh')}>
            <RefreshCw size={18} /> {t('weather.refresh')}
          </button>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>{t('hf.source')}</p>
    </section>
  );
}
