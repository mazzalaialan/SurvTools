import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Sun } from 'lucide-react';
import { cachedSpaceWeather, fetchSpaceWeather, gOfKp, SPACE_STALE_MS, storeSpaceWeather, SWPC_PAGE, type SpaceWeather } from './spaceWeather';

/**
 * Color por gravedad con la paleta del clima (--scale-4 amarillo, 5 naranja, 6 rojo): la escala de la NOAA va de 1 (menor) a 5
 * (extrema); 0 queda sin color. No se usan los colores 1-3 de la paleta (celeste, azul, verde), que no dicen «peligro».
 */
const sev = (n: number) => (n <= 0 ? {} : { 'data-scale': n <= 2 ? 4 : n === 3 ? 5 : 6 });

/**
 * Clima espacial: Kp y escalas G, S y R del SWPC (NOAA). Se muestra en Meteo y en Radio (la HF es
 * lo primero que se corta). Lo último leído queda guardado para verlo sin conexión.
 */
export function SpaceWeatherCard({ testId = 'space-weather' }: { testId?: string }) {
  const { t, i18n } = useTranslation();
  const [sw, setSw] = useState<SpaceWeather | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const fresh = await fetchSpaceWeather();
      await storeSpaceWeather(fresh);
      setSw(fresh);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void cachedSpaceWeather().then((cached) => {
      if (cancelled) return;
      setSw(cached);
      if ((!cached || Date.now() - Date.parse(cached.fetchedAt) > SPACE_STALE_MS) && navigator.onLine) void refresh();
      else if (!cached) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const num = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const rows = sw
    ? ([
        ['g', sw.now.g],
        ['s', sw.now.s],
        ['r', sw.now.r],
      ] as const)
    : [];
  const worst = sw ? Math.max(sw.now.g, sw.now.r, sw.now.s) : 0;

  return (
    <section className="card stack" aria-labelledby={`${testId}-title`} data-testid={testId}>
      <h2 id={`${testId}-title`} className="section-title" style={{ margin: 0 }}>
        <Sun size={18} aria-hidden /> {t('spaceWeather.title')}
      </h2>
      {sw && (
        <>
          {sw.kp && (
            <p style={{ margin: 0 }} data-testid={`${testId}-kp`}>
              {t('spaceWeather.kpNow')}{' '}
              <strong className="lvl" {...sev(gOfKp(sw.kp.value))}>
                Kp {num.format(sw.kp.value)}
              </strong>{' '}
              <span className="hint">({when(sw.kp.at)})</span>
            </p>
          )}
          <ul className="list">
            {rows.map(([k, v]) => (
              <li key={k} className="list-row">
                <span className="list-main">
                  <span className="list-title">{t(`spaceWeather.${k}.name`)}</span>
                  <span className="list-sub">{t(`spaceWeather.${k}.effect`)}</span>
                </span>
                <strong className="lvl" data-testid={`${testId}-${k}`} {...sev(v)}>
                  {k.toUpperCase()}
                  {v} · {t(`spaceWeather.level.${v}`)}
                </strong>
              </li>
            ))}
          </ul>
          {sw.kpMax && (
            <p className="hint" style={{ margin: 0 }}>
              {t('spaceWeather.kpMax', { kp: num.format(sw.kpMax.value), when: when(sw.kpMax.at), g: sw.kpMax.g > 0 ? ` (G${sw.kpMax.g})` : '' })}
            </p>
          )}
          {sw.tomorrow && (sw.tomorrow.rMinor !== null || sw.tomorrow.s !== null) && (
            <p className="hint" style={{ margin: 0 }}>
              {t('spaceWeather.tomorrow', { rMinor: sw.tomorrow.rMinor ?? 0, rMajor: sw.tomorrow.rMajor ?? 0, s: sw.tomorrow.s ?? 0 })}
            </p>
          )}
          <p className={worst >= 3 ? '' : 'hint'} style={{ margin: 0 }}>
            {t(worst >= 3 ? 'spaceWeather.adviceStrong' : 'spaceWeather.advice')}
          </p>
        </>
      )}
      {failed && <p className={sw ? 'hint' : 'empty'} role="status">{t(sw ? 'spaceWeather.showingCached' : 'spaceWeather.noData')}</p>}
      <div className="weather-status">
        <span className="hint">{loading ? t('weather.loading') : sw ? t('spaceWeather.read', { when: when(sw.fetchedAt) }) : null}</span>
        <button className="btn" type="button" onClick={() => void refresh()} disabled={loading} aria-label={t('spaceWeather.refresh')}>
          <RefreshCw size={18} /> {t('weather.refresh')}
        </button>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {t('spaceWeather.source')}{' '}
        <a href={SWPC_PAGE} target="_blank" rel="noreferrer">
          swpc.noaa.gov
        </a>
      </p>
    </section>
  );
}
