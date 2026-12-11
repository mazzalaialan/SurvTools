import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { localParts } from '../time.ts';

/**
 * Histórico de las listas de farmacias de turno que solo se publican «para hoy» (pedido del dueño, 2026-12-10; etapa 4 del pendiente 22,
 * docs/investigaciones/farmacias-de-turno.md). Una vez por día, después del cambio de turno, se guarda la página tal como vino, comprimida,
 * en `<dataDir>/pharmacy-history/<fuente>/<AAAA-MM-DD>.html.gz` (la fecha es la del turno). Con unas semanas seguidas se puede analizar si
 * los grupos se repiten en un ciclo, y entonces sumar la ciudad sin conexión, como Bahía Blanca o Castelar (tools/pharmacy-duty).
 *
 * Se guarda la página entera, no lo que se lee de ella: si el sitio cambia de formato, el histórico sigue sirviendo y se vuelve a leer
 * después. Una consulta por fuente y por día (las que fallan se reintentan cada 3 horas, hasta las 22). Unos 100 KB por día en total.
 */

export interface DutySource {
  id: string;
  /** Qué es, para el registro y el análisis. */
  name: string;
  url: string;
  /** Hora local en que cambia el turno (8,5 = 8:30); se consulta una hora después, para que el sitio ya lo haya actualizado. */
  changeHour: number;
  /** Hora local desde la que se consulta, si el sitio actualiza tarde la lista (Neuquén, a media mañana). */
  fetchAfter?: number;
  /** Para los que piden la fecha (POST); recibe la fecha del turno. */
  body?: (date: string) => string;
}

const dmy = (iso: string) => iso.split('-').reverse().join('/');

export const DUTY_SOURCES: DutySource[] = [
  // Colegio de La Plata: la lista del día (unas 20 farmacias). Ciclo posible de ~16 días, sin confirmar.
  { id: 'la-plata', name: 'Colegio de Farmacéuticos de La Plata', url: 'https://www.colfarmalp.org.ar/turnos-la-plata/', changeHour: 8.5 },
  // Colegio de General Pueyrredon: Mar del Plata y Batán, de 9 a 9.
  { id: 'mar-del-plata', name: 'Colegio de Farmacéuticos de General Pueyrredon', url: 'http://www.colfarmamdp.com.ar/ajax/buscaturno2.php', changeHour: 9 },
  // Municipio de Berazategui (lista del Colegio en un iframe).
  { id: 'berazategui', name: 'Municipio de Berazategui', url: 'https://berazategui.gob.ar/farmacias_web/prueba.php', changeHour: 8.5 },
  // Filial Morón, Hurlingham e Ituzaingó: la lista del día con que se contrastan los ciclos que ya están en la app. Su robots.txt
  // pide «use=reference»: una consulta por día.
  { id: 'moron', name: 'Colegio de Farmacéuticos, filial Morón, Hurlingham e Ituzaingó', url: 'https://www.colfarmamoron.org.ar/FarmaciaSearch.aspx?a=2&l=0&t=1', changeHour: 8.5 },
  // Merlo: el municipio publica la primera quincena del mes por zona; guardar la página cada día junta los meses.
  { id: 'merlo', name: 'Municipio de Merlo (turnos del Colegio de Merlo)', url: 'https://www.merlo.gob.ar/project/farmaciasdeturno/', changeHour: 8.5 },
  // Municipio de Moreno: pide la fecha; el 2026-12-10 respondía HTTP 500.
  {
    id: 'moreno',
    name: 'Municipio de Moreno',
    url: 'http://moreno.gob.ar/services/farmacias-turno/get-farmacias-turno.php',
    changeHour: 8.5,
    body: (date) => `fecha=${encodeURIComponent(dmy(date))}`,
  },
];

/**
 * Jujuy: el Colegio Farmacéutico de Jujuy publica en https://turnosjujuy.com.ar/ la lista del día de 16 localidades (una por pedido,
 * formulario `POST` con `localidad`), con dirección, teléfono, «de 8:00 a 8:00» o «Permanente» y las coordenadas en el enlace al mapa.
 * Sin `robots.txt` ni licencia en ese sitio; el del Colegio dice «Todos los derechos reservados», que protege la página y no los datos
 * (decisión del dueño, 2026-12-11): se usan con crédito. 16 pedidos por día. Investigación: farmacias-relevamiento-provincias-2026-12-11.md §B1.
 */
export const JUJUY_TOWNS: { id: string; form: string; city: string; center: { lat: number; lon: number }; radiusKm: number }[] = [
  { id: 'abra-pampa', form: 'ABRA PAMPA', city: 'Abra Pampa', center: { lat: -22.7227, lon: -65.6971 }, radiusKm: 3 },
  { id: 'calilegua', form: 'CALILEGUA', city: 'Calilegua', center: { lat: -23.7751, lon: -64.7699 }, radiusKm: 2 },
  { id: 'el-carmen', form: 'EL CARMEN', city: 'El Carmen', center: { lat: -24.3889, lon: -65.2613 }, radiusKm: 3 },
  { id: 'fraile-pintado', form: 'FRAILE PINTADO', city: 'Fraile Pintado', center: { lat: -23.944, lon: -64.8031 }, radiusKm: 3 },
  { id: 'humahuaca', form: 'HUMAHUACA', city: 'Humahuaca', center: { lat: -23.2059, lon: -65.3477 }, radiusKm: 3 },
  { id: 'la-esperanza', form: 'LA ESPERANZA', city: 'La Esperanza', center: { lat: -24.2247, lon: -64.838 }, radiusKm: 3 },
  { id: 'la-mendieta', form: 'LA MENDIETA', city: 'La Mendieta', center: { lat: -24.3143, lon: -64.9666 }, radiusKm: 2 },
  { id: 'la-quiaca', form: 'LA QUIACA', city: 'La Quiaca', center: { lat: -22.1045, lon: -65.5964 }, radiusKm: 3 },
  { id: 'libertador', form: 'LDOR. GRAL SAN MARTIN', city: 'Libertador General San Martín', center: { lat: -23.8148, lon: -64.7931 }, radiusKm: 4 },
  { id: 'monterrico', form: 'MONTERRICO', city: 'Monterrico', center: { lat: -24.4427, lon: -65.1661 }, radiusKm: 3 },
  { id: 'palpala', form: 'PALPALA', city: 'Palpalá', center: { lat: -24.2573, lon: -65.2137 }, radiusKm: 4 },
  { id: 'perico', form: 'PERICO', city: 'Perico', center: { lat: -24.3756, lon: -65.1175 }, radiusKm: 4 },
  { id: 'san-pedro-jujuy', form: 'SAN PEDRO DE JUJUY', city: 'San Pedro de Jujuy', center: { lat: -24.2313, lon: -64.8682 }, radiusKm: 4 },
  { id: 'san-salvador-de-jujuy', form: 'SAN SALVADOR DE JUJUY', city: 'San Salvador de Jujuy', center: { lat: -24.1858, lon: -65.2991 }, radiusKm: 7 },
  { id: 'tilcara', form: 'TILCARA', city: 'Tilcara', center: { lat: -23.5769, lon: -65.3934 }, radiusKm: 3 },
  { id: 'yuto', form: 'YUTO', city: 'Yuto', center: { lat: -23.6427, lon: -64.4717 }, radiusKm: 3 },
];
export const JUJUY_PAGE = 'https://turnosjujuy.com.ar/';

DUTY_SOURCES.push(
  // Neuquén capital (Municipalidad): la lista del día con su fecha; la cambian a media mañana. Su robots.txt cierra el sitio solo a bots de
  // IA nombrados uno por uno (este pedido no es uno de ellos). Investigación: farmacias-relevamiento-provincias-2026-12-11.md §B2.
  { id: 'neuquen', name: 'Municipalidad de Neuquén', url: 'https://www.neuquencapital.gov.ar/farmacias-de-la-ciudad/', changeHour: 8, fetchAfter: 12 },
  // Gualeguaychú (Municipalidad, con la lista del Círculo Farmacéutico): «Hoy» y «Mañana», de 8 a 8, sin fecha (§B4).
  { id: 'gualeguaychu', name: 'Municipalidad de Gualeguaychú (Círculo Farmacéutico Gualeguaychú)', url: 'https://gualeguaychu.gov.ar/farmaciasdeturno', changeHour: 8, fetchAfter: 12 },
  ...JUJUY_TOWNS.map((t) => ({
    id: `jujuy-${t.id}`,
    name: `Colegio Farmacéutico de Jujuy (${t.city})`,
    url: JUJUY_PAGE,
    changeHour: 8,
    body: () => `localidad=${encodeURIComponent(t.form)}`,
  })),
);

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
const RETRY_MS = 3 * 3_600_000;
const LAST_HOUR = 22;
/** Una página de turnos más chica que esto es un error o una página vacía. */
const MIN_BYTES = 200;

/** La fecha del turno vigente a esa hora y si ya pasó una hora del cambio (para consultar). */
export function dutyDay(now: Date, changeHour: number, fetchAfter = 0): { day: string; ready: boolean } {
  const { day, hour } = localParts(now, TIME_ZONE);
  const minutes = Number(new Intl.DateTimeFormat('en', { timeZone: TIME_ZONE, minute: '2-digit' }).format(now));
  const h = hour + minutes / 60;
  return { day, ready: h >= Math.max(changeHour + 1, fetchAfter) && h < LAST_HOUR };
}

export const historyPath = (dir: string, source: string, day: string) => join(dir, 'pharmacy-history', source, `${day}.html.gz`);

export interface HistoryResult {
  saved: string[];
  failed: { id: string; error: string }[];
}

/** Lo que se intentó por última vez, por fuente (para no insistir con una que falla). */
export type HistoryAttempts = Map<string, number>;

/** Una pasada: guarda la página del día de cada fuente que todavía no la tiene. */
export async function collectDutyHistory(
  dir: string,
  now: Date,
  attempts: HistoryAttempts,
  fetchImpl: typeof fetch = fetch,
  sources: DutySource[] = DUTY_SOURCES,
): Promise<HistoryResult> {
  const result: HistoryResult = { saved: [], failed: [] };
  for (const s of sources) {
    const { day, ready } = dutyDay(now, s.changeHour, s.fetchAfter);
    const file = historyPath(dir, s.id, day);
    if (!ready || existsSync(file)) continue;
    const last = attempts.get(s.id);
    if (last !== undefined && now.getTime() - last < RETRY_MS) continue;
    attempts.set(s.id, now.getTime());
    try {
      const res = await fetchImpl(s.url, {
        method: s.body ? 'POST' : 'GET',
        headers: {
          'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)',
          ...(s.body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        },
        body: s.body?.(day),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length < MIN_BYTES) throw new Error(`respuesta de ${bytes.length} bytes`);
      mkdirSync(join(dir, 'pharmacy-history', s.id), { recursive: true });
      writeFileSync(file, gzipSync(bytes));
      result.saved.push(s.id);
    } catch (e) {
      result.failed.push({ id: s.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}
