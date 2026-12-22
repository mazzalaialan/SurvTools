import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, List, Map as MapIcon, Save } from 'lucide-react';
import type { ContactKind } from '@/core/model/types';
import { usePlacePicker } from '@/modules/waypoints/PlacePicker';
import { emptyContact } from './ContactEditPage';
import { loadCountryData } from './country';
import { usePlaceCountries } from './usePlaceCountry';
import { loadParks, mergeNearby, nearestPerKind, officialNearby, withParks, type EmergencyData, type NearbyPlace, type ParksData } from './data';
import { CATEGORY_KIND, loadService, SERVICE_KINDS, serviceNearby, type ServiceCategory, type ServiceData } from './services';

const EMPTY_DATA: EmergencyData = { sources: { fire: '', police: '', health: '', radio: '' }, fire: [], police: [], health: [], radio: [] };
import { useSettings } from '@/core/settings/settings';
import { airspaceNearby, loadAirspace, withoutAirportTwins, type AirspacePack } from '@/modules/maps/airspace';
import { fetchOsmNearby, isTransportId, TRANSPORT_IDS, transportIdOf, type TransportId } from './osm';
import { NAUTICAL_IDS, nauticalIdOf, type NauticalId } from './nautical';
import { formatDistance, KindIcon, MapLink, OsmReportLink, ParkRadioList, PhoneActions } from './parts';
import { useContacts } from './store';
import { dutyItems, dutyNow, loadDuty, loadDutyToday, mergeDuty, schemesAt, withOsm24, type DutyData, type DutyScheme } from './pharmacyDuty';
import { PharmacyDuty } from './PharmacyDuty';
import { ParkedVehicle } from './ParkedVehicle';

/** El mapa va aparte: MapLibre se carga recién al tocar "Ver en el mapa". */
const NearbyMap = lazy(() => import('./NearbyMap').then((m) => ({ default: m.NearbyMap })));

/** 0 = lo más cercano de cada tipo, sin límite (zonas agrestes, donde no hay nada cerca). */
const RADII = [5, 15, 30, 50, 100, 200, 0];
/** Hasta dónde se le pregunta a OpenStreetMap (con más, la consulta se vuelve muy pesada). */
const OSM_MAX_KM = 200;
/** Sin límite: cuántos de cada tipo. */
const NEAREST_PER_KIND = 3;
type Filter = 'all' | 'police' | 'fire' | 'health' | 'civilDefense' | 'vehicle' | 'water' | 'shelter' | 'atm' | 'nautical' | 'hunting' | 'transport';
const FILTERS: Filter[] = ['all', 'police', 'fire', 'health', 'civilDefense', 'vehicle', 'water', 'shelter', 'atm', 'nautical', 'hunting', 'transport'];
/** Lo que se está mirando: un filtro sin opciones o la opción elegida de Salud o Vehículos. */
type Selection = Exclude<Filter, 'health' | 'vehicle' | 'transport'> | 'care' | 'pharmacy' | 'aed' | 'vet' | 'fuel' | 'tyres' | 'repair' | TransportId;
/** Opciones de Salud, Vehículos y Transporte; la primera es la que viene elegida. */
const SUBFILTERS: Partial<Record<Filter, Selection[]>> = {
  health: ['care', 'pharmacy', 'aed', 'vet'],
  vehicle: ['fuel', 'tyres', 'repair'],
  transport: [...TRANSPORT_IDS],
};
/**
 * Tipos de cada selección. "Todo" son los servicios de emergencia (policía,
 * bomberos, hospitales y centros de atención, Defensa Civil): el resto se ve
 * con su filtro (en una ciudad hay decenas de cada uno y taparían a los demás).
 */
const SELECTION_KINDS: Record<Selection, ContactKind[]> = {
  all: ['police', 'fire', 'hospital', 'medical', 'civilDefense'],
  police: ['police'],
  fire: ['fire'],
  care: ['hospital', 'medical'],
  civilDefense: ['civilDefense'],
  pharmacy: ['pharmacy'],
  aed: ['aed'],
  vet: ['vet'],
  fuel: ['fuel'],
  tyres: ['tyres'],
  repair: ['carRepair'],
  water: ['water'],
  shelter: ['shelter'],
  atm: ['atm'],
  nautical: ['nautical'],
  hunting: ['hunting'],
  airport: ['transport'],
  heliport: ['transport'],
  busTerminal: ['transport'],
  ferryTerminal: ['transport'],
  train: ['transport'],
  subway: ['transport'],
};
/** Categoría de los archivos de servicios de una selección (null: servicios de emergencia). */
const serviceOf = (sel: Selection): ServiceCategory | null => (isTransportId(sel) ? 'transport' : sel in CATEGORY_KIND ? (sel as ServiceCategory) : null);
/** Más que esto no se lee en el celular (la lista): el mapa muestra todos los del radio. */
const MAX_SHOWN = 60;

export function NearbyPage() {
  const { t, i18n } = useTranslation();
  const { place, picker } = usePlacePicker();
  const contacts = useContacts((s) => s.contacts);
  const save = useContacts((s) => s.save);
  const [data, setData] = useState<EmergencyData | null>(null);
  /** Los datos de los países vecinos a menos de 50 km (cada uno aparte: cada archivo dice si es oficial o de OpenStreetMap). */
  const [dataNear, setDataNear] = useState<EmergencyData[]>([]);
  const [radiusKm, setRadiusKm] = useState(15);
  const [filter, setFilter] = useState<Filter>('all');
  const [sub, setSub] = useState<Selection | null>(null);
  /** Tipos de Náutica que se muestran (todos al empezar). */
  const [nauticalOn, setNauticalOn] = useState<Set<NauticalId>>(() => new Set(NAUTICAL_IDS));
  const toggleNautical = (id: NauticalId) =>
    setNauticalOn((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const selection: Selection = sub ?? (filter as Selection);
  const service = serviceOf(selection);
  const matches = (k: ContactKind) => SELECTION_KINDS[selection].includes(k);
  // En Náutica, además, solo los tipos elegidos (uno que no se reconoce se deja).
  // «Solo 24 horas» (con el filtro de farmacias): las de OpenStreetMap marcadas 24/7 y, en la tarjeta de turno, las listas de 24 h.
  const [only24, setOnly24] = useState(false);
  // «Solo abiertas las 24 horas»: farmacias y veterinarias (las que tienen `h24`).
  const has24 = selection === 'pharmacy' || selection === 'vet';
  const h24On = (p: NearbyPlace) => !has24 || !only24 || !!p.h24;
  // En Transporte, solo el tipo elegido (aeropuertos, terminales de ómnibus o de ferry): vienen todos del mismo archivo.
  const transportOn = (p: NearbyPlace) => !isTransportId(selection) || p.kind !== 'transport' || transportIdOf(p.detail) === selection;
  const typeOn = (p: NearbyPlace) => h24On(p) && transportOn(p) && (selection !== 'nautical' || p.kind !== 'nautical' || ((id) => id === null || nauticalOn.has(id))(nauticalIdOf(p.detail)));
  function chooseFilter(f: Filter) {
    setFilter(f);
    // Salud, Vehículos y Transporte arrancan con su primera opción (hospitales y centros de atención; estaciones de servicio; aeropuertos).
    setSub(SUBFILTERS[f]?.[0] ?? null);
  }
  const [onMap, setOnMap] = useState(false);
  const [osm, setOsm] = useState<{ key: string; items: NearbyPlace[] } | null>(null);
  const serverUrl = useSettings((s) => s.settings.serverUrl);
  const [osmState, setOsmState] = useState<'idle' | 'loading' | 'error' | 'offline'>('idle');
  const [attempt, setAttempt] = useState(0);

  // El país es el del lugar elegido (no el de Ajustes) y, a menos de 50 km de una frontera, también cuentan los del país vecino.
  const { country, near } = usePlaceCountries(place);
  const nearKey = near.join(',');
  const [packageMissing, setPackageMissing] = useState(false);
  const [parks, setParks] = useState<ParksData | null>(null);
  const [serviceData, setServiceData] = useState<ServiceData | null>(null);
  const [serviceNear, setServiceNear] = useState<ServiceData[]>([]);
  // La categoría de servicios elegida (estaciones, farmacias, agua…): archivo aparte, se baja una vez.
  // Sin conexión y sin bajar, solo lo que traiga OpenStreetMap en vivo.
  useEffect(() => {
    setServiceData(null);
    setServiceNear([]);
    if (!service) return;
    let cancelled = false;
    void Promise.all(near.map((c) => loadService(service, c).catch(() => null))).then((list) => {
      if (cancelled) return;
      setServiceData(list[0] ?? null);
      setServiceNear(list.slice(1).filter((d): d is ServiceData => d !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [service, nearKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Farmacias de turno del calendario del Colegio (sin conexión; ver pharmacyDuty.ts): solo con el filtro de farmacias.
  const [dutyData, setDutyData] = useState<DutyData | null>(null);
  // Las listas «solo hoy» del servidor (ciudades sin calendario), guardadas para su día (loadDutyToday).
  const [dutyToday, setDutyToday] = useState<DutyScheme[]>([]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setDutyData(null);
    setDutyToday([]);
    if (selection !== 'pharmacy') return;
    let cancelled = false;
    void loadDuty(country).then((d) => !cancelled && setDutyData(d));
    void loadDutyToday(country, serverUrl).then((list) => !cancelled && setDutyToday(list));
    // El turno cambia a una hora fija (8 de la mañana): se vuelve a calcular cada minuto.
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selection, country, serverUrl]);
  const duty = useMemo(() => {
    if (!place) return null;
    const all: DutyData | null = dutyToday.length ? { country, generatedAt: '', source: '', schemes: mergeDuty(dutyData?.schemes ?? [], dutyToday, now) } : dutyData;
    const nows = schemesAt(all, place.lat, place.lon).flatMap((s) => dutyNow(s, now) ?? []);
    return nows.length ? { now: nows, items: dutyItems(nows, place.lat, place.lon) } : null;
  }, [dutyData, dutyToday, place?.lat, place?.lon, now]); // eslint-disable-line react-hooks/exhaustive-deps
  // Parques nacionales y áreas de CONAF (intendencias, oficinas y frecuencias): Argentina y Chile.
  useEffect(() => {
    void loadParks(country).then(setParks);
  }, [country]);
  useEffect(() => {
    let cancelled = false;
    setPackageMissing(false);
    void Promise.all(
      near.map((c) =>
        loadCountryData(c).then(
          (d) => d.emergency,
          () => null,
        ),
      ),
    ).then((list) => {
      if (cancelled) return;
      // Sin conexión y sin el paquete del país del lugar: solo lo que encuentre OpenStreetMap cuando haya conexión.
      if (list[0] === null) setPackageMissing(true);
      setData(list[0] ?? EMPTY_DATA);
      setDataNear(list.slice(1).filter((d): d is EmergencyData => d !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [nearKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Los servicios se le piden a OpenStreetMap solo con su filtro (hay muchos y la consulta se vuelve pesada).
  const searchKey = place ? `${place.lat.toFixed(3)},${place.lon.toFixed(3)},${radiusKm},${service ?? ''}` : null;

  // OpenStreetMap suma lo que no está en los datos oficiales (y teléfonos), solo con conexión.
  useEffect(() => {
    if (!place || !searchKey) return;
    if (!navigator.onLine) {
      setOsmState('offline');
      return;
    }
    let cancelled = false;
    setOsmState('loading');
    fetchOsmNearby(place.lat, place.lon, Math.min(radiusKm || OSM_MAX_KM, OSM_MAX_KM) * 1000, service, serverUrl).then(
      (items) => {
        if (cancelled) return;
        setOsm({ key: searchKey, items });
        setOsmState('idle');
      },
      () => !cancelled && setOsmState('error'),
    );
    return () => {
      cancelled = true;
    };
    // `searchKey` resume el lugar redondeado y el radio: el GPS se mueve en metros.
  }, [searchKey, attempt]);

  // Aeropuertos y helipuertos de la ANAC (Argentina; ver maps/airspace.ts): solo con esas dos opciones de Transporte.
  const [airspace, setAirspace] = useState<AirspacePack[]>([]);
  const wantsAirspace = selection === 'airport' || selection === 'heliport';
  useEffect(() => {
    if (!wantsAirspace) return;
    let cancelled = false;
    void loadAirspace().then((packs) => !cancelled && setAirspace(packs.filter((p) => (near as string[]).includes(p.country))));
    return () => {
      cancelled = true;
    };
  }, [wantsAirspace, nearKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Todo lo conocido, sin límite de distancia (los datos oficiales vienen en la app).
  const everything = useMemo(() => {
    if (!data || !place) return [];
    // Cada país por su cuenta: el cartel «Oficial» u «OpenStreetMap» depende del archivo de cada uno.
    const anac = wantsAirspace ? airspaceNearby(airspace, place.lat, place.lon) : [];
    const known = [
      ...[data, ...dataNear].flatMap((d) => officialNearby(d, place.lat, place.lon, Infinity)),
      ...anac,
      ...withoutAirportTwins([serviceData, ...serviceNear].flatMap((d) => (d ? serviceNearby(d, place.lat, place.lon) : [])), anac),
    ];
    const merged = mergeNearby(known, withoutAirportTwins(osm?.key === searchKey ? osm.items : [], anac));
    return parks ? withParks(merged, parks, place.lat, place.lon).sort((a, b) => a.distance - b.distance) : merged;
  }, [data, dataNear, serviceData, serviceNear, parks, place?.lat, place?.lon, osm, searchKey, wantsAirspace, airspace]);
  const results = radiusKm === 0 ? nearestPerKind(everything, NEAREST_PER_KIND) : everything.filter((p) => p.distance <= radiusKm * 1000);
  const shown = results.filter((r) => matches(r.kind) && typeOn(r));
  // Nada en el rango: igual se muestra lo más cercano de cada tipo, aunque esté lejos.
  const fallback = radiusKm !== 0 && shown.length === 0 ? nearestPerKind(everything.filter((r) => matches(r.kind) && typeOn(r)), 1) : [];
  const inRange = fallback.length ? fallback : shown;
  const visible = inRange.slice(0, MAX_SHOWN);

  // La tarjeta de farmacias: las de turno, las de las listas de 24 horas y las abiertas las 24 horas según OpenStreetMap (sin radio
  // elegido, hasta 15 km), todas juntas por distancia. Con «Solo 24 horas», sin las de turno.
  const dutyCard = useMemo(() => {
    if (selection !== 'pharmacy') return null;
    const reach = (radiusKm || 15) * 1000;
    const osm24 = everything.filter((p) => p.kind === 'pharmacy' && p.h24 && p.distance <= reach);
    const items = withOsm24(duty?.items ?? [], osm24).filter((p) => !only24 || p.allDay);
    return items.length ? { now: duty?.now ?? [], items } : null;
  }, [selection, everything, radiusKm, duty, only24]);
  /** Las de la tarjeta en el mapa, con su color (las que se pudieron ubicar). */
  const dutyOnMap = useMemo<NearbyPlace[]>(
    () =>
      (dutyCard?.items ?? []).flatMap((p, i) =>
        p.lat != null && p.lon != null && p.distance != null && !p.osm
          ? [{ key: `duty-${i}`, kind: 'pharmacy' as const, name: p.name, phone: p.phone ?? '', address: p.address, lat: p.lat, lon: p.lon, distance: p.distance, source: 'official' as const, detail: '', duty: true, note: p.allDay ? t('emergency.duty.allDay') : t('emergency.duty.onDuty') }]
          : [],
      ),
    [dutyCard, t],
  );

  const savedKeys = useMemo(() => new Set([...contacts.values()].map((c) => `${c.name}|${c.lat?.toFixed(4)}|${c.lon?.toFixed(4)}`)), [contacts]);
  const isSaved = (p: NearbyPlace) => savedKeys.has(`${p.name}|${p.lat.toFixed(4)}|${p.lon.toFixed(4)}`);

  /** El tipo según la fuente: el de los datos oficiales y el de los servicios (bandera, red del cajero, clase de refugio). */
  const showDetail = (p: NearbyPlace) => !!p.detail && (p.source === 'official' || SERVICE_KINDS.has(p.kind));
  // Sin nombre, el tipo si lo hay («Polígono de tiro», «Armería») dice más que la categoría entera.
  const titleOf = (p: NearbyPlace) => p.name || (showDetail(p) ? p.detail! : t(`emergency.kind.${p.kind}`));
  /** Salud del CNES (Brasil): 24 h, atención SUS y código del establecimiento. */
  const cnesTags = (p: NearbyPlace) => (p.cnes ? [p.h24 && t('emergency.cnesH24'), p.sus && t('emergency.cnesSus'), t('emergency.cnesCode', { code: p.cnes })].filter(Boolean).join(' · ') : '');
  const fuelList = (p: NearbyPlace) => (p.fuels ?? []).map((f) => t(`emergency.fuels.${f}`)).join(', ');

  async function handleSave(p: NearbyPlace) {
    await save({
      ...emptyContact(p.kind),
      name: titleOf(p),
      phone: p.phone,
      address: p.address,
      lat: p.lat,
      lon: p.lon,
      notes: [
        showDetail(p) ? p.detail : '',
        p.note ?? '',
        cnesTags(p),
        p.h24 && !p.cnes ? t('emergency.h24Osm') : '',
        ...(p.extraPhones ?? []).map((e) => `${e.label}: ${e.phone}`),
        ...(p.radio ?? []).map((r) => `${t('radio.vhf')} ${r.freq} (${r.label})`),
        p.fuels ? fuelList(p) : '',
      ]
        .filter(Boolean)
        .join('\n'),
      source: t(`emergency.source.${p.source}`),
    });
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title" style={{ flex: 1 }}>{t('emergency.nearbyTitle')}</h1>
      </div>
      {picker}

      <div className="field">
        <label htmlFor="radius">{t('emergency.radius')}</label>
        <select id="radius" className="select" value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))}>
          {RADII.map((r) => (
            <option key={r} value={r}>
              {r === 0 ? t('emergency.nearestAny') : t('maps.km', { count: r })}
            </option>
          ))}
        </select>
      </div>
      <div className="chips" role="group" aria-label={t('emergency.filter')}>
        {FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => chooseFilter(f)}>
            {t(`emergency.filters.${f}`)}
          </button>
        ))}
      </div>
      {filter === 'nautical' && (
        <div className="chips nearby-subfilters" role="group" aria-label={t('emergency.nauticalTypesLabel')} data-testid="nautical-types">
          {NAUTICAL_IDS.map((id) => {
            const count = results.filter((r) => r.kind === 'nautical' && nauticalIdOf(r.detail) === id).length;
            return (
              <button key={id} type="button" className="chip" aria-pressed={nauticalOn.has(id)} onClick={() => toggleNautical(id)} data-testid={`nautical-type-${id}`}>
                {t(`emergency.nauticalTypes.${id}`)} ({count})
              </button>
            );
          })}
        </div>
      )}
      {filter === 'nautical' && nauticalOn.size === 0 && <p className="hint" data-testid="nautical-none">{t('emergency.nauticalNone')}</p>}
      {SUBFILTERS[filter] && (
        <div className="chips nearby-subfilters" role="group" aria-label={t(`emergency.filters.${filter}`)} data-testid="nearby-subfilters">
          {SUBFILTERS[filter]!.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={selection === s} onClick={() => setSub(s)}>
              {t(`emergency.subfilters.${s}`)}
            </button>
          ))}
        </div>
      )}
      {has24 && (
        <div className="chips nearby-subfilters" role="group" aria-label={t('emergency.only24Label')}>
          <button type="button" className="chip" aria-pressed={only24} onClick={() => setOnly24((v) => !v)} data-testid="nearby-only24">
            {t('emergency.only24')}
          </button>
        </div>
      )}
      <ParkedVehicle here={place} />
      {/* Ver los resultados en el mapa: la distancia en línea recta no dice si se llega (un río, una montaña, la ruta). */}
      <button className="btn" type="button" onClick={() => setOnMap((v) => !v)} disabled={!place} aria-pressed={onMap} data-testid="nearby-map-toggle">
        {onMap ? <List size={18} aria-hidden /> : <MapIcon size={18} aria-hidden />} {onMap ? t('emergency.viewList') : t('emergency.viewOnMap')}
      </button>

      <p className="hint" role="status" data-testid="nearby-status" style={{ margin: 0 }}>
        {osmState === 'loading'
          ? t('emergency.osmLoading')
          : osmState === 'offline'
            ? packageMissing
              ? t('emergency.packageMissing', { country: t(`country.${country}`) })
              : country === 'AR'
                ? t('emergency.osmOffline')
                : t('emergency.osmOfflinePackage', { country: t(`country.${country}`) })
            : osmState === 'error'
              ? t('emergency.osmError')
              : place && data && t('emergency.found', { count: shown.length })}
      </p>
      {osmState === 'error' && (
        <button className="btn" type="button" onClick={() => setAttempt((a) => a + 1)}>
          {t('emergency.retry')}
        </button>
      )}

      {dutyCard && !onMap && <PharmacyDuty duties={dutyCard.now} items={dutyCard.items} />}

      {!place ? (
        <p className="empty">{t('emergency.needPlace')}</p>
      ) : shown.length === 0 && fallback.length === 0 ? (
        <p className="empty">{t('emergency.nothingNear')}</p>
      ) : (
        <>
        {fallback.length > 0 && (
          <p className="hint" role="status" data-testid="nearby-fallback" style={{ margin: 0 }}>
            {t('emergency.nothingWithin', { km: radiusKm })}
          </p>
        )}
        {onMap ? (
          <Suspense fallback={null}>
            {/* Se vuelve a armar si cambian los resultados, para encuadrarlos a todos. */}
            <NearbyMap key={`${searchKey},${selection},${inRange.length},${dutyOnMap.length}`} places={[...inRange, ...dutyOnMap]} here={place} />
          </Suspense>
        ) : (
        <>
        {inRange.length > visible.length && (
          <p className="hint" data-testid="nearby-cut" style={{ margin: 0 }}>
            {t('emergency.listCut', { shown: visible.length, total: inRange.length })}
          </p>
        )}
        <ul className="list contact-list" data-testid="nearby-list">
          {visible.map((p) => (
            <li key={p.key} className="contact-row">
              <KindIcon kind={p.kind} />
              <span className="list-main">
                <span className="list-title">{titleOf(p)}</span>
                <span className="list-sub">
                  {formatDistance(p.distance, i18n.language)} · {showDetail(p) ? p.detail : t(`emergency.kind.${p.kind}`)} ·{' '}
                  <span className={`source-badge source-${p.source}`}>{t(`emergency.source.${p.source}`)}</span>
                </span>
                {p.note && <span className="list-sub">{p.note}</span>}
                {p.cnes && <span className="list-sub">{cnesTags(p)}</span>}
                {p.h24 && !p.cnes && <span className="list-sub" data-testid="nearby-h24">{t('emergency.h24Osm')}</span>}
                {p.fuels && <span className="list-sub">{fuelList(p)}</span>}
                <MapLink address={p.address} lat={p.lat} lon={p.lon} />
                {p.extraPhones?.map((e) => (
                  <span key={e.phone} className="list-sub park-phone">
                    {e.label}: <PhoneActions phone={e.phone} />
                  </span>
                ))}
                {p.radio && <ParkRadioList radio={p.radio} />}
              </span>
              <span className="contact-actions">
                <PhoneActions phone={p.phone} />
                {p.source === 'osm' && <OsmReportLink lat={p.lat} lon={p.lon} />}
                {isSaved(p) ? (
                  <span className="icon-btn" aria-label={t('emergency.saved')} title={t('emergency.saved')}>
                    <Check size={18} />
                  </span>
                ) : (
                  <button className="icon-btn" type="button" onClick={() => void handleSave(p)} aria-label={t('emergency.save', { name: p.name })} title={t('emergency.save', { name: p.name })}>
                    <Save size={18} />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        </>
        )}
        </>
      )}
      {/* Argentina: el texto con todas las fuentes; Chile y Uruguay: las de su paquete. */}
      <p className="hint">
        {country === 'AR' || !data?.sources
          ? t('emergency.nearbySources')
          : t('emergency.nearbySourcesPackage', { sources: [data.sources.police, data.sources.fire, data.sources.health].filter(Boolean).join(' · ') })}
        {serviceData?.source && ` ${t('emergency.serviceSource', { what: t(`emergency.subfilters.${selection}`, { defaultValue: t(`emergency.filters.${selection}`) }), source: serviceData.source })}`}
      </p>
    </div>
  );
}
