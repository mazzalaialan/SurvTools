import { create } from 'zustand';
import { db } from '@/core/db/db';
import type { WorkoutKind } from '@/core/model/types';
import type { UnitSystem } from '@/core/units/units';
import type { MapSourceMode } from '@/modules/maps/sources';

/**
 * Ajustes no sensibles: se guardan en claro porque se necesitan antes de
 * desbloquear (idioma y tema de la pantalla de desbloqueo).
 */
export type Language = 'es' | 'en' | 'pt';
/** `saver`: ahorro de batería (negro puro para pantallas OLED y menos trabajo de fondo; ver core/power/saver.ts). */
export type Theme = 'dark' | 'light' | 'red' | 'saver';

export interface Settings {
  language: Language;
  theme: Theme;
  /**
   * App nativa, tema «Rojo nocturno»: color de las barras del sistema. 0 = casi negro con íconos blancos; de 1 a 10 = rojo de más oscuro a más claro
   * con íconos negros (ver core/systemBars.ts). Por defecto 1 (el rojo más oscuro). Android solo deja íconos blancos o negros, no rojos.
   */
  systemBarRed: number;
  /** App nativa, solo en «Rojo nocturno»: mostrar la barra de estado de Android (hora, batería, señal). Apagado la oculta (se ve al deslizar desde arriba). */
  showStatusBar: boolean;
  /** App nativa: copia automática y cifrada de los datos en Documentos/VikArg/copia-automatica (fuera del WebView). */
  autoBackup: boolean;
  /**
   * App nativa: oculta la app en «recientes» de Android (la miniatura mostraría fichas médicas, documentos o contactos) y evita las capturas de
   * pantalla (`FLAG_SECURE`). Por defecto apagado: quien lo necesita lo activa en Ajustes → Seguridad.
   */
  hideInRecents: boolean;
  /** Cuándo se empezó a usar la app en este dispositivo (para no recordar el backup el primer día). Se completa sola al cargar los ajustes. */
  firstUseAt: string | null;
  /** «Recordámelo en una semana» del aviso de backup: hasta cuándo no se muestra. */
  backupReminderSnoozedUntil: string | null;
  units: UnitSystem;
  autoLockMinutes: number;
  /**
   * Ficha médica y contactos de emergencia visibles en la pantalla de bloqueo
   * (una copia sin cifrar, ver core/security/emergencyCard.ts). Opcional: por defecto, no.
   */
  emergencyOnLock: boolean;
  serverUrl: string;
  /** Ya se le cargó el servidor por defecto (para no volver a ponerlo si lo vació). */
  serverDefaulted: boolean;
  weatherUrl: string;
  notificationsEnabled: boolean;
  /** Hora local (0–23) a partir de la cual el servidor envía el aviso del día. */
  notifyHour: number;
  /** Referencia de la brújula: norte geográfico (corrige la declinación) o magnético. */
  northReference: NorthReference;
  /**
   * Lugar para sol, luna y clima: un waypoint guardado (solo su id; las
   * coordenadas quedan cifradas) o `null` para usar el GPS.
   */
  placeWaypointId: string | null;
  /** Avisar si va a llover donde estoy (GPS con la app abierta; última ubicación conocida en segundo plano). */
  rainAlertsHere: boolean;
  /**
   * Resumen del día (solo APK de Android con Health Connect): a la hora `dailySummaryHour` del teléfono, una notificación con los pasos del
   * día contra la meta `stepGoal`. Lo hace el lado nativo con la app cerrada (modules/training/daily/dailySummary.ts).
   */
  dailySummary: boolean;
  dailySummaryHour: number;
  stepGoal: number;
  /** Resumen del día, etapa 4: sumarle «Mañana en casa» (mínima, máxima y alerta vigente en el waypoint con el rol «Casa»). */
  dailyForecast: boolean;
  /** Avisar de posible mal tiempo o mejora por los cambios de presión del barómetro (solo teléfonos que lo tienen; ver `modules/weather/pressureTrend.ts`). */
  pressureAlerts: boolean;
  /**
   * Con el servidor propio y las notificaciones activadas: mandarle la última
   * ubicación conocida (~1 km) para avisar de lluvia y rayos cerca con la app
   * cerrada. Prendido por defecto; se apaga en Ajustes → Notificaciones.
   */
  serverLocation: boolean;
  /** Avisos de actualizaciones importantes de la app (los manda el servidor, a mano; ver server/src/announce.ts). */
  updateNotices: boolean;
  /** Avisos de peligros naturales cerca (sismos, incendios, inundaciones, ciclones, erupciones), con la app cerrada. */
  hazardNotices: boolean;
  /** Rojo nocturno automático: nunca, en un horario fijo o desde el anochecer hasta el amanecer. */
  redSchedule: RedSchedule;
  /** Horario fijo, "HH:MM" (si `redFrom` > `redTo`, cruza la medianoche). */
  redFrom: string;
  redTo: string;
  /**
   * Ubicación aproximada para calcular el anochecer, redondeada a 0,5° (~50 km):
   * se guarda en claro porque el tema se aplica incluso con la app bloqueada.
   */
  duskPlace: { lat: number; lon: number } | null;
  /** Prender el rojo nocturno al abrir el mapa estelar. */
  starmapRed: boolean;
  starmapLayers: StarmapLayers;
  weatherMapLayers: WeatherMapLayers;
  /** Qué dato del clima se dibuja en cada provincia. */
  weatherMapValue: WeatherMapValue;
  /** Qué muestra la capa de ozono: el índice UV máximo del día (con nubes) o el ozono total en unidades Dobson. */
  weatherMapOzone: 'uv' | 'ozone';
  /** Mapa del clima en pantalla completa: la tabla de referencia rápida a la vista (se puede ocultar). */
  weatherMapQuickRef: boolean;
  /** Mapa del clima: velocidad de la animación de las últimas 2 horas (0,5×, 1×, 2× o 4×). */
  weatherMapSpeed: number;
  /** Focos de calor: mostrar solo las detecciones de alta confianza (la llama), sin las nominales ni las de baja confianza. */
  fireHighOnly: boolean;
  /** Subcapas de «Alertas biológicas» en el mapa de alertas y clima (pedido del dueño, 2026-12-03): cada una se prende o apaga sola. */
  bioLayers: BioLayers;
  /**
   * De dónde bajar los mapas offline: el servidor propio y, si falla, las
   * fuentes públicas (`auto`); solo el servidor; o solo las públicas.
   */
  mapSource: MapSourceMode;
  /** Capas de los mapas offline de Orientación. */
  mapLayers: MapLayers;
  /** Qué muestra la capa de delitos: los violentos (homicidios, lesiones, robos con arma) o los de la calle (robos sin arma y hurtos). */
  mapCrimeKind: 'violent' | 'street' | 'homicide';
  /** Subcapa de «Zonas restringidas» que se muestra (pendiente 32). */
  mapRestrictedKind: 'drones' | 'antennas' | 'military';
  /** Línea de nieve puesta a mano para la capa de avalanchas (m); `null` = la estima la app con la isoterma de 0 °C. */
  snowlineManual: number | null;
  /** Altura de la nieve a usar cuando no hay isoterma para la zona (sin conexión y sin pronóstico guardado cerca). */
  snowlineFallback: number;
  /** Al seguir un track: el dibujo liviano o el mapa (en 2D o 3D). */
  trackFollowView: 'drawing' | 'map';
  /** Cómo guiarse hasta un punto: la última vista elegida (`null` = preguntar). */
  gotoView: 'map' | '3d' | null;
  /** Sonido y voz al salirte del track que seguís y al llegar (además de la vibración). */
  followSound: boolean;
  /** Ya descartó la tarjeta de primeros pasos del inicio. */
  firstStepsDone: boolean;
  /** Ya descartó la recomendación de bajar la app para Android (solo se muestra en el navegador de un Android). */
  androidAppHintDone: boolean;
  /** Provincia elegida en la sección Fuego (sus reglas y teléfonos); vacía = ninguna. */
  fireProvince: string;
  /** El dibujo del track gira con la brújula (lo que tenés adelante, arriba); si no, el norte va arriba. */
  trackDrawingRotate: boolean;
  /** Leer en voz alta los pasos de las guías de primeros auxilios. */
  guideVoice: boolean;
  /** Responder la guía por voz (micrófono, sin conexión; experimental, solo en la APK y en español). */
  guideVoiceAnswer: boolean;
  /** Velocidad y volumen de la voz de la guía (se cambian con «más rápido», «más fuerte»…). */
  guideVoiceRate: number;
  guideVoiceVolume: number;
  /** Entorno de la guía de primeros auxilios: con ayuda cerca o lejos. */
  firstAidEnv: FirstAidEnv;
  /** País: define los números de emergencia y de la guía. */
  country: Country;
  /** Zona de la huerta; `null` = la sugerida según la ubicación. */
  gardenZone: GardenZone | null;
  /** Fecha de la última helada de primavera en el lugar, "MM-DD" (opcional). */
  gardenLastFrost: string | null;
  /** Avisar si va a helar y hay plantas sensibles en canteros al aire libre. */
  gardenFrostAlerts: boolean;
  /** Avisar cuando la lluvia no alcanza y hay que regar. */
  gardenWaterAlerts: boolean;
  /**
   * Último riego marcado en cada lugar (ISO), por celda de ~1 km de los
   * waypoints de los canteros: desde ahí se vuelve a contar el balance de agua.
   */
  gardenWateredAt: Record<string, string>;
  /** Nudos marcados como aprendidos (ids de la guía de nudos). */
  knotsLearned: string[];
  /** Avisos que el usuario dio por leídos con «Entendido» (ver ui/Notice.tsx). */
  dismissedNotices: string[];
  /** Qué recorridos se dibujan en el mapa: el que se graba o el último (`auto`), los elegidos, todos o ninguno. */
  mapTracksMode: 'auto' | 'none' | 'chosen' | 'all';
  /** Los recorridos elegidos (ids), para el modo `chosen`. */
  mapTracksChosen: string[];
  /** Mostrar en el mapa los recorridos cargados desde archivos (Wikiloc, GPX…). */
  mapImportedShow: boolean;
  /** En auto, al manejar: decir las maniobras en voz alta y avisar los radares (interruptores separados). */
  carVoice: boolean;
  carRadar: boolean;
  /** Manejando, muestra el próximo semáforo (se apaga aparte de los radares). */
  carLights: boolean;
  /** País donde se detectó que estás (por la última ubicación) y los vecinos a menos de 50 km de su frontera; `null` = todavía no se detectó. */
  detectedCountry: Country | null;
  detectedNear: Country[];
  /** Países para los que dijiste «No, gracias» al aviso «Estás en X: ¿usar X en la app?» (no se vuelve a preguntar). */
  countryOfferDismissed: Country[];
  /** Sectores de Brasil (macrorregiones del IBGE) que se quieren tener sin conexión; Brasil se baja por sectores (ver `modules/emergency/sectors.ts`). */
  brSectors: BrSector[];
  /** Sectores de Brasil que la persona borró a mano: la detección por ubicación no los vuelve a bajar sola. */
  brSectorsDeclined: BrSector[];
  /** Países para los que dijiste «No, gracias» a la oferta de bajar mapas sin conexión al llegar. */
  mapOfferDismissed: Country[];
  /** Última actividad elegida en Entrenamiento. */
  trainingKind: WorkoutKind;
  /** Última elección en «¿Qué vas a grabar?»: '' (solo el recorrido), una actividad o `v:<vehículo>`. */
  recordChoice: string;
  /** Lee en voz alta el tiempo y el ritmo al cerrar cada kilómetro. */
  trainingVoice: boolean;
  /** Cuenta regresiva antes de empezar a grabar una sesión (segundos; 0 = sin cuenta). */
  trainingCountdownS: number;
  /**
   * Banda de pulso por Bluetooth (perfil estándar de frecuencia cardíaca): la última conectada, para reconectarla sola. En la APK el id es
   * la dirección de la banda; en la web, el identificador que da el navegador.
   */
  hrBand: { id: string; name: string } | null;
  /** Pulso máximo y en reposo para las zonas (null: el máximo se estima por la edad de la ficha «Yo» y sin reposo). */
  hrMax: number | null;
  hrRest: number | null;
  /**
   * Lo que la app calcula sola cuando no se cargaron hrMax ni hrRest: el máximo más alto que la banda midió en una sesión (sostenido unos
   * 5 s) y el reposo más bajo medido en «Pulso en vivo» (un minuto seguido), con su fecha (se renueva a los 30 días).
   */
  hrMaxSeen: number | null;
  hrRestSeen: number | null;
  hrRestSeenAt: string | null;
  /** Seguimiento en vivo en curso (ver modules/training/liveShare.ts): el código solo sirve para mandar posiciones y cortar ese enlace, que vence. */
  liveShare: { id: string; url: string; token: string; expiresAt: string; name: string; sentSeg: number; sentPt: number; lastSentAt: number | null; failing: boolean } | null;
  /** Equipo de entrenamiento (zapatillas, bici, bote) y su desgaste, también en el Inventario: se puede ocultar si no se usa. */
  trainingGear: boolean;
  /** Altura (cm) para el IMC cuando no hay ficha médica propia donde guardarla. */
  heightCm: number | null;
  /** Objetivos de la semana en Entrenamiento (0 = sin objetivo). */
  trainingGoals: { distanceKm: number; minutes: number; sessions: number };
  /** Tamaño de letra del visor de la biblioteca (%). */
  readerFontPct: number;
}

export type GardenZone = 'pampeana' | 'nea' | 'noa' | 'cuyo' | 'patagoniaNorte' | 'patagoniaSur' | 'vallesBolivia' | 'tropicoBolivia' | 'sierraPeru';

export type FirstAidEnv = 'city' | 'wild';
/** Sectores de Brasil: las cinco macrorregiones del IBGE. */
export type BrSector = 'sul' | 'sudeste' | 'centro-oeste' | 'nordeste' | 'norte';
export type Country = 'AR' | 'CL' | 'UY' | 'BO' | 'PE' | 'PY' | 'BR';
export const COUNTRIES: Country[] = ['AR', 'CL', 'UY', 'BO', 'PE', 'PY', 'BR'];

/**
 * Los países agrupados por continente, para mostrarlos en marcos separados en Ajustes. Hoy solo hay América del Sur; para sumar otro continente
 * se agrega un grupo acá y su nombre en `country.continent.<id>` de los idiomas. Dentro de cada marco los países van en orden alfabético
 * (ver `CountryPackPicker`).
 */
export const CONTINENTS: { id: 'southAmerica'; countries: Country[] }[] = [{ id: 'southAmerica', countries: COUNTRIES }];

/**
 * Por la zona horaria del dispositivo (Chile, Uruguay, Bolivia, Perú, Paraguay y Brasil tienen la suya); si no, Argentina. Brasil se detecta por el
 * NOMBRE de la zona y no por el desfase: `America/Sao_Paulo` tiene el mismo desfase que Argentina y Uruguay, y `America/Rio_Branco` el mismo que Perú.
 */
const BRAZIL_ZONES =
  /^America\/(Sao_Paulo|Bahia|Belem|Fortaleza|Recife|Maceio|Araguaina|Santarem|Cuiaba|Campo_Grande|Manaus|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Noronha)$/;

export function detectCountry(): Country {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  if (/^America\/(Santiago|Punta_Arenas)$|^Pacific\/Easter$/.test(zone)) return 'CL';
  if (zone === 'America/Montevideo') return 'UY';
  if (zone === 'America/La_Paz') return 'BO';
  if (zone === 'America/Lima') return 'PE';
  if (zone === 'America/Asuncion') return 'PY';
  if (BRAZIL_ZONES.test(zone)) return 'BR';
  return 'AR';
}

export interface MapLayers {
  hillshade: boolean;
  contours: boolean;
  /** Mis waypoints y rutas. */
  mine: boolean;
  /** Tracks importados (GPX). */
  tracks: boolean;
  /** Riesgo de avalancha por pendiente (con los colores del inclinómetro), calculado con la elevación descargada. */
  slope: boolean;
  /** Dentro del riesgo de avalancha: rayar las laderas cargadas por viento (recientes y habituales). */
  windLoad: boolean;
  /** Dentro del riesgo de avalancha: marcar en violeta los filos donde se pueden formar cornisas. */
  cornices: boolean;
  /** Senderos conocidos (rutas y senderos de montaña de OpenStreetMap, con el paquete del país). */
  trails: boolean;
  /** Relieve en 3D (el mapa se puede inclinar); apagado es el mapa plano. */
  terrain3d: boolean;
  /** Ecorregiones (RESOLVE 2017): relleno suave por ecorregión y su nombre. */
  ecoregions: boolean;
  /** Geología (unidades y edades, SEGEMAR en Argentina). Como la pendiente y las ecorregiones, pinta el mapa: solo una de las tres a la vez. */
  geology: boolean;
  /** Delitos registrados por zona (pendiente 18: hoy CABA en hexágonos de ~500 m, BA Data). Pinta el mapa: exclusiva con las otras áreas. */
  crime: boolean;
  /** Barrios populares (villas, asentamientos y conjuntos habitacionales: RENABAP, BA Data y OSM). Solo el contorno: se suma a las demás. */
  popular: boolean;
  /** Farmacias de turno ahora y las de 24 horas, de los calendarios de los Colegios (pendiente 22, etapa 5). Puntos: se suma a las demás. */
  pharmacies: boolean;
  /** Zonas restringidas (pendiente 32): hoy la subcapa Drones de Argentina (aeródromos, helipuertos y áreas protegidas). Se suma a las demás. */
  restricted: boolean;
}

/** Capas del Mapa de Meteorología. Las que usan internet solo se descargan si están prendidas. */
export interface WeatherMapLayers {
  /** Círculos de 10, 20 y 30 km alrededor de mi ubicación (siempre disponibles, vengan o no los rayos). */
  rings: boolean;
  satellite: boolean;
  radar: boolean;
  regionWeather: boolean;
  earthquakes: boolean;
  /** Alertas de GDACS: ciclones, inundaciones, sequías, incendios forestales y erupciones. */
  hazards: boolean;
  fires: boolean;
  volcanoes: boolean;
  waypoints: boolean;
  /** Lluvia estimada por el servidor propio con el infrarrojo del GOES-19 (toda la región, cada 10 min). */
  satRain: boolean;
  /** Rayos de los últimos minutos (GOES-19, desde el servidor propio). */
  lightning: boolean;
  /** Alertas oficiales de los servicios meteorológicos (SMN, DMC, INUMET), desde el servidor propio. */
  official: boolean;
  /** Ríos: las líneas (Natural Earth y OpenStreetMap) y sus estaciones de nivel (INA de Argentina, SENAMHI de Bolivia), pintadas según su estado. */
  rivers: boolean;
  /** Estaciones de mareas (cálculo en el teléfono). */
  tides: boolean;
  /** Oleaje frente a las costas (Open-Meteo Marine, modelo): altura de las olas en una grilla de puntos de mar. */
  waves: boolean;
  /**
   * Alertas biológicas, desde el servidor propio: cianobacterias en amarillo, naranja o rojo y bacterias fecales en playas (apta o
   * no apta) y enfermedades por mosquitos (InfoDengue), cada una con su subcapa (`bioLayers`). Prendida por defecto porque solo dibuja algo cuando hay dato al día.
   * Pensada para sumar otras (marea roja).
   */
  bio: boolean;
  /** Ozono total e índice UV del pronóstico de CAMS (Copernicus), desde el servidor propio; apagada por defecto. */
  ozone: boolean;
}

export interface BioLayers {
  /** Cianobacterias (bacteria amarilla, naranja o roja). */
  cyano: boolean;
  /** Bacterias fecales en playas (balneabilidad): ícono de caca verde (apta) o rojo (no apta). */
  fecal: boolean;
  /** Enfermedades por mosquitos (dengue, chikungunya y zika, InfoDengue): mosquito amarillo, naranja o rojo por municipio. */
  vector: boolean;
}

export type WeatherMapValue = 'temp' | 'rain' | 'wind';

export type NorthReference = 'true' | 'magnetic';
export type RedSchedule = 'off' | 'custom' | 'dusk';

export interface StarmapLayers {
  constellationLines: boolean;
  constellationNames: boolean;
  starNames: boolean;
  planets: boolean;
  guide: boolean;
  /** Escala de acimut y círculos de altura (vista de cámara). */
  grid: boolean;
}

export const LANGUAGES: Language[] = ['es', 'en', 'pt'];
export const THEMES: Theme[] = ['dark', 'light', 'red', 'saver'];
export const AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];

/** Por el idioma del navegador: español, portugués (de Brasil) o, para cualquier otro, inglés. */
export const languageFrom = (lang: string | null | undefined): Language => {
  const l = (lang ?? 'es').toLowerCase();
  if (l.startsWith('es')) return 'es';
  if (l.startsWith('pt')) return 'pt';
  return 'en';
};

/** El idioma del navegador de este dispositivo. */
export const detectLanguage = (): Language => languageFrom(globalThis.navigator?.language);

/** Servidor VikArg que viene cargado (se puede cambiar o vaciar en Ajustes). */
import { DEFAULT_SERVER_URL, renamedServer } from './serverName';
export { DEFAULT_SERVER_URL, OLD_SERVER_URL } from './serverName';

export const DEFAULT_SETTINGS: Settings = {
  language: detectLanguage(),
  theme: 'dark',
  systemBarRed: 1,
  showStatusBar: true,
  autoBackup: true,
  hideInRecents: false,
  firstUseAt: null,
  backupReminderSnoozedUntil: null,
  units: 'metric',
  autoLockMinutes: 5,
  emergencyOnLock: false,
  serverUrl: DEFAULT_SERVER_URL,
  serverDefaulted: true,
  weatherUrl: 'https://api.open-meteo.com',
  notificationsEnabled: false,
  notifyHour: 9,
  northReference: 'true',
  placeWaypointId: null,
  rainAlertsHere: false,
  dailySummary: false,
  dailySummaryHour: 21,
  stepGoal: 7500,
  dailyForecast: true,
  pressureAlerts: false,
  serverLocation: true,
  updateNotices: true,
  hazardNotices: true,
  redSchedule: 'off',
  redFrom: '21:00',
  redTo: '07:00',
  duskPlace: null,
  starmapRed: true,
  starmapLayers: { constellationLines: true, constellationNames: true, starNames: true, planets: true, guide: true, grid: true },
  weatherMapLayers: { rings: true, satellite: true, radar: false, regionWeather: true, official: true, earthquakes: true, hazards: true, fires: false, volcanoes: true, waypoints: true, satRain: true, lightning: true, rivers: false, tides: false, waves: false, bio: true, ozone: false },
  weatherMapValue: 'temp',
  weatherMapOzone: 'uv',
  weatherMapQuickRef: true,
  weatherMapSpeed: 1,
  fireHighOnly: false,
  bioLayers: { cyano: true, fecal: true, vector: true },
  mapSource: 'auto',
  mapLayers: { hillshade: true, contours: true, mine: true, tracks: true, slope: false, windLoad: true, cornices: true, terrain3d: false, ecoregions: false, geology: false, trails: true, crime: false, popular: false, pharmacies: false, restricted: false },
  mapCrimeKind: 'violent',
  mapRestrictedKind: 'drones',
  snowlineManual: null,
  snowlineFallback: 1500,
  trackFollowView: 'drawing',
  gotoView: null,
  followSound: true,
  firstStepsDone: false,
  androidAppHintDone: false,
  fireProvince: '',
  trackDrawingRotate: false,
  guideVoice: false,
  guideVoiceAnswer: false,
  guideVoiceRate: 0.95,
  guideVoiceVolume: 1,
  firstAidEnv: 'city',
  country: detectCountry(),
  gardenZone: null,
  gardenLastFrost: null,
  gardenFrostAlerts: true,
  gardenWaterAlerts: true,
  gardenWateredAt: {},
  knotsLearned: [],
  dismissedNotices: [],
  mapTracksMode: 'auto',
  mapTracksChosen: [],
  mapImportedShow: true,
  carVoice: true,
  carRadar: true,
  carLights: true,
  detectedCountry: null,
  detectedNear: [],
  countryOfferDismissed: [],
  brSectors: [],
  brSectorsDeclined: [],
  mapOfferDismissed: [],
  trainingKind: 'walk',
  recordChoice: '',
  trainingVoice: false,
  trainingCountdownS: 0,
  hrBand: null,
  hrMax: null,
  hrRest: null,
  hrMaxSeen: null,
  hrRestSeen: null,
  hrRestSeenAt: null,
  liveShare: null,
  trainingGear: true,
  heightCm: null,
  trainingGoals: { distanceKm: 0, minutes: 0, sessions: 0 },
  readerFontPct: 100,
};

const SETTINGS_KEY = 'app';

interface SettingsState {
  settings: Settings;
  loaded: boolean;
  load: () => Promise<void>;
  update: (changes: Partial<Settings>) => Promise<void>;
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  async load() {
    const stored = (await db.settings.get(SETTINGS_KEY))?.value as Partial<Settings> | undefined;
    // Mezclar con los valores por defecto permite agregar ajustes nuevos sin migración.
    set({
      settings: {
        ...DEFAULT_SETTINGS,
        ...stored,
        // Capas nuevas del mapa estelar aparecen activadas aunque ya haya preferencias guardadas.
        starmapLayers: { ...DEFAULT_SETTINGS.starmapLayers, ...stored?.starmapLayers },
        weatherMapLayers: { ...DEFAULT_SETTINGS.weatherMapLayers, ...stored?.weatherMapLayers },
        trainingGoals: { ...DEFAULT_SETTINGS.trainingGoals, ...stored?.trainingGoals },
        mapLayers: { ...DEFAULT_SETTINGS.mapLayers, ...stored?.mapLayers },
        bioLayers: { ...DEFAULT_SETTINGS.bioLayers, ...stored?.bioLayers },
        // Quien ya tenía la app sin servidor recibe el que viene cargado, una sola vez:
        // si después lo vacía a propósito, queda vacío.
        ...(stored && !stored.serverDefaulted && !stored.serverUrl ? { serverUrl: DEFAULT_SERVER_URL } : {}),
        // El servidor de siempre con su nombre nuevo; otro servidor cargado a mano no se toca.
        ...(stored?.serverUrl ? { serverUrl: renamedServer(stored.serverUrl) } : {}),
        serverDefaulted: true,
        firstUseAt: stored?.firstUseAt ?? new Date().toISOString(),
      },
      loaded: true,
    });
    // La fecha del primer uso se guarda enseguida: si no, cada arranque volvería a ser «el primer día» y el aviso de backup nunca llegaría.
    if (!stored?.firstUseAt) await db.settings.put({ key: SETTINGS_KEY, value: get().settings });
  },
  async update(changes) {
    const settings = { ...get().settings, ...changes };
    set({ settings });
    await db.settings.put({ key: SETTINGS_KEY, value: settings });
  },
}));
