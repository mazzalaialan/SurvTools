import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, X } from 'lucide-react';
import { CRIME_KINDS, CRIME_MIN_LEVEL, CRIME_OPACITY, packKinds, type CrimeCellProps, type CrimeKind, type CrimePack } from './crime';

function years(pack: CrimePack | undefined): string {
  return pack ? `${pack.years[0]}-${pack.years[pack.years.length - 1]}` : '';
}

/** Crédito de la fuente con la fecha de los datos (BA Data pide atribución). */
export function crimeCredit(pack: CrimePack | undefined): string {
  return pack ? `${pack.source.name} (${pack.source.license}), ${pack.source.url}` : '';
}

/** Ficha de un hexágono tocado: cuántos hechos hubo, comparado con el promedio de la Ciudad, y el aviso de cómo leerlo. */
export function CrimeCard({ cell, kind, pack, onClose, testId = 'map-crime' }: { cell: CrimeCellProps; kind: CrimeKind; pack: CrimePack | undefined; onClose: () => void; testId?: string }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const span = years(pack);
  const perYear = pack ? Math.round(cell.n / pack.years.length) : 0;
  const other = pack ? packKinds(pack).find((k) => k !== kind) : undefined;
  const counted = pack?.mode === 'count';
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <ShieldAlert size={16} aria-hidden /> {cell.zone ? `${cell.barrio} (${pack?.name ?? ''})` : cell.barrio ? t('crime.cellIn', { barrio: cell.barrio }) : t('crime.cell')}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }}>
        <strong>{t(`crime.kind.${kind}`)}</strong>{' '}
        {cell.n && counted
          ? t('crime.countOnly', { n: fmt.format(cell.n), years: span, perYear: fmt.format(cell.n / (pack?.years.length ?? 1)) })
          : cell.n
          ? t('crime.count', { n: fmt.format(cell.n), years: span, perYear: fmt.format(perYear), ratio: fmt.format(cell.ratio) })
          : t('crime.few', { min: pack?.minCount ?? 5, years: span })}
      </p>
      {other && cell.other !== null && (
        <p style={{ margin: 0 }}>
          {t(`crime.kind.${other}`)}: {cell.other ? t('crime.otherCount', { n: fmt.format(cell.other) }) : t('crime.otherFew', { min: pack?.minCount ?? 5 })}
        </p>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {t('crime.note', { date: pack?.dataUntil ?? '' })} {crimeCredit(pack)}
      </p>
    </section>
  );
}

/** Leyenda de la capa: qué grupo mostrar, los escalones de color y el aviso. */
export function CrimeLegend({ kind, onKind, packs, loaded }: { kind: CrimeKind; onKind: (k: CrimeKind) => void; packs: CrimePack[]; loaded: boolean }) {
  const { t } = useTranslation();
  if (loaded && !packs.length) return <p className="hint" style={{ margin: 0 }} data-testid="crime-legend">{t('crime.none')}</p>;
  // Un texto por paquete (la Ciudad y Montevideo, o los homicidios de Argentina y de Montevideo); los escalones, una vez por tipo de escala.
  const shown = packs.filter((p) => packKinds(p).includes(kind));
  const counted = (p: CrimePack) => p.mode === 'count';
  return (
    <div className="stack" style={{ gap: 6 }} data-testid="crime-legend">
      <div className="chips" role="group" aria-label={t('crime.kindLabel')}>
        {CRIME_KINDS.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => onKind(k)} data-testid={`crime-kind-${k}`}>
            {t(`crime.kindShort.${k}`)}
          </button>
        ))}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t(`crime.kindHint.${kind}`)}</p>
      {shown.map((pack, i) => (
        <Fragment key={pack.region}>
          {shown.findIndex((p) => counted(p) === counted(pack)) === i && (
            <ul className="incl-legend">
              {[5, 4].filter((l) => l >= CRIME_MIN_LEVEL).map((level) => (
                <li key={level}>
                  <span className="incl-swatch crime" style={{ opacity: Math.max(CRIME_OPACITY[level] ?? 0, 0.12) }} aria-hidden />
                  {t(counted(pack) ? `crime.levelCount.${level}` : `crime.level.${level}`, { min: pack.minCount, min2: 2 * pack.minCount - 1, twice: 2 * pack.minCount })}
                </li>
              ))}
            </ul>
          )}
          <p className="hint" style={{ margin: 0 }}>
            {t(pack.zones ? 'crime.legendZone' : counted(pack) ? 'crime.legendCount' : 'crime.legend', { area: pack.name, unit: t(`crime.zoneUnit.${pack.zoneUnit ?? 'barrio'}`), min: pack.minCount, years: years(pack), date: pack.dataUntil })} {crimeCredit(pack)}
          </p>
        </Fragment>
      ))}
    </div>
  );
}
