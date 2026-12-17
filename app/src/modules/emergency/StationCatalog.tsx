import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioReceiver } from 'lucide-react';
import { distanceMeters } from '@/core/geo/geo';
import type { Country } from '@/core/settings/settings';
import { useOnline } from '@/core/useOnline';
import { loadDataFile } from './dataFile';
import { formatDistance } from './parts';
import { canPlayUrl, StreamButton } from './ListenControls';
import { FavoriteButton } from './radioFavorites';

/** Una emisora del catálogo (`data/radio-<país>.json`, tools/radio-data): nombre, transmisión, etiquetas, géneros, provincia, lugar. */
export interface CatalogStation {
  id: string;
  n: string;
  /** Dirección de la transmisión; las del registro oficial que no se cruzaron con ninguna no tienen: solo se sintonizan con el dial. */
  u?: string;
  /** Localidad (las del registro oficial). */
  l?: string;
  /** Frecuencia del dial («FM 99.9», «AM 790»), si se conoce: para sintonizarla con una radio a pila. */
  f?: string;
  t?: string;
  /** Géneros: n noticias, s deportes, m música. */
  g?: string;
  s?: string;
  lat?: number;
  lon?: number;
  b?: number;
}
interface Catalog {
  generatedAt: string;
  /** Registro oficial de emisoras del país (frecuencias del dial), si hay. */
  registry?: { source: string; url: string; date: string };
  stations: CatalogStation[];
}

const FILTERS = ['all', 'near', 'dial', 'n', 'm', 's'] as const;
type Filter = (typeof FILTERS)[number];
/** «Cerca»: emisoras con lugar a menos de esto del lugar elegido. */
const NEAR_M = 100_000;
const PAGE = 40;
const GROUP_KEY = 'vikarg.radioGrouped';

const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Filtra y ordena el catálogo: por texto (nombre, etiquetas, provincia), por género o por cercanía. Exportada para las pruebas. */
export function filterStations(list: CatalogStation[], q: string, filter: Filter, place: { lat: number; lon: number } | null): (CatalogStation & { d?: number })[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  let out: (CatalogStation & { d?: number })[] = list.filter((s) => {
    const hay = fold(`${s.n} ${s.f ?? ''} ${s.l ?? ''} ${s.t ?? ''} ${s.s ?? ''}`);
    const pass = filter === 'all' || filter === 'near' || (filter === 'dial' ? !!s.f : (s.g ?? '').includes(filter));
    return words.every((w) => hay.includes(w)) && pass;
  });
  if (filter === 'near') {
    if (!place) return [];
    out = out
      .filter((s) => s.lat !== undefined && s.lon !== undefined)
      .map((s) => ({ ...s, d: distanceMeters(place, { lat: s.lat!, lon: s.lon! }) }))
      .filter((s) => s.d! <= NEAR_M)
      .sort((a, b) => a.d! - b.d!);
  }
  return out;
}

/** Los países con catálogo (todos los de la app), en el orden del selector. */
const COUNTRIES: Country[] = ['AR', 'BO', 'BR', 'CL', 'PY', 'PE', 'UY'];

/** Agrupa por provincia o estado, de la que más emisoras tiene a la que menos; las que no dicen dónde, al final. */
export function byProvince(list: CatalogStation[]): { name: string; stations: CatalogStation[] }[] {
  const groups = new Map<string, CatalogStation[]>();
  for (const s of list) {
    const k = s.s ?? '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(s);
  }
  return [...groups.entries()]
    .map(([name, stations]) => ({ name, stations }))
    .sort((a, b) => (a.name === '') !== (b.name === '') ? (a.name === '' ? 1 : -1) : b.stations.length - a.stations.length || a.name.localeCompare(b.name));
}

/**
 * Emisoras por internet de cada país de la app (etapa 2 de Radio AM/FM, pedido del dueño, 2026-12-17): país (por defecto, el del lugar),
 * buscador y filtros por género y por cercanía. Sin buscar, van agrupadas por provincia y plegadas, para no mostrar mil emisoras juntas.
 * Los catálogos vienen dentro de la APK; en la web se bajan una vez y quedan guardados. Sin red se puede buscar, pero no escuchar.
 */
export function StationCatalog({ country, place }: { country: Country; place: { lat: number; lon: number } | null }) {
  const { t } = useTranslation();
  const [cc, setCc] = useState<Country>(country);
  useEffect(() => setCc(country), [country]);
  const [catalog, setCatalog] = useState<Catalog | null | 'missing'>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  // Agrupar por provincia o una sola lista por popularidad (el catálogo ya viene de la más escuchada a la menos); queda guardado.
  const [grouped, setGrouped] = useState(() => localStorage.getItem(GROUP_KEY) !== '0');
  const toggleGrouped = (on: boolean) => {
    setGrouped(on);
    try {
      localStorage.setItem(GROUP_KEY, on ? '1' : '0');
    } catch {
      /* sin almacenamiento: vale hasta cerrar la app */
    }
  };
  useEffect(() => {
    let live = true;
    setCatalog(null);
    void loadDataFile<Catalog>(`radio-${cc}.json`).then(
      (c) => live && setCatalog(c),
      () => live && setCatalog('missing'),
    );
    return () => {
      live = false;
    };
  }, [cc]);
  // En la web no se ven las http (no pueden sonar en la página); en la APK, todas.
  const list = useMemo(() => (catalog && catalog !== 'missing' ? filterStations(catalog.stations.filter((s) => !s.u || canPlayUrl(s.u)), q, filter, place) : []), [catalog, q, filter, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  // Buscando, «Cerca» o sin agrupar: una lista directa. Si no, por provincia.
  const flat = !grouped || q.trim() !== '' || filter === 'near';
  const groups = useMemo(() => (flat ? [] : byProvince(list)), [flat, list]);

  return (
    <section className="card stack" aria-labelledby="catalog-title" data-testid="radio-catalog">
      <h2 id="catalog-title" className="section-title" style={{ margin: 0 }}>{t('radio.amFm.catalogTitle', { country: t(`country.${cc}`) })}</h2>
      <div className="field">
        <label htmlFor="radio-country">{t('radio.amFm.country')}</label>
        <select id="radio-country" className="input" value={cc} onChange={(e) => setCc(e.target.value as Country)} data-testid="radio-country">
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {t(`country.${c}`)}
            </option>
          ))}
        </select>
      </div>
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('radio.amFm.searchHint')} aria-label={t('radio.amFm.search')} data-testid="radio-search" />
      <div className="chips" role="group" aria-label={t('radio.amFm.filter')}>
        {FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`radio-filter-${f}`}>
            {t(`radio.amFm.filters.${f}`)}
          </button>
        ))}
      </div>
      {catalog === null ? (
        <p className="hint" style={{ margin: 0 }}>{t('radio.amFm.loading')}</p>
      ) : catalog === 'missing' ? (
        <p className="empty">{t('radio.amFm.catalogMissing')}</p>
      ) : (
        <>
          <label className="check">
            <input type="checkbox" checked={grouped} onChange={(e) => toggleGrouped(e.target.checked)} data-testid="radio-grouped" />
            {t('radio.amFm.grouped')}
          </label>
          <p className="hint" style={{ margin: 0 }} aria-live="polite">
            {filter === 'near' && !place ? t('emergency.needPlace') : t('radio.amFm.count', { count: list.length })}
          </p>
          {flat ? (
            <StationList stations={list} key={`${cc}|${q}|${filter}|${grouped}`} />
          ) : (
            <div className="stack" style={{ gap: 6 }} data-testid="radio-provinces">
              {groups.map((g) => (
                <ProvinceGroup key={`${cc}|${filter}|${g.name}`} name={g.name || t('radio.amFm.noProvince')} stations={g.stations} />
              ))}
            </div>
          )}
          <p className="hint" style={{ margin: 0 }}>{t('radio.amFm.catalogNote', { date: catalog.generatedAt.slice(0, 10) })}</p>
          {catalog.registry && (
            <p className="hint" style={{ margin: 0 }} data-testid="radio-registry-note">
              {t('radio.amFm.registryNote', { source: catalog.registry.source, date: catalog.registry.date })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Una provincia plegada: la lista se arma recién al abrirla (con todas armadas, eran miles de filas ocultas). */
function ProvinceGroup({ name, stations }: { name: string; stations: CatalogStation[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="radio-province" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{name}</span>
        <span className="hint">{stations.length}</span>
      </summary>
      {open && <StationList stations={stations} />}
    </details>
  );
}

/** Una lista de emisoras de a PAGE, con «Mostrar más». */
function StationList({ stations }: { stations: (CatalogStation & { d?: number })[] }) {
  const { t, i18n } = useTranslation();
  const online = useOnline();
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="list" data-testid="radio-catalog-list">
        {stations.slice(0, shown).map((s) => {
          const sub = [s.f, s.l, s.d !== undefined ? formatDistance(s.d, i18n.language) : null, s.t].filter(Boolean).join(' · ');
          return (
            <li key={s.id} className="contact-row">
              <RadioReceiver size={22} aria-hidden className="contact-icon" />
              <span className="list-main">
                <span className="list-title">{s.n}</span>
                {sub && <span className="list-sub">{sub}</span>}
              </span>
              <span className="contact-actions">
                <FavoriteButton station={{ key: s.id, name: s.n, sub: [s.f, s.l ?? s.s].filter(Boolean).join(' · '), url: s.u ?? '' }} />
                {online && s.u && <StreamButton name={s.n} id={s.id} url={s.u} />}
              </span>
            </li>
          );
        })}
      </ul>
      {stations.length > shown && (
        <button type="button" className="btn" onClick={() => setShown((n) => n + PAGE)} data-testid="radio-more">
          {t('radio.amFm.more', { count: stations.length - shown })}
        </button>
      )}
    </>
  );
}
