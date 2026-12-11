/**
 * Texto de las notificaciones. Lo usa el service worker, que no carga
 * i18next: por eso los textos viven acá y no en locales/*.json.
 */

export interface AlertSummary {
  itemName: string;
  kind: 'expiry' | 'capacity' | 'shortage' | 'minStock' | string;
  dueDate: string | null;
}

type Lang = 'es' | 'en' | 'pt';

/** Zona horaria de las horas que dicen los avisos: en la app, la del teléfono; el servidor arma el texto con la de cada dispositivo (`inTimeZone`). */
let zone: string | undefined;
export function inTimeZone<T>(timeZone: string, fn: () => T): T {
  const prev = zone;
  zone = timeZone;
  try {
    return fn();
  } finally {
    zone = prev;
  }
}

/**
 * Los faltantes de un botiquín viajan como `artículo␟botiquín` en el nombre del artículo (separador U+001F): así el aviso se agrupa
 * («Faltan 12 artículos en Botiquín del auto») sin cambiar el formato del índice ni lo que acepta el servidor, que guarda el nombre tal cual.
 */
export const KIT_SEPARATOR = '\u001f';
/** El servidor junta los faltantes de un botiquín en una fila con la cantidad: `artículo␟botiquín␞N` (server/src/alertPayload.ts). */
export const COUNT_SEPARATOR = '\u001e';

const TEXT = {
  es: {
    title: (n: number) => (n === 1 ? '1 alerta pendiente' : `${n} alertas pendientes`),
    expired: 'vencido',
    today: 'vence hoy',
    on: (d: string) => `vence el ${d}`,
    capacity: 'por agotarse',
    shortage: 'falta stock según tus recomendaciones',
    minStock: 'debajo del stock mínimo',
    kitMissing: (n: number, kit: string) => (n === 1 ? `Falta 1 artículo en ${kit}` : `Faltan ${n} artículos en ${kit}`),
    more: (n: number) => `y ${n} más`,
    pushGenericBody: 'Tenés avisos nuevos',
    testTitle: 'Herramientas de Supervivencia por VikArg',
    testBody: 'Las notificaciones funcionan correctamente.',
    here: 'Donde estás',
    rainSoon: (min: number, place: string) => `Lluvia en unos ${min} min · ${place}`,
    rainSoonAt: (time: string, place: string) => `Lluvia a las ${time} · ${place}`,
    rainSoonAtIn: (time: string, min: number, place: string) => `Lluvia a las ${time} (en unos ${min} min) · ${place}`,
    rainStopped: (place: string) => `Dejó de llover · ${place}`,
    raining: (place: string) => `Está lloviendo · ${place}`,
    rainStronger: (place: string) => `La lluvia se intensifica · ${place}`,
    rainBody: (mm: string) => `Se esperan ${mm} mm en las próximas 2 horas.`,
    rainObserved: (rate: string) => `El satélite ve lluvia de unos ${rate} mm/h ahora (estimación por infrarrojo, orientativa).`,
    lastFix: (ago: string) => `Según tu última ubicación conocida (${ago}).`,
    lightning: (km: number, dir: string, place: string) => `Rayos a ${km} km al ${dir} · ${place}`,
    lightningBody: 'Buscá refugio: un edificio o un auto cerrado. Alejate de árboles, alambrados y lugares altos. Detectado por satélite (±8 km).',
    dirs: ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'],
    informative: 'Aviso informativo, no oficial: las alertas oficiales son del servicio meteorológico de cada país (en Argentina, el SMN).',
    updateTap: 'Tocá para abrir la app y actualizarla.',
    quake: (mag: string, km: number, dir: string, place: string) => `Sismo de magnitud ${mag} a ${km} km al ${dir} · ${place}`,
    quakeBody: (where: string) => `${where}. Datos de USGS (Servicio Geológico de EE. UU.), sin revisar por el organismo sismológico de tu país (en Argentina, el INPRES).`,
    tsunami: 'USGS indica posible tsunami: si estás cerca de la costa, alejate y buscá un lugar alto.',
    hazard: (kind: string, km: number, dir: string, place: string) => `${kind} a ${km} km al ${dir} · ${place}`,
    hazardKinds: { TC: 'Ciclón tropical', FL: 'Inundación', WF: 'Incendio forestal', VO: 'Erupción volcánica' },
    hazardBody: (name: string, level: string) => `${name}. Alerta ${level} de GDACS (ONU y Comisión Europea).`,
    levels: { Green: 'verde', Orange: 'naranja', Red: 'roja' },
    hazardInformative: 'Aviso informativo, no oficial: seguí las indicaciones de los organismos oficiales de tu país (protección civil, servicio meteorológico y sismológico).',
    hazardStock: (places: string) => `Tenés reserva cerca: ${places}. Si podés, ponela a resguardo.`,
    volcano: (name: string, level: string, km: number, dir: string, place: string) => `Volcán ${name}: alerta técnica ${level} · a ${km} km al ${dir} de ${place}`,
    volcanoBody: 'Según el Observatorio Argentino de Vigilancia Volcánica (OAVV, SEGEMAR). Tocá para ver el reporte. Seguí las indicaciones de Protección Civil de tu país.',
    volcanoBodyCENVUL: 'Según el Centro Vulcanológico Nacional del Instituto Geofísico del Perú (CENVUL). Tocá para ver el reporte. Seguí las indicaciones de Defensa Civil (INDECI).',
    sources: { INMET: 'INMET', SENAMHI_BO: 'SENAMHI Bolivia', SENAMHI_PE: 'SENAMHI Perú', SIGMET: 'SIGMET' } as Record<string, string>,
    volcanoLevels: { yellow: 'amarilla', orange: 'naranja', red: 'roja' },
    tsunamiTitle: { 1: (c: string) => `Tsunami: olas de 0,3 a 1 m en la costa de ${c}`, 2: (c: string) => `Tsunami: olas de 1 a 3 m en la costa de ${c}`, 3: (c: string) => `Tsunami: olas de más de 3 m en la costa de ${c}` },
    tsunamiPossible: (c: string) => `Posible tsunami en la costa de ${c}`,
    tsunamiEnded: 'Terminó la amenaza de tsunami',
    tsunamiQuake: (mag: string, where: string) => `Sismo de magnitud ${mag} en ${where}.`,
    tsunamiEta: (place: string, when: string) => `Primera ola estimada en ${place}: ${when} (puede no ser la más grande).`,
    tsunamiAdvice: { 1: 'Salí del agua y alejate de la playa, los muelles y las desembocaduras.', 2: 'Alejate de la costa ya: subí a un lugar alto o andá tierra adentro, sin esperar a ver el mar.' },
    tsunamiSource: 'Boletín del Centro de Alerta de Tsunamis del Pacífico (PTWC, NOAA) para las autoridades de cada país. Aviso informativo, no oficial: seguí las indicaciones de las autoridades de tu país.',
    tsunamiEndedBody: (where: string) => `El PTWC (NOAA) dio por terminada la amenaza por el sismo en ${where}. Puede haber corrientes fuertes por horas: volvé a la costa cuando lo digan las autoridades locales.`,
    countries: { CHILE: 'Chile', PERU: 'Perú', ECUADOR: 'Ecuador', COLOMBIA: 'Colombia', PANAMA: 'Panamá', MEXICO: 'México' } as Record<string, string>,
    spaceTitle: {
      G: (l: number) => `Tormenta geomagnética ${['', '', '', 'fuerte', 'severa', 'extrema'][l]} (G${l}) en curso`,
      R: (l: number) => `Apagón de radio ${['', '', '', 'fuerte', 'severo', 'extremo'][l]} (R${l}) por una erupción solar`,
      Gwatch: (l: number, day: string) => `Tormenta geomagnética ${['', '', '', 'fuerte', 'severa', 'extrema'][l]} (G${l}) pronosticada para el ${day}`,
    },
    spaceBody: {
      G: 'El GPS puede dar errores de decenas de metros o perder la señal, y la radio HF anda mal o se corta. Puede haber auroras muy al norte de lo habitual y cortes de luz.',
      R: 'La radio HF (onda corta, radioaficionados, BLU marina) se corta en el lado del planeta donde es de día, por una hora o más. El GPS puede dar errores.',
    },
    spaceAdvice: 'Llevá mapa y brújula, marcá los puntos clave a mano y usá VHF o UHF para hablar cerca.',
    spaceSource: 'Escalas del Centro de Predicción del Clima Espacial (SWPC, NOAA). Aviso informativo, no oficial.',
    airTitle: { 1: (p: string) => `Aire insalubre en ${p}`, 2: (p: string) => `Aire muy insalubre en ${p}`, 3: (p: string) => `Aire peligroso en ${p}` },
    airCause: { smoke: 'por humo de incendios o contaminación', dust: 'por polvo en el aire' },
    airBody: (pm: string, when: string, cause: string) => `PM2.5 de ${pm} µg/m³ de promedio en 24 horas desde el ${when}, ${cause}.`,
    airAdvice: { 1: 'Evitá el esfuerzo al aire libre; los chicos, los mayores y quien tenga asma o problemas del corazón, quédense adentro.', 2: 'Quedate adentro con puertas y ventanas cerradas; si salís, usá un barbijo N95 o FFP2 bien ajustado. Asma o problemas del corazón: tené a mano la medicación.' },
    airSource: 'Pronóstico del modelo CAMS (Copernicus) por Open-Meteo, cortes de 24 horas de la EPA. Es un modelo, no una medición. Aviso informativo, no oficial.',
    floodTitle: { 1: (place: string, day: string) => `Crecida pronosticada cerca de ${place} desde el ${day.replace(',', '')}`, 2: (place: string, day: string) => `Crecida grande pronosticada cerca de ${place} desde el ${day.replace(',', '')}` },
    floodBody: (peak: string, today: string | null, q: string, years: number, km: string, dir: string) =>
      `El río a ${km} km al ${dir} llegaría a ${peak} m³/s${today ? ` (hoy ${today})` : ''}: más que una crecida de cada ${years} años (${q} m³/s).`,
    floodAdvice: 'Alejá de la orilla y de los bajos lo que no quieras perder, revisá por dónde salir si el agua corta el camino y no acampes junto al río.',
    floodSource: 'Pronóstico del modelo GloFAS (Copernicus) por Open-Meteo; el umbral es una estimación propia con la serie del modelo. No modela bien los ríos con represas ni los arroyos chicos. Aviso informativo, no oficial: seguí las indicaciones de Defensa Civil.',
    river: (river: string, station: string, level: string, status: string, km: string, dir: string, place: string) => `${river} en ${station}: ${level} m, ${status} · a ${km} km al ${dir} de ${place}`,
    riverStates: { attention: (m: string) => `sobre el nivel de atención (${m} m)`, alert: (m: string) => `sobre el nivel de alerta (${m} m)`, evac: (m: string) => `sobre el nivel de evacuación (${m} m)`, low: (m: string) => `en aguas bajas (bajo ${m} m)` },
    riverForecast: (river: string, station: string, status: string, when: string, km: string, dir: string, place: string) => `Pronóstico: ${river} en ${station} llegaría ${status} el ${when} · a ${km} km al ${dir} de ${place}`,
    riverForecastStates: { attention: (m: string) => `al nivel de atención (${m} m)`, alert: (m: string) => `al nivel de alerta (${m} m)`, evac: (m: string) => `al nivel de evacuación (${m} m)`, low: (m: string) => `a aguas bajas (bajo ${m} m)` },
    riverForecastBody: (level: string) => `Altura prevista: ${level} m. Pronóstico del INA (Alerta Hidrológico), puede cambiar con la lluvia. Aviso informativo, no oficial: seguí las indicaciones de Defensa Civil y de Prefectura. Tocá para ver el pronóstico.`,
    riverBodyBR: (at: string) => `Medido ${at}. Dato de la ANA (telemetría) con las cotas del SGB/CPRM. Aviso informativo, no oficial: seguí las indicaciones de la Defesa Civil (199). Tocá para ver los niveles.`,
    riverStatesBR: { attention: (m: string) => `sobre la cota de atención (${m} m)`, alert: (m: string) => `sobre la cota de alerta (${m} m)`, evac: (m: string) => `sobre la cota de inundación (${m} m)` },
    cyano: (level: string, point: string, area: string, km: string, dir: string, place: string) => `Cianobacterias en ${level} en ${point} (${area}), a ${km} km al ${dir} de ${place}`,
    cyanoLevels: { orange: 'naranja', red: 'rojo' },
    cyanoBody: (date: string, source: string) => `Bandera sanitaria: no te metas al agua ni dejes que entren chicos ni animales, y no la tomes (hervirla no sirve). Dato del ${date}, de ${source}. Aviso informativo, no oficial: confirmá en el sitio del organismo. Tocá para ver el detalle.`,
    cyanoSources: { pba: 'el cianosemáforo de la Provincia de Buenos Aires', montevideo: 'la Intendencia de Montevideo', aic: 'la AIC (pronóstico del embalse)', uruguay: 'el Ministerio de Ambiente de Uruguay' },
    riverBody: (at: string) => `Medido ${at}. Dato del INA (Alerta Hidrológico). Aviso informativo, no oficial: seguí las indicaciones de Defensa Civil y de Prefectura. Tocá para ver los niveles.`,
    official: (source: string, headline: string) => `${source}: ${headline}`,
    officialWhere: (places: string) => `Incluye ${places}.`,
    officialHere: 'tu ubicación',
    officialValid: (from: string, to: string) => `Rige desde ${from} hasta ${to}.`,
    officialFooter: (sender: string) => `Alerta oficial de ${sender}. Tocá para ver la zona y las indicaciones.`,
    severities: { Extreme: 'extrema', Severe: 'severa', Moderate: 'moderada', Minor: 'leve', Unknown: '' },
    gardenFrost: (when: string, min: number) => `Helada ${when}: mínima de ${min} °C`,
    gardenFrostBody: (crops: string, place: string | null) => `Tapá ${crops}${place ? ` (${place})` : ''}.`,
    gardenTonight: 'esta noche',
    farmHeat: (place: string | null, temp: number) => `Calor mañana${place ? ` en ${place}` : ''}: ${temp} °C`,
    farmCold: (place: string | null, temp: number) => `Frío mañana${place ? ` en ${place}` : ''}: ${temp} °C`,
    farmIth: (place: string | null, v: number) => `Estrés por calor mañana${place ? ` en ${place}` : ''}: ITH ${v}`,
    farmBody: (species: string) => `Pasa el límite de: ${species}. Aviso informativo, según el pronóstico. Tocá para ver qué hacer.`,
    gardenWater: (place: string | null) => `Hay que regar la huerta${place ? ` · ${place}` : ''}`,
    gardenWaterBody: (mm: number, rain: number) => `Al suelo le faltan unos ${mm} mm (llovieron ${rain} mm en 10 días).`,
    gardenTasks: (n: number) => (n === 1 ? 'Huerta: 1 tarea para hoy' : `Huerta: ${n} tareas para hoy`),
  },
  en: {
    title: (n: number) => (n === 1 ? '1 pending alert' : `${n} pending alerts`),
    expired: 'expired',
    today: 'expires today',
    on: (d: string) => `expires ${d}`,
    capacity: 'running low',
    shortage: 'short of your recommended stock',
    minStock: 'below minimum stock',
    kitMissing: (n: number, kit: string) => (n === 1 ? `1 item missing in ${kit}` : `${n} items missing in ${kit}`),
    more: (n: number) => `and ${n} more`,
    pushGenericBody: 'You have new alerts',
    testTitle: 'Survival Tools By VikArg',
    testBody: 'Notifications are working.',
    here: 'Where you are',
    rainSoon: (min: number, place: string) => `Rain in about ${min} min · ${place}`,
    rainSoonAt: (time: string, place: string) => `Rain at ${time} · ${place}`,
    rainSoonAtIn: (time: string, min: number, place: string) => `Rain at ${time} (in about ${min} min) · ${place}`,
    rainStopped: (place: string) => `The rain stopped · ${place}`,
    raining: (place: string) => `It's raining · ${place}`,
    rainStronger: (place: string) => `The rain is getting heavier · ${place}`,
    rainBody: (mm: string) => `${mm} mm expected in the next 2 hours.`,
    rainObserved: (rate: string) => `The satellite sees about ${rate} mm/h of rain now (infrared estimate, approximate).`,
    lastFix: (ago: string) => `Based on your last known location (${ago}).`,
    lightning: (km: number, dir: string, place: string) => `Lightning ${km} km ${dir} · ${place}`,
    lightningBody: 'Take shelter: a building or a closed car. Stay away from trees, wire fences and high ground. Detected by satellite (±8 km).',
    dirs: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'],
    informative: 'Informational, not official: official alerts come from each country\'s weather service (in Argentina, the SMN).',
    updateTap: 'Tap to open the app and update it.',
    quake: (mag: string, km: number, dir: string, place: string) => `Magnitude ${mag} earthquake ${km} km ${dir} · ${place}`,
    quakeBody: (where: string) => `${where}. Data from USGS, not reviewed by the national seismic agency.`,
    tsunami: 'USGS reports a possible tsunami: if you are near the coast, move away and to high ground.',
    hazard: (kind: string, km: number, dir: string, place: string) => `${kind} ${km} km ${dir} · ${place}`,
    hazardKinds: { TC: 'Tropical cyclone', FL: 'Flood', WF: 'Wildfire', VO: 'Volcanic eruption' },
    hazardBody: (name: string, level: string) => `${name}. GDACS ${level} alert (UN and European Commission).`,
    levels: { Green: 'green', Orange: 'orange', Red: 'red' },
    hazardInformative: 'Informational, not official: follow the instructions of the official agencies.',
    hazardStock: (places: string) => `You have supplies nearby: ${places}. If you can, move them to safety.`,
    volcano: (name: string, level: string, km: number, dir: string, place: string) => `${name} volcano: ${level} technical alert · ${km} km ${dir} of ${place}`,
    volcanoBody: 'According to the Argentine Volcano Observatory (OAVV, SEGEMAR). Tap to see the report. Follow civil protection instructions.',
    volcanoBodyCENVUL: 'According to the National Volcano Center of the Geophysical Institute of Peru (CENVUL). Tap to see the report. Follow civil defense (INDECI) instructions.',
    sources: { INMET: 'INMET', SENAMHI_BO: 'SENAMHI Bolivia', SENAMHI_PE: 'SENAMHI Peru', SIGMET: 'SIGMET' } as Record<string, string>,
    volcanoLevels: { yellow: 'yellow', orange: 'orange', red: 'red' },
    tsunamiTitle: { 1: (c: string) => `Tsunami: 0.3 to 1 m waves on the coast of ${c}`, 2: (c: string) => `Tsunami: 1 to 3 m waves on the coast of ${c}`, 3: (c: string) => `Tsunami: waves over 3 m on the coast of ${c}` },
    tsunamiPossible: (c: string) => `Possible tsunami on the coast of ${c}`,
    tsunamiEnded: 'Tsunami threat over',
    tsunamiQuake: (mag: string, where: string) => `Magnitude ${mag} earthquake in ${where}.`,
    tsunamiEta: (place: string, when: string) => `First wave estimated at ${place}: ${when} (it may not be the largest).`,
    tsunamiAdvice: { 1: 'Get out of the water and away from beaches, piers and river mouths.', 2: 'Move away from the coast now: go to high ground or inland, without waiting to see the sea.' },
    tsunamiSource: 'Bulletin from the Pacific Tsunami Warning Center (PTWC, NOAA) for national authorities. Informative, not official: follow the instructions of your country’s authorities.',
    tsunamiEndedBody: (where: string) => `PTWC (NOAA) has ended the threat from the earthquake in ${where}. Strong currents may last for hours: go back to the coast when local authorities say so.`,
    countries: { CHILE: 'Chile', PERU: 'Peru', ECUADOR: 'Ecuador', COLOMBIA: 'Colombia', PANAMA: 'Panama', MEXICO: 'Mexico' } as Record<string, string>,
    spaceTitle: {
      G: (l: number) => `${['', '', '', 'Strong', 'Severe', 'Extreme'][l]} geomagnetic storm (G${l}) under way`,
      R: (l: number) => `${['', '', '', 'Strong', 'Severe', 'Extreme'][l]} radio blackout (R${l}) from a solar flare`,
      Gwatch: (l: number, day: string) => `${['', '', '', 'Strong', 'Severe', 'Extreme'][l]} geomagnetic storm (G${l}) forecast for ${day}`,
    },
    spaceBody: {
      G: 'GPS may be off by tens of meters or lose its fix, and HF radio may fade or drop out. Auroras may be seen much farther from the poles than usual, and power cuts are possible.',
      R: 'HF radio (shortwave, amateur, marine SSB) drops out on the sunlit side of the planet for an hour or more. GPS may be off.',
    },
    spaceAdvice: 'Carry a map and compass, note key points by hand and use VHF or UHF for short range.',
    spaceSource: 'Scales from the NOAA Space Weather Prediction Center (SWPC). Informative, not official.',
    airTitle: { 1: (p: string) => `Unhealthy air at ${p}`, 2: (p: string) => `Very unhealthy air at ${p}`, 3: (p: string) => `Hazardous air at ${p}` },
    airCause: { smoke: 'from wildfire smoke or pollution', dust: 'from airborne dust' },
    airBody: (pm: string, when: string, cause: string) => `24-hour average PM2.5 of ${pm} µg/m³ from ${when}, ${cause}.`,
    airAdvice: { 1: 'Avoid outdoor exertion; children, older people and anyone with asthma or heart problems should stay indoors.', 2: 'Stay indoors with doors and windows closed; if you go out, wear a well-fitted N95 or FFP2 mask. Asthma or heart problems: keep your medication at hand.' },
    airSource: 'Forecast from the CAMS model (Copernicus) via Open-Meteo, EPA 24-hour breakpoints. It is a model, not a measurement. Informational, not official.',
    floodTitle: { 1: (place: string, day: string) => `Flood forecast near ${place} from ${day}`, 2: (place: string, day: string) => `Major flood forecast near ${place} from ${day}` },
    floodBody: (peak: string, today: string | null, q: string, years: number, km: string, dir: string) =>
      `The river ${km} km ${dir} would reach ${peak} m³/s${today ? ` (today ${today})` : ''}: more than a once-every-${years}-years flood (${q} m³/s).`,
    floodAdvice: 'Move what you don’t want to lose away from the bank and low ground, check how to get out if water cuts the road, and don’t camp by the river.',
    floodSource: 'Forecast from the GloFAS model (Copernicus) via Open-Meteo; the threshold is our own estimate from the model’s series. Dammed rivers and small streams are not modeled well. Informational, not official: follow civil defense instructions.',
    river: (river: string, station: string, level: string, status: string, km: string, dir: string, place: string) => `${river} at ${station}: ${level} m, ${status} · ${km} km ${dir} of ${place}`,
    riverStates: { attention: (m: string) => `above the attention level (${m} m)`, alert: (m: string) => `above the alert level (${m} m)`, evac: (m: string) => `above the evacuation level (${m} m)`, low: (m: string) => `at low water (below ${m} m)` },
    riverForecast: (river: string, station: string, status: string, when: string, km: string, dir: string, place: string) => `Forecast: ${river} at ${station} would reach ${status} on ${when} · ${km} km ${dir} of ${place}`,
    riverForecastStates: { attention: (m: string) => `the attention level (${m} m)`, alert: (m: string) => `the alert level (${m} m)`, evac: (m: string) => `the evacuation level (${m} m)`, low: (m: string) => `low water (below ${m} m)` },
    riverForecastBody: (level: string) => `Expected height: ${level} m. INA forecast (Alerta Hidrológico); it can change with rain. Informational, not official: follow civil defense and coast guard instructions. Tap to see the forecast.`,
    riverBodyBR: (at: string) => `Measured ${at}. Data from ANA (telemetry) with the SGB/CPRM reference levels. Informational, not official: follow the instructions of Defesa Civil (199). Tap to see the levels.`,
    riverStatesBR: { attention: (m: string) => `above the attention mark (${m} m)`, alert: (m: string) => `above the alert mark (${m} m)`, evac: (m: string) => `above the flood mark (${m} m)` },
    cyano: (level: string, point: string, area: string, km: string, dir: string, place: string) => `Cyanobacteria at ${level} in ${point} (${area}), ${km} km ${dir} of ${place}`,
    cyanoLevels: { orange: 'orange', red: 'red' },
    cyanoBody: (date: string, source: string) => `Health flag: don't go in the water or let children or animals in, and don't drink it (boiling doesn't help). Data from ${date}, by ${source}. Informational, not official: check the agency's site. Tap for details.`,
    cyanoSources: { pba: 'the Buenos Aires Province cianosemáforo', montevideo: 'the Montevideo City Government', aic: 'the AIC (reservoir forecast)', uruguay: "Uruguay's Ministry of Environment" },
    riverBody: (at: string) => `Measured ${at}. Data from INA (Alerta Hidrológico). Informational, not official: follow civil defense and coast guard instructions. Tap to see the levels.`,
    official: (source: string, headline: string) => `${source}: ${headline}`,
    officialWhere: (places: string) => `Includes ${places}.`,
    officialHere: 'your location',
    officialValid: (from: string, to: string) => `In effect from ${from} to ${to}.`,
    officialFooter: (sender: string) => `Official alert from ${sender}. Tap to see the area and instructions.`,
    severities: { Extreme: 'extreme', Severe: 'severe', Moderate: 'moderate', Minor: 'minor', Unknown: '' },
    gardenFrost: (when: string, min: number) => `Frost ${when}: low of ${min} °C`,
    gardenFrostBody: (crops: string, place: string | null) => `Cover ${crops}${place ? ` (${place})` : ''}.`,
    gardenTonight: 'tonight',
    farmHeat: (place: string | null, temp: number) => `Heat tomorrow${place ? ` at ${place}` : ''}: ${temp} °C`,
    farmCold: (place: string | null, temp: number) => `Cold tomorrow${place ? ` at ${place}` : ''}: ${temp} °C`,
    farmIth: (place: string | null, v: number) => `Heat stress tomorrow${place ? ` at ${place}` : ''}: THI ${v}`,
    farmBody: (species: string) => `Over the limit for: ${species}. Informative warning, based on the forecast. Tap to see what to do.`,
    gardenWater: (place: string | null) => `Time to water the garden${place ? ` · ${place}` : ''}`,
    gardenWaterBody: (mm: number, rain: number) => `The soil is short about ${mm} mm (${rain} mm of rain in 10 days).`,
    gardenTasks: (n: number) => (n === 1 ? 'Garden: 1 task for today' : `Garden: ${n} tasks for today`),
  },
  pt: {
    title: (n: number) => (n === 1 ? '1 alerta pendente' : `${n} alertas pendentes`),
    expired: 'vencido',
    today: 'vence hoje',
    on: (d: string) => `vence em ${d}`,
    capacity: 'quase acabando',
    shortage: 'falta estoque segundo as suas recomendações',
    minStock: 'abaixo do estoque mínimo',
    kitMissing: (n: number, kit: string) => (n === 1 ? `Falta 1 item em ${kit}` : `Faltam ${n} itens em ${kit}`),
    more: (n: number) => `e mais ${n}`,
    pushGenericBody: 'Você tem avisos novos',
    testTitle: 'Ferramentas de Sobrevivência por VikArg',
    testBody: 'As notificações estão funcionando corretamente.',
    here: 'Onde você está',
    rainSoon: (min: number, place: string) => `Chuva em cerca de ${min} min · ${place}`,
    rainSoonAt: (time: string, place: string) => `Chuva às ${time} · ${place}`,
    rainSoonAtIn: (time: string, min: number, place: string) => `Chuva às ${time} (em cerca de ${min} min) · ${place}`,
    rainStopped: (place: string) => `A chuva parou · ${place}`,
    raining: (place: string) => `Está chovendo · ${place}`,
    rainStronger: (place: string) => `A chuva está ficando mais forte · ${place}`,
    rainBody: (mm: string) => `Esperados ${mm} mm nas próximas 2 horas.`,
    rainObserved: (rate: string) => `O satélite vê chuva de cerca de ${rate} mm/h agora (estimativa por infravermelho, aproximada).`,
    lastFix: (ago: string) => `Com base na sua última localização conhecida (${ago}).`,
    lightning: (km: number, dir: string, place: string) => `Raios a ${km} km ao ${dir} · ${place}`,
    lightningBody: 'Procure abrigo: um prédio ou um carro fechado. Afaste-se de árvores, cercas de arame e lugares altos. Detectado por satélite (±8 km).',
    dirs: ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'],
    informative: 'Aviso informativo, não oficial: os alertas oficiais vêm dos órgãos meteorológicos e da Defesa Civil.',
    updateTap: 'Toque para abrir o app e atualizá-lo.',
    quake: (mag: string, km: number, dir: string, place: string) => `Terremoto de magnitude ${mag} a ${km} km ao ${dir} · ${place}`,
    quakeBody: (where: string) => `${where}. Dados do USGS (Serviço Geológico dos EUA), sem revisão do órgão sismológico nacional.`,
    tsunami: 'O USGS indica possível tsunami: se você estiver perto da costa, afaste-se e procure um lugar alto.',
    hazard: (kind: string, km: number, dir: string, place: string) => `${kind} a ${km} km ao ${dir} · ${place}`,
    hazardKinds: { TC: 'Ciclone tropical', FL: 'Inundação', WF: 'Incêndio florestal', VO: 'Erupção vulcânica' },
    hazardBody: (name: string, level: string) => `${name}. Alerta ${level} do GDACS (ONU e Comissão Europeia).`,
    levels: { Green: 'verde', Orange: 'laranja', Red: 'vermelho' },
    hazardInformative: 'Aviso informativo, não oficial: siga as orientações dos órgãos oficiais (Defesa Civil e serviços meteorológicos).',
    hazardStock: (places: string) => `Você tem reserva por perto: ${places}. Se puder, coloque-a em local seguro.`,
    volcano: (name: string, level: string, km: number, dir: string, place: string) => `Vulcão ${name}: alerta técnico ${level} · a ${km} km ao ${dir} de ${place}`,
    volcanoBody: 'Segundo o Observatório Argentino de Vigilância Vulcânica (OAVV, SEGEMAR). Toque para ver o relatório. Siga as orientações da Defesa Civil.',
    volcanoBodyCENVUL: 'Segundo o Centro Vulcanológico Nacional do Instituto Geofísico do Peru (CENVUL). Toque para ver o relatório. Siga as orientações da Defesa Civil (INDECI).',
    sources: { INMET: 'INMET', SENAMHI_BO: 'SENAMHI Bolívia', SENAMHI_PE: 'SENAMHI Peru', SIGMET: 'SIGMET' } as Record<string, string>,
    volcanoLevels: { yellow: 'amarelo', orange: 'laranja', red: 'vermelho' },
    tsunamiTitle: { 1: (c: string) => `Tsunami: ondas de 0,3 a 1 m na costa de ${c}`, 2: (c: string) => `Tsunami: ondas de 1 a 3 m na costa de ${c}`, 3: (c: string) => `Tsunami: ondas de mais de 3 m na costa de ${c}` },
    tsunamiPossible: (c: string) => `Possível tsunami na costa de ${c}`,
    tsunamiEnded: 'Terminou a ameaça de tsunami',
    tsunamiQuake: (mag: string, where: string) => `Terremoto de magnitude ${mag} em ${where}.`,
    tsunamiEta: (place: string, when: string) => `Primeira onda estimada em ${place}: ${when} (pode não ser a maior).`,
    tsunamiAdvice: { 1: 'Saia da água e afaste-se da praia, dos píeres e das desembocaduras.', 2: 'Afaste-se da costa já: suba para um lugar alto ou vá para o interior, sem esperar para ver o mar.' },
    tsunamiSource: 'Boletim do Centro de Alerta de Tsunamis do Pacífico (PTWC, NOAA) para as autoridades de cada país. Aviso informativo, não oficial: siga as orientações das autoridades do seu país.',
    tsunamiEndedBody: (where: string) => `O PTWC (NOAA) encerrou a ameaça pelo terremoto em ${where}. Pode haver correntes fortes por horas: volte à costa quando as autoridades locais disserem.`,
    countries: { CHILE: 'Chile', PERU: 'Peru', ECUADOR: 'Equador', COLOMBIA: 'Colômbia', PANAMA: 'Panamá', MEXICO: 'México' } as Record<string, string>,
    spaceTitle: {
      G: (l: number) => `Tempestade geomagnética ${['', '', '', 'forte', 'severa', 'extrema'][l]} (G${l}) em curso`,
      R: (l: number) => `Apagão de rádio ${['', '', '', 'forte', 'severo', 'extremo'][l]} (R${l}) por uma erupção solar`,
      Gwatch: (l: number, day: string) => `Tempestade geomagnética ${['', '', '', 'forte', 'severa', 'extrema'][l]} (G${l}) prevista para ${day}`,
    },
    spaceBody: {
      G: 'O GPS pode errar dezenas de metros ou perder o sinal, e o rádio HF fica ruim ou cai. Pode haver auroras muito mais longe dos polos do que o normal e quedas de energia.',
      R: 'O rádio HF (ondas curtas, radioamadores, BLU marítimo) cai no lado do planeta onde é dia, por uma hora ou mais. O GPS pode errar.',
    },
    spaceAdvice: 'Leve mapa e bússola, anote os pontos-chave à mão e use VHF ou UHF para falar perto.',
    spaceSource: 'Escalas do Centro de Previsão do Clima Espacial (SWPC, NOAA). Aviso informativo, não oficial.',
    airTitle: { 1: (p: string) => `Ar insalubre em ${p}`, 2: (p: string) => `Ar muito insalubre em ${p}`, 3: (p: string) => `Ar perigoso em ${p}` },
    airCause: { smoke: 'por fumaça de queimadas ou poluição', dust: 'por poeira no ar' },
    airBody: (pm: string, when: string, cause: string) => `PM2,5 de ${pm} µg/m³ em média de 24 horas a partir de ${when}, ${cause}.`,
    airAdvice: { 1: 'Evite esforço ao ar livre; crianças, idosos e quem tem asma ou problemas cardíacos devem ficar dentro de casa.', 2: 'Fique dentro de casa com portas e janelas fechadas; se sair, use uma máscara N95 ou PFF2 bem ajustada. Asma ou problemas cardíacos: tenha a medicação à mão.' },
    airSource: 'Previsão do modelo CAMS (Copernicus) via Open-Meteo, faixas de 24 horas da EPA. É um modelo, não uma medição. Aviso informativo, não oficial.',
    floodTitle: { 1: (place: string, day: string) => `Cheia prevista perto de ${place} a partir de ${day}`, 2: (place: string, day: string) => `Cheia grande prevista perto de ${place} a partir de ${day}` },
    floodBody: (peak: string, today: string | null, q: string, years: number, km: string, dir: string) =>
      `O rio a ${km} km ao ${dir} chegaria a ${peak} m³/s${today ? ` (hoje ${today})` : ''}: mais que uma cheia de cada ${years} anos (${q} m³/s).`,
    floodAdvice: 'Afaste da margem e das partes baixas o que não quer perder, veja por onde sair se a água cortar o caminho e não acampe junto ao rio.',
    floodSource: 'Previsão do modelo GloFAS (Copernicus) via Open-Meteo; o limite é uma estimativa própria com a série do modelo. Rios com barragens e córregos pequenos não são bem modelados. Aviso informativo, não oficial: siga as orientações da Defesa Civil.',
    river: (river: string, station: string, level: string, status: string, km: string, dir: string, place: string) => `${river} em ${station}: ${level} m, ${status} · a ${km} km ao ${dir} de ${place}`,
    riverStates: { attention: (m: string) => `acima do nível de atenção (${m} m)`, alert: (m: string) => `acima do nível de alerta (${m} m)`, evac: (m: string) => `acima do nível de evacuação (${m} m)`, low: (m: string) => `em águas baixas (abaixo de ${m} m)` },
    riverForecast: (river: string, station: string, status: string, when: string, km: string, dir: string, place: string) => `Previsão: ${river} em ${station} chegaria ${status} em ${when} · a ${km} km ao ${dir} de ${place}`,
    riverForecastStates: { attention: (m: string) => `ao nível de atenção (${m} m)`, alert: (m: string) => `ao nível de alerta (${m} m)`, evac: (m: string) => `ao nível de evacuação (${m} m)`, low: (m: string) => `a águas baixas (abaixo de ${m} m)` },
    riverForecastBody: (level: string) => `Altura prevista: ${level} m. Previsão do INA (Alerta Hidrológico), pode mudar com a chuva. Aviso informativo, não oficial: siga as orientações da Defesa Civil e das autoridades. Toque para ver os níveis.`,
    riverBodyBR: (at: string) => `Medido ${at}. Dado da ANA (telemetria) com as cotas de referência do SGB/CPRM. Aviso informativo, não oficial: siga as orientações da Defesa Civil (199). Toque para ver os níveis.`,
    riverStatesBR: { attention: (m: string) => `acima da cota de atenção (${m} m)`, alert: (m: string) => `acima da cota de alerta (${m} m)`, evac: (m: string) => `acima da cota de inundação (${m} m)` },
    cyano: (level: string, point: string, area: string, km: string, dir: string, place: string) => `Cianobactérias em ${level} em ${point} (${area}), a ${km} km ao ${dir} de ${place}`,
    cyanoLevels: { orange: 'laranja', red: 'vermelho' },
    cyanoBody: (date: string, source: string) => `Bandeira sanitária: não entre na água nem deixe crianças ou animais entrarem, e não a beba (ferver não adianta). Dado de ${date}, de ${source}. Aviso informativo, não oficial: confirme no site do órgão. Toque para ver o detalhe.`,
    cyanoSources: { pba: 'o cianosemáforo da Província de Buenos Aires', montevideo: 'a Intendência de Montevidéu', aic: 'a AIC (previsão do reservatório)', uruguay: 'o Ministério do Ambiente do Uruguai' },
    riverBody: (at: string) => `Medido ${at}. Dado do INA (Alerta Hidrológico). Aviso informativo, não oficial: siga as orientações da Defesa Civil e das autoridades. Toque para ver os níveis.`,
    official: (source: string, headline: string) => `${source}: ${headline}`,
    officialWhere: (places: string) => `Inclui ${places}.`,
    officialHere: 'sua localização',
    officialValid: (from: string, to: string) => `Vigora de ${from} até ${to}.`,
    officialFooter: (sender: string) => `Alerta oficial de ${sender}. Toque para ver a área e as orientações.`,
    severities: { Extreme: 'extrema', Severe: 'severa', Moderate: 'moderada', Minor: 'leve', Unknown: '' },
    gardenFrost: (when: string, min: number) => `Geada ${when}: mínima de ${min} °C`,
    gardenFrostBody: (crops: string, place: string | null) => `Cubra ${crops}${place ? ` (${place})` : ''}.`,
    gardenTonight: 'esta noite',
    farmHeat: (place: string | null, temp: number) => `Calor amanhã${place ? ` em ${place}` : ''}: ${temp} °C`,
    farmCold: (place: string | null, temp: number) => `Frio amanhã${place ? ` em ${place}` : ''}: ${temp} °C`,
    farmIth: (place: string | null, v: number) => `Estresse por calor amanhã${place ? ` em ${place}` : ''}: ITU ${v}`,
    farmBody: (species: string) => `Passa do limite de: ${species}. Aviso informativo, segundo a previsão. Toque para ver o que fazer.`,
    gardenWater: (place: string | null) => `Hora de regar a horta${place ? ` · ${place}` : ''}`,
    gardenWaterBody: (mm: number, rain: number) => `Ao solo faltam cerca de ${mm} mm (choveram ${rain} mm em 10 dias).`,
    gardenTasks: (n: number) => (n === 1 ? 'Horta: 1 tarefa para hoje' : `Horta: ${n} tarefas para hoje`),
  },
} as const;

const MAX_LISTED = 3;

function shortDate(day: string, lang: Lang): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}

export function alertsNotification(alerts: AlertSummary[], lang: Lang, today: string): { title: string; body: string } {
  const tx = TEXT[lang];
  const describe = (a: AlertSummary) => {
    if (a.kind === 'shortage') return `${a.itemName}: ${tx.shortage}`;
    if (a.kind === 'minStock') return `${a.itemName}: ${tx.minStock}`;
    if (a.kind === 'capacity' || !a.dueDate) return `${a.itemName}: ${tx.capacity}`;
    if (a.dueDate < today) return `${a.itemName}: ${tx.expired}`;
    if (a.dueDate === today) return `${a.itemName}: ${tx.today}`;
    return `${a.itemName}: ${tx.on(shortDate(a.dueDate, lang))}`;
  };
  // Los faltantes de un mismo botiquín se juntan en un solo aviso: una línea por botiquín, no una por artículo.
  const perKit = new Map<string, number>();
  const single: AlertSummary[] = [];
  for (const a of alerts) {
    const at = a.kind === 'minStock' ? a.itemName.indexOf(KIT_SEPARATOR) : -1;
    if (at < 0) single.push(a);
    else {
      const rest = a.itemName.slice(at + 1);
      const c = rest.indexOf(COUNT_SEPARATOR);
      const kit = c < 0 ? rest : rest.slice(0, c);
      const n = c < 0 ? 1 : Math.max(1, Number(rest.slice(c + 1)) || 1);
      perKit.set(kit, (perKit.get(kit) ?? 0) + n);
    }
  }
  // Lo más urgente primero: vencidos y los que vencen antes; los botiquines, después.
  const sorted = [...single].sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const all = [...sorted.map(describe), ...[...perKit.entries()].map(([kit, n]) => tx.kitMissing(n, kit))];
  const lines = all.slice(0, MAX_LISTED);
  if (all.length > MAX_LISTED) lines.push(tx.more(all.length - MAX_LISTED));
  return { title: tx.title(all.length), body: lines.join('\n') };
}

/** Aviso genérico de Firebase (la app nativa lo muestra ella cuando está abierta: el sistema no lo hace con la app en pantalla). */
export function genericPushNotification(lang: Lang): { title: string; body: string } {
  return { title: 'VikArg', body: TEXT[lang].pushGenericBody };
}

export function testNotification(lang: Lang): { title: string; body: string } {
  return { title: TEXT[lang].testTitle, body: TEXT[lang].testBody };
}

/** Actualización importante que manda el servidor (ver server/src/announce.ts). */
export interface UpdatePush {
  version: string;
  title: { es: string; en: string; pt?: string };
  body: { es: string; en: string; pt?: string };
}

export function updateNotification(u: UpdatePush, lang: Lang): { title: string; body: string } {
  return { title: u.title[lang] || u.title.es, body: `${u.body[lang] || u.body.es}\n${TEXT[lang].updateTap}` };
}

/** Aviso de lluvia que manda el servidor (ver server/src/rain/watch.ts). */
export interface RainPush {
  placeId: string;
  /** null = "donde estoy". */
  label: string | null;
  state: 'raining' | 'soon';
  inMinutes: number;
  mm: number;
  /** De cuándo es la ubicación de "donde estoy". */
  fixAt: string | null;
  /** Lluvia vista por el satélite en el lugar (mm/h), si la hubo. */
  observedMmH?: number;
  /** Hora en que empieza a llover (ms desde 1970), cuando todavía no llueve: la hora no se vence, «en 105 min» sí. */
  startsAt?: number;
  /** Cambio de «va a llover» a «está lloviendo»: reemplaza el aviso anterior sin volver a sonar. */
  update?: boolean;
  /** Dejó de llover: se saca el aviso (no se muestra nada). */
  clear?: boolean;
  /** Mismo episodio, pero la lluvia subió de nivel (ver server/src/rain/episode.ts). */
  stronger?: boolean;
}

/** Aviso de rayos cercanos que manda el servidor (ver server/src/lightning/watch.ts). */
export interface LightningPush {
  placeId: string;
  label: string | null;
  distanceKm: number;
  /** Rumbo del lugar hacia el rayo, en grados. */
  bearing: number;
  fixAt: string | null;
}

function lastFixNote(fixAt: string | null, lang: Lang, now: number): string {
  // Con la app cerrada no hay GPS: si la ubicación tiene más de media hora, se aclara.
  const minutes = fixAt ? Math.round((now - Date.parse(fixAt)) / 60_000) : 0;
  if (minutes < 30) return '';
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  return `\n${TEXT[lang].lastFix(minutes < 90 ? rtf.format(-minutes, 'minute') : rtf.format(-Math.round(minutes / 60), 'hour'))}`;
}

/** Peligro natural cerca que manda el servidor (ver server/src/hazards/watch.ts). */
export interface HazardPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  kind: 'quake' | 'TC' | 'FL' | 'WF' | 'VO';
  name: string;
  distanceKm: number;
  bearing: number;
  magnitude?: number;
  tsunami?: boolean;
  level?: 'Green' | 'Orange' | 'Red';
  /** Ubicaciones con reserva dentro del radio (ver server/src/hazards/watch.ts). */
  stock?: string[];
  url: string;
}

export function hazardNotification(h: HazardPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((h.bearing % 360) + 360) % 360) / 45) % 8]!;
  const place = h.label ?? tx.here;
  const km = Math.max(1, h.distanceKm);
  const fix = lastFixNote(h.fixAt, lang, now) + (h.stock?.length ? `\n${tx.hazardStock(h.stock.join(', '))}` : '');
  if (h.kind === 'quake') {
    const mag = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(h.magnitude ?? 0);
    const tsunami = h.tsunami ? `\n${tx.tsunami}` : '';
    return { title: tx.quake(mag, km, dir, place), body: tx.quakeBody(h.name) + tsunami + fix + `\n${tx.hazardInformative}` };
  }
  return {
    title: tx.hazard(tx.hazardKinds[h.kind], km, dir, place),
    body: tx.hazardBody(h.name, tx.levels[h.level ?? 'Green']) + fix + `\n${tx.hazardInformative}`,
  };
}

/** Alerta oficial (SMN, DMC, INUMET, INMET de Brasil, SENAMHI de Bolivia y Perú) que manda el servidor. ⚠ Mismo tipo que `official` en server/src/push.ts. */
export interface OfficialPush {
  key: string;
  source: 'SMN' | 'DMC' | 'INUMET' | 'INMET' | 'SENAMHI_BO' | 'SENAMHI_PE' | 'SIGMET';
  senderName: string;
  event: string;
  headline: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
  onset: string;
  expires: string;
  here: boolean;
  fixAt: string | null;
  places: string[];
  stock: string[];
  url: string;
}

export function officialNotification(o: OfficialPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const when = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone });
  const where = [...(o.here ? [tx.officialHere] : []), ...o.places];
  const sev = tx.severities[o.severity];
  const title = tx.official(tx.sources[o.source] ?? o.source, o.headline) + (sev ? ` (${sev})` : '');
  const body = [
    where.length ? tx.officialWhere(where.join(', ')) : '',
    tx.officialValid(when.format(new Date(o.onset)), when.format(new Date(o.expires))),
    o.stock.length ? tx.hazardStock(o.stock.join(', ')) : '',
    tx.officialFooter(o.senderName || o.source),
  ]
    .filter(Boolean)
    .join('\n');
  return { title, body: body + (o.here ? lastFixNote(o.fixAt, lang, now) : '') };
}

/** Volcán que subió su alerta técnica cerca (ver server/src/volcanoes/watch.ts). ⚠ Mismo tipo que `volcano` en server/src/push.ts. */
export interface VolcanoPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  name: string;
  level: 'yellow' | 'orange' | 'red';
  distanceKm: number;
  bearing: number;
  stock?: string[];
  url: string;
  /** Organismo: OAVV (Argentina) o CENVUL (Perú); sin él, OAVV. */
  source?: 'OAVV' | 'CENVUL';
}

/** "VOLCÁN VILLARRICA" → "Villarrica"; "CV. NEVADOS DE CHILLÁN" → "Nevados De Chillán". */
const volcanoTitle = (name: string) =>
  name
    .replace(/^(CV\.?|C\.V\.|COMPLEJO VOLC[AÁ]NICO|VOLC[AÁ]N)\s+/i, '')
    .toLowerCase()
    .replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

export function volcanoNotification(v: VolcanoPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((v.bearing % 360) + 360) % 360) / 45) % 8]!;
  const title = tx.volcano(volcanoTitle(v.name), tx.volcanoLevels[v.level], Math.max(1, v.distanceKm), dir, v.label ?? tx.officialHere);
  const extra = (v.stock?.length ? `\n${tx.hazardStock(v.stock.join(', '))}` : '') + lastFixNote(v.fixAt, lang, now);
  return { title, body: (v.source === 'CENVUL' ? tx.volcanoBodyCENVUL : tx.volcanoBody) + extra };
}

/** Boletín de tsunami del PTWC que amenaza la costa cerca de un lugar (ver server/src/tsunami/watch.ts). ⚠ Mismo tipo que `tsunami` en server/src/push.ts. */
export interface TsunamiPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  country: string;
  level: 1 | 2 | 3;
  possible?: boolean;
  ended?: boolean;
  magnitude?: number;
  location: string;
  eta?: string;
  etaPlace?: string;
  stock?: string[];
  url: string;
}

/** «EL SALVADOR» → «El Salvador» (los nombres del boletín vienen en mayúsculas y en inglés). */
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

/** Nombre de un país o lugar del boletín del PTWC en el idioma de la app («PERU» → «Perú»); también lo usa el mapa. */
export function tsunamiPlaceName(s: string, lang: string): string {
  const tx = TEXT[(['es', 'en', 'pt'].includes(lang) ? lang : 'es') as Lang];
  return tx.countries[s.trim()] ?? titleCase(s.trim());
}

export function tsunamiNotification(t: TsunamiPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const name = (s: string) => tsunamiPlaceName(s, lang);
  const place = t.label ?? tx.here;
  const where = name(t.location);
  if (t.ended) return { title: `${tx.tsunamiEnded} · ${place}`, body: tx.tsunamiEndedBody(where) };
  const country = name(t.country);
  const title = `${t.possible ? tx.tsunamiPossible(country) : tx.tsunamiTitle[t.level](country)} · ${place}`;
  const mag = t.magnitude !== undefined ? new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(t.magnitude) : null;
  const when = t.eta ? new Date(t.eta).toLocaleString(lang, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone }) : null;
  const body = [
    mag ? tx.tsunamiQuake(mag, where) : null,
    when && t.etaPlace ? tx.tsunamiEta(titleCase(t.etaPlace), when) : null,
    tx.tsunamiAdvice[t.level === 1 && !t.possible ? 1 : 2],
    t.stock?.length ? tx.hazardStock(t.stock.join(', ')) : null,
    lastFixNote(t.fixAt, lang, now).trim() || null,
    tx.tsunamiSource,
  ].filter(Boolean);
  return { title, body: body.join('\n') };
}

/** Tormenta solar del SWPC, una por dispositivo (ver server/src/spaceweather/swpc.ts). ⚠ Mismo tipo que `space` en server/src/push.ts. */
export interface SpacePush {
  kind: 'G' | 'R' | 'Gwatch';
  level: number;
  /** Solo la pronosticada: AAAA-MM-DD (UTC). */
  date?: string;
  url: string;
}

export function spaceNotification(p: SpacePush, lang: Lang): { title: string; body: string } {
  const tx = TEXT[lang];
  const level = Math.min(5, Math.max(3, p.level));
  const day = p.date ? new Date(`${p.date}T12:00:00Z`).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', timeZone: 'UTC' }) : '';
  const title = p.kind === 'Gwatch' ? tx.spaceTitle.Gwatch(level, day) : tx.spaceTitle[p.kind](level);
  return { title, body: [tx.spaceBody[p.kind === 'R' ? 'R' : 'G'], tx.spaceAdvice, tx.spaceSource].join('\n') };
}

/** Crecida pronosticada por GloFAS en el río más cercano a un lugar (ver server/src/flood/watch.ts). ⚠ Mismo tipo que `flood` en server/src/push.ts. */
export interface FloodPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  level: 1 | 2;
  /** Primer día en que llega a ese nivel (AAAA-MM-DD). */
  date: string;
  peak: number;
  today?: number;
  q5: number;
  q20: number;
  distanceKm: number;
  bearing: number;
  stock?: string[];
}

export function floodNotification(f: FloodPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((f.bearing % 360) + 360) % 360) / 45) % 8]!;
  const n = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const km = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const day = new Date(`${f.date}T12:00:00Z`).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const title = tx.floodTitle[f.level](f.label ?? tx.officialHere, day);
  const body = [
    tx.floodBody(n.format(f.peak), f.today !== undefined ? n.format(f.today) : null, n.format(f.level === 2 ? f.q20 : f.q5), f.level === 2 ? 20 : 5, km.format(Math.max(0.1, f.distanceKm)), dir),
    tx.floodAdvice,
    f.stock?.length ? tx.hazardStock(f.stock.join(', ')) : null,
    lastFixNote(f.fixAt, lang, now).trim() || null,
    tx.floodSource,
  ].filter(Boolean);
  return { title, body: body.join('\n') };
}

/** Aire insalubre pronosticado: humo, contaminación o polvo (ver server/src/airquality/watch.ts). ⚠ Mismo tipo que `air` en server/src/push.ts. */
export interface AirPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  level: 1 | 2 | 3;
  pm25: number;
  /** Desde cuándo (ISO). */
  from: string;
  dust?: boolean;
  stock?: string[];
}

export function airNotification(a: AirPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const when = new Date(a.from).toLocaleString(lang, { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone });
  const body = [
    tx.airBody(new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(a.pm25), when, a.dust ? tx.airCause.dust : tx.airCause.smoke),
    tx.airAdvice[a.level === 1 ? 1 : 2],
    a.stock?.length ? tx.hazardStock(a.stock.join(', ')) : null,
    lastFixNote(a.fixAt, lang, now).trim() || null,
    tx.airSource,
  ].filter(Boolean);
  return { title: tx.airTitle[a.level](a.label ?? tx.officialHere), body: body.join('\n') };
}

/** Río que llegó a su nivel de alerta, de evacuación o de aguas bajas cerca de un lugar (ver server/src/rivers/watch.ts). ⚠ Mismo tipo que `river` en server/src/push.ts. */
export interface RiverPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  station: string;
  river: string;
  state: 'attention' | 'alert' | 'evac' | 'low';
  /** Organismo del dato: ANA (Brasil). Sin él, el INA. En Brasil «alert» es la cota de alerta e «evac», la de inundación. */
  source?: 'ANA';
  level: number;
  threshold: number;
  at: string;
  /** Aviso anticipado: el INA pronostica que llegará a ese nivel (`level` es la altura prevista y `at`, cuándo). */
  forecast?: boolean;
  distanceKm: number;
  bearing: number;
  stock?: string[];
}

export function riverNotification(r: RiverPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((r.bearing % 360) + 360) % 360) / 45) % 8]!;
  const num = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const km = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  if (r.forecast) {
    const when = new Date(r.at).toLocaleString(lang, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone });
    const fcExtra = (r.stock?.length ? `\n${tx.hazardStock(r.stock.join(', '))}` : '') + lastFixNote(r.fixAt, lang, now);
    return {
      title: tx.riverForecast(r.river, r.station, tx.riverForecastStates[r.state](num.format(r.threshold)), when, km.format(Math.max(0.1, r.distanceKm)), dir, r.label ?? tx.officialHere),
      body: tx.riverForecastBody(num.format(r.level)) + fcExtra,
    };
  }
  const states = r.source === 'ANA' && r.state !== 'low' ? tx.riverStatesBR[r.state] : tx.riverStates[r.state];
  const title = tx.river(r.river, r.station, num.format(r.level), states(num.format(r.threshold)), km.format(Math.max(0.1, r.distanceKm)), dir, r.label ?? tx.officialHere);
  const measured = new Date(r.at).toLocaleString(lang, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone });
  const extra = (r.stock?.length ? `\n${tx.hazardStock(r.stock.join(', '))}` : '') + lastFixNote(r.fixAt, lang, now);
  if (r.source === 'ANA') return { title, body: tx.riverBodyBR(measured) + extra };
  return { title, body: tx.riverBody(measured) + extra };
}

export interface CyanoPush {
  placeId: string;
  label: string | null;
  fixAt: string | null;
  source: 'pba' | 'montevideo' | 'aic' | 'uruguay';
  point: string;
  area: string;
  level: 'orange' | 'red';
  date: string | null;
  lat: number;
  lon: number;
  distanceKm: number;
  bearing: number;
}

/** Cianobacterias en naranja o rojo cerca de un lugar (server/src/cyano/watch.ts). */
export function cyanoNotification(c: CyanoPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((c.bearing % 360) + 360) % 360) / 45) % 8]!;
  const km = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const date = c.date ? new Date(`${c.date}T12:00:00Z`).toLocaleDateString(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—';
  return {
    title: tx.cyano(tx.cyanoLevels[c.level], c.point, c.area, km.format(Math.max(0.1, c.distanceKm)), dir, c.label ?? tx.officialHere),
    body: tx.cyanoBody(date, tx.cyanoSources[c.source]) + lastFixNote(c.fixAt, lang, now),
  };
}

export function lightningNotification(l: LightningPush, lang: Lang, now = Date.now()): { title: string; body: string } {
  const tx = TEXT[lang];
  const dir = tx.dirs[Math.round((((l.bearing % 360) + 360) % 360) / 45) % 8]!;
  return { title: tx.lightning(Math.max(1, l.distanceKm), dir, l.label ?? tx.here), body: tx.lightningBody + lastFixNote(l.fixAt, lang, now) + `\n${tx.informative}` };
}

/** Hora local del dispositivo, «15:40». */
export const clockTime = (ms: number, lang: Lang): string => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', timeZone: zone });

/**
 * Texto del aviso de lluvia. Con la hora de inicio (`startsAt`) el título dice «Lluvia a las 15:40», que sigue siendo cierto
 * horas después; el «en unos N min» (`countdown`) solo lo agrega la app al volver a calcularlo con el reloj de ese momento.
 */
export function rainNotification(rain: RainPush, lang: Lang, now = Date.now(), countdown = false): { title: string; body: string } {
  const tx = TEXT[lang];
  const place = rain.label ?? tx.here;
  const soon =
    rain.startsAt === undefined
      ? tx.rainSoon(rain.inMinutes, place)
      : countdown
        ? tx.rainSoonAtIn(clockTime(rain.startsAt, lang), Math.max(1, Math.round((rain.startsAt - now) / 60_000)), place)
        : tx.rainSoonAt(clockTime(rain.startsAt, lang), place);
  if (rain.clear) return { title: tx.rainStopped(place), body: '' };
  const title = rain.stronger ? tx.rainStronger(place) : rain.state === 'raining' ? tx.raining(place) : soon;
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const main = rain.observedMmH !== undefined ? tx.rainObserved(fmt.format(rain.observedMmH)) : tx.rainBody(fmt.format(rain.mm));
  const body = main + lastFixNote(rain.fixAt, lang, now) + `\n${tx.informative}`;
  return { title, body };
}

/** Aviso de la huerta del servidor (helada, riego o tareas). ⚠ Mismo tipo que GardenPush en server/src/push.ts. */
export type GardenPush =
  | { kind: 'frost'; placeId: string; label: string | null; date: string; min: number; crops: string[] }
  | { kind: 'water'; placeId: string; label: string | null; mm: number; rain: number }
  | { kind: 'tasks'; tasks: string[] }
  | { kind: 'farmHeat'; placeId: string; label: string | null; date: string; temp: number; species: string[] }
  | { kind: 'farmCold'; placeId: string; label: string | null; date: string; temp: number; species: string[] }
  | { kind: 'farmIth'; placeId: string; label: string | null; date: string; ith: number; species: string[] };

export function gardenNotification(g: GardenPush, lang: Lang): { title: string; body: string } {
  const tx = TEXT[lang];
  if (g.kind === 'frost') {
    // La helada es la de la madrugada del día `date`: se avisa la tarde anterior.
    return { title: tx.gardenFrost(tx.gardenTonight, g.min), body: tx.gardenFrostBody(g.crops.join(', '), g.label) };
  }
  if (g.kind === 'water') return { title: tx.gardenWater(g.label), body: tx.gardenWaterBody(g.mm, g.rain) };
  // Granja: calor, frío o ITH de mañana en un corral (server/src/farm/watch.ts).
  if (g.kind === 'farmHeat' || g.kind === 'farmCold') return { title: (g.kind === 'farmHeat' ? tx.farmHeat : tx.farmCold)(g.label, g.temp), body: tx.farmBody(g.species.join(', ')) };
  if (g.kind === 'farmIth') return { title: tx.farmIth(g.label, g.ith), body: tx.farmBody(g.species.join(', ')) };
  const lines = g.tasks.slice(0, MAX_LISTED);
  if (g.tasks.length > MAX_LISTED) lines.push(tx.more(g.tasks.length - MAX_LISTED));
  return { title: tx.gardenTasks(g.tasks.length), body: lines.join('\n') };
}

/** Lo que manda el servidor en cada aviso (server/src/push.ts, `PushPayload`). */
export interface ServerPush {
  type?: string;
  alerts?: AlertSummary[];
  rain?: RainPush;
  lightning?: LightningPush;
  update?: UpdatePush;
  hazard?: HazardPush;
  garden?: GardenPush;
  official?: OfficialPush;
  volcano?: VolcanoPush;
  tsunami?: TsunamiPush;
  space?: SpacePush;
  flood?: FloodPush;
  air?: AirPush;
  river?: RiverPush;
  cyano?: CyanoPush;
  outing?: { outingId: string; title: string; body: string };
}

/** Cómo se muestra un aviso: lo usan la web (sw.ts), «Avisos recibidos» (received.ts) y el servidor para la APK (server/src/push.ts). */
export interface PushNotice {
  title: string;
  body: string;
  /** Pantalla que abre al tocarlo. */
  url: string;
  /** Un aviso con la misma etiqueta reemplaza al anterior. */
  tag: string;
  /** Que vuelva a sonar aunque reemplace a otro. */
  renotify?: boolean;
  vibrate?: number[];
  /** Queda fijo hasta que se toque. */
  sticky?: boolean;
  silent?: boolean;
  /** Se saca el aviso de esa etiqueta (dejó de llover). */
  close?: boolean;
}

const URGENT = [500, 200, 500, 200, 500];

/** `null` si es un tipo que esta versión no conoce. `at` es la hora del envío y `today` el día local (YYYY-MM-DD), para los vencimientos. */
export function pushNotice(p: ServerPush, lang: Lang, at: number, today: string): PushNotice | null {
  if (p.type === 'rain' && p.rain) {
    // Misma etiqueta que el aviso de la app abierta: «va a llover» → «está lloviendo» lo reemplaza sin volver a sonar.
    return { ...rainNotification(p.rain, lang, at), url: '#/weather/forecast', tag: `rain-${p.rain.placeId}`, silent: p.rain.update === true || p.rain.clear === true, close: p.rain.clear === true };
  }
  if (p.type === 'lightning' && p.lightning) return { ...lightningNotification(p.lightning, lang, at), url: '#/weather/forecast', tag: `lightning-${p.lightning.placeId}`, renotify: true, vibrate: [300, 150, 300, 150, 300] };
  if (p.type === 'hazard' && p.hazard) {
    const h = p.hazard;
    const urgent = h.tsunami || h.level === 'Red' || (h.magnitude ?? 0) >= 6;
    return { ...hazardNotification(h, lang, at), url: '#/weather/map', tag: `hazard-${h.placeId}-${h.kind}`, renotify: true, ...(urgent ? { vibrate: URGENT, sticky: true } : {}) };
  }
  if (p.type === 'official' && p.official) {
    const o = p.official;
    const urgent = o.severity === 'Severe' || o.severity === 'Extreme';
    // Una por alerta: una renovación con otro identificador reemplaza la anterior del mismo fenómeno.
    return { ...officialNotification(o, lang, at), url: '#/weather/map', tag: `official-${o.source}-${o.event}`, renotify: urgent, ...(urgent ? { vibrate: URGENT, sticky: true } : {}) };
  }
  if (p.type === 'volcano' && p.volcano) {
    const v = p.volcano;
    return { ...volcanoNotification(v, lang, at), url: '#/weather/map', tag: `volcano-${v.name}`, renotify: true, ...(v.level !== 'yellow' ? { vibrate: URGENT, sticky: true } : {}) };
  }
  if (p.type === 'tsunami' && p.tsunami) {
    const t = p.tsunami;
    // Lo que no terminó es urgente: vibra largo y queda fijo hasta que se toque.
    return { ...tsunamiNotification(t, lang, at), url: '#/weather/map', tag: `tsunami-${t.placeId}`, renotify: true, ...(t.ended ? {} : { vibrate: [800, 200, 800, 200, 800, 200, 800], sticky: true }) };
  }
  // Uno por tipo: el de nivel más alto reemplaza al anterior.
  if (p.type === 'space' && p.space) return { ...spaceNotification(p.space, lang), url: '#/weather', tag: `space-${p.space.kind}`, renotify: true };
  // Pronóstico a días: sin vibración larga; uno por lugar.
  if (p.type === 'flood' && p.flood) return { ...floodNotification(p.flood, lang, at), url: '#/weather/navigation', tag: `flood-${p.flood.placeId}`, renotify: true };
  if (p.type === 'air' && p.air) return { ...airNotification(p.air, lang, at), url: '#/weather', tag: `air-${p.air.placeId}`, renotify: true };
  if (p.type === 'river' && p.river) {
    const r = p.river;
    // El aviso anticipado (pronóstico) no es tan urgente como el nivel ya alcanzado.
    const urgent = (r.state === 'alert' || r.state === 'evac') && !r.forecast;
    return { ...riverNotification(r, lang, at), url: '#/weather/navigation', tag: r.forecast ? `river-fc-${r.station}` : `river-${r.station}`, renotify: true, ...(urgent ? { vibrate: URGENT, sticky: true } : {}) };
  }
  if (p.type === 'cyano' && p.cyano) {
    const c = p.cyano;
    return {
      ...cyanoNotification(c, lang, at),
      url: `#/weather/navigation?lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}`,
      tag: `cyano-${c.source}-${c.point}`,
      renotify: true,
      ...(c.level === 'red' ? { vibrate: [300, 150, 300] } : {}),
    };
  }
  if (p.type === 'garden' && p.garden) {
    const g = p.garden;
    // Un sistema de hidroponía (lugar `hydro:<id>`, garden/hydro/reminders.ts) abre su página.
    const url = 'placeId' in g && g.placeId.startsWith('hydro:') ? `#/garden/hydro/${g.placeId.slice(6)}` : g.kind.startsWith('farm') ? '#/farm/herd' : '#/garden/beds';
    // Una sola notificación por lugar (helada o riego) y una para las tareas.
    return { ...gardenNotification(g, lang), url, tag: g.kind === 'tasks' ? 'garden-tasks' : `garden-${g.kind}-${g.placeId}`, ...(g.kind === 'frost' ? { renotify: true, vibrate: [300, 150, 300] } : {}) };
  }
  // Pasó la hora límite de regreso de una salida: el texto ya viene escrito por la app en su idioma.
  if (p.type === 'outing' && p.outing) {
    return { title: p.outing.title, body: p.outing.body, url: `#/training/outings/${encodeURIComponent(p.outing.outingId)}`, tag: 'outing-plan', renotify: true, sticky: true, vibrate: URGENT };
  }
  if (p.type === 'update' && p.update) return { ...updateNotification(p.update, lang), url: '#/', tag: 'vikarg-update' };
  if (p.type === 'alerts' && p.alerts?.length) return { ...alertsNotification(p.alerts, lang, today), url: '#/inventory/alerts', tag: 'vikarg-alerts' };
  if (p.type === 'test') return { ...testNotification(lang), url: '', tag: 'vikarg-alerts' };
  return null;
}
