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
export function PharmacyDuty({ duty, items }: { duty: DutyNow; items: DutyItem[] }) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST);
  const until = duty.until.toLocaleString(i18n.language, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const s = duty.scheme;
  return (
    <section className="card stack" data-testid="pharmacy-duty" aria-labelledby="pharmacy-duty-title">
      <div>
        <h2 id="pharmacy-duty-title" className="section-title" style={{ margin: 0 }}>
          {t('emergency.duty.title', { city: s.city })}
        </h2>
        <p className="hint" style={{ margin: 0 }} data-testid="pharmacy-duty-turn">
          {t('emergency.duty.turn', { turn: duty.turn, until })}
        </p>
      </div>
      {duty.expired && (
        <p className="hint" role="status" data-testid="pharmacy-duty-expired" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.expired', { calendar: s.calendar })}
        </p>
      )}
      {s.inferred && (
        <p className="hint" data-testid="pharmacy-duty-inferred" style={{ margin: 0 }}>
          <AlertTriangle size={14} aria-hidden /> {t('emergency.duty.inferred', { calendar: s.calendar })}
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
                {p.allDay ? t('emergency.duty.allDay') : t('emergency.duty.onDuty')}
              </span>
              <MapLink address={`${p.address}, ${s.city}`} lat={p.lat ?? null} lon={p.lon ?? null} />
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
        {t('emergency.duty.source', { source: s.source, calendar: s.calendar })}{' '}
        <a href={s.document ?? s.sourceUrl} target="_blank" rel="noreferrer">
          {t('emergency.duty.calendarLink')}
        </a>
        {'. '}
        {t('emergency.duty.notice')}
      </p>
    </section>
  );
}
