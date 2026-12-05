import type React from 'react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PackImg } from '@/ui/PackImg';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Fish, LocateFixed, Map as MapIcon } from 'lucide-react';
import { SectorTides } from './SectorTides';
import { useGeolocation } from '@/core/geo/useGeolocation';
import { useZonePlace } from '@/modules/garden/status';
import { ModuleGrid } from '@/ui/ModuleGrid';
import { isStale, sectorClosure, sectorSeason, sectorsInZone, sectorsNear, speciesInZone, sectorsWithSpecies, speciesById, speciesName, waters, type FishData, type FishSector, type FishSpecies , matchesHabitat } from './fishing';
import { FishDataGate, FishPackOffer, GroupHint, HabitatPicker, useHabitatFilter, keepRule, PermitCard, RulesNotice, SeasonBadge, SectorSeasonBadge, speciesRules, ZonePicker } from './parts';
import { useFishZone } from './useFishZone';
import { useFishData } from './useFishData';
import { GalleryButton } from '@/ui/PhotoGallery';
import { useSettings } from '@/core/settings/settings';

const NEAR_RADIUS_M = 300_000;
const NEAR_COUNT = 8;

function ZoneControl({ data }: { data: FishData }) {
  const z = useFishZone(data);
  return <ZonePicker data={data} {...z} />;
}

/** Peces de la zona elegida, del que está en más tramos al que menos, con un buscador. */
function ZoneSpecies({ data, lang }: { data: FishData; lang: string }) {
  const { t } = useTranslation();
  const z = useFishZone(data);
  const [q, setQ] = useState('');
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const [habitat, setHabitat] = useHabitatFilter();
  const list = speciesInZone(data, z.zone).filter((sp) => matchesHabitat(sp, habitat)).filter((sp) => !q.trim() || norm(`${speciesName(sp, lang)} ${sp.scientific} ${(sp.aka ?? []).join(' ')}`).includes(norm(q.trim())));
  return (
    <>
      <ZonePicker data={data} {...z} />
      <HabitatPicker value={habitat} onChange={setHabitat} />
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fishing.searchFish')} aria-label={t('fishing.searchFish')} />
      {/* «Ver en pantalla grande», como en Fauna (pedido del dueño, 2026-11-30): los peces de la lista, con su foto, uno por pantalla. */}
      <GalleryButton
        all
        testId="fish-gallery-open"
        items={list.map((sp) => ({
          id: sp.id,
          title: speciesName(sp, lang),
          image: sp.image ? `${import.meta.env.BASE_URL}fish/${sp.image.file}` : undefined,
          href: `/fishing/fish/${sp.id}`,
          subtitle: (
            <>
              <i>{sp.scientific}</i> · {sp.native ? t('fishing.native') : t('fishing.introduced')}
            </>
          ),
        }))}
      />
      {/* Cuadrícula con la imagen de cada pez (en la compu entran varios por fila; en el celular, uno abajo del otro). */}
      <ul className="fish-grid" data-testid="fish-species-list">
        {list.map((sp) => (
          <SpeciesRow key={sp.id} sp={sp} data={data} lang={lang} zone={z.zone} />
        ))}
      </ul>
      {!list.length && <p className="muted" data-testid="fish-none">{t('fishing.noSpecies')}</p>}
    </>
  );
}

function ZoneWaters({ data }: { data: FishData }) {
  const { t } = useTranslation();
  const z = useFishZone(data);
  const zoneData = { ...data, sectors: sectorsInZone(data, z.zone) };
  return (
    <>
      <ZonePicker data={data} {...z} />
      {waters(zoneData).map((w) => (
        <section key={w.water} className="stack">
          <div className="fish-water-head">
            <h2 className="section-title">{w.water}</h2>
            <Link className="btn btn-small" to={`/fishing/map?sector=${w.sectors[0]!.id}`} aria-label={`${t('fishing.seeOnMap')}: ${w.water}`}>
              <MapIcon size={18} aria-hidden /> {t('fishing.map')}
            </Link>
          </div>
          <SectorList data={data} sectors={w.sectors} />
        </section>
      ))}
    </>
  );
}

function ZoneRegions({ data, children }: { data: FishData; children: (regions: FishData['regions']) => React.ReactNode }) {
  const z = useFishZone(data);
  return (
    <>
      <ZonePicker data={data} {...z} />
      {children(data.regions.filter((r) => !z.zone || r.zone === z.zone))}
    </>
  );
}

/** Portada de Pesca: estado de los datos, botón al mapa y las demás pantallas. */
export function FishingHomePage() {
  const { t } = useTranslation();
  const state = useFishData();
  return (
    <div className="stack">
      <h1 className="page-title">{t('sections.fishing')}</h1>
      <FishDataGate state={state}>
        {(data) => (
          <>
          <RulesNotice data={data} />
          <div className="card stack" data-testid="fish-status">
            <ZoneControl data={data} />
            <p>{t('fishing.status', { season: data.seasonLabel ?? '', species: data.species.length, sectors: data.sectors.length })}</p>
            {isStale(data) && <p className="fish-stale">{t('fishing.stale')}</p>}
            <FishPackOffer compact />
            <Link className="btn btn-primary btn-block" to="/fishing/map" data-testid="fish-open-map">
              <MapIcon size={20} aria-hidden /> {t('fishing.openMap')}
            </Link>
          </div>
          </>
        )}
      </FishDataGate>
      <ModuleGrid section="fishing" />
    </div>
  );
}

function SpeciesRow({ sp, data, lang, zone }: { sp: FishSpecies; data: FishData; lang: string; zone?: string | null }) {
  const { t } = useTranslation();
  const n = sectorsWithSpecies({ ...data, sectors: sectorsInZone(data, zone ?? null) }, sp.id).length;
  return (
    <li>
      <Link className="fish-card" to={`/fishing/fish/${sp.id}`}>
        <span className="fish-card-img">
          {sp.image ? <PackImg src={`${import.meta.env.BASE_URL}fish/${sp.image.file}`} alt="" loading="lazy" /> : <Fish size={36} aria-hidden />}
        </span>
        <span className="list-main">
          <span className="list-title">{speciesName(sp, lang)}</span>
          <span className="list-sub">
            <i>{sp.scientific}</i>
          </span>
          {sp.aka?.length ? <span className="list-sub fish-aka">{sp.aka.join(', ')}</span> : null}
          <span className="list-sub">
            {sp.native ? t('fishing.native') : t('fishing.introduced')} · {t('fishing.sectorsCount', { count: n })}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Orden de los peces en un tramo según su regla. */
const RULE_ORDER = ['forbidden', 'release', 'keep', 'free', 'unknown'] as const;

/** Lista de peces del país. */
export function FishSpeciesPage() {
  const { t, i18n } = useTranslation();
  const state = useFishData();
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.fishingSpecies.title')}</h1>
      <FishDataGate state={state}>
        {(data) => (
          <>
            <RulesNotice data={data} />
            <ZoneSpecies data={data} lang={i18n.language} />
          </>
        )}
      </FishDataGate>
    </div>
  );
}

/** Cuántas carnadas se ven antes de «Ver todas» (hay peces con más de 20 moscas). */
const BAITS_SHOWN = 6;

function BaitList({ title, items, columns }: { title: string; items?: string[]; columns?: boolean }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (!items?.length) return null;
  const shown = all ? items : items.slice(0, BAITS_SHOWN);
  return (
    <div>
      <h3 className="fish-bait-title">{title}</h3>
      <ul className={columns ? 'fish-baits fish-baits-cols' : 'fish-baits'}>
        {shown.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      {items.length > BAITS_SHOWN && (
        <button type="button" className="btn btn-small fish-more" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? t('fishing.seeLess') : t('fishing.seeAll', { count: items.length })}
        </button>
      )}
    </div>
  );
}

/** Carnadas orientativas de una especie (tabla propia: dieta y experiencia de pescadores). */
export function Baits({ sp }: { sp: FishSpecies }) {
  const { t } = useTranslation();
  const b = sp.baits;
  if (!b || !(b.natural?.length || b.lures?.length || b.fly?.length)) return <p className="muted">{t('fishing.noBaits')}</p>;
  return (
    <section className="card stack" data-testid="fish-baits">
      <h2 className="section-title">{t('fishing.baits')}</h2>
      <BaitList title={t('fishing.baitNatural')} items={b.natural} />
      <BaitList title={t('fishing.baitLures')} items={b.lures} />
      <BaitList title={t('fishing.baitFly')} items={b.fly} columns />
      <p className="muted small">{t('fishing.baitsNote')}</p>
    </section>
  );
}

/** Ficha de un pez: datos, carnadas y en qué tramos se pesca. */
export function FishPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  // Chile: la carnada prohibida es la de salmónidos y percatrucha, no «casi toda la Patagonia» (clave `_CL`).
  const survivalContext = useSettings((s) => (s.settings.country === 'CL' ? 'CL' : undefined));
  const state = useFishData();
  if (state.status === 'ready' && !speciesById(state.data, id)) return <Navigate to="/fishing/species" replace />;
  return (
    <FishDataGate state={state}>
      {(data) => {
        const sp = speciesById(data, id)!;
        const sectors = sectorsWithSpecies(data, id);
        return (
          <div className="stack fish-screen" data-testid="fish-page">
            <h1 className="page-title">{speciesName(sp, i18n.language)}</h1>
            <RulesNotice data={data} />
            {sp.image && (
              <figure className="fish-figure" data-testid="fish-image">
                <PackImg src={`${import.meta.env.BASE_URL}fish/${sp.image.file}`} alt={speciesName(sp, i18n.language)} loading="lazy" />
                <figcaption className="muted small">
                  {sp.image.url ? (
                    <a href={sp.image.url} target="_blank" rel="noreferrer">
                      {sp.image.credit}
                    </a>
                  ) : (
                    sp.image.credit
                  )}{' '}
                  · {sp.image.license}
                </figcaption>
              </figure>
            )}
            <p className="muted">
              <i>{sp.scientific}</i> · {sp.native ? t('fishing.native') : t('fishing.introduced')}
            </p>
            {sp.aka?.length ? (
              <p className="muted" data-testid="fish-aka">
                {t('fishing.aka', { names: sp.aka.join(', ') })}
              </p>
            ) : null}
            <Link className="btn btn-primary btn-block" to={`/fishing/map?fish=${sp.id}`} data-testid="fish-where">
              <MapIcon size={20} aria-hidden /> {t('fishing.where')}
            </Link>
            {(sp.size || sp.bestSeason || sp.bestTime || sp.diet) && (
              <dl className="card fish-facts">
                {sp.size && (
                  <>
                    <dt>{t('fishing.size')}</dt>
                    <dd>{sp.size}</dd>
                  </>
                )}
                {sp.bestSeason && (
                  <>
                    <dt>{t('fishing.bestSeason')}</dt>
                    <dd>{sp.bestSeason}</dd>
                  </>
                )}
                {sp.bestTime && (
                  <>
                    <dt>{t('fishing.bestTime')}</dt>
                    <dd>{sp.bestTime}</dd>
                  </>
                )}
                {sp.diet && (
                  <>
                    <dt>{t('fishing.diet')}</dt>
                    <dd>{sp.diet}</dd>
                  </>
                )}
              </dl>
            )}
            {sp.danger && !/^ningun/i.test(sp.danger.level ?? '') && (
              <p className="card fish-rule" data-rule="forbidden" data-testid="fish-danger">
                <strong>{t('fishing.danger')}</strong> {sp.danger.text}
              </p>
            )}
            <Baits sp={sp} />
            {sp.survival && (
              <section className="card stack fish-survival" data-testid="fish-survival">
                <h2 className="section-title">{t('fishing.survival.title')}</h2>
                <p className="small">{t('fishing.survival.warning', { context: survivalContext })}</p>
                <ul className="fish-baits">
                  {sp.survival.baits.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
                {sp.survival.tip && <p>{sp.survival.tip}</p>}
                <Link to="/fishing/survival" data-testid="fish-survival-link">
                  {t('fishing.survival.techLink')}
                </Link>
              </section>
            )}
            <h2 className="section-title">{t('fishing.sectorsFor', { count: sectors.length })}</h2>
            <SectorsByRegion data={data} sectors={sectors} speciesId={sp.id} />
            <p className="muted small">{t('fishing.colorsHint')}</p>
          </div>
        );
      }}
    </FishDataGate>
  );
}

/** Tramos agrupados por jurisdicción, con un buscador de río o lago cuando son muchos (un pez puede estar en 70 tramos). */
function SectorsByRegion({ data, sectors, speciesId }: { data: FishData; sectors: FishSector[]; speciesId: string }) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState('');
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const found = q.trim() ? sectors.filter((s) => norm(`${s.water} ${s.name}`).includes(norm(q.trim()))) : sectors;
  const groups = data.regions.map((r) => ({ region: r, list: found.filter((s) => s.region === r.id) })).filter((g) => g.list.length);
  return (
    <>
      {sectors.length > 12 && (
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fishing.filterWaters')} aria-label={t('fishing.filterWaters')} data-testid="fish-filter" />
      )}
      {!found.length && <p className="muted">{t('fishing.noMatch')}</p>}
      {groups.map((g) => (
        <section key={g.region.id} className="stack">
          {groups.length > 1 || data.regions.length > 1 ? <h3 className="fish-bait-title">{t('fishing.inRegion', { region: g.region.name, count: g.list.length })}</h3> : null}
          <SectorList data={data} sectors={[...g.list].sort((a, b) => a.water.localeCompare(b.water, i18n.language))} speciesId={speciesId} />
        </section>
      ))}
    </>
  );
}

/** Lista de tramos, con su temporada y (si se pide) las reglas de una especie. */
export function SectorList({ data, sectors, speciesId, distances }: { data: FishData; sectors: FishSector[]; speciesId?: string; distances?: Map<string, number> }) {
  const { t, i18n } = useTranslation();
  if (!sectors.length) return <p className="muted">{t('fishing.noSectors')}</p>;
  return (
    <ul className="list" data-testid="fish-sector-list">
      {sectors.map((s) => {
        const sp = speciesId ? s.species.find((x) => x.id === speciesId) : undefined;
        const rules = sp ? speciesRules(t, sp, s) : [];
        const d = distances?.get(s.id);
        return (
          <li key={s.id}>
            <Link className={sp || s.closed ? 'list-row fish-rule' : 'list-row'} data-rule={sp || s.closed ? keepRule(sp, s) : undefined} to={`/fishing/sector/${s.id}`}>
              <span className="list-main">
                <span className="list-title">{s.water}</span>
                <span className="list-sub">{s.name}</span>
                <span className="list-sub">
                  <SectorSeasonBadge data={data} sector={s} />
                  {[...(sectorSeason(data, s) || s.closed ? [''] : []), ...rules, ...(d !== undefined ? [`${(d / 1000).toLocaleString(i18n.language, { maximumFractionDigits: 1 })} km`] : [])].join(' · ')}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Ríos y lagos, con «Cerca de mí» si se pide la ubicación. */
export function FishWatersPage() {
  const { t } = useTranslation();
  const state = useFishData();
  const [near, setNear] = useState(false);
  const { fix } = useGeolocation(near);
  // Sin GPS: tu lugar (waypoint de «tu lugar» o la última ubicación), como la Huerta y Meteorología.
  const place = useZonePlace(false);
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.fishingWaters.title')}</h1>
      <FishDataGate state={state}>
        {(data) => (
          <>
            <RulesNotice data={data} />
            <button className="btn btn-block" type="button" onClick={() => setNear(true)} data-testid="fish-near">
              <LocateFixed size={20} aria-hidden /> {t('fishing.nearMe')}
            </button>
            {near && <NearSectors data={data} here={fix ? [fix.lon, fix.lat] : place ? [place.lon, place.lat] : null} />}
            <ZoneWaters data={data} />
          </>
        )}
      </FishDataGate>
    </div>
  );
}

function NearSectors({ data, here }: { data: FishData; here: [number, number] | null }) {
  const { t } = useTranslation();
  // Los más cercanos, aunque estén lejos (con la ubicación de la conexión, en la computadora, el río puede quedar a más de 30 km).
  const near = useMemo(() => (here ? sectorsNear(data, here, NEAR_RADIUS_M).slice(0, NEAR_COUNT) : []), [data, here?.[0], here?.[1]]);
  if (!here) return <p className="muted">{t('fishing.locating')}</p>;
  if (!near.length) return <p className="muted">{t('fishing.noneNear', { km: NEAR_RADIUS_M / 1000 })}</p>;
  return (
    <section className="stack" data-testid="fish-near-list">
      <h2 className="section-title">{t('fishing.nearTitle')}</h2>
      <SectorList data={data} sectors={near.map((n) => n.sector)} distances={new Map(near.map((n) => [n.sector.id, n.distanceM]))} />
    </section>
  );
}

/** Lo que dice un reglamento sobre un tramo: temporada, modalidad, peces con sus reglas, texto literal y permiso. */
function SectorRules({ data, s }: { data: FishData; s: FishSector }) {
  const { t, i18n } = useTranslation();
  const region = data.regions.find((r) => r.id === s.region);
  return (
    <>
      <p>{s.name}</p>
      {s.brackish && <p className="small muted">{t('fishing.habitat.brackish')}</p>}
      {s.alert && (
        <p className="fish-rule" data-rule="forbidden" data-testid="fish-sector-alert">
          {s.alert}
        </p>
      )}
      <p>
        <SectorSeasonBadge data={data} sector={s} />
        {region && `${sectorSeason(data, s) || s.closed ? ' · ' : ''}${region.name}`}
      </p>
      {sectorSeason(data, s)?.also?.length ? (
        <p className="small">
          {t('fishing.rules.alsoOpen', {
            list: sectorSeason(data, s)!.also!.map((p) => `${p.from.split('-').reverse().slice(0, 2).map(Number).join('/')}–${p.to.split('-').reverse().slice(0, 2).map(Number).join('/')}`).join(', '),
          })}
        </p>
      ) : null}
      {s.approx && <p className="fish-stale">{t('fishing.approx', { what: s.approx })}</p>}
      {s.closed && (
        <p className="card fish-rule" data-rule="forbidden" data-testid="fish-forbidden">
          <strong>{t('fishing.season.forbidden')}</strong>
        </p>
      )}
      {sectorClosure(s) && (
        <p className="card fish-rule" data-rule="forbidden" data-testid="fish-total-closure">
          <strong>{sectorClosure(s)!.note ?? t('fishing.season.closed')}</strong>
        </p>
      )}
      {/* El permiso arriba: pescar sin licencia es infracción (antes quedaba al final, después de todas las especies). */}
      {!s.closed && <PermitCard region={region} />}
      {(s.modality?.length || s.catchAndRelease) && (
        <p>
          {[...(s.modality ?? []).map((m) => t(`fishing.modality.${m}`)), ...(s.catchAndRelease ? [t('fishing.rules.release')] : [])].join(' · ')}
        </p>
      )}
      <h2 className="section-title">{t('fishing.speciesHere', { count: s.species.length })}</h2>
      <ul className="list" data-testid="fish-sector-species">
        {/* Por regla (decisión del dueño): primero los prohibidos o en veda, después los de devolución, los que tienen cupo, los permitidos sin
            límite y al final los que no tienen regla; dentro de cada grupo, en orden alfabético. */}
        {[...s.species]
          .sort((a, b) => {
            const ra = RULE_ORDER.indexOf(keepRule(a, s));
            const rb = RULE_ORDER.indexOf(keepRule(b, s));
            if (ra !== rb) return ra - rb;
            const na = speciesById(data, a.id);
            const nb = speciesById(data, b.id);
            return (na ? speciesName(na, i18n.language) : a.id).localeCompare(nb ? speciesName(nb, i18n.language) : b.id, i18n.language);
          })
          .map((x) => {
          const sp = speciesById(data, x.id);
          const rules = speciesRules(t, x, s);
          return (
            <li key={x.id}>
              <Link className="list-row fish-rule" data-rule={keepRule(x, s)} to={`/fishing/fish/${x.id}`}>
                <span className="list-main">
            <span className="list-title">
              {sp ? speciesName(sp, i18n.language) : x.id} <span className="fish-rule-tag">{t(`fishing.ruleTag.${keepRule(x, s)}`)}</span>
            </span>
            {rules.length > 0 && <span className="list-sub">{rules.join(' · ')}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="muted small">{t('fishing.colorsHint')}</p>
      {s.notes && (
        <section className="card stack">
          <h2 className="section-title">{t('fishing.ruleText')}</h2>
          <p className="fish-rule-text">{s.notes}</p>
          <GroupHint text={s.notes} />
        </section>
      )}
    </>
  );
}

/** Ficha de un tramo: temporada, modalidad, peces con sus reglas y carnadas. */
export function FishSectorPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const state = useFishData();
  if (state.status === 'ready' && !state.data.sectors.some((s) => s.id === id)) return <Navigate to="/fishing/waters" replace />;
  return (
    <FishDataGate state={state}>
      {(data) => {
        const s = data.sectors.find((x) => x.id === id)!;
        return (
          <div className="stack fish-screen" data-testid="fish-sector-page">
            <h1 className="page-title">{s.water}</h1>
            <RulesNotice data={data} pageRef={s.ref} sourceId={s.source} />
            <Link className="btn btn-primary btn-block" to={`/fishing/map?sector=${s.id}`} data-testid="fish-sector-map">
              <MapIcon size={20} aria-hidden /> {t('fishing.seeOnMap')}
            </Link>
            {s.rules?.length ? (
              <>
                <p className="fish-hint" data-testid="fish-shared">{t('fishing.shared', { list: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(s.rules.map((r) => r.regionName)) })}</p>
                {s.rules.map((r) => (
                  <section key={r.region} className="stack fish-rule-set" data-testid="fish-rule-set">
                    <h2 className="fish-rule-by">{t('fishing.ruleBy', { region: r.regionName })}</h2>
                    <SectorRules data={data} s={{ ...s, ...r, rules: undefined }} />
                  </section>
                ))}
              </>
            ) : (
              <SectorRules data={data} s={s} />
            )}
            {s.marine && <SectorTides sector={s} />}
          </div>
        );
      }}
    </FishDataGate>
  );
}

/** Reglas generales por jurisdicción y fuentes. */
export function FishRulesPage() {
  const { t } = useTranslation();
  const state = useFishData();
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.fishingRules.title')}</h1>
      <FishDataGate state={state}>
        {(data) => (
          <>
            <RulesNotice data={data} />
            <ZoneRegions data={data}>
              {(regions) =>
                regions.map((r) => (
              <section key={r.id} className="card stack" data-testid="fish-region">
                <h2 className="section-title">{r.name}</h2>
                {r.season && (
                  <p>
                    <SeasonBadge season={r.season} />
                  </p>
                )}
                <PermitCard region={r} />
                {(() => {
                  const src = data.sources.find((x) => x.id === r.source);
                  return src?.url ? (
                    <p className="small">
                      {t('fishing.normOf')}{' '}
                      <a href={src.url} target="_blank" rel="noreferrer">
                        {src.name}
                      </a>
                    </p>
                  ) : null;
                })()}
                {r.rules?.length ? (
                  <ul>
                    {r.rules.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
                ))
              }
            </ZoneRegions>
            <h2 className="section-title">{t('fishing.sources')}</h2>
            <ul className="list">
              {data.sources.map((s) => (
                <li key={s.id} className="list-row">
                  <span className="list-main">
                    <a className="list-title" href={s.url} target="_blank" rel="noreferrer">
                      {s.name}
                    </a>
                    <span className="list-sub">
                      {s.license} · {s.date}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </FishDataGate>
    </div>
  );
}
