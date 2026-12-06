import { useTranslation } from 'react-i18next';
import { Footprints, Navigation, X } from 'lucide-react';
import { TRAILS_CREDIT, type TrailProps } from './trails';

/** Ficha de un sendero tocado en el mapa: nombre, de quién es (según OSM), dificultad, huella y largo. */
export function TrailCard({
  trail,
  onClose,
  onFollow,
  busy = false,
  testId = 'map-trail',
}: {
  trail: TrailProps;
  onClose: () => void;
  /** Seguir el sendero como un track (lo guarda en Tracks y abre la pantalla de seguimiento). */
  onFollow?: () => void;
  busy?: boolean;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const km = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(trail.km);
  const facts = [
    t(`trails.kind.${trail.k}`),
    trail.o ? t('trails.operator', { operator: trail.o }) : null,
    trail.sac ? t(`trails.sac.${trail.sac}`) : null,
    trail.vis ? t(`trails.vis.${trail.vis}`) : null,
    t('trails.km', { km }),
  ].filter(Boolean);
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <Footprints size={16} aria-hidden /> {trail.n ?? t('trails.unnamed')}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }}>{facts.join(' · ')}</p>
      {onFollow && (
        <div className="row-end">
          <button className="btn" type="button" onClick={onFollow} disabled={busy}>
            <Navigation size={18} aria-hidden /> {busy ? t('trails.preparing') : t('trails.follow')}
          </button>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {t('trails.note')} {TRAILS_CREDIT}
      </p>
    </section>
  );
}
