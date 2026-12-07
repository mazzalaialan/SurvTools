import { useTranslation } from 'react-i18next';
import { House, X } from 'lucide-react';
import { popularCredit, popularCredits, type PopularPack, type PopularProps } from './popular';

/** Ficha de un barrio popular tocado en el mapa: nombre oficial, clase, dónde queda y de qué registro sale. */
export function PopularCard({ item, packs, onClose, testId = 'map-popular' }: { item: PopularProps; packs: PopularPack[]; onClose: () => void; testId?: string }) {
  const { t } = useTranslation();
  const kind = item.t ?? t(`popular.class.${item.c}`);
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <House size={16} aria-hidden /> {item.n ?? t('popular.unnamed')}
          {item.a ? ` (${item.a})` : ''}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }}>{[kind, item.l].filter(Boolean).join(' · ')}</p>
      <p className="hint" style={{ margin: 0 }}>
        {t(item.s === 'osm' ? 'popular.noteOsm' : 'popular.note')} {popularCredit(packs, item.s)}
      </p>
    </section>
  );
}

/** Leyenda de la capa: qué se dibuja y de dónde sale. */
export function PopularLegend({ packs, loaded }: { packs: PopularPack[]; loaded: boolean }) {
  const { t } = useTranslation();
  if (loaded && !packs.length) return <p className="hint" style={{ margin: 0 }} data-testid="popular-legend">{t('popular.none')}</p>;
  return (
    <p className="hint" style={{ margin: 0 }} data-testid="popular-legend">
      {t('popular.legend')} {popularCredits(packs)}
    </p>
  );
}
