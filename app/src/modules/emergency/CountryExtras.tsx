import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Car, Check, ChevronDown, ChevronUp, Fish, FolderDown, Leaf, Loader2, PawPrint, RefreshCw, Signpost, Trash2 } from 'lucide-react';
import type { Country } from '@/core/settings/settings';
import { confirmAction } from '@/ui/confirm';
import { STREET_COUNTRIES, useStreetStore } from '@/modules/maps/streets';
import { ROUTE_COUNTRIES, useRouteStore } from '@/modules/maps/routing/pack';
import { formatBytes } from './countryDownload';
import { useCountryPacks, type SectorPack } from './useCountryPacks';

/** Una provincia, región o zona de una descarga que va por partes (calles y cruces, rutas en auto). */
export interface CountryExtraPart {
  id: string;
  name: string;
  state: SectorPack['state'];
  bytes: number;
  busy: boolean;
  download: () => Promise<void>;
  remove: () => Promise<void>;
}

export interface CountryExtra {
  id: 'fish' | 'fauna' | 'plants' | 'streets' | 'routes';
  icon: typeof Fish;
  entry: SectorPack;
  busy: boolean;
  download: () => Promise<void>;
  remove: () => Promise<void>;
  /** Si va por partes (calles: de a una provincia), la fila se despliega en la lista y cada parte se baja y se borra sola. */
  parts?: CountryExtraPart[];
  /** Con partes: baja todas las que faltan o están viejas sin desplegar la lista. */
  downloadAll?: () => Promise<void>;
}

/** Lo que necesita una descarga por partes (provincias o zonas): el store de calles (maps/streets.ts) o el de rutas (maps/routing/pack.ts). */
interface PartsStore {
  index: Partial<Record<Country, { regions: { region: string; name: string; file: string; bytes: number }[] } | null>>;
  regions: Record<string, SectorPack['state']>;
  busy: string | null;
  download: (file: string) => Promise<void>;
  downloadAll: (files: string[]) => Promise<void>;
  remove: (file: string) => Promise<void>;
}

/** Una descarga por partes de OpenStreetMap: solo si el servidor tiene la lista del país. */
function partsExtra(id: 'streets' | 'routes', icon: typeof Fish, countries: Country[], st: PartsStore, c: Country): CountryExtra | null {
  const { index, regions, busy, download, downloadAll, remove } = st;
  const idx = countries.includes(c) ? index[c] : null;
  if (!idx?.regions.length) return null;
  const parts: CountryExtraPart[] = idx.regions.map((r) => ({
    id: r.region,
    name: r.name,
    state: regions[r.file] ?? 'missing',
    bytes: r.bytes,
    busy: busy === r.file,
    download: () => download(r.file),
    remove: () => remove(r.file),
  }));
  const have = parts.filter((p) => p.state !== 'missing');
  const state = !have.length ? 'missing' : have.some((p) => p.state === 'outdated') ? 'outdated' : 'ready';
  const bytes = have.reduce((a, p) => a + p.bytes, 0);
  const none = async () => undefined;
  const pending = idx.regions.filter((r) => (regions[r.file] ?? 'missing') !== 'ready').map((r) => r.file);
  return {
    id,
    icon,
    entry: { state, bytes, total: bytes },
    busy: busy !== null && idx.regions.some((r) => r.file === busy),
    download: none,
    remove: none,
    parts,
    downloadAll: pending.length ? () => downloadAll(pending) : undefined,
  };
}

/** Calles y cruces de OpenStreetMap por provincia (buscador del mapa, maps/streets.ts). */
function useStreetExtras(): (c: Country) => CountryExtra | null {
  const st = useStreetStore();
  const { check } = st;
  useEffect(() => {
    void check();
  }, [check]);
  return (c) => partsExtra('streets', Signpost, STREET_COUNTRIES, st, c);
}

/** Rutas en auto sin conexión por zona (maps/routing/pack.ts). */
function useRouteExtras(): (c: Country) => CountryExtra | null {
  const st = useRouteStore();
  const { check } = st;
  useEffect(() => {
    void check();
  }, [check]);
  return (c) => partsExtra('routes', Car, ROUTE_COUNTRIES, st, c);
}

/**
 * Descargas opcionales de un país, en el orden en que se muestran (pesca, fauna, plantas y hongos). Las usan el selector de Ajustes (debajo
 * de la fila del país) y el mapa de países (en el panel del país marcado). Para sumar una (por ejemplo, calles y cruces del buscador del
 * mapa): su estado en useCountryPacks, una entrada acá y sus textos `country.extras.<id>` y `country.pack.<id>Name`.
 */
export function useCountryExtras(): (c: Country) => CountryExtra[] {
  const { fish, busyFish, fauna, busyFauna, plants, busyPlants, downloadFish, downloadFauna, downloadPlants, removeFish, removeFauna, removePlants } = useCountryPacks();
  const streetsOf = useStreetExtras();
  const routesOf = useRouteExtras();
  return (c) =>
    [
      fish[c] && { id: 'fish' as const, icon: Fish, entry: fish[c]!, busy: busyFish === c, download: () => downloadFish(c), remove: () => removeFish(c) },
      fauna[c] && { id: 'fauna' as const, icon: PawPrint, entry: fauna[c]!, busy: busyFauna === c, download: () => downloadFauna(c), remove: () => removeFauna(c) },
      plants[c] && { id: 'plants' as const, icon: Leaf, entry: plants[c]!, busy: busyPlants === c, download: () => downloadPlants(c), remove: () => removePlants(c) },
      streetsOf(c),
      routesOf(c),
    ].filter((x): x is CountryExtra => !!x);
}

/** Lo que falta bajar de una descarga opcional (las que van por partes: las partes que no están al día). */
export function pendingBytes(x: CountryExtra): number {
  if (x.parts) return x.parts.filter((p) => p.state !== 'ready').reduce((n, p) => n + p.bytes, 0);
  if (x.entry.state === 'ready') return 0;
  return x.entry.state === 'missing' ? x.entry.total : x.entry.bytes || x.entry.total;
}

/** Borra una descarga opcional: entera, o cada parte bajada. */
export async function removeExtra(x: CountryExtra): Promise<void> {
  if (!x.parts) return x.remove();
  for (const p of x.parts) if (p.state !== 'missing') await p.remove();
}

/** Baja lo que falta de una descarga opcional: entera, o todas sus partes pendientes. */
export const getExtra = (x: CountryExtra): Promise<void> => (x.parts ? (x.downloadAll?.() ?? Promise.resolve()) : x.download());

/** Botón de borrar con confirmación (dice cuánto se libera y que se puede volver a bajar). Compartido con las filas de países y sectores. */
export function DeleteButton({ name, bytes, run, testId }: { name: string; bytes: number; run: () => Promise<void>; testId: string }) {
  const { t, i18n } = useTranslation();
  return (
    <button
      type="button"
      className="country-pack-icon country-pack-del"
      data-testid={testId}
      aria-label={t('country.pack.delete', { country: name })}
      title={t('country.pack.delete', { country: name })}
      onClick={async () => {
        const size = bytes ? ` (${formatBytes(bytes, i18n.language)})` : '';
        if (await confirmAction(t('country.pack.confirmDelete', { country: name, size }))) await run();
      }}
    >
      <Trash2 size={16} aria-hidden />
    </button>
  );
}

/**
 * Sublista de las descargas opcionales de un país: nombre con ícono, estado con peso (bajar, actualizar o tilde) y borrar aparte. Los estilos
 * son los de la sublista de sectores de Brasil (`[data-area='country-picker'] .country-sectors`): quien la use fuera del selector la envuelve
 * en un elemento con ese `data-area`.
 */
/** Estado de una descarga (bajando, bajada con su peso, o botón de bajar o actualizar) y, si hay algo bajado, el botón de borrar. */
function ExtraActions({ full, state, bytes, busy, download, remove, getId, delId, freeBytes = bytes }: { full: string; state: SectorPack['state']; bytes: number; /** Lo que se libera al borrarla (si no, `bytes`). */ freeBytes?: number; busy: boolean; download: () => Promise<void>; remove: () => Promise<void>; getId: string; delId: string }) {
  const { t, i18n } = useTranslation();
  const sizeText = formatBytes(bytes, i18n.language);
  return (
    <>
      {busy ? (
        <span className="country-pack-icon" role="img" aria-label={t('country.pack.downloading', { country: full })} title={t('country.pack.downloading', { country: full })}>
          <Loader2 size={16} className="spin" aria-hidden />
        </span>
      ) : state === 'ready' ? (
        <span className="country-pack-icon country-pack-ready" role="img" aria-label={t('country.pack.ready', { country: full })} title={t('country.pack.ready', { country: full })}>
          <Check size={16} aria-hidden />
          {/* La palabra a la vista: con solo el tilde parecía un botón desactivado (revisión de UX, 2026-12-15). */}
          <span className="country-pack-size">
            {t('country.extras.readyWord')} · {sizeText}
          </span>
        </span>
      ) : (
        <button
          type="button"
          className="country-pack-icon country-pack-get"
          data-testid={getId}
          aria-label={`${t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
          title={`${t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
          onClick={() => void download()}
        >
          {state === 'outdated' ? <RefreshCw size={16} aria-hidden /> : <ArrowDownToLine size={16} aria-hidden />}
          <span className="country-pack-size">{sizeText}</span>
        </button>
      )}
      {!busy && state !== 'missing' ? <DeleteButton name={full} bytes={freeBytes} run={remove} testId={delId} /> : null}
    </>
  );
}

/**
 * Sublista de las descargas opcionales de un país: nombre con ícono, estado con peso (bajar, actualizar o tilde) y borrar aparte. Los estilos
 * son los de la sublista de sectores de Brasil (`[data-area='country-picker'] .country-sectors`): quien la use fuera del selector la envuelve
 * en un elemento con ese `data-area`. Las que van por partes (calles y cruces, por provincia) se despliegan en su propia sublista.
 */
export function CountryExtrasList({ country, list, id, prefix = 'country' }: { country: Country; list: CountryExtra[]; id?: string; /** Prefijo de los data-testid: el mapa de países usa otro, porque se abre encima del selector y la misma lista puede estar abierta en los dos. */ prefix?: string }) {
  const { t, i18n } = useTranslation();
  const name = t(`country.${country}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="country-sectors country-extras" id={id} data-testid={`${prefix}-extras-${country}`}>
      <div className="country-extras-head">
        <p className="hint">{t('country.extras.hint')}</p>
        <GetAllExtras list={list} label={(size) => t('country.extras.getAllLabel', { country: name, size })} text={(size) => t('country.extras.getAllText', { size })} testId={`${prefix}-extras-get-${country}`} />
      </div>
      {EXTRA_GROUPS.map(({ key, ids }) => {
        const items = list.filter((x) => ids.includes(x.id));
        if (!items.length) return null;
        const titleId = `${prefix}-extras-${key}-${country}-title`;
        return (
          <div key={key} className="stack" style={{ gap: 'var(--sp-1)' }}>
            <p className="country-extras-group" id={titleId}>
              {t(`country.extras.${key}`)}
            </p>
            <div className="country-pack" role="group" aria-labelledby={titleId} data-testid={`${prefix}-extras-${key}-${country}`}>
              {items.map(item)}
            </div>
          </div>
        );
      })}
    </div>
  );

  function item(x: CountryExtra) {
    const full = t(`country.pack.${x.id}Name`, { country: name });
    const Icon = x.icon;
    const label = (
      <span className="country-pack-select country-sector-name country-extra-name">
        <Icon size={16} aria-hidden /> {t(`country.extras.${x.id}`)}
      </span>
    );
    if (x.parts) {
      const parts = x.parts;
      const have = parts.filter((p) => p.state !== 'missing').length;
      const missingBytes = parts.filter((p) => p.state !== 'ready').reduce((sum, p) => sum + p.bytes, 0);
      const isOpen = open === x.id;
      const listId = `${prefix}-extra-${x.id}-${country}-parts`;
      return (
        <div key={x.id} className="country-extra-parts">
          <div className="country-pack-item" data-testid={`${prefix}-extra-${x.id}-${country}`} data-state={x.entry.state}>
            {/* Nombre arriba y, abajo, cuántas partes hay bajadas y cuánto ocupan: así cada número dice qué es (revisión de UX, 2026-12-15). */}
            <span className="country-extra-label">
              {label}
              <small className="country-extra-sub" data-testid={`${prefix}-${x.id}-have-${country}`}>
                {t('country.extras.partsHave', { n: have, total: parts.length })}
                {have > 0 && ` · ${formatBytes(x.entry.bytes, i18n.language)}`}
              </small>
            </span>
            {x.downloadAll && !x.busy && missingBytes > 0 && (
              <button
                type="button"
                className="country-pack-icon country-pack-get"
                data-testid={`${prefix}-${x.id}-all-${country}`}
                aria-label={t('country.extras.partsDownloadAll', { what: full, size: formatBytes(missingBytes, i18n.language) })}
                title={t('country.extras.partsDownloadAll', { what: full, size: formatBytes(missingBytes, i18n.language) })}
                onClick={() => void x.downloadAll?.()}
              >
                <ArrowDownToLine size={16} aria-hidden />
                <span className="country-pack-size">{formatBytes(missingBytes, i18n.language)}</span>
              </button>
            )}
            <button
              type="button"
              className="country-pack-icon country-pack-toggle"
              data-testid={`${prefix}-${x.id}-toggle-${country}`}
              aria-expanded={isOpen}
              aria-controls={listId}
              aria-label={t('country.extras.partsToggle', { what: full, n: have, total: parts.length })}
              title={t('country.extras.partsToggle', { what: full, n: have, total: parts.length })}
              onClick={() => setOpen(isOpen ? null : x.id)}
            >
              {x.busy ? <Loader2 size={16} className="spin" aria-hidden /> : isOpen ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
            </button>
          </div>
          {isOpen && (
            <div className="country-sectors country-parts" id={listId} data-testid={listId}>
              {/* La explicación larga, plegada: empujaba la primera provincia seis líneas abajo (revisión de UX, 2026-12-15). */}
              <details className="country-parts-help">
                <summary>{t('country.extras.partsWhat')}</summary>
                <p className="hint">{t(`country.extras.${x.id}Hint`)}</p>
              </details>
              {parts.map((p) => (
                <div key={p.id} className="country-pack-item" data-testid={`${prefix}-part-${p.id}`} data-state={p.state}>
                  <span className="country-pack-select country-sector-name">{p.name}</span>
                  <ExtraActions full={t('country.extras.partName', { what: full, part: p.name })} state={p.state} bytes={p.bytes} busy={p.busy} download={p.download} remove={p.remove} getId={`${prefix}-part-get-${p.id}`} delId={`${prefix}-part-del-${p.id}`} />
                </div>
              ))}
              <p className="hint country-parts-credit">{t(`country.extras.${x.id}Credit`)}</p>
              {/* Con 24 provincias la lista mide varias pantallas: se cierra también desde abajo. */}
              <button type="button" className="btn btn-block" aria-controls={listId} onClick={() => setOpen(null)} data-testid={`${listId}-close`}>
                <ChevronUp size={18} aria-hidden /> {t('country.extras.partsClose')}
              </button>
            </div>
          )}
        </div>
      );
    }
    return (
      <div key={x.id} className="country-pack-item" data-testid={`${prefix}-extra-${x.id}-${country}`} data-state={x.entry.state}>
        {label}
        <ExtraActions
          full={full}
          state={x.entry.state}
          bytes={x.entry.state === 'missing' ? x.entry.total : x.entry.bytes || x.entry.total}
          freeBytes={x.entry.total}
          busy={x.busy}
          download={x.download}
          remove={x.remove}
          getId={`${prefix}-${x.id}-get-${country}`}
          delId={`${prefix}-${x.id}-del-${country}`}
        />
      </div>
    );
  }
}

/** Las descargas opcionales en dos grupos con título: los datos de cada sección y lo que usa el mapa (pedido del dueño, 2026-12-15). */
const EXTRA_GROUPS: { key: 'groupData' | 'groupMaps'; ids: CountryExtra['id'][] }[] = [
  { key: 'groupData', ids: ['fish', 'fauna', 'plants'] },
  { key: 'groupMaps', ids: ['streets', 'routes'] },
];

/**
 * Ícono para bajar de una vez todas las descargas opcionales de una lista (de un país o de todo un continente), con lo que pesa al pasar el
 * mouse y el avance mientras baja (pedido del dueño, 2026-12-15).
 */
export function GetAllExtras({ list, label, text: shown, testId }: { list: CountryExtra[]; label: (size: string) => string; /** Con texto a la vista (en la lista de un país); sin él, solo el ícono (barra del continente). */ text?: (size: string) => string; testId: string }) {
  const { t, i18n } = useTranslation();
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const pending = list.filter((x) => pendingBytes(x) > 0);
  const bytes = pending.reduce((n, x) => n + pendingBytes(x), 0);
  if (progress) {
    const text = t('country.continent.progress', progress);
    return (
      <span className={shown ? 'btn btn-block country-extras-get' : 'country-continent-act'} role="status" aria-label={text} title={text} data-testid={`${testId}-progress`}>
        <Loader2 size={18} className="spin" aria-hidden />
        {shown && text}
      </span>
    );
  }
  if (!pending.length) return null;
  const text = label(formatBytes(bytes, i18n.language));
  return (
    <button
      type="button"
      className={shown ? 'btn btn-block country-extras-get' : 'country-continent-act'}
      data-testid={testId}
      aria-label={text}
      title={text}
      disabled={list.some((x) => x.busy)}
      onClick={async () => {
        try {
          for (const [i, x] of pending.entries()) {
            setProgress({ n: i + 1, total: pending.length });
            // Una que falla (sin señal a mitad de camino) no corta las demás: queda sin bajar y se ve en su fila.
            await getExtra(x).catch(() => undefined);
          }
        } finally {
          setProgress(null);
        }
      }}
    >
      <FolderDown size={18} aria-hidden />
      {/* El peso no se parte («274,9 / MB»). */}
      {shown?.(formatBytes(bytes, i18n.language).replace(' ', '\u00a0'))}
    </button>
  );
}
