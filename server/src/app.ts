import { redTideRoutes } from './redtide/chubut.ts';
import { tsunamiRoutes } from './tsunami/routes.ts';
import { hfRoutes } from './hf/routes.ts';
import { pharmacyTodayRoutes } from './pharmacy/today.ts';
import { cyanoRoutes } from './cyano/pba.ts';
import { fecalRoutes } from './fecal/routes.ts';
import { vectorRoutes } from './vectors/routes.ts';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { PushSender } from './push.ts';
import { createLightningStore, type LightningStore } from './lightning/store.ts';
import { createMapsService, type MapsService } from './maps/service.ts';
import { createRainMapStore, type RainMapStore } from './rain/map.ts';
import { createObservedRainStatus, type ObservedRainStatus } from './rain/noaaWatch.ts';
import { deviceRoutes } from './routes/devices.ts';
import { lightningRoutes } from './routes/lightning.ts';
import { createOfficialStore, officialRoutes, type OfficialStore } from './official/store.ts';
import { mapRoutes } from './routes/maps.ts';
import { libraryRoutes } from './routes/library.ts';
import { dataRoutes } from './routes/data.ts';
import { voiceRoutes } from './routes/voice.ts';
import { layersRoutes } from './routes/layers.ts';
import { setClDetailFile } from './layers/geology-cl.ts';
import { osmRoutes } from './routes/osm.ts';
import { omRoutes } from './routes/om.ts';
import { registerRateLimits } from './rateLimit.ts';
import { addressRoutes } from './routes/address.ts';
import { openAroundIndex, type AroundIndex } from './osm/around.ts';
import { riversRoutes } from './routes/rivers.ts';
import { tidesRoutes } from './routes/tides.ts';
import { iocRoutes } from './routes/ioc.ts';
import { passesRoutes } from './routes/passes.ts';
import { firesRoutes } from './routes/fires.ts';
import { rainMapRoutes } from './routes/rainMap.ts';
import { ozoneRoutes } from './routes/ozone.ts';
import { createOzoneStore, type OzoneStore } from './ozone/cams.ts';
import { radarRoutes } from './routes/radar.ts';
import { createRadarStore, type RadarStore } from './radar/sinarame.ts';
import { liveSessionRoutes } from './routes/liveSessions.ts';
import { sharedOutingRoutes } from './routes/sharedOutings.ts';
import { transferRoutes } from './routes/transfers.ts';
import { groupRelayRoutes } from './routes/groupRelay.ts';

export const VERSION = '0.1.0';

export async function buildApp(
  config: Config,
  db: Db,
  push: PushSender,
  logger = true,
  lightning: { store: LightningStore; wake: () => void } = { store: createLightningStore(), wake: () => undefined },
  observedRain: ObservedRainStatus = createObservedRainStatus(),
  rainMap: { store: RainMapStore; wake: () => void } = { store: createRainMapStore(), wake: () => undefined },
  maps: MapsService = createMapsService(config.mapsDir),
  official: OfficialStore = createOfficialStore(),
  osmIndex: AroundIndex | null = openAroundIndex(config.osmIndexPath),
  radar: { store: RadarStore } = { store: createRadarStore() },
  ozone: OzoneStore = createOzoneStore(),
): Promise<FastifyInstance> {
  const app = Fastify({ logger, trustProxy: true });
  // Límite de pedidos por IP en los endpoints públicos que cuestan (rateLimit.ts).
  registerRateLimits(app, config);

  await app.register(cors, { origin: config.allowedOrigins === '*' ? true : config.allowedOrigins, methods: ['GET', 'POST', 'PUT', 'DELETE'] });

  // `observedRain`: si NOAA volvió a publicar lluvia estimada en el bucket abierto (ver rain/noaaWatch.ts).
  // `sourcesDown`: fuentes externas que están fallando ahora (se avisa por mail al pasar el umbral; ver monitor/sources.ts).
  const sourcesDown = db.prepare('SELECT source, since, failures FROM source_status ORDER BY since');
  app.get('/api/health', async () => ({
    ok: true,
    version: VERSION,
    vapidPublicKey: push.publicKey,
    fcm: push.fcmEnabled === true,
    observedRain,
    sourcesDown: (sourcesDown.all() as unknown as { source: string; since: number; failures: number }[]).map((r) => ({ ...r, since: new Date(r.since).toISOString() })),
  }));
  deviceRoutes(app, db, push, { requestsPerMin: config.deviceRequestsPerMin, failuresPer10Min: config.deviceFailuresPer10Min });
  transferRoutes(app, db, config);
  sharedOutingRoutes(app, db, config);
  liveSessionRoutes(app, db, config);
  groupRelayRoutes(app);
  lightningRoutes(app, lightning.store, lightning.wake);
  rainMapRoutes(app, rainMap.store, rainMap.wake);
  ozoneRoutes(app, ozone, config.camsKey !== null);
  radarRoutes(app, radar.store, config.radarSinarame, { store: radar.store });
  mapRoutes(app, maps, config);
  redTideRoutes(app, db);
  tsunamiRoutes(app, db);
  hfRoutes(app, db);
  cyanoRoutes(app, db);
  fecalRoutes(app, db);
  vectorRoutes(app, db);
  libraryRoutes(app, config);
  dataRoutes(app, config);
  voiceRoutes(app, config);
  riversRoutes(app, config);
  setClDetailFile(join(config.dataDir, 'geology', 'cl-detail.json.gz'));
  layersRoutes(app);
  osmRoutes(app, osmIndex);
  omRoutes(app, { localUrl: config.openMeteoLocalUrl, archiveFromYear: config.openMeteoArchiveFromYear });
  addressRoutes(app);
  tidesRoutes(app);
  pharmacyTodayRoutes(app, config.dataDir);
  iocRoutes(app, config);
  passesRoutes(app);
  firesRoutes(app);
  officialRoutes(app, official);
  app.addHook('onClose', () => maps.close());

  // Opcional: servir la propia PWA para una instalación 100% autónoma.
  if (config.appDir) {
    const root = resolve(config.appDir);
    if (!existsSync(root)) throw new Error(`APP_DIR no existe: ${root}`);
    await app.register(fastifyStatic, { root, wildcard: true });
  }

  return app;
}
