import { getDocumentProxy } from 'unpdf';
import { fold } from './ocr.ts';
import type { DutyPharmacy } from './today.ts';

/**
 * La Pampa: el Colegio de Farmacéuticos de La Pampa publica un PDF por mes y por ciudad (Santa Rosa y General Pico) en
 * https://colfarlp.org.ar/farmacias-de-turno-santa-rosa/ (el enlace cambia cada mes: `.../AAAA/MM/12-Farmacias-de-Turno-Santa-Rosa-
 * DICIEMBRE-2026_QR.pdf`). Arriba, el calendario: cada día con la letra de su grupo (A a L) debajo del número; abajo, la leyenda en dos
 * columnas: la letra grande del grupo y sus farmacias («BAGLIANI - Av. Mitre N° 134 | Te: 417500 2954599667»). Turnos de 8:30 a 8:30 (lo
 * dice el PDF). Tiene texto: se lee por la posición de cada palabra, sin OCR. Sin licencia declarada; robots.txt solo cierra /wp-admin/:
 * se usa con crédito. Reclamos: Subsecretaría de Salud Pública (lo dice el PDF). Relevamiento: contactos-colegios (2026-12-11).
 */
export const LA_PAMPA_PAGE = 'https://colfarlp.org.ar/farmacias-de-turno-santa-rosa/';
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export type LaPampaTown = 'santa-rosa' | 'general-pico';
const TOWN: Record<LaPampaTown, { file: RegExp; title: string; area: string }> = {
  'santa-rosa': { file: /Santa-Rosa/i, title: 'santa rosa', area: '2954' },
  'general-pico': { file: /Gral-Pico|General-Pico/i, title: 'general pico', area: '2302' },
};

/** Un texto del PDF con su posición (desde arriba) y el tamaño de la letra. */
export interface LpText {
  x: number;
  y: number;
  size: number;
  str: string;
}

/** Los textos de la primera página, con `y` medida desde arriba. */
export async function laPampaTexts(bytes: Uint8Array): Promise<LpText[]> {
  const doc = await getDocumentProxy(bytes);
  const page = await doc.getPage(1);
  const h = page.getViewport({ scale: 1 }).height;
  const c = await page.getTextContent();
  return (c.items as { str?: string; transform?: number[] }[])
    .filter((i) => i.str?.trim() && i.transform)
    .map((i) => ({ x: i.transform![4]!, y: h - i.transform![5]!, size: Math.abs(i.transform![0]!), str: i.str!.trim() }));
}

/**
 * El calendario: cada número de día (letra grande) con la letra que tiene debajo (~20 puntos más abajo, misma columna). Los días van en
 * orden de lectura; los que siguen al último del mes («1», «2» del mes que viene) no cuentan.
 */
export function laPampaCalendar(texts: LpText[], daysInMonth: number): Map<number, string> {
  const big = texts.filter((t) => t.size >= 18);
  const nums = big.filter((t) => /^\d{1,2}$/.test(t.str)).sort((a, b) => Math.round(a.y / 8) - Math.round(b.y / 8) || a.x - b.x);
  const letters = big.filter((t) => /^[A-L]$/.test(t.str));
  const out = new Map<number, string>();
  let expect = 1;
  for (const n of nums) {
    const d = Number(n.str);
    if (d !== expect) {
      if (expect > daysInMonth) break;
      throw new Error(`La Pampa: después del ${expect - 1} sigue el ${d}`);
    }
    const l = letters.filter((t) => t.y > n.y + 8 && t.y < n.y + 34 && Math.abs(t.x - n.x) < 18).sort((a, b) => a.y - b.y)[0];
    if (!l) throw new Error(`La Pampa: el ${d} no tiene letra de grupo`);
    out.set(d, l.str);
    expect++;
  }
  if (out.size !== daysInMonth) throw new Error(`La Pampa: el calendario tiene ${out.size} días y no ${daysInMonth}`);
  return out;
}

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|E|Esq)\b/g, (w) => w.toLowerCase())
    .replace(/\b(Ii|Iii|Iv|Xii|Xxiii|Scs|Srl|S\.c\.s)\b/gi, (w) => w.toUpperCase())
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());

/** Un renglón de la leyenda → la farmacia: «NOMBRE - dirección | Te: 417500 2954599667». */
export function laPampaEntry(line: string, area: string): DutyPharmacy | null {
  const m = line.match(/^(.+?)\s*-\s+(.+)$/) ?? line.match(/^(\D+?)-\s*(.+)$/);
  if (!m || !/\p{L}{2}/u.test(m[1]!)) return null;
  const [addrPart, ...rest] = m[2]!.split(/\s*\|\s*|\s+(?=(?:Te|Tel|Cel)\.?:?\s)/);
  // La dirección, sin el celular que a veces va pegado al final y sin «N°».
  const address = addrPart!
    .replace(/\s+\d{10}\s*$/, '')
    .replace(/\s*N\s*[°º]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*$/, '')
    .trim();
  const tail = [rest.join(' '), addrPart!.match(/\d{10}\s*$/)?.[0] ?? ''].join(' ');
  const land = tail.match(/(?:Te|Tel)\.?:?\s*(\d{6})\b/i)?.[1];
  const cel = tail.match(/Cel\.?:?\s*15\s*(\d{6})\b/i)?.[1];
  const mobile = tail.match(/\b(\d{10})\b/)?.[1];
  const phone = land ? `0${area} ${land}` : mobile ? `${mobile.slice(0, 4)} ${mobile.slice(4)}` : cel ? `0${area} 15 ${cel}` : '';
  const name = titleCase(m[1]!.replace(/\s+/g, ' ').trim());
  return { name: `Farmacia ${name}`, address: titleCase(address).replace(/\bAv\.(?=\p{L})/gu, 'Av. '), ...(phone ? { phone } : {}) };
}

/**
 * La leyenda: las farmacias de cada grupo. Los renglones (letra chica) se juntan por columna y altura; los bloques se separan por un
 * espacio más grande que el de un renglón, y cada bloque es del grupo cuya letra grande cae a su altura en esa columna.
 */
export function laPampaGroups(texts: LpText[], area: string): Map<string, DutyPharmacy[]> {
  const mid = 340;
  const small = texts.filter((t) => t.size < 14 && t.y > 450);
  const groupLetters = texts.filter((t) => t.size >= 18 && /^[A-L]$/.test(t.str) && t.y > 450);
  const out = new Map<string, DutyPharmacy[]>();
  for (const right of [false, true]) {
    const col = small.filter((t) => t.x >= mid === right);
    const rows: LpText[][] = [];
    for (const t of [...col].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const r = rows.find((x) => Math.abs(x[0]!.y - t.y) < 3);
      if (r) r.push(t);
      else rows.push([t]);
    }
    const lines = rows.map((r) => ({ y: r[0]!.y, text: r.sort((a, b) => a.x - b.x).map((t) => t.str).join(' ') })).filter((l) => /\p{L}{2}/u.test(l.text));
    const blocks: (typeof lines)[] = [];
    for (const l of lines) {
      const b = blocks.at(-1);
      if (b && l.y - b.at(-1)!.y < 17) b.push(l);
      else blocks.push([l]);
    }
    for (const b of blocks) {
      const letter = groupLetters.filter((g) => g.x >= mid === right && g.y >= b[0]!.y - 14 && g.y <= b.at(-1)!.y + 14);
      if (letter.length !== 1) throw new Error(`La Pampa: un bloque de la leyenda («${b[0]!.text}») no tiene una letra de grupo`);
      const list = b.map((l) => laPampaEntry(l.text, area)).filter((p): p is DutyPharmacy => !!p);
      out.set(letter[0]!.str, [...(out.get(letter[0]!.str) ?? []), ...list]);
    }
  }
  return out;
}

/** El mes de una ciudad: el calendario y la leyenda juntos. Cada letra del calendario tiene que estar en la leyenda. */
export function laPampaMonth(texts: LpText[], town: LaPampaTown, month: string): Record<string, DutyPharmacy[]> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const all = fold(texts.map((t) => t.str).join(' '));
  if (!all.includes(TOWN[town].title) || !all.includes(MONTHS[m - 1]!) || !all.includes(String(y))) throw new Error(`La Pampa: el PDF no es de ${TOWN[town].title} de ${month}`);
  const cal = laPampaCalendar(texts, new Date(Date.UTC(y, m, 0)).getUTCDate());
  const groups = laPampaGroups(texts, TOWN[town].area);
  const days: Record<string, DutyPharmacy[]> = {};
  for (const [d, g] of cal) {
    const list = groups.get(g);
    if (!list?.length) throw new Error(`La Pampa: el grupo ${g} no está en la leyenda`);
    days[`${month}-${String(d).padStart(2, '0')}`] = list;
  }
  return days;
}

/** El PDF del mes de esa ciudad, desde la página del Colegio. null si todavía no está ese mes. */
export async function loadLaPampa(town: LaPampaTown, month: string, fetchImpl: typeof fetch): Promise<{ changeHour: number; days: Record<string, DutyPharmacy[]> } | null> {
  const res = await fetchImpl(LA_PAMPA_PAGE, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const name = MONTHS[m - 1]!.toUpperCase();
  const url = [...html.matchAll(/href="(https:\/\/colfarlp\.org\.ar\/wp-content\/uploads\/[^"]+\.pdf)"/gi)]
    .map((x) => x[1]!)
    .find((u) => TOWN[town].file.test(u) && u.toUpperCase().includes(name) && u.includes(String(y)));
  if (!url) return null;
  const pdf = await fetchImpl(url, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!pdf.ok) throw new Error(`HTTP ${pdf.status} (${url})`);
  return { changeHour: 8.5, days: laPampaMonth(await laPampaTexts(new Uint8Array(await pdf.arrayBuffer())), town, month) };
}
