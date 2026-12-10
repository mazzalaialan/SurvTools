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

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
const RETRY_MS = 3 * 3_600_000;
const LAST_HOUR = 22;
/** Una página de turnos más chica que esto es un error o una página vacía. */
const MIN_BYTES = 200;

/** La fecha del turno vigente a esa hora y si ya pasó una hora del cambio (para consultar). */
export function dutyDay(now: Date, changeHour: number): { day: string; ready: boolean } {
  const { day, hour } = localParts(now, TIME_ZONE);
  const minutes = Number(new Intl.DateTimeFormat('en', { timeZone: TIME_ZONE, minute: '2-digit' }).format(now));
  const h = hour + minutes / 60;
  return { day, ready: h >= changeHour + 1 && h < LAST_HOUR };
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
    const { day, ready } = dutyDay(now, s.changeHour);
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
