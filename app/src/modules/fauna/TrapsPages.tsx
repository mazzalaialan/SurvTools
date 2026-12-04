import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { Collapsible } from '@/ui/Collapsible';
import { ConfChip, Items, SourcesList, srcOf } from '@/ui/Sourced';
import es from './traps-AR.json';
import en from './traps-en.json';
import pt from './traps-pt.json';
import { trapsFor, type Trap, type TrapsData } from './traps';
import { useSettings } from '@/core/settings/settings';
import { TrapFigure } from './TrapFigure';

const BY_LANG = { es, en, pt } as unknown as Record<'es' | 'en' | 'pt', TrapsData>;
/**
 * Los datos en el idioma de la app (inglés y portugués: traducción automática pendiente de revisión, con aviso), con la ley y los
 * animales del país elegido si los hay (Chile); si no, los de Argentina.
 */
function useTrapsData(): TrapsData {
  const { i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const l = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('pt') ? 'pt' : 'es';
  return trapsFor(BY_LANG[l], country);
}

/** Aviso fijo: solo en una emergencia real (hoy está prohibido y penado). */
function TrapsNotice() {
  const { t, i18n } = useTranslation();
  const data = useTrapsData();
  return (
    <div className="fauna-warning" data-status="prohibida" role="note" data-testid="traps-notice">
      <TriangleAlert size={18} aria-hidden /> {data.notice}
      {!i18n.language.startsWith('es') && (
        <p className="hint" data-testid="traps-translation">
          {t('fire.translationPending')}
        </p>
      )}
    </div>
  );
}

/** Trampas de supervivencia: lo legal, las reglas de la emergencia, leer el terreno, cebos, las trampas, la salud y qué animales sí y no. */
export function TrapsPage() {
  const { t } = useTranslation();
  const data = useTrapsData();
  const general = [...data.law, ...data.rules, ...data.signs, ...data.bait, ...data.health, ...data.animals.ok, ...data.animals.never];
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.faunaTraps.title')}</h1>
      <TrapsNotice />
      <h2 className="section-title">{t('traps.list')}</h2>
      <ul className="fire-tech-list" data-testid="traps-list">
        {data.traps.map((x) => (
          <li key={x.id}>
            <Link className="fire-tech-card card" to={`/fauna/traps/${x.id}`} data-testid={`trap-${x.id}`}>
              <span className="fire-tech-figure" aria-hidden>
                <TrapFigure id={x.id} small />
              </span>
              <span className="fire-tech-text">
                <strong>{x.name}</strong>
                <span className="hint">{x.target}</span>
                <span className="hint">{t(`traps.difficulty.${x.difficulty}`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="section-title">{t('traps.rules')}</h2>
      <Items items={data.rules} testId="traps-rules" />
      <Collapsible id="traps-law" title={t('traps.law')} testId="traps-law">
        <Items items={data.law} />
      </Collapsible>
      <Collapsible id="traps-signs" title={t('traps.signs')}>
        <Items items={data.signs} />
      </Collapsible>
      <Collapsible id="traps-bait" title={t('traps.bait')}>
        <Items items={data.bait} />
      </Collapsible>
      <Collapsible id="traps-animals" title={t('traps.animals')} testId="traps-animals">
        <h3>{t('traps.animalsOk')}</h3>
        <Items items={data.animals.ok} />
        <h3>{t('traps.animalsNever')}</h3>
        <Items items={data.animals.never} />
      </Collapsible>
      <Collapsible id="traps-health" title={t('traps.health')} testId="traps-health">
        <Items items={data.health} />
      </Collapsible>
      <SourcesList sources={data.sources} ids={[...srcOf(general), ...srcOf(data.traps)]} />
    </div>
  );
}

function TrapBody({ x }: { x: Trap }) {
  const { t } = useTranslation();
  return (
    <>
      <figure className="fire-figure card" data-testid="trap-figure">
        <TrapFigure id={x.id} />
      </figure>
      <p>
        <strong>{t('traps.target')}</strong> {x.target} <ConfChip c={x.conf} />
      </p>
      <p>
        <strong>{t('traps.where')}</strong> {x.where}
      </p>
      <p className="hint">{t(`traps.difficulty.${x.difficulty}`)}</p>
      <h2 className="section-title">{t('fire.parts')}</h2>
      <ul>
        {x.parts.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <h2 className="section-title">{t('fire.steps')}</h2>
      <ol className="fire-steps" data-testid="trap-steps">
        {x.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {x.cautions && x.cautions.length > 0 && (
        <div className="fauna-warning" data-status="vieja" role="note" data-testid="trap-cautions">
          <strong>{t('traps.cautions')}</strong>
          <ul>
            {x.cautions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {x.page && <p className="hint">{t('fire.fmPage', { page: x.page })}</p>}
    </>
  );
}

export function TrapPage() {
  const { t } = useTranslation();
  const data = useTrapsData();
  const { id } = useParams();
  const x = data.traps.find((y) => y.id === id);
  if (!x) return <p className="muted">{t('fire.notFound')}</p>;
  return (
    <div className="stack">
      <h1 className="page-title">{x.name}</h1>
      <TrapsNotice />
      {x.aka && <p className="hint">{t('fire.aka', { names: x.aka })}</p>}
      <TrapBody x={x} />
      <Link to="/fauna/traps">{t('fire.back')}</Link>
      <SourcesList sources={data.sources} ids={x.src} />
    </div>
  );
}
