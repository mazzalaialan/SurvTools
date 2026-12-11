import { getDocumentProxy } from 'unpdf';
import { fold, ocrWords, ocrWorkspace, renderPage, type OcrWord } from './ocr.ts';
import type { DutyPharmacy } from './today.ts';
import type { LpText } from './laPampa.ts';

/**
 * Formosa capital (Ministerio de Desarrollo Humano de Formosa): https://salud.formosa.gob.ar/farmacias enlaza los PDF del mes (el nombre
 * cambia cada mes: `archivo_turnos_<hash>.pdf`), uno de «Formosa Capital» y otro del «Interior provincial». El de la capital tiene una
 * página por semana («SEMANA DEL 01 AL 08 DE DICIEMBRE»), tres farmacias por día en orden, y al pie el cuadro «ABIERTO LAS 24 HS. LUNES A
 * DOMINGOS» con las que atienden siempre. Está dibujado en CorelDRAW: varios nombres y direcciones son curvas, no texto, así que se lee
 * con OCR (las columnas, por la posición de cada palabra). Turnos de 8:30 a 8:30 (lo dice el Ministerio al publicarlos). Sin licencia
 * declarada: se usa con crédito. Investigación: farmacias-24h (2026-12-11).
 */
export const FORMOSA_PAGE = 'https://salud.formosa.gob.ar/farmacias';
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const PER_DAY = 3;

/** Una fila leída: nombre, dirección y teléfono tal como salen del OCR. */
export interface FormosaRow {
  name: string;
  address: string;
  phone: string;
}
/** Una semana: el primer y el último día, las filas en orden y las de 24 horas del pie. */
export interface FormosaWeek {
  from: number;
  to: number;
  rows: FormosaRow[];
  allDay: { name: string; address: string }[];
}

/** Las palabras de una página → renglones (por la altura de cada palabra), de arriba abajo y de izquierda a derecha. */
function lines(words: OcrWord[]): OcrWord[][] {
  const out: OcrWord[][] = [];
  for (const w of [...words].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const mid = w.y + w.h / 2;
    const l = out.find((r) => Math.abs(r[0]!.y + r[0]!.h / 2 - mid) < Math.max(14, w.h * 0.45));
    if (l) l.push(w);
    else out.push([w]);
  }
  return out.map((l) => l.sort((a, b) => a.x - b.x));
}
const join = (ws: OcrWord[]) => ws.map((w) => w.text).join(' ');

/** Una página de la semana leída con OCR (palabras con su caja). null si no es una página de turnos de la capital. */
export function parseFormosaPage(words: OcrWord[], width = 3000): FormosaWeek | null {
  const ls = lines(words);
  const text = ls.map(join);
  const week = text.map((t) => t.match(/SEMANA\s+DEL\s+(\d{1,2})\s+AL\s+(\d{1,2})/i)).find(Boolean);
  const head = ls.findIndex((l) => l.some((w) => /TEL[ÉE]FONO/i.test(w.text)));
  const foot = ls.findIndex((l, i) => i > head && l.some((w) => /^ABIERTO/i.test(w.text)));
  if (!week || head < 0 || foot < 0) return null;
  // Las columnas salen del encabezado; si el OCR no leyó «DIRECCIÓN», a un 27 % del ancho (diciembre de 2026: 838 de 3000).
  const dirX = (ls[head]!.find((w) => /DIRECCI/i.test(w.text))?.x ?? width * 0.27) - 40;
  const telX = ls[head]!.find((w) => /TEL[ÉE]FONO/i.test(w.text))!.x - 60;
  const rows: FormosaRow[] = [];
  for (const l of ls.slice(head + 1, foot)) {
    const name = join(l.filter((w) => w.x < dirX));
    const address = join(l.filter((w) => w.x >= dirX && w.x < telX));
    const phone = join(l.filter((w) => w.x >= telX));
    // Una fila es una farmacia si tiene nombre o dirección con letras (los teléfonos sueltos de dos renglones no cuentan).
    if (/\p{L}{2}/u.test(name) || /\p{L}{3}/u.test(address)) rows.push({ name, address, phone });
    else if (rows.length && /\d{5}/.test(phone) && !/\d{5}/.test(rows.at(-1)!.phone)) rows.at(-1)!.phone = phone;
  }
  // El pie: «FARMACIA SAN LUIS - MARIANO MORENO 602».
  const allDay = text
    .slice(foot)
    .map((t) => t.match(/FARMACIA\s+(.+?)\s+-\s+(.+)$/i))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ name: m[1]!.trim(), address: m[2]!.trim() }));
  return { from: Number(week[1]), to: Number(week[2]), rows, allDay };
}

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|E|Esq)\b/g, (w) => w.toLowerCase())
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|S\.c\.s|S\.a)\b/gi, (w) => w.toUpperCase())
    .replace(/\bMz\b\.?/gi, 'Mz.')
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());

/** Limpia el nombre leído: separadores que el OCR toma de la tabla («—», «|», «“»), «ANEXO |» → «ANEXO I», «IIl» → «III». */
export function formosaName(n: string): string {
  const t = n
    .replace(/\bANEXO\s*[|l1]\s*$/i, 'ANEXO I')
    .replace(/\bII[l1|]\b/g, 'III')
    .replace(/\bI[l1]\b/g, 'II')
    .split(/\s+/)
    .filter((w) => /[\p{L}\d]/u.test(w))
    .join(' ')
    .replace(/^FARMACIA\s+/i, '')
    .replace(/(\p{L})(S\.C\.S)\b/u, '$1 $2')
    .replace(/^B\s*Y\s*V$/i, 'ByV');
  if (/\bFARMACIA\b/i.test(t)) return titleCase(t); // «MI FARMACIA», no «Farmacia Mi Farmacia»
  return `Farmacia ${t === 'ByV' ? t : titleCase(t)}`;
}
/** Limpia la dirección: «N.*», «N.9», «N.?» (el «N.°» mal leído) fuera, «B*» y «8*» → «B°», separadores de la tabla fuera. */
export function formosaAddress(a: string): string {
  const t = a
    .replace(/^[|—–“”"\s]+/, '')
    .replace(/\bN\s*\.\s*[°º*?9]\s*/g, '')
    .replace(/(^|\s)[B8]\s*[*°º”"]+\s*/g, '$1B° ')
    .replace(/(^|-\s)B\s+(?=[A-ZÁÉÍÓÚ]{3})/g, '$1B° ')
    .replace(/\bESO\.(?=\s)/g, 'ESQ.')
    .replace(/\s[|—–“”"]+(?=\s|$)/g, ' ')
    .replace(/^[|—–“”"\s]+|[|—–“”"\s-]+$/g, '')
    .replace(/\s+/g, ' ');
  return titleCase(t)
    .replace(/\bAv\.(?=\p{L})/gu, 'Av. ')
    .replace(/\bS\/N\b/gi, 's/n');
}
/** Teléfono: el primero del renglón, como viene escrito («3704-246408» → «3704 246408»); los de 7 cifras son de la ciudad (0370). */
export function formosaPhone(p: string): string {
  const first = (p.replace(/^(TEL|CEL)\s*:?\s*/i, '').split(/\s+[|/]\s+|\s+-\s+/)[0] ?? '').replace(/[^\d-]/g, '');
  const n = first.replace(/\D/g, '');
  if (n.length === 7) return `0370 ${n}`;
  return n.length >= 10 ? first.replace(/-+/g, ' ').trim() : '';
}

/**
 * Las semanas del mes → las farmacias de cada fecha y las de 24 horas. Cada semana tiene que traer justo tres filas por día y los días,
 * del 1 al último sin huecos: si no, el OCR leyó mal y no se usa (se reintenta al día siguiente). La dirección y el teléfono de cada
 * farmacia son los que más se repiten en el mes (una lectura mala suelta, «4473937» por «4473932», pierde).
 */
export function formosaMonth(weeks: FormosaWeek[], month: string): { days: Record<string, DutyPharmacy[]>; allDay: DutyPharmacy[] } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const sorted = [...weeks].sort((a, b) => a.from - b.from);
  let next = 1;
  for (const w of sorted) {
    if (w.from !== next) throw new Error(`Formosa: la semana que empieza el ${w.from} no sigue a la anterior (se esperaba el ${next})`);
    const n = w.to - w.from + 1;
    if (w.rows.length !== n * PER_DAY) throw new Error(`Formosa: la semana del ${w.from} al ${w.to} tiene ${w.rows.length} farmacias y no ${n * PER_DAY}`);
    next = w.to + 1;
  }
  if (next !== last + 1) throw new Error(`Formosa: faltan días al final del mes (llega al ${next - 1})`);
  const vote = new Map<string, { names: Map<string, number>; addresses: Map<string, number>; phones: Map<string, number> }>();
  const keyOf = (name: string) => fold(formosaName(name)).replace(/[^a-z0-9]/g, '');
  const count = (mp: Map<string, number>, v: string) => v && mp.set(v, (mp.get(v) ?? 0) + 1);
  const note = (name: string, address: string, phone: string) => {
    const k = keyOf(name);
    const v = vote.get(k) ?? vote.set(k, { names: new Map(), addresses: new Map(), phones: new Map() }).get(k)!;
    count(v.names, formosaName(name));
    count(v.addresses, formosaAddress(address));
    count(v.phones, formosaPhone(phone));
  };
  for (const w of sorted) {
    for (const r of w.rows) if (!/\p{L}{2}/u.test(r.name)) throw new Error(`Formosa: una farmacia sin nombre en la semana del ${w.from} (${r.address})`);
    for (const r of w.rows) note(r.name, r.address, r.phone);
    for (const a of w.allDay) note(a.name, a.address, '');
  }
  const best = (mp: Map<string, number>) => [...mp].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const pharmacy = (name: string): DutyPharmacy => {
    const v = vote.get(keyOf(name))!;
    const phone = best(v.phones);
    return { name: best(v.names), address: best(v.addresses), ...(phone ? { phone } : {}) };
  };
  const days: Record<string, DutyPharmacy[]> = {};
  for (const w of sorted)
    for (let d = w.from; d <= w.to; d++) days[`${month}-${String(d).padStart(2, '0')}`] = w.rows.slice((d - w.from) * PER_DAY, (d - w.from + 1) * PER_DAY).map((r) => pharmacy(r.name));
  const allDay = [...new Map(sorted.flatMap((w) => w.allDay).map((a) => [keyOf(a.name), pharmacy(a.name)])).values()];
  return { days, allDay };
}

/** Los enlaces a los PDF de turnos y el mes que dice el título («Farmacias de Turnos de Diciembre»). */
export function formosaLinks(html: string): { month: number | null; pdfs: string[] } {
  const title = html.match(/Farmacias de Turnos de\s+([A-Za-zÁÉÍÓÚáéíóú]+)/i)?.[1];
  const month = title ? MONTHS.indexOf(fold(title)) + 1 || null : null;
  const pdfs = [...new Set([...html.matchAll(/href="(https:\/\/archivos\.formosa\.gob\.ar\/[^"]*archivo_turnos_[0-9a-f]+\.pdf)"/gi)].map((m) => m[1]!))];
  return { month, pdfs };
}

/** El texto de un PDF (lo que no es curva), para saber si es el de la capital y de qué mes. */
async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await getDocumentProxy(bytes);
  const page = await doc.getPage(1);
  const c = await page.getTextContent();
  return (c.items as { str?: string }[]).map((i) => i.str ?? '').join(' ');
}

/** Las páginas del PDF de la capital leídas con OCR (palabras con su caja, a 200 ppp). */
export async function ocrFormosa(pdfBytes: Uint8Array): Promise<OcrWord[][]> {
  const ws = ocrWorkspace(pdfBytes);
  try {
    const doc = await getDocumentProxy(pdfBytes.slice());
    const out: OcrWord[][] = [];
    for (let p = 1; p <= doc.numPages; p++) out.push(await ocrWords(await renderPage(ws.pdf, p, 200, ws.dir), 6));
    return out;
  } finally {
    ws.done();
  }
}

/** El PDF del mes que dice `kind` en su texto («formosa capital» o «interior provincial»). null si la página muestra otro mes. */
async function formosaPdf(month: string, kind: string, fetchImpl: typeof fetch): Promise<Uint8Array | null> {
  const res = await fetchImpl(FORMOSA_PAGE, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // La página es ISO-8859-1.
  const html = new TextDecoder('latin1').decode(await res.arrayBuffer());
  const { month: shown, pdfs } = formosaLinks(html);
  const [y, m] = month.split('-').map(Number) as [number, number];
  if (shown !== m) return null;
  for (const url of pdfs) {
    const r = await fetchImpl(url, { headers: UA, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    const t = fold(await pdfText(bytes.slice()));
    // «DICIEMBRE 2026» (el año a veces sale partido: «202 6»).
    if (t.includes(kind) && t.includes(MONTHS[m - 1]!) && t.replace(/\s+/g, '').includes(String(y))) return bytes;
  }
  return null;
}

/**
 * El mes de Formosa capital: la página del Ministerio, el PDF de la capital de ese mes y su OCR. null si todavía no está el mes pedido
 * (la página muestra uno solo, el vigente).
 */
export async function loadFormosa(month: string, fetchImpl: typeof fetch, ocr = ocrFormosa): Promise<{ changeHour: number; days: Record<string, DutyPharmacy[]>; allDay: DutyPharmacy[] } | null> {
  const bytes = await formosaPdf(month, 'formosa capital', fetchImpl);
  if (!bytes) return null;
  const weeks = (await ocr(bytes)).map((w) => parseFormosaPage(w)).filter((w): w is FormosaWeek => !!w);
  return { changeHour: 8.5, ...formosaMonth(weeks, month) };
}

/**
 * Interior provincial: el otro PDF del mes (cuatro páginas, una fila por farmacia: nombre, dirección, días del mes, localidad y teléfono;
 * varias celdas en dos renglones). A diferencia del de la capital, trae el texto (diciembre de 2026): se lee por la posición de cada
 * texto, sin OCR (Tesseract confundía los días de dos renglones). Si un mes viene en curvas, no hay filas y falla (lo avisa la vigilancia).
 * Sin hora de cambio de turno.
 */
export const FORMOSA_TOWNS = [
  // id, cómo la escribe el PDF (sin acentos), nombre, centro, radio (km), departamento y localidad censal de Georef.
  ['ingeniero-juarez', 'ingeniero juarez', 'Ingeniero Juárez', { lat: -23.8904, lon: -61.8503 }, 4, 'Matacos', '34028010'],
  ['las-lomitas', 'las lomitas', 'Las Lomitas', { lat: -24.7075, lon: -60.5943 }, 4, 'Patiño', '34035100'],
  ['comandante-fontana', 'cte. fontana', 'Comandante Fontana', { lat: -25.3349, lon: -59.6827 }, 3, 'Patiño', '34035030'],
  ['estanislao-del-campo', 'estanislao del campo', 'Estanislao del Campo', { lat: -25.0536, lon: -60.0907 }, 3, 'Patiño', '34035050'],
  ['ibarreta', 'ibarreta', 'Ibarreta', { lat: -25.2103, lon: -59.8547 }, 3, 'Patiño', '34035080'],
  ['el-espinillo', 'el espinillo', 'El Espinillo', { lat: -24.9814, lon: -58.5527 }, 3, 'Pilagás', '34042020'],
  ['laguna-blanca', 'laguna blanca', 'Laguna Blanca', { lat: -25.1317, lon: -58.2469 }, 3, 'Pilcomayo', '34049020'],
  ['mayor-villafane', 'av. mayor edmundo villafane', 'Mayor Villafañe', { lat: -26.2051, lon: -59.0771 }, 3, 'Pirané', '34056010'],
  ['villa-213', 'villa 213', 'Villa Dos Trece', { lat: -26.1872, lon: -59.3671 }, 3, 'Pirané', '34056050'],
  ['el-colorado', 'el colorado', 'El Colorado', { lat: -26.309, lon: -59.3723 }, 4, 'Pirané', '34056020'],
  ['palo-santo', 'palo santo', 'Palo Santo', { lat: -25.5645, lon: -59.3378 }, 3, 'Pirané', '34056030'],
  ['pirane', 'pirane', 'Pirané', { lat: -25.7283, lon: -59.1063 }, 4, 'Pirané', '34056040'],
  ['clorinda', 'clorinda', 'Clorinda', { lat: -25.29, lon: -57.7125 }, 6, 'Pilcomayo', '34049010'],
] as const;
export type FormosaTown = (typeof FORMOSA_TOWNS)[number][0];

/** Una fila del interior: los textos de cada celda, unidos de arriba abajo. */
export interface InteriorRow {
  name: string;
  address: string;
  days: string;
  town: string;
  phone: string;
}

/** Los textos de cada página, con `y` medida desde arriba. */
export async function interiorTexts(bytes: Uint8Array): Promise<LpText[][]> {
  const doc = await getDocumentProxy(bytes);
  const out: LpText[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const h = page.getViewport({ scale: 1 }).height;
    const c = await page.getTextContent();
    out.push(
      (c.items as { str?: string; transform?: number[] }[])
        .filter((i) => i.str?.trim() && i.transform)
        .map((i) => ({ x: Math.round(i.transform![4]!), y: Math.round(h - i.transform![5]!), size: Math.round(Math.abs(i.transform![0]!) * 10) / 10, str: i.str!.trim() })),
    );
  }
  return out;
}

/**
 * Una página → sus filas. Las columnas salen del encabezado (FARMACIAS, DIRECCIÓN, DÍAS, LOCALIDAD, TELÉFONO); cada nombre abre una fila
 * (los de dos renglones, «SINDICATO LUZ / Y FUERZA», se unen) y el resto de los textos va a la fila cuyo nombre está más cerca en altura:
 * el nombre está centrado en su celda.
 */
export function parseInteriorPage(texts: LpText[]): InteriorRow[] {
  const head = texts.filter((t) => t.size >= 20 && /^(FARMACIAS|DIRECCI|D[IÍ]AS|LOCALIDAD|TEL[ÉE]FONO)/i.test(t.str)).sort((a, b) => a.x - b.x);
  if (head.length !== 5) return [];
  const cols = head.map((h) => h.x - 15);
  const col = (t: LpText) => cols.findLastIndex((c) => t.x >= c);
  const cells = texts.filter((t) => t.y > head[0]!.y + 10 && t.size < 20 && col(t) >= 0);
  const rows: { name: LpText[]; parts: LpText[][] }[] = [];
  for (const n of cells.filter((t) => col(t) === 0).sort((a, b) => a.y - b.y)) {
    const last = rows.at(-1);
    if (last && n.y - last.name.at(-1)!.y < 25) last.name.push(n);
    else rows.push({ name: [n], parts: [[], [], [], []] });
  }
  if (!rows.length) return [];
  const mid = (r: (typeof rows)[number]) => (r.name[0]!.y + r.name.at(-1)!.y) / 2;
  for (const t of cells) {
    if (col(t) === 0) continue;
    const r = rows.reduce((a, b) => (Math.abs(mid(b) - t.y) < Math.abs(mid(a) - t.y) ? b : a));
    r.parts[col(t) - 1]!.push(t);
  }
  // De arriba abajo; en el mismo renglón (±5), de izquierda a derecha («SAN MARTÍN -» «ESQ. RIVADAVIA»).
  const text = (ts: LpText[]) =>
    [...ts]
      .sort((a, b) => (Math.abs(a.y - b.y) <= 5 ? a.x - b.x : a.y - b.y))
      .map((t) => t.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  return rows.map((r) => ({ name: text(r.name), address: text(r.parts[0]!), days: text(r.parts[1]!), town: text(r.parts[2]!), phone: text(r.parts[3]!) }));
}

/**
 * «1-3-5-7-9-11-13-15-1 -19-21…» → los días. Al cortar el renglón el PDF a veces pierde un día de una serie regular («…13-15 / 19-21…» en
 * El Espinillo, «15-1 / -19» en Estanislao del Campo, diciembre de 2026): si todos los saltos son iguales salvo alguno del doble, se
 * completa. Lo que no sube (el «1» suelto) se descarta. No se extiende la serie más allá del último día escrito.
 */
export function interiorDays(s: string, last: number): number[] {
  const d: number[] = [];
  for (const n of s.split(/\D+/).filter(Boolean).map(Number)) if (n >= 1 && n <= last && n > (d.at(-1) ?? 0)) d.push(n);
  const steps = d.slice(1).map((n, i) => n - d[i]!);
  const step = Math.min(...steps);
  if (steps.filter((x) => x === step).length < 2 || !steps.every((x) => x === step || x === 2 * step)) return d;
  return d.flatMap((n, i) => (steps[i] === 2 * step ? [n, n + step] : [n]));
}

/** Teléfono: el primero que se entiende; los que vienen sin característica llevan la más común de su localidad («432682» → «3715 432682»). */
function interiorPhone(s: string, area: string): string {
  for (const t of s.match(/\d{2,5}-\d{5,8}|\d{6,8}/g) ?? []) {
    const [a, n] = t.includes('-') ? (t.split('-') as [string, string]) : [area, t];
    if ((a.replace(/^0/, '') + n).length === 10) return `${a} ${n}`;
  }
  return '';
}

/**
 * Las filas de las cuatro páginas → las farmacias de cada fecha, por localidad. Falla si una localidad de la lista no aparece o le faltan
 * más de tres días (el PDF cambió o vino en curvas). En diciembre de 2026, el 31 de Clorinda no tiene farmacia en el PDF.
 */
export function formosaInterior(rows: InteriorRow[], month: string): Record<FormosaTown, Record<string, DutyPharmacy[]>> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out = {} as Record<FormosaTown, Record<string, DutyPharmacy[]>>;
  for (const [id, label] of FORMOSA_TOWNS) {
    const mine = rows.filter((r) => fold(r.town) === label);
    const areas = new Map<string, number>();
    for (const a of mine.flatMap((r) => r.phone.match(/\b\d{3,4}(?=-\d{6,7}\b)/g) ?? [])) areas.set(a, (areas.get(a) ?? 0) + 1);
    const area = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const days: Record<string, DutyPharmacy[]> = {};
    for (const r of mine) {
      const phone = interiorPhone(r.phone, area);
      const p: DutyPharmacy = { name: formosaName(r.name), address: formosaAddress(r.address), ...(phone ? { phone } : {}) };
      for (const d of interiorDays(r.days, last)) (days[`${month}-${String(d).padStart(2, '0')}`] ??= []).push(p);
    }
    if (Object.keys(days).length < last - 3) throw new Error(`Formosa interior: ${label} tiene ${Object.keys(days).length} días de ${last}`);
    out[id] = days;
  }
  return out;
}

// Las 13 localidades salen del mismo PDF: se baja y se lee una vez por hora.
const interiorCache = new Map<string, { at: number; p: Promise<Record<FormosaTown, Record<string, DutyPharmacy[]>> | null> }>();

/** El mes de una localidad del interior (null si la página todavía muestra otro mes). */
export async function loadFormosaInterior(town: FormosaTown, month: string, fetchImpl: typeof fetch, read = interiorTexts): Promise<{ days: Record<string, DutyPharmacy[]> } | null> {
  let hit = interiorCache.get(month);
  if (!hit || Date.now() - hit.at > 3_600_000 || read !== interiorTexts) {
    const p = formosaPdf(month, 'interior provincial', fetchImpl).then(async (b) => (b ? formosaInterior((await read(b)).flatMap(parseInteriorPage), month) : null));
    interiorCache.set(month, (hit = { at: Date.now(), p }));
  }
  try {
    const all = await hit.p;
    return all ? { days: all[town] } : null;
  } catch (e) {
    interiorCache.delete(month);
    throw e;
  }
}
