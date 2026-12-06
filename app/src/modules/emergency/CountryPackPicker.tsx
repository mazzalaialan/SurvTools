import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Check, ChevronDown, ChevronUp, Fish, Loader2, Map as MapIcon, MapPin, PawPrint, Leaf, RefreshCw, Trash2 } from 'lucide-react';
import { CONTINENTS, useSettings, type BrSector, type Country } from '@/core/settings/settings';
import { confirmAction } from '@/ui/confirm';
import { filesToDelete } from './countryDelete';
import { formatBytes, fileBytes } from './countryDownload';
import { CountryPackMap } from './CountryPackMap';
import { BR_SECTORS } from './sectors';
import { useCountryPacks } from './useCountryPacks';

/**
 * Selector de país compartido (docs/DISENO.md, «Selector de país»). Dos modos con el mismo diseño y el mismo orden (continentes y, dentro de cada
 * uno, alfabético):
 * - `manage` (Ajustes): lista de filas con el estado del paquete, descarga, borrado, sectores de Brasil y mapa.
 * - `choose` (Emergencias y guía de primeros auxilios): solo elegir el país actual, en grilla de dos columnas; Brasil se elige directo
 *   (la descarga la sigue haciendo `useCountryPrefetch`, como antes).
 *
 * Selector de país de Ajustes: a cada país le agrega el estado de su paquete de datos sin conexión (tilde verde si está bajado y al
 * día, ícono de actualización si hay una copia más nueva, ícono de descarga si falta) con un botón para bajarlo sin elegirlo y otro para
 * borrarlo (no el del país activo). Elegir el país también lo baja (ver `useCountryPrefetch`). Brasil es enorme: se baja y se borra por
 * SECTOR (las cinco macrorregiones del IBGE), con una lista debajo.
 */
export function CountryPackPicker({ mode = 'manage' }: { mode?: 'manage' | 'choose' }) {
  const manage = mode === 'manage';
  const { t, i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const update = useSettings((s) => s.update);
  const { packs, sectors, fish, busyFish, fauna, busyFauna, plants, busyPlants, busy, busySector, download, downloadSector, downloadFish, downloadFauna, downloadPlants, remove, removeFish, removeFauna, removePlants, removeSector } = useCountryPacks();
  const [mapOpen, setMapOpen] = useState(false);
  /** Los sectores de Brasil se muestran al tocar Brasil (y se esconden al volver a tocarlo). */
  const [brOpen, setBrOpen] = useState(false);
  /**
   * Los continentes son desplegables y arrancan CERRADOS (decisión del usuario): con muchos países y continentes la lista ocuparía demasiado.
   * El país actual se ve siempre arriba («País actual») y el continente que lo contiene lleva una marca de ubicación mientras está cerrado.
   */
  const continentOfCountry = CONTINENTS.find((ct) => ct.countries.includes(country))?.id;
  const [openContinents, setOpenContinents] = useState<Set<string>>(() => new Set());
  const toggleContinent = (id: string) =>
    setOpenContinents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Países con las descargas opcionales desplegadas (arrancan cerradas). */
  const [openExtras, setOpenExtras] = useState<Set<Country>>(() => new Set());
  const toggleExtras = (c: Country) =>
    setOpenExtras((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  /**
   * Descargas opcionales de un país, en el orden en que se muestran. Para sumar una (por ejemplo, calles y cruces del buscador del mapa):
   * su estado en useCountryPacks, una entrada acá y sus textos `country.extras.<id>` y `country.pack.<id>Name`.
   */
  const extrasOf = (c: Country): { id: 'fish' | 'fauna' | 'plants'; icon: typeof Fish; entry: NonNullable<typeof fish[Country]>; busy: boolean; download: () => Promise<void>; remove: () => Promise<void> }[] =>
    [
      fish[c] && { id: 'fish' as const, icon: Fish, entry: fish[c]!, busy: busyFish === c, download: () => downloadFish(c), remove: () => removeFish(c) },
      fauna[c] && { id: 'fauna' as const, icon: PawPrint, entry: fauna[c]!, busy: busyFauna === c, download: () => downloadFauna(c), remove: () => removeFauna(c) },
      plants[c] && { id: 'plants' as const, icon: Leaf, entry: plants[c]!, busy: busyPlants === c, download: () => downloadPlants(c), remove: () => removePlants(c) },
    ].filter((x): x is NonNullable<typeof x> => !!x);

  /** Borrar con confirmación: dice cuánto se libera y que se puede volver a bajar. */
  async function askRemove(name: string, bytes: number, run: () => Promise<void>) {
    const size = bytes ? ` (${formatBytes(bytes, i18n.language)})` : '';
    if (await confirmAction(t('country.pack.confirmDelete', { country: name, size }))) await run();
  }

  const deleteButton = (name: string, bytes: number, run: () => Promise<void>, testId: string) => (
    <button
      type="button"
      className="country-pack-icon country-pack-del"
      data-testid={testId}
      aria-label={t('country.pack.delete', { country: name })}
      title={t('country.pack.delete', { country: name })}
      onClick={() => void askRemove(name, bytes, run)}
    >
      <Trash2 size={16} aria-hidden />
    </button>
  );

  const sectorName = (id: BrSector) => t(`country.sector.${id}`);

  return (
    <div className="field country-picker" data-area="country-picker" data-mode={mode}>
      {manage && (
        <>
          <label id="country-pack-label">{t('country.label')}</label>
        </>
      )}
      {/* El país actual siempre a la vista, aunque todos los continentes estén cerrados. En Ajustes, el mapa es un enlace dentro de la
          misma tarjeta (antes era otro botón que competía con ella; decisión del dueño, 2026-11-30): primero en qué país estás, después
          cómo cambiarlo (el mapa o la lista de continentes de abajo). */}
      <p className="country-current" data-testid="country-current">
        <MapPin size={18} aria-hidden />
        <span className="country-current-label">{t('country.map.legendMain')}</span>
        <strong>{t(`country.${country}`)}</strong>
        {manage && (
          <button className="btn-link country-current-map" type="button" onClick={() => setMapOpen(true)} data-testid="country-pack-map-open">
            <MapIcon size={16} aria-hidden /> {t('country.map.choose')}
          </button>
        )}
      </p>
      {CONTINENTS.map((continent) => (
        <fieldset key={continent.id} className="country-continent" data-testid={`country-continent-${continent.id}`}>
          <legend>
            <button
              type="button"
              className="country-continent-toggle"
              data-testid={`country-continent-toggle-${continent.id}`}
              aria-expanded={openContinents.has(continent.id)}
              aria-controls={`country-continent-list-${continent.id}`}
              onClick={() => toggleContinent(continent.id)}
            >
              <span>{t(`country.continent.${continent.id}`)}</span>
              {continent.id === continentOfCountry && !openContinents.has(continent.id) && <MapPin size={16} aria-hidden className="country-continent-here" />}
              <span className="country-continent-count">{t('country.continent.count', { count: continent.countries.length })}</span>
              {openContinents.has(continent.id) ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
            </button>
          </legend>
          {openContinents.has(continent.id) && (
          <div className="country-pack" id={`country-continent-list-${continent.id}`} role="group" aria-label={`${t('country.label')} · ${t(`country.continent.${continent.id}`)}`}>
            {[...continent.countries]
              .sort((a, b) => t(`country.${a}`).localeCompare(t(`country.${b}`), i18n.language))
              .map((c: Country) => {
                const pack = packs[c];
                const state = pack?.state;
                const sizeText = pack && pack.bytes ? formatBytes(pack.bytes, i18n.language) : '';
                const size = sizeText ? ` (${sizeText})` : '';
                const name = t(`country.${c}`);
                const bytesToFree = filesToDelete(c, (o) => !!packs[o] && packs[o]!.state !== 'missing').reduce((n, f) => n + fileBytes(f), 0);
                // Brasil se baja por sectores (abajo); el país activo no se borra (se volvería a bajar solo).
                const canDelete = c !== 'BR' && c !== country && state !== undefined && state !== 'missing' && bytesToFree > 0;
                return (
                  <Fragment key={c}>
                  <div className="country-pack-item" data-testid={`country-pack-${c}`} data-state={state ?? 'unknown'}>
                    <span className="country-pack-main">
                    <button
                      type="button"
                      className="country-pack-select"
                      aria-pressed={country === c}
                      onClick={() => {
                        void update({ country: c });
                        // Brasil se baja por sectores (con el control de al lado): elegirlo no baja nada.
                        if (manage && c !== 'BR' && state !== 'ready') void download(c);
                      }}
                    >
                      {/* Marca de «país actual» con ícono y texto (aria-hidden: el nombre accesible sigue siendo solo el país): no depende del color. */}
                      {country === c && <MapPin size={18} aria-hidden className="country-pack-now-icon" />}
                      <span className="country-pack-name">{name}</span>
                    </button>
                    {/* La leyenda va fuera del botón (superpuesta a su derecha) para no cambiar su texto ni su nombre accesible. */}
                    {manage && country === c && <span className="country-pack-now" aria-hidden>{t('country.map.legendMain')}</span>}
                    </span>
                    {manage && c === 'BR' ? (
                      // Brasil es un botón como los demás (lo marca como país actual); sus sectores se despliegan con este control, al costado.
                      <button
                        type="button"
                        className="country-pack-icon country-pack-toggle"
                        data-testid="country-sectors-toggle-BR"
                        aria-expanded={brOpen}
                        aria-controls="country-sectors-BR"
                        aria-label={t('country.sector.toggle', { country: name })}
                        title={t('country.sector.toggle', { country: name })}
                        onClick={() => setBrOpen(!brOpen)}
                      >
                        {brOpen ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
                        <span className="country-pack-size">{t('country.sector.zones')}</span>
                      </button>
                    ) : !manage ? null : busy === c ? (
                      <span className="country-pack-icon" role="img" aria-label={t('country.pack.downloading', { country: name })} title={t('country.pack.downloading', { country: name })}>
                        <Loader2 size={16} className="spin" aria-hidden />
                      </span>
                    ) : state === 'ready' ? (
                      <span className="country-pack-icon country-pack-ready" role="img" aria-label={t('country.pack.ready', { country: name })} title={t('country.pack.ready', { country: name })}>
                        <Check size={16} aria-hidden />
                        {sizeText && <span className="country-pack-size">{sizeText}</span>}
                      </span>
                    ) : state ? (
                      <button
                        type="button"
                        className="country-pack-icon country-pack-get"
                        data-testid={`country-pack-get-${c}`}
                        aria-label={t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: name }) + size}
                        title={t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: name }) + size}
                        onClick={() => void download(c)}
                      >
                        {state === 'outdated' ? <RefreshCw size={16} aria-hidden /> : <ArrowDownToLine size={16} aria-hidden />}
                        {sizeText && (
                          <span className="country-pack-size" data-testid={`country-pack-size-${c}`}>
                            {sizeText}
                          </span>
                        )}
                      </button>
                    ) : null}
                    {manage && canDelete && busy !== c ? deleteButton(name, bytesToFree, () => remove(c), `country-pack-del-${c}`) : null}
                    {/* Descargas opcionales (pesca, fauna, plantas…): un solo botón que las despliega debajo de la fila. Antes eran tres íconos al
                        costado y en el celular el nombre del país quedaba apretado (pedido del dueño, 2026-12-06). */}
                    {manage && extrasOf(c).length > 0 && (() => {
                      const list = extrasOf(c);
                      const ready = list.filter((x) => x.entry.state === 'ready').length;
                      const open = openExtras.has(c);
                      const busyAny = list.some((x) => x.busy);
                      return (
                        <button
                          type="button"
                          className="country-pack-icon country-pack-toggle country-pack-extras-toggle"
                          data-testid={`country-extras-toggle-${c}`}
                          aria-expanded={open}
                          aria-controls={`country-extras-${c}`}
                          aria-label={t('country.extras.toggle', { country: name, n: ready, total: list.length })}
                          title={t('country.extras.toggle', { country: name, n: ready, total: list.length })}
                          onClick={() => toggleExtras(c)}
                        >
                          {busyAny ? <Loader2 size={16} className="spin" aria-hidden /> : open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
                          <span className="country-pack-size">{t('country.extras.short', { n: ready, total: list.length })}</span>
                        </button>
                      );
                    })()}
                  </div>
                  {manage && openExtras.has(c) && extrasOf(c).length > 0 && (
                    <div className="country-sectors country-extras" id={`country-extras-${c}`} data-testid={`country-extras-${c}`}>
                      <p className="hint">{t('country.extras.hint')}</p>
                      <div className="country-pack" role="group" aria-label={t('country.extras.title', { country: name })}>
                        {extrasOf(c).map((x) => {
                          const full = t(`country.pack.${x.id}Name`, { country: name });
                          const sizeText = formatBytes(x.entry.state === 'missing' ? x.entry.total : x.entry.bytes || x.entry.total, i18n.language);
                          const Icon = x.icon;
                          return (
                            <div key={x.id} className="country-pack-item" data-testid={`country-extra-${x.id}-${c}`} data-state={x.entry.state}>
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
                                  data-testid={`country-${x.id}-get-${c}`}
                                  aria-label={`${t(x.entry.state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
                                  title={`${t(x.entry.state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: full })} (${sizeText})`}
                                  onClick={() => void x.download()}
                                >
                                  {x.entry.state === 'outdated' ? <RefreshCw size={16} aria-hidden /> : <ArrowDownToLine size={16} aria-hidden />}
                                  <span className="country-pack-size">{sizeText}</span>
                                </button>
                              )}
                              {!x.busy && x.entry.state !== 'missing' ? deleteButton(full, x.entry.total, x.remove, `country-${x.id}-del-${c}`) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* Los sectores de Brasil van pegados a la fila de Brasil, sangrados, para que se entienda a qué país pertenecen. */}
          {manage && c === 'BR' && brOpen && (
            <div className="country-sectors" id="country-sectors-BR" data-testid="country-sectors-BR">
              <p className="hint">
                {t('country.sector.hint')}
              </p>
              <div className="country-pack" role="group" aria-label={t('country.sector.title')}>
                {BR_SECTORS.map(({ id }) => {
                  const sp = sectors[id];
                  const state = sp?.state;
                  const name = sectorName(id);
                  const label = `${t('country.BR')} · ${name}`;
                  const totalText = sp?.total ? formatBytes(sp.total, i18n.language) : '';
                  const size = totalText ? ` (${totalText})` : '';
                  return (
                    <div key={id} className="country-pack-item" data-testid={`country-sector-${id}`} data-state={state ?? 'unknown'}>
                      <span className="country-pack-select country-sector-name">
                        {name}
                      </span>
                      {busySector === id ? (
                        <span className="country-pack-icon" role="img" aria-label={t('country.pack.downloading', { country: label })}>
                          <Loader2 size={16} className="spin" aria-hidden />
                        </span>
                      ) : state === 'ready' ? (
                        <span className="country-pack-icon country-pack-ready" role="img" aria-label={t('country.pack.ready', { country: label })} title={t('country.pack.ready', { country: label })}>
                          <Check size={16} aria-hidden />
                          {totalText && <span className="country-pack-size">{totalText}</span>}
                        </span>
                      ) : state ? (
                        <button
                          type="button"
                          className="country-pack-icon country-pack-get"
                          data-testid={`country-sector-get-${id}`}
                          aria-label={t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: label }) + size}
                          title={t(state === 'outdated' ? 'country.pack.update' : 'country.pack.download', { country: label }) + size}
                          onClick={() => void downloadSector(id)}
                        >
                          {state === 'outdated' ? <RefreshCw size={16} aria-hidden /> : <ArrowDownToLine size={16} aria-hidden />}
                          {totalText && (
                            <span className="country-pack-size" data-testid={`country-sector-size-${id}`}>
                              {totalText}
                            </span>
                          )}
                        </button>
                      ) : null}
                      {busySector !== id && state && state !== 'missing' ? deleteButton(label, sp?.total ?? 0, () => removeSector(id), `country-sector-del-${id}`) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
                  </Fragment>
                );
              })}
          </div>
          )}
        </fieldset>
      ))}
      {manage && mapOpen && <CountryPackMap onClose={() => setMapOpen(false)} />}
    </div>
  );
}
