import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { formatDistance } from '@/core/units/units';
import { boxOf, buildIndex, loadSearchItems, searchIndex, type SearchItem, type SearchResult } from './search';

interface Props {
  /** Desde dónde se ordena por distancia: el centro del mapa. */
  center: { lat: number; lon: number };
  waypoints: { id: string; name: string; lat: number; lon: number }[];
  /** Tracks guardados: puntos [lat, lon, …]. */
  tracks: { id: string; name: string; segments: [number, number, ...unknown[]][][] }[];
  onPick: (r: SearchResult) => void;
  testId?: string;
}

/**
 * Campo «Buscar» del mapa (pendiente 20, etapa a): busca sin conexión en lo guardado (ver search.ts) y muestra los resultados por tipo y
 * distancia; al tocar uno, el mapa va ahí (MapsPage decide cómo: punto, sendero o track encuadrado).
 */
export function MapSearch({ center, waypoints, tracks, onPick, testId = 'map-search' }: Props) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const [q, setQ] = useState('');
  const [stored, setStored] = useState<SearchItem[] | null>(null);

  // El índice se arma la primera vez que se escribe (no al abrir el mapa: no hace falta leer los paquetes si no se busca).
  useEffect(() => {
    if (!q.trim() || stored) return;
    let alive = true;
    void loadSearchItems().then((items) => alive && setStored(items));
    return () => {
      alive = false;
    };
  }, [q, stored]);

  const index = useMemo(() => {
    if (!stored) return null;
    const own: SearchItem[] = [
      ...waypoints.map((w) => ({ kind: 'waypoint' as const, name: w.name, lat: w.lat, lon: w.lon, ref: w.id })),
      ...tracks.flatMap((tr) => {
        const box = boxOf(tr.segments.flat().map((p) => [p[1], p[0]]));
        return box ? [{ kind: 'track' as const, name: tr.name, lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2, box, ref: tr.id }] : [];
      }),
    ];
    return buildIndex([...own, ...stored]);
  }, [stored, waypoints, tracks]);

  const results = useMemo(() => (index ? searchIndex(index, q, center) : []), [index, q, center]);
  const typing = q.trim().length >= 2;

  return (
    <div className="map-search" data-testid={testId} onPointerDown={(e) => e.stopPropagation()}>
      <label className="search">
        <Search size={18} aria-hidden />
        <input
          className="input"
          type="search"
          placeholder={t('mapSearch.placeholder')}
          aria-label={t('mapSearch.label')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid={`${testId}-input`}
        />
        {q && (
          <button className="icon-btn map-search-clear" type="button" onClick={() => setQ('')} aria-label={t('mapSearch.clear')} title={t('mapSearch.clear')}>
            <X size={16} />
          </button>
        )}
      </label>
      {typing && (
        <div className="map-search-results card" role="region" aria-label={t('mapSearch.results')}>
          {!index ? (
            <p className="hint" role="status">{t('mapSearch.loading')}</p>
          ) : results.length === 0 ? (
            <p className="hint" role="status" data-testid={`${testId}-none`}>{t('mapSearch.none')}</p>
          ) : (
            <ul className="list" data-testid={`${testId}-list`}>
              {results.map((r, i) => (
                <li key={`${r.kind}-${r.ref ?? i}-${r.lat}-${r.lon}`}>
                  <button
                    className="list-main map-search-item"
                    type="button"
                    onClick={() => {
                      onPick(r);
                      setQ('');
                    }}
                    data-testid={`${testId}-item`}
                    data-kind={r.kind}
                  >
                    <span className="map-search-kind">{t(`mapSearch.kind.${r.kind}`)}</span>
                    <span className="map-search-name">{r.name}</span>
                    <span className="hint">
                      {[
                        r.detail,
                        r.km !== undefined ? t('mapSearch.length', { km: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(r.km) }) : '',
                        t('mapSearch.away', { d: formatDistance(r.distance > 10_000 ? Math.round(r.distance / 1000) * 1000 : r.distance, units, i18n.language) }),
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="hint map-search-credit">{t('mapSearch.credit')}</p>
        </div>
      )}
    </div>
  );
}
