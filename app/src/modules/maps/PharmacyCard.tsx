import { useTranslation } from 'react-i18next';
import { AlertTriangle, ExternalLink, Navigation, Pill, X } from 'lucide-react';
import { PhoneActions } from '@/modules/emergency/parts';
import type { DutyNow, DutyPointProps } from '@/modules/emergency/pharmacyDuty';

/**
 * Ficha de una farmacia tocada en la capa «Farmacias de turno» del mapa: dirección, teléfono, hasta cuándo está de turno, la fuente
 * con su calendario y los mismos avisos que Buscar cercanos (calendario vencido, ciclo deducido, lista del día). «Cómo llegar» abre
 * el recorrido en Google Maps y «Otra app», la app de navegación que elija el teléfono (enlace geo:, Waze, OsmAnd…): pedido del dueño.
 */
export function PharmacyCard({ item, lat, lon, duty, onClose, testId = 'map-pharmacy' }: { item: DutyPointProps; lat: number; lon: number; duty: DutyNow | undefined; onClose: () => void; testId?: string }) {
  const { t, i18n } = useTranslation();
  const scheme = duty?.scheme;
  const until = duty?.until.toLocaleString(i18n.language, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const coords = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${coords}&travelmode=driving`;
  const geo = `geo:${coords}?q=${coords}(${encodeURIComponent(item.name.slice(0, 80))})`;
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
      <p style={{ margin: 0 }}>{[item.address, item.city].filter(Boolean).join(', ')}</p>
      <p className="hint" style={{ margin: 0 }} data-testid={`${testId}-when`}>
        {item.osm ? t('emergency.h24Osm') : item.allDay ? t('emergency.duty.allDay') : until ? t('dutyMap.until', { until }) : t('emergency.duty.onDuty')}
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
        <a className="btn" href={directions} target="_blank" rel="noreferrer" data-testid={`${testId}-go`}>
          <Navigation size={16} aria-hidden /> {t('dutyMap.directions')}
        </a>
        <a className="btn" href={geo} title={t('emergency.openOtherTitle')} data-testid={`${testId}-other`}>
          <ExternalLink size={16} aria-hidden /> {t('dutyMap.otherApp')}
        </a>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {scheme && (
          <>
            {t(scheme.allDayOnly ? 'emergency.duty.sourceAllDay' : scheme.today ? 'emergency.duty.sourceToday' : 'emergency.duty.source', { source: scheme.source, calendar: scheme.calendar })}{' '}
            <a href={scheme.document ?? scheme.sourceUrl} target="_blank" rel="noreferrer">
              {t(scheme.allDayOnly ? 'emergency.duty.allDayLink' : scheme.today ? 'emergency.duty.todayLink' : 'emergency.duty.calendarLink')}
            </a>
            {'. '}
          </>
        )}
        {item.osm && `${t('emergency.duty.sourceOsm')} `}
        {t('emergency.duty.notice')}
      </p>
    </section>
  );
}

/** Leyenda de la capa: qué color es cada cosa, cuántas no se pudieron ubicar y de dónde salen. */
export function PharmacyLegend({ count, cities, unplaced, loaded, osm = 0 }: { count: number; cities: number; unplaced: number; loaded: boolean; osm?: number }) {
  const { t } = useTranslation();
  if (loaded && !cities && !osm) return <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-legend">{t('dutyMap.none')}</p>;
  return (
    <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-legend">
      {t('dutyMap.legend', { count: count - osm, cities })}
      {osm > 0 ? ` ${t('dutyMap.osm24', { count: osm })}` : ''}
      {unplaced > 0 ? ` ${t('dutyMap.unplaced', { count: unplaced })}` : ''} {t('emergency.duty.notice')}
    </p>
  );
}
