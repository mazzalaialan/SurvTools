import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import type { InsurancePhone } from '@/core/model/types';
import { PhoneActions } from '@/modules/emergency/parts';
import { officialInsurer, type OfficialPhone } from './insurers';

const digits = (s: string) => s.replace(/\D/g, '');
const fmtDay = (iso: string) => iso.split('-').reverse().join('/');
const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');
/** Cómo queda guardado en los teléfonos de la persona: el nombre de la fuente, con la zona si no vale para todos. */
const asMine = (p: OfficialPhone): InsurancePhone => ({ label: p.area ? `${p.label} (${p.area})` : p.label, number: p.number });

/**
 * Teléfonos oficiales de la obra social escrita (paquete insurers-AR.json, viene con la app: anda sin conexión), con su fuente y fecha de
 * revisión. Solo suma a los de la persona: nunca pisa ni borra los que cargó a mano.
 */
export function OfficialInsurerPhones({ name, phones, onAdd }: { name: string; phones: InsurancePhone[]; onAdd: (phones: InsurancePhone[]) => void }) {
  const { t } = useTranslation();
  const ins = officialInsurer(name);
  if (!ins) return null;
  const mine = new Set(phones.map((p) => digits(p.number)).filter(Boolean));
  const missing = ins.phones.filter((p) => !mine.has(digits(p.number)));
  return (
    <div className="stack" data-testid="official-phones">
      <h3 className="contact-group-title">{t('medical.insurance.official', { name: ins.name })}</h3>
      {ins.phones.map((p) => (
        <div key={p.id} className="med-line" data-testid="official-phone">
          <span className="med-line-text">
            {p.label}
            <span className="hint" style={{ display: 'block' }}>
              {[p.area, p.plan, p.hours].filter(Boolean).join(' · ')}
              {p.area || p.plan || p.hours ? ' · ' : ''}
              <a href={p.source} target="_blank" rel="noreferrer">
                {t('medical.insurance.officialSource', { site: host(p.source), date: fmtDay(p.checkedAt) })}
              </a>
            </span>
          </span>
          <PhoneActions phone={p.number} />
          {mine.has(digits(p.number)) ? (
            <span className="hint">{t('medical.insurance.officialAdded')}</span>
          ) : (
            <button className="btn" type="button" onClick={() => onAdd([...phones, asMine(p)])} data-testid="official-phone-add">
              <Plus size={16} /> {t('medical.insurance.officialAdd')}
            </button>
          )}
        </div>
      ))}
      {missing.length > 1 && (
        <div className="row-end">
          <button className="btn" type="button" onClick={() => onAdd([...phones, ...missing.map(asMine)])} data-testid="official-phone-add-all">
            <Plus size={16} /> {t('medical.insurance.officialAddAll')}
          </button>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>{t('medical.insurance.officialHint')}</p>
    </div>
  );
}
