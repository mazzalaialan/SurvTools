import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OfficialWeatherNotice } from '@/ui/OfficialWeatherNotice';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Locate, Minus, Pause, Play, Plus, RefreshCw, Scan, X } from 'lucide-react';
import { currentPosition } from '@/core/geo/useGeolocation';
import { useBatterySaver } from '@/core/power/saver';
import { useSettings, type WeatherMapLayers, type WeatherMapValue } from '@/core/settings/settings';
import { useCountry } from '@/modules/emergency/currentCountry';
import { useUnits } from '@/modules/weather/parts';
import { useWaypoints } from '@/modules/waypoints/store';
import { FullscreenStage } from '@/ui/FullscreenStage';
import { FsMapTools } from './FsMapTools';
import { frameMs, nextSpeed, speedLabel } from './animationSpeed';
import { loadGeoData, loadWorldBorders, type GeoData, type WorldBorders } from './geo';
import { coverageOutline, imageSettled, preload } from './images';
import { MapCanvas, type MapFeature, type Overlay } from './MapCanvas';
import { useNavLayers } from './navLayers';
import { inpeSummary, onlyHigh, useFires } from './fires';
import { sourceEnabled } from '@/modules/navigation/sources';
import { compass8, seaState } from '@/modules/navigation/waves';
import { RiverForecastLine } from './RiverForecastLine';
import { TideGaugeLine } from './TideGaugeLine';
import { boThreatLine } from '@/modules/navigation/bolivia';
import { tideExtremes, tideLevelAt, tideName } from '@/modules/navigation/tides';
import { LAYER_KEYS } from './layerKeys';
import { OzonePanel } from './OzonePanel';
import { etaLevel, fetchTsunami, liveTsunami, tsunamiMaxLevel, type TsunamiBulletin } from './tsunami';
import { tsunamiPlaceName } from '@/core/notifications/format';
import { currentDays, fetchOzoneMap, fetchOzonePoint, localDay, offlineMap, type OzoneCache } from './ozone';
import { cyanoMapAlerts, cyanoPoints, useCyano } from '@/modules/navigation/cyano';
import { fecalMapPoints, fecalPoints, useFecal } from '@/modules/navigation/fecal';
import { DISEASES, useVectors, vectorMapPoints } from '@/modules/navigation/vectors';
import { clampView, fitBounds, fromMercator, homeBounds, tileBBox, tilesFor, tileZoom, toMercator, viewBBox, zoomAt, type Size, type View } from './projection';
import { Notice } from '@/ui/Notice';
import {
  alertCovers,
  fetchHazards,
  fetchOfficialAlerts,
  liveAlerts,
  volcanoAlertAt,
  fetchLightning,
  fetchRainMap,
  fetchSinarame,
  radarTouchesView,
  fetchQuakes,
  fetchRadarFrames,
  fetchZoneWeather,
  FIRE_LAYER,
  fireDays,
  FRAME_COUNT,
  gibsUrl,
  isoMinute,
  latestSatellite,
  RADAR_MAX_ZOOM,
  radarCoverageUrl,
  radarTileUrl,
  readMapCache,
  satelliteUrl,
  type SatelliteSource,
  writeMapCache,
  type Hazard,
  type LightningBatch,
  type OfficialAlert,
  type VolcanoAlert,
  type RainMap,
  type SinarameData,
  type SinarameRadar,
  type Quake,
  type RadarFrames,
  type ZoneWeather,
} from './sources';

/** Las capas con datos de internet se renuevan si tienen más de esto. */
const STALE_MS = 10 * 60_000;
/** Se piden las imágenes de satélite cuando la vista deja de moverse. */
const SETTLE_MS = 500;
/** Teselas de radar por cuadro (si hacen falta más, se usa un zoom menor). */
const RADAR_TILES_MAX = 16;
const PRELOAD_PARALLEL = 4;
/** Cada cuánto se piden los rayos (el satélite saca un archivo cada 20 s). */
const LIGHTNING_MS = 20_000;
/** La lluvia estimada sale cada 10 minutos. */
const RAIN_MAP_MS = 5 * 60_000;
const VALUES: WeatherMapValue[] = ['temp', 'rain', 'wind'];
type SourceKey = 'satellite' | 'radar' | 'zoneWeather' | 'earthquakes' | 'tsunami' | 'hazards' | 'lightning' | 'satRain' | 'sinarame' | 'official' | 'ozone';

/** El pronóstico de ozono cambia dos veces por día: más seguido no vale la pena preguntar. */
const OZONE_STALE_MS = 2 * 3_600_000;

/** Las capas que arma el servidor propio: sin servidor, no hay. */
const SERVER_LAYERS: (keyof WeatherMapLayers)[] = ['lightning', 'satRain', 'official', 'bio', 'ozone'];

export function WeatherMapPage() {
  const { t, i18n } = useTranslation();
  const layers = useSettings((s) => s.settings.weatherMapLayers);
  const quickRef = useSettings((s) => s.settings.weatherMapQuickRef);
  const speed = useSettings((s) => s.settings.weatherMapSpeed);
  const zoneValue = useSettings((s) => s.settings.weatherMapValue);
  const theme = useSettings((s) => s.settings.theme);
  const ozoneMode = useSettings((s) => s.settings.weatherMapOzone);
  const fireHighOnly = useSettings((s) => s.settings.fireHighOnly);
  const bioLayers = useSettings((s) => s.settings.bioLayers);
  const base = useSettings((s) => s.settings.weatherUrl);
  const serverUrl = useSettings((s) => s.settings.serverUrl);
  const system = useSettings((s) => s.settings.units);
  const update = useSettings((s) => s.update);
  // El país actual de Ajustes (no el de donde estás parado): es el que el mapa muestra al abrirse y al tocar «volver a la vista inicial».
  const country = useCountry();
  const saver = useBatterySaver();
  const u = useUnits(system, i18n.language);
  const waypointMap = useWaypoints((s) => s.waypoints);

  const [geo, setGeo] = useState<GeoData | null>(null);
  const [world, setWorld] = useState<WorldBorders | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  /** Vista con la que se piden las imágenes (la última quieta). */
  const [request, setRequest] = useState<{ view: View; size: Size } | null>(null);
  const [selected, setSelected] = useState<MapFeature | null>(null);
  const [version, setVersion] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [now, setNow] = useState(() => Date.now());
  const fires = useFires(layers.fires, serverUrl, online);
  // Con servidor, los focos salen de FIRMS (con confianza); sin servidor, o si no hay forma de bajarlos, la imagen de la NASA como antes.
  const gibsFires = layers.fires && (!serverUrl?.trim() || (fires.failed && !fires.data));
  const firesShown = useMemo(() => (layers.fires && fires.data ? (fireHighOnly ? onlyHigh(fires.data.cells) : fires.data.cells) : null), [layers.fires, fires.data, fireHighOnly]);
  const nav = useNavLayers({ rivers: layers.rivers, tides: layers.tides, waves: layers.waves && sourceEnabled('open-meteo') }, serverUrl, online, base);
  // Alertas biológicas: solo con su capa (no con Ríos ni Mareas), cada subcapa por separado. Cianobacterias: los puntos amarillos, naranjas o
  // rojos con el dato al día. Bacterias fecales en playas: aptas y no aptas con el dato al día (y la bandera de Montevideo sin vencer).
  const showBio = layers.bio;
  const showCyano = showBio && bioLayers.cyano;
  const showFecal = showBio && bioLayers.fecal;
  // Enfermedades por mosquitos (InfoDengue): municipios con dengue, chikungunya o zika en nivel 2 a 4, con la semana vigente.
  const showVector = showBio && bioLayers.vector;
  const cyano = useCyano(showCyano && online);
  const fecal = useFecal(showFecal && online);
  const vectors = useVectors(showVector && online);
  const bioPoints = useMemo(() => (showCyano ? cyanoMapAlerts(cyanoPoints(cyano.data), now) : null), [showCyano, cyano.data, now]);
  const fecalShown = useMemo(() => (showFecal ? fecalMapPoints(fecalPoints(fecal.data), now) : null), [showFecal, fecal.data, now]);
  const vectorShown = useMemo(() => (showVector ? vectorMapPoints(vectors.data, now) : null), [showVector, vectors.data, now]);
  const bioCount = (bioPoints?.length ?? 0) + (fecalShown?.length ?? 0) + (vectorShown?.length ?? 0);

  const [quakes, setQuakes] = useState<{ fetchedAt: string; items: Quake[] } | null>(null);
  const [hazards, setHazards] = useState<{ fetchedAt: string; items: Hazard[] } | null>(null);
  // Boletín de tsunami del PTWC: va con la capa de sismos y sale del servidor propio (sin servidor no hay).
  const [tsunami, setTsunami] = useState<{ fetchedAt: string; items: TsunamiBulletin[] } | null>(null);
  const showTsunami = layers.earthquakes && !!serverUrl;
  const [official, setOfficial] = useState<{ fetchedAt: string; items: OfficialAlert[]; volcanoes?: VolcanoAlert[] } | null>(null);
  const showOfficial = layers.official && !!serverUrl;
  const [zones, setZones] = useState<{ fetchedAt: string; items: ZoneWeather[] } | null>(null);
  const [satTimes, setSatTimes] = useState<Date[] | null>(null);
  /** De dónde sale la imagen de satélite (NASA, o NOAA de respaldo) y si las dos están atrasadas (más de 2 horas: no se muestra nada). */
  const [satSource, setSatSource] = useState<SatelliteSource>('gibs');
  const [satStale, setSatStale] = useState(false);
  const [radar, setRadar] = useState<RadarFrames | null>(null);
  const [errors, setErrors] = useState<Set<SourceKey>>(new Set());
  const [loading, setLoading] = useState(false);
  const [frame, setFrame] = useState(FRAME_COUNT - 1);
  const [playing, setPlaying] = useState(false);
  const [here, setHere] = useState<{ lon: number; lat: number } | null>(null);
  const [lightning, setLightning] = useState<LightningBatch | null>(null);
  const showLightning = layers.lightning && !!serverUrl;
  const [rainMap, setRainMap] = useState<RainMap | null>(null);
  const showSatRain = layers.satRain && !!serverUrl;
  // Ozono y UV (CAMS): lo guardado se ve sin conexión; `ozoneRef` evita volver a bajar las imágenes de la misma corrida.
  const [ozone, setOzone] = useState<OzoneCache | null>(null);
  const ozoneRef = useRef<OzoneCache | null>(null);
  ozoneRef.current = ozone;
  const [ozoneDayIdx, setOzoneDayIdx] = useState(0);
  const showOzone = layers.ozone && !!serverUrl;
  // Radares argentinos (SINARAME): primero la lista de radares con su ubicación; después las imágenes de los que tocan lo que se ve.
  // Es la misma capa «Radar de lluvia»: con servidor propio suma los radares argentinos (más precisos donde hay) a los de RainViewer.
  const showSinarame = layers.radar && !!serverUrl;
  const [sinaSites, setSinaSites] = useState<SinarameRadar[] | null>(null);
  const [sinarame, setSinarame] = useState<SinarameData | null>(null);

  useEffect(() => {
    void loadGeoData().then(setGeo);
    // El contorno del resto del mundo llega aparte y después: el mapa ya se ve sin él.
    void loadWorldBorders().then(setWorld).catch(() => undefined);
    void readMapCache().then((cache) => {
      if (cache.quakes) setQuakes(cache.quakes);
      if (cache.tsunami) setTsunami(cache.tsunami);
      if (cache.hazards) setHazards(cache.hazards);
      if (cache.official) setOfficial(cache.official);
      if (cache.zones) setZones(cache.zones);
      if (cache.ozone) setOzone(cache.ozone);
    });
    const onLine = () => setOnline(navigator.onLine);
    window.addEventListener('online', onLine);
    window.addEventListener('offline', onLine);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.removeEventListener('online', onLine);
      window.removeEventListener('offline', onLine);
      clearInterval(timer);
    };
  }, []);

  const handleView = useCallback((v: View, s: Size) => {
    // No se puede arrastrar más allá de donde hay mapa.
    setView(clampView(v, s));
    setSize(s);
  }, []);

  useEffect(() => {
    if (!view || !size) return;
    const timer = setTimeout(() => setRequest({ view, size }), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [view, size]);

  const fail = (key: SourceKey, failed: boolean) =>
    setErrors((prev) => {
      const next = new Set(prev);
      if (failed) next.add(key);
      else next.delete(key);
      return next;
    });

  /** Descarga lo que está prendido; con `force`, aunque lo guardado sea reciente. */
  const refresh = useCallback(
    async (force: boolean) => {
      if (!navigator.onLine || !geo) return;
      const stale = (at: string | undefined) => force || !at || Date.now() - Date.parse(at) > STALE_MS;
      setLoading(true);
      const jobs: Promise<unknown>[] = [];
      if (layers.earthquakes && stale(quakes?.fetchedAt)) {
        jobs.push(
          fetchQuakes().then(
            async (items) => {
              const entry = { fetchedAt: new Date().toISOString(), items };
              setQuakes(entry);
              fail('earthquakes', false);
              await writeMapCache({ quakes: entry });
            },
            () => fail('earthquakes', true),
          ),
        );
      }
      // El boletín de tsunami cambia cada hora o menos mientras hay amenaza: se pide cada vez que se renueva el mapa.
      if (showTsunami) {
        jobs.push(
          fetchTsunami(serverUrl).then(
            async (items) => {
              const entry = { fetchedAt: new Date().toISOString(), items };
              setTsunami(entry);
              fail('tsunami', false);
              await writeMapCache({ tsunami: entry });
            },
            () => fail('tsunami', true),
          ),
        );
      }
      if (layers.regionWeather && stale(zones?.fetchedAt)) {
        jobs.push(
          fetchZoneWeather(base, geo.capitals).then(
            async (items) => {
              const entry = { fetchedAt: new Date().toISOString(), items };
              setZones(entry);
              fail('zoneWeather', false);
              await writeMapCache({ zones: entry });
            },
            () => fail('zoneWeather', true),
          ),
        );
      }
      if (layers.satellite) {
        jobs.push(
          latestSatellite(new Date(), saver ? 1 : FRAME_COUNT).then(
            (sat) => {
              if (sat === 'stale') {
                // Ninguna fuente tiene algo de las últimas 2 horas: no se muestra una imagen vieja (se confunde con el estado actual).
                setSatTimes(null);
                setSatStale(true);
                fail('satellite', false);
                return;
              }
              setSatStale(false);
              setSatSource(sat.source);
              setSatTimes(sat.times);
              fail('satellite', false);
            },
            () => fail('satellite', true),
          ),
        );
      }
      if (layers.hazards && stale(hazards?.fetchedAt)) {
        jobs.push(
          fetchHazards().then(
            async (items) => {
              const entry = { fetchedAt: new Date().toISOString(), items };
              setHazards(entry);
              fail('hazards', false);
              await writeMapCache({ hazards: entry });
            },
            () => fail('hazards', true),
          ),
        );
      }
      // Alertas oficiales (SMN, DMC, INUMET): las junta el servidor propio; quedan guardadas para verlas sin conexión.
      if (showOfficial && stale(official?.fetchedAt)) {
        jobs.push(
          fetchOfficialAlerts(serverUrl).then(
            async ({ items, volcanoes }) => {
              const entry = { fetchedAt: new Date().toISOString(), items, volcanoes };
              setOfficial(entry);
              fail('official', false);
              await writeMapCache({ official: entry });
            },
            () => fail('official', true),
          ),
        );
      }
      if (layers.radar) {
        jobs.push(
          fetchRadarFrames().then(
            (frames) => {
              setRadar(saver ? { ...frames, frames: frames.frames.slice(-1) } : frames);
              fail('radar', false);
            },
            () => fail('radar', true),
          ),
        );
      }
      await Promise.all(jobs);
      setLoading(false);
      setFrame(FRAME_COUNT - 1);
    },
    // Las marcas de tiempo se leen en el momento; no deben reiniciar la descarga.
    [geo, layers, base, saver, showOfficial, showTsunami, serverUrl, official?.fetchedAt],
  );

  // Al abrir, al prender una capa y cada 10 minutos.
  useEffect(() => {
    void refresh(false);
    const timer = setInterval(() => void refresh(false), STALE_MS);
    return () => clearInterval(timer);
  }, [refresh, online]);

  // Rayos: cada minuto la tanda nueva reemplaza a la anterior (los viejos se borran).
  useEffect(() => {
    if (!showLightning || !online) return;
    let cancelled = false;
    const load = () =>
      // Solo con el mapa a la vista: en segundo plano no se pide nada.
      document.visibilityState === 'visible' &&
      fetchLightning(serverUrl).then(
        (batch) => {
          if (cancelled) return;
          setLightning(batch);
          fail('lightning', false);
        },
        () => !cancelled && fail('lightning', true),
      );
    void load();
    const timer = setInterval(() => void load(), LIGHTNING_MS);
    // Al volver a la app, se piden enseguida.
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [showLightning, online, serverUrl]);

  // Lluvia estimada: la imagen de la región la arma el servidor cada 10 minutos (solo mientras alguien la mira).
  useEffect(() => {
    if (!showSatRain || !online) return;
    let cancelled = false;
    const load = () =>
      document.visibilityState === 'visible' &&
      fetchRainMap(serverUrl).then(
        async (map) => {
          if (cancelled) return;
          if (map.image) await preload(map.image);
          if (cancelled) return;
          setRainMap(map);
          setVersion((v) => v + 1);
          fail('satRain', false);
        },
        () => !cancelled && fail('satRain', true),
      );
    void load();
    // Recién despertado, el servidor tarda un poco en tener la primera imagen.
    const first = setTimeout(() => void load(), 45_000);
    const timer = setInterval(() => void load(), RAIN_MAP_MS);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [showSatRain, online, serverUrl]);

  // Ozono y UV: el servidor baja una corrida nueva de CAMS dos veces por día. Se guardan las imágenes de todos los días y los números
  // de tu ubicación, para verlos sin conexión. La ubicación se redondea (~10 km) para no pedir de nuevo con cada paso.
  const hereLat = here ? Math.round(here.lat * 10) / 10 : null;
  const hereLon = here ? Math.round(here.lon * 10) / 10 : null;
  useEffect(() => {
    if (!showOzone || !online) return;
    let cancelled = false;
    void (async () => {
      try {
        const cached = ozoneRef.current;
        let entry = cached;
        if (!cached || Date.now() - Date.parse(cached.fetchedAt) > OZONE_STALE_MS) {
          const map = await fetchOzoneMap(serverUrl);
          if (cancelled) return;
          if (!map) {
            fail('ozone', false);
            return;
          }
          const sameRun = cached?.map.run === map.run;
          entry = { fetchedAt: new Date().toISOString(), map: sameRun ? cached.map : await offlineMap(map), point: cached?.point };
        }
        if (entry && hereLat !== null && hereLon !== null) {
          const p = entry.point;
          if (!p || p.run !== entry.map.run || Math.abs(p.lat - hereLat) > 0.05 || Math.abs(p.lon - hereLon) > 0.05) {
            entry = { ...entry, point: (await fetchOzonePoint(serverUrl, hereLat, hereLon)) ?? undefined };
          }
        }
        if (cancelled || !entry || entry === cached) return;
        setOzone(entry);
        fail('ozone', false);
        await writeMapCache({ ozone: entry });
      } catch {
        if (!cancelled) fail('ozone', true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showOzone, online, serverUrl, hereLat, hereLon]);

  const ozoneDays = showOzone && ozone ? currentDays(ozone.map.days, localDay(new Date(now))) : [];
  const ozoneDay = ozoneDays[Math.min(ozoneDayIdx, ozoneDays.length - 1)];
  const ozoneUrl = ozoneDay ? (ozoneMode === 'ozone' ? ozoneDay.ozone : ozoneDay.uv) : null;
  useEffect(() => {
    if (!ozoneUrl) return;
    let cancelled = false;
    void preload(ozoneUrl).then(() => !cancelled && setVersion((v) => v + 1));
    return () => {
      cancelled = true;
    };
  }, [ozoneUrl]);

  // Radares argentinos: la lista de radares (sin imágenes), una sola vez.
  useEffect(() => {
    if (!showSinarame || !online || sinaSites) return;
    let cancelled = false;
    fetchSinarame(serverUrl, []).then(
      (d) => !cancelled && (setSinaSites(d.radars), setSinarame((cur) => cur ?? { attribution: d.attribution, rangeKm: d.rangeKm, radars: [] })),
      () => !cancelled && fail('sinarame', true),
    );
    return () => {
      cancelled = true;
    };
  }, [showSinarame, online, serverUrl, sinaSites]);

  // Los radares cuyo cuadrado toca lo que se ve (en el país entero son casi todos; al acercar, pocos).
  const sinaIds = useMemo(() => {
    if (!sinaSites || !request) return '';
    const a = fromMercator(viewBBox(request.view, request.size).minX, viewBBox(request.view, request.size).minY);
    const b = fromMercator(viewBBox(request.view, request.size).maxX, viewBBox(request.view, request.size).maxY);
    const view = { west: a.lon, east: b.lon, south: a.lat, north: b.lat };
    return sinaSites.filter((r) => radarTouchesView(r.bounds, view)).map((r) => r.id).join(',');
  }, [sinaSites, request]);

  // Las imágenes de esos radares: el servidor las baja siempre, cada 10 minutos, así que normalmente ya están; si recién arrancó y todavía no las tiene, se vuelve a pedir
  // enseguida y después cada 5 minutos (sale una imagen nueva cada 10).
  useEffect(() => {
    if (!showSinarame || !online || !sinaIds) return;
    let cancelled = false;
    const load = () =>
      document.visibilityState === 'visible' &&
      fetchSinarame(serverUrl, sinaIds.split(',')).then(
        async (d) => {
          if (cancelled) return;
          // Las imágenes del cuadro más nuevo primero, así se ve algo enseguida.
          for (const r of d.radars) for (const f of [...r.frames].reverse().slice(0, 1)) await preload(f.url);
          if (cancelled) return;
          setSinarame(d);
          setVersion((v) => v + 1);
          fail('sinarame', false);
        },
        () => !cancelled && fail('sinarame', true),
      );
    void load();
    const early = [20_000, 60_000].map((ms) => setTimeout(() => void load(), ms));
    const timer = setInterval(() => void load(), 5 * 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      early.forEach(clearTimeout);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [showSinarame, online, serverUrl, sinaIds]);

  // Mi ubicación, una sola lectura (el GPS gasta batería): para mis puntos y para los anillos de los rayos.
  // Mi ubicación, siempre que el permiso ya esté dado; con waypoints o rayos (los pidió el usuario), se pide si hace falta.
  const askHere = layers.waypoints || showLightning;
  useEffect(() => {
    let cancelled = false;
    const locate = () =>
      currentPosition().then(
        (fix) => !cancelled && setHere({ lon: fix.lon, lat: fix.lat }),
        () => undefined,
      );
    if (askHere) void locate();
    else
      void navigator.permissions
        ?.query({ name: 'geolocation' })
        .then((p) => p.state === 'granted' && locate())
        .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [askHere]);

  // El radar es de baja resolución: con pocas teselas por cuadro entra la animación entera en memoria.
  const radarTiles = useMemo(() => {
    if (!request) return [];
    for (let z = tileZoom(request.view, RADAR_MAX_ZOOM); ; z--) {
      const tiles = tilesFor(request.view, request.size, z);
      if (z === 0 || tiles.length <= RADAR_TILES_MAX) return tiles;
    }
  }, [request]);
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  // Alcance de los radares en naranja, para saber si donde no hay color no llueve o no hay radar: el borde de la cobertura de RainViewer
  // (teselas) y, con servidor propio, los círculos de los radares argentinos (los dibuja MapCanvas).
  const [coverage, setCoverage] = useState<Overlay[]>([]);
  useEffect(() => {
    if (!layers.radar || !radar || !online) {
      setCoverage([]);
      return;
    }
    let cancelled = false;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--scale-5').trim();
    void Promise.all(
      radarTiles.map(async (tile) => {
        const url = await coverageOutline(radarCoverageUrl(radar.host, tile.z, tile.x, tile.y), color).catch(() => null);
        return url && (await preload(url)) ? { url, bbox: tileBBox(tile.x, tile.y, tile.z), opacity: 0.9 } : null;
      }),
    ).then((list) => !cancelled && setCoverage(list.filter((o) => o !== null)));
    return () => {
      cancelled = true;
    };
  }, [layers.radar, radar, radarTiles, online, theme]);
  const radarRanges = useMemo(
    () => (layers.radar && sinaSites ? sinaSites.map((r) => ({ lon: r.lon, lat: r.lat, km: sinarame?.rangeKm ?? 240 })) : null),
    [layers.radar, sinaSites, sinarame?.rangeKm],
  );
  const sinaRadars = useMemo(() => (showSinarame && sinarame ? sinarame.radars.filter((r) => r.frames.length > 0) : []), [showSinarame, sinarame]);
  const sinaLen = sinaRadars.reduce((n, r) => Math.max(n, r.frames.length), 0);
  const frameCount = Math.max(satTimes?.length ?? 1, radar?.frames.length ?? 1, sinaLen || 1);
  const idxAt = (i: number, len: number) => Math.round((Math.min(i, frameCount - 1) * (len - 1)) / Math.max(1, frameCount - 1));
  const idx = (len: number) => idxAt(frame, len);

  /** Satélite y radar de un cuadro de la animación. */
  const frameOverlays = (i: number): Overlay[] => {
    if (!request) return [];
    const out: Overlay[] = [];
    if (layers.satellite && satTimes?.length) {
      const time = isoMinute(satTimes[idxAt(i, satTimes.length)]!);
      out.push({ url: satelliteUrl(satSource, time, request.view, request.size, ratio), bbox: viewBBox(request.view, request.size), opacity: 0.75 });
    }
    if (layers.radar && radar?.frames.length) {
      const f = radar.frames[idxAt(i, radar.frames.length)]!;
      for (const tile of radarTiles) out.push({ url: radarTileUrl(radar.host, f.path, tile.z, tile.x, tile.y), bbox: tileBBox(tile.x, tile.y, tile.z), opacity: 0.85 });
    }
    // Radares argentinos: de cada uno, la imagen que corresponde a este cuadro (los radares pueden tener distinta cantidad: se reparten parejo).
    for (const r of sinaRadars) {
      const f = r.frames[idxAt(i, r.frames.length)]!;
      const sw = toMercator(r.bounds.west, r.bounds.south);
      const ne = toMercator(r.bounds.east, r.bounds.north);
      out.push({ url: f.url, bbox: { minX: sw.x, minY: sw.y, maxX: ne.x, maxY: ne.y }, opacity: 0.7 });
    }
    return out;
  };
  const frameSettled = (i: number) => frameOverlays(i).every((o) => imageSettled(o.url));
  // `version` cambia con cada imagen que llega: se recalcula cuántos cuadros están listos.
  const settledFrames = Array.from({ length: frameCount }, (_, i) => frameSettled(i));
  const settledCount = settledFrames.filter(Boolean).length;
  const settledRef = useRef(settledFrames);
  settledRef.current = settledFrames;

  // Imágenes de toda la animación para la vista quieta, de a varias, del cuadro más nuevo al más viejo.
  useEffect(() => {
    if (!request || !online) return;
    let cancelled = false;
    const urls: string[] = [];
    for (let i = frameCount - 1; i >= 0; i--) for (const o of frameOverlays(i)) if (!urls.includes(o.url)) urls.push(o.url);
    if (gibsFires) for (const day of fireDays()) urls.push(gibsUrl(FIRE_LAYER, day, request.view, request.size, ratio));
    let next = 0;
    const worker = async () => {
      while (!cancelled && next < urls.length) {
        const url = urls[next++]!;
        await preload(url);
        if (!cancelled) setVersion((v) => v + 1);
      }
    };
    for (let k = 0; k < PRELOAD_PARALLEL; k++) void worker();
    return () => {
      cancelled = true;
    };
    // frameOverlays depende de estos mismos datos.
  }, [request, satTimes, satSource, radar, radarTiles, layers.satellite, layers.fires, gibsFires, layers.radar, sinaRadars, online, ratio, frameCount]);

  // Se saltean los cuadros que todavía no bajaron (si no, el radar aparece vacío en esa parte).
  useEffect(() => {
    if (!playing || frameCount < 2) return;
    const timer = setInterval(
      () =>
        setFrame((f) => {
          for (let k = 1; k <= frameCount; k++) {
            const n = (f + k) % frameCount;
            if (settledRef.current[n]) return n;
          }
          return f;
        }),
      frameMs(speed),
    );
    return () => clearInterval(timer);
  }, [playing, frameCount, speed]);

  const overlays: Overlay[] = [...frameOverlays(frame), ...coverage];
  if (showSatRain && rainMap?.image) {
    // Debajo del radar (que donde hay es más preciso) y encima del satélite.
    const sw = toMercator(rainMap.bounds.west, rainMap.bounds.south);
    const ne = toMercator(rainMap.bounds.east, rainMap.bounds.north);
    const at = layers.satellite && satTimes?.length ? 1 : 0;
    overlays.splice(at, 0, { url: rainMap.image, bbox: { minX: sw.x, minY: sw.y, maxX: ne.x, maxY: ne.y }, opacity: 0.85 });
  }
  if (ozoneUrl && ozone) {
    // Encima del satélite y debajo de la lluvia y del radar: es un campo continuo que tapa todo.
    const sw = toMercator(ozone.map.bounds.west, ozone.map.bounds.south);
    const ne = toMercator(ozone.map.bounds.east, ozone.map.bounds.north);
    const at = layers.satellite && satTimes?.length ? 1 : 0;
    overlays.splice(at, 0, { url: ozoneUrl, bbox: { minX: sw.x, minY: sw.y, maxX: ne.x, maxY: ne.y }, opacity: 0.75 });
  }
  if (request && gibsFires) {
    const bbox = viewBBox(request.view, request.size);
    for (const day of fireDays()) overlays.push({ url: gibsUrl(FIRE_LAYER, day, request.view, request.size, ratio), bbox, opacity: 1, fire: true });
  }

  const activeAlerts = useMemo(() => liveAlerts(official?.items ?? [], now), [official, now]);
  const activeTsunami = useMemo(() => (showTsunami ? liveTsunami(tsunami?.items, now) : []), [showTsunami, tsunami, now]);
  const waypoints = useMemo(
    () => (layers.waypoints ? [...waypointMap.values()].map((w) => ({ id: w.id, name: w.name, lon: w.lon, lat: w.lat })) : null),
    [layers.waypoints, waypointMap],
  );

  const timeFmt = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const setLayer = (key: keyof WeatherMapLayers, on: boolean) => void update({ weatherMapLayers: { ...layers, [key]: on } });
  const zoom = (factor: number) => view && size && setView(clampView(zoomAt(view, size, factor), size));
  const animated = !saver && frameCount > 1 && (layers.satellite || layers.radar || sinaLen > 1);
  /** Hora de la imagen de radar argentino que se está viendo (la más nueva entre los radares de este cuadro). */
  const sinaTime = sinaRadars.reduce<Date | undefined>((t, r) => {
    const at = r.frames[idx(r.frames.length)]?.at;
    return at && (!t || at > t) ? at : t;
  }, undefined);
  const satTime = satTimes?.[idx(satTimes.length)];
  const radarTime = radar?.frames[idx(radar.frames.length)]?.time;
  const satRainTime = showSatRain && rainMap?.at ? new Date(rainMap.at) : undefined;
  // Hora de la última pasada de los satélites de focos de calor (la detección más reciente).
  const firesTime = layers.fires && !gibsFires && fires.data?.newestAt ? new Date(fires.data.newestAt) : undefined;

  return (
    <div className="stack">
      <div className="page-head">
        <Link className="icon-btn" to="/weather" aria-label={t('common.back')}>
          <ArrowLeft size={22} />
        </Link>
        <h1 className="page-title" style={{ flex: 1 }}>{t('weatherMap.title')}</h1>
        <button className="btn" type="button" onClick={() => void refresh(true)} disabled={!online || loading} aria-label={t('weather.refresh')}>
          <RefreshCw size={18} />
        </button>
      </div>
      <OfficialWeatherNotice dismissible />

      {!online && <p className="hint" role="status">{t('weatherMap.offline')}</p>}
      {layers.satellite && satStale && (
        <p className="hint" role="status" data-testid="satellite-stale">
          {t('weatherMap.satelliteStale')}
        </p>
      )}
      {errors.size > 0 && (
        <p className="hint" role="status" data-testid="map-errors">
          {t('weatherMap.failed', { sources: [...errors].map((k) => t(`weatherMap.source.${k}`)).join(', ') })}
        </p>
      )}

      {activeTsunami.map((b) => (
        <TsunamiBanner
          key={b.eventId}
          bulletin={b}
          onShow={() => {
            setSelected({ kind: 'tsunami', item: b });
            if (size && b.lat !== undefined && b.lon !== undefined) setView(clampView(fitBounds({ west: b.lon - 12, east: b.lon + 12, south: b.lat - 9, north: b.lat + 9 }, size), size));
          }}
        />
      ))}

      <FullscreenStage
        className="wmap"
        fullOnly={
          <>
          {/* La ficha de lo que se toca también se ve en pantalla completa (y se cierra ahí), como el cartel de las ecorregiones del mapa offline. */}
          {selected && (
            <FeatureCard floating feature={selected} u={u} now={now} volcanoAlerts={showOfficial ? official?.volcanoes : undefined} firesFetchedAt={fires.data?.fetchedAt} onClose={() => setSelected(null)} />
          )}
          <FsMapTools
            layers={layers}
            effective={{ ...layers, lightning: showLightning, satRain: showSatRain, official: showOfficial, waves: layers.waves && sourceEnabled('open-meteo'), bio: bioCount > 0 }}
            keys={LAYER_KEYS.filter((k) => k !== 'waves' || sourceEnabled('open-meteo'))}
            noServer={(key) => SERVER_LAYERS.includes(key) && !serverUrl}
            setLayer={setLayer}
            zoneValue={zoneValue}
            values={VALUES}
            setZoneValue={(v) => void update({ weatherMapValue: v })}
            quickRef={quickRef}
            setQuickRef={(on) => void update({ weatherMapQuickRef: on })}
            options={{ zoneValue, windUnit: u.windUnit, firmsFires: layers.fires && !gibsFires, satNoaa: satSource === 'noaa', ozoneMode, bioKinds: { cyano: (bioPoints?.length ?? 0) > 0, fecal: (fecalShown?.length ?? 0) > 0, vector: (vectorShown?.length ?? 0) > 0 } }}
          />
          </>
        }
        overlay={<MapTimes sat={layers.satellite ? satTime : undefined} satNoaa={satSource === 'noaa'} stale={layers.satellite && satStale} rain={satRainTime} radar={layers.radar ? (showSinarame && sinaTime ? sinaTime : radarTime) : undefined} fires={firesTime} fmt={timeFmt} />}
      >
        {geo ? (
          <MapCanvas
            geo={geo}
            world={world}
            view={view}
            onView={handleView}
            overlays={overlays}
            radarRanges={radarRanges}
            zones={layers.regionWeather ? (zones?.items ?? null) : null}
            zoneValue={zoneValue}
            quakes={layers.earthquakes ? (quakes?.items ?? null) : null}
            tsunami={activeTsunami.length ? activeTsunami : null}
            hazards={layers.hazards ? (hazards?.items ?? null) : null}
            official={showOfficial ? activeAlerts : null}
            volcanoes={layers.volcanoes ? geo.volcanoes : null}
            showRivers={layers.rivers}
            riverPoints={nav.riverPoints}
            tidePoints={nav.tidePoints}
            cyanoPoints={bioPoints}
            fecalPoints={fecalShown}
            vectorPoints={vectorShown}
            waves={nav.waves?.spots ?? null}
            fires={firesShown}
            fireInfo={fires.data?.inpe}
            volcanoAlerts={showOfficial ? (official?.volcanoes ?? null) : null}
            waypoints={waypoints}
            here={here}
            lightning={showLightning ? (lightning?.flashes ?? null) : null}
            rings={layers.rings}
            animate={!saver}
            selected={selected}
            onSelect={setSelected}
            version={version}
            format={{ temp: u.temp, wind: u.windValue, rain: u.rain }}
            now={now}
          />
        ) : (
          <p className="hint">{t('weatherMap.loading')}</p>
        )}
        <div className="wmap-zoom">
          <button className="icon-btn" type="button" onClick={() => zoom(1.5)} aria-label={t('weatherMap.zoomIn')}>
            <Plus size={20} />
          </button>
          <button className="icon-btn" type="button" onClick={() => zoom(1 / 1.5)} aria-label={t('weatherMap.zoomOut')}>
            <Minus size={20} />
          </button>
          <button className="icon-btn" type="button" onClick={() => size && setView(fitBounds(homeBounds(country), size))} aria-label={t('weatherMap.reset')}>
            <Scan size={20} />
          </button>
          {here && (
            <button
              className="icon-btn"
              type="button"
              onClick={() => size && setView(fitBounds({ west: here.lon - 2, east: here.lon + 2, south: here.lat - 1.6, north: here.lat + 1.6 }, size))}
              aria-label={t('weatherMap.goHere')}
            >
              <Locate size={20} />
            </button>
          )}
        </div>
        {/* Dentro del mapa: también se usa en pantalla completa. */}
        {animated && (
          <div className="wmap-timeline">
            <button className="icon-btn" type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? t('weatherMap.pause') : t('weatherMap.play')}>
              {playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button
              className="wmap-speed"
              type="button"
              onClick={() => void update({ weatherMapSpeed: nextSpeed(speed) })}
              aria-label={t('weatherMap.speed', { speed: speedLabel(speed, i18n.language) })}
              title={t('weatherMap.speedHint')}
              data-testid="wmap-speed"
            >
              {speedLabel(speed, i18n.language)}
            </button>
            <input
              type="range"
              min={0}
              max={frameCount - 1}
              value={Math.min(frame, frameCount - 1)}
              onChange={(e) => {
                setPlaying(false);
                setFrame(Number(e.target.value));
              }}
              aria-label={t('weatherMap.timeline')}
            />
            {online && settledCount < frameCount && (
              <span className="wmap-progress" role="status" data-testid="frames-progress">
                {t('weatherMap.loadingFrames', { done: settledCount, total: frameCount })}
              </span>
            )}
          </div>
        )}
      </FullscreenStage>

      <MapTimes sat={layers.satellite ? satTime : undefined} satNoaa={satSource === 'noaa'} stale={layers.satellite && satStale} rain={satRainTime} radar={layers.radar ? (showSinarame && sinaTime ? sinaTime : radarTime) : undefined} fires={firesTime} fmt={timeFmt} />

      {selected && <FeatureCard feature={selected} u={u} now={now} volcanoAlerts={showOfficial ? official?.volcanoes : undefined} firesFetchedAt={fires.data?.fetchedAt} onClose={() => setSelected(null)} />}
      {showOfficial && official && <AlertsHere alerts={activeAlerts} here={here} waypoints={waypointMap} onSelect={(a) => setSelected({ kind: 'official', item: a })} />}

      <section className="card stack" aria-labelledby="wmap-layers">
        <h2 id="wmap-layers" className="section-title" style={{ margin: 0 }}>{t('weatherMap.layers')}</h2>
        <div className="chips" role="group" aria-label={t('weatherMap.layers')}>
          {LAYER_KEYS.filter((k) => k !== 'waves' || sourceEnabled('open-meteo')).map((key) => {
            // Los rayos los junta el servidor propio: sin servidor, no hay.
            const noServer = SERVER_LAYERS.includes(key) && !serverUrl;
            return (
              <button
                key={key}
                type="button"
                className="chip"
                aria-pressed={layers[key] && !noServer}
                disabled={noServer}
                title={noServer ? t('weatherMap.needsServer') : undefined}
                onClick={() => setLayer(key, !layers[key])}
              >
                {t(`weatherMap.layer.${key}`)}
              </button>
            );
          })}
        </div>
        {layers.fires && !gibsFires && (
          <div className="chips" role="group" aria-label={t('weatherMap.fireFilter')}>
            <button type="button" className="chip" aria-pressed={fireHighOnly} onClick={() => void update({ fireHighOnly: !fireHighOnly })} data-testid="fire-high-only">
              {t('weatherMap.fireHighOnly')}
            </button>
          </div>
        )}
        {layers.bio && serverUrl && (
          <div className="chips" role="group" aria-label={t('weatherMap.bioLayers')}>
            {(['cyano', 'fecal', 'vector'] as const).map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={bioLayers[k]} onClick={() => void update({ bioLayers: { ...bioLayers, [k]: !bioLayers[k] } })} data-testid={`bio-${k}`}>
                {t(`weatherMap.bioLayer.${k}`)}
              </button>
            ))}
          </div>
        )}
        {showOzone && (
          <OzonePanel
            data={ozone}
            days={ozoneDays}
            dayIdx={Math.min(ozoneDayIdx, Math.max(0, ozoneDays.length - 1))}
            setDayIdx={setOzoneDayIdx}
            mode={ozoneMode}
            setMode={(m) => void update({ weatherMapOzone: m })}
            online={online}
          />
        )}
        {layers.regionWeather && (
          <div className="chips" role="group" aria-label={t('weatherMap.zoneValue')}>
            {VALUES.map((v) => (
              <button key={v} type="button" className="chip" aria-pressed={zoneValue === v} onClick={() => void update({ weatherMapValue: v })}>
                {t(`weatherMap.value.${v}`)}
              </button>
            ))}
          </div>
        )}
        <Legend tsunamiCount={activeTsunami.length} bioCount={bioPoints?.length ?? 0} fecalCount={fecalShown?.length ?? 0} vectorCount={vectorShown?.length ?? 0} layers={{ ...layers, lightning: showLightning, satRain: showSatRain, official: showOfficial }} zoneValue={zoneValue} windUnit={u.windUnit} firmsFires={layers.fires && !gibsFires} firesHidden={fires.data?.hidden ?? 0} satNoaa={satSource === 'noaa'} />
        {showSinarame && sinarame?.attribution && (
          <p className="hint" style={{ margin: 0 }} data-testid="sinarame-attribution">
            {t('weatherMap.sinarameCredit', { source: sinarame.attribution })}
          </p>
        )}
        {showSatRain && rainMap?.radar && (
          <p className="hint" style={{ margin: 0 }} data-testid="sat-rain-radar-credit">
            {t('weatherMap.satRainRadarCredit', { source: rainMap.radar.attribution })}
          </p>
        )}
        {showLightning && (
          <p className="hint" style={{ margin: 0 }} data-testid="lightning-status">
            {lightning?.updatedAt
              ? t('weatherMap.lightningStatus', { count: lightning.flashes.length, time: timeFmt.format(new Date(lightning.updatedAt)) })
              : t('weatherMap.lightningWaiting')}
          </p>
        )}
      </section>

      <Notice id="weatherMap.disclaimer">{t('weatherMap.disclaimer')}</Notice>
    </div>
  );
}

function MapTimes({ sat, satNoaa, stale, rain, radar, fires, fmt }: { sat: Date | undefined; satNoaa?: boolean; stale?: boolean; rain?: Date; radar: Date | undefined; fires?: Date; fmt: Intl.DateTimeFormat }) {
  const { t } = useTranslation();
  if (!sat && !radar && !rain && !fires && !stale) return null;
  return (
    <p className="hint wmap-times" data-testid="map-times">
      {[
        sat && t(satNoaa ? 'weatherMap.satelliteNoaaAt' : 'weatherMap.satelliteAt', { time: fmt.format(sat) }),
        stale && t('weatherMap.satelliteStaleShort'),
        rain && t('weatherMap.satRainAt', { time: fmt.format(rain) }),
        radar && t('weatherMap.radarAt', { time: fmt.format(radar) }),
        fires && t('weatherMap.firesAt', { time: fmt.format(fires) }),
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
  );
}

function Legend({ layers, zoneValue, windUnit, firmsFires, firesHidden, satNoaa, tsunamiCount = 0, bioCount = 0, fecalCount = 0, vectorCount = 0 }: { layers: WeatherMapLayers; zoneValue: WeatherMapValue; windUnit: string; firmsFires: boolean; firesHidden: number; satNoaa?: boolean; /** Boletines de tsunami vigentes dibujados: la leyenda sale solo si hay alguno. */ tsunamiCount?: number; /** Puntos de cianobacterias dibujados: la leyenda sale solo si hay alguno. */ bioCount?: number; /** Lo mismo, de bacterias fecales en playas. */ fecalCount?: number; /** Lo mismo, de municipios con enfermedades por mosquitos. */ vectorCount?: number }) {
  const { t } = useTranslation();
  const items: [boolean, string, string][] = [
    [layers.rings, 'rings', t('weatherMap.legend.rings')],
    [layers.official, 'official', t('weatherMap.legend.official')],
    [layers.regionWeather && zoneValue === 'wind', 'wind', t('weatherMap.legend.wind', { unit: windUnit })],
    [layers.satellite, 'satellite', t(satNoaa ? 'weatherMap.legend.satelliteNoaa' : 'weatherMap.legend.satellite')],
    [layers.satRain, 'satRain', t('weatherMap.legend.satRain')],
    [layers.radar, 'radar', t('weatherMap.legend.radar')],
    [layers.lightning, 'lightning', t('weatherMap.legend.lightning')],
    [layers.earthquakes, 'quake', t('weatherMap.legend.earthquakes')],
    [tsunamiCount > 0, 'tsunami', t('weatherMap.legend.tsunami')],
    [layers.hazards, 'hazard', t('weatherMap.legend.hazards')],
    [layers.volcanoes, 'volcano', t('weatherMap.legend.volcanoes')],
    [layers.fires, 'fire', t(firmsFires ? 'weatherMap.legend.firesConfidence' : 'weatherMap.legend.fires') + (firmsFires && firesHidden > 0 ? ` ${t('weatherMap.legend.firesHidden', { count: firesHidden })}` : '')],
    [layers.rivers, 'rivers', t('weatherMap.legend.rivers')],
    [layers.tides, 'tides', t('weatherMap.legend.tides')],
    [layers.waves && sourceEnabled('open-meteo'), 'waves', t('weatherMap.legend.waves')],
    [bioCount > 0, 'bio', t('weatherMap.legend.bio')],
    [fecalCount > 0, 'fecal', t('weatherMap.legend.fecal')],
    [vectorCount > 0, 'vector', t('weatherMap.legend.vector')],
  ];
  const shown = items.filter(([on]) => on);
  if (shown.length === 0) return null;
  return (
    <ul className="wmap-legend">
      {shown.map(([, key, text]) => (
        <li key={key}>
          <span className={`wmap-swatch wmap-swatch-${key}`} aria-hidden /> {text}
        </li>
      ))}
    </ul>
  );
}

function FeatureCard({
  feature,
  u,
  now,
  volcanoAlerts,
  firesFetchedAt,
  onClose,
  floating = false,
}: {
  feature: MapFeature;
  u: ReturnType<typeof useUnits>;
  now: number;
  volcanoAlerts?: VolcanoAlert[];
  /** Cuándo bajó el teléfono los focos de FIRMS (ms), para decir hace cuánto fue la última detección. */
  firesFetchedAt?: number;
  onClose: () => void;
  /** En pantalla completa: ficha sobre el mapa, con su propia cruz para cerrar y desplazable si es larga (las alertas oficiales traen mucho texto). */
  floating?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const n1 = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const n2 = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const when = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  let title = '';
  let lines: string[] = [];
  let link: string | null = null;
  let to: string | null = null;
  switch (feature.kind) {
    case 'quake': {
      const q = feature.item;
      title = t('weatherMap.quakeTitle', { mag: n1.format(q.mag) });
      const hours = Math.round((now - q.time) / 3_600_000);
      lines = [q.place, `${when.format(new Date(q.time))} · ${t('weatherMap.hoursAgo', { count: hours })}`, t('weatherMap.depth', { km: Math.round(q.depthKm) })];
      link = q.url;
      break;
    }
    case 'tsunami': {
      const b = feature.item;
      const lang = i18n.language;
      title = t('weatherMap.tsunami.title', { n: b.number });
      lines = [
        b.magnitude !== undefined ? t('weatherMap.tsunami.quake', { mag: n1.format(b.magnitude), where: tsunamiPlaceName(b.location, lang) }) : tsunamiPlaceName(b.location, lang),
        t('weatherMap.tsunami.issued', { when: when.format(new Date(b.issuedAt)), ago: t('weatherMap.hoursAgo', { count: Math.max(0, Math.round((now - b.issuedAt) / 3_600_000)) }) }),
        ...[...b.threats]
          .sort((a, c) => c.level - a.level)
          .map((x) => t(x.possible ? 'weatherMap.tsunami.possible' : `weatherMap.tsunami.level${x.level}`, { country: tsunamiPlaceName(x.country, lang) })),
        t(tsunamiMaxLevel(b) >= 2 || b.threats.some((x) => x.possible) ? 'weatherMap.tsunami.advice2' : 'weatherMap.tsunami.advice1'),
        t('weatherMap.tsunami.informative'),
      ];
      link = b.url;
      break;
    }
    case 'tsunamiEta': {
      const e = feature.item;
      const b = feature.bulletin;
      const lang = i18n.language;
      const level = etaLevel(b, e);
      title = `${tsunamiPlaceName(e.place, lang)} · ${tsunamiPlaceName(e.region, lang)}`;
      lines = [
        t('weatherMap.tsunami.eta', { when: when.format(new Date(e.at)) }),
        level ? t(`weatherMap.tsunami.level${level}`, { country: tsunamiPlaceName(e.region, lang) }) : '',
        b.magnitude !== undefined ? t('weatherMap.tsunami.quake', { mag: n1.format(b.magnitude), where: tsunamiPlaceName(b.location, lang) }) : '',
        t('weatherMap.tsunami.informative'),
      ].filter(Boolean);
      link = b.url;
      break;
    }
    case 'hazard': {
      const h = feature.item;
      const day = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });
      title = h.name;
      lines = [
        `${t(`weatherMap.hazardType.${h.type}`)} · ${t(`weatherMap.hazardLevel.${h.level}`)}`,
        t('weatherMap.hazardDates', { from: day.format(new Date(h.from)), to: day.format(new Date(h.to)) }),
        h.severity,
      ].filter(Boolean);
      link = h.url;
      break;
    }
    case 'official': {
      const a = feature.item;
      title = a.headline;
      lines = [
        `${a.senderName || a.source} · ${t(`weatherMap.severity.${a.severity}`)}`,
        t('weatherMap.alertValid', { from: when.format(new Date(a.onset)), to: when.format(new Date(a.expires)) }),
        a.areas.map((x) => x.desc).filter(Boolean).slice(0, 4).join(' · '),
        a.description,
        a.instruction,
        t('weatherMap.alertVerbatim', { sender: a.senderName || a.source }),
      ].filter(Boolean);
      link = a.web;
      break;
    }
    case 'volcano': {
      const v = feature.item;
      const alert = volcanoAlertAt(volcanoAlerts, v.lat, v.lon);
      title = v.name;
      lines = [
        alert ? t('weatherMap.volcanoAlert', { level: t(`weatherMap.volcanoLevel.${alert.level}`), agency: alert.source === 'CENVUL' ? 'CENVUL, IGP' : 'OAVV, SEGEMAR' }) : '',
        [v.type, v.country].filter(Boolean).join(' · '),
        v.elevation !== null ? t('weatherMap.elevation', { value: u.altitude(v.elevation) }) : '',
        v.lastEruption === null
          ? t('weatherMap.eruptionUnknown')
          : t('weatherMap.lastEruption', { year: v.lastEruption < 0 ? t('weatherMap.bce', { year: -v.lastEruption }) : v.lastEruption }),
      ].filter(Boolean);
      link = alert?.report ?? `https://volcano.si.edu/volcano.cfm?vn=${v.id}`;
      break;
    }
    case 'zone': {
      const z = feature.item;
      title = z.name;
      lines = [
        `${u.temp(z.temp)} · ${z.precip > 0 ? u.rain(z.precip) : t('weather.noRain')}`,
        `${t('weatherMap.windLine', { speed: u.wind(z.windSpeed), gusts: u.wind(z.gusts) })}`,
      ];
      break;
    }
    case 'river': {
      const r = feature.item;
      const day = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });
      const m = (v: number | null) => (v === null ? '—' : `${n2.format(v)} m`);
      title = r.river ? `${r.name} · ${r.river}` : r.name;
      if (r.source === 'bo') {
        lines = [
          t('weatherMap.riverBoLevel', { cm: r.level ?? '—', date: r.at ? day.format(new Date(r.at)) : '—' }),
          r.trend ? t(`navigation.bolivia.trend.${r.trend}`) : '',
          r.forecast ? boThreatLine(r.forecast, t, i18n.language) : '',
          r.forecast?.period ?? '',
        ].filter(Boolean);
      } else if (r.source === 'uy') {
        const sgn = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' });
        lines = [
          r.level !== null && r.at ? `${t('weatherMap.riverLevel', { value: m(r.level) })} · ${t('weatherMap.riverMeasured', { ago: when.format(new Date(r.at)) })}` : t('weatherMap.riverNoReading'),
          [r.trend ? t(`navigation.bolivia.trend.${r.trend}`) : '', r.change != null ? t('weatherMap.riverUyChange', { change: sgn.format(r.change) }) : ''].filter(Boolean).join(' · '),
          t('weatherMap.riverUyFrom', { source: r.uySource ?? '', provider: r.provider ?? '' }),
        ].filter(Boolean);
      } else if (r.source === 'py') {
        const sgn = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' });
        const date = (d: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
        lines = [
          r.level !== null && r.at ? t('weatherMap.riverPyLevel', { value: m(r.level), date: date(r.at) }) : t('weatherMap.riverNoReading'),
          [r.trend ? t(`navigation.bolivia.trend.${r.trend}`) : '', r.change != null ? t('weatherMap.riverPyChange', { change: sgn.format(r.change) }) : ''].filter(Boolean).join(' · '),
          r.histMax ? t('weatherMap.riverPyHistory', { max: m(r.histMax.level), maxDate: date(r.histMax.date) }) : '',
          t('weatherMap.riverPyFrom', { approx: r.approx ? t('weatherMap.riverPyApprox') : '' }),
        ].filter(Boolean);
      } else {
        lines = [
          r.level !== null && r.at
            ? `${t('weatherMap.riverLevel', { value: m(r.level) })} · ${t(`navigation.rivers.state.${r.state === 'unknown' ? 'normal' : r.state}`)} · ${t('weatherMap.riverMeasured', { ago: when.format(new Date(r.at)) })}`
            : t('weatherMap.riverNoReading'),
          r.alert !== null || r.evac !== null || r.low !== null ? t('weatherMap.riverThresholds', { alert: m(r.alert), evac: m(r.evac), low: m(r.low) }) : '',
        ].filter(Boolean);
      }
      to = `/weather/navigation?lat=${r.lat.toFixed(5)}&lon=${r.lon.toFixed(5)}`;
      break;
    }
    case 'tide': {
      const st = feature.item.station;
      const at = new Date(now);
      const lvl = tideLevelAt(st, at);
      const soon = tideLevelAt(st, new Date(now + 10 * 60_000));
      const sgn = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' });
      title = t('weatherMap.tideNearTitle', { name: tideName(st, i18n.language) });
      const next = tideExtremes(st, at, new Date(now + 14 * 3_600_000))
        .filter((e) => e.time.getTime() >= now)
        .slice(0, 2)
        .map((e) => t('weatherMap.tideNext', { what: t(e.high ? 'navigation.tides.high' : 'navigation.tides.low').toLowerCase(), time: when.format(e.time), level: sgn.format(e.level) }));
      lines = [t('navigation.tides.now', { level: sgn.format(lvl), trend: t(soon >= lvl ? 'navigation.tides.rising' : 'navigation.tides.falling') }), ...next];
      to = `/weather/navigation?lat=${st.lat.toFixed(5)}&lon=${st.lon.toFixed(5)}`;
      break;
    }
    case 'fire': {
      const f = feature.item;
      title = t('weatherMap.fireTitle');
      if (f.high !== undefined) {
        const parts = [
          f.high > 0 && t('weatherMap.fireHigh', { count: f.high }),
          (f.nominal ?? 0) > 0 && t('weatherMap.fireNominal', { count: f.nominal }),
          (f.low ?? 0) > 0 && t('weatherMap.fireLow', { count: f.low }),
        ].filter(Boolean);
        const latestAt = f.newestMin !== undefined && firesFetchedAt ? new Date(firesFetchedAt - f.newestMin * 60_000).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
        const inpe = f.inpe;
        const inpeLine = inpe ? inpeSummary(inpe, t as (key: string, opts?: Record<string, unknown>) => string) : '';
        const ageH = f.newestMin !== undefined ? Math.max(0, Math.round((now - (firesFetchedAt ?? now) + f.newestMin * 60_000) / 3_600_000)) : null;
        lines = [
          t('weatherMap.fireTotal', { count: f.detections }) + (parts.length ? `: ${parts.join(', ')}` : ''),
          ageH !== null ? t('weatherMap.fireLatest', { count: ageH, when: latestAt || '—' }) : '',
          f.frp ? t('weatherMap.fireFrp', { mw: Math.round(f.frp) }) : '',
          inpeLine,
          t('weatherMap.fireNoteFirms'),
          inpeLine ? t('weatherMap.fireCreditInpe') : '',
        ].filter(Boolean);
      } else lines = [t('weatherMap.fireCount', { count: f.detections }), t('weatherMap.fireNote')];
      break;
    }
    case 'vector': {
      const vp = feature.item;
      title = t('weatherMap.vectorTitle', { place: vp.municipio, area: vp.uf });
      const latest = DISEASES.map((d) => vp.levels[d]).filter(Boolean).sort((a, b) => b!.se - a!.se)[0];
      lines = [
        ...DISEASES.flatMap((d) => {
          const l = vp.levels[d];
          return l ? [t('weatherMap.vectorLine', { disease: t(`weatherMap.vectorDisease.${d}`), level: t(`weatherMap.vectorLevel.${l.nivel}`), cases: l.casosEst, inc: l.inc100k })] : [];
        }),
        latest ? t('weatherMap.vectorWeek', { week: latest.se % 100, date: latest.weekStart.split('-').reverse().join('/') }) : '',
        t(vp.top >= 3 ? 'weatherMap.vectorNoteHigh' : 'weatherMap.vectorNote'),
        t('weatherMap.vectorSource'),
      ].filter(Boolean);
      break;
    }
    case 'fecal': {
      const fp = feature.item;
      title = t('weatherMap.fecalTitle', { place: fp.punto, area: fp.municipio });
      lines = [
        t(fp.level === 'IMPROPIA' ? 'weatherMap.fecalBad' : 'weatherMap.fecalOk'),
        fp.text,
        fp.date ? t('weatherMap.fecalDate', { date: fp.date.split('-').reverse().join('/') }) : '',
        t(fp.level === 'IMPROPIA' ? 'weatherMap.fecalNoteBad' : 'weatherMap.fecalNoteOk'),
        t(`weatherMap.fecalSource.${fp.src}`),
      ].filter(Boolean);
      break;
    }
    case 'cyano': {
      const cp = feature.item;
      title = t('weatherMap.cyanoTitle', { place: cp.punto, area: cp.municipio });
      lines = [
        `${cp.level === 'AMARILLO' ? t('weatherMap.cyanoLevelLow') : t('weatherMap.cyanoLevel', { level: t(`navigation.cyano.level.${cp.level === 'ROJO' ? 'red' : 'orange'}`) })}${cp.approx ? ` ${t('navigation.cyano.approx')}` : ''}`,
        cp.text,
        cp.src === 'pba' ? t(`navigation.cyano.levelMeaning.${cp.level === 'ROJO' ? 'red' : cp.level === 'NARANJA' ? 'orange' : 'yellow'}`) : '',
        t(cp.level === 'AMARILLO' ? 'weatherMap.cyanoNoteLow' : 'weatherMap.cyanoNote'),
        t(`navigation.cyano.sourceText.${cp.src}`),
      ].filter(Boolean);
      to = `/weather/navigation?lat=${cp.lat.toFixed(5)}&lon=${cp.lon.toFixed(5)}`;
      break;
    }
    case 'wave': {
      const w = feature.item;
      title = t('weatherMap.waveTitle', { h: n1.format(w.height) });
      lines = [
        [
          t(`navigation.waves.state.${seaState(w.height)}`),
          w.period !== null ? t('navigation.waves.period', { s: Math.round(w.period) }) : '',
          w.direction !== null ? t('navigation.waves.from', { dir: t(`navigation.waves.compass.${compass8(w.direction)}`) }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        w.swellHeight !== null ? t('navigation.waves.swell', { h: n1.format(w.swellHeight), s: Math.round(w.swellPeriod ?? 0) }) : '',
        t('weatherMap.waveModel'),
      ].filter(Boolean);
      to = `/weather/navigation?lat=${w.lat.toFixed(5)}&lon=${w.lon.toFixed(5)}`;
      break;
    }
    case 'waypoint':
      title = feature.item.name;
      lines = [t('weatherMap.myWaypoint')];
      break;
  }
  return (
    <section
      className={floating ? 'card stack wmap-feature-fs' : 'card stack'}
      data-testid={floating ? 'fs-map-feature' : 'map-feature'}
      aria-live="polite"
      onPointerDown={floating ? (e) => e.stopPropagation() : undefined}
    >
      <div className="row-between">
        <h2 className="section-title" style={{ margin: 0 }}>{title}</h2>
        {floating ? (
          <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')} data-testid="fs-map-feature-close">
            <X size={20} />
          </button>
        ) : (
          <button className="btn" type="button" onClick={onClose}>
            {t('common.close')}
          </button>
        )}
      </div>
      {lines.map((l) => (
        <p key={l} className="hint" style={{ margin: 0 }}>
          {l}
        </p>
      ))}
      {feature.kind === 'tide' && sourceEnabled('ioc') ? <TideGaugeLine station={feature.item.station} /> : null}
      {feature.kind === 'river' && feature.item.station?.forecast?.length ? <RiverForecastLine station={feature.item.station} now={now} /> : null}
      {to && (
        <Link to={to} data-testid="feature-nav-link">
          {t('weatherMap.navMore')}
        </Link>
      )}
      {link && (
        <a href={link} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden /> {t('weatherMap.moreInfo')}
        </a>
      )}
    </section>
  );
}

/**
 * Alertas oficiales vigentes donde estoy y en mis waypoints: la lista, para
 * no tener que buscarlas en el mapa. Tocar una la muestra arriba.
 */
function AlertsHere({
  alerts,
  here,
  waypoints,
  onSelect,
}: {
  alerts: OfficialAlert[];
  here: { lat: number; lon: number } | null;
  waypoints: Map<string, { name: string; lat: number; lon: number }>;
  onSelect: (a: OfficialAlert) => void;
}) {
  const { t, i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const places = [...(here ? [{ name: t('weatherMap.alertHere'), lat: here.lat, lon: here.lon }] : []), ...waypoints.values()];
  const hits = alerts
    .map((a) => ({ a, at: places.filter((p) => alertCovers(a, p.lat, p.lon)).map((p) => p.name) }))
    .filter((x) => x.at.length);
  return (
    <section className="card stack" aria-labelledby="alerts-here-title" data-testid="alerts-here">
      <h2 id="alerts-here-title" className="section-title" style={{ margin: 0 }}>{t('weatherMap.alertsHereTitle')}</h2>
      {hits.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>{t(places.length ? 'weatherMap.alertsHereNone' : 'weatherMap.alertsHereNoPlaces', { count: alerts.length })}</p>
      ) : (
        <ul className="list">
          {hits.map(({ a, at }) => (
            <li key={a.key} className="contact-row">
              <button type="button" className="list-main alert-row" onClick={() => onSelect(a)}>
                <span className="list-title">
                  <span className={`alert-dot alert-${a.severity}`} aria-hidden /> {a.headline}
                </span>
                <span className="list-sub">
                  {a.senderName || a.source} · {t(`weatherMap.severity.${a.severity}`)} · {t('weatherMap.alertUntil', { time: when.format(new Date(a.expires)) })}
                </span>
                <span className="list-sub">{at.join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Aviso arriba del mapa cuando hay un boletín de tsunami vigente: el epicentro puede estar fuera de la vista. Tocarlo abre la ficha y centra el mapa. */
function TsunamiBanner({ bulletin: b, onShow }: { bulletin: TsunamiBulletin; onShow: () => void }) {
  const { t, i18n } = useTranslation();
  const countries = [...b.threats]
    .sort((a, c) => c.level - a.level)
    .map((x) => tsunamiPlaceName(x.country, i18n.language))
    .join(', ');
  return (
    <button type="button" className={`wmap-tsunami wmap-tsunami-${tsunamiMaxLevel(b)}`} onClick={onShow} data-testid="tsunami-banner">
      <strong>{t('weatherMap.tsunami.banner', { countries })}</strong> {t('weatherMap.tsunami.bannerHint')}
    </button>
  );
}
