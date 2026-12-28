import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { PawPrint } from 'lucide-react';
import { blobStore } from '@/core/db/repository';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { capitalized } from '@/modules/firstAid/petCare';
import { today } from '@/modules/inventory/domain/dates';
import { deliverFile } from '@/ui/files';
import { loadLocalData } from './package';
import { petsFileName, toPetsFile, type PetsNote } from './petsFile';

/** Archivo de mascotas para pasar las fichas a Mascoteando (o a otro VikArg): sin contraseña, se elige qué mascotas y si van los estudios. */
export function PetsFileSection() {
  const { t } = useTranslation();
  const profiles = useMedical((s) => s.profiles);
  const pets = useMemo(() => [...profiles.values()].filter((p) => p.kind === 'pet' && !p.deletedAt).sort((a, b) => a.name.localeCompare(b.name)), [profiles]);
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set());
  const [studies, setStudies] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const chosen = pets.filter((p) => !unchecked.has(p.id));

  async function handleExport() {
    setBusy(true);
    setMessage(null);
    try {
      const local = await loadLocalData();
      const file = await toPetsFile({
        pets: chosen,
        contacts: new Map(local.contacts.map((c) => [c.id, c])),
        documents: local.documents,
        attachments: local.attachments,
        blob: (id) => blobStore.get(id),
        includeStudies: studies,
        today: today(),
        careTitle: (key) => capitalized(t(`medical.pet.care.${key}`)),
        freqText: (h) => t(`medical.freq.${h}`, { defaultValue: t('share.pets.everyHours', { h }) }),
      });
      const bytes = new TextEncoder().encode(JSON.stringify(file, null, 1));
      const how = await deliverFile(bytes, petsFileName(), 'application/json');
      setMessage(t(how === 'shared' ? 'share.pets.shared' : 'share.pets.downloaded', { count: file.pets.length }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" id="pets" data-testid="pets-export">
      <h2 className="section-title" style={{ margin: 0 }}>
        <PawPrint size={18} aria-hidden /> {t('share.pets.title')}
      </h2>
      <p className="hint" style={{ margin: 0 }}>{t('share.pets.intro')}</p>
      {pets.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>{t('share.pets.none')}</p>
      ) : (
        <>
          <fieldset className="fieldset stack">
            <legend>{t('share.pets.which')}</legend>
            {pets.map((p) => (
              <label key={p.id} className="check">
                <input
                  type="checkbox"
                  checked={!unchecked.has(p.id)}
                  onChange={(e) => setUnchecked((s) => (e.target.checked ? new Set([...s].filter((x) => x !== p.id)) : new Set(s).add(p.id)))}
                />
                {p.name}
                {p.pet?.deceased ? ` (${t('medical.pet.deceased').toLowerCase()})` : ''}
              </label>
            ))}
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={studies} onChange={(e) => setStudies(e.target.checked)} data-testid="pets-export-studies" /> {t('share.pets.withStudies')}
          </label>
          <p className="hint" style={{ margin: 0 }} role="note">
            {t('share.pets.noPassword')}
          </p>
          {message && (
            <p className="success" role="status" data-testid="pets-export-done">
              {message}
            </p>
          )}
          <div className="row-end">
            <button className="btn btn-primary" type="button" disabled={busy || chosen.length === 0} onClick={() => void handleExport()} data-testid="pets-export-button">
              {busy ? t('share.pets.preparing') : t('share.pets.export', { count: chosen.length })}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Lo que no entró del archivo de mascotas, en palabras. */
export function petsNoteText(n: PetsNote, t: TFunction): string {
  const reason = (r: string) => {
    const [code, num] = r.split(':');
    if (code === 'more-than') return t('share.pets.reason.moreThan', { n: num });
    if (code === 'longer-than') return t('share.pets.reason.longerThan', { n: num });
    if (code === 'larger-than') return t('share.pets.reason.largerThan', { mb: Math.round(Number(num) / 1024 / 1024) });
    return t(`share.pets.reason.${code}`, { defaultValue: t('share.pets.reason.invalid') });
  };
  if (n.kind === 'skipped-pet') return t('share.pets.skippedPet', { n: n.index + 1, reason: reason(n.reason) });
  if (n.kind === 'frequency') return t('share.pets.frequency', { pet: n.pet, medication: n.medication });
  const what = n.what.startsWith('study:') ? t('share.pets.what.study', { name: n.what.slice(6) }) : n.what.startsWith('medication:') ? t('share.pets.what.medication', { name: n.what.slice(11) }) : t(`share.pets.what.${n.what.replace('.', '_')}`, { defaultValue: n.what });
  return t('share.pets.skipped', { pet: n.pet, what, reason: reason(n.reason) });
}
