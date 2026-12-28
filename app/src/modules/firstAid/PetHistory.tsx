import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Plus, X } from 'lucide-react';
import { v7 as uuidv7 } from 'uuid';
import type { PetCareKey, PetCareKind, PetCareRecord, PetWeight } from '@/core/model/types';
import { recordDetail, recordTitle, sortHistory } from './petCare';

const KINDS: PetCareKind[] = ['vaccine', 'deworming', 'visit', 'other'];
const CARES: PetCareKey[] = ['rabies', 'species', 'deworming', 'flea'];

/**
 * Historial de cuidados y de pesos de una mascota (desde 0.195): lo anterior a la «última» fecha de cada cuidado, visitas y lo que
 * llegue del archivo de mascotas. Se agrega, se edita y se borra; los avisos siguen saliendo de las fechas de arriba.
 */
export function PetHistory({
  history,
  weights,
  today,
  dayFmt,
  onChange,
  hide,
}: {
  history: PetCareRecord[];
  /** Los que se muestran en otro lado (la «última» y la «próxima», junto a su cuidado): no se listan dos veces. */
  hide?: (h: PetCareRecord) => boolean;
  weights: PetWeight[];
  today: string;
  dayFmt: (d: string) => string;
  onChange: (changes: { history?: PetCareRecord[]; weights?: PetWeight[] }) => void;
}) {
  const { t, i18n } = useTranslation();
  const [added, setAdded] = useState<string | null>(null);
  const [newWeight, setNewWeight] = useState<{ date: string; kg: string }>({ date: today, kg: '' });
  const setRecord = (id: string, changes: Partial<PetCareRecord>) => onChange({ history: history.map((h) => (h.id === id ? { ...h, ...changes } : h)) });
  const kg = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });

  return (
    <div className="stack" data-testid="pet-history">
      <h3 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>{t('medical.pet.history.title')}</h3>
      {history.length === 0 && <p className="hint" style={{ margin: 0 }}>{t('medical.pet.history.empty')}</p>}
      {sortHistory(history)
        .filter((h) => !hide?.(h))
        .map((h) => (
          <RecordLine key={h.id} record={h} dayFmt={dayFmt} startOpen={added === h.id} onChange={(c) => setRecord(h.id, c)} onRemove={() => onChange({ history: history.filter((x) => x.id !== h.id) })} />
        ))}
      <button
        className="btn"
        type="button"
        onClick={() => {
          const r: PetCareRecord = { id: uuidv7(), kind: 'visit', care: null, title: '', date: today, note: '' };
          onChange({ history: [...history, r] });
          setAdded(r.id);
        }}
        data-testid="pet-history-add"
      >
        <Plus size={18} /> {t('medical.pet.history.add')}
      </button>

      <h3 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>{t('medical.pet.weights.title')}</h3>
      {weights.length === 0 && <p className="hint" style={{ margin: 0 }}>{t('medical.pet.weights.empty')}</p>}
      {[...weights]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((w) => (
          <div key={w.date} className="med-line" data-testid="pet-weight-line">
            <span className="med-line-text">
              {dayFmt(w.date)} · {kg.format(w.kg)} kg
            </span>
            <button className="icon-btn" type="button" onClick={() => onChange({ weights: weights.filter((x) => x.date !== w.date) })} aria-label={t('medical.pet.weights.remove', { date: dayFmt(w.date) })}>
              <X size={16} />
            </button>
          </div>
        ))}
      <div className="grid-2">
        <input className="input" type="date" max={today} aria-label={t('medical.pet.weights.date')} value={newWeight.date} onChange={(e) => setNewWeight((w) => ({ ...w, date: e.target.value }))} />
        <div className="row" style={{ gap: 8 }}>
          <input
            className="input"
            type="number"
            inputMode="decimal"
            min={0.01}
            max={150}
            step={0.01}
            aria-label={t('medical.pet.weights.kg')}
            placeholder="kg"
            value={newWeight.kg}
            onChange={(e) => setNewWeight((w) => ({ ...w, kg: e.target.value }))}
          />
          <button
            className="btn"
            type="button"
            disabled={!newWeight.date || !(Number(newWeight.kg) > 0)}
            onClick={() => {
              onChange({ weights: [...weights.filter((x) => x.date !== newWeight.date), { date: newWeight.date, kg: Number(newWeight.kg) }] });
              setNewWeight({ date: today, kg: '' });
            }}
            data-testid="pet-weight-add"
          >
            <Plus size={18} /> {t('medical.pet.weights.add')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Un registro: en una línea, o abierto para editarlo. `detailOnly`: junto a su cuidado, solo lo que no dice la fila (título, hora, lugar, nota). */
export function RecordLine({ record: h, dayFmt, onChange, onRemove, startOpen = false, detailOnly = false, product }: { record: PetCareRecord; product?: string; dayFmt: (d: string) => string; onChange: (c: Partial<PetCareRecord>) => void; onRemove: () => void; startOpen?: boolean; detailOnly?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(startOpen);
  return open ? (
          <fieldset className="fieldset stack" data-testid="pet-history-form">
            <div className="grid-2">
              <select className="select" aria-label={t('medical.pet.history.kind')} value={h.kind} onChange={(e) => onChange({ kind: e.target.value as PetCareKind })}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`medical.pet.history.kinds.${k}`)}
                  </option>
                ))}
              </select>
              <select className="select" aria-label={t('medical.pet.history.care')} value={h.care ?? ''} onChange={(e) => onChange({ care: (e.target.value || null) as PetCareKey | null })}>
                <option value="">{t('medical.pet.history.noCare')}</option>
                {CARES.map((c) => (
                  <option key={c} value={c}>
                    {t(`medical.pet.care.${c}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid-2">
              <input className="input" aria-label={t('medical.pet.history.what')} placeholder={t('medical.pet.history.what')} value={h.title} onChange={(e) => onChange({ title: e.target.value })} />
              <input className="input" type="date" aria-label={t('medical.pet.history.date')} value={h.date} onChange={(e) => e.target.value && onChange({ date: e.target.value })} />
            </div>
            <label className="check">
              <input type="checkbox" checked={h.done === false} onChange={(e) => onChange({ done: e.target.checked ? false : undefined, suggested: undefined })} /> {t('medical.pet.history.upcoming')}
            </label>
            <div className="grid-2">
              <input className="input" aria-label={t('medical.pet.history.place')} placeholder={t('medical.pet.history.place')} value={h.place ?? ''} onChange={(e) => onChange({ place: e.target.value || undefined })} />
              <input className="input" type="time" aria-label={t('medical.pet.history.time')} value={h.time ?? ''} onChange={(e) => onChange({ time: e.target.value || undefined })} />
            </div>
            <input className="input" aria-label={t('medical.pet.history.note')} placeholder={t('medical.pet.history.note')} value={h.note} onChange={(e) => onChange({ note: e.target.value })} />
            <div className="row" style={{ gap: 8 }}>
              <button className="btn" type="button" onClick={() => setOpen(false)}>
                {t('medical.pet.history.done')}
              </button>
            </div>
          </fieldset>
        ) : (
          <div className="med-line" data-testid={detailOnly ? 'pet-care-detail' : 'pet-history-line'}>
            <span className="med-line-text">
              {(detailOnly ? [recordDetail(h, t, product)] : [dayFmt(h.date), h.time?.replace(/^0(?=\d:)/, ''), recordTitle(h, t), h.place, h.note]).filter(Boolean).join(' · ')}
              {h.done === false && <span className="pill pill-warn" style={{ marginInlineStart: 6 }}>{t('medical.pet.history.upcomingShort')}</span>}
            </span>
            <button className="icon-btn" type="button" onClick={() => setOpen(true)} aria-label={t('medical.pet.history.edit', { date: dayFmt(h.date) })}>
              <Pencil size={16} />
            </button>
            <button className="icon-btn" type="button" onClick={onRemove} aria-label={t('medical.pet.history.remove', { date: dayFmt(h.date) })}>
              <X size={16} />
            </button>
          </div>
        );
}
