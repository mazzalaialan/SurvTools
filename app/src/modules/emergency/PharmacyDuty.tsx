import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { formatDistance, KindIcon, MapLink, PhoneActions } from './parts';
import type { DutyItem, DutyNow } from './pharmacyDuty';

/** Cuántas se ven antes de «Ver todas» (las más cercanas). */
const FIRST = 6;

/**
 * «De turno ahora» en Buscar cercanos → Farmacia: las farmacias de turno del calendario del Colegio (y las abiertas las 24 horas), de la
 * más cercana a la más lejana. Sale sin conexión: el turno se calcula en el teléfono (pharmacyDuty.ts). Siempre con la fuente, el año
 * del calendario y «llamá antes de ir»: el turno puede cambiar a último momento.
 */
export function PharmacyDuty({ duties, items }: { duties: DutyNow[]; items: DutyItem[] }) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST);
  // El primero es el calendario más cercano. Con varios (localidades vecinas del conurbano) se muestran todas sus farmacias juntas. Las
  // listas «solo 24 h» suman sus farmacias pero no cuentan para el título ni el turno, salvo que no haya otra. Sin ningún calendario
  // (solo las de 24 horas de OpenStreetMap), la tarjeta sale igual, sin turno.
  const shifts = duties.filter((d) => !d.scheme.allDayOnly);
  const heads = shifts.length ? shifts : duties;
  const duty = heads[0];
  const many = heads.length > 1;
  const until = duty?.until.toLocaleString(i18n.language, { weekday: 'long', hour: '2-digit', minute: '2-digit' }) ?? '';
  const cities = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format([...new Set(heads.map((d) => d.scheme.city))]);
  const anyOsm = items.some((p) => p.osm);
  const expired = duties.find((d) => d.expired);
  const inferred = duties.find((d) => d.scheme.inferred);
  // Una línea por fuente (los calendarios del oeste del conurbano comparten fuente y calendario).
  const sources = [...new Map(duties.map((d) => [`${d.scheme.source}|${d.scheme.calendar}|${d.scheme.document ?? d.scheme.sourceUrl}`, d.scheme])).values()];
  return (
    <section className="card stack" data-testid="pharmacy-duty" aria-labelledby="pharmacy-duty-title">
      <div>
        <h2 id="pharmacy-duty-title" className="section-title" style={{ margin: 0 }}>
          {!duty ? t('emergency.duty.titleNear') : shifts.length ? t('emergency.duty.title', { city: cities }) : t('emergency.duty.titleAllDay', { city: cities })}
        </h2>
        {duty && shifts.length > 0 && (
          <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-duty-turn">
            {many ? t('emergency.duty.turnMany', { until }) : duty.closed ? t('emergency.duty.closed', { until }) : duty.scheme.today ? t('emergency.duty.turnToday', { until }) : !duty.scheme.cycle ? t('emergency.duty.turnMonth', { calendar: duty.scheme.calendar, until }) : t('emergency.duty.turn', { turn: duty.turn, until })}
          </p>
        )}
      </div>
      {expired && (
        <p className="hint" role="status" data-testid="pharmacy-duty-expired" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.expired', { calendar: expired.scheme.calendar })}
        </p>
      )}
      {inferred && (
        <p className="hint" data-testid="pharmacy-duty-inferred" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.inferred', { calendar: inferred.scheme.calendar })}
        </p>
      )}
      <ul className="list contact-list" data-testid="pharmacy-duty-list">
        {shown.map((p) => (
          <li key={`${p.name}|${p.address}`} className="contact-row">
            <KindIcon kind="pharmacy" />
            <span className="list-main">
              <span className="list-title">{p.name}</span>
              <span className="list-sub">
                {p.distance != null ? `${formatDistance(p.distance, i18n.language)} · ` : ''}
                {p.osm ? t('emergency.h24Osm') : p.allDay ? t('emergency.duty.allDay') : t('emergency.duty.onDuty')}
                {many && p.city ? ` · ${p.city}` : ''}
              </span>
              <MapLink address={`${p.address}, ${p.city}`} lat={p.lat ?? null} lon={p.lon ?? null} />
            </span>
            <span className="contact-actions">
              <PhoneActions phone={p.phone ?? ''} />
            </span>
          </li>
        ))}
      </ul>
      {items.length > FIRST && (
        <button className="btn" type="button" onClick={() => setAll((v) => !v)} data-testid="pharmacy-duty-more">
          {all ? t('emergency.duty.fewer') : t('emergency.duty.all', { count: items.length })}
        </button>
      )}
      <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-duty-source">
        {sources.map((src) => (
          <span key={src.id}>
            {t(src.allDayOnly ? 'emergency.duty.sourceAllDay' : src.today ? 'emergency.duty.sourceToday' : 'emergency.duty.source', { source: src.source, calendar: src.calendar })}{' '}
            <a href={src.document ?? src.sourceUrl} target="_blank" rel="noreferrer">
              {t(src.allDayOnly ? 'emergency.duty.allDayLink' : src.today ? 'emergency.duty.todayLink' : 'emergency.duty.calendarLink')}
            </a>
            {'. '}
          </span>
        ))}
        {anyOsm && `${t('emergency.duty.sourceOsm')} `}
        {t('emergency.duty.notice')}
      </p>
    </section>
  );
}
