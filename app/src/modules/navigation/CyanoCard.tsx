import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { PickedPlace } from '@/modules/waypoints/PlacePicker';
import { usePlaceCountries } from '@/modules/emergency/usePlaceCountry';
import { CYANO_SOURCES, CYANO_RADIUS_KM, cyanoDataDate, cyanoPoints, cyanoStale, isAlert, isCaution, nearbyCyano, useCyano, type CyanoLevel } from './cyano';
import { useCountryHelp } from '@/modules/firstAid/guides/CountryCalls';

const LEVEL_CLASS: Record<CyanoLevel, string> = { VERDE: 'river-ok', AMARILLO: 'river-alert', NARANJA: 'river-evac', ROJO: 'river-evac', 'SIN DATOS': 'hint' };
const LEVEL_KEY: Record<CyanoLevel, string> = { VERDE: 'green', AMARILLO: 'yellow', NARANJA: 'orange', ROJO: 'red', 'SIN DATOS': 'none' };

/** Enlaces oficiales para ver el estado del agua (los de Uruguay no se leen solos: se abren en el sitio del organismo). */
const LINKS = [
  { key: 'pba', url: 'https://www.minfra.gba.gob.ar/visorciano/visorciano.html' },
  { key: 'montevideo', url: 'https://montevideo.gub.uy/estado-de-playas-de-montevideo' },
  { key: 'aic', url: 'https://www.aic.gob.ar/sitio/novedades-inicio' },
  { key: 'uruguay', url: 'https://www.gub.uy/ministerio-ambiente/comunicacion/comunicados' },
  { key: 'oan', url: 'https://www.ambiente.gub.uy/visualizador/index.php?vis=reportes' },
  { key: 'caru', url: 'https://caru.org.uy/nuevositio/' },
] as const;

/** Guías oficiales de las que sale «qué hacer» (sin licencia declarada: se citan con el enlace). */
const GUIDES = [
  { key: 'pba', url: 'https://www.gba.gob.ar/comirec/noticias/comunicado_alerta_ante_floraciones_de_cianobacterias' },
  { key: 'uyAmbiente', url: 'https://www.gub.uy/ministerio-ambiente/politicas-y-gestion/recomendaciones-ante-presencia-floraciones-cianobacterias' },
  { key: 'uyMsp', url: 'https://www.gub.uy/ministerio-salud-publica/comunicacion/publicaciones/cianobacterias-floraciones-algales' },
] as const;

/**
 * Cianobacterias cerca del lugar elegido: el cianosemáforo de la Provincia de Buenos Aires y las playas de Montevideo (vía el servidor propio), como aviso
 * informativo con el texto del organismo tal cual y la fecha del dato, y la guía «qué hacer ante una floración», que se ve siempre,
 * también sin conexión ni servidor. Aparece en Argentina y Uruguay (o a menos de 50 km de sus fronteras).
 */
export function CyanoCard({ place }: { place: PickedPlace | null }) {
  const { t, i18n } = useTranslation();
  const help = useCountryHelp();
  const { country, near } = usePlaceCountries(place);
  const relevant = country === 'AR' || country === 'UY' || near.includes('AR') || near.includes('UY');
  const { data, state, server } = useCyano(relevant);
  const points = useMemo(() => cyanoPoints(data), [data]);
  const list = useMemo(() => (place ? nearbyCyano(points, place.lat, place.lon) : []), [points, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  // Las fuentes que importan acá: las de los puntos cercanos o, si no hay ninguno, todas las que llegaron.
  const shown = CYANO_SOURCES.filter((k) => data?.[k] && (list.length === 0 || list.some((n) => n.point.src === k)));
  if (!relevant) return null;
  const km = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const fmtDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(i18n.language);
  const alerts = list.filter((n) => isAlert(n.point.level));
  const cautions = list.filter((n) => isCaution(n.point.level));
  const savedAt = data && Math.max(...CYANO_SOURCES.map((k) => (data[k] ? Date.parse(data[k]!.fetchedAt) : 0)));
  return (
    <section className="card stack" aria-labelledby="cyano-title" data-testid="cyano-card">
      <h2 id="cyano-title" className="section-title" style={{ margin: 0 }}>
        {t('navigation.cyano.title')}
      </h2>
      <p className="hint" style={{ margin: 0 }}>
        {t('navigation.cyano.intro', { km: CYANO_RADIUS_KM })}
      </p>
      {alerts.length > 0 && (
        <p className="warning-box" role="alert" style={{ margin: 0, borderLeftColor: 'var(--danger)' }} data-testid="cyano-alert">
          <strong>{t('navigation.cyano.alertTitle')}</strong> {t('navigation.cyano.alertText', { count: alerts.length })}
        </p>
      )}
      {cautions.length > 0 && (
        <p className="warning-box" style={{ margin: 0 }} data-testid="cyano-caution">
          <strong>{t('navigation.cyano.cautionTitle')}</strong> {t('navigation.cyano.cautionText', { count: cautions.length })}
        </p>
      )}
      {!server && !data && (
        <p className="hint" data-testid="cyano-needs-server">
          {t('navigation.cyano.needsServer')}
        </p>
      )}
      {state === 'loading' && !data && <p className="hint">{t('navigation.cyano.loading')}</p>}
      {state === 'error' && (
        <p className={data ? 'hint' : 'error'} data-testid="cyano-offline">
          {data && savedAt ? t('navigation.cyano.offlineSaved', { when: new Date(savedAt).toLocaleString(i18n.language) }) : t('navigation.cyano.error')}
        </p>
      )}
      {shown.map((k) => {
        const st = data![k]!;
        const d = cyanoDataDate(st);
        return d && cyanoStale(st) ? (
          <p key={k} className="warning-box" style={{ margin: 0 }} data-testid="cyano-stale">
            {t('navigation.cyano.stale', { date: fmtDay(d), source: t(`navigation.cyano.link.${k}`) })}
          </p>
        ) : null;
      })}
      {data && place && list.length === 0 && (
        <p className="hint" data-testid="cyano-none">
          {t('navigation.cyano.none', { km: CYANO_RADIUS_KM })}
        </p>
      )}
      {list.length > 0 && (
        <ul className="list" data-testid="cyano-list">
          {list.map(({ point: p, km: dist }) => (
            <li key={`${p.municipio}|${p.punto}|${p.lat}`} className="list-row river-row" data-testid="cyano-point">
              <span className="list-main">
                <span className="list-title">
                  {p.punto} <span className="hint">· {p.municipio}</span>
                </span>
                <span className="list-sub">
                  {t('navigation.cyano.distance', { km: km.format(dist) })}
                  {p.approx ? ` ${t('navigation.cyano.approx')}` : ''} · {p.text}
                </span>
                {/* Qué quiere decir el color, como lo explica la provincia (Montevideo ya trae el estadío en el texto). */}
                {p.src === 'pba' && p.level !== 'SIN DATOS' && (
                  <span className="list-sub" data-testid="cyano-meaning">
                    {t(`navigation.cyano.levelMeaning.${LEVEL_KEY[p.level]}`)}
                  </span>
                )}
              </span>
              <span className="list-end river-level">
                <span className={`chip-state ${LEVEL_CLASS[p.level]}`}>{t(`navigation.cyano.level.${LEVEL_KEY[p.level]}`)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <details>
          <summary>{t('navigation.cyano.levelsTitle')}</summary>
          <ul className="stack" style={{ margin: 0, paddingLeft: 18 }}>
            {(['red', 'orange', 'yellow', 'green'] as const).map((k) => (
              <li key={k} className="hint">
                {t(`navigation.cyano.levelMeaning.${k}`)}
              </li>
            ))}
            {list.some((n) => n.point.src === 'montevideo') && <li className="hint">{t('navigation.cyano.mvdLevels')}</li>}
          </ul>
        </details>
      )}
      <details data-testid="cyano-guide" open={alerts.length > 0}>
        <summary>{t('navigation.cyano.guideTitle')}</summary>
        <ul className="stack" style={{ margin: 0, paddingLeft: 18 }}>
          {(['look', 'noSwim', 'kids', 'animals', 'noDrink', 'boil', 'fish', 'wash', 'symptoms'] as const).map((k) => (
            <li key={k}>{k === 'boil' ? <strong>{t(`navigation.cyano.guide.${k}`)}</strong> : t(`navigation.cyano.guide.${k}`, { medical: help.medical })}</li>
          ))}
        </ul>
        <p className="hint" style={{ marginBottom: 0 }}>
          {t('navigation.cyano.guideSources')}{' '}
          {GUIDES.map((g, i) => (
            <span key={g.key}>
              {i > 0 && ' · '}
              <a href={g.url} target="_blank" rel="noreferrer">
                {t(`navigation.cyano.guideSource.${g.key}`)}
              </a>
            </span>
          ))}
        </p>
      </details>
      <p className="hint" style={{ margin: 0 }}>
        {t('navigation.cyano.linksTitle')}{' '}
        {LINKS.map((l, i) => (
          <span key={l.key}>
            {i > 0 && ' · '}
            <a href={l.url} target="_blank" rel="noreferrer">
              {t(`navigation.cyano.link.${l.key}`)}
            </a>
          </span>
        ))}
      </p>
      {(shown.length ? shown : (['pba'] as const)).map((k) => {
        const d = data?.[k] ? cyanoDataDate(data[k]!) : null;
        return (
          <p key={k} className="hint" style={{ margin: 0 }} data-testid="cyano-source">
            {t(`navigation.cyano.sourceText.${k}`)}
            {d && ` ${t('navigation.cyano.dataDate', { date: fmtDay(d) })}`}
          </p>
        );
      })}
    </section>
  );
}
