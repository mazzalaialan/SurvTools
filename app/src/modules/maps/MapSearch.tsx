import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { formatDistance } from '@/core/units/units';
import { boxOf, buildIndex, groupResults, loadSearchItems, scoreIndex, type SearchItem, type SearchResult } from './search';
import { searchStreets } from './streetSearch';
import { loadStreetPack, storedStreetFiles, STREETS_UPDATED, type StreetPack } from './streets';
import { loadPassStatus, type PassStatus } from './passStatus';

/** Pausa al escribir antes de buscar. */
const SEARCH_PAUSE_MS = 250;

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
  // Se busca cuando se deja de escribir un momento (SEARCH_PAUSE_MS), no con cada letra: con las calles de Buenos Aires cada búsqueda tarda y
  // el campo se trababa mientras se seguía escribiendo. Borrar es inmediato.
  const [dq, setDq] = useState('');
  useEffect(() => {
    if (!q.trim()) return setDq('');
    const id = setTimeout(() => setDq(q), SEARCH_PAUSE_MS);
    return () => clearTimeout(id);
  }, [q]);
  const [stored, setStored] = useState<SearchItem[] | null>(null);
  // Calles y cruces de las provincias bajadas (etapa a2): se leen de a una (Buenos Aires pesa 13 MB) la primera vez que se escribe y se suman
  // a los resultados a medida que están. `gen` sube cuando se baja o se borra una provincia: se vuelven a leer.
  const [streets, setStreets] = useState<StreetPack[]>([]);
  const [streetsLoading, setStreetsLoading] = useState(false);
  const [gen, setGen] = useState(0);
  const loadedGen = useRef(-1);
  const liveGen = useRef(0);
  // Estado en vivo de los pasos (abierto o cerrado), solo con conexión y servidor: se pide la primera vez que aparece un paso en los resultados.
  const [passStatus, setPassStatus] = useState<{ stale: boolean; passes: Record<string, PassStatus> } | null>(null);

  useEffect(() => {
    const again = () => setGen((g) => g + 1);
    window.addEventListener(STREETS_UPDATED, again);
    return () => {
      window.removeEventListener(STREETS_UPDATED, again);
      liveGen.current = -1; // desmontado: la carga en curso se descarta
    };
  }, []);

  useEffect(() => {
    if (!q.trim() || loadedGen.current === gen) return;
    loadedGen.current = gen;
    liveGen.current = gen;
    const alive = () => liveGen.current === gen;
    setStreets([]);
    void (async () => {
      const files = await storedStreetFiles().catch(() => [] as string[]);
      if (!alive()) return;
      setStreetsLoading(files.length > 0);
      for (const f of files) {
        const pack = await loadStreetPack(f);
        if (!alive()) return;
        if (pack) setStreets((prev) => [...prev, pack]);
      }
      setStreetsLoading(false);
    })();
  }, [q, gen]);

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

  const and = t('mapSearch.and');
  const results = useMemo(
    () => (index ? groupResults([...scoreIndex(index, dq, center), ...(streets.length ? searchStreets(streets, dq, center, and) : [])]) : []),
    [index, streets, dq, center, and],
  );
  const typing = dq.trim().length >= 2;
  const hasPass = results.some((r) => r.kind === 'pass');
  useEffect(() => {
    if (!hasPass) return;
    let live = true;
    void loadPassStatus().then((d) => live && d && setPassStatus({ stale: !!d.stale, passes: d.passes }));
    return () => {
      live = false;
    };
  }, [hasPass]);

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
          ) : results.length === 0 && !streetsLoading ? (
            <p className="hint" role="status" data-testid={`${testId}-none`}>{t('mapSearch.none')}</p>
          ) : results.length === 0 ? (
            <p className="hint" role="status">{t('mapSearch.loadingStreets')}</p>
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
                    {r.kind === 'pass' && passStatus?.passes[r.name] && (
                      <span
                        className={`map-search-pass ${passStatus.passes[r.name]!.open ? 'is-open' : 'is-closed'}`}
                        data-testid={`${testId}-pass-status`}
                        title={[t('mapSearch.passSource'), passStatus.stale ? t('mapSearch.passStale') : '', passStatus.passes[r.name]!.hours ?? ''].filter(Boolean).join(' · ')}
                      >
                        {t(passStatus.passes[r.name]!.open ? 'mapSearch.passOpen' : 'mapSearch.passClosed')}
                        {passStatus.stale ? ' ?' : ''}
                      </span>
                    )}
                    <span className="hint">
                      {[
                        r.detail,
                        r.ele !== undefined ? t('mapSearch.ele', { m: new Intl.NumberFormat(i18n.language).format(r.ele) }) : '',
                        r.km !== undefined ? t('mapSearch.length', { km: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(r.km) }) : '',
                        t('mapSearch.away', { d: formatDistance(r.distance > 10_000 ? Math.round(r.distance / 1000) * 1000 : r.distance, units, i18n.language) }),
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {index && results.length > 0 && streetsLoading && <p className="hint" role="status">{t('mapSearch.loadingStreets')}</p>}
          <p className="hint map-search-credit">{t('mapSearch.credit')}</p>
        </div>
      )}
    </div>
  );
}
