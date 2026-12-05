import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PackImg } from '@/ui/PackImg';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, Images, Loader2, Skull, Sprout, TriangleAlert, Utensils } from 'lucide-react';
import { GalleryButton, PhotoGallery, type GalleryItem } from '@/ui/PhotoGallery';
import { Collapsible } from '@/ui/Collapsible';
import { usePlacePicker } from '@/modules/waypoints/PlacePicker';
import { ZoneMap } from '@/modules/fauna/FaunaPages';
import { LimitsGate } from '@/modules/regions/LimitsGate';
import { deptsOf, findDept, locateIn, type LimitsData } from '@/modules/regions/limits';
import { useSettings } from '@/core/settings/settings';
import { useCountryPackStore } from '@/modules/emergency/useCountryPacks';
import { formatBytes } from '@/modules/emergency/countryDownload';
import { dataLang, FUNGI_COUNTRIES, FUNGUS_GROUPS, fungusFields, fungusName, hasFungiData, loadFungiData, type FungiData, type Fungus, type FungusGroup } from './fungi';
import { PoisonCallButtons, useCountryHelp } from '@/modules/firstAid/guides/CountryCalls';

/**
 * Hongos (docs/HONGOS.md): mortales, tóxicos y comestibles de Argentina, para RECONOCERLOS. La regla de toda la sección: los hongos no
 * son fáciles de identificar y no se comen por una foto. El aviso va arriba en todas las pantallas; los mortales y tóxicos llevan qué
 * hacer y el Centro Nacional de Intoxicaciones; los comestibles, primero con qué se confunden.
 * Los datos vienen en fungi-<PAÍS>.json, que se baja junto con las plantas silvestres (Ajustes → País, botón de la hoja).
 */

const FungiCtx = createContext<FungiData | null>(null);
const useFungiData = () => useContext(FungiCtx)!;
type GateState = { status: 'loading' } | { status: 'none' } | { status: 'missing' } | { status: 'notDownloaded' } | { status: 'ready'; data: FungiData };

/** Lee el paquete de hongos del país; si no está guardado, ofrece bajarlo (es el mismo paquete que las plantas silvestres). */
function FungiGate({ children, before }: { children: ReactNode; before?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const { plants, busyPlants, downloadPlants, check } = useCountryPackStore();
  const version = useCountryPackStore((s) => (s.busyPlants ? -1 : JSON.stringify(s.plants[country] ?? null)));
  const [state, setState] = useState<GateState>({ status: 'loading' });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void check();
  }, [check]);
  useEffect(() => {
    if (!FUNGI_COUNTRIES.includes(country)) {
      setState({ status: 'none' });
      return;
    }
    let alive = true;
    void hasFungiData(country).then(async (stored) => {
      if (!stored) {
        if (alive) setState({ status: 'notDownloaded' });
        return;
      }
      const d = await loadFungiData(country);
      if (alive) setState(d ? { status: 'ready', data: d } : { status: 'missing' });
    });
    return () => {
      alive = false;
    };
  }, [country, version]);
  if (state.status === 'loading') return <p className="muted">{t('fungi.loading')}</p>;
  if (state.status === 'none') return <p className="muted">{t('fungi.noCountry')}</p>;
  if (state.status === 'ready') return <FungiCtx.Provider value={state.data}>{children}</FungiCtx.Provider>;
  const f = plants[country];
  const busy = busyPlants === country;
  const size = f ? formatBytes(f.state === 'missing' ? f.total : f.bytes || f.total, i18n.language) : '';
  return (
    <>
    {before}
    <div className="card stack" data-testid="fungi-pack-offer">
      <p>{navigator.onLine ? t('fungi.pack.offer', { country: t(`country.${country}`) }) : t('fungi.missing')}</p>
      <div>
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy || !navigator.onLine}
          onClick={() => {
            setFailed(false);
            downloadPlants(country).catch(() => setFailed(true));
          }}
          data-testid="fungi-pack-get"
        >
          {busy ? <Loader2 size={18} className="spin" aria-hidden /> : <Sprout size={18} aria-hidden />} {busy ? t('plants.pack.downloading') : t('fungi.pack.get')}
          {size && !busy ? ` (${size})` : ''}
        </button>
      </div>
      {failed && (
        <p className="error" role="alert" data-testid="fungi-pack-error">
          {t('fungi.pack.error')}
        </p>
      )}
      <p className="muted small">{t('fungi.pack.hint')}</p>
    </div>
    </>
  );
}

const ICON = { deadly: Skull, toxic: TriangleAlert, edible: Utensils };
const photoSrc = (f: Fungus) => (f.image ? `${import.meta.env.BASE_URL}fungi/${f.image}` : undefined);
const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Aviso fijo de toda la sección (arriba en cada pantalla): corto, con el porqué en un desplegable (revisión de UX, 2026-11-29). */
export function FungiNotice() {
  const { t } = useTranslation();
  const help = useCountryHelp();
  return (
    <div className="fauna-warning" data-status="prohibida" role="note" data-testid="fungi-notice">
      <strong className="fauna-bite-title">
        <AlertTriangle size={18} aria-hidden /> {t('fungi.noticeTitle')}
      </strong>
      <p>{t('fungi.noticeShort')}</p>
      <Collapsible inline id="fungi-notice-why" title={t('fungi.noticeWhy')}>
        <p>{t('fungi.notice', { help: help.help })}</p>
      </Collapsible>
    </div>
  );
}

/**
 * «¿Alguien comió un hongo?»: pasos cortos y los botones para llamar. Va en todas las pantallas de la sección, también en las fichas de
 * comestibles (el caso más peligroso: alguien creyó que era comestible), y NO depende del paquete: anda aunque no se haya bajado nada.
 */
export function FungiEmergency() {
  const { t } = useTranslation();
  const help = useCountryHelp();
  const country = useSettings((s) => s.settings.country);
  return (
    <section className="fauna-warning fungi-emergency" data-status="prohibida" aria-labelledby="fungi-emergency-title" data-testid="fungi-emergency">
      <h2 id="fungi-emergency-title" className="fauna-bite-title">
        <Skull size={18} aria-hidden /> {t('fungi.emergency.title')}
      </h2>
      <ol className="fungi-emergency-steps">
        {(['call', 'early', 'keep', 'others'] as const).map((k) => (
          <li key={k}>{t(`fungi.emergency.${k}`, { help: help.help, context: country })}</li>
        ))}
      </ol>
      <PoisonCallButtons testId="fungi-call-cni" />
    </section>
  );
}

/** Etiqueta de grupo: «Mortal» y «Tóxico» en rojo; «Comestible» siempre con el recordatorio de que se confunde. */
function GroupBadge({ g }: { g: FungusGroup }) {
  const { t } = useTranslation();
  // Con ícono y en negrita: el color solo no alcanza (lectura a pleno sol, daltonismo). El comestible va en tono de advertencia, no neutro.
  const Icon = g === 'deadly' ? Skull : g === 'toxic' ? TriangleAlert : AlertTriangle;
  return (
    <span className={`fungi-badge fungi-badge-${g}`}>
      <Icon size={16} aria-hidden /> {t(`fungi.badge.${g}`)}
    </span>
  );
}

function fungusItem(f: Fungus, lang: string, extra?: ReactNode): GalleryItem {
  const src = photoSrc(f);
  return {
    id: f.id,
    title: fungusName(f, lang),
    image: src,
    images: src ? [{ src, label: fungusName(f, lang) }] : [],
    href: `/fungi/${f.id}`,
    badges: <GroupBadge g={f.group} />,
    subtitle: (
      <>
        <i>{f.scientific}</i>
        {extra && <> · {extra}</>}
      </>
    ),
  };
}

function Card({ f, lang, where }: { f: Fungus; lang: string; where?: string }) {
  const Icon = ICON[f.group];
  const src = photoSrc(f);
  return (
    <li>
      <Link className="fish-card" to={`/fungi/${f.id}`} data-group={f.group}>
        <span className="fish-card-img">{src ? <PackImg src={src} alt="" loading="lazy" /> : <Icon size={36} aria-hidden />}</span>
        <span>
          <span className="list-main">{fungusName(f, lang)}</span>
          <span className="list-sub">
            <i>{f.scientific}</i>
          </span>
          <GroupBadge g={f.group} />
          {where && <span className="list-sub fauna-zone-where">{where}</span>}
        </span>
      </Link>
    </li>
  );
}

/** «Antes de juntar hongos»: las generalidades con fuente (sin trucos, la latencia, qué llevar a la guardia). */
function GeneralPoints({ open }: { open?: boolean }) {
  const { t, i18n } = useTranslation();
  const data = useFungiData();
  // En inglés o portugués, el texto traducido (mismo orden); las fuentes son las del original.
  const tr = dataLang(i18n.language) ? data.generalI18n?.[dataLang(i18n.language)!] : undefined;
  const general = data.general.map((p, i) => (tr?.[i] ? { ...p, topic: tr[i]!.topic, text: tr[i]!.text } : p));
  if (!general.length) return null;
  return (
    <Collapsible id="fungi-general" testId="fungi-general" title={t('fungi.generalTitle')} defaultOpen={open} summary={<span className="muted small">{t('fungi.generalCount', { count: general.length })}</span>}>
      <ul className="stack">
        {general.map((p, i) => (
          <li key={i}>
            <strong>{p.topic}</strong>
            <p style={{ margin: 0 }}>{p.text}</p>
            {p.sources.length > 0 && (
              <p className="muted small" style={{ margin: 0 }}>
                {p.sources.map((s, k) => (
                  <span key={k}>
                    {k > 0 && ' · '}
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {s.org}
                      </a>
                    ) : (
                      s.org
                    )}
                  </span>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}

/** Lista con buscador y filtros; los mortales arriba y abiertos. */
export function FungiListPage() {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.fungi.title')}</h1>
      <FungiNotice />
      <FungiEmergency />
      <FungiGate>
        <FungiList />
      </FungiGate>
    </div>
  );
}

function FungiList() {
  const { t, i18n } = useTranslation();
  const ALL = useFungiData().species;
  const [kind, setKind] = useState<FungusGroup | 'all'>('all');
  const [q, setQ] = useState('');
  const query = norm(q.trim());
  const hits = ALL.filter((f) => (kind === 'all' || f.group === kind) && (!query || [fungusName(f, i18n.language), f.scientific ?? '', ...(f.aka ?? [])].some((x) => norm(x).includes(query))));
  return (
    <>
      <GeneralPoints />
      <label className="field-label" htmlFor="fungi-search-input">
        {t('fungi.search')}
      </label>
      <input id="fungi-search-input" className="input" type="search" placeholder={t('fungi.searchExample')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="fungi-search" />
      <div className="chips chips-grid" role="group" aria-label={t('fungi.kind')}>
        {(['all', ...FUNGUS_GROUPS] as const).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`fungi-kind-${k}`}>
            {t(`fungi.group.${k}`)}
          </button>
        ))}
      </div>
      {/* Todos los de la lista en pantalla grande (además del botón de cada grupo), mortales primero. */}
      <GalleryButton all testId="gallery-open-fungi-all" items={FUNGUS_GROUPS.flatMap((g) => hits.filter((f) => f.group === g).sort((a, b) => fungusName(a, i18n.language).localeCompare(fungusName(b, i18n.language), i18n.language)).map((f) => fungusItem(f, i18n.language)))} />
      <div className="stack fungi-groups">
      {FUNGUS_GROUPS.map((g) => {
        const list = hits.filter((f) => f.group === g).sort((a, b) => fungusName(a, i18n.language).localeCompare(fungusName(b, i18n.language), i18n.language));
        if (!list.length) return null;
        return (
          <Collapsible
            key={`${g}-${kind}-${!!query}`}
            id={`fungi-${g}`}
            testId={`fungi-${g}`}
            title={t(`fungi.group.${g}`)}
            defaultOpen={kind !== 'all' || !!query || g === 'deadly'}
            summary={<span className="muted small">{t('fungi.count', { count: list.length })}</span>}
            action={<GalleryButton compact items={list.map((f) => fungusItem(f, i18n.language))} testId={`gallery-open-fungi-${g}`} />}
          >
            {g === 'edible' && <p className="muted small">{t('fungi.edibleHint')}</p>}
            <ul className="fish-grid">
              {list.map((f) => (
                <Card key={f.id} f={f} lang={i18n.language} />
              ))}
            </ul>
          </Collapsible>
        );
      })}
      </div>
      {!hits.length && <p className="muted">{t('fungi.none')}</p>}
    </>
  );
}

export function FungusDetailPage() {
  return (
    <FungiGate
      before={
        <>
          <FungiNotice />
          <FungiEmergency />
        </>
      }
    >
      <FungusDetail />
    </FungiGate>
  );
}

function FungusDetail() {
  const { t, i18n } = useTranslation();
  const help = useCountryHelp();
  const country = useSettings((s) => s.settings.country);
  const { id = '' } = useParams();
  const f = useFungiData().species.find((x) => x.id === id);
  if (!f) return <Navigate to="/fungi" replace />;
  const name = fungusName(f, i18n.language);
  const src = photoSrc(f);
  // Orden de la ficha: en los comestibles, «con qué se confunde» primero; en mortales y tóxicos, lo que sirve en una urgencia (qué hacer,
  // cuándo aparecen los síntomas, cuáles son) antes que cómo reconocerlo. Los datos de consulta van plegados al final.
  const first = f.group === 'edible' ? EDIBLE_FIRST : DANGER_FIRST;
  // Textos en el idioma de la app (inglés y portugués: traducción automática pendiente de revisión; lo que falte, en castellano).
  const lang = dataLang(i18n.language);
  const translated = !!(lang && f.i18n?.[lang]);
  const texts = fungusFields(f, i18n.language);
  const origin = (lang && f.i18n?.[lang]?.origin) || f.origin;
  const open = texts.filter(([k]) => !FOLDED.has(k)).sort(([a], [b]) => rank(first, a) - rank(first, b));
  const folded = texts.filter(([k]) => FOLDED.has(k));
  return (
    <div className="stack" data-testid="fungus-page">
      <h1 className="page-title">{name}</h1>
      <p>
        <i>{f.scientific}</i>
        {f.family && <span className="muted"> · {f.family}</span>}
        {origin && <span className="muted"> · {origin}</span>}
      </p>
      {f.aka && <p className="muted small">{t('fauna.aka', { names: f.aka.join(', ') })}</p>}
      {/* Contenido de seguridad traducido por máquina: el aviso no se puede ocultar (como la guía de primeros auxilios en portugués). */}
      {lang && (
        <p className="hint" data-testid="fungus-translation">
          {t(translated ? 'fungi.translationPending' : 'fungi.onlySpanish')}
        </p>
      )}
      <FungiNotice />
      {f.group === 'edible' ? (
        <FungiEmergency />
      ) : (
        <section className="fauna-warning" data-status="prohibida" aria-labelledby="fungus-danger-title" data-testid="fungus-danger">
          <h2 id="fungus-danger-title" className="fauna-bite-title">
            <Skull size={18} aria-hidden /> {t(`fungi.dangerTitle.${f.group}`)}
          </h2>
          <p>{t('fungi.dangerCall', { help: help.help, context: country })}</p>
          <PoisonCallButtons testId="fungus-call-cni" />
        </section>
      )}
      {src && f.group !== 'edible' && <FungusPhoto f={f} name={name} src={src} />}
      {f.group === 'edible' && open[0] && (
        <section className="card stack fungi-key" data-testid={`fungus-field-${open[0][0]}`}>
          <h2 className="section-title">{t(`fungi.field.${open[0][0]}`)}</h2>
          <p>{open[0][1]}</p>
        </section>
      )}
      {src && f.group === 'edible' && <FungusPhoto f={f} name={name} src={src} />}
      {(f.group === 'edible' ? open.slice(1) : open).map(([k, v]) => (
        <section
          key={k}
          className={`card stack${k === 'que_hacer' ? ' fauna-survival' : ''}${k === 'se_confunde_con' || k === 'latencia' ? ' fungi-key' : ''}`}
          data-testid={`fungus-field-${k}`}
        >
          <h2 className="section-title">{t(`fungi.field.${k}`)}</h2>
          <p>{v}</p>
        </section>
      ))}
      {folded.map(([k, v]) => (
        <Collapsible key={k} inline id={`fungus-${k}`} testId={`fungus-field-${k}`} title={t(`fungi.field.${k}`)}>
          <p>{v}</p>
        </Collapsible>
      ))}
      {f.sources.length > 0 && (
        <Collapsible inline id="fungus-sources" title={t('fauna.sources')}>
          <ul className="stack">
            {f.sources.map((s, i) => (
              <li key={i} className="small">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.org}
                  </a>
                ) : (
                  s.org
                )}
                {s.title && ` — ${s.title}`}
                {s.date && ` (${s.date})`}
                {s.license && <span className="muted"> · {s.license}</span>}
              </li>
            ))}
          </ul>
          {f.confidence && <p className="muted small">{f.confidence}</p>}
        </Collapsible>
      )}
    </div>
  );
}

/** Orden de los campos abiertos de la ficha (los que no figuran van después, en el orden de los datos). */
const DANGER_FIRST = ['que_hacer', 'latencia', 'sintomas', 'sindrome', 'como_reconocerlo', 'se_confunde_con'];
const EDIBLE_FIRST = ['se_confunde_con', 'como_reconocerlo', 'precaucion', 'como_se_come'];
const rank = (order: string[], k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
/** Datos de consulta: van plegados al final de la ficha (los textos de los investigadores son largos). */
const FOLDED = new Set(['donde_crece', 'distribucion', 'temporada', 'normas', 'toxico_para_animales', 'en_supervivencia']);

function FungusPhoto({ f, name, src }: { f: Fungus; name: string; src: string }) {
  const { t } = useTranslation();
  return (
    <figure className="fauna-photo stack" style={{ gap: 'var(--sp-2)' }}>
      <PackImg src={src} alt={name} />
      {f.imageCredit && (
        <figcaption className="muted">
          {t('fauna.photo')}{' '}
          {f.imageCredit.url ? (
            <a href={f.imageCredit.url} target="_blank" rel="noreferrer">
              {f.imageCredit.author}
            </a>
          ) : (
            f.imageCredit.author
          )}
          {f.imageCredit.license && `, ${f.imageCredit.license}`}
        </figcaption>
      )}
    </figure>
  );
}

const recordsIn = (f: Fungus, prov: string, dept: string) => f.presence?.[prov]?.[dept] ?? 0;

/** «Hongos en mi zona»: lo registrado en el departamento del lugar y en sus vecinos (GBIF), con los mortales primero. */
export function FungiZonePage() {
  const { t, i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const { place, picker } = usePlacePicker(undefined, { report: false });
  const [manual, setManual] = useState<{ prov: string; dept: string } | null>(null);
  const placeKey = place ? `${place.lat.toFixed(4)},${place.lon.toFixed(4)}` : '';
  useEffect(() => setManual(null), [placeKey]);
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.fungiZone.title')}</h1>
      <FungiNotice />
      <FungiEmergency />
      <FungiGate>
        <LimitsGate offer={<p className="muted">{t('fungi.missing')}</p>}>
          {(geo: LimitsData) => {
            const located = place ? locateIn(geo, place.lat, place.lon) : null;
            const sel = manual ?? (located ? { prov: located.region, dept: located.dept } : null);
            const province = sel && deptsOf(geo, sel.prov).length ? { name: sel.prov, departments: deptsOf(geo, sel.prov) } : undefined;
            return (
              <>
                <section className="card stack" data-testid="fungi-zone-place">
                  {picker}
                  {place && !located && !manual && <p className="muted">{t('fauna.finder.outside', { context: country })}</p>}
                </section>
                {province && sel && (
                  <>
                    <ZoneMap province={province} dept={sel.dept} onPick={(dept) => setManual({ prov: province.name, dept })} />
                    <ZoneFungi geo={geo} prov={province.name} dept={sel.dept} lang={i18n.language} />
                  </>
                )}
              </>
            );
          }}
        </LimitsGate>
        <ZoneNote />
      </FungiGate>
    </div>
  );
}

function ZoneNote() {
  const { t } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const date = useFungiData().presenceSource?.date;
  return date ? <p className="muted small">{t('fungi.zoneNote', { date, context: country })}</p> : <p className="muted small">{t('fungi.zoneNoData')}</p>;
}

function ZoneFungi({ geo, prov, dept, lang }: { geo: LimitsData; prov: string; dept: string; lang: string }) {
  const { t } = useTranslation();
  const ALL = useFungiData().species;
  const neighbors = useMemo(() => {
    const d = findDept(geo, prov, dept);
    return (d?.neighbors ?? []).map((n) => n.split('|') as [string, string]);
  }, [geo, prov, dept]);
  const near = (f: Fungus) => neighbors.filter(([pv, dn]) => recordsIn(f, pv, dn) > 0).map(([, dn]) => dn);
  const list = ALL.filter((f) => recordsIn(f, prov, dept) > 0 || near(f).length > 0);
  const [gallery, setGallery] = useState<number | null>(null);
  if (!list.length) return <p className="muted">{t('fungi.zoneNone', { dept, context: geo.country })}</p>;
  const sorted = (g: FungusGroup) => list.filter((f) => f.group === g).sort((a, b) => recordsIn(b, prov, dept) - recordsIn(a, prov, dept) || fungusName(a, lang).localeCompare(fungusName(b, lang), lang));
  const ordered = FUNGUS_GROUPS.flatMap(sorted);
  const where = (f: Fungus) => (recordsIn(f, prov, dept) > 0 ? t('fungi.here') : t('fungi.near', { list: near(f).slice(0, 3).join(', ') }));
  const items = ordered.map((f) => fungusItem(f, lang, where(f)));
  return (
    <div className="stack" data-testid="fungi-zone-list">
      <button type="button" className="btn zone-gallery-btn" onClick={() => setGallery(0)} data-testid="fungi-zone-gallery-open">
        <Images size={18} aria-hidden /> {t('gallery.showAll')} ({ordered.length})
      </button>
      {gallery !== null && <PhotoGallery items={items} start={gallery} onClose={() => setGallery(null)} />}
      {FUNGUS_GROUPS.map((g) => {
        const group = sorted(g);
        if (!group.length) return null;
        return (
          <Collapsible key={g} id={`fungi-zone-${g}`} testId={`fungi-zone-${g}`} title={t(`fungi.group.${g}`)} defaultOpen={g === 'deadly'} summary={<span className="muted small">{t('fungi.count', { count: group.length })}</span>}>
            <ul className="fish-grid">
              {group.map((f) => (
                <Card key={f.id} f={f} lang={lang} where={where(f)} />
              ))}
            </ul>
          </Collapsible>
        );
      })}
    </div>
  );
}
