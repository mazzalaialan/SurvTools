import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AlertTriangle, Navigation, Pill, X } from 'lucide-react';
import { PhoneActions } from '@/modules/emergency/parts';
import type { DutyNow, DutyPointProps } from '@/modules/emergency/pharmacyDuty';

/**
 * Ficha de una farmacia tocada en la capa «Farmacias de turno» del mapa: dirección, teléfono, hasta cuándo está de turno, la fuente
 * con su calendario y los mismos avisos que Buscar cercanos (calendario vencido, ciclo deducido, lista del día). «Ir» abre la guía
 * hasta la farmacia (mapa o brújula) y vuelve al mapa.
 */
export function PharmacyCard({ item, lat, lon, duty, onClose, testId = 'map-pharmacy' }: { item: DutyPointProps; lat: number; lon: number; duty: DutyNow | undefined; onClose: () => void; testId?: string }) {
  const { t, i18n } = useTranslation();
  const scheme = duty?.scheme;
  const until = duty?.until.toLocaleString(i18n.language, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const goTo = `/orientation/go?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&name=${encodeURIComponent(item.name.slice(0, 80))}&view=map&back=${encodeURIComponent('/orientation/maps')}`;
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <Pill size={16} aria-hidden /> {item.name}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }}>{`${item.address}, ${item.city}`}</p>
      <p className="hint" style={{ margin: 0 }} data-testid={`${testId}-when`}>
        {item.allDay ? t('emergency.duty.allDay') : until ? t('dutyMap.until', { until }) : t('emergency.duty.onDuty')}
      </p>
      {duty?.expired && (
        <p className="hint" role="status" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.expired', { calendar: duty.scheme.calendar })}
        </p>
      )}
      {scheme?.inferred && (
        <p className="hint" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.inferred', { calendar: scheme.calendar })}
        </p>
      )}
      <div className="row-end" style={{ flexWrap: 'wrap', gap: 8 }}>
        <PhoneActions phone={item.phone ?? ''} testId={`${testId}-call`} />
        <Link className="btn" to={goTo} data-testid={`${testId}-go`}>
          <Navigation size={16} aria-hidden /> {t('goto.button')}
        </Link>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {scheme && (
          <>
            {t(scheme.today ? 'emergency.duty.sourceToday' : 'emergency.duty.source', { source: scheme.source, calendar: scheme.calendar })}{' '}
            <a href={scheme.document ?? scheme.sourceUrl} target="_blank" rel="noreferrer">
              {t(scheme.today ? 'emergency.duty.todayLink' : 'emergency.duty.calendarLink')}
            </a>
            {'. '}
          </>
        )}
        {t('emergency.duty.notice')}
      </p>
    </section>
  );
}

/** Leyenda de la capa: qué color es cada cosa, cuántas no se pudieron ubicar y de dónde salen. */
export function PharmacyLegend({ count, cities, unplaced, loaded }: { count: number; cities: number; unplaced: number; loaded: boolean }) {
  const { t } = useTranslation();
  if (loaded && !cities) return <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-legend">{t('dutyMap.none')}</p>;
  return (
    <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-legend">
      {t('dutyMap.legend', { count, cities })}
      {unplaced > 0 ? ` ${t('dutyMap.unplaced', { count: unplaced })}` : ''} {t('emergency.duty.notice')}
    </p>
  );
}
