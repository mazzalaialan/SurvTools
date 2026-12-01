import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Heart, Snowflake, Thermometer, TriangleAlert } from 'lucide-react';
import { ModuleGrid } from '@/ui/ModuleGrid';
import { Collapsible } from '@/ui/Collapsible';
import { ConfChip, Items, SourcesList, srcOf } from '@/ui/Sourced';
import { KNOT_BY_ID } from '@/modules/knots/knots';
import es from './shelter-AR.json';
import en from './shelter-en.json';
import pt from './shelter-pt.json';
import { byAuthor, KINDS, type Author, type Shelter, type ShelterData, type ShelterKind } from './shelter';
import { ShelterFigure } from './ShelterFigure';

const BY_LANG = { es, en, pt } as unknown as Record<'es' | 'en' | 'pt', ShelterData>;
/** Los datos en el idioma de la app (inglés y portugués: traducción automática pendiente de revisión, con aviso). */
function useShelterData(): { data: ShelterData; lang: 'es' | 'en' | 'pt' } {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('pt') ? 'pt' : 'es';
  return { data: BY_LANG[lang], lang };
}

const GROUP_MODULE = { tarp: 'shelterTarp', snow: 'shelterSnow', other: 'shelterOther' } as const;
const isKind = (k: string | undefined): k is ShelterKind => KINDS.includes(k as ShelterKind);

/**
 * Aviso fijo de la sección (y el de la traducción automática, fuera del castellano). Completo en la portada; en las demás pantallas,
 * una línea que se despliega (revisión de UX, 2026-12-01: repetido entero empujaba el dibujo y los pasos fuera de la pantalla).
 */
export function ShelterNotice({ compact = false }: { compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const { data } = useShelterData();
  if (compact)
    return (
      <details className="fauna-warning shelter-notice-compact" data-status="vieja" data-testid="shelter-notice">
        <summary>
          <TriangleAlert size={16} aria-hidden /> {t('shelter.noticeShort')}
        </summary>
        <p style={{ margin: 0 }}>{data.notice}</p>
        {!i18n.language.startsWith('es') && (
          <p className="hint" data-testid="shelter-translation">
            {t('fire.translationPending')}
          </p>
        )}
      </details>
    );
  return (
    <div className="fauna-warning" data-status="vieja" role="note" data-testid="shelter-notice">
      <TriangleAlert size={18} aria-hidden /> {data.notice}
      {!i18n.language.startsWith('es') && (
        <p className="hint" data-testid="shelter-translation">
          {t('fire.translationPending')}
        </p>
      )}
    </div>
  );
}

/** Acceso directo a la guía de hipotermia de primeros auxilios: si alguien ya tiene frío, eso va antes que el refugio. */
function ColdNow() {
  const { t } = useTranslation();
  return (
    <Link className="card shelter-cold" to="/first-aid/guides/hypothermia" data-testid="shelter-hypothermia">
      <Thermometer size={28} aria-hidden />
      <span>
        <strong>{t('shelter.coldTitle')}</strong>
        <span className="hint"> {t('shelter.coldText')}</span>
      </span>
    </Link>
  );
}

function Page({ title, children, src }: { title: string; children: ReactNode; src: string[] }) {
  const { data } = useShelterData();
  return (
    <div className="stack">
      <h1 className="page-title">{title}</h1>
      <ShelterNotice compact />
      {children}
      <SourcesList sources={data.sources} ids={src} />
    </div>
  );
}

export function ShelterHomePage() {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <h1 className="page-title">{t('sections.shelter')}</h1>
      <ShelterNotice />
      <ColdNow />
      <ModuleGrid section="shelter" />
    </div>
  );
}

const DOTS = { baja: '●○○', media: '●●○', alta: '●●●' } as const;

/** «Protege del viento: alta» en tres etiquetas. */
function Protection({ s }: { s: Shelter }) {
  const { t } = useTranslation();
  return (
    <span className="shelter-protection" data-testid="shelter-protection">
      {(['wind', 'rain', 'warmth'] as const).map((k) => (
        <span key={k} className={`shelter-level shelter-level-${s.protection[k]}`}>
          <span aria-hidden>{DOTS[s.protection[k]]} </span>
          {t(`shelter.protection.${k}`)}: {t(`shelter.level.${s.protection[k]}`)}
        </span>
      ))}
    </span>
  );
}

/** Agradecimiento al autor de un refugio, con el enlace a su publicación original. */
function AuthorThanks({ a, compact = false }: { a: Author; compact?: boolean }) {
  const { t } = useTranslation();
  if (compact) return <span className="shelter-author-tag">{t('shelter.byAuthor', { name: a.name })}</span>;
  return (
    <aside className="card shelter-thanks" data-testid="shelter-author">
      <Heart size={18} aria-hidden />
      <div>
        <p style={{ margin: 0 }}>
          <strong>{t('shelter.thanksTo', { name: a.name })}</strong>
        </p>
        <p style={{ margin: 0 }}>{a.thanks}</p>
        {a.url && (
          <a className="btn" href={a.url} target="_blank" rel="noreferrer">
            <ExternalLink size={16} aria-hidden /> {t('shelter.original')}
          </a>
        )}
      </div>
    </aside>
  );
}

function ShelterCards({ kind, list }: { kind: ShelterKind; list: Shelter[] }) {
  const { t } = useTranslation();
  const { data } = useShelterData();
  return (
    <ul className="fire-tech-list shelter-list" data-testid={`shelter-${kind}`}>
      {list.map((x) => {
        const a = data.authors.find((y) => y.id === x.author);
        return (
          <li key={x.id}>
            <Link className="fire-tech-card card" to={`/shelter/${kind}/${x.id}`} data-testid={`shelter-${kind}-${x.id}`}>
              <span className="fire-tech-figure" aria-hidden>
                <ShelterFigure id={x.id} small />
              </span>
              <span className="fire-tech-text">
                <strong>{x.name}</strong>
                <span className="hint">{x.use}</span>
                <span className="hint">
                  {t('shelter.difficulty', { count: x.difficulty })}
                  {a && <> · <AuthorThanks a={a} compact /></>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Con tarp: lo básico (elegir, tensar, cumbrera, estacas, nudos) plegado arriba y las formas de armarlo. */
export function ShelterTarpPage() {
  const { t, i18n } = useTranslation();
  const { data } = useShelterData();
  const b = data.tarpBasics;
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  return (
    <Page title={t('modules.shelterTarp.title')} src={[...srcOf(data.tarp), ...srcOf([...b.choose, ...b.pitch, ...b.ridgeline, ...b.stakes])]}>
      <Collapsible id="shelter-tarp-basics" title={t('shelter.basics')} testId="shelter-basics">
        <h3 className="section-title">{t('shelter.choose')}</h3>
        <Items items={b.choose} />
        <h3 className="section-title">{t('shelter.pitch')}</h3>
        <Items items={b.pitch} />
        <h3 className="section-title">{t('shelter.ridgeline')}</h3>
        <Items items={b.ridgeline} />
        <h3 className="section-title">{t('shelter.stakes')}</h3>
        <Items items={b.stakes} />
      </Collapsible>
      {b.knots.length > 0 && (
        <Collapsible id="shelter-tarp-knots" title={t('shelter.knots')} testId="shelter-knots">
          <ul className="fire-items">
            {b.knots.map((k) => (
              <li key={k.knot}>
                <Link to={`/knots/guide/${k.knot}`}>{KNOT_BY_ID.get(k.knot)?.name[lang] ?? k.knot}</Link>: {k.use}
              </li>
            ))}
          </ul>
        </Collapsible>
      )}
      <h2 className="section-title">{t('shelter.howToPitch')}</h2>
      <ShelterCards kind="tarp" list={data.tarp} />
    </Page>
  );
}

/**
 * Los tres puntos de seguridad en nieve que van siempre a la vista (revisión de UX, 2026-12-01): ventilar, nunca fuego adentro y
 * avalanchas. Los demás quedan plegados. Una prueba controla que los índices sigan apuntando a esos textos.
 */
export const SNOW_CRITICAL = [0, 1, 4];
export const criticalSnow = (d: ShelterData) => SNOW_CRITICAL.map((i) => d.snowSafety[i]!).filter(Boolean);

/** En la nieve: la seguridad (monóxido, avalanchas, ventilación) siempre a la vista, y después los refugios. */
export function ShelterSnowPage() {
  const { t } = useTranslation();
  const { data } = useShelterData();
  return (
    <Page title={t('modules.shelterSnow.title')} src={[...srcOf(data.snow), ...srcOf(data.snowSafety)]}>
      <section className="fauna-warning" data-status="prohibida" aria-labelledby="shelter-snow-safety" data-testid="shelter-snow-safety">
        <h2 id="shelter-snow-safety" className="fauna-bite-title">
          <Snowflake size={18} aria-hidden /> {t('shelter.snowSafety')}
        </h2>
        <Items items={criticalSnow(data)} />
      </section>
      <ShelterCards kind="snow" list={data.snow} />
      <Collapsible id="shelter-snow-more" title={t('shelter.snowSafetyMore')} testId="shelter-snow-more">
        <Items items={data.snowSafety.filter((_, i) => !SNOW_CRITICAL.includes(i))} />
      </Collapsible>
    </Page>
  );
}

export function ShelterOtherPage() {
  const { t } = useTranslation();
  const { data } = useShelterData();
  return (
    <Page title={t('modules.shelterOther.title')} src={srcOf(data.other)}>
      <ShelterCards kind="other" list={data.other} />
    </Page>
  );
}

/** Antes de armar: prioridades, el lugar, aislarse del suelo y desarmar sin dejar rastro. */
export function ShelterBeforePage() {
  const { t } = useTranslation();
  const { data } = useShelterData();
  return (
    <Page title={t('modules.shelterBefore.title')} src={srcOf([...data.before, ...data.place, ...data.insulation, ...data.leaveNoTrace])}>
      <Items items={data.before} testId="shelter-before" />
      <h2 className="section-title">{t('shelter.place')}</h2>
      <Items items={data.place} testId="shelter-place" />
      <h2 className="section-title">{t('shelter.insulation')}</h2>
      <Items items={data.insulation} />
      <h2 className="section-title">{t('shelter.leaveNoTrace')}</h2>
      <Items items={data.leaveNoTrace} />
    </Page>
  );
}

/** Ficha de un refugio: dibujo, agradecimiento al autor, para qué sirve, qué hace falta y los pasos. */
export function ShelterDetailPage() {
  const { t } = useTranslation();
  const { data } = useShelterData();
  const { kind, id } = useParams();
  const x = isKind(kind) ? data[kind].find((y) => y.id === id) : undefined;
  if (!x || !isKind(kind)) return <p className="muted">{t('shelter.notFound')}</p>;
  const a = data.authors.find((y) => y.id === x.author);
  return (
    <Page title={x.name} src={[...x.src, ...(a?.src ?? [])]}>
      <figure className="fire-figure card" data-testid="shelter-figure">
        <ShelterFigure id={x.id} />
      </figure>
      {a && (
        <p className="hint" style={{ margin: 0 }}>
          <Heart size={14} aria-hidden /> {t('shelter.ideaOf', { name: a.name })}
        </p>
      )}
      <p>
        {x.use} <ConfChip c={x.conf} />
      </p>
      <Protection s={x} />
      <p className="hint">
        {t('shelter.difficulty', { count: x.difficulty })}
        {x.time && <> · {t('shelter.time', { time: x.time })}</>}
        {x.tarp && <> · {t('shelter.tarpSize', { size: x.tarp })}</>}
      </p>
      {kind === 'snow' && (
        <section className="fauna-warning" data-status="prohibida" data-testid="shelter-detail-snow-safety">
          <Items items={criticalSnow(data)} />
        </section>
      )}
      {x.needs && x.needs.length > 0 && (
        <>
          <h2 className="section-title">{t('fire.parts')}</h2>
          <ul>
            {x.needs.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
      <h2 className="section-title">{t('fire.steps')}</h2>
      <ol className="fire-steps" data-testid="shelter-steps">
        {x.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {x.cons && (
        <p>
          <strong>{t('fire.cons')}</strong> {x.cons}
        </p>
      )}
      {x.aka && <p className="hint">{t('fire.aka', { names: x.aka })}</p>}
      {a && <AuthorThanks a={a} />}
      <Link className="btn shelter-back" to={`/shelter/${kind}`}>
        {t('shelter.backTo', { group: t(`modules.${GROUP_MODULE[kind]}.title`) })}
      </Link>
    </Page>
  );
}

/** Agradecimientos: quienes crearon o difundieron los refugios que mostramos, con el enlace a su trabajo. */
export function ShelterThanksPage() {
  const { t } = useTranslation();
  const { data } = useShelterData();
  return (
    <Page title={t('modules.shelterThanks.title')} src={srcOf(data.authors)}>
      <p>{t('shelter.thanksIntro')}</p>
      <ul className="fire-tech-list" data-testid="shelter-thanks">
        {byAuthor(data).map(({ author, shelters }) => (
          <li key={author.id} className="card stack" style={{ gap: 'var(--sp-1)' }}>
            <strong>{author.name}</strong>
            <span>{author.thanks}</span>
            {shelters.length > 0 && (
              <span className="hint">
                {shelters.map(({ kind, shelter }, i) => (
                  <span key={shelter.id}>
                    {i > 0 && ', '}
                    <Link to={`/shelter/${kind}/${shelter.id}`}>{shelter.name}</Link>
                  </span>
                ))}
              </span>
            )}
            {author.url && (
              <a href={author.url} target="_blank" rel="noreferrer">
                {t('shelter.original')}
              </a>
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}
