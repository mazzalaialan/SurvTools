import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PawPrint } from 'lucide-react';
import { DocumentExpiryBadge } from '@/modules/documents/DocumentExpiryList';
import { today } from '@/modules/inventory/domain/dates';
import { useMedical } from './medicalStore';
import { capitalized, petCareDue, type PetCareDue } from './petCare';

/** Vacunas y cuidados de las mascotas vencidos o que vencen en los próximos 14 días. */
export function usePetCareDue(): PetCareDue[] {
  const profiles = useMedical((s) => s.profiles);
  return useMemo(() => petCareDue(profiles.values(), today()), [profiles]);
}

export function PetCareDueList({ rows, limit }: { rows: PetCareDue[]; limit?: number }) {
  const { t } = useTranslation();
  return (
    <ul className="list" data-testid="pet-care-due">
      {rows.slice(0, limit).map(({ profile, item, daysLeft }) => (
        <li key={`${profile.id}:${item.key}`}>
          <Link className="list-row" to={`/first-aid/medical/${profile.id}`}>
            <PawPrint size={22} aria-hidden style={{ color: daysLeft < 0 ? 'var(--danger)' : 'var(--warn)', flex: 'none' }} />
            <span className="list-main">
              <span className="list-title">{capitalized(t('medical.pet.careOf', { care: t(`medical.pet.care.${item.key}`), name: profile.name }))}</span>
            </span>
            <DocumentExpiryBadge daysLeft={daysLeft} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
