import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, Apple, Images, Leaf, Skull } from 'lucide-react';
import { GalleryButton, PhotoGallery, type GalleryItem } from '@/ui/PhotoGallery';
import { Collapsible } from '@/ui/Collapsible';
import { usePlacePicker } from '@/modules/waypoints/PlacePicker';
import { Gate, ZoneMap } from '@/modules/fauna/FaunaPages';
import { locateDept, type FaunaData } from '@/modules/fauna/fauna';
import data from './plants-AR.json';

/**
 * Plantas silvestres (docs/PLANTAS.md): para identificar venenosas, comestibles silvestres y frutales. Los datos van dentro de la app
 * (tools/plants-data/build.mjs). «Plantas en mi zona» usa los registros de GBIF por departamento y los límites del paquete de Fauna.
 * Las venenosas llevan siempre el aviso de qué hacer y el Centro Nacional de Intoxicaciones; las comestibles, con qué se confunden.
 */

type Group = 'poison' | 'edible' | 'fruit';
interface Plant {
  id: string;
  group: Group;
  name: { es: string; en?: string; pt?: string };
  aka?: string[];
  scientific?: string;
  family?: string;
  origin?: string;
  fields: [string, string][];
  sources: { org?: string; title?: string; url?: string; date?: string }[];
  confidence?: string;
  image?: string;
  imageCredit?: { author?: string; license?: string; url?: string };
  presence?: Record<string, Record<string, number>>;
}
const PLANTS = (data as unknown as { species: Plant[] }).species;
const GROUPS: Group[] = ['poison', 'edible', 'fruit'];
const ICON = { poison: Skull, edible: Leaf, fruit: Apple };

/** Una planta para el visor a pantalla completa. */
function plantItem(p: Plant, lang: string, t: (k: string, o?: Record<string, unknown>) => string, extra?: ReactNode): GalleryItem {
  return {
    id: p.id,
    title: nameOf(p, lang),
    image: p.image ? `${import.meta.env.BASE_URL}plants/${p.image}` : undefined,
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
  return (
    <div className="fauna-warning" role="note" data-testid="plants-notice">
      <strong className="fauna-bite-title">
        <AlertTriangle size={18} aria-hidden /> {t('plants.noticeTitle')}
      </strong>
      <p>{t('plants.notice')}</p>
    </div>
  );
}

function Card({ p, lang }: { p: Plant; lang: string }) {
  const { t } = useTranslation();
  const Icon = ICON[p.group];
  return (
    <li>
      <Link className="fish-card" to={`/plants/${p.id}`} data-group={p.group}>
        <span className="fish-card-img">{p.image ? <img src={`${import.meta.env.BASE_URL}plants/${p.image}`} alt="" loading="lazy" /> : <Icon size={36} aria-hidden />}</span>
        <span>
          <span className="list-main">{nameOf(p, lang)}</span>
          <span className="list-sub">
            <i>{p.scientific}</i>
          </span>
          {p.group === 'poison' && <span className="fauna-banned">{t('plants.poisonBadge')}</span>}
        </span>
      </Link>
    </li>
  );
}

/** Lista con buscador y filtros (todas, venenosas, comestibles, frutales); sin filtro ni búsqueda, cada grupo empieza cerrado. */
export function PlantsListPage() {
  const { t, i18n } = useTranslation();
  const [kind, setKind] = useState<Group | 'all'>('all');
  const [q, setQ] = useState('');
  const query = norm(q.trim());
  const hits = PLANTS.filter((p) => (kind === 'all' || p.group === kind) && (!query || [nameOf(p, i18n.language), p.scientific ?? '', ...(p.aka ?? [])].some((x) => norm(x).includes(query))));
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.plantsWild.title')}</h1>
      <PlantsNotice />
      <input className="input" type="search" placeholder={t('plants.search')} aria-label={t('plants.search')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="plants-search" />
      <div className="chips" role="group" aria-label={t('plants.kind')}>
        {(['all', ...GROUPS] as const).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`plants-kind-${k}`}>
            {t(`plants.group.${k}`)}
          </button>
        ))}
      </div>
      {GROUPS.map((g) => {
        const list = hits.filter((p) => p.group === g).sort((a, b) => nameOf(a, i18n.language).localeCompare(nameOf(b, i18n.language), 'es'));
        if (!list.length) return null;
        return (
          <Collapsible key={`${g}-${kind}-${!!query}`} id={`plants-${g}`} testId={`plants-${g}`} title={t(`plants.group.${g}`)} defaultOpen={kind !== 'all' || !!query} summary={<span className="muted small">{t('plants.count', { count: list.length })}</span>} action={<GalleryButton compact items={list.map((p) => plantItem(p, i18n.language, t))} testId={`gallery-open-${g}`} />}>
            <ul className="fish-grid">
              {list.map((p) => (
                <Card key={p.id} p={p} lang={i18n.language} />
              ))}
            </ul>
          </Collapsible>
        );
      })}
      {!hits.length && <p className="muted">{t('plants.none')}</p>}
    </div>
  );
}

export function PlantDetailPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const p = PLANTS.find((x) => x.id === id);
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
          <p>{t('plants.poisonCall')}</p>
        </div>
      ) : (
        <PlantsNotice />
      )}
      {p.image && (
        <figure className="fauna-photo">
          <img src={`${import.meta.env.BASE_URL}plants/${p.image}`} alt={name} />
          {p.imageCredit && (
            <figcaption className="muted">
              {t('fauna.photo')}{' '}
              {p.imageCredit.url ? (
                <a href={p.imageCredit.url} target="_blank" rel="noreferrer">
                  {p.imageCredit.author}
                </a>
              ) : (
                p.imageCredit.author
              )}
              {p.imageCredit.license && `, ${p.imageCredit.license}`}
            </figcaption>
          )}
        </figure>
      )}
      {p.fields.map(([k, v]) => (
        <section key={k} className={`card stack${k === 'que_hacer' ? ' fauna-survival' : ''}`}>
          <h2 className="section-title">{t(`plants.field.${k}`)}</h2>
          <p>{v}</p>
        </section>
      ))}
      {p.sources.length > 0 && (
        <Collapsible inline id="plant-sources" title={t('fauna.sources')}>
          <ul className="stack">
            {p.sources.map((s, i) => (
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
  const { place, picker } = usePlacePicker(undefined, { report: false });
  const [manual, setManual] = useState<{ prov: string; dept: string } | null>(null);
  const placeKey = place ? `${place.lat.toFixed(4)},${place.lon.toFixed(4)}` : '';
  useEffect(() => setManual(null), [placeKey]);
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.plantsZone.title')}</h1>
      <PlantsNotice />
      <Gate>
        {(geo: FaunaData) => {
          const located = place ? locateDept(geo, place.lat, place.lon) : null;
          const sel = manual ?? (located ? { prov: located.province.name, dept: located.dept } : null);
          const province = sel ? geo.provinces.find((p) => p.name === sel.prov) : undefined;
          return (
            <>
              <section className="card stack" data-testid="plants-zone-place">
                {picker}
                {place && !located && !manual && <p className="muted">{t('fauna.finder.outside')}</p>}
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
      </Gate>
      <p className="muted small">{t('plants.zoneNote', { date: (data as { presenceSource?: { date?: string } }).presenceSource?.date ?? '' })}</p>
    </div>
  );
}

function ZonePlants({ geo, prov, dept, lang }: { geo: FaunaData; prov: string; dept: string; lang: string }) {
  const { t } = useTranslation();
  const neighbors = useMemo(() => {
    const d = geo.provinces.find((p) => p.name === prov)?.departments?.find((x) => x.name === dept);
    return (d?.neighbors ?? []).map((n) => n.split('|') as [string, string]);
  }, [geo, prov, dept]);
  const near = (p: Plant) => neighbors.filter(([pv, dn]) => recordsIn(p, pv, dn) > 0).map(([, dn]) => dn);
  const list = PLANTS.filter((p) => recordsIn(p, prov, dept) > 0 || near(p).length > 0);
  const [gallery, setGallery] = useState<number | null>(null);
  if (!list.length) return <p className="muted">{t('plants.zoneNone', { dept })}</p>;
  const sorted = (g: Group) => list.filter((p) => p.group === g).sort((a, b) => recordsIn(b, prov, dept) - recordsIn(a, prov, dept) || nameOf(a, lang).localeCompare(nameOf(b, lang), 'es'));
  // Visor a pantalla completa: todas, en el orden de la lista (venenosas primero).
  const ordered = GROUPS.flatMap(sorted);
  const where = (p: Plant) => (recordsIn(p, prov, dept) > 0 ? t('plants.here') : t('plants.near', { list: near(p).slice(0, 3).join(', ') }));
  const items: GalleryItem[] = ordered.map((p) => plantItem(p, lang, t, where(p)));
  return (
    <div className="stack" data-testid="plants-zone-list">
      <button type="button" className="btn zone-gallery-btn" onClick={() => setGallery(0)} data-testid="zone-gallery-open">
        <Images size={18} aria-hidden /> {t('gallery.show')} ({ordered.length})
      </button>
      {gallery !== null && <PhotoGallery items={items} start={gallery} onClose={() => setGallery(null)} />}
      {GROUPS.map((g) => {
        const items = sorted(g);
        if (!items.length) return null;
        return (
          <Collapsible key={g} id={`plants-zone-${g}`} testId={`plants-zone-${g}`} title={t(`plants.group.${g}`)} defaultOpen={g === 'poison'} summary={<span className="muted small">{t('plants.count', { count: items.length })}</span>} action={<GalleryButton compact items={items.map((p) => plantItem(p, lang, t, where(p)))} testId={`gallery-open-zone-${g}`} />}>
            <ul className="list list-flat">
              {items.map((p) => (
                <li key={p.id}>
                  <Link className="list-row" to={`/plants/${p.id}`}>
                    {p.image ? <img className="crop-thumb" src={`${import.meta.env.BASE_URL}plants/${p.image}`} alt="" loading="lazy" /> : null}
                    <span className="list-main">
                      <span className="list-title">{nameOf(p, lang)}</span>
                      <span className="list-sub">{recordsIn(p, prov, dept) > 0 ? t('plants.here') : t('plants.near', { list: near(p).slice(0, 3).join(', ') })}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Collapsible>
        );
      })}
    </div>
  );
}
