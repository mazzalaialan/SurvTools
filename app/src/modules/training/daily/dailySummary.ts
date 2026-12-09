import { Capacitor, registerPlugin } from '@capacitor/core';
import { i18n } from '@/core/i18n/i18n';
import { useSettings } from '@/core/settings/settings';
import type { Waypoint } from '@/core/model/types';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { cachedForecast, placeKey } from '@/modules/weather/cache';
import type { Forecast } from '@/modules/weather/forecast';
import { ownUrl } from '@/modules/weather/omFetch';
import { homeWaypoint } from '@/modules/waypoints/roles';
import { useWaypoints } from '@/modules/waypoints/store';

/**
 * Resumen del día (pedido del dueño, 2026-12-08): a la hora elegida (21 por defecto, hora del teléfono) una notificación con los pasos del
 * día que juntó Health Connect (reloj y teléfono) contra la meta (7.500 por defecto). Lo hace el lado nativo con la app cerrada
 * (android/…/DailySummary.java): acá solo se le pasan el ajuste y los textos ya traducidos. Solo en la APK de Android 14 o más nuevo.
 * Etapa 2: hora y meta elegibles, y respaldo con el contador del teléfono si Health Connect falla o da 0 (PhoneSteps.java). La meta se
 * cumple o no hasta las 00 (aunque el aviso sea antes): a la medianoche el teléfono cierra el día en el historial `days`, para la racha.
 * Etapa 4: «Mañana en casa» (HomeForecast.java): la mínima, la máxima y la alerta vigente en el waypoint con el rol «Casa», que el lado
 * nativo baja a la hora del aviso (decisión del dueño, 2026-12-09); sin red, el último pronóstico guardado en la app.
 */

export interface DailySummaryStatus {
  enabled: boolean;
  /** Próxima alarma (ms) o 0. */
  nextAt: number;
  /** Última corrida (ms) o 0; pasos -1 si no se pudieron leer, con el motivo en `lastError`. */
  lastRun: number;
  lastSteps: number;
  lastError: string | null;
  /** El número salió del contador del teléfono (Health Connect falló o dio 0). */
  lastPhone?: boolean;
  /** Lo último que dijo del clima de mañana ("" si nada). */
  lastWeather?: string;
  /** Días cerrados a la medianoche, JSON `{"AAAA-MM-DD": [pasos, 1 si del teléfono, meta]}` (DayLog.java): base de la racha. */
  days?: string;
}

interface DailySummaryPlugin {
  configure(o: {
    enabled: boolean;
    hour: number;
    goal: number;
    heightCm: number;
    lang: string;
    channel: string;
    title: string;
    body: string;
    bodyFailed: string;
    fromPhone: string;
    distance: string;
    streak: string;
    streakAtRisk: string;
  } & Partial<HomeForecastConfig>): Promise<DailySummaryStatus>;
  seedDays(o: { days: Record<string, [number, number]> }): Promise<DailySummaryStatus>;
  test(o: { seconds: number }): Promise<void>;
  status(): Promise<DailySummaryStatus>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<DailySummaryPlugin>('DailySummary') : null;

export const dailySummaryNative = plugin !== null;

/** Lo que el lado nativo necesita para «Mañana en casa» (ver HomeForecast.java). Los textos llevan {place}, {min}, {max}, etc. */
export interface HomeForecastConfig {
  fcOn: boolean;
  fcFahrenheit: boolean;
  fcPlace: string;
  /** JSON con las direcciones del pronóstico en orden: servidor propio y Open-Meteo público. */
  fcUrls: string;
  fcAlertsUrl: string;
  /** Respaldo sin red: `{"fetchedLabel": "7/12", "days": {"AAAA-MM-DD": [mín, máx]}}` o "". */
  fcCache: string;
  fcLine: string;
  fcOld: string;
  fcAlert: string;
  fcAlertMore: string;
  fcNoAlert: string;
}

/** Al teléfono le alcanza la celda de ~1 km (como los avisos de lluvia): no se guarda ni se manda la casa exacta. */
const coarse = (x: number) => Math.round(x * 100) / 100;

/** Pronóstico de mañana para la casa: solo mínima y máxima de tres días, liviano para bajar con la app cerrada. */
export function homeForecastUrls(home: Pick<Waypoint, 'lat' | 'lon' | 'alt'>, weatherUrl: string, serverUrl: string): { forecast: string[]; alerts: string } {
  const lat = coarse(home.lat), lon = coarse(home.lon);
  const params = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '3',
  });
  // La altura de la casa corrige la temperatura (Open-Meteo usa la de su malla si no).
  if (typeof home.alt === 'number' && Number.isFinite(home.alt) && home.alt > -400 && home.alt < 8900) params.set('elevation', String(Math.round(home.alt)));
  const pub = `${weatherUrl.trim().replace(/\/+$/, '')}/v1/forecast?${params}`;
  const own = ownUrl(pub, serverUrl);
  const server = serverUrl.trim().replace(/\/+$/, '');
  return {
    forecast: own ? [own, pub] : [pub],
    alerts: server ? `${server}/api/alerts/at?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}` : '',
  };
}

/** El respaldo sin red: mínima y máxima de cada día del último pronóstico guardado para la casa, con la fecha en que se bajó. */
export function forecastCache(f: Forecast | null, lang: string): string {
  if (!f?.daily.length) return '';
  const days = Object.fromEntries(f.daily.map((d) => [d.date, [d.min, d.max]]));
  const fetchedLabel = new Date(f.fetchedAt).toLocaleDateString(lang, { day: 'numeric', month: 'numeric' });
  return JSON.stringify({ fetchedLabel, days });
}

/** La parte de «Mañana en casa» de configure, o null si todavía no se leyeron los waypoints (queda la que tenía el teléfono). */
async function homeForecastConfig(language: string): Promise<HomeForecastConfig | null> {
  const wps = useWaypoints.getState();
  if (!wps.loaded) return null;
  const { dailyForecast, weatherUrl, serverUrl, units } = useSettings.getState().settings;
  const t = i18n.t.bind(i18n);
  const home = homeWaypoint(wps.waypoints.values());
  const urls = home ? homeForecastUrls(home, weatherUrl, serverUrl) : null;
  let cache = '';
  if (home) cache = forecastCache(await cachedForecast(placeKey(home.lat, home.lon)).catch(() => null), language);
  return {
    fcOn: dailyForecast && home !== null,
    fcFahrenheit: units === 'imperial',
    fcPlace: home?.name.slice(0, 60) ?? '',
    fcUrls: urls ? JSON.stringify(urls.forecast) : '',
    fcAlertsUrl: urls?.alerts ?? '',
    fcCache: cache,
    fcLine: t('dailySummary.fcLine'),
    fcOld: t('dailySummary.fcOld'),
    fcAlert: t('dailySummary.fcAlert'),
    fcAlertMore: t('dailySummary.fcAlertMore'),
    fcNoAlert: t('dailySummary.fcNoAlert'),
  };
}

/** Pasa al lado nativo el ajuste y los textos en el idioma actual. Se llama al arrancar la app y al cambiar el ajuste. */
export async function syncDailySummary(): Promise<DailySummaryStatus | null> {
  if (!plugin) return null;
  const { dailySummary, dailySummaryHour, stepGoal } = useSettings.getState().settings;
  const t = i18n.t.bind(i18n);
  const heightCm = myHeightCm() ?? 0;
  const language = i18n.language === 'pt' ? 'pt-BR' : i18n.language;
  return plugin.configure({
    enabled: dailySummary,
    hour: dailySummaryHour,
    goal: stepGoal,
    heightCm,
    lang: language,
    channel: t('dailySummary.channel'),
    title: t('dailySummary.title'),
    // {steps}, {pct} y {goal} los completa el lado nativo, con los números en el formato del idioma.
    body: t('dailySummary.body'),
    bodyFailed: t('dailySummary.bodyFailed'),
    fromPhone: t('dailySummary.fromPhone'),
    // {km}, {n} y {left} también los completa el lado nativo (etapa 3: distancia por la altura y racha).
    distance: t('dailySummary.distance'),
    streak: t('dailySummary.streak'),
    streakAtRisk: t('dailySummary.streakAtRisk'),
    ...(await homeForecastConfig(language)),
  });
}

/** La casa como la ve el resumen: si cambia (se elige otra, se mueve, se renombra) o terminan de cargarse los waypoints, se vuelve a pasar. */
const homeSignature = (): string => {
  const s = useWaypoints.getState();
  const h = s.loaded ? homeWaypoint(s.waypoints.values()) : null;
  return s.loaded ? (h ? `${h.id}|${coarse(h.lat)}|${coarse(h.lon)}|${h.alt}|${h.name}` : '-') : '';
};

if (plugin) {
  let last = homeSignature();
  useWaypoints.subscribe(() => {
    const now = homeSignature();
    if (now === last) return;
    last = now;
    if (useSettings.getState().settings.dailySummary) void syncDailySummary().catch(() => undefined);
  });
}

export const dailySummaryStatus = async (): Promise<DailySummaryStatus | null> => (plugin ? plugin.status().catch(() => null) : null);

/** Un resumen de prueba dentro de un minuto, para cerrar la app y ver que llega. */
export const testDailySummary = async (): Promise<void> => plugin?.test({ seconds: 60 });

/** La altura de la persona (cm): la de su ficha médica propia o, sin ficha, la de Ajustes (la misma que usa Peso). */
export function myHeightCm(): number | null {
  const me = [...useMedical.getState().profiles.values()].find((p) => p.isMe);
  return me?.heightCm ?? useSettings.getState().settings.heightCm ?? null;
}

/** Completa el historial nativo de la racha con los días de Health Connect que falten (no pisa los cerrados a la medianoche). */
export const seedDailyDays = async (days: Record<string, [number, number]>): Promise<DailySummaryStatus | null> =>
  plugin && Object.keys(days).length > 0 ? plugin.seedDays({ days }).catch(() => null) : null;
