import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioReceiver } from 'lucide-react';
import { distanceMeters } from '@/core/geo/geo';
import type { Country } from '@/core/settings/settings';
import { useOnline } from '@/core/useOnline';
import { loadDataFile } from './dataFile';
import { formatDistance } from './parts';
import { StreamButton } from './ListenControls';
import { FavoriteButton } from './radioFavorites';

/** Una emisora del catálogo (`data/radio-<país>.json`, tools/radio-data): nombre, transmisión, etiquetas, géneros, provincia, lugar. */
export interface CatalogStation {
  id: string;
  n: string;
  u: string;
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
  stations: CatalogStation[];
}

const FILTERS = ['all', 'near', 'n', 'm', 's'] as const;
type Filter = (typeof FILTERS)[number];
/** «Cerca»: emisoras con lugar a menos de esto del lugar elegido. */
const NEAR_M = 100_000;
const PAGE = 40;

const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Filtra y ordena el catálogo: por texto (nombre, etiquetas, provincia), por género o por cercanía. Exportada para las pruebas. */
export function filterStations(list: CatalogStation[], q: string, filter: Filter, place: { lat: number; lon: number } | null): (CatalogStation & { d?: number })[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  let out: (CatalogStation & { d?: number })[] = list.filter((s) => {
    const hay = fold(`${s.n} ${s.t ?? ''} ${s.s ?? ''}`);
    return words.every((w) => hay.includes(w)) && (filter === 'all' || filter === 'near' || (s.g ?? '').includes(filter));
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

/**
 * Emisoras por internet del país del lugar (etapa 2 de Radio AM/FM, pedido del dueño, 2026-12-17): buscador, filtros por género y por
 * cercanía, estrella de favorita y reproducir. El archivo se baja una vez y queda guardado; sin red se puede buscar, pero no escuchar.
 */
export function StationCatalog({ country, place }: { country: Country; place: { lat: number; lon: number } | null }) {
  const { t, i18n } = useTranslation();
  const online = useOnline();
  const [catalog, setCatalog] = useState<Catalog | null | 'missing'>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    let live = true;
    setCatalog(null);
    void loadDataFile<Catalog>(`radio-${country}.json`).then(
      (c) => live && setCatalog(c),
      () => live && setCatalog('missing'),
    );
    return () => {
      live = false;
    };
  }, [country]);
  useEffect(() => setShown(PAGE), [q, filter, country]);
  const list = useMemo(() => (catalog && catalog !== 'missing' ? filterStations(catalog.stations, q, filter, place) : []), [catalog, q, filter, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="card stack" aria-labelledby="catalog-title" data-testid="radio-catalog">
      <h2 id="catalog-title" className="section-title" style={{ margin: 0 }}>{t('radio.amFm.catalogTitle', { country: t(`country.${country}`) })}</h2>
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
          <p className="hint" style={{ margin: 0 }} aria-live="polite">
            {filter === 'near' && !place ? t('emergency.needPlace') : t('radio.amFm.count', { count: list.length })}
          </p>
          <ul className="list" data-testid="radio-catalog-list">
            {list.slice(0, shown).map((s) => {
              const sub = [s.d !== undefined ? formatDistance(s.d, i18n.language) : null, s.s, s.t].filter(Boolean).join(' · ');
              return (
                <li key={s.id} className="contact-row">
                  <RadioReceiver size={22} aria-hidden className="contact-icon" />
                  <span className="list-main">
                    <span className="list-title">{s.n}</span>
                    {sub && <span className="list-sub">{sub}</span>}
                  </span>
                  <span className="contact-actions">
                    <FavoriteButton station={{ key: s.id, name: s.n, sub: s.s ?? '', url: s.u }} />
                    {online && <StreamButton name={s.n} id={s.id} url={s.u} />}
                  </span>
                </li>
              );
            })}
          </ul>
          {list.length > shown && (
            <button type="button" className="btn" onClick={() => setShown((n) => n + PAGE)} data-testid="radio-more">
              {t('radio.amFm.more')}
            </button>
          )}
          <p className="hint" style={{ margin: 0 }}>{t('radio.amFm.catalogNote', { date: catalog.generatedAt })}</p>
        </>
      )}
    </section>
  );
}
