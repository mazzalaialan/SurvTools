import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Check, ChevronDown, ChevronUp, FolderX, Loader2, Map as MapIcon, MapPin, RefreshCw, Trash2 } from 'lucide-react';
import { confirmAction } from '@/ui/confirm';
import { CONTINENTS, useSettings, type BrSector, type Country } from '@/core/settings/settings';
import { filesToDelete } from './countryDelete';
import { formatBytes, fileBytes } from './countryDownload';
import { CountryExtrasList, DeleteButton, GetAllExtras, removeExtra, useCountryExtras } from './CountryExtras';
import { CountryPackMap } from './CountryPackMap';
import { BR_SECTORS } from './sectors';
import { storedBytes, useCountryPacks } from './useCountryPacks';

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
  const { packs, sectors, busy, busySector, download, downloadSector, remove, removeSector } = useCountryPacks();
  /** Descargas opcionales de cada país (pesca, fauna, plantas…), compartidas con el mapa de países. */
  const extrasOf = useCountryExtras();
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
            {/* En la misma barra, solo íconos y a la vista aunque el continente esté cerrado (pedido del dueño, 2026-12-15). */}
            {manage && <ContinentActions id={continent.id} countries={continent.countries} />}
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
                        {/* Lo que ocupa, el mismo número que suma Ajustes → Almacenamiento (`storedBytes`). */}
                        {!!pack?.total && <span className="country-pack-size" data-testid={`country-pack-stored-${c}`}>{formatBytes(storedBytes(pack), i18n.language)}</span>}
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
                    {manage && canDelete && busy !== c ? <DeleteButton name={name} bytes={bytesToFree} run={() => remove(c)} testId={`country-pack-del-${c}`} /> : null}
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
                  {manage && openExtras.has(c) && extrasOf(c).length > 0 && <CountryExtrasList country={c} list={extrasOf(c)} id={`country-extras-${c}`} />}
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
                      {busySector !== id && state && state !== 'missing' ? <DeleteButton name={label} bytes={sp?.total ?? 0} run={() => removeSector(id)} testId={`country-sector-del-${id}`} /> : null}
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

/**
 * Bajar o eliminar de una vez los datos de todos los países de un continente (pedido del dueño, 2026-12-15), con íconos aparte para los
 * paquetes (de Brasil, todos sus sectores) y para las descargas opcionales (pesca, calles, rutas…), que pesan mucho más. El paquete del país
 * actual no se elimina (se volvería a bajar solo); sus opcionales, sí.
 */
function ContinentActions({ id, countries }: { id: string; countries: Country[] }) {
  const { t, i18n } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const { packs, sectors, busy, busySector, download, downloadSector, remove, removeSector } = useCountryPacks();
  const extrasOf = useCountryExtras();
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const fmt = (b: number) => formatBytes(b, i18n.language);
  const continent = t(`country.continent.${id}`);
  const hasBR = countries.includes('BR');
  // Lo que falta bajar: los países que no están al día y, de Brasil, los sectores que no lo están.
  const getCountries = countries.filter((c) => c !== 'BR' && packs[c] && packs[c]!.state !== 'ready');
  const getSectors = hasBR ? BR_SECTORS.map((x) => x.id).filter((s) => sectors[s] && sectors[s]!.state !== 'ready') : [];
  const getBytes = getCountries.reduce((n, c) => n + packs[c]!.bytes, 0) + getSectors.reduce((n, s) => n + sectors[s]!.bytes, 0);
  // Lo que se puede borrar: lo bajado, menos el país actual.
  const delCountries = countries.filter((c) => c !== 'BR' && c !== country && packs[c] && packs[c]!.state !== 'missing');
  const delSectors = hasBR && country !== 'BR' ? BR_SECTORS.map((x) => x.id).filter((s) => sectors[s] && sectors[s]!.state !== 'missing') : [];
  // Y las descargas opcionales bajadas de todos los países, también las del actual (no se vuelven a bajar solas; pedido del dueño, 2026-12-15).
  const delExtras = countries.flatMap((c) => extrasOf(c)).filter((x) => x.entry.state !== 'missing');
  const delBytes = delCountries.reduce((n, c) => n + storedBytes(packs[c]!), 0) + delSectors.reduce((n, s) => n + storedBytes(sectors[s]!), 0);
  const delExtrasBytes = delExtras.reduce((n, x) => n + storedBytes(x.entry), 0);
  const canDel = delCountries.length > 0 || delSectors.length > 0;
  const working = progress !== null || busy !== null || busySector !== null;

  async function run(jobs: (() => Promise<void>)[]) {
    setProgress({ n: 0, total: jobs.length });
    try {
      for (const [i, job] of jobs.entries()) {
        setProgress({ n: i + 1, total: jobs.length });
        // Uno que falla (sin señal a mitad de camino) no corta los demás: queda sin bajar y se ve en su fila.
        await job().catch(() => undefined);
      }
    } finally {
      setProgress(null);
    }
  }

  // Las descargas opcionales de todo el continente: su propio ícono, aparte del de los paquetes (pesan mucho más).
  const extras = <GetAllExtras list={countries.flatMap((c) => extrasOf(c))} label={(size) => t('country.continent.extrasAllLabel', { continent, size })} testId={`country-continent-extras-${id}`} />;
  if (!getCountries.length && !getSectors.length && !canDel && !delExtras.length) return extras;
  const getLabel = t('country.continent.downloadAllLabel', { continent, size: fmt(getBytes) });
  const delLabel = t('country.continent.deleteAllLabel', { continent });
  const delExtrasLabel = t('country.continent.deleteExtrasLabel', { continent });
  if (progress) {
    const text = t('country.continent.progress', { n: progress.n, total: progress.total });
    return (
      <span className="country-continent-act" role="status" aria-label={text} title={text} data-testid={`country-continent-progress-${id}`}>
        <Loader2 size={18} className="spin" aria-hidden />
      </span>
    );
  }
  return (
    <>
      {(getCountries.length > 0 || getSectors.length > 0) && (
        <button
          type="button"
          className="country-continent-act"
          disabled={working}
          data-testid={`country-continent-get-${id}`}
          aria-label={getLabel}
          title={getLabel}
          onClick={() => void run([...getCountries.map((c) => () => download(c)), ...getSectors.map((s) => () => downloadSector(s))])}
        >
          <ArrowDownToLine size={18} aria-hidden />
        </button>
      )}
      {canDel && (
        <button
          type="button"
          className="country-continent-act country-continent-del"
          disabled={working}
          data-testid={`country-continent-del-${id}`}
          aria-label={delLabel}
          title={delLabel}
          onClick={async () => {
            const count = delCountries.length + (delSectors.length ? 1 : 0);
            const size = delBytes ? ` (${fmt(delBytes)})` : '';
            if (!(await confirmAction(t('country.continent.confirmDeleteAll', { count, continent, size, country: t(`country.${country}`) })))) return;
            await run([...delCountries.map((c) => () => remove(c)), ...delSectors.map((s) => () => removeSector(s))]);
          }}
        >
          <Trash2 size={18} aria-hidden />
        </button>
      )}
      {extras}
      {delExtras.length > 0 && (
        <button
          type="button"
          className="country-continent-act country-continent-del"
          disabled={working || delExtras.some((x) => x.busy)}
          data-testid={`country-continent-del-extras-${id}`}
          aria-label={delExtrasLabel}
          title={delExtrasLabel}
          onClick={async () => {
            const size = delExtrasBytes ? ` (${fmt(delExtrasBytes)})` : '';
            if (!(await confirmAction(t('country.continent.confirmDeleteExtras', { continent, size })))) return;
            await run(delExtras.map((x) => () => removeExtra(x)));
          }}
        >
          <FolderX size={18} aria-hidden />
        </button>
      )}
    </>
  );
}
