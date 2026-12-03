import { getSetting, setSetting, type Db } from '../db.ts';
import type { CyanoLevel, CyanoPoint, CyanoState } from './pba.ts';

/**
 * Cianobacterias en Uruguay: los comunicados del Ministerio de Ambiente (https://www.gub.uy/ministerio-ambiente/comunicacion/comunicados),
 * que avisan por cuerpo de agua cuando hay una floración («Presencia de floraciones de cianobacterias en Laguna del Sauce (Maldonado)»).
 * No hay RSS ni datos abiertos (el WFS del Observatorio Ambiental da 403 y no se esquiva; el pedido de acceso está redactado): se lee
 * la lista HTML una vez por día y se toman los comunicados con «cianobacteria» en el título de los últimos `MAX_DAYS` días.
 * Sin licencia declarada: se usa con crédito (política del proyecto). El texto es el título y el resumen del comunicado, tal cual.
 *
 * El comunicado no da un nivel: un aviso de «presencia de floraciones» se muestra en naranja (el Ministerio pide evitar el uso
 * recreativo, como la bandera sanitaria), y uno que diga que terminó o que ya no hay, en verde. Es una equivalencia de VikArg, dicha
 * en la app. Los comunicados no traen coordenadas: van en `WATERS`, ubicadas con OpenStreetMap (2026-12-02); un cuerpo de agua que
 * no está en la tabla no se muestra (y la cuenta sale en `unknown`, para sumarlo).
 */

export const UY_LIST = 'https://www.gub.uy/ministerio-ambiente/comunicacion/comunicados';
const BASE = 'https://www.gub.uy';
const KEY = 'cyano:uruguay';
/** Un comunicado más viejo que esto ya no se muestra (no avisan cuando termina). */
export const MAX_DAYS = 30;

/** Cuerpos de agua (sin tildes, en minúsculas, como aparecen en los títulos) con su ubicación. */
export const WATERS: { match: RegExp; name: string; area: string; lat: number; lon: number; approx?: true }[] = [
  { match: /laguna del sauce/, name: 'Laguna del Sauce', area: 'Maldonado', lat: -34.807, lon: -55.0494 },
  { match: /laguna del diario/, name: 'Laguna del Diario', area: 'Maldonado', lat: -34.9015, lon: -55.0078 },
  { match: /laguna de los cisnes/, name: 'Laguna de los Cisnes', area: 'Maldonado', lat: -34.8542, lon: -55.1487 },
  { match: /laguna (de )?jose ignacio/, name: 'Laguna José Ignacio', area: 'Maldonado', lat: -34.8178, lon: -54.7023 },
  { match: /laguna garzon/, name: 'Laguna Garzón', area: 'Maldonado y Rocha', lat: -34.7752, lon: -54.56 },
  { match: /laguna de rocha/, name: 'Laguna de Rocha', area: 'Rocha', lat: -34.6204, lon: -54.3027 },
  { match: /laguna de castillos/, name: 'Laguna de Castillos', area: 'Rocha', lat: -34.3195, lon: -53.9323 },
  { match: /laguna negra/, name: 'Laguna Negra', area: 'Rocha', lat: -34.0358, lon: -53.6829 },
  { match: /laguna merin|lago merin/, name: 'Laguna Merín', area: 'Cerro Largo y Treinta y Tres', lat: -32.72, lon: -53.3, approx: true },
  { match: /rincon del bonete/, name: 'Embalse Rincón del Bonete', area: 'Tacuarembó y Durazno', lat: -32.83, lon: -56.4, approx: true },
  { match: /baygorria/, name: 'Embalse Rincón de Baygorria', area: 'Durazno y Tacuarembó', lat: -32.7789, lon: -56.6609 },
  { match: /palmar/, name: 'Embalse de Palmar', area: 'Soriano y Río Negro', lat: -33.0, lon: -57.35, approx: true },
  { match: /salto grande/, name: 'Embalse de Salto Grande', area: 'Salto', lat: -31.2, lon: -57.93, approx: true },
  { match: /paso severino/, name: 'Embalse Paso Severino', area: 'Florida', lat: -34.2059, lon: -56.3052 },
  { match: /canelon grande/, name: 'Embalse Canelón Grande', area: 'Canelones', lat: -34.4, lon: -56.13, approx: true },
];

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

export interface UyNotice {
  date: string;
  title: string;
  summary: string;
  url: string;
}

/** Los comunicados de la lista (fecha, título, resumen y enlace), en el orden de la página. */
export function parseUyList(html: string): UyNotice[] {
  const out: UyNotice[] = [];
  for (const m of html.matchAll(/<article\b[\s\S]*?<\/article>/g)) {
    const a = m[0];
    const date = a.match(/class="Box-info">\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const link = a.match(/<h3>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!date || !link) continue;
    const summary = a.match(/<\/h3>\s*<div>\s*<p>([\s\S]*?)<\/p>/);
    out.push({
      date: `${date[3]}-${date[2]!.padStart(2, '0')}-${date[1]!.padStart(2, '0')}`,
      title: decode(link[2]!),
      summary: summary ? decode(summary[1]!) : '',
      url: link[1]!.startsWith('http') ? link[1]! : `${BASE}${link[1]}`,
    });
  }
  return out;
}

/** El último comunicado de cianobacterias de cada cuerpo de agua conocido, de los últimos `MAX_DAYS` días. */
export function uyPoints(notices: UyNotice[], now = new Date()): { points: CyanoPoint[]; unknown: number } {
  const recent = notices
    .filter((n) => /cianobacteria/i.test(n.title) && now.getTime() - Date.parse(`${n.date}T12:00:00-03:00`) <= MAX_DAYS * 86_400_000)
    .sort((a, b) => b.date.localeCompare(a.date));
  const seen = new Set<string>();
  const points: CyanoPoint[] = [];
  let unknown = 0;
  for (const n of recent) {
    const w = WATERS.find((x) => x.match.test(fold(n.title)));
    if (!w) {
      unknown++;
      continue;
    }
    if (seen.has(w.name)) continue;
    seen.add(w.name);
    // Solo por el título: el resumen puede decir «disminuyó» con la floración todavía presente.
    const ended = /ausencia|finaliz|sin presencia|ya no hay/.test(fold(n.title));
    const level: CyanoLevel = ended ? 'VERDE' : 'NARANJA';
    points.push({
      municipio: w.area,
      punto: w.name,
      lat: w.lat,
      lon: w.lon,
      level,
      text: `${n.date.split('-').reverse().join('/')}. ${n.title}. ${n.summary} (${n.url})`.replace(/\s+/g, ' '),
      date: n.date,
      ...(w.approx ? { approx: true } : {}),
    });
  }
  return { points, unknown };
}

/** Lee la lista y guarda los puntos (puede quedar vacía: sin comunicados recientes no hay floraciones avisadas). */
export async function refreshUyCyano(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<CyanoState & { unknown: number }> {
  const res = await fetchImpl(UY_LIST, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg-server/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const notices = parseUyList(await res.text());
  if (!notices.length) throw new Error('la lista de comunicados cambió de formato');
  const { points, unknown } = uyPoints(notices, now);
  const state = { source: UY_LIST, viewer: UY_LIST, fetchedAt: now.toISOString(), modifiedAt: null, points, unknown };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function uyCyanoState(db: Db): CyanoState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as CyanoState) : null;
}
