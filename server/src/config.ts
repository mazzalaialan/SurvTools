/** Configuración por variables de entorno (ver docs/SERVIDOR.md). */
export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** Orígenes permitidos para CORS; '*' = cualquiera (la autenticación es por token, no por cookies). */
  allowedOrigins: string[] | '*';
  /** Contacto que exige el protocolo Web Push (mailto: o https:). */
  vapidSubject: string;
  transferMaxBytes: number;
  transferTtlMs: number;
  /** Salidas compartidas con un enlace público: cuántas como máximo (el espacio no crece sin control) y cuánto duran. */
  sharedOutingsMax: number;
  sharedOutingsTtlMs: number;
  /** Seguimientos en vivo activos a la vez (el espacio no crece sin control). */
  liveSessionsMax: number;
  /** Carpeta con el build de la PWA para servirla desde acá; vacío = no servirla. */
  appDir: string | null;
  /** Cada cuánto revisar si hay notificaciones para enviar. */
  schedulerIntervalMs: number;
  /** Pronóstico para los avisos de lluvia (API compatible con Open-Meteo). */
  weatherUrl: string;
  /** Copia propia de Open-Meteo (contenedor `openmeteo`); vacía, se usa solo el servicio público. */
  openMeteoLocalUrl: string | null;
  /** Primer año del historial (ERA5) que mantiene la copia propia. */
  openMeteoArchiveFromYear: number;
  /** Clave de la API del IOC (mareógrafos medidos); vacía, la función se apaga. */
  iocApiKey: string | null;
  /** Clave de Mosqlimate (cabecera X-UID-Key) para leer InfoDengue por estado; null, municipio por municipio. */
  mosqlimateKey: string | null;
  /** Clave del ADS de Copernicus (cabecera PRIVATE-TOKEN) para el ozono y el UV de CAMS; vacía, la capa se apaga. */
  camsKey: string | null;
  /** Páginas de CARU y DINAGUA (Uruguay) por si cambian de dirección (ver rivers/uy.ts). */
  caruUrl: string;
  dinaguaUrl: string;
  /** Cada cuánto revisar la lluvia en los lugares con aviso. */
  rainIntervalMs: number;
  /** Hasta qué antigüedad se usa la última ubicación conocida de "donde estoy". */
  rainHereMaxAgeMs: number;
  /** Avisos de rayos (GOES-19 GLM): se bajan archivos del satélite solo si hay lugares con aviso. */
  lightningEnabled: boolean;
  lightningIntervalMs: number;
  /** Archivos de 20 s que se leen como mucho por pasada (si una pasada se atrasa, se pone al día). */
  lightningFilesPerPoll: number;
  /** Bajar solo las coordenadas de los rayos de cada archivo (~36 KB) en vez del archivo completo (~380 KB). */
  lightningPartial: boolean;
  lightningRadiusKm: number;
  /** Como mucho un aviso de rayos por lugar en estos minutos mientras la tormenta sigue, y cuántos km más cerca tiene que estar para avisar antes. */
  lightningNotifyEveryMin: number;
  lightningApproachKm: number;
  /** Lluvia estimada con el infrarrojo del GOES-19 para los avisos (además del pronóstico). */
  rainObserved: boolean;
  /** Imágenes de los radares argentinos (SINARAME), solo mientras alguien las mira. */
  radarSinarame: boolean;
  /** Histórico diario de las farmacias de turno «solo hoy» (pharmacy/history.ts). Apagado sin carpeta de datos (`:memory:`, la e2e). */
  pharmacyHistory: boolean;
  /** El paquete publicado de calendarios de farmacias de la app, para avisar cuando vence uno (pharmacy/watch.ts). Vacío: no se revisa. */
  pharmacyPackUrl: string | null;
  /** El paquete publicado de teléfonos de obras sociales, para vigilar que sigan en su página; null = no se vigila. */
  insurersPackUrl: string | null;
  /** Cada cuántos minutos se busca una imagen nueva de un radar que alguien mira (sale una cada 10). */
  radarRefreshMin: number;
  /** Pausa entre pedidos al servicio de radares, en milisegundos. */
  radarPauseMs: number;
  /** Dirección del visor de radares (cambiarla solo si se publica en otra). */
  radarBaseUrl: string;
  /** Avisos de peligros naturales (sismos de USGS y eventos de GDACS). */
  hazardsEnabled: boolean;
  /** Propagación de HF: leer las ionosondas de KC2G y el D-RAP del SWPC cada 15 min (`HF_ENABLED=false` lo apaga). */
  hfEnabled: boolean;
  /** Copia paga, con publicidad o institucional (`COMMERCIAL=1`): se apagan las fuentes de uso no comercial (hoy, la crecida de GloFAS y la calidad del aire de CAMS, las dos por Open-Meteo). */
  commercial: boolean;
  /** Carpeta con vector.pmtiles y elevation.pmtiles (mapas offline); sin archivos, la app usa las fuentes públicas. */
  mapsDir: string | null;
  /** Base de calles y números de OpenStreetMap (tools/osm-index); sin ella, «Mi ubicación» usa los servicios públicos. */
  osmIndexPath: string | null;
  /** Pedidos de teselas a la vez; más que eso responde 503 y la app pasa a las fuentes públicas. */
  mapsMaxConcurrent: number;
  /** Tamaño máximo de una zona que se baja del servidor (teselas y MB). */
  mapsMaxZoneTiles: number;
  mapsMaxZoneMb: number;
  /** Paquetes de la biblioteca (catalog.json y books/*.zip de tools/library-builder); null = sin biblioteca. */
  libraryDir: string | null;
  /** Clave para bajar los libros con derechos (uso personal); vacía = solo se bajan los libres. */
  libraryKey: string | null;
  /** Modelos de voz de Vosk (un ZIP por idioma, routes/voice.ts); null = no se ofrecen (la app los baja del sitio oficial). */
  voiceModelsDir: string | null;
  /** Límite de ancho de banda de los modelos de voz: descargas completas por IP y por día, y MB por día de todo el servidor. */
  voicePerIpPerDay: number;
  voiceDailyMb: number;
  /** Avisos al administrador (fuentes caídas): correo de destino y servidor SMTP (smtps://usuario:clave@host:465). Sin SMTP_URL, solo queda en el log. */
  adminEmail: string | null;
  smtpUrl: string | null;
  mailFrom: string | null;
  /** Dirección pública del servidor (para enlaces en los mails). */
  publicUrl: string | null;
  /** Paquetes de datos que se regeneran cada mes (parques, Chile, Uruguay); null = no se ofrecen. */
  dataPacksDir: string | null;
  /** Topes por IP de /api/devices (ver routes/devices.ts); las pruebas e2e los suben porque un equipo rápido corre toda la batería en pocos minutos desde una sola IP. */
  deviceRequestsPerMin: number;
  /** Archivo JSON de la cuenta de servicio de Firebase (avisos a la app nativa por FCM); null = apagado. Es un secreto: fuera del repositorio. */
  fcmServiceAccountFile: string | null;
  /** Pedidos por minuto y por IP al clima propio (`/api/om`), a la consulta de alturas de calle (`/api/address`) y a la base de calles (`/api/osm`); 0 = sin límite. */
  rateOmPerMin: number;
  rateAddressPerMin: number;
  rateOsmPerMin: number;
  rateRadarPerMin: number;
  /** Relevo del modo grupo (`/api/group-relay`): cada teléfono con señal sube y consulta unas pocas veces por minuto. */
  rateGroupRelayPerMin: number;
  /** Subidas de backups de transferencia por hora y por IP (0 = sin límite) y tope de lo que el servidor guarda de ellas en total. */
  rateTransferUploadsPerHour: number;
  transferStoreMaxBytes: number;
  deviceFailuresPer10Min: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const origins = env.ALLOWED_ORIGINS?.trim() || '*';
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    dataDir: env.DATA_DIR ?? './data',
    allowedOrigins: origins === '*' ? '*' : origins.split(',').map((o) => o.trim()),
    vapidSubject: env.VAPID_SUBJECT ?? 'mailto:admin@localhost',
    transferMaxBytes: Number(env.TRANSFER_MAX_MB ?? 50) * 1024 * 1024,
    transferTtlMs: Number(env.TRANSFER_TTL_HOURS ?? 24) * 3_600_000,
    sharedOutingsMax: Number(env.SHARED_OUTINGS_MAX ?? 2000),
    sharedOutingsTtlMs: Number(env.SHARED_OUTINGS_TTL_DAYS ?? 365) * 86_400_000,
    liveSessionsMax: Number(env.LIVE_SESSIONS_MAX ?? 300),
    appDir: env.APP_DIR?.trim() || null,
    schedulerIntervalMs: Number(env.SCHEDULER_INTERVAL_MINUTES ?? 10) * 60_000,
    weatherUrl: env.WEATHER_URL?.trim() || 'https://api.open-meteo.com',
    openMeteoLocalUrl: env.OPEN_METEO_LOCAL_URL?.trim() || null,
    openMeteoArchiveFromYear: Number(env.OPEN_METEO_ARCHIVE_FROM ?? 2020),
    iocApiKey: env.IOC_API_KEY?.trim() || null,
    mosqlimateKey: env.MOSQLIMATE_API_KEY?.trim() || null,
    camsKey: env.CAMS_ADS_KEY?.trim() || null,
    caruUrl: env.CARU_URL?.trim() || 'http://190.0.152.194:8080/alturas/web/user/alturas',
    dinaguaUrl: env.DINAGUA_URL?.trim() || 'https://www.ambiente.gub.uy/dinagua-obh/api/niveles-y-caudales',
    rainIntervalMs: Number(env.RAIN_INTERVAL_MINUTES ?? 15) * 60_000,
    rainHereMaxAgeMs: Number(env.RAIN_HERE_MAX_AGE_HOURS ?? 24) * 3_600_000,
    lightningEnabled: (env.LIGHTNING_ENABLED ?? 'true') !== 'false',
    lightningIntervalMs: Number(env.LIGHTNING_INTERVAL_SECONDS ?? 20) * 1000,
    lightningFilesPerPoll: Number(env.LIGHTNING_FILES_PER_POLL ?? 3),
    lightningPartial: (env.LIGHTNING_PARTIAL ?? 'true') !== 'false',
    lightningRadiusKm: Number(env.LIGHTNING_RADIUS_KM ?? 30),
    lightningNotifyEveryMin: Number(env.LIGHTNING_NOTIFY_EVERY_MIN ?? 30),
    lightningApproachKm: Number(env.LIGHTNING_APPROACH_KM ?? 10),
    rainObserved: (env.RAIN_OBSERVED ?? 'true') !== 'false',
    radarSinarame: (env.RADAR_SINARAME ?? 'true') !== 'false',
    pharmacyHistory: (env.PHARMACY_HISTORY ?? 'true') !== 'false' && (env.DATA_DIR ?? './data') !== ':memory:',
    pharmacyPackUrl: env.PHARMACY_PACK_URL === '' ? null : (env.PHARMACY_PACK_URL?.trim() ?? 'https://mazzalaialan.github.io/SurvTools/data/pharmacy-duty-AR.json'),
    insurersPackUrl: env.INSURERS_PACK_URL === '' ? null : (env.INSURERS_PACK_URL?.trim() ?? 'https://mazzalaialan.github.io/SurvTools/data/insurers-AR.json'),
    radarRefreshMin: Math.max(5, Number(env.RADAR_REFRESH_MIN ?? 10)),
    radarPauseMs: Math.max(0, Number(env.RADAR_PAUSE_MS ?? 300)),
    radarBaseUrl: env.RADAR_BASE_URL?.trim() || 'https://radares.hidricosargentina.gob.ar',
    hazardsEnabled: (env.HAZARDS_ENABLED ?? 'true') !== 'false',
    hfEnabled: (env.HF_ENABLED ?? 'true') !== 'false',
    commercial: env.COMMERCIAL === '1',
    osmIndexPath: env.OSM_INDEX === '' ? null : (env.OSM_INDEX ?? `${env.DATA_DIR ?? './data'}/osm/around.sqlite`),
    mapsDir: env.MAPS_DIR === '' ? null : (env.MAPS_DIR ?? `${env.DATA_DIR ?? './data'}/maps`),
    mapsMaxConcurrent: Number(env.MAPS_MAX_CONCURRENT ?? 48),
    adminEmail: env.ADMIN_EMAIL === '' ? null : (env.ADMIN_EMAIL?.trim() ?? 'contacto.vikarg@gmail.com'),
    smtpUrl: env.SMTP_URL?.trim() || null,
    mailFrom: env.MAIL_FROM?.trim() || null,
    publicUrl: env.PUBLIC_URL?.trim() || null,
    dataPacksDir: env.DATA_PACKS_DIR === '' ? null : (env.DATA_PACKS_DIR ?? `${env.DATA_DIR ?? './data'}/packs`),
    deviceRequestsPerMin: Number(env.DEVICE_REQUESTS_PER_MIN ?? 300),
    fcmServiceAccountFile: env.FCM_SERVICE_ACCOUNT_FILE?.trim() || null,
    rateOmPerMin: Number(env.RATE_OM_PER_MIN ?? 300),
    rateAddressPerMin: Number(env.RATE_ADDRESS_PER_MIN ?? 60),
    rateOsmPerMin: Number(env.RATE_OSM_PER_MIN ?? 300),
    rateGroupRelayPerMin: Number(env.RATE_GROUP_RELAY_PER_MIN ?? 120),
    rateRadarPerMin: Number(env.RATE_RADAR_PER_MIN ?? 120),
    rateTransferUploadsPerHour: Number(env.RATE_TRANSFER_UPLOADS_PER_HOUR ?? 4),
    transferStoreMaxBytes: Number(env.TRANSFER_STORE_MAX_MB ?? 1024) * 1024 * 1024,
    deviceFailuresPer10Min: Number(env.DEVICE_FAILURES_PER_10MIN ?? 30),
    mapsMaxZoneTiles: Number(env.MAPS_MAX_ZONE_TILES ?? 60_000),
    mapsMaxZoneMb: Number(env.MAPS_MAX_ZONE_MB ?? 1_500),
    libraryDir: env.LIBRARY_DIR?.trim() || null,
    libraryKey: env.LIBRARY_KEY?.trim() || null,
    voiceModelsDir: env.VOICE_MODELS_DIR?.trim() || null,
    voicePerIpPerDay: Number(env.VOICE_PER_IP_PER_DAY ?? 3),
    voiceDailyMb: Number(env.VOICE_DAILY_MB ?? 3000),
  };
}
