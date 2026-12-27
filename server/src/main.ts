import { localWeatherFetch } from './weather/openMeteoLocal.ts';
import { buildApp } from './app.ts';
import { openAroundIndex } from './osm/around.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { createFcmSender, readServiceAccount } from './fcm.ts';
import { createPushSender } from './push.ts';
import { glmFeed } from './lightning/glm.ts';
import { readGlmPartial } from './satellite/partial.ts';
import { createLightningStore, mapActive } from './lightning/store.ts';
import { hasPlaces, LIGHTNING_DEFAULTS, runLightningWatch } from './lightning/watch.ts';
import { checkObservedRain, createObservedRainStatus } from './rain/noaaWatch.ts';
import { runRainWatch } from './rain/watch.ts';
import { RADAR_LAG_MS, createRadarStore, radarTick } from './radar/sinarame.ts';
import { collectDutyHistory, type HistoryAttempts } from './pharmacy/history.ts';
import { collectMonths } from './pharmacy/month.ts';
import { runDutyWatch } from './pharmacy/watch.ts';
import { runInsurerWatch } from './insurers/watch.ts';
import { prepareToday } from './pharmacy/today.ts';
import { createRainMapStore, RAIN_MAP_ACTIVE_MS, updateRainMap } from './rain/map.ts';
import { irObserver, withObservedRain } from './rain/observer.ts';
import { withRadarCheck } from './rain/radarCheck.ts';
import { openMeteoSource } from './rain/source.ts';
import { runScheduler } from './scheduler.ts';
import { runOutingWatch } from './outings/watch.ts';
import { fetchGdacs, fetchQuakes, type HazardEvent } from './hazards/sources.ts';
import { HAZARD_DEFAULTS, runHazardWatch } from './hazards/watch.ts';
import { openMeteoGarden, runGardenWatch } from './garden/watch.ts';
import { openMeteoFarm, runFarmWatch } from './farm/watch.ts';
import { createOfficialStore } from './official/store.ts';
import { createOfficialCache, FEEDS, fetchOfficial } from './official/sources.ts';
import { OFFICIAL_DEFAULTS, runOfficialWatch } from './official/watch.ts';
import type { CapSource, OfficialAlert } from './official/cap.ts';
import { fetchAshSigmets } from './official/sigmet.ts';
import { createPeCache, fetchSenamhiBo, fetchSenamhiPe } from './official/senamhi.ts';
import { fetchCenvul } from './volcanoes/cenvul.ts';
import { fetchVolcanoAlerts, type VolcanoAlert } from './volcanoes/oavv.ts';
import { fetchForecasts, type StationForecast } from './rivers/forecast.ts';
import { fetchRiverLevels } from './rivers/ina.ts';
import { readFileSync } from 'node:fs';
import { fetchBrLevels, type BrCatalogStation, type BrLevels } from './rivers/br.ts';
import { brRiverLevels, brRiverStations as toRiverStations } from './rivers/brWatch.ts';
import { loadRiverCatalog, RIVER_EVERY_MS, runRiverForecastWatch, runRiverWatch, stationsToWatch, watchedPlaces, type RiverLevel, type RiverStation } from './rivers/watch.ts';
import { runVolcanoWatch, volcanoReadStamp, VOLCANO_EVERY_MS } from './volcanoes/watch.ts';
import { PtwcTracker } from './tsunami/ptwc.ts';
import { runTsunamiWatch } from './tsunami/watch.ts';
import { saveTsunamiState } from './tsunami/routes.ts';
import { fetchSpaceScales, runSpaceWeatherWatch } from './spaceweather/swpc.ts';
import { fetchDrap, fetchStations, saveDrap, saveReadings } from './hf/ionosondes.ts';
import { fetchForecasts as fetchFloodForecasts } from './flood/glofas.ts';
import { AIR_EVERY_MS, airPoints, fetchAir, runAirWatch } from './airquality/watch.ts';
import { cellsFor, FLOOD_EVERY_MS, floodPlaces, pendingPoints, resolvePoints, runFloodWatch } from './flood/watch.ts';
import { createMailNotifier, createSourceMonitor } from './monitor/sources.ts';
import { refreshChubut } from './redtide/chubut.ts';
import { pbaCyanoState, refreshPbaCyano } from './cyano/pba.ts';
import { montevideoCyanoState, refreshMontevideoCyano } from './cyano/montevideo.ts';
import { runCyanoWatch } from './cyano/watch.ts';
import { aicCyanoState, refreshAicCyano } from './cyano/aic.ts';
import { refreshUyCyano, uyCyanoState } from './cyano/uruguay.ts';
import { refreshImaFecal } from './fecal/ima.ts';
import { refreshIatFecal } from './fecal/iat.ts';
import { refreshMvdFecal } from './fecal/montevideo.ts';
import { refreshInfoDengue } from './vectors/infodengue.ts';
import { runFishingWatch } from './fishing/watch.ts';
import { camsCachePath, camsPolarCachePath, createOzoneStore, loadCachedCams, loadCachedPolar, refreshCams, refreshPolar } from './ozone/cams.ts';
import { stat } from 'node:fs/promises';

const config = loadConfig();
const db = openDb(config.dataDir);
// Avisos a la app nativa por Firebase (FCM): solo si hay una cuenta de servicio configurada; los dispositivos web siguen por Web Push.
let fcm: ReturnType<typeof createFcmSender> | null = null;
if (config.fcmServiceAccountFile) {
  try {
    fcm = createFcmSender(readServiceAccount(config.fcmServiceAccountFile));
    console.log(`FCM activado para el proyecto ${fcm.projectId}`);
  } catch (err) {
    // Un archivo que falta o está mal no tiene que tirar abajo el servidor: sigue sin FCM (se ve en `fcm: false` de /api/health).
    console.error(`FCM apagado: no se pudo leer la cuenta de servicio (${(err as Error).message})`);
  }
}
const push = createPushSender(db, config.vapidSubject, fcm);
// Fuentes externas caídas: un mail al correo de contacto por caída (y otro cuando vuelve).
const adminMail = await createMailNotifier(config.smtpUrl, config.adminEmail, config.mailFrom);
const monitor = createSourceMonitor(
  db,
  adminMail,
  (msg, data) => console.warn(JSON.stringify({ msg, ...data })),
  { minFailures: 3, minDownMs: 30 * 60_000, publicUrl: config.publicUrl ?? undefined },
);
const lightningStore = createLightningStore();
// `lightningTick` se define más abajo; la ruta solo lo despierta.
const observedRain = createObservedRainStatus();
const rainMapStore = createRainMapStore();
const radarStore = createRadarStore();
const officialStore = createOfficialStore();
const officialCache = createOfficialCache();
const senamhiPeCache = createPeCache();
const ozoneStore = createOzoneStore();
// El índice local de OpenStreetMap: lo usan la app (Alrededor, Buscar cercanos) y los calendarios de farmacias del mes (pharmacy/month.ts).
const osmIndex = openAroundIndex(config.osmIndexPath);
const app = await buildApp(
  config,
  db,
  push,
  true,
  { store: lightningStore, wake: () => void lightningTick() },
  observedRain,
  { store: rainMapStore, wake: () => void rainMapTick() },
  undefined,
  officialStore,
  osmIndex,
  { store: radarStore },
  ozoneStore,
);

async function tick() {
  try {
    const { sent, removed } = await runScheduler(db, push);
    if (sent || removed) app.log.info({ sent, removed }, 'notificaciones enviadas');
  } catch (err) {
    app.log.error(err, 'falló el envío de notificaciones');
  }
}

const weatherFetch = localWeatherFetch(config.weatherUrl, { localUrl: config.openMeteoLocalUrl, archiveFromYear: config.openMeteoArchiveFromYear });
const forecastSource = openMeteoSource(config.weatherUrl, weatherFetch);
const observer = irObserver();
const observedSource = config.rainObserved ? withObservedRain(forecastSource, observer) : forecastSource;
// Doble chequeo con el radar argentino: solo descarta avisos donde hay cobertura e imágenes recientes (ver rain/radarCheck.ts).
const radarChecked = config.radarSinarame ? withRadarCheck(observedSource, { store: radarStore }) : null;
const rainSource = radarChecked ?? observedSource;
let radarVetoedLogged = 0;

async function rainTick() {
  try {
    const { sent, removed, failed, error } = await runRainWatch(db, push, rainSource, new Date(), config.rainHereMaxAgeMs);
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de lluvia enviados');
    if (failed) app.log.warn({ fallidos: failed, err: error }, 'avisos de lluvia que no se pudieron mandar (se reintentan)');
    const vetoed = radarChecked?.vetoed() ?? 0;
    if (vetoed > radarVetoedLogged) app.log.info({ descartados: vetoed - radarVetoedLogged }, 'avisos de lluvia descartados por el radar (sin eco cerca)');
    radarVetoedLogged = vetoed;
    await monitor.ok('open-meteo', 'El pronóstico de lluvia (Open-Meteo)');
  } catch (err) {
    await monitor.fail('open-meteo', 'El pronóstico de lluvia (Open-Meteo)', err);
    app.log.error(err, 'fallaron los avisos de lluvia');
  }
}

const glm = glmFeed({ maxFiles: config.lightningFilesPerPoll, partial: config.lightningPartial ? readGlmPartial : null });
let lightningLoggedAt = 0;
let lightningBusy = false;

async function lightningTick() {
  // Una pasada a la vez (bajar y leer puede tardar más que el intervalo con mala conexión).
  if (!config.lightningEnabled || lightningBusy || (!hasPlaces(db) && !mapActive(lightningStore))) return;
  lightningBusy = true;
  try {
    const filesBefore = glm.stats().files;
    let flashes;
    try {
      flashes = await glm.poll(new Date());
      await monitor.ok('glm', 'Los rayos del satélite GOES-19 (GLM, NOAA)');
    } catch (err) {
      await monitor.fail('glm', 'Los rayos del satélite GOES-19 (GLM, NOAA)', err);
      throw err;
    }
    // Para el mapa: la tanda nueva reemplaza a la anterior, aunque venga vacía; si no hubo archivos nuevos, queda la última.
    if (glm.stats().files > filesBefore) {
      lightningStore.flashes = flashes;
      lightningStore.updatedAt = Date.now();
    }
    const { sent, removed, failed, error } = await runLightningWatch(db, push, flashes, new Date(), {
      ...LIGHTNING_DEFAULTS,
      radiusKm: config.lightningRadiusKm,
      everyMs: config.lightningNotifyEveryMin * 60_000,
      approachKm: config.lightningApproachKm,
      hereMaxAgeMs: config.rainHereMaxAgeMs,
    });
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de rayos enviados');
    if (failed) app.log.warn({ fallidos: failed, err: error }, 'avisos de rayos que no se pudieron mandar (se reintentan)');
    // Una vez por hora, cuánto se bajó del satélite.
    if (Date.now() - lightningLoggedAt > 3_600_000) {
      lightningLoggedAt = Date.now();
      app.log.info(glm.stats(), 'rayos: archivos leídos y bytes bajados desde el arranque');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de rayos');
  } finally {
    lightningBusy = false;
  }
}

async function observedRainTick() {
  try {
    observedRain.available = await checkObservedRain();
    observedRain.checkedAt = new Date().toISOString();
    if (observedRain.available.length) app.log.warn({ available: observedRain.available }, 'NOAA publicó lluvia estimada en el bucket abierto: se puede sumar como fuente');
  } catch (err) {
    app.log.error(err, 'no se pudo revisar la lluvia estimada de NOAA');
  }
}

let rainMapBusy = false;
let rainMapBytes = 0;

/** Mapa de lluvia estimada: solo mientras alguien lo mira (~5,4 MB por archivo nuevo, cada 10 min). */
async function rainMapTick() {
  if (!config.rainObserved || rainMapBusy || Date.now() - rainMapStore.requestedAt > RAIN_MAP_ACTIVE_MS) return;
  rainMapBusy = true;
  try {
    const done = await updateRainMap(rainMapStore, new Date(), undefined, undefined, config.radarSinarame ? radarStore : null);
    if (done) {
      rainMapBytes += done.bytes;
      app.log.info({ bytes: done.bytes, total: rainMapBytes, pixelesRadar: done.radarPixels }, 'mapa de lluvia estimada actualizado');
    }
    await monitor.ok('rain-map', 'El mapa de lluvia estimada (NOAA)');
  } catch (err) {
    await monitor.fail('rain-map', 'El mapa de lluvia estimada (NOAA)', err);
    app.log.error(err, 'falló el mapa de lluvia estimada');
  } finally {
    rainMapBusy = false;
  }
}

// Peligros naturales cada 5 minutos: tsunamis del PTWC siempre (también van al mapa) y, solo si hay lugares con aviso, sismos y GDACS (este, cada 30: cambia despacio).
let gdacsEvents: HazardEvent[] = [];
let gdacsAt = 0;
const ptwc = new PtwcTracker();
async function hazardTick() {
  if (!config.hazardsEnabled) return;
  // Tsunami (PTWC): el feed y los mensajes nuevos del Pacífico de cada evento del último día. Se lee aunque no haya lugares
  // con aviso, porque el boletín vigente también va al mapa (GET /api/tsunami); es un archivo chico cada 5 minutos.
  try {
    const bulletins = await ptwc.tick().then(
      async (b) => {
        await monitor.ok('ptwc', 'Los boletines de tsunami del PTWC (NOAA)');
        saveTsunamiState(db, b);
        return b;
      },
      async (err) => {
        await monitor.fail('ptwc', 'Los boletines de tsunami del PTWC (NOAA)', err);
        app.log.warn(err, 'no se pudieron leer los boletines de tsunami del PTWC');
        return [];
      },
    );
    if (hasPlaces(db)) {
      const t = await runTsunamiWatch(db, push, bulletins, new Date(), config.rainHereMaxAgeMs);
      if (t.sent || t.removed) app.log.info(t, 'avisos de tsunami enviados');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de tsunami');
  }
  if (!hasPlaces(db)) return;
  try {
    const quakes = await fetchQuakes().then(
      async (q) => {
        await monitor.ok('usgs', 'Los sismos de USGS');
        return q;
      },
      async (err) => {
        await monitor.fail('usgs', 'Los sismos de USGS', err);
        app.log.warn(err, 'no se pudieron leer los sismos de USGS');
        return [];
      },
    );
    if (Date.now() - gdacsAt > 30 * 60_000) {
      try {
        gdacsEvents = await fetchGdacs();
        gdacsAt = Date.now();
        await monitor.ok('gdacs', 'Los eventos de GDACS (inundaciones, ciclones, incendios, volcanes)');
      } catch (err) {
        await monitor.fail('gdacs', 'Los eventos de GDACS (inundaciones, ciclones, incendios, volcanes)', err);
        app.log.warn(err, 'no se pudieron leer los eventos de GDACS');
      }
    }
    const { sent, removed } = await runHazardWatch(db, push, [...quakes, ...gdacsEvents], new Date(), { ...HAZARD_DEFAULTS, hereMaxAgeMs: config.rainHereMaxAgeMs });
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de peligros naturales enviados');
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de peligros naturales');
  }
}
let radarBusy = false;
let radarImages = 0;

/** Radares argentinos (SINARAME): los 19, siempre, una imagen nueva cada 10 minutos por radar y de a un pedido por vez (ver radar/sinarame.ts). */
async function radarTickRun() {
  if (!config.radarSinarame || radarBusy) return;
  radarBusy = true;
  try {
    const got = await radarTick(radarStore, { base: config.radarBaseUrl, pauseMs: config.radarPauseMs, refreshMs: config.radarRefreshMin * 60_000, lagMs: RADAR_LAG_MS });
    if (got) {
      radarImages += got;
      app.log.info({ imagenes: got, total: radarImages, bytes: radarStore.bytes }, 'imágenes de radar bajadas');
    }
    if (radarStore.backoffUntil > Date.now()) {
      app.log.warn({ hasta: new Date(radarStore.backoffUntil).toISOString() }, 'el servicio de radares falló: se espera antes de volver a pedir');
      await monitor.fail('sinarame', 'Los radares del SMN (SINARAME)', `en espera por fallas hasta ${new Date(radarStore.backoffUntil).toISOString()}`);
    } else if (got) await monitor.ok('sinarame', 'Los radares del SMN (SINARAME)');
  } catch (err) {
    await monitor.fail('sinarame', 'Los radares del SMN (SINARAME)', err);
    app.log.error(err, 'falló la tarea de radares');
  } finally {
    radarBusy = false;
  }
}
setInterval(() => void radarTickRun(), 60_000);

const hazardTimer = setInterval(() => void hazardTick(), 5 * 60_000);

// Tormentas solares (SWPC): cada 5 minutos, a cada dispositivo con los peligros naturales prendidos (no depende del lugar).
async function spaceTick() {
  if (!config.hazardsEnabled) return;
  try {
    const scales = await fetchSpaceScales().then(
      async (s) => {
        await monitor.ok('swpc', 'Las escalas de clima espacial del SWPC (NOAA)');
        return s;
      },
      async (err) => {
        await monitor.fail('swpc', 'Las escalas de clima espacial del SWPC (NOAA)', err);
        app.log.warn(err, 'no se pudieron leer las escalas del SWPC');
        return null;
      },
    );
    if (!scales) return;
    const r = await runSpaceWeatherWatch(db, push, scales);
    if (r.sent || r.removed) app.log.info(r, 'avisos de tormenta solar enviados');
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de tormenta solar');
  }
}
const spaceTimer = setInterval(() => void spaceTick(), 5 * 60_000);

// Propagación de HF: ionosondas de Sudamérica (KC2G) y absorción D-RAP (SWPC) cada 15 minutos; cada una por su lado.
async function hfTick() {
  if (!config.hfEnabled) return;
  try {
    const added = saveReadings(db, await fetchStations());
    await monitor.ok('kc2g', 'Las ionosondas de KC2G (GIRO e INGV)');
    app.log.debug({ lecturas: added }, 'ionosondas leídas');
  } catch (err) {
    await monitor.fail('kc2g', 'Las ionosondas de KC2G (GIRO e INGV)', err);
    app.log.warn(err, 'no se pudieron leer las ionosondas de KC2G');
  }
  try {
    saveDrap(db, await fetchDrap());
    await monitor.ok('drap', 'La absorción D-RAP del SWPC (NOAA)');
  } catch (err) {
    await monitor.fail('drap', 'La absorción D-RAP del SWPC (NOAA)', err);
    app.log.warn(err, 'no se pudo leer el D-RAP del SWPC');
  }
}
const hfTimer = setInterval(() => void hfTick(), 15 * 60_000);
void hfTick();

// Niveles de los ríos de Argentina (INA): cada media hora, solo de las estaciones que tienen un lugar guardado a menos de 5 km.
let riverStations: RiverStation[] | null = null;
let riverBusy = false;
const RIVER_FORECAST_EVERY_MS = 3 * 3_600_000;
let riverForecasts: { at: number; map: Map<number, StationForecast> } | null = null;
async function riverTick() {
  if (!config.hazardsEnabled || !config.appDir || !hasPlaces(db) || riverBusy) return;
  riverBusy = true;
  try {
    riverStations ??= loadRiverCatalog(`${config.appDir}/data/rivers-AR.json`);
    const now = new Date();
    const watch = stationsToWatch(db, riverStations, now, config.rainHereMaxAgeMs);
    if (!watch.length) return;
    let levels = new Map<number, RiverLevel>();
    try {
      levels = await fetchRiverLevels(watch.map((s) => s.series), now);
      await monitor.ok('ina', 'Los niveles de los ríos (INA)');
      const { sent, removed } = await runRiverWatch(db, push, watch, levels, now, config.rainHereMaxAgeMs);
      if (sent || removed) app.log.info({ sent, removed }, 'avisos de ríos enviados');
    } catch (err) {
      await monitor.fail('ina', 'Los niveles de los ríos (INA)', err);
      app.log.warn({ err: String(err) }, 'no se pudieron leer los niveles de los ríos del INA');
    }
    // Avisos anticipados con el pronóstico del INA (se baja cada 3 horas como máximo, solo de las estaciones vigiladas que lo tienen).
    try {
      const withForecast = watch.filter((s) => s.forecast?.length);
      if (withForecast.length) {
        if (!riverForecasts || now.getTime() - riverForecasts.at > RIVER_FORECAST_EVERY_MS) {
          riverForecasts = { at: now.getTime(), map: await fetchForecasts(withForecast) };
        }
        const { sent, removed } = await runRiverForecastWatch(db, push, withForecast, riverForecasts.map, levels, now, config.rainHereMaxAgeMs);
        if (sent || removed) app.log.info({ sent, removed }, 'avisos anticipados de ríos enviados');
      }
    } catch (err) {
      app.log.warn({ err: String(err) }, 'fallaron los avisos anticipados de ríos');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de ríos');
  } finally {
    riverBusy = false;
  }
}
const riverTimer = setInterval(() => void riverTick(), RIVER_EVERY_MS);

// Niveles de los ríos de Brasil (ANA, cotas del SGB/CPRM): igual que los del INA, solo las estaciones con un lugar guardado a menos de 5 km.
// La telemetría se pide de a una estación con pausa (ver rivers/br.ts), por eso va aparte y con su propio candado.
let brRiverStations: RiverStation[] | null = null;
let brCatalogByCode = new Map<string, BrCatalogStation>();
let brRiverBusy = false;
let brRiverPrevious: BrLevels | null = null;
async function brRiverTick() {
  if (!config.hazardsEnabled || !config.appDir || !hasPlaces(db) || brRiverBusy) return;
  brRiverBusy = true;
  try {
    if (!brRiverStations) {
      const file = JSON.parse(readFileSync(`${config.appDir}/data/rivers-BR.json`, 'utf8')) as { stations: BrCatalogStation[] };
      brCatalogByCode = new Map(file.stations.map((c) => [c.code, c]));
      brRiverStations = toRiverStations(file.stations);
    }
    const now = new Date();
    const watch = stationsToWatch(db, brRiverStations, now, config.rainHereMaxAgeMs);
    if (!watch.length) return;
    try {
      const catalog = watch.map((s) => brCatalogByCode.get(String(s.id))).filter((c): c is BrCatalogStation => !!c);
      const levels = await fetchBrLevels(catalog, now.getTime(), brRiverPrevious);
      brRiverPrevious = levels;
      await monitor.ok('ana', 'Los niveles de los ríos de Brasil (ANA)');
      const { sent, removed } = await runRiverWatch(db, push, watch, brRiverLevels(levels), now, config.rainHereMaxAgeMs);
      if (sent || removed) app.log.info({ sent, removed }, 'avisos de ríos de Brasil enviados');
    } catch (err) {
      await monitor.fail('ana', 'Los niveles de los ríos de Brasil (ANA)', err);
      app.log.warn({ err: String(err) }, 'no se pudieron leer los niveles de los ríos de la ANA');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de ríos de Brasil');
  } finally {
    brRiverBusy = false;
  }
}
const brRiverTimer = setInterval(() => void brRiverTick(), RIVER_EVERY_MS);

// Crecida pronosticada (GloFAS por Open-Meteo Flood, no comercial): cada 6 horas, en los lugares con aviso que no tienen una estación
// oficial con umbrales cerca. Primero resuelve hasta dos lugares nuevos (celda del río y umbrales, que se guardan), después pronostica.
let floodBusy = false;
async function floodTick() {
  if (!config.hazardsEnabled || config.commercial || !hasPlaces(db) || floodBusy) return;
  floodBusy = true;
  try {
    const now = new Date();
    if (config.appDir) {
      try {
        riverStations ??= loadRiverCatalog(`${config.appDir}/data/rivers-AR.json`);
      } catch {
        // Sin el catálogo del INA se miran todos los lugares.
      }
    }
    const official = [...(riverStations ?? []), ...(brRiverStations ?? [])].filter((s) => s.alert !== null || s.evac !== null || s.attention != null);
    const places = floodPlaces(watchedPlaces(db, now, config.rainHereMaxAgeMs), official);
    if (!places.length) return;
    try {
      await resolvePoints(db, pendingPoints(db, places, now), fetch, now);
      const cells = cellsFor(db, places);
      if (!cells.length) return;
      const forecasts = await fetchFloodForecasts(cells);
      await monitor.ok('glofas', 'La crecida pronosticada de GloFAS (Open-Meteo Flood)');
      const { sent, removed } = await runFloodWatch(db, push, places, forecasts, now);
      if (sent || removed) app.log.info({ sent, removed }, 'avisos de crecida pronosticada enviados');
    } catch (err) {
      await monitor.fail('glofas', 'La crecida pronosticada de GloFAS (Open-Meteo Flood)', err);
      app.log.warn({ err: String(err) }, 'no se pudo leer la crecida pronosticada de GloFAS');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de crecida pronosticada');
  } finally {
    floodBusy = false;
  }
}
const floodTimer = setInterval(() => void floodTick(), FLOOD_EVERY_MS);

// Calidad del aire y humo (PM2.5 de CAMS por Open-Meteo, no comercial): cada 6 horas, en todos los lugares con aviso.
let airBusy = false;
async function airTick() {
  if (!config.hazardsEnabled || config.commercial || !hasPlaces(db) || airBusy) return;
  airBusy = true;
  try {
    const now = new Date();
    const places = watchedPlaces(db, now, config.rainHereMaxAgeMs);
    if (!places.length) return;
    try {
      const forecasts = await fetchAir(airPoints(places));
      await monitor.ok('openmeteo-air', 'La calidad del aire de CAMS (Open-Meteo Air Quality)');
      const { sent, removed } = await runAirWatch(db, push, places, forecasts, now);
      if (sent || removed) app.log.info({ sent, removed }, 'avisos de calidad del aire enviados');
    } catch (err) {
      await monitor.fail('openmeteo-air', 'La calidad del aire de CAMS (Open-Meteo Air Quality)', err);
      app.log.warn({ err: String(err) }, 'no se pudo leer la calidad del aire');
    }
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de calidad del aire');
  } finally {
    airBusy = false;
  }
}
const airTimer = setInterval(() => void airTick(), AIR_EVERY_MS);

// Alertas oficiales (SMN, DMC, INUMET, INMET): cada 10 minutos, para el mapa y para avisar. Se bajan solo los CAP nuevos.
let officialBusy = false;
let volcanoesAt = 0;
async function officialTick() {
  if (!config.hazardsEnabled || officialBusy) return;
  officialBusy = true;
  try {
    const all: OfficialAlert[] = [];
    const failed: string[] = [];
    for (const source of Object.keys(FEEDS) as CapSource[]) {
      const label = { SMN: 'Las alertas del SMN', DMC: 'Las alertas de la Dirección Meteorológica de Chile', INUMET: 'Las alertas de INUMET (Uruguay)', INMET: 'Las alertas del INMET (Brasil)' }[source];
      try {
        all.push(...(await fetchOfficial(source, officialCache)));
        await monitor.ok(source, label);
      } catch (err) {
        await monitor.fail(source, label, err);
        failed.push(source);
        // Si falla una fuente, quedan sus alertas de la vuelta anterior (todavía vigentes).
        all.push(...officialStore.alerts.filter((a) => a.source === source && Date.parse(a.expires) > Date.now()));
        app.log.warn({ err: String(err), source }, 'no se pudieron leer las alertas oficiales');
      }
    }
    // Bolivia y Perú: sus SENAMHI no publican CAP; se leen sus datos abiertos.
    const extra: { source: 'SENAMHI_BO' | 'SENAMHI_PE'; label: string; read: () => Promise<OfficialAlert[]> }[] = [
      { source: 'SENAMHI_BO', label: 'Las alertas del SENAMHI de Bolivia', read: () => fetchSenamhiBo() },
      { source: 'SENAMHI_PE', label: 'Los avisos del SENAMHI de Perú', read: () => fetchSenamhiPe(senamhiPeCache) },
    ];
    for (const { source, label, read } of extra) {
      try {
        all.push(...(await read()));
        await monitor.ok(source, label);
      } catch (err) {
        await monitor.fail(source, label, err);
        failed.push(source);
        all.push(...officialStore.alerts.filter((a) => a.source === source && Date.parse(a.expires) > Date.now()));
        app.log.warn({ err: String(err), source }, 'no se pudieron leer las alertas oficiales');
      }
    }
    // Ceniza volcánica (SIGMET de aviación, vía NOAA).
    try {
      all.push(...(await fetchAshSigmets()));
      await monitor.ok('SIGMET', 'Los SIGMET de ceniza volcánica (NOAA)');
    } catch (err) {
      await monitor.fail('SIGMET', 'Los SIGMET de ceniza volcánica (NOAA)', err);
      failed.push('SIGMET');
      all.push(...officialStore.alerts.filter((a) => a.source === 'SIGMET' && Date.parse(a.expires) > Date.now()));
      app.log.warn({ err: String(err) }, 'no se pudieron leer los SIGMET de ceniza');
    }
    // Nivel de alerta de los volcanes (OAVV de Argentina y CENVUL de Perú): cambia despacio, cada media hora.
    if (Date.now() - volcanoesAt > VOLCANO_EVERY_MS) {
      const sources = [
        { id: 'OAVV', label: 'El nivel de alerta de los volcanes (OAVV, SEGEMAR)', read: () => fetchVolcanoAlerts() },
        { id: 'CENVUL', label: 'El nivel de alerta de los volcanes de Perú (CENVUL, IGP)', read: () => fetchCenvul() },
      ] as const;
      const volcanoes: VolcanoAlert[] = [];
      let volcanoFailed = false;
      for (const { id, label, read } of sources) {
        try {
          volcanoes.push(...(await read()));
          await monitor.ok(id, label);
        } catch (err) {
          await monitor.fail(id, label, err);
          failed.push(id);
          volcanoFailed = true;
          // Si falla, quedan los de esa fuente de la vuelta anterior.
          volcanoes.push(...officialStore.volcanoes.filter((v) => v.source === id));
          app.log.warn({ err: String(err), source: id }, 'no se pudo leer el nivel de alerta de los volcanes');
        }
      }
      officialStore.volcanoes = volcanoes;
      // Si falló una fuente se reintenta pronto (antes esperaba 30 min completos).
      volcanoesAt = volcanoReadStamp(!volcanoFailed);
      const v = await runVolcanoWatch(db, push, volcanoes, new Date(), config.rainHereMaxAgeMs);
      if (v.sent || v.removed) app.log.info(v, 'avisos de volcanes enviados');
    }
    officialStore.alerts = all;
    officialStore.failed = failed;
    officialStore.updatedAt = Date.now();
    const { sent, removed } = await runOfficialWatch(db, push, all, new Date(), { ...OFFICIAL_DEFAULTS, hereMaxAgeMs: config.rainHereMaxAgeMs });
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de alertas oficiales enviados');
  } catch (err) {
    app.log.error(err, 'fallaron las alertas oficiales');
  } finally {
    officialBusy = false;
  }
}
const officialTimer = setInterval(() => void officialTick(), 10 * 60_000);
void officialTick();

const gardenWeather = openMeteoGarden(config.weatherUrl, weatherFetch);
const farmWeather = openMeteoFarm(config.weatherUrl, weatherFetch);
async function gardenTick() {
  try {
    const { sent, removed } = await runGardenWatch(db, push, gardenWeather);
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de la huerta enviados');
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de la huerta');
  }
  // Granja: en la misma vuelta (cada 15 minutos), calor, frío e ITH de mañana por corral.
  try {
    const { sent, removed } = await runFarmWatch(db, push, farmWeather);
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de la granja enviados');
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de la granja');
  }
}
// Hora límite de regreso de una salida: cada minuto (una consulta a una tabla chica, sin red).
async function outingTick() {
  try {
    const { sent, removed } = await runOutingWatch(db, push);
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de hora límite de salidas enviados');
  } catch (err) {
    app.log.error(err, 'fallaron los avisos de hora límite de salidas');
  }
}
const outingTimer = setInterval(() => void outingTick(), 60_000);

// Normativa de pesca: una vez por día se revisa si cambió el reglamento (o salió el de la temporada siguiente) y se avisa por mail.
async function fishingWatchTick() {
  try {
    const r = await runFishingWatch(db, adminMail, (msg, data) => app.log.warn(data ?? {}, msg));
    if (r.changed.length || r.found.length) app.log.info(r, 'cambió la normativa de pesca');
  } catch (err) {
    app.log.error(err, 'falló la revisión de la normativa de pesca');
  }
}
const fishingWatchTimer = setInterval(() => void fishingWatchTick(), 24 * 3_600_000);

// Marea roja: una vez por día se leen los últimos avisos oficiales de Chubut (la app los muestra con su fecha y el enlace).
async function redTideTick() {
  try {
    await refreshChubut(db);
    await monitor.ok('redtide-chubut', 'Avisos de marea roja de Chubut');
  } catch (err) {
    await monitor.fail('redtide-chubut', 'Avisos de marea roja de Chubut', err);
  }
}
const redTideTimer = setInterval(() => void redTideTick(), 24 * 3_600_000);
setTimeout(() => void redTideTick(), 90_000);

// Cianobacterias: una vez por día se leen el cianosemáforo de la Provincia de Buenos Aires, las playas de Montevideo, el pronóstico de la AIC y los comunicados de Uruguay.
async function cyanoTick() {
  try {
    await refreshPbaCyano(db);
    await monitor.ok('cyano-pba', 'Cianosemáforo de la Provincia de Buenos Aires');
  } catch (err) {
    await monitor.fail('cyano-pba', 'Cianosemáforo de la Provincia de Buenos Aires', err);
  }
  try {
    await refreshMontevideoCyano(db);
    await monitor.ok('cyano-montevideo', 'Cianobacterias en las playas de Montevideo');
  } catch (err) {
    await monitor.fail('cyano-montevideo', 'Cianobacterias en las playas de Montevideo', err);
  }
  try {
    // Fuera de temporada no hay PDF reciente: no es una falla.
    await refreshAicCyano(db);
    await monitor.ok('cyano-aic', 'Cianobacterias en el embalse Ramos Mexía (AIC)');
  } catch (err) {
    await monitor.fail('cyano-aic', 'Cianobacterias en el embalse Ramos Mexía (AIC)', err);
  }
  try {
    const uy = await refreshUyCyano(db);
    if (uy.unknown) app.log.warn({ unknown: uy.unknown }, 'comunicados de cianobacterias de Uruguay de un cuerpo de agua sin ubicación: sumarlo a WATERS en cyano/uruguay.ts');
    await monitor.ok('cyano-uruguay', 'Comunicados de cianobacterias del Ministerio de Ambiente de Uruguay');
  } catch (err) {
    await monitor.fail('cyano-uruguay', 'Comunicados de cianobacterias del Ministerio de Ambiente de Uruguay', err);
  }
  // Aviso push con lo último leído de cada fuente (aunque hoy no haya respondido): una vez por punto y lugar mientras dure el naranja o rojo.
  if (!config.hazardsEnabled || !hasPlaces(db)) return;
  try {
    const { sent, removed } = await runCyanoWatch(db, push, { pba: pbaCyanoState(db)?.points ?? [], montevideo: montevideoCyanoState(db)?.points ?? [], aic: aicCyanoState(db)?.points ?? [], uruguay: uyCyanoState(db)?.points ?? [] }, new Date(), config.rainHereMaxAgeMs);
    if (sent || removed) app.log.info({ sent, removed }, 'avisos de cianobacterias enviados');
  } catch (err) {
    app.log.warn({ err: String(err) }, 'no se pudieron mandar los avisos de cianobacterias');
  }
}
const cyanoTimer = setInterval(() => void cyanoTick(), 24 * 3_600_000);
setTimeout(() => void cyanoTick(), 100_000);

// Bacterias fecales (balneabilidad): IMA Santa Catarina, IAT Paraná y la bandera sanitaria de Montevideo. Cada 6 horas, porque la
// bandera de Montevideo cambia en el día (se pone después de una lluvia y vence sola); las de Brasil son semanales. Sin aviso push.
async function fecalTick() {
  const sources: [string, string, (d: typeof db) => Promise<unknown>][] = [
    ['fecal-ima', 'Balneabilidad de Santa Catarina (IMA)', refreshImaFecal],
    ['fecal-iat', 'Balneabilidad de Paraná (IAT)', refreshIatFecal],
    ['fecal-montevideo', 'Bandera sanitaria de las playas de Montevideo', refreshMvdFecal],
  ];
  for (const [id, name, refresh] of sources) {
    try {
      await refresh(db);
      await monitor.ok(id, name);
    } catch (err) {
      await monitor.fail(id, name, err);
    }
  }
}
const fecalTimer = setInterval(() => void fecalTick(), 6 * 3_600_000);
setTimeout(() => void fecalTick(), 110_000);

// Enfermedades por mosquitos (InfoDengue, sur de Brasil y MS): cada 6 horas se consulta el municipio testigo (3 pedidos); solo si hay
// una corrida nueva del modelo se bajan los 1.270 municipios × 3 enfermedades: con la clave de Mosqlimate, ~18 pedidos por estado; sin
// ella, de a uno con 1 s de pausa (~65 min, una vez por semana). Una corrida cortada sigue donde quedó en el próximo ciclo. Sin aviso push.
let vectorsRunning = false;
async function vectorsTick() {
  if (vectorsRunning) return;
  vectorsRunning = true;
  try {
    const { changed, state } = await refreshInfoDengue(db, { mosqlimateKey: config.mosqlimateKey });
    if (changed) app.log.info({ points: state?.points.length, key: state?.key }, 'InfoDengue: corrida nueva leída');
    await monitor.ok('vectors-infodengue', 'Enfermedades por mosquitos (InfoDengue)');
  } catch (err) {
    await monitor.fail('vectors-infodengue', 'Enfermedades por mosquitos (InfoDengue)', err);
  } finally {
    vectorsRunning = false;
  }
}
const vectorsTimer = setInterval(() => void vectorsTick(), 6 * 3_600_000);
setTimeout(() => void vectorsTick(), 130_000);
setTimeout(() => void fishingWatchTick(), 120_000);

// Ozono y UV de CAMS (Copernicus): cada 2 horas se mira si hay una corrida más nueva (00 UTC hacia las 10 y 12 UTC hacia las 22);
// si la hay, se pide el recorte de América del Sur y la Antártida (~10 MB, de 30 s a unos minutos en la cola del ADS) y después el del
// hemisferio sur para el gráfico del agujero. Sin clave, apagado.
let ozoneRunning = false;
async function ozoneTick() {
  if (!config.camsKey || ozoneRunning) return;
  ozoneRunning = true;
  try {
    const got = await refreshCams(ozoneStore, config.camsKey, camsCachePath(config.dataDir));
    if (got) app.log.info(got, 'CAMS: corrida nueva de ozono y UV');
    await monitor.ok('cams', 'El ozono y el UV de CAMS (Copernicus)');
  } catch (err) {
    await monitor.fail('cams', 'El ozono y el UV de CAMS (Copernicus)', err);
    app.log.warn(err, 'no se pudo bajar el ozono y el UV de CAMS');
  }
  // El hemisferio sur entero, solo ozono, para el gráfico del agujero (~1,6 MB): aparte, para que una falla no tire el mapa.
  try {
    const polar = await refreshPolar(ozoneStore, config.camsKey, camsPolarCachePath(config.dataDir));
    if (polar) app.log.info(polar, 'CAMS: ozono del hemisferio sur');
    await monitor.ok('cams-polar', 'El ozono del hemisferio sur de CAMS (Copernicus)');
  } catch (err) {
    await monitor.fail('cams-polar', 'El ozono del hemisferio sur de CAMS (Copernicus)', err);
    app.log.warn(err, 'no se pudo bajar el ozono del hemisferio sur de CAMS');
  } finally {
    ozoneRunning = false;
  }
}
const ozoneTimer = setInterval(() => void ozoneTick(), 2 * 3_600_000);
if (config.camsKey) {
  const cache = camsCachePath(config.dataDir);
  void loadCachedCams(ozoneStore, cache, async () => (await stat(cache)).mtimeMs)
    .then(() => loadCachedPolar(ozoneStore, camsPolarCachePath(config.dataDir)))
    .finally(() => setTimeout(() => void ozoneTick(), 140_000));
}

// Cada 15 minutos: la helada se avisa a partir de las 17 y el riego y las tareas a la hora de aviso de cada uno.
const gardenTimer = setInterval(() => void gardenTick(), 15 * 60_000);
// Farmacias de turno «solo hoy»: guarda la página del día de cada fuente, para analizar después si los grupos se repiten (pharmacy/history.ts).
const dutyAttempts: HistoryAttempts = new Map();
// Último error de cada fuente de farmacias (por id), para el correo de la vigilancia; se borra cuando la fuente vuelve a andar.
const dutyTodayErrors: Record<string, string> = {};
const dutyMonthErrors: Record<string, string> = {};
async function dutyHistoryTick() {
  try {
    const { saved, failed } = await collectDutyHistory(config.dataDir, new Date(), dutyAttempts);
    for (const id of saved) delete dutyTodayErrors[id];
    for (const f of failed) dutyTodayErrors[f.id] = f.error;
    if (saved.length) app.log.info({ guardadas: saved }, 'histórico de farmacias de turno');
    // Con la página del día guardada, se arma la lista «solo hoy» que sirve /api/pharmacy/today (pharmacy/today.ts).
    const ready = await prepareToday(config.dataDir, new Date());
    if (ready.length) app.log.info({ listas: ready }, 'farmacias de turno de hoy armadas');
    if (failed.length) app.log.warn({ fallidas: failed }, 'histórico de farmacias de turno: fuentes que fallaron');
  } catch (err) {
    app.log.error(err, 'falló el histórico de farmacias de turno');
  }
}
const dutyHistoryTimer = config.pharmacyHistory ? setInterval(() => void dutyHistoryTick(), 30 * 60_000) : undefined;
if (config.pharmacyHistory) setTimeout(() => void dutyHistoryTick(), 120_000);
// Calendarios del mes (Río Negro…; pharmacy/month.ts): cada 6 horas, y cada fuente se baja una sola vez por día.
async function dutyMonthTick() {
  try {
    const osmPharmacies = (lat: number, lon: number, radiusM: number) =>
      (osmIndex?.nearby(lat, lon, radiusM, 'pharmacy')?.elements ?? []).filter((e) => e.tags.amenity === 'pharmacy' || e.tags.healthcare === 'pharmacy');
    const { saved, failed } = await collectMonths(config.dataDir, new Date(), fetch, undefined, undefined, osmPharmacies);
    // Los ids vienen con el mes («zarate-2026-12»); el error que importa es el del mes en curso.
    const cur = new Date().toISOString().slice(0, 7);
    for (const id of saved) if (id.endsWith(cur)) delete dutyMonthErrors[id.slice(0, -8)];
    for (const f of failed) if (f.id.endsWith(cur)) dutyMonthErrors[f.id.slice(0, -8)] = f.error;
    if (saved.length) app.log.info({ meses: saved.length }, 'calendarios de farmacias de turno del mes armados');
    if (failed.length) app.log.warn({ fallidas: failed }, 'calendarios de farmacias de turno del mes: fuentes que fallaron');
  } catch (err) {
    app.log.error(err, 'fallaron los calendarios de farmacias de turno del mes');
  }
}
const dutyMonthTimer = config.pharmacyHistory ? setInterval(() => void dutyMonthTick(), 6 * 3_600_000) : undefined;
if (config.pharmacyHistory) setTimeout(() => void dutyMonthTick(), 180_000);
// Vigilancia: si un listado de farmacias queda desactualizado (la tarea no corrió o falla), correo al administrador (pharmacy/watch.ts).
async function dutyWatchTick() {
  try {
    const { issues, sent } = await runDutyWatch(config.dataDir, new Date(), adminMail, {
      monthErrors: dutyMonthErrors,
      todayErrors: dutyTodayErrors,
      packUrl: config.pharmacyPackUrl,
      log: (msg, data) => app.log.warn(data ?? {}, msg),
    });
    if (sent) app.log.info({ pendientes: issues.length }, 'vigilancia de farmacias: aviso enviado');
  } catch (err) {
    app.log.error(err, 'falló la vigilancia de farmacias de turno');
  }
}
const dutyWatchTimer = config.pharmacyHistory ? setInterval(() => void dutyWatchTick(), 6 * 3_600_000) : undefined;
// La primera, una hora después de arrancar: antes, las tareas tienen que haber corrido al menos una vez.
if (config.pharmacyHistory) setTimeout(() => void dutyWatchTick(), 3_600_000);
// Teléfonos oficiales de obras sociales: una vez por semana se revisa que sigan en su página (insurers/watch.ts); cada 6 h se mira si toca.
async function insurerWatchTick() {
  try {
    const { ran, issues, sent } = await runInsurerWatch(config.dataDir, config.insurersPackUrl!, new Date(), adminMail, {
      pauseMs: 5000,
      log: (msg, data) => app.log.warn(data ?? {}, msg),
    });
    if (ran) app.log.info({ pendientes: issues.length, aviso: sent }, 'vigilancia de teléfonos de obras sociales');
  } catch (err) {
    app.log.error(err, 'falló la vigilancia de teléfonos de obras sociales');
  }
}
const insurerWatchOn = !!config.insurersPackUrl && config.dataDir !== ':memory:';
const insurerWatchTimer = insurerWatchOn ? setInterval(() => void insurerWatchTick(), 6 * 3_600_000) : undefined;
if (insurerWatchOn) setTimeout(() => void insurerWatchTick(), 2 * 3_600_000);
setTimeout(() => void hazardTick(), 30_000);
setTimeout(() => void spaceTick(), 45_000);
setTimeout(() => void floodTick(), 90_000);
setTimeout(() => void airTick(), 100_000);

const timer = setInterval(() => void tick(), config.schedulerIntervalMs);
const rainMapTimer = setInterval(() => void rainMapTick(), 2 * 60_000);
const observedRainTimer = setInterval(() => void observedRainTick(), 24 * 3_600_000);
void observedRainTick();
const lightningTimer = config.lightningEnabled ? setInterval(() => void lightningTick(), config.lightningIntervalMs) : undefined;
const rainTimer = setInterval(() => void rainTick(), config.rainIntervalMs);
void tick();
void rainTick();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    clearInterval(timer);
    clearInterval(fishingWatchTimer);
    clearInterval(redTideTimer);
    clearInterval(cyanoTimer);
    clearInterval(fecalTimer);
    clearInterval(vectorsTimer);
    clearInterval(ozoneTimer);
    clearInterval(rainTimer);
    clearInterval(rainMapTimer);
    clearInterval(observedRainTimer);
    clearInterval(lightningTimer);
    clearInterval(hazardTimer);
    clearInterval(spaceTimer);
    clearInterval(hfTimer);
    clearInterval(floodTimer);
    clearInterval(airTimer);
    clearInterval(riverTimer);
    clearInterval(brRiverTimer);
    clearInterval(officialTimer);
    clearInterval(gardenTimer);
    clearInterval(dutyHistoryTimer);
    clearInterval(dutyMonthTimer);
    clearInterval(dutyWatchTimer);
    clearInterval(insurerWatchTimer);
    clearInterval(outingTimer);
    await app.close();
    db.close();
    process.exit(0);
  });
}

await app.listen({ port: config.port, host: config.host });
