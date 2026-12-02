import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Anchor, ExternalLink, Heart, Snowflake, Thermometer, TriangleAlert } from 'lucide-react';
import { ModuleGrid } from '@/ui/ModuleGrid';
import { Collapsible } from '@/ui/Collapsible';
import { ConfChip, Items, SourcesList, srcOf } from '@/ui/Sourced';
import { KNOT_BY_ID } from '@/modules/knots/knots';
import es from './shelter-AR.json';
import en from './shelter-en.json';
import pt from './shelter-pt.json';
import { KINDS, type Author, type Shelter, type ShelterData, type ShelterKind, type Terrain } from './shelter';
import { ShelterFigure } from './ShelterFigure';
import { AnchorFigure } from './AnchorFigure';
import { ANCHOR_BY_ID } from '@/modules/knots/anchors';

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
function AuthorThanks({ a, url, compact = false }: { a: Author; url?: string; compact?: boolean }) {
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
        {(url ?? a.url) && (
          <a className="btn" href={url ?? a.url} target="_blank" rel="noreferrer">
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
        <AnchorsLink />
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
      <AnchorsLink terrain="snow" />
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
  const credits = data.authors.filter((y) => x.credits?.includes(y.id));
  return (
    <Page title={x.name} src={[...x.src, ...(a?.src ?? []), ...credits.flatMap((c) => c.src)]}>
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
      {x.knotIds && x.knotIds.length > 0 && <KnotLinks ids={x.knotIds} />}
      {kind !== 'other' && <AnchorsLink terrain={kind === 'snow' ? 'snow' : undefined} />}
      {x.cons && (
        <p>
          <strong>{t('fire.cons')}</strong> {x.cons}
        </p>
      )}
      {x.aka && <p className="hint">{t('fire.aka', { names: x.aka })}</p>}
      {a && <AuthorThanks a={a} url={x.original} />}
      {credits.length > 0 && (
        <aside className="card shelter-credits" data-testid="shelter-credits">
          <strong>{t('shelter.credits')}</strong>
          <ul className="fire-items">
            {credits.map((c) => (
              <li key={c.id}>
                {c.url ? (
                  <a href={c.url} target="_blank" rel="noreferrer">
                    {c.name}
                  </a>
                ) : (
                  c.name
                )}
                : {c.thanks}
              </li>
            ))}
          </ul>
          {!a && x.original && (
            <a className="btn" href={x.original} target="_blank" rel="noreferrer">
              <ExternalLink size={16} aria-hidden /> {t('shelter.original')}
            </a>
          )}
        </aside>
      )}
      <Link className="btn shelter-back" to={`/shelter/${kind}`}>
        {t('shelter.backTo', { group: t(`modules.${GROUP_MODULE[kind]}.title`) })}
      </Link>
    </Page>
  );
}

/** Enlace a «Anclajes para el refugio» (en una ficha de nieve, directo a la parte de nieve). */
function AnchorsLink({ terrain }: { terrain?: Terrain }) {
  const { t } = useTranslation();
  const { data } = useShelterData();
  if (!data.anchors?.terrains.length) return null;
  return (
    <Link className="btn" to={`/shelter/anchors${terrain ? `#anchors-${terrain}` : ''}`} data-testid="shelter-anchors-link">
      <Anchor size={16} aria-hidden /> {t('shelter.anchors.link')}
    </Link>
  );
}

/**
 * Anclajes para el refugio (decisión del dueño, 2026-12-02, con un guía de montaña): la seguridad arriba de todo (no son anclajes
 * para personas), el ángulo de la estaca y los anclajes por terreno. Lo que ya está en Cabuyería → Anclajes (estacas, hombre muerto)
 * se enlaza, no se repite.
 */
export function ShelterAnchorsPage() {
  const { t, i18n } = useTranslation();
  const { data } = useShelterData();
  const a = data.anchors;
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  const all = a.terrains.flatMap((x) => x.anchors);
  return (
    <Page title={t('modules.shelterAnchors.title')} src={[...srcOf(a.safety), ...a.angle.src, ...srcOf(all)]}>
      <section className="fauna-warning" data-status="prohibida" data-testid="shelter-anchors-safety">
        <Items items={a.safety} />
      </section>
      <nav className="chips" aria-label={t('shelter.anchors.terrains')}>
        {a.terrains.map((x) => (
          <a key={x.id} className="chip" href={`#anchors-${x.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`anchors-${x.id}`)?.scrollIntoView({ block: 'start' }); }}>
            {t(`shelter.anchors.terrain.${x.id}`)}
          </a>
        ))}
      </nav>
      <section className="card stack" data-testid="shelter-anchors-angle">
        <h2 className="section-title" style={{ margin: 0 }}>{t('shelter.anchors.angle')}</h2>
        <figure className="fire-figure">
          <AnchorFigure id="stake-angle" />
        </figure>
        <p style={{ margin: 0 }}>
          {a.angle.text} <ConfChip c={a.angle.conf} />
        </p>
      </section>
      {a.terrains.map((x) => (
        <section key={x.id} id={`anchors-${x.id}`} className="stack" data-testid={`shelter-anchors-${x.id}`}>
          <h2 className="section-title">{t(`shelter.anchors.terrain.${x.id}`)}</h2>
          {x.anchors.map((y) => (
            <article key={y.id} className="card stack" style={{ gap: 'var(--sp-1)' }} data-testid={`shelter-anchor-${y.id}`}>
              <h3 className="garden-plan-title" style={{ margin: 0 }}>{y.name}</h3>
              {y.figure && y.figure !== 'stake-angle' && (
                <figure className="fire-figure">
                  <AnchorFigure id={y.figure} />
                </figure>
              )}
              <p style={{ margin: 0 }}>
                {y.use} <ConfChip c={y.conf} />
              </p>
              {y.not && (
                <p style={{ margin: 0 }}>
                  <strong>{t('shelter.anchors.not')}</strong> {y.not}
                </p>
              )}
              {y.steps && y.steps.length > 0 && (
                <ol className="fire-steps">
                  {y.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              )}
              {(y.knots?.length || y.see) && (
                <p className="hint" style={{ margin: 0 }}>
                  {y.knots?.map((k, i) => (
                    <span key={k}>
                      {i > 0 && ', '}
                      <Link to={`/knots/guide/${k}`}>{KNOT_BY_ID.get(k)?.name[lang] ?? k}</Link>
                    </span>
                  ))}
                  {y.see && ANCHOR_BY_ID.get(y.see) && (
                    <>
                      {y.knots?.length ? ' · ' : ''}
                      <Link to={`/knots/anchors/${y.see}`}>{t('shelter.anchors.see', { name: ANCHOR_BY_ID.get(y.see)!.name[lang] })}</Link>
                    </>
                  )}
                </p>
              )}
            </article>
          ))}
        </section>
      ))}
    </Page>
  );
}

/** «Nudos que usa»: cada uno con enlace a su ficha en Cabuyería (pedido del dueño, 2026-12-02). */
function KnotLinks({ ids }: { ids: string[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  return (
    <section className="stack" style={{ gap: 'var(--sp-1)' }} data-testid="shelter-knots-used">
      <h2 className="section-title">{t('shelter.knotsUsed')}</h2>
      <div className="chips">
        {ids.map((k) => (
          <Link key={k} className="chip" to={`/knots/guide/${k}`}>
            {KNOT_BY_ID.get(k)?.name[lang] ?? k}
          </Link>
        ))}
      </div>
    </section>
  );
}
