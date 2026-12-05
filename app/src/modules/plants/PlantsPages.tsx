import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PackImg } from '@/ui/PackImg';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, Apple, ChevronLeft, ChevronRight, Images, Leaf, Skull } from 'lucide-react';
import { GalleryButton, PhotoGallery, type GalleryItem } from '@/ui/PhotoGallery';
import { Collapsible } from '@/ui/Collapsible';
import { usePlacePicker } from '@/modules/waypoints/PlacePicker';
import { ZoneMap } from '@/modules/fauna/FaunaPages';
import { LimitsGate } from '@/modules/regions/LimitsGate';
import { deptsOf, findDept, locateIn, type LimitsData } from '@/modules/regions/limits';
import { Loader2 } from 'lucide-react';
import { createContext, useContext } from 'react';
import { useSettings } from '@/core/settings/settings';
import { useCountryPackStore } from '@/modules/emergency/useCountryPacks';
import { formatBytes } from '@/modules/emergency/countryDownload';
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';
import { PLANTS_COUNTRIES, hasPlantsData, loadPlantsData, type Plant, type PlantGroup, type PlantsData } from './plants';
import { PoisonCallButtons, useCountryHelp } from '@/modules/firstAid/guides/CountryCalls';

/**
 * Plantas silvestres (docs/PLANTAS.md): para identificar venenosas, comestibles silvestres y frutales. Los datos van dentro de la app

 * en un paquete aparte (plants-<PAÍS>.json, tools/plants-data/build.mjs), que se baja desde la sección o Ajustes → País. «Plantas en mi zona» usa los registros de GBIF por departamento y los límites del paquete de Fauna.
 * Las venenosas llevan siempre el aviso de qué hacer y el Centro Nacional de Intoxicaciones; las comestibles, con qué se confunden.
 */

type Group = PlantGroup;

// Los datos vienen del paquete de plantas (descarga aparte): cada pantalla los recibe de <PlantsGate>.
const PlantsCtx = createContext<PlantsData | null>(null);
const usePlantsData = () => useContext(PlantsCtx)!;

type GateState = { status: 'loading' } | { status: 'none' } | { status: 'missing' } | { status: 'notDownloaded' } | { status: 'ready'; data: PlantsData };

/** Lee el paquete de plantas del país; si no está guardado, ofrece bajarlo (como Fauna y Pesca). */
function PlantsGate({ children }: { children: ReactNode }) {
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
    if (!PLANTS_COUNTRIES.includes(country)) {
      setState({ status: 'none' });
      return;
    }
    let alive = true;
    void hasPlantsData(country).then(async (stored) => {
      if (!stored) {
        if (alive) setState({ status: 'notDownloaded' });
        return;
      }
      const d = await loadPlantsData(country);
      if (alive) setState(d ? { status: 'ready', data: d } : { status: 'missing' });
    });
    return () => {
      alive = false;
    };
  }, [country, version]);
  if (state.status === 'loading') return <p className="muted">{t('plants.loading')}</p>;
  if (state.status === 'none') return <p className="muted">{t('plants.noCountry')}</p>;
  if (state.status === 'ready') return <PlantsCtx.Provider value={state.data}>{children}</PlantsCtx.Provider>;
  const f = plants[country];
  const busy = busyPlants === country;
  const size = f ? formatBytes(f.state === 'missing' ? f.total : f.bytes || f.total, i18n.language) : '';
  return (
    <div className="card stack" data-testid="plants-pack-offer">
      <p>{navigator.onLine ? t('plants.pack.offer', { country: t(`country.${country}`) }) : t('plants.missing')}</p>
      <div>
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy || !navigator.onLine}
          onClick={() => {
            setFailed(false);
            downloadPlants(country).catch(() => setFailed(true));
          }}
          data-testid="plants-pack-get"
        >
          {busy ? <Loader2 size={18} className="spin" aria-hidden /> : <Leaf size={18} aria-hidden />} {busy ? t('plants.pack.downloading') : t('plants.pack.get')}
          {size && !busy ? ` (${size})` : ''}
        </button>
      </div>
      {failed && (
        <p className="error" role="alert" data-testid="plants-pack-error">
          {t('fungi.pack.error')}
        </p>
      )}
      <p className="muted small">{t('plants.pack.hint')}</p>
    </div>
  );
}
const GROUPS: Group[] = ['poison', 'edible', 'fruit'];
const ICON = { poison: Skull, edible: Leaf, fruit: Apple };

/** Una planta para el visor a pantalla completa. */
/** Todas las fotos de una planta: la principal y las de fruto, flor y hojas (si hay), con la etiqueta de cada una. */
function plantPhotos(p: Plant, t: (k: string) => string) {
  const base = import.meta.env.BASE_URL;
  const list = p.image ? [{ src: `${base}plants/${p.image}`, label: t('plants.part.main'), credit: p.imageCredit }] : [];
  for (const x of p.images ?? []) list.push({ src: `${base}plants/${x.image}`, label: t(`plants.part.${x.part}`), credit: x.credit });
  return list;
}

/** Deslizador de la ficha: deslizar el dedo, las flechas o los botones de parte cambian la foto; abajo, el crédito de la que se ve. */
function PlantPhotos({ p, name }: { p: Plant; name: string }) {
  const { t } = useTranslation();
  const photos = plantPhotos(p, t);
  const [k, setK] = useState(0);
  const touch = useRef<number | null>(null);
  if (!photos.length) return null;
  const ph = photos[Math.min(k, photos.length - 1)]!;
  const go = (d: number) => setK((x) => (x + d + photos.length) % photos.length);
  return (
    <figure className="fauna-photo stack" data-testid="plant-photos" style={{ gap: 'var(--sp-2)' }}>
      <div
        className="photo-slider"
        onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const x0 = touch.current;
          const x1 = e.changedTouches[0]?.clientX;
          touch.current = null;
          if (x0 != null && x1 != null && Math.abs(x1 - x0) > 50) go(x1 < x0 ? 1 : -1);
        }}
      >
        <PackImg src={ph.src} alt={`${name} (${ph.label})`} />
        {photos.length > 1 && (
          <>
            <button type="button" className="photo-slider-arrow prev" aria-label={t('gallery.prev')} onClick={() => go(-1)}>
              <ChevronLeft size={24} aria-hidden />
            </button>
            <button type="button" className="photo-slider-arrow next" aria-label={t('gallery.next')} onClick={() => go(1)} data-testid="plant-photo-next">
              <ChevronRight size={24} aria-hidden />
            </button>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="chips" role="group" aria-label={t('gallery.parts')}>
          {photos.map((x, i) => (
            <button key={i} type="button" className="chip" aria-pressed={i === k} onClick={() => setK(i)} data-testid={`plant-photo-part-${i}`}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      {ph.credit && (
        <figcaption className="muted">
          {t('fauna.photo')}{' '}
          {ph.credit.url ? (
            <a href={ph.credit.url} target="_blank" rel="noreferrer">
              {ph.credit.author}
            </a>
          ) : (
            ph.credit.author
          )}
          {ph.credit.license && `, ${ph.credit.license}`}
        </figcaption>
      )}
    </figure>
  );
}

function plantItem(p: Plant, lang: string, t: (k: string, o?: Record<string, unknown>) => string, extra?: ReactNode): GalleryItem {
  return {
    id: p.id,
    title: nameOf(p, lang),
    image: p.image ? `${import.meta.env.BASE_URL}plants/${p.image}` : undefined,
    images: plantPhotos(p, t).map(({ src, label }) => ({ src, label })),
    href: `/plants/${p.id}`,
    badges: p.group === 'poison' ? <span className="fauna-banned">{t('plants.poisonBadge')}</span> : <span className="pill">{t(`plants.group.${p.group}`)}</span>,
    subtitle: (
      <>
        <i>{p.scientific}</i>
        {extra && <> · {extra}</>}
      </>
    ),
  };
}

const nameOf = (p: Plant, lang: string) => (lang.startsWith('en') ? p.name.en : lang.startsWith('pt') ? p.name.pt : undefined) ?? p.name.es;
const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Aviso fijo: identificar una planta por una foto o una ficha no es seguro; ante la duda, no se come. */
function PlantsNotice() {
  const { t } = useTranslation();
  const help = useCountryHelp();
  return (
    <div className="fauna-warning" role="note" data-testid="plants-notice">
      <strong className="fauna-bite-title">
        <AlertTriangle size={18} aria-hidden /> {t('plants.noticeTitle')}
      </strong>
      {/* Corto arriba, con el porqué plegado: el aviso entero ocupaba 620 de 844 px y tapaba el buscador (revisión, 2026-11-30). */}
      <p>{t('plants.noticeShort', { number: help.poison ?? help.ambulance })}</p>
      <Collapsible inline id="plants-notice-why" title={t('plants.noticeWhy')}>
        <p>{t('plants.notice', { help: help.help })}</p>
      </Collapsible>
    </div>
  );
}

/** Ficha chica de una planta. `where`: una línea extra (en «Plantas en mi zona», si se registró acá o cerca). */
function Card({ p, lang, where }: { p: Plant; lang: string; where?: string }) {
  const { t } = useTranslation();
  const Icon = ICON[p.group];
  return (
    <li>
      <Link className="fish-card" to={`/plants/${p.id}`} data-group={p.group}>
        <span className="fish-card-img">{p.image ? <PackImg src={`${import.meta.env.BASE_URL}plants/${p.image}`} alt="" loading="lazy" /> : <Icon size={36} aria-hidden />}</span>
        <span>
          <span className="list-main">{nameOf(p, lang)}</span>
          <span className="list-sub">
            <i>{p.scientific}</i>
          </span>
          {p.group === 'poison' && <span className="fauna-banned">{t('plants.poisonBadge')}</span>}
          {where && <span className="list-sub fauna-zone-where">{where}</span>}
        </span>
      </Link>
    </li>
  );
}

/** Lista con buscador y filtros (todas, venenosas, comestibles, frutales); sin filtro ni búsqueda, cada grupo empieza cerrado. */
export function PlantsListPage() {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.plantsWild.title')}</h1>
      <PlantsGate>
        <PlantsList />
      </PlantsGate>
    </div>
  );
}

function PlantsList() {
  const { t, i18n } = useTranslation();
  const PLANTS = usePlantsData().species;
  const [kind, setKind] = useState<Group | 'all'>('all');
  const [q, setQ] = useState('');
  const query = norm(q.trim());
  const hits = PLANTS.filter((p) => (kind === 'all' || p.group === kind) && (!query || [nameOf(p, i18n.language), p.scientific ?? '', ...(p.aka ?? [])].some((x) => norm(x).includes(query))));
  return (
    <>
      <PlantsNotice />
      <input className="input" type="search" placeholder={t('plants.search')} aria-label={t('plants.search')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="plants-search" />
      <div className="chips chips-grid" role="group" aria-label={t('plants.kind')}>
        {(['all', ...GROUPS] as const).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`plants-kind-${k}`}>
            {t(`plants.group.${k}`)}
          </button>
        ))}
      </div>
      {/* Todas las de la lista en pantalla grande (además del botón de cada grupo), con el filtro y la búsqueda aplicados. */}
      <GalleryButton all testId="gallery-open-all" items={GROUPS.flatMap((g) => hits.filter((p) => p.group === g).sort((a, b) => nameOf(a, i18n.language).localeCompare(nameOf(b, i18n.language), 'es')).map((p) => plantItem(p, i18n.language, t)))} />
      {GROUPS.map((g) => {
        const list = hits.filter((p) => p.group === g).sort((a, b) => nameOf(a, i18n.language).localeCompare(nameOf(b, i18n.language), 'es'));
        if (!list.length) return null;
        return (
          <Collapsible key={`${g}-${kind}-${!!query}`} id={`plants-${g}`} testId={`plants-${g}`} title={t(`plants.group.${g}`)} defaultOpen={kind !== 'all' || !!query || g === 'poison'} summary={<span className="muted small">{t('plants.count', { count: list.length })}</span>} action={<GalleryButton compact items={list.map((p) => plantItem(p, i18n.language, t))} testId={`gallery-open-${g}`} />}>
            <ul className="fish-grid">
              {list.map((p) => (
                <Card key={p.id} p={p} lang={i18n.language} />
              ))}
            </ul>
          </Collapsible>
        );
      })}
      {!hits.length && <p className="muted">{t('plants.none')}</p>}
    </>
  );
}

export function PlantDetailPage() {
  return (
    <PlantsGate>
      <PlantDetail />
    </PlantsGate>
  );
}

function PlantDetail() {
  const { t, i18n } = useTranslation();
  const help = useCountryHelp();
  const country = useSettings((s) => s.settings.country);
  const { id = '' } = useParams();
  const p = usePlantsData().species.find((x) => x.id === id);
  if (!p) return <Navigate to="/plants" replace />;
  const name = nameOf(p, i18n.language);
  return (
    <div className="stack" data-testid="plant-page">
      <h1 className="page-title">{name}</h1>
      <p>
        <i>{p.scientific}</i>
        {p.family && <span className="muted"> · {p.family}</span>}
        {p.origin && <span className="muted"> · {p.origin}</span>}
      </p>
      {p.aka && <p className="muted small">{t('fauna.aka', { names: p.aka.join(', ') })}</p>}
      {p.group === 'poison' ? (
        <div className="fauna-warning" data-status="prohibida" role="note" data-testid="plant-poison">
          <strong className="fauna-bite-title">
            <Skull size={18} aria-hidden /> {t('plants.poisonTitle')}
          </strong>
          <p>{t('plants.poisonCall', { help: help.help })}</p>
          <PoisonCallButtons testId="plant-call-cni" />
        </div>
      ) : (
        <PlantsNotice />
      )}
      <PlantPhotos p={p} name={name} />
      {p.fields.filter(([k]) => !(COMMERCIAL_BUILD && p.nonCommercialFields?.includes(k))).map(([k, v]) => (
        <section key={k} className={`card stack${k === 'que_hacer' ? ' fauna-survival' : ''}`}>
          <h2 className="section-title">{t(`plants.field.${k}`, { context: country })}</h2>
          <p>{v}</p>
        </section>
      ))}
      {p.sources.length > 0 && (
        <Collapsible inline id="plant-sources" title={t('fauna.sources')}>
          <ul className="stack">
            {p.sources.filter((s) => !(COMMERCIAL_BUILD && s.nonCommercial)).map((s, i) => (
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
          {p.confidence && <p className="muted small">{p.confidence}</p>}
        </Collapsible>
      )}
    </div>
  );
}

const recordsIn = (p: Plant, prov: string, dept: string) => p.presence?.[prov]?.[dept] ?? 0;

/** «Plantas en mi zona»: lo registrado en el departamento del lugar y en sus vecinos (GBIF), con las venenosas primero. */
export function PlantsZonePage() {
  const { t, i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const { place, picker } = usePlacePicker(undefined, { report: false });
  const [manual, setManual] = useState<{ prov: string; dept: string } | null>(null);
  const placeKey = place ? `${place.lat.toFixed(4)},${place.lon.toFixed(4)}` : '';
  useEffect(() => setManual(null), [placeKey]);
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.plantsZone.title')}</h1>
      <PlantsGate>
      <PlantsNotice />
      <LimitsGate offer={<p className="muted">{t('plants.missing')}</p>}>
        {(geo: LimitsData) => {
          const located = place ? locateIn(geo, place.lat, place.lon) : null;
          const sel = manual ?? (located ? { prov: located.region, dept: located.dept } : null);
          const province = sel && deptsOf(geo, sel.prov).length ? { name: sel.prov, departments: deptsOf(geo, sel.prov) } : undefined;
          return (
            <>
              <section className="card stack" data-testid="plants-zone-place">
                {picker}
                {place && !located && !manual && <p className="muted">{t('fauna.finder.outside', { context: country })}</p>}
              </section>
              {province && sel && (
                <>
                  <ZoneMap province={province} dept={sel.dept} onPick={(dept) => setManual({ prov: province.name, dept })} />
                  <ZonePlants geo={geo} prov={province.name} dept={sel.dept} lang={i18n.language} />
                </>
              )}
            </>
          );
        }}
      </LimitsGate>
      <ZoneNote />
      </PlantsGate>
    </div>
  );
}

function ZoneNote() {
  const { t } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  return <p className="muted small">{t('plants.zoneNote', { context: country, date: usePlantsData().presenceSource?.date ?? '' })}</p>;
}

function ZonePlants({ geo, prov, dept, lang }: { geo: LimitsData; prov: string; dept: string; lang: string }) {
  const { t } = useTranslation();
  const PLANTS = usePlantsData().species;
  const neighbors = useMemo(() => {
    const d = findDept(geo, prov, dept);
    return (d?.neighbors ?? []).map((n) => n.split('|') as [string, string]);
  }, [geo, prov, dept]);
  const near = (p: Plant) => neighbors.filter(([pv, dn]) => recordsIn(p, pv, dn) > 0).map(([, dn]) => dn);
  const list = PLANTS.filter((p) => recordsIn(p, prov, dept) > 0 || near(p).length > 0);
  const [gallery, setGallery] = useState<number | null>(null);
  if (!list.length) return <p className="muted">{t('plants.zoneNone', { context: geo.country, dept })}</p>;
  const sorted = (g: Group) => list.filter((p) => p.group === g).sort((a, b) => recordsIn(b, prov, dept) - recordsIn(a, prov, dept) || nameOf(a, lang).localeCompare(nameOf(b, lang), 'es'));
  // Visor a pantalla completa: todas, en el orden de la lista (venenosas primero).
  const ordered = GROUPS.flatMap(sorted);
  const where = (p: Plant) => (recordsIn(p, prov, dept) > 0 ? t('plants.here') : t('plants.near', { list: near(p).slice(0, 3).join(', ') }));
  const items: GalleryItem[] = ordered.map((p) => plantItem(p, lang, t, where(p)));
  return (
    <div className="stack" data-testid="plants-zone-list">
      <button type="button" className="btn zone-gallery-btn" onClick={() => setGallery(0)} data-testid="zone-gallery-open">
        <Images size={18} aria-hidden /> {t('gallery.showAll')} ({ordered.length})
      </button>
      {gallery !== null && <PhotoGallery items={items} start={gallery} onClose={() => setGallery(null)} />}
      {GROUPS.map((g) => {
        const items = sorted(g);
        if (!items.length) return null;
        return (
          <Collapsible key={g} id={`plants-zone-${g}`} testId={`plants-zone-${g}`} title={t(`plants.group.${g}`)} defaultOpen={g === 'poison'} summary={<span className="muted small">{t('plants.count', { count: items.length })}</span>} action={<GalleryButton compact items={items.map((p) => plantItem(p, lang, t, where(p)))} testId={`gallery-open-zone-${g}`} />}>
            <ul className="fish-grid">
              {items.map((p) => (
                <Card key={p.id} p={p} lang={lang} where={where(p)} />
              ))}
            </ul>
          </Collapsible>
        );
      })}
    </div>
  );
}
