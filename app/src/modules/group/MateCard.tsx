import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Navigation, Users, X } from 'lucide-react';
import { bearingDeg, cardinalOf, distanceMeters, type LatLon } from '@/core/geo/geo';
import { formatDistance } from '@/modules/emergency/parts';
import { ageText, STALE_S, type Mate } from './mates';

/** Ficha de un compañero tocado en el mapa: cuándo se lo vio, precisión, batería, distancia y rumbo, «Ir hacia acá» y ver a todos. */
export function MateCard({ mate, now, here, onClose, onCenter, testId = 'map-mate' }: { mate: Mate; now: number; here: LatLon | null; onClose: () => void; onCenter: () => void; testId?: string }) {
  const { t, i18n } = useTranslation();
  const at = new Date(mate.time * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const details = [
    `±${Math.round(mate.accuracy)} m`,
    mate.alt != null && t('group.mate.altitude', { meters: Math.round(mate.alt) }),
    mate.battery != null && t('group.mate.battery', { percent: mate.battery }),
  ].filter(Boolean);
  const go = `/orientation/go?lat=${mate.lat.toFixed(6)}&lon=${mate.lon.toFixed(6)}&name=${encodeURIComponent(mate.label)}&view=map&back=/orientation/maps`;
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <span aria-hidden style={{ display: 'inline-block', width: 12, height: 12, borderRadius: '50%', background: mate.color, marginRight: 6 }} />
          {mate.label}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }} data-testid={`${testId}-when`}>
        {t('group.mate.seen', { ago: ageText(t, now - mate.time), time: at })}
        {now - mate.time > STALE_S && ` ${t('group.mate.stale')}`}
      </p>
      <p className="hint" style={{ margin: 0 }}>
        {details.join(' · ')}
        {here && ` · ${t('group.mate.from', { distance: formatDistance(distanceMeters(here, mate), i18n.language), dir: t(`geo.cardinal.${cardinalOf(bearingDeg(here, mate))}`) })}`}
      </p>
      <div className="row-end" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn" type="button" onClick={onCenter} data-testid={`${testId}-all`}>
          <Users size={16} aria-hidden /> {t('group.mate.center')}
        </button>
        <Link className="btn primary" to={go} data-testid={`${testId}-go`}>
          <Navigation size={16} aria-hidden /> {t('group.mate.go')}
        </Link>
      </div>
    </section>
  );
}
