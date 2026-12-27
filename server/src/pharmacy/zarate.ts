import type { DutyPharmacy } from './today.ts';
import { cropPage, dateDays, fold, lev, ocrLines, ocrWorkspace, pdfInfo } from './ocr.ts';

/**
 * Zárate y Lima (partido de Zárate): el Colegio de Farmacéuticos de Zárate publica el cartel del mes en PDF, una imagen por semana sin
 * texto (https://colfarmazarate.com/TURNOS-ZARATE.pdf y TURNOS-LIMA.pdf, el mismo nombre todos los meses): 8 tarjetas por página («LUNES 07»
 * y debajo, de a pares, el nombre en mayúsculas y la dirección). Se lee con OCR (ocr.ts) y el nombre, la dirección y el teléfono se
 * corrigen con el directorio del sitio (`administracion-de-turnos/index.js`; sus turnos no están al día, solo se usa el directorio).
 * Zárate: 3 farmacias por día; Lima: 1. De 8:30 a 8:30. Sin licencia declarada: se usa con crédito. Antes: tools/pharmacy-duty/ocr.mjs.
 */

export const ZARATE_PDFS = { zarate: 'https://colfarmazarate.com/TURNOS-ZARATE.pdf', lima: 'https://colfarmazarate.com/TURNOS-LIMA.pdf' } as const;
export const ZARATE_DIR = 'https://www.colfarmazarate.com/administracion-de-turnos/index.js';
// Las 8 tarjetas de cada página (4 por fila, 2 filas), en puntos de una página A4 apaisada (842 × 595).
const CARD_X = [110, 262, 414, 566];
const CARD_Y = [115, 318];
const CARD = [140, 190];
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };

type Town = keyof typeof ZARATE_PDFS;
type Directory = Map<string, { name: string; phone: string; address: string }>;

/** El directorio del sitio (un objeto de JavaScript: nombre, teléfono y dirección, de Zárate y de Lima). */
export function parseZarateDirectory(js: string): Record<Town, Directory> {
  const out: Record<Town, Directory> = { zarate: new Map(), lima: new Map() };
  const body = js.slice(Math.max(0, js.indexOf('const farmacias')));
  const li = body.search(/\blima:\s*\[/);
  const parts: [Town, string][] = [
    ['zarate', li < 0 ? body : body.slice(0, li)],
    ['lima', li < 0 ? '' : body.slice(li)],
  ];
  for (const [town, part] of parts)
    for (const m of part.matchAll(/farmacia:\s*'([^']*)',\s*tel[eé]fono:\s*'([^']*)',\s*direcci[oó]n:\s*'([^']*)'/g)) {
      if (!m[1]!.trim()) continue;
      out[town].set(fold(m[1]!), { name: m[1]!.trim(), phone: m[2]!.trim(), address: m[3]!.trim() });
    }
  return out;
}

/** Una tarjeta leída: «LUNES 07», y de a pares el nombre (en mayúsculas) y la dirección. */
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
type Card = { day: number; weekday: number; pharmacies: { name: string; address: string }[] };
export function parseZarateCard(lines: string[]): Card | null {
  const head = lines.findIndex((l) => /^(LUNES|MARTES|MI[EÉ]RCOLES|JUEVES|VIERNES|S[AÁ]BADO|DOMINGO)\s+(\d{1,2})\b/i.test(l));
  if (head < 0) return null;
  const m = lines[head]!.match(/^(\S+)\s+(\d{1,2})\b/)!;
  const day = Number(m[2]);
  const weekday = WEEKDAYS.indexOf(fold(m[1]!));
  const rest = lines.slice(head + 1).filter((l) => /[a-z]/i.test(l));
  const pharmacies: { name: string; address: string }[] = [];
  for (let i = 0; i < rest.length; i++) {
    const l = rest[i]!;
    // Un nombre: casi todo en mayúsculas.
    const upper = l.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
    if (upper && upper === upper.toUpperCase()) {
      const next = rest[i + 1];
      const isAddr = !!next && next.replace(/[^a-záéíóúñ]/g, '').length > 0;
      pharmacies.push({ name: l, address: isAddr ? next! : '' });
      if (isAddr) i++;
    }
  }
  return { day, weekday, pharmacies };
}

/**
 * El nombre del directorio que corresponde al que leyó el OCR (igual sin tildes, o el más parecido si difiere en pocas letras: dos, o una
 * de cada cuatro en los largos, como «VAN MARREWDI» por «Van Marrewijk»).
 */
export function matchName(ocrName: string, dir: Directory): string | null {
  const f = fold(ocrName);
  if (dir.has(f)) return dir.get(f)!.name;
  let best: { d: number; name: string } | null = null;
  for (const [k, v] of dir) {
    const d = lev(f, k);
    if (d <= Math.max(2, Math.floor(k.length / 4)) && (!best || d < best.d)) best = { d, name: v.name };
  }
  return best?.name ?? null;
}

/**
 * La dirección: la del directorio si la del OCR se le parece (el OCR confunde letras y números: «Eálix Panola 299» es «Félix Pagola 899»);
 * si no hay directorio o es otra (la farmacia se mudó), la del OCR, con «N*» o «No» como «N°».
 */
export function pickAddress(ocrAddr: string, dirAddr?: string): string {
  const o = (ocrAddr ?? '')
    .replace(/\bN[*o°º]\s*(?=\d)/g, 'N° ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!dirAddr) return o;
  const a = fold(o).replace(/[^a-z0-9]/g, '');
  const b = fold(dirAddr).replace(/[^a-z0-9]/g, '');
  return !a || lev(a, b) <= Math.max(4, Math.round(b.length * 0.3)) ? dirAddr.replace(/\bN[º°]\s*/g, 'N° ').trim() : o;
}

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y)\b/g, (w) => w.toLowerCase());

/** Las tarjetas leídas de un cartel → las farmacias de cada fecha (con el directorio) y los nombres que no están en él. */
export function zarateDays(cards: Card[], month: string, dir: Directory): { days: Map<string, DutyPharmacy[]>; unknown: string[] } | null {
  const unknown = new Set<string>();
  const days = new Map<string, DutyPharmacy[]>();
  const dated = dateDays(cards, month);
  // Cada tarjeta dice el día de la semana: si no coincide con la fecha que le tocó, el cartel es de otro mes (null).
  if ([...dated].some(([date, c]) => c.weekday >= 0 && new Date(`${date}T12:00:00Z`).getUTCDay() !== c.weekday)) return null;
  for (const [date, c] of dated) {
    days.set(
      date,
      c.pharmacies.map((p) => {
        const known = matchName(p.name, dir);
        if (!known) unknown.add(p.name);
        const name = known ?? titleCase(p.name);
        const d = dir.get(fold(name));
        return { name: `Farmacia ${name}`, address: pickAddress(p.address, d?.address), ...(d?.phone ? { phone: d.phone } : {}) };
      }),
    );
  }
  return { days, unknown: [...unknown] };
}

/** Las tarjetas de todas las páginas del cartel, leídas con OCR. */
export async function ocrZarateCards(pdfBytes: Uint8Array): Promise<Card[]> {
  const ws = ocrWorkspace(pdfBytes);
  try {
    const { pages, width } = await pdfInfo(ws.pdf);
    const dpi = 200;
    const k = dpi / 72 / (width / 842);
    const cards = [];
    for (let p = 1; p <= pages; p++)
      for (const y of CARD_Y)
        for (const x of CARD_X) {
          const box = [x, y, CARD[0]!, CARD[1]!].map((v) => Math.round(v * k)) as [number, number, number, number];
          const c = parseZarateCard(await ocrLines(await cropPage(ws.pdf, p, dpi, box, ws.dir)));
          if (c && c.pharmacies.length) cards.push(c);
        }
    return cards;
  } finally {
    ws.done();
  }
}

/**
 * El mes `month` de una localidad, o null si el cartel no lo cubre. Si el OCR salteó un día (falta una fecha entre la primera y la
 * última), no se arma: es mejor que la app siga con el calendario que trae que mostrar un mes con huecos.
 */
export async function loadZarate(town: Town, month: string, fetchImpl: typeof fetch, ocrCards = ocrZarateCards): Promise<{ changeHour: number; days: Record<string, DutyPharmacy[]> } | null> {
  const [pdfRes, dirRes] = await Promise.all([fetchImpl(ZARATE_PDFS[town], { headers: UA, signal: AbortSignal.timeout(60_000) }), fetchImpl(ZARATE_DIR, { headers: UA, signal: AbortSignal.timeout(60_000) })]);
  if (!pdfRes.ok) throw new Error(`HTTP ${pdfRes.status}`);
  const dir = dirRes.ok ? parseZarateDirectory(await dirRes.text())[town] : new Map();
  const cards = await ocrCards(new Uint8Array(await pdfRes.arrayBuffer()));
  const read = zarateDays(cards, month, dir);
  if (!read) return null;
  const { days, unknown } = read;
  const dates = [...days.keys()];
  for (let i = 1; i < dates.length; i++) if (Date.parse(dates[i]!) - Date.parse(dates[i - 1]!) !== 86_400_000) throw new Error(`falta un día antes del ${dates[i]} (el OCR no leyó una tarjeta)`);
  // Un nombre que no está en el directorio y aparece una sola vez es, casi seguro, una lectura mala.
  const once = unknown.filter((n) => [...days.values()].flat().filter((p) => p.name === `Farmacia ${titleCase(n)}`).length < 2);
  if (once.length) throw new Error(`el OCR leyó nombres que no están en el directorio: ${once.join(', ')}`);
  const mine = Object.fromEntries(dates.filter((d) => d.startsWith(`${month}-`)).map((d) => [d, days.get(d)!]));
  return Object.keys(mine).length ? { changeHour: 8.5, days: mine } : null;
}
