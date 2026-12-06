import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Check, Fish, Leaf, Loader2, PawPrint, RefreshCw, Trash2 } from 'lucide-react';
import type { Country } from '@/core/settings/settings';
import { confirmAction } from '@/ui/confirm';
import { formatBytes } from './countryDownload';
import { useCountryPacks, type SectorPack } from './useCountryPacks';

export interface CountryExtra {
  id: 'fish' | 'fauna' | 'plants';
  icon: typeof Fish;
  entry: SectorPack;
  busy: boolean;
  download: () => Promise<void>;
  remove: () => Promise<void>;
}

/**
 * Descargas opcionales de un país, en el orden en que se muestran (pesca, fauna, plantas y hongos). Las usan el selector de Ajustes (debajo
 * de la fila del país) y el mapa de países (en el panel del país marcado). Para sumar una (por ejemplo, calles y cruces del buscador del
 * mapa): su estado en useCountryPacks, una entrada acá y sus textos `country.extras.<id>` y `country.pack.<id>Name`.
 */
export function useCountryExtras(): (c: Country) => CountryExtra[] {
  const { fish, busyFish, fauna, busyFauna, plants, busyPlants, downloadFish, downloadFauna, downloadPlants, removeFish, removeFauna, removePlants } = useCountryPacks();
  return (c) =>
    [
      fish[c] && { id: 'fish' as const, icon: Fish, entry: fish[c]!, busy: busyFish === c, download: () => downloadFish(c), remove: () => removeFish(c) },
      fauna[c] && { id: 'fauna' as const, icon: PawPrint, entry: fauna[c]!, busy: busyFauna === c, download: () => downloadFauna(c), remove: () => removeFauna(c) },
      plants[c] && { id: 'plants' as const, icon: Leaf, entry: plants[c]!, busy: busyPlants === c, download: () => downloadPlants(c), remove: () => removePlants(c) },
    ].filter((x): x is CountryExtra => !!x);
}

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
export function CountryExtrasList({ country, list, id, prefix = 'country' }: { country: Country; list: CountryExtra[]; id?: string; /** Prefijo de los data-testid: el mapa de países usa otro, porque se abre encima del selector y la misma lista puede estar abierta en los dos. */ prefix?: string }) {
  const { t, i18n } = useTranslation();
  const name = t(`country.${country}`);
  return (
    <div className="country-sectors country-extras" id={id} data-testid={`${prefix}-extras-${country}`}>
      <p className="hint">{t('country.extras.hint')}</p>
      <div className="country-pack" role="group" aria-label={t('country.extras.title', { country: name })}>
        {list.map((x) => {
          const full = t(`country.pack.${x.id}Name`, { country: name });
          const sizeText = formatBytes(x.entry.state === 'missing' ? x.entry.total : x.entry.bytes || x.entry.total, i18n.language);
          const Icon = x.icon;
          return (
            <div key={x.id} className="country-pack-item" data-testid={`${prefix}-extra-${x.id}-${country}`} data-state={x.entry.state}>
              <span className="country-pack-select country-sector-name country-extra-name">
                <Icon size={16} aria-hidden /> {t(`country.extras.${x.id}`)}
              </span>
              {x.busy ? (
                <span className="country-pack-icon" role="img" aria-label={t('country.pack.downloading', { country: full })} title={t('country.pack.downloading', { country: full })}>
                  <Loader2 size={16} className="spin" aria-hidden />
                </span>
              ) : x.entry.state === 'ready' ? (
                <span className="country-pack-icon country-pack-ready" role="img" aria-label={t('country.pack.ready', { country: full })} title={t('country.pack.ready', { country: full })}>
                  <Check size={16} aria-hidden />
                  <span className="country-pack-size">{sizeText}</span>
                </span>
              ) : (
                <button
                  type="button"
                  className="country-pack-icon country-pack-get"
                  data-testid={`${prefix}-${x.id}-get-${country}`}
                  aria-label={`${t(x.entry.state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
                  title={`${t(x.entry.state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
                  onClick={() => void x.download()}
                >
                  {x.entry.state === 'outdated' ? <RefreshCw size={16} aria-hidden /> : <ArrowDownToLine size={16} aria-hidden />}
                  <span className="country-pack-size">{sizeText}</span>
                </button>
              )}
              {!x.busy && x.entry.state !== 'missing' ? <DeleteButton name={full} bytes={x.entry.total} run={x.remove} testId={`${prefix}-${x.id}-del-${country}`} /> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
