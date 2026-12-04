import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Flame, LocateFixed, Phone as PhoneIcon, TriangleAlert, MountainSnow } from 'lucide-react';
import { ModuleGrid } from '@/ui/ModuleGrid';
import { Collapsible } from '@/ui/Collapsible';
import { ConfChip, Items, SourcesList, srcOf } from '@/ui/Sourced';
import { useSettings } from '@/core/settings/settings';
import { currentPosition } from '@/core/geo/useGeolocation';
import es from './fire-AR.json';
import en from './fire-en.json';
import pt from './fire-pt.json';
import { AR_PROVINCES, boilMinutes, countryFire, provinceAt, provinceFire, regionOf, type FireData, type Item, type Phone, type Technique } from './fire';
import { loadGeoData } from '@/modules/weathermap/geo';
import { FireFigure } from './FireFigure';
import { useCountryHelp } from '@/modules/firstAid/guides/CountryCalls';

const BY_LANG = { es, en, pt } as unknown as Record<'es' | 'en' | 'pt', FireData>;
/** Los datos en el idioma de la app (inglés y portugués: traducción automática pendiente de revisión, con aviso). */
function useFireData(): FireData {
  const { i18n } = useTranslation();
  const l = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('pt') ? 'pt' : 'es';
  return BY_LANG[l];
}

/** El país de Ajustes: Fuego muestra sus normas, regiones y teléfonos. */
const useFireCountry = () => useSettings((s) => s.settings.country);

/**
 * La provincia (región, estado o departamento) elegida, si es del país de Ajustes. Fuera de Argentina se guarda con el país adelante
 * («CL:La Araucanía»): los nombres se repiten entre países (Misiones, Río Negro, Amazonas) y las provincias argentinas ya guardadas sin
 * prefijo siguen valiendo.
 */
function useFireProvince(): string {
  const country = useFireCountry();
  const value = useSettings((s) => s.settings.fireProvince);
  if (country === 'AR') return value.includes(':') ? '' : value;
  return value.startsWith(`${country}:`) ? value.slice(country.length + 1) : '';
}

/** Las provincias del país para elegir: las 24 argentinas fijas; las de los demás, del mapa base que viene en la app. */
function useProvinceNames(country: string): string[] {
  const [names, setNames] = useState<{ country: string; list: string[] } | null>(null);
  useEffect(() => {
    if (country === 'AR') return;
    let alive = true;
    void loadGeoData().then((geo) => {
      if (alive) setNames({ country, list: geo.regions.filter((r) => r.country === country).map((r) => r.name).sort((a, b) => a.localeCompare(b, 'es')) });
    });
    return () => {
      alive = false;
    };
  }, [country]);
  if (country === 'AR') return AR_PROVINCES;
  return names?.country === country ? names.list : [];
}

/** «103 (Protección Civil)» → «tel:103». */
const telOf = (n: string) => `tel:${(n.match(/^[\d\s()+-]+/)?.[0] ?? n).replace(/[^\d+]/g, '')}`;

/** Fuentes de lo que se muestra en la pantalla (sin repetir), al pie. */
function Sources({ ids }: { ids: string[] }) {
  const data = useFireData();
  return <SourcesList sources={data.sources} ids={ids} />;
}

/** Aviso fijo de la sección: antes de encender, fijate si está prohibido. */
export function FireNotice() {
  const { t, i18n } = useTranslation();
  const data = useFireData();
  return (
    <div className="fauna-warning" data-status="vieja" role="note" data-testid="fire-notice">
      <TriangleAlert size={18} aria-hidden /> {data.notice}
      {!i18n.language.startsWith('es') && (
        <p className="hint" data-testid="fire-translation">
          {t('fire.translationPending')}
        </p>
      )}
    </div>
  );
}

/** Elegir la provincia (para sus reglas y teléfonos); se recuerda en Ajustes. */
/**
 * Elegir la provincia (para sus reglas, teléfonos, temporada y región de leñas); se recuerda en Ajustes. «Usar mi ubicación» la busca
 * con los contornos de provincias del mapa base que viene en la app (sin conexión y sin paquete).
 */
function ProvincePicker() {
  const { t } = useTranslation();
  const country = useFireCountry();
  const value = useFireProvince();
  const names = useProvinceNames(country);
  const update = useSettings((s) => s.update);
  const save = (name: string) => update({ fireProvince: name && country !== 'AR' ? `${country}:${name}` : name });
  const [state, setState] = useState<'idle' | 'busy' | 'outside' | 'error'>('idle');
  const locate = () => {
    setState('busy');
    void Promise.all([currentPosition(), loadGeoData()])
      .then(([fix, geo]) => {
        const name = provinceAt(geo.regions, fix.lat, fix.lon, country);
        if (!name) return setState('outside');
        setState('idle');
        return save(name);
      })
      .catch(() => setState('error'));
  };
  return (
    <div className="stack" style={{ gap: 'var(--sp-1)' }}>
      <label className="field">
        <span>{t(`fire.provinceOf.${country}`)}</span>
        <select className="select" value={names.includes(value) ? value : ''} onChange={(e) => void save(e.target.value)} data-testid="fire-province">
          <option value="">{t('fire.provinceNone')}</option>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <button className="btn" type="button" onClick={locate} disabled={state === 'busy'} data-testid="fire-locate">
        <LocateFixed size={16} aria-hidden /> {state === 'busy' ? t('fire.locating') : t('fire.useLocation')}
      </button>
      {state === 'outside' && <p className="hint">{t('fire.outside', { country: t(`country.${country}`) })}</p>}
      {state === 'error' && <p className="hint">{t('fire.locateFail')}</p>}
    </div>
  );
}

function PhoneList({ phones, testId }: { phones: Phone[]; testId?: string }) {
  return (
    <ul className="fire-phones" data-testid={testId}>
      {phones.map((p) => (
        <li key={p.number + p.label} className="fire-phone">
          <a className="btn" href={telOf(p.number)}>
            <PhoneIcon size={16} aria-hidden /> {p.number}
          </a>
          <span className="hint">
            {p.label} <ConfChip c={p.conf} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Botón grande «Incendio: llamá» (100 y 911) y los teléfonos de tu provincia, si la elegiste. */
export function FireCall() {
  const { t } = useTranslation();
  const help = useCountryHelp();
  const data = useFireData();
  const country = useFireCountry();
  const provName = useFireProvince();
  const prov = country === 'AR' ? provinceFire(data, provName) : undefined;
  return (
    <section className="fauna-warning fungi-emergency" data-status="prohibida" aria-labelledby="fire-call-title" data-testid="fire-call">
      <h2 id="fire-call-title" className="fauna-bite-title">
        <Flame size={18} aria-hidden /> {t('fire.call.title')}
      </h2>
      <p style={{ margin: 0 }}>{t('fire.call.text')}</p>
      <div className="farm-actions">
        <a className="btn btn-primary" href={telOf(help.fire)} data-testid="fire-call-100">
          {t('fire.call.firefighters', { number: help.fire })}
        </a>
        {help.emergency !== help.fire && (
          <a className="btn" href={telOf(help.emergency)}>
            {t('fire.call.emergencies', { number: help.emergency })}
          </a>
        )}
      </div>
      {prov && prov.phones.length > 0 && (
        <>
          <p style={{ margin: 0 }}>
            <strong>{t('fire.call.inProvince', { province: prov.name })}</strong>
          </p>
          {/* En la llamada, los dos primeros (los de denuncia); el resto, en «Incendio». */}
          <PhoneList phones={prov.phones.slice(0, 2)} testId="fire-call-province" />
        </>
      )}
      <Link to="/fire/emergency">{t('fire.call.more')}</Link>
    </section>
  );
}

export function FireHomePage() {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <h1 className="page-title">{t('sections.fire')}</h1>
      <FireNotice />
      <FireCall />
      <ProvincePicker />
      <ModuleGrid section="fire" />
    </div>
  );
}

function Page({ title, children, src }: { title: string; children: ReactNode; src: string[] }) {
  return (
    <div className="stack">
      <h1 className="page-title">{title}</h1>
      <FireNotice />
      {children}
      <Sources ids={src} />
    </div>
  );
}

/** Lista de técnicas (formas de armar la fogata o de encender), con su dibujo chico. */
function TechniqueList({ kind }: { kind: 'lays' | 'methods' }) {
  const { t } = useTranslation();
  const data = useFireData();
  const list = data[kind];
  return (
    <Page title={t(`modules.${kind === 'lays' ? 'fireLays' : 'fireLighting'}.title`)} src={srcOf(list)}>
      {kind === 'methods' && <p className="hint">{t('fire.methodsOrder')}</p>}
      <ul className="fire-tech-list" data-testid={`fire-${kind}`}>
        {list.map((x) => (
          <li key={x.id}>
            <Link className="fire-tech-card card" to={`/fire/${kind}/${x.id}`} data-testid={`fire-${kind}-${x.id}`}>
              <span className="fire-tech-figure" aria-hidden>
                <FireFigure id={x.id} small />
              </span>
              <span className="fire-tech-text">
                <strong>{x.name}</strong>
                <span className="hint">{x.use}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
export const FireLaysPage = () => <TechniqueList kind="lays" />;
export const FireLightingPage = () => <TechniqueList kind="methods" />;

function TechniqueBody({ x }: { x: Technique }) {
  const { t } = useTranslation();
  return (
    <>
      <figure className="fire-figure card" data-testid="fire-figure">
        <FireFigure id={x.id} />
      </figure>
      <p>
        {x.use} <ConfChip c={x.conf} />
      </p>
      {x.cons && (
        <p>
          <strong>{t('fire.cons')}</strong> {x.cons}
        </p>
      )}
      {x.parts && x.parts.length > 0 && (
        <>
          <h2 className="section-title">{t('fire.parts')}</h2>
          <ul>
            {x.parts.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
      <h2 className="section-title">{t('fire.steps')}</h2>
      <ol className="fire-steps" data-testid="fire-steps">
        {x.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {x.page && <p className="hint">{t('fire.fmPage', { page: x.page })}</p>}
    </>
  );
}

export function FireTechniquePage() {
  const { t } = useTranslation();
  const data = useFireData();
  const { kind, id } = useParams();
  const x = (kind === 'methods' ? data.methods : data.lays).find((y) => y.id === id);
  if (!x) return <p className="muted">{t('fire.notFound')}</p>;
  return (
    <Page title={x.name} src={x.src}>
      {x.aka && <p className="hint">{t('fire.aka', { names: x.aka })}</p>}
      <TechniqueBody x={x} />
      <Link to={kind === 'methods' ? '/fire/methods' : '/fire/lays'}>{t('fire.back')}</Link>
    </Page>
  );
}

/** Antes de encender: si se puede (provincia, parques, temporada), el lugar, el triángulo del fuego y los materiales. */
export function FireBeforePage() {
  const { t } = useTranslation();
  const data = useFireData();
  const country = useFireCountry();
  const provName = useFireProvince();
  if (country !== 'AR') return <FireBeforeCountry />;
  const prov = provinceFire(data, provName);
  const season = provName ? data.seasons.find((s) => s.provinces.includes(provName)) : null;
  const items = [data.triangle, ...data.place, ...data.law, ...data.parks, ...(prov?.rules ?? [])];
  return (
    // Las temporadas salen del calendario del SNMF y el índice de peligro, de su mapa (sin campo de fuente propio): se acreditan acá.
    <Page title={t('modules.fireBefore.title')} src={[...srcOf(items), ...srcOf(data.materials), 'snmfcal', 'snmfmapa']}>
      <h2 className="section-title">{t('fire.canI')}</h2>
      <ProvincePicker />
      {provName ? (
        <>
          {prov && prov.rules.length > 0 ? <Items items={prov.rules} testId="fire-province-rules" /> : <p className="hint">{t('fire.noProvinceRules')}</p>}
          {season && <p data-testid="fire-season">{t('fire.season', { months: season.months, region: season.region })}</p>}
          {prov?.gaps?.map((g) => (
            <p key={g} className="hint">
              {g}
            </p>
          ))}
        </>
      ) : (
        <p className="hint">{t('fire.pickProvince')}</p>
      )}
      <h3>{t('fire.parks')}</h3>
      <Items items={data.parks} />
      <Collapsible id="fire-law" title={t('fire.law')}>
        <Items items={data.law} />
        <ul className="hint">
          {data.seasons.map((s) => (
            <li key={s.region}>
              {s.region}: {s.months}
            </li>
          ))}
        </ul>
      </Collapsible>
      <FireBasics />
    </Page>
  );
}

/**
 * «¿Se puede hacer fuego?» fuera de Argentina: la autoridad, la ley, las áreas protegidas y la temporada del país donde hay fuente; si no,
 * un aviso neutro para preguntar en el lugar (antes se mostraban las normas argentinas a todos).
 */
function FireBeforeCountry() {
  const { t } = useTranslation();
  const data = useFireData();
  const country = useFireCountry();
  const provName = useFireProvince();
  const cf = countryFire(data, country);
  const name = t(`country.${country}`);
  const season = cf?.seasons && provName ? cf.seasons.find((s) => s.provinces.includes(provName)) : null;
  const items = [data.triangle, ...data.place, ...(cf ? [cf.authority, ...cf.law, ...cf.parks] : [])];
  return (
    <Page title={t('modules.fireBefore.title')} src={[...srcOf(items), ...srcOf(data.materials)]}>
      <h2 className="section-title">{t('fire.canI')}</h2>
      <ProvincePicker />
      {cf ? (
        <>
          <Items items={[cf.authority]} testId="fire-country-authority" />
          {season && <p data-testid="fire-season">{t('fire.season', { months: season.months, region: season.region })}</p>}
          {cf.parks.length > 0 && (
            <>
              <h3>{t('fire.protectedAreas')}</h3>
              <Items items={cf.parks} />
            </>
          )}
          <Collapsible id="fire-law" title={t('fire.countryLaw', { country: name })}>
            <Items items={cf.law} testId="fire-country-law" />
            {cf.seasons && (
              <ul className="hint">
                {cf.seasons.map((s) => (
                  <li key={s.region}>
                    {s.region}: {s.months}
                  </li>
                ))}
              </ul>
            )}
          </Collapsible>
        </>
      ) : (
        <p className="hint" data-testid="fire-no-country-rules">
          {t('fire.noCountryRules', { country: name })}
        </p>
      )}
      <FireBasics />
    </Page>
  );
}

/** Lo universal de «Antes de encender» (FM 3-05.70 y CDC): el lugar, el triángulo del fuego y los materiales. */
function FireBasics() {
  const { t } = useTranslation();
  const data = useFireData();
  return (
    <>
      <h2 className="section-title">{t('fire.place')}</h2>
      <Items items={data.place} testId="fire-place" />
      <h2 className="section-title">{t('fire.triangle')}</h2>
      <p>
        {data.triangle.text} <ConfChip c={data.triangle.conf} />
      </p>
      <h2 className="section-title">{t('fire.materials')}</h2>
      {data.materials.map((m) => (
        <div key={m.name} className="card stack" style={{ gap: 'var(--sp-1)' }}>
          <strong>{m.name}</strong>
          <span>{m.what}</span>
          <span className="hint">{m.size}</span>
          <span className="hint">{t('fire.examples', { list: m.examples.join(', ') })}</span>
        </div>
      ))}
    </>
  );
}

/** Lluvia, viento, nieve y altura; mantener el fuego, guardar brasas y llevarlo. */
export function FireConditionsPage() {
  const { t } = useTranslation();
  const data = useFireData();
  const all = [...data.conditions.flatMap((c) => c.tips), ...data.keep];
  return (
    <Page title={t('modules.fireConditions.title')} src={[...srcOf(all), ...data.bank.src, ...data.carry.src]}>
      {data.conditions.map((c) => (
        <section key={c.id} className="stack" data-testid={`fire-cond-${c.id}`}>
          <h2 className="section-title">{t(`fire.cond.${c.id}`)}</h2>
          <Items items={c.tips} />
        </section>
      ))}
      <h2 className="section-title">{t('fire.keep')}</h2>
      <Items items={data.keep} />
      <Collapsible id="fire-bank" title={data.bank.name}>
        <TechniqueBody x={data.bank} />
      </Collapsible>
      <Collapsible id="fire-carry" title={data.carry.name}>
        <TechniqueBody x={data.carry} />
      </Collapsible>
    </Page>
  );
}

/** Leña y yesca de tu región (según la provincia elegida) y qué no quemar. */
export function FireWoodPage() {
  const { t } = useTranslation();
  const data = useFireData();
  const country = useFireCountry();
  const provName = useFireProvince();
  const [pickFor, setPickFor] = useState<{ province: string; id: string }>({ province: '', id: '' });
  // Una región elegida a mano vale hasta que cambie la provincia (por la ubicación o el selector).
  const pick = pickFor.province === provName ? pickFor.id : '';
  const setPick = (id: string) => setPickFor({ province: provName, id });
  const auto = regionOf(data.regions, provName || null, country);
  const region = data.regions.find((r) => r.id === pick) ?? auto ?? data.regions[0]!;
  // Fuera de Argentina, una zona sin monte parecido cargado (Amazonía, Cerrado, Mata Atlántica, altiplano) lo avisa en vez de mostrar
  // la Patagonia como si fuera la suya.
  const noMatch = country !== 'AR' && !!provName && !auto && !pick;
  return (
    <Page title={t('modules.fireWood.title')} src={[...srcOf(data.woodRules), ...srcOf(region.woods), ...srcOf(region.tinder), ...srcOf(data.noBurn)]}>
      <Items items={data.woodRules} />
      <ProvincePicker />
      <label className="field">
        <span>{t('fire.region')}</span>
        <select
          className="select"
          value={region.id}
          onChange={(e) => setPick(e.target.value)}
          data-testid="fire-region"
        >
          {data.regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {noMatch && (
        <p className="hint" data-testid="fire-no-wood-region">
          {t('fire.noWoodRegion')}
        </p>
      )}
      {region.context && <p className="hint">{region.context}</p>}
      <h2 className="section-title">{t('fire.woods')}</h2>
      <ul className="fire-items" data-testid="fire-woods">
        {region.woods.map((w) => (
          <li key={w.name}>
            <strong>{w.name}</strong>
            {w.sci && <i> ({w.sci})</i>}: {w.burn} {w.restriction && <span className="hint">{w.restriction}</span>} <ConfChip c={w.conf} />
          </li>
        ))}
      </ul>
      <h2 className="section-title">{t('fire.tinder')}</h2>
      <ul className="fire-items">
        {region.tinder.map((w) => (
          <li key={w.name}>
            <strong>{w.name}</strong>: {w.burn} {w.restriction && <span className="hint">{w.restriction}</span>} <ConfChip c={w.conf} />
          </li>
        ))}
      </ul>
      <h2 className="section-title">{t('fire.noBurn')}</h2>
      <ul className="fire-items" data-testid="fire-noburn">
        {data.noBurn.map((n) => (
          <li key={n.name}>
            <strong>{n.name}</strong>: {n.why} <ConfChip c={n.conf} />
          </li>
        ))}
      </ul>
    </Page>
  );
}

/** Apagar bien: lista para tildar (no se guarda: es para el momento), lo que nunca hay que hacer y los errores comunes. */
export function FireOutPage() {
  const { t } = useTranslation();
  const data = useFireData();
  const [done, setDone] = useState<Set<number>>(new Set());
  const all = [...data.out.steps, ...data.out.never, ...data.mistakes];
  const ready = done.size === data.out.steps.length;
  return (
    <Page title={t('modules.fireOut.title')} src={srcOf(all)}>
      <p className="fire-rule">
        <strong>{data.out.rule}</strong>
      </p>
      <ol className="fire-checklist" data-testid="fire-out-steps">
        {data.out.steps.map((s, i) => (
          <li key={i}>
            <label>
              <input
                type="checkbox"
                checked={done.has(i)}
                onChange={() =>
                  setDone((d) => {
                    const n = new Set(d);
                    if (n.has(i)) n.delete(i);
                    else n.add(i);
                    return n;
                  })
                }
              />{' '}
              {s.text} <ConfChip c={s.conf} />
            </label>
          </li>
        ))}
      </ol>
      {ready && (
        <p className="ok" role="status" data-testid="fire-out-ready">
          {t('fire.outReady')}
        </p>
      )}
      <h2 className="section-title">{t('fire.never')}</h2>
      <Items items={data.out.never} />
      <h2 className="section-title">{t('fire.mistakes')}</h2>
      <Items items={data.mistakes} />
    </Page>
  );
}

/** Hervir agua (minutos según la altura: la del GPS si la tocás), cocinar, señales, calor y carbón para filtrar. */
export function FireUsesPage() {
  const { t } = useTranslation();
  const data = useFireData();
  const [alt, setAlt] = useState<number | null>(null);
  const [altState, setAltState] = useState<'idle' | 'busy' | 'none'>('idle');
  const minutes = boilMinutes(data.boil.byAltitude, alt);
  const all = [data.boil.rule, ...data.boil.steps, ...data.cook, ...data.signals, ...data.warmth, ...data.charcoal.steps];
  return (
    <Page title={t('modules.fireUses.title')} src={srcOf(all)}>
      <h2 className="section-title">{t('fire.boil')}</h2>
      <p>
        {data.boil.rule.text} <ConfChip c={data.boil.rule.conf} />
      </p>
      <div className="card stack" data-testid="fire-boil">
        <strong data-testid="fire-boil-minutes">{t('fire.boilMinutes', { count: minutes })}</strong>
        <span className="hint">{alt === null ? t('fire.boilNoAlt') : t('fire.boilAlt', { m: Math.round(alt) })}</span>
        <button
          className="btn"
          type="button"
          disabled={altState === 'busy'}
          onClick={() => {
            setAltState('busy');
            void currentPosition()
              .then((f) => {
                setAlt(f.alt);
                setAltState(f.alt === null ? 'none' : 'idle');
              })
              .catch(() => setAltState('none'));
          }}
          data-testid="fire-boil-gps"
        >
          <MountainSnow size={16} aria-hidden /> {t('fire.boilUseGps')}
        </button>
        {altState === 'none' && <span className="hint">{t('fire.boilGpsFail')}</span>}
      </div>
      <Items items={data.boil.steps} />
      <h2 className="section-title">{t('fire.cook')}</h2>
      <Items items={data.cook} />
      <h2 className="section-title">{t('fire.signals')}</h2>
      <Items items={data.signals} testId="fire-signals" />
      <h2 className="section-title">{t('fire.warmth')}</h2>
      <Items items={data.warmth} />
      <h2 className="section-title">{t('fire.charcoal')}</h2>
      <p className="hint">{data.charcoal.warning}</p>
      <Items items={data.charcoal.steps} />
    </Page>
  );
}

/** Si se escapa tu fuego o te alcanza un incendio: lo oficial, y lo complementario con aviso de que no lo revisó un brigadista. */
export function FireEmergencyPage() {
  const { t } = useTranslation();
  const data = useFireData();
  const country = useFireCountry();
  const help = useCountryHelp();
  const provName = useFireProvince();
  const prov = country === 'AR' ? provinceFire(data, provName) : undefined;
  const cf = countryFire(data, country);
  // El primer paso de «si se escapa» nombra los números argentinos: en otro país va el de su autoridad o uno neutro con sus números.
  const escaped = useMemo<Item[]>(() => {
    if (country === 'AR') return data.escaped;
    const call: Item = cf?.escapedCall ?? { text: t('fire.escapedCall', { fire: help.fire, emergency: help.emergency }), conf: 'oficial', src: [] };
    return [call, ...data.escaped.slice(1)];
  }, [country, data, cf, help.fire, help.emergency, t]);
  const phones = country === 'AR' ? data.nationalPhones : (cf?.phones ?? []);
  const all = [...escaped, ...data.wildfire.official, ...data.wildfire.unreviewed, ...phones];
  return (
    <Page title={t('modules.fireEmergency.title')} src={srcOf(all)}>
      <FireCall />
      <h2 className="section-title">{t('fire.escaped')}</h2>
      <Items items={escaped} testId="fire-escaped" />
      <h2 className="section-title">{t('fire.wildfire')}</h2>
      <Items items={data.wildfire.official} testId="fire-wildfire" />
      <div className="fauna-warning" data-status="vieja" role="note" data-testid="fire-unreviewed">
        <TriangleAlert size={18} aria-hidden /> {t('fire.unreviewed')}
      </div>
      <Items items={data.wildfire.unreviewed} />
      {phones.length > 0 && (
        <>
          <h2 className="section-title">{t('fire.phones')}</h2>
          <PhoneList phones={phones} testId="fire-national-phones" />
        </>
      )}
      <ProvincePicker />
      {prov && (
        <>
          <PhoneList phones={prov.phones} />
          {prov.gaps?.map((g) => (
            <p key={g} className="hint">
              {g}
            </p>
          ))}
        </>
      )}
    </Page>
  );
}
