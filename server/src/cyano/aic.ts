import { getDocumentProxy } from 'unpdf';
import { getSetting, setSetting, type Db } from '../db.ts';
import type { CyanoLevel, CyanoPoint, CyanoState } from './pba.ts';

/**
 * Cianobacterias en el embalse Ezequiel Ramos Mexía (Villa El Chocón, Neuquén): el «Pronóstico de alerta temprana por floraciones de
 * cianobacterias» de la AIC (Autoridad Interjurisdiccional de las Cuencas de los ríos Limay, Neuquén y Negro), que sale cada 2 a 5 días
 * en primavera y verano como un PDF de una página con dirección fija: `https://www.aic.gob.ar/sitio/archivos/AAAAMM/DD-MM-AA.pdf`.
 * Trae una tabla por día (nivel 0 a 3, densidad en cél/mL y el aspecto del agua con las precauciones).
 *
 * Términos de la AIC (https://www.aic.gob.ar/sitio/terminos-condiciones.aspx): se puede reproducir «mientras se mantengan el orden,
 * contenido del texto» y se identifiquen la fecha de emisión y la AIC como fuente. Por eso se copia la fila del día tal cual, con la
 * fecha del pronóstico, y la app cita a la AIC con el enlace al PDF. El color es una equivalencia de VikArg con las palabras de la
 * propia AIC: 0 «sin riesgo» → verde, 1 «riesgo bajo» → amarillo, 2 «riesgo medio» → naranja, 3 «riesgo alto» → rojo.
 * El PDF no trae coordenadas: un punto en la costa de Villa El Chocón (OpenStreetMap, 2026-12-02, aproximado).
 * Investigación y muestra: ~/vikarg-fishing-work/cianobacterias/README-2.md y muestras2/aic_fa_2026-11-30.pdf.
 */

export const AIC_BASE = 'https://www.aic.gob.ar/sitio/archivos';
export const AIC_VIEWER = 'https://www.aic.gob.ar/sitio/novedades-inicio';
const KEY = 'cyano:aic';
/** Hasta cuántos días atrás se busca el último pronóstico. */
const LOOKBACK_DAYS = 10;
const POINT = { municipio: 'Villa El Chocón (Neuquén)', punto: 'Embalse Ramos Mexía', lat: -39.26, lon: -68.8 };
const LEVELS: CyanoLevel[] = ['VERDE', 'AMARILLO', 'NARANJA', 'ROJO'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAY = /^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)$/i;

const pad = (n: number) => String(n).padStart(2, '0');
/** La dirección del PDF del pronóstico de un día (fecha en la hora de Argentina). */
export function aicPdfUrl(d: Date, folder = d): string {
  return `${AIC_BASE}/${folder.getUTCFullYear()}${pad(folder.getUTCMonth() + 1)}/${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${String(d.getUTCFullYear()).slice(2)}.pdf`;
}

export interface AicItem {
  str: string;
  x: number;
  y: number;
}

export interface AicDay {
  /** AAAA-MM-DD */
  date: string;
  level: 0 | 1 | 2 | 3;
  density: string;
  text: string;
}

/**
 * Las filas del pronóstico, armadas por posición (el texto del PDF sale desordenado): cada fila empieza con el día de la semana, el
 * número del día, el nivel y la densidad; el aspecto y las precauciones están a la derecha, a la misma altura o partidos en dos
 * renglones justo arriba y abajo. La fecha de la primera fila sale del encabezado («lunes, 30 de noviembre de 2026»).
 */
export function parseAicItems(items: AicItem[]): AicDay[] {
  const all = items.filter((i) => i.str.trim()).map((i) => ({ ...i, str: i.str.trim() }));
  const head = all.map((i) => i.str.match(/(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i)).find(Boolean);
  if (!head) throw new Error('el PDF no trae la fecha');
  const month0 = MONTHS.indexOf(head[2]!.toLowerCase());
  if (month0 < 0) throw new Error(`mes desconocido: ${head[2]}`);
  // Lo de abajo de «Niveles de alerta … para el …» es la referencia de los niveles, no el pronóstico.
  const footer = all.find((i) => /^Niveles de alerta de cianobacterias/i.test(i.str));
  const top = all.filter((i) => !footer || i.y > footer.y + 2);
  const rows = top.filter((i) => WEEKDAY.test(i.str)).sort((a, b) => b.y - a.y);
  let year = Number(head[3]);
  let month = month0;
  let prevDay = 0;
  return rows.flatMap((r) => {
    const same = top.filter((i) => Math.abs(i.y - r.y) < 4 && i.x > r.x).sort((a, b) => a.x - b.x);
    const day = Number(same[0]?.str);
    const level = Number(same[1]?.str);
    const density = same[2]?.str ?? '';
    if (!Number.isInteger(day) || ![0, 1, 2, 3].includes(level) || !/cél\/mL/i.test(density)) return [];
    if (prevDay && day < prevDay) {
      month = (month + 1) % 12;
      if (month === 0) year++;
    }
    prevDay = day;
    const descX = (same[2]?.x ?? 0) + 60;
    const text = top
      .filter((i) => i.x >= descX && Math.abs(i.y - r.y) <= 15)
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((i) => i.str)
      .join(' ');
    return [{ date: `${year}-${pad(month + 1)}-${pad(day)}`, level: level as AicDay['level'], density, text }];
  });
}

export async function aicPdfItems(buf: Uint8Array): Promise<AicItem[]> {
  const pdf = await getDocumentProxy(buf);
  const content = await (await pdf.getPage(1)).getTextContent();
  return content.items.flatMap((i) => ('str' in i ? [{ str: i.str, x: i.transform[4] as number, y: i.transform[5] as number }] : []));
}

/** El punto del embalse para el día de hoy (o el primer día que venga después; si ya pasaron todos, el último). */
export function aicPoint(days: AicDay[], today: string, pdfUrl: string): CyanoPoint | null {
  if (!days.length) return null;
  const d = days.find((x) => x.date === today) ?? days.find((x) => x.date > today) ?? days.at(-1)!;
  const fmt = (iso: string) => iso.split('-').reverse().join('/');
  const next = days.filter((x) => x.date > d.date).map((x) => `${fmt(x.date)}: nivel ${x.level}`);
  return {
    ...POINT,
    level: LEVELS[d.level]!,
    text: `${fmt(d.date)}. Nivel de alerta ${d.level} (${d.density}). ${d.text}${next.length ? ` Pronóstico: ${next.join('; ')}.` : ''} AIC, pronóstico del ${fmt(days[0]!.date)} (${pdfUrl}).`,
    date: d.date,
    approx: true,
  };
}

/** Hoy en la hora de Argentina, como fecha a medianoche UTC (para armar las direcciones). */
const argDay = (now: Date) => new Date(`${new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);

/** Busca el último PDF (de hoy hacia atrás), lo lee y guarda el punto. Si no hay ninguno reciente (fuera de temporada), queda lo anterior. */
export async function refreshAicCyano(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<CyanoState | null> {
  const today = argDay(now);
  for (let back = 0; back <= LOOKBACK_DAYS; back++) {
    const d = new Date(today.getTime() - back * 86_400_000);
    // La carpeta es la del mes de publicación: casi siempre el mismo del pronóstico; en el cambio de mes, se prueba también el anterior.
    const prevMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
    for (const url of [aicPdfUrl(d), ...(d.getUTCDate() <= 2 ? [aicPdfUrl(d, prevMonth)] : [])]) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg-server/1.0' } });
      if (!res.ok || !/pdf/i.test(res.headers.get('content-type') ?? 'application/pdf')) continue;
      const days = parseAicItems(await aicPdfItems(new Uint8Array(await res.arrayBuffer())));
      const point = aicPoint(days, today.toISOString().slice(0, 10), url);
      if (!point) throw new Error('el PDF de la AIC no trae filas legibles');
      const state: CyanoState = { source: url, viewer: AIC_VIEWER, fetchedAt: now.toISOString(), modifiedAt: null, points: [point] };
      setSetting(db, KEY, JSON.stringify(state));
      return state;
    }
  }
  return null;
}

export function aicCyanoState(db: Db): CyanoState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as CyanoState) : null;
}
