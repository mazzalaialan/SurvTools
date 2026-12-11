import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocumentProxy } from 'unpdf';
import { docText, xlsSheets, xlsxSheets, type Sheet } from './office.ts';
import { dutyDateAt, georefGeocode, type DutyPharmacy, type GeocodeFn } from './today.ts';
import { ocrAvailable } from './ocr.ts';
import { loadZarate } from './zarate.ts';
import { loadSantaFe } from './santaFe.ts';
import { FORMOSA_PAGE, FORMOSA_TOWNS, loadFormosa, loadFormosaInterior } from './formosa.ts';
import { LA_PAMPA_PAGE, loadLaPampa, type LaPampaTown } from './laPampa.ts';
import { ocrUshuaia } from './ushuaiaOcr.ts';
import { LA_PLATA_PDF, laPlataKnown, laPlataMonth, parseLaPlataPdf, type LpItem } from './laPlata.ts';

/**
 * Farmacias de turno de ciudades que publican **el calendario del mes** sin un ciclo fijo (pendiente 22): Río Negro (turnero del Colegio,
 * 24 localidades) y Chubut (Trelew, Puerto Madryn, Esquel y Comodoro: XLS, XLSX y DOC del Colegio, leídos con office.ts). No conviene meterlas en la app (habría que publicar una versión por mes): el servidor baja el mes una vez por día
 * (los encargados lo corrigen sobre la marcha), ubica las direcciones con Georef y lo sirve junto con las listas «solo hoy» en
 * `/api/pharmacy/today`, con la forma de un calendario de la app (`days` con cada fecha del mes). La app lo guarda y lo usa sin conexión
 * hasta que termina el mes. Hacia fin de mes también se baja el siguiente, si ya está cargado.
 *
 * Archivos: `<dataDir>/pharmacy-month/<fuente>-<AAAA-MM>.json` (el calendario armado) y la ubicación de cada dirección en
 * `<dataDir>/pharmacy-month/geocode.json`.
 */

/** Lo que se lee de un mes: la hora del cambio de turno (si la dice), las farmacias de cada fecha y las abiertas siempre. */
export interface MonthParsed {
  changeHour?: number;
  days: Record<string, DutyPharmacy[]>;
  allDay?: DutyPharmacy[];
}

export interface MonthSource {
  id: string;
  city: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  province: string;
  /** Departamento para Georef. */
  department: string;
  /** Localidad censal de Georef (más precisa que el departamento, que puede tener varias ciudades). */
  localidad?: string;
  source: string;
  /** La página del mes (`month` = AAAA-MM), si se lee con `parse`. */
  url?: (month: string) => string;
  /** En lugar de `url` y `parse`: baja y lee el mes por su cuenta (null si todavía no está publicado). */
  load?: (month: string, fetchImpl: typeof fetch, ctx: { dir: string }) => Promise<MonthParsed | null>;
  /** Las direcciones no son calles con número (La Plata: esquinas): no se buscan en Georef ni en OSM; se usa la ubicación que trae. */
  noGeocode?: boolean;
  /** Lo que ve la persona (el enlace de la app). */
  page: string;
  /** Lee la página del mes: la hora del cambio de turno (si la dice) y las farmacias de cada fecha. */
  parse?: (html: string, month: string) => MonthParsed;
  /** Cada cuántos días se vuelve a bajar (por defecto, 1). Florencio Varela pide un pedido por día del mes: una vez por semana. */
  refreshDays?: number;
}

const decode = (h: string) =>
  h
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&');
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const text = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * Turnero de Río Negro (https://colfarrn.org.ar/turnos/index.php?loc=N&m=AAAA-MM): el calendario del mes es una tabla con una celda por
 * día (`<span class="num">25</span>`) y las farmacias de ese día como enlaces «cómo llegar» (`a.farm`) cuyo destino es la dirección
 * («25 de Mayo 813, Viedma, Río Negro, Argentina») o, en algunas, las coordenadas. Arriba dice el horario («Turno de 8:30 a 8:30», «de 8am
 * a 8am»). Sin teléfono en el calendario.
 */
export function parseRioNegro(html: string, month: string): { changeHour?: number; days: Record<string, DutyPharmacy[]> } {
  const days: Record<string, DutyPharmacy[]> = {};
  // «8:30 a 8:30», «8am a 8am», «9.00 hs a 9.00 hs».
  const h = decode(html).match(/Turno de (\d{1,2})(?:[:.](\d{2}))?\s*(?:am|hs?\.?)?\s*a\s*\d/i);
  for (const cell of html.split('<td').slice(1)) {
    const link = cell.match(/[?&](?:amp;)?dia=(\d{4}-\d{2}-\d{2})"><span class="num">\d+<\/span>/);
    if (!link || !link[1]!.startsWith(month)) continue;
    const list: DutyPharmacy[] = [];
    for (const a of cell.matchAll(/<a class="farm"[^>]*href="[^"]*destination=([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const dest = decodeURIComponent(decode(a[1]!).replace(/\+/g, ' '));
      const name = text(a[2]!);
      if (!name) continue;
      const at = dest.match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/);
      list.push({
        name: /^farmacia\b/i.test(name) ? name : `Farmacia ${name}`,
        address: at ? '' : dest.replace(/,\s*[^,]+,\s*R[ií]o Negro,\s*Argentina$/i, '').trim(),
        ...(at ? { lat: Number(at[1]), lon: Number(at[2]) } : {}),
      });
    }
    if (list.length) days[link[1]!] = list;
  }
  return { ...(h ? { changeHour: Number(h[1]) + Number(h[2] ?? 0) / 60 } : {}), days };
}

const RN = 'Colegio de Farmacéuticos de Río Negro';
const rioNegro = (loc: number, id: string, city: string, center: [number, number], radiusKm: number, department: string, localidad?: string): MonthSource => ({
  id: `rio-negro-${id}`,
  city,
  center: { lat: center[0], lon: center[1] },
  radiusKm,
  province: 'Río Negro',
  department,
  ...(localidad ? { localidad } : {}),
  source: RN,
  url: (month) => `https://colfarrn.org.ar/turnos/index.php?loc=${loc}&m=${month}`,
  page: `https://colfarrn.org.ar/turnos/index.php?loc=${loc}`,
  parse: parseRioNegro,
});

const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
/** «SOCIAL 14» → «Social 14»; deja los romanos («XII») y las siglas cortas. */
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|El)\b/g, (w) => w.toLowerCase())
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Xiii|Xiv|Xv|Xvi|Xvii|Xviii|Xix|Xx|Xxi|Xxii|Xxiii|Xxiv|Xxv|Xxvi|Xxvii|Xxviii|Xxix|Xxx|Km)\b/g, (w) =>
      w === 'Km' ? 'km' : w.toUpperCase(),
    )
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());
const pharmacyName = (n: string) => {
  const t = titleCase(n.replace(/^(FARMACIAS?|FCIAS?\.?)\s+/i, '').trim());
  return /^fcias?\b|^farmacias\b/i.test(n.trim()) ? `Farmacias ${t}` : `Farmacia ${t}`;
};
/** Teléfono con la característica de la ciudad si viene sin ella («4461681» → «0297 446 1681»; «154218184» → «0297 15 421 8184»). */
const phoneWith = (area: string, t: string) => {
  const n = t.replace(/\D/g, '');
  const local = 10 - area.length;
  if (n.length === local) return `0${area} ${n}`;
  if (n.length === local + 2 && n.startsWith('15')) return `0${area} 15 ${n.slice(2)}`;
  return n;
};

/**
 * Separa el nombre (en mayúsculas) de la dirección (la primera palabra con minúsculas: «SER FARMA España 919», «GLOBAL GALES Av. Gales
 * 1310»). Si todo está en mayúsculas («DEL BARRIO HOLDICH 3»), la dirección son las dos últimas palabras.
 */
export function splitNameAddress(s: string): { name: string; address: string } {
  const words = s.replace(/\s+/g, ' ').trim().split(' ');
  let i = words.findIndex((w) => /\p{Ll}/u.test(w));
  // «SOCIAL 14 9 de julio 800», «PATAGONICAS 25 de mayo 540»: el número antes de «de» es parte de la calle.
  if (i > 0 && /^(de|del|y)$/.test(words[i]!) && /^\d+$/.test(words[i - 1]!)) i--;
  if (i < 0) i = words.length >= 3 && /^\d/.test(words.at(-1)!) ? words.length - 2 : words.length;
  return { name: words.slice(0, i).join(' '), address: words.slice(i).join(' ') };
}

/**
 * Chubut (Colegio Profesional de Farmacéuticos de la Provincia del Chubut, https://farmaceuticoschubut.com.ar/farmacias-de-turno/): una
 * tabla con un archivo por ciudad y por mes («Diciembre 2026 – (Trelew) Farmacias de Turno», con el enlace de descarga). Los nombres de
 * los archivos cambian cada mes: se lee la tabla una vez por pasada y se busca el del mes y la ciudad.
 */
const CHUBUT_PAGE = 'https://farmaceuticoschubut.com.ar/farmacias-de-turno/';
let chubutIndex: { at: number; html: string } | null = null;
export async function chubutFile(month: string, city: RegExp, fetchImpl: typeof fetch): Promise<Buffer | null> {
  if (!chubutIndex || Date.now() - chubutIndex.at > 3_600_000) {
    const res = await fetchImpl(CHUBUT_PAGE, { headers: UA, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Chubut: HTTP ${res.status}`);
    chubutIndex = { at: Date.now(), html: await res.text() };
  }
  const [y, m] = month.split('-').map(Number);
  for (const row of chubutIndex.html.split('<tr').slice(1)) {
    const title = fold(text(row.match(/data-label="Título">([\s\S]*?)<\/td>/)?.[1] ?? ''));
    if (!title.startsWith(`${MONTH_NAMES[m! - 1]} ${y}`) || !city.test(title)) continue;
    const href = row.match(/href="([^"]+\.(?:xlsx?|docx?))"/i)?.[1];
    if (!href) continue;
    const res = await fetchImpl(decode(href), { headers: UA, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Chubut: ${href}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  return null;
}
export const resetChubutIndex = () => (chubutIndex = null);

const WEEKDAY = /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/;
const isoDay = (month: string, d: number) => `${month}-${String(d).padStart(2, '0')}`;
const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
};

/** Puerto Madryn (XLS): «MARTES | 1 | SER FARMA  España 919». */
export function parseMadryn(sheets: Sheet[], month: string): MonthParsed {
  const days: Record<string, DutyPharmacy[]> = {};
  for (const r of sheets[0]?.rows ?? []) {
    const d = Number(r[1]);
    if (!WEEKDAY.test(fold(r[0] ?? '').trim()) || !d || d > daysIn(month) || !r[2]?.trim()) continue;
    const { name, address } = splitNameAddress(r[2]);
    days[isoDay(month, d)] = [{ name: pharmacyName(name), address: address.replace(/^Avda\.?\s+/i, 'Av. ') }];
  }
  return { days };
}

/**
 * Comodoro Rivadavia (XLS, hoja «COMODORO»): por día, tres zonas (centro, sur, norte) con «FARMACIA SARTORIO-EEUU 895-4461681»
 * (nombre, dirección y teléfono separados por guiones; a veces el teléfono va pegado a la dirección). Arriba, «HORARIO 9:00 HS A 9:00 HS».
 */
export function parseComodoro(sheets: Sheet[], month: string): MonthParsed {
  const sh = sheets.find((s) => /comodoro/i.test(s.name)) ?? sheets[0];
  const rows = sh?.rows ?? [];
  const hour = rows.slice(0, 3).flat().join(' ').match(/HORARIO\s*(\d{1,2})(?:[:.](\d{2}))?/i);
  const days: Record<string, DutyPharmacy[]> = {};
  for (const r of rows) {
    const d = Number(r[1]);
    if (!WEEKDAY.test(fold(r[0] ?? '').trim()) || !d || d > daysIn(month)) continue;
    const list: DutyPharmacy[] = [];
    for (const cell of r.slice(2)) {
      const c = cell.replace(/\s+/g, ' ').trim();
      if (!c) continue;
      const parts = c.split(/\s*-\s*/).filter(Boolean);
      const name = parts.shift()!;
      let phone = '';
      // «154933207 INT 211»: teléfono con interno.
      while (parts.length && /^\d[\d ]{6,}(\s*INT\.?\s*\d+)?$/i.test(parts.at(-1)!)) phone ||= parts.pop()!.replace(/\s*INT\.?\s*(\d+)/i, ' int. $1');
      let address = parts.join(', ');
      const tail = address.match(/\s(\d{7,10})$/);
      if (tail) (phone ||= tail[1]!), (address = address.slice(0, -tail[0].length));
      const int = phone.match(/ int\. \d+$/)?.[0] ?? '';
      list.push({
        name: pharmacyName(name),
        address: titleCase(address.replace(/N[°º]\s*/g, '')).replace(/\bEeuu\b/, 'EE. UU.'),
        ...(phone ? { phone: phoneWith('297', phone.replace(int, '')) + int } : {}),
      });
    }
    if (list.length) days[isoDay(month, d)] = list;
  }
  return { ...(hour ? { changeHour: Number(hour[1]) + Number(hour[2] ?? 0) / 60 } : {}), days };
}

/**
 * Esquel (XLSX): grilla de calendario: una fila con los números de los días (lunes a domingo) y debajo otra con la farmacia de cada uno
 * («FARMACIA  SOCIAL 14  9 de julio 800  2945590345»). La última semana sigue con los días del mes siguiente, que se descartan.
 */
export function parseEsquel(sheets: Sheet[], month: string): MonthParsed {
  const rows = sheets[0]?.rows ?? [];
  const days: Record<string, DutyPharmacy[]> = {};
  let last = 0;
  for (let i = 0; i + 1 < rows.length; i++) {
    const nums = rows[i]!.map((c) => (/^\d{1,2}$/.test(c.trim()) ? Number(c) : 0));
    if (nums.filter(Boolean).length < 2) continue;
    nums.forEach((d, j) => {
      if (!d || d <= last - 20 || d < last) return;
      last = d;
      const cell = (rows[i + 1]![j] ?? '').replace(/\s+/g, ' ').trim();
      if (!cell) return;
      const tel = cell.match(/\s(\d{6,10})$/);
      const body = (tel ? cell.slice(0, -tel[0].length) : cell).replace(/^FARMACIA\s+/i, '');
      // «AUSTRAL Antartida Argentina 564 451385»: el teléfono puede venir pegado.
      const { name, address } = splitNameAddress(body);
      days[isoDay(month, d)] = [{ name: pharmacyName(name), address: /\p{Ll}/u.test(address) ? address : titleCase(address), ...(tel ? { phone: phoneWith('2945', tel[1]!) } : {}) }];
    });
    i++;
  }
  return { days };
}

/**
 * Trelew (DOC del Colegio del Este del Chubut): renglones «1», «MARTES», «SADER ( MICHAEL JONES 1346)»; al final, «FARMACIAS CON ATENCION
 * 24HS» con las abiertas siempre.
 */
export function parseTrelew(doc: string, month: string): MonthParsed {
  const lines = doc
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const entry = (l: string): DutyPharmacy | null => {
    const m = l.match(/^(.*?)\s*\(\s*([\s\S]*?)\s*\)?$/);
    if (!m || !m[1]) return null;
    return { name: pharmacyName(m[1]), address: titleCase(m[2]!).replace(/\bEsq\b\.?/, 'esq.') };
  };
  const days: Record<string, DutyPharmacy[]> = {};
  const allDay: DutyPharmacy[] = [];
  let i24 = lines.findIndex((l) => /ATENCION 24/i.test(fold(l).toUpperCase()));
  if (i24 < 0) i24 = lines.length;
  for (let i = 0; i + 2 < i24; i++) {
    const d = Number(lines[i]);
    if (!/^\d{1,2}$/.test(lines[i]!) || !WEEKDAY.test(fold(lines[i + 1]!)) || d > daysIn(month)) continue;
    const e = entry(lines[i + 2]!);
    if (e) days[isoDay(month, d)] = [e];
    i += 2;
  }
  // Las de 24 horas: una por renglón; un paréntesis puede seguir en el renglón siguiente.
  const rest = lines.slice(i24 + 1).join(' ').match(/[^()]+\([^)]*\)/g) ?? [];
  for (const r of rest) {
    const e = entry(r.trim());
    if (e) allDay.push(e);
  }
  return { days, allDay };
}

const CH = 'Colegio Profesional de Farmacéuticos de la Provincia del Chubut';
const chubut = (
  id: string,
  city: string,
  re: RegExp,
  center: [number, number],
  radiusKm: number,
  department: string,
  localidad: string,
  read: (buf: Buffer, month: string) => MonthParsed,
): MonthSource => ({
  id: `chubut-${id}`,
  city,
  center: { lat: center[0], lon: center[1] },
  radiusKm,
  province: 'Chubut',
  department,
  localidad,
  source: CH,
  page: CHUBUT_PAGE,
  load: async (month, fetchImpl) => {
    const buf = await chubutFile(month, re, fetchImpl);
    return buf ? read(buf, month) : null;
  },
});
/** Office sin LibreOffice: XLS y DOC son CFB; XLSX, zip (office.ts). */
const sheetsOf = (buf: Buffer) => (buf[0] === 0x50 ? xlsxSheets(buf) : xlsSheets(buf));

/**
 * Trenque Lauquen (Municipalidad, https://www.trenquelauquen.gov.ar/farmacias/): JSON sin clave con los días de hoy a fin de mes, cada uno
 * con su farmacia (`farmacia`, `direccion`, `nrocalle`, `telefono`) y, los fines de semana y feriados, una de refuerzo (`refuerzo: "si"`,
 * de 10 a 22). Turno de 8 a 8. Los días que ya pasaron no vienen. Investigación: farmacias-relevamiento-ba-2026-12-11.md §1.6.
 */
export function parseTrenqueLauquen(json: string, month: string): MonthParsed {
  const list = JSON.parse(json) as { fecha?: string; farmacias?: { farmacia?: string; direccion?: string; nrocalle?: number | string; telefono?: string; refuerzo?: string }[] }[];
  const days: Record<string, DutyPharmacy[]> = {};
  for (const d of Array.isArray(list) ? list : []) {
    if (!d.fecha?.startsWith(month)) continue;
    const ph = (d.farmacias ?? [])
      .filter((f) => f.farmacia && f.direccion)
      .map((f) => ({
        name: `Farmacia ${f.farmacia!.trim()}${f.refuerzo === 'si' ? ' (refuerzo, de 10 a 22)' : ''}`,
        address: `${f.direccion!.trim()} ${f.nrocalle ?? ''}`.trim(),
        ...(f.telefono?.trim() ? { phone: phoneWith('2392', f.telefono) } : {}),
      }));
    if (ph.length) days[d.fecha] = ph;
  }
  return { changeHour: 8, days };
}

/**
 * Tres Arroyos (Colegio de Farmacéuticos, filial Tres Arroyos, https://www.colfarmatsas.com.ar/): la página trae el «Calendario de
 * turnos - Diciembre 2026» (dos o tres nombres por día, «Di Marco», «Franco Argentina») y el directorio de farmacias en los botones «Ver
 * detalles» (JSON con dirección, teléfono y coordenadas). Se cruzan por nombre. Turno de 8:30 a 8:30. Investigación: …-ba-… §1.7.
 */
export function parseTresArroyos(html: string, month: string): MonthParsed | null {
  const [y, m] = month.split('-').map(Number);
  const head = fold(decode(html)).match(/calendario de turnos\s*-\s*([a-z]+)\s+(\d{4})/);
  if (!head || head[1] !== MONTH_NAMES[m! - 1] || Number(head[2]) !== y) return null;
  const dir = new Map<string, DutyPharmacy>();
  for (const b of html.matchAll(/mostrarDetallesFarmacia\((\{[\s\S]*?\})\)/g)) {
    try {
      const f = JSON.parse(b[1]!.replace(/&quot;/g, '"').replace(/&amp;/g, '&')) as { nombre?: string; direccion?: string; telefono?: string; lat?: string; lng?: string };
      if (!f.nombre) continue;
      const lat = Number(f.lat);
      const lon = Number(f.lng);
      dir.set(fold(f.nombre).trim(), {
        name: `Farmacia ${f.nombre.trim()}`,
        address: (f.direccion ?? '').trim(),
        ...(f.telefono?.trim() ? { phone: f.telefono.trim() } : {}),
        ...(lat && lon ? { lat, lon } : {}),
      });
    } catch {
      // Un botón con otro formato: se saltea.
    }
  }
  const cal = html.slice(html.search(/Calendario de turnos/i));
  const days: Record<string, DutyPharmacy[]> = {};
  for (const cell of cal.split('<td').slice(1)) {
    const d = Number(cell.match(/<strong>(\d{1,2})<\/strong>/)?.[1]);
    if (!d || d > daysIn(month)) continue;
    const names = [...cell.matchAll(/<div class='small[^']*'>([^<]+)<\/div>/g)].map((x) => text(x[1]!));
    if (names.length) days[isoDay(month, d)] = names.map((n) => dir.get(fold(n).trim()) ?? { name: `Farmacia ${n}`, address: '' });
    if (/Todas las Farmacias/i.test(cell)) break;
  }
  return { changeHour: 8.5, days };
}

/** Los renglones de texto de una página (sin scripts ni estilos). */
const htmlLines = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** El directorio de Balcarce (página «Farmacias de Balcarce»): renglones nombre, dirección y teléfono. */
export function parseBalcarceDirectory(html: string): Map<string, DutyPharmacy> {
  const lines = htmlLines(html);
  const out = new Map<string, DutyPharmacy>();
  const start = lines.lastIndexOf('Farmacias de Balcarce');
  for (let i = start + 1; i + 2 < lines.length; i++) {
    if (!/^(av\.?|calle|diagonal)\b/i.test(lines[i + 1]!) || !/^\d{2}-\d{4,6}$/.test(lines[i + 2]!)) continue;
    out.set(fold(lines[i]!), {
      name: `Farmacia ${lines[i]}`,
      address: lines[i + 1]!.replace(/\s*N[°º]\s*/g, ' '),
      phone: `02266 ${lines[i + 2]}`,
    });
    i += 2;
  }
  return out;
}

/**
 * Balcarce (Colegio de Farmacéuticos de Balcarce, Google Sites https://www.colbalcarce.com/farmacias-de-turno): «DICIEMBRE» «2026» y un
 * renglón por día, «MARTES 8 GALINDO - NORTE (FERIADO)»; a veces publican solo parte del mes. De 9 a 9. Las direcciones salen del
 * directorio («SAN JOSE PLAZA» es la «San José»: se busca por el nombre más largo que esté). Investigación: …-ba-… §1.5.
 */
export function parseBalcarce(html: string, month: string, directory: Map<string, DutyPharmacy>): MonthParsed | null {
  const [y, m] = month.split('-').map(Number);
  const lines = htmlLines(html);
  const i = lines.findIndex((l, k) => fold(l) === MONTH_NAMES[m! - 1] && lines[k + 1] === String(y));
  if (i < 0) return null;
  const find = (n: string): DutyPharmacy => {
    const words = fold(n).split(/\s+/);
    for (let k = words.length; k > 0; k--) {
      const hit = directory.get(words.slice(0, k).join(' '));
      if (hit) return hit;
    }
    return { name: `Farmacia ${titleCase(n)}`, address: '' };
  };
  const days: Record<string, DutyPharmacy[]> = {};
  for (const l of lines.slice(i + 2)) {
    const r = fold(l).match(/^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+(\d{1,2})(?:\/\d{1,2})?\s+(.+)$/);
    if (!r) {
      if (Object.keys(days).length) break;
      continue;
    }
    const d = Number(r[2]);
    if (d > daysIn(month)) continue;
    days[isoDay(month, d)] = r[3]!
      .replace(/\(.*?\)/g, '')
      .split(/\s+-\s+/)
      .map((n) => n.trim())
      .filter(Boolean)
      .map(find);
  }
  return { changeHour: 9, days };
}

/**
 * Florencio Varela (Municipalidad, https://www.varela.gob.ar/farmaciasdeturno/): página ASP.NET con el calendario del mes; cada día es un
 * `__doPostBack('tur_fecha', N)` (N = días desde el 1/1/2000) que devuelve las farmacias de ese día en tarjetas: nombre, mapa incrustado
 * de Google (con las coordenadas en `!2d<lon>!3d<lat>`) y «dirección, localidad». De 9 a 9. Lee una página: las farmacias que muestra,
 * el mes del calendario, el número de cada día y los campos del formulario para el pedido siguiente. Investigación: …-ba-… §1.8.
 */
export function parseVarela(html: string): { pharmacies: DutyPharmacy[]; days: Map<string, string>; form: Record<string, string> } {
  const form: Record<string, string> = {};
  for (const m of html.matchAll(/<input type="hidden" name="(__[A-Z]+)" id="__[A-Z]+" value="([^"]*)"/g)) form[m[1]!] = decode(m[2]!);
  const days = new Map<string, string>();
  for (const m of html.matchAll(/__doPostBack\('tur_fecha','(\d+)'\)/g)) {
    const date = new Date(Date.UTC(2000, 0, 1) + Number(m[1]) * 86_400_000).toISOString().slice(0, 10);
    days.set(date, m[1]!);
  }
  const pharmacies: DutyPharmacy[] = [];
  const list = html.slice(html.indexOf('id="farmacias"'));
  for (const card of list.split('<div class="card">').slice(1)) {
    const name = text(card.match(/<h5 class="card-title">([\s\S]*?)<\/h5>/)?.[1] ?? '');
    const address = text(card.match(/<small class="text-muted">([\s\S]*?)<\/small>/)?.[1] ?? '');
    if (!name) continue;
    const at = card.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/);
    pharmacies.push({ name: pharmacyName(name), address, ...(at ? { lat: Number(Number(at[2]).toFixed(5)), lon: Number(Number(at[1]).toFixed(5)) } : {}) });
  }
  return { pharmacies, days, form };
}

const VARELA = 'https://www.varela.gob.ar/farmaciasdeturno/';
/** Baja de hoy a fin de mes en Florencio Varela, un pedido por día con pausa. Solo el mes que muestra la página (el en curso). */
export async function loadVarela(month: string, fetchImpl: typeof fetch, now: Date = new Date(), pause = 1500): Promise<MonthParsed | null> {
  const res = await fetchImpl(VARELA, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let page = parseVarela(await res.text());
  const today = dutyDateAt(now, 9);
  const dates = [...page.days.keys()].filter((d) => d.startsWith(month) && d >= today).sort();
  if (!dates.length) return null;
  const out: Record<string, DutyPharmacy[]> = {};
  for (const d of dates) {
    const arg = page.days.get(d);
    if (!arg) continue;
    if (pause) await new Promise((r) => setTimeout(r, pause));
    const body = new URLSearchParams({ ...page.form, __EVENTTARGET: 'tur_fecha', __EVENTARGUMENT: arg });
    const r = await fetchImpl(VARELA, {
      method: 'POST',
      headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} (${d})`);
    page = parseVarela(await r.text());
    if (page.pharmacies.length) out[d] = page.pharmacies;
  }
  return { changeHour: 9, days: out };
}

type PdfItem = { x: number; y: number; str: string };

/** Los textos de la primera página de un PDF con su posición (vacío si es una imagen escaneada). */
export async function pdfItems(buf: Uint8Array): Promise<PdfItem[]> {
  const pdf = await getDocumentProxy(buf);
  const content = await (await pdf.getPage(1)).getTextContent();
  return content.items.flatMap((i) => ('str' in i && i.str.trim() ? [{ str: i.str.trim(), x: Math.round(i.transform[4] as number), y: Math.round(i.transform[5] as number) }] : []));
}

/**
 * Ushuaia (Colegio de Farmacéuticos de Tierra del Fuego, https://colfartdf.wordpress.com/turneros/): un PDF por mes con la grilla del
 * calendario (el número del día y, debajo, la farmacia; «SAN MARTÍN» «(Kuanip)» en dos renglones es una sola, «AUSTRAL» «ANDINA», dos) y
 * abajo el directorio («ACIGAMI | FACUNDO QUIROGA 1668 Te: 2901 449416»). De 9 a 9. Algunos meses el PDF es una imagen (diciembre de
 * 2026): entonces no hay texto y se usa la transcripción del escaneo de `transcripciones/` (ushuaiaFromTranscription), si la hay. Investigación: farmacias-relevamiento-provincias-2026-12-11.md §A5.
 */
export function parseUshuaia(items: PdfItem[], month: string): MonthParsed | null {
  const [y, m] = month.split('-').map(Number);
  const title = fold(items.find((i) => /farmacias de turno/i.test(i.str))?.str ?? '');
  if (!title.includes(`${MONTH_NAMES[m! - 1]} ${y}`)) return null;
  const header = items.filter((i) => WEEKDAY.test(fold(i.str)));
  if (header.length !== 7) return null;
  const cols = header.map((h) => h.x);
  const headY = header[0]!.y;
  // Directorio: «… Te: …» y el nombre a su izquierda, en el mismo renglón.
  const dir = new Map<string, DutyPharmacy>();
  const tel = items.filter((i) => /\bTe:/.test(i.str));
  for (const t of tel) {
    const name = items.filter((i) => i.y === t.y && i.x < t.x).sort((a, b) => b.x - a.x)[0];
    if (name) dir.set(ushuaiaKey(name.str), ushuaiaEntry(name.str, t.str));
  }
  const bottom = tel.length ? Math.max(...tel.map((t) => t.y)) + 5 : 0;
  const grid = items.filter((i) => i.y < headY && i.y > bottom && cols.includes(i.x));
  const days: Record<string, DutyPharmacy[]> = {};
  for (const n of grid.filter((i) => /^\d{1,2}$/.test(i.str))) {
    const d = Number(n.str);
    if (d > daysIn(month)) continue;
    const below = grid.filter((i) => i.x === n.x && i.y < n.y && i.y > n.y - 40 && !/^\d{1,2}$/.test(i.str)).sort((a, b) => b.y - a.y);
    const names: string[] = [];
    for (const b of below) {
      if (/^\(.*\)$/.test(b.str) && names.length) names[names.length - 1] += ` ${b.str}`;
      else names.push(b.str);
    }
    days[isoDay(month, d)] = names.map((nm) => dir.get(ushuaiaKey(nm)) ?? { name: pharmacyName(nm), address: '' });
  }
  return { changeHour: 9, days };
}

const ushuaiaKey = (name: string) => fold(name).replace(/\s+/g, ' ');
/** Un renglón del directorio de Ushuaia: el nombre y «FACUNDO QUIROGA 1668 Te: 2901 449416». */
function ushuaiaEntry(name: string, line: string): DutyPharmacy {
  const [addr, phone] = line.split(/\s*Te:\s*/);
  return {
    name: pharmacyName(name),
    address: titleCase(addr!.replace(/\s*N\s*[°º]\s*/g, ' ').replace(/^AVDA\.?\s+/i, 'Av. ')).trim(),
    ...(phone?.trim() ? { phone: phoneWith('2901', phone) } : {}),
  };
}

/**
 * Transcripción de un mes de Ushuaia cuyo PDF es una imagen (`transcripciones/ushuaia-AAAA-MM.json`, leída del escaneo a mano, con
 * fuente y fecha): `days` con el número del día y los nombres como en la grilla, y `directory` con el renglón de cada farmacia.
 */
export interface UshuaiaTranscription {
  month: string;
  days: Record<string, string[]>;
  directory: Record<string, string>;
}
export function ushuaiaFromTranscription(t: UshuaiaTranscription, month: string): MonthParsed | null {
  if (t.month !== month) return null;
  const dir = new Map(Object.entries(t.directory).map(([n, line]) => [ushuaiaKey(n), ushuaiaEntry(n, line)]));
  const days: Record<string, DutyPharmacy[]> = {};
  for (const [d, names] of Object.entries(t.days)) {
    if (Number(d) > daysIn(month)) continue;
    days[isoDay(month, Number(d))] = names.map((nm) => dir.get(ushuaiaKey(nm)) ?? { name: pharmacyName(nm), address: '' });
  }
  return { changeHour: 9, days };
}
function ushuaiaTranscription(month: string): MonthParsed | null {
  try {
    const t = JSON.parse(readFileSync(new URL(`./transcripciones/ushuaia-${month}.json`, import.meta.url), 'utf8')) as UshuaiaTranscription;
    return ushuaiaFromTranscription(t, month);
  } catch {
    return null;
  }
}

/** La Plata (laPlata.ts): el PDF del mes, con la posición de cada texto desde arriba, y los nombres de las listas del día del histórico. */
export async function loadLaPlata(month: string, fetchImpl: typeof fetch, dir: string): Promise<MonthParsed | null> {
  const res = await fetchImpl(LA_PLATA_PDF, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
  const page = await pdf.getPage(1);
  const height = page.getViewport({ scale: 1 }).height;
  const items: LpItem[] = (await page.getTextContent()).items.flatMap((i) =>
    'str' in i && i.str.trim() ? [{ str: i.str.trim(), x: Number((i.transform[4] as number).toFixed(1)), y: Number((height - (i.transform[5] as number)).toFixed(1)) }] : [],
  );
  const parsed = parseLaPlataPdf(items);
  // El PDF es siempre el mismo archivo: cuando se pide el mes siguiente, todavía es el de este mes (null).
  const days = parsed && laPlataMonth(parsed, month, laPlataKnown(dir));
  return days ? { changeHour: 8.5, days } : null;
}

const USHUAIA_PAGE = 'https://colfartdf.wordpress.com/turneros/';
/** El PDF del mes de la página de turneros (el nombre cambia: «enero-2027_.pdf», «turnero-diciembre-.pdf»; no las «suplencias»). */
/** El directorio de un PDF de Ushuaia con texto: nombre (como en la grilla) → «DIRECCIÓN Te: teléfono». */
export function ushuaiaDirectory(items: PdfItem[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of items.filter((i) => /\bTe:/.test(i.str))) {
    const name = items.filter((i) => i.y === t.y && i.x < t.x).sort((a, b) => b.x - a.x)[0];
    if (name) out[name.str.replace(/\s+/g, ' ').trim()] = t.str;
  }
  return out;
}
const ushuaiaDirFile = (dir: string) => join(monthDir(dir), 'ushuaia-directorio.json');
function savedUshuaiaDirectory(dir?: string): Record<string, string> {
  for (const f of [dir ? ushuaiaDirFile(dir) : '', new URL('./data/ushuaia-directorio.json', import.meta.url)]) {
    if (!f) continue;
    try {
      const d = (JSON.parse(readFileSync(f, 'utf8')) as { directory?: Record<string, string> }).directory;
      if (d && Object.keys(d).length) return d;
    } catch {
      // Sigue con el siguiente.
    }
  }
  return {};
}

export async function loadUshuaia(month: string, fetchImpl: typeof fetch, dir?: string, ocr = ocrUshuaia): Promise<MonthParsed | null> {
  const res = await fetchImpl(USHUAIA_PAGE, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const [, m] = month.split('-').map(Number);
  const links = [...new Set([...(await res.text()).matchAll(/href="([^"]+\.pdf)"/g)].map((x) => x[1]!))].filter(
    (u) => fold(u).includes(MONTH_NAMES[m! - 1]!) && !/suplencia/i.test(u) && !/rio-grande/i.test(u),
  );
  const scans: Uint8Array[] = [];
  for (const u of links) {
    const r = await fetchImpl(u, { headers: UA, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    const items = await pdfItems(bytes.slice());
    // Si es del mismo mes de otro año, el título no coincide y da null.
    const parsed = parseUshuaia(items, month);
    if (parsed) {
      // El directorio de este mes queda para los meses escaneados.
      if (dir) {
        mkdirSync(monthDir(dir), { recursive: true });
        writeFileSync(ushuaiaDirFile(dir), JSON.stringify({ month, directory: ushuaiaDirectory(items) }));
      }
      return parsed;
    }
    if (items.length < 5) scans.push(bytes);
  }
  // El PDF del mes es una imagen (diciembre de 2026): OCR del escaneo (ushuaiaOcr.ts) y, si no se pudo, la transcripción a mano.
  const directory = savedUshuaiaDirectory(dir);
  if (scans.length && Object.keys(directory).length && (ocr !== ocrUshuaia || (await ocrAvailable())))
    for (const scan of scans) {
      const days = await ocr(scan, month, Object.keys(directory));
      if (days) return ushuaiaFromTranscription({ month, days, directory }, month);
    }
  return ushuaiaTranscription(month);
}

/**
 * Neuquén (Colegio Farmacéutico de la Provincia del Neuquén, http://colfaneuquen.org.ar/cf/consultarturnos.aspx): formulario ASP.NET con
 * la localidad y un rango de fechas «desde / hasta»; devuelve un bloque por día («Farmacias de turno para el día 01/12/2026») con una
 * tarjeta por farmacia (nombre, dirección, teléfonos). 18 localidades; de 8:30 a 8:30. Un pedido por localidad y por mes (el mes entero).
 * El sitio no tiene robots.txt ni licencia declarada: se usa con crédito.
 */
export function parseColfaNeuquen(html: string, month: string, area = '299'): MonthParsed {
  const days: Record<string, DutyPharmacy[]> = {};
  const blocks = html.split(/<div class='fluid title-turno'>/).slice(1);
  for (const b of blocks) {
    const d = b.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!d || `${d[3]}-${d[2]}` !== month) continue;
    const list: DutyPharmacy[] = [];
    for (const card of b.split(/<div class='fluid cell-2'>/).slice(1)) {
      const ps = [...card.matchAll(/<p class='text-style-\d+'>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!));
      const [name, address, phone] = ps;
      if (!name) continue;
      const tel = (phone ?? '').split(/\s+-\s*|\s*\(/)[0]!.trim();
      list.push({
        name: pharmacyName(name),
        address: titleCase((address ?? '').replace(/\s*N\s*[°º]\s*/gi, ' ')).replace(/\bEsq\b\.?/g, 'esq.').trim(),
        ...(/\d{6}/.test(tel.replace(/\D/g, '')) ? { phone: tel.replace(/\D/g, '').length >= 10 ? tel : phoneWith(area, tel) } : {}),
      });
    }
    if (list.length) days[`${d[3]}-${d[2]}-${d[1]}`] = list;
  }
  return { changeHour: 8.5, days };
}

const COLFA_NQN = 'http://colfaneuquen.org.ar/cf/consultarturnos.aspx';
/** El mes entero de una localidad del Colegio de Neuquén: la página del formulario (por sus campos ocultos) y un POST con el rango. */
export async function loadColfaNeuquen(loc: string, month: string, fetchImpl: typeof fetch, area = '299'): Promise<MonthParsed | null> {
  const res = await fetchImpl(COLFA_NQN, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const page = await res.text();
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  const form: Record<string, string> = {};
  for (const m of page.matchAll(/<input type="hidden" name="(__[A-Z]+)" id="__[A-Z]+" value="([^"]*)"/g)) form[m[1]!] = decode(m[2]!);
  const [y, m] = month.split('-');
  const body = new URLSearchParams({
    ...form,
    ctl00$ContentPlaceHolder1$CboLocalidad: loc,
    ctl00$ContentPlaceHolder1$TxtDesde: `01/${m}/${y}`,
    ctl00$ContentPlaceHolder1$TxtHasta: `${String(daysIn(month)).padStart(2, '0')}/${m}/${y}`,
    ctl00$ContentPlaceHolder1$BtnConsultar: 'Consultar',
  });
  await new Promise((r) => setTimeout(r, 1500));
  const r = await fetchImpl(COLFA_NQN, {
    method: 'POST',
    headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    body: body.toString(),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const parsed = parseColfaNeuquen(await r.text(), month, area);
  return Object.keys(parsed.days).length ? parsed : null;
}

/** `area`: la característica, para los teléfonos que el Colegio da sin ella. */
const neuquen = (loc: string, id: string, city: string, center: [number, number], radiusKm: number, department: string, localidad: string, area = '299'): MonthSource => ({
  id: `neuquen-${id}`,
  city,
  center: { lat: center[0], lon: center[1] },
  radiusKm,
  province: 'Neuquén',
  department,
  localidad,
  source: 'Colegio Farmacéutico de la Provincia del Neuquén',
  page: COLFA_NQN,
  load: (month, fetchImpl) => loadColfaNeuquen(loc, month, fetchImpl, area),
});

/** Las 24 localidades del turnero (código `loc`, localidad censal de Georef). Investigación: farmacias-relevamiento-provincias-2026-12-11.md §A4. */
export const MONTH_SOURCES: MonthSource[] = [
  rioNegro(1, 'allen', 'Allen', [-38.9795, -67.828], 3, 'General Roca', '62042010'),
  rioNegro(50, 'campo-grande', 'Campo Grande', [-38.6833, -68.1667], 3, 'General Roca'),
  rioNegro(8, 'catriel', 'Catriel', [-37.8815, -67.7946], 3, 'General Roca', '62042360'),
  rioNegro(10, 'chichinales', 'Chichinales', [-39.1149, -66.9425], 2, 'General Roca', '62042380'),
  rioNegro(11, 'chimpay', 'Chimpay', [-39.1649, -66.1458], 2, 'Avellaneda', '62014030'),
  rioNegro(12, 'choele-choel', 'Choele Choel', [-39.2912, -65.6554], 3, 'Avellaneda', '62014040'),
  rioNegro(14, 'cinco-saltos', 'Cinco Saltos', [-38.8276, -68.0661], 3, 'General Roca', '62042390'),
  rioNegro(15, 'cipolletti', 'Cipolletti', [-38.9293, -67.9843], 5, 'General Roca', '62042400'),
  rioNegro(17, 'dina-huapi', 'Dina Huapi', [-41.068, -71.1633], 3, 'Pilcaniyeu', '62070020'),
  rioNegro(18, 'el-bolson', 'El Bolsón', [-41.9685, -71.5355], 4, 'Bariloche', '62021030'),
  rioNegro(20, 'fernandez-oro', 'Fernández Oro', [-38.954, -67.9292], 2, 'General Roca', '62042440'),
  rioNegro(23, 'general-conesa', 'General Conesa', [-40.1062, -64.453], 2, 'Conesa', '62028020'),
  rioNegro(25, 'general-roca', 'General Roca', [-39.0267, -67.5749], 6, 'General Roca', '62042450'),
  rioNegro(27, 'ingeniero-huergo', 'Ingeniero Huergo', [-39.0712, -67.2329], 2, 'General Roca', '62042460'),
  rioNegro(28, 'jacobacci', 'Ingeniero Jacobacci', [-41.3268, -69.5441], 3, '25 de Mayo', '62091050'),
  rioNegro(30, 'lamarque', 'Lamarque', [-39.4251, -65.7021], 2, 'Avellaneda', '62014070'),
  rioNegro(31, 'las-grutas', 'Las Grutas', [-40.8061, -65.0847], 3, 'San Antonio', '62077010'),
  rioNegro(33, 'luis-beltran', 'Luis Beltrán', [-39.3107, -65.7636], 2, 'Avellaneda', '62014080'),
  rioNegro(40, 'rio-colorado', 'Río Colorado', [-38.9908, -64.0959], 3, 'Pichi Mahuida', '62063020'),
  rioNegro(5, 'bariloche', 'San Carlos de Bariloche', [-41.1335, -71.3101], 12, 'Bariloche', '62021060'),
  rioNegro(41, 'san-antonio-oeste', 'San Antonio Oeste', [-40.7331, -64.957], 3, 'San Antonio', '62077050'),
  rioNegro(44, 'valcheta', 'Valcheta', [-40.6766, -66.1671], 2, 'Valcheta', '62084060'),
  rioNegro(45, 'viedma', 'Viedma', [-40.8083, -62.9947], 5, 'Adolfo Alsina', '62007090'),
  rioNegro(48, 'villa-regina', 'Villa Regina', [-39.1016, -67.0795], 3, 'General Roca', '62042560'),
  // Neuquén: las 18 localidades del Colegio (la capital también: el calendario del mes es mejor que la lista del día de la Municipalidad).
  neuquen('1', 'neuquen', 'Neuquén', [-38.9513, -68.0591], 8, 'Confluencia', '58035070'),
  neuquen('2', 'centenario', 'Centenario', [-38.8301, -68.1215], 4, 'Confluencia', '58035030'),
  neuquen('5', 'plottier', 'Plottier', [-38.9523, -68.227], 4, 'Confluencia', '58035100'),
  neuquen('79', 'senillosa', 'Senillosa', [-39.0088, -68.4268], 2, 'Confluencia', '58035110'),
  neuquen('8', 'cutral-co', 'Cutral Có', [-38.9379, -69.2294], 3, 'Confluencia', '58035040'),
  neuquen('6', 'plaza-huincul', 'Plaza Huincul', [-38.9294, -69.2053], 2, 'Confluencia', '58035090'),
  neuquen('40', 'san-patricio-del-chanar', 'San Patricio del Chañar', [-38.6258, -68.2986], 2, 'Añelo', '58014020'),
  neuquen('123', 'anelo', 'Añelo', [-38.3514, -68.792], 2, 'Añelo', '58014010'),
  neuquen('7', 'rincon-de-los-sauces', 'Rincón de los Sauces', [-37.3902, -68.9253], 3, 'Pehuenches', '58091040'),
  neuquen('9', 'zapala', 'Zapala', [-38.8964, -70.0676], 4, 'Zapala', '58112040', '2942'),
  neuquen('85', 'las-lajas', 'Las Lajas', [-38.5235, -70.3616], 2, 'Picunches', '58105030', '2942'),
  neuquen('10', 'loncopue', 'Loncopué', [-38.0732, -70.6144], 2, 'Loncopué', '58063020', '2948'),
  neuquen('41', 'chos-malal', 'Chos Malal', [-37.3748, -70.2765], 3, 'Chos Malal', '58042010', '2948'),
  neuquen('38', 'alumine', 'Aluminé', [-39.2384, -70.9159], 2, 'Aluminé', '58007010', '2942'),
  neuquen('30', 'villa-pehuenia', 'Villa Pehuenia', [-38.8813, -71.1741], 3, 'Aluminé', '58007020', '2942'),
  neuquen('13', 'junin-de-los-andes', 'Junín de los Andes', [-39.9509, -71.0709], 3, 'Huiliches', '58049010', '2972'),
  neuquen('12', 'san-martin-de-los-andes', 'San Martín de los Andes', [-40.1568, -71.3527], 5, 'Lácar', '58056010', '2972'),
  neuquen('14', 'villa-la-angostura', 'Villa La Angostura', [-40.7619, -71.6479], 5, 'Los Lagos', '58070010', '294'),
  // Chubut: Rawson y Rada Tilly tienen ciclo fijo y van en la app (tools/pharmacy-duty); estas, sin ciclo (§A3). Comodoro dice el horario
  // en la planilla (9 a 9); Trelew, Madryn y Esquel no lo dicen: se toma el mismo, y la app pide confirmar por teléfono.
  chubut('trelew', 'Trelew', /\(trelew\)/, [-43.2531, -65.3095], 5, 'Rawson', '26077040', (b, m) => ({ changeHour: 9, ...parseTrelew(docText(b), m) })),
  chubut('puerto-madryn', 'Puerto Madryn', /\((pto\.?|puerto) madryn\)/, [-42.7673, -65.0366], 6, 'Biedma', '26007020', (b, m) => ({ changeHour: 9, ...parseMadryn(sheetsOf(b), m) })),
  chubut('esquel', 'Esquel', /\(esquel\)/, [-42.9133, -71.3185], 4, 'Futaleufú', '26035030', (b, m) => ({ changeHour: 9, ...parseEsquel(sheetsOf(b), m) })),
  {
    id: 'trenque-lauquen',
    city: 'Trenque Lauquen',
    center: { lat: -35.9733, lon: -62.7326 },
    radiusKm: 4,
    province: 'Buenos Aires',
    department: 'Trenque Lauquen',
    localidad: '06826050',
    source: 'Municipalidad de Trenque Lauquen',
    page: 'https://www.trenquelauquen.gov.ar/farmacias/',
    // Solo trae el mes en curso, de hoy en adelante.
    url: () => 'https://www.trenquelauquen.gov.ar/wp-json/muniapi/v1/getfarmaciavigentes',
    parse: parseTrenqueLauquen,
  },
  {
    id: 'ushuaia',
    city: 'Ushuaia',
    center: { lat: -54.8073, lon: -68.3075 },
    radiusKm: 7,
    province: 'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
    department: 'Ushuaia',
    localidad: '94015020',
    source: 'Colegio de Farmacéuticos de Tierra del Fuego',
    page: USHUAIA_PAGE,
    load: (month, fetchImpl, ctx) => loadUshuaia(month, fetchImpl, ctx.dir),
  },
  {
    id: 'la-plata',
    city: 'La Plata',
    center: { lat: -34.9214, lon: -57.9545 },
    radiusKm: 14,
    province: 'Buenos Aires',
    department: 'La Plata',
    source: 'Colegio de Farmacéuticos de La Plata',
    page: 'https://www.colfarmalp.org.ar/turnos-la-plata/',
    load: (month, fetchImpl, ctx) => loadLaPlata(month, fetchImpl, ctx.dir),
    noGeocode: true,
  },
  ...(
    [
      ['zarate', 'Zárate', { lat: -34.0957, lon: -59.0243 }, 5, '06882040'],
      ['lima', 'Lima', { lat: -34.0447, lon: -59.1961 }, 3, '06882030'],
    ] as const
  ).map(
    ([id, city, center, radiusKm, localidad]): MonthSource => ({
      id,
      city,
      center,
      radiusKm,
      province: 'Buenos Aires',
      department: 'Zárate',
      localidad,
      source: 'Colegio de Farmacéuticos de Zárate',
      page: 'https://colfarmazarate.com/',
      // El cartel es una imagen: OCR (zarate.ts). Sin Tesseract en la máquina, falla a la vista en el registro.
      load: async (month, fetchImpl) => {
        if (!(await ocrAvailable())) throw new Error('falta Tesseract o pdftoppm para el OCR');
        return loadZarate(id, month, fetchImpl);
      },
    }),
  ),
  ...(
    [
      ['santa-fe', 'Santa Fe', { lat: -31.6333, lon: -60.7 }, 8, '82063170'],
      ['santo-tome', 'Santo Tomé', { lat: -31.663, lon: -60.7618 }, 4, '82063180'],
    ] as const
  ).map(
    ([id, city, center, radiusKm, localidad]): MonthSource => ({
      id,
      city,
      center,
      radiusKm,
      province: 'Santa Fe',
      department: 'La Capital',
      localidad,
      source: 'Colegio de Farmacéuticos de la Provincia de Santa Fe (1.ª Circunscripción)',
      page: 'https://colfarsfe.org.ar/',
      // El afiche es una imagen: OCR (santaFe.ts).
      load: async (month, fetchImpl) => {
        if (!(await ocrAvailable())) throw new Error('falta Tesseract o pdftoppm para el OCR');
        return loadSantaFe(id, month, fetchImpl);
      },
    }),
  ),
  {
    id: 'florencio-varela',
    city: 'Florencio Varela',
    center: { lat: -34.8044, lon: -58.2793 },
    radiusKm: 8,
    province: 'Buenos Aires',
    department: 'Florencio Varela',
    source: 'Municipalidad de Florencio Varela',
    page: VARELA,
    refreshDays: 7,
    load: (month, fetchImpl) => loadVarela(month, fetchImpl),
  },
  {
    id: 'balcarce',
    city: 'Balcarce',
    center: { lat: -37.8464, lon: -58.2555 },
    radiusKm: 4,
    province: 'Buenos Aires',
    department: 'Balcarce',
    localidad: '06063010',
    source: 'Colegio de Farmacéuticos de Balcarce',
    page: 'https://www.colbalcarce.com/farmacias-de-turno',
    load: async (month, fetchImpl) => {
      const get = async (u: string) => {
        const res = await fetchImpl(u, { headers: UA, signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      };
      const cal = await get('https://www.colbalcarce.com/farmacias-de-turno');
      return parseBalcarce(cal, month, parseBalcarceDirectory(await get('https://www.colbalcarce.com/farmacias-de-balcarce')));
    },
  },
  {
    id: 'tres-arroyos',
    city: 'Tres Arroyos',
    center: { lat: -38.3739, lon: -60.2798 },
    radiusKm: 4,
    province: 'Buenos Aires',
    department: 'Tres Arroyos',
    source: 'Colegio de Farmacéuticos de la Provincia de Buenos Aires, filial Tres Arroyos',
    page: 'https://www.colfarmatsas.com.ar/',
    // La página muestra solo el mes en curso: para otro mes, parseTresArroyos da null.
    load: async (month, fetchImpl) => {
      const res = await fetchImpl('https://www.colfarmatsas.com.ar/', { headers: UA, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseTresArroyos(await res.text(), month);
    },
  },
  chubut('comodoro', 'Comodoro Rivadavia', /\(comodoro/, [-45.8606, -67.4966], 12, 'Escalante', '26021030', (b, m) => ({ changeHour: 9, ...parseComodoro(sheetsOf(b), m) })),
  {
    id: 'formosa',
    city: 'Formosa',
    center: { lat: -26.1852, lon: -58.1744 },
    radiusKm: 8,
    province: 'Formosa',
    department: 'Formosa',
    localidad: '34014020',
    source: 'Ministerio de Desarrollo Humano de Formosa',
    page: FORMOSA_PAGE,
    // El PDF del mes tiene nombres y direcciones dibujados: OCR (formosa.ts). Trae también las abiertas las 24 horas.
    load: async (month, fetchImpl) => {
      if (!(await ocrAvailable())) throw new Error('falta Tesseract o pdftoppm para el OCR');
      return loadFormosa(month, fetchImpl);
    },
  },
  // Interior de Formosa: un PDF con texto para las 13 localidades (formosa.ts), leído una vez por hora.
  ...FORMOSA_TOWNS.map(
    ([id, , city, center, radiusKm, department, localidad]): MonthSource => ({
      id: `formosa-${id}`,
      city,
      center,
      radiusKm,
      province: 'Formosa',
      department,
      localidad,
      source: 'Ministerio de Desarrollo Humano de Formosa',
      page: FORMOSA_PAGE,
      load: (month, fetchImpl) => loadFormosaInterior(id, month, fetchImpl),
    }),
  ),
  // La Pampa (Colegio de Farmacéuticos de La Pampa): un PDF con texto por mes y por ciudad, grupos con letra (laPampa.ts).
  ...(
    [
      ['santa-rosa-lp', 'santa-rosa', 'Santa Rosa', { lat: -36.6204, lon: -64.2906 }, 8, 'Capital', '42021020'],
      ['general-pico', 'general-pico', 'General Pico', { lat: -35.6588, lon: -63.757 }, 6, 'Maracó', '42105030'],
    ] as const
  ).map(
    ([id, town, city, center, radiusKm, department, localidad]): MonthSource => ({
      id,
      city,
      center,
      radiusKm,
      province: 'La Pampa',
      department,
      localidad,
      source: 'Colegio de Farmacéuticos de La Pampa',
      page: LA_PAMPA_PAGE,
      load: (month, fetchImpl) => loadLaPampa(town as LaPampaTown, month, fetchImpl),
    }),
  ),
];

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** El calendario del mes con la forma de la app: un turno por cada conjunto distinto de farmacias y `days` con el de cada fecha. */
export function monthScheme(s: MonthSource, month: string, changeHour: number, days: Record<string, DutyPharmacy[]>, fetchedAt: string, allDay: DutyPharmacy[] = []) {
  const dates = Object.keys(days).sort();
  const turns: DutyPharmacy[][] = [];
  const index = new Map<string, number>();
  const byDate: Record<string, number> = {};
  for (const d of dates) {
    const list = days[d]!;
    const key = list.map((p) => `${p.name}|${p.address}`).join('/');
    if (!index.has(key)) index.set(key, turns.push(list));
    byDate[d] = index.get(key)!;
  }
  const [y, m] = month.split('-').map(Number);
  return {
    id: `month-${s.id}-${month}`,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    calendar: `${MONTHS[(m ?? 1) - 1]} de ${y}`,
    validFrom: dates[0]!,
    validTo: dates.at(-1)!,
    changeHour,
    source: s.source,
    sourceUrl: s.page,
    today: false,
    fetchedAt,
    days: byDate,
    turns,
    allDay,
  };
}
export type MonthScheme = ReturnType<typeof monthScheme>;

/** Las farmacias de OpenStreetMap cerca de un punto (el índice local del servidor, osm/around.ts). */
export type OsmPharmacies = (lat: number, lon: number, radiusM: number) => { lat: number; lon: number; tags: Record<string, string> }[];

const STOP = new Set(['farmacia', 'farmacias', 'fcia', 'scs', 'srl', 'del', 'las', 'los', 'de', 'la', 'el']);
/**
 * Cuando Georef no tiene la numeración de la ciudad (Trelew, Comodoro): la farmacia de OpenStreetMap con la misma calle y número
 * (`addr:street`, `addr:housenumber`) o, si no, la única de la zona cuyo nombre tiene todas las palabras distintivas del de la planilla.
 */
export function osmMatch(p: DutyPharmacy, osm: { lat: number; lon: number; tags: Record<string, string> }[]): { lat: number; lon: number } | null {
  const a = fold(p.address).match(/^(.*?)\s+(\d+)\b/);
  if (a) {
    const street = a[1]!.split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).at(-1);
    const hits = osm.filter((o) => o.tags['addr:housenumber'] === a[2] && street && fold(o.tags['addr:street'] ?? '').includes(street));
    if (hits.length === 1) return hits[0]!;
  }
  const words = fold(p.name)
    .split(/[^a-z0-9]+/)
    .filter((w) => (w.length > 2 || /^(\d+|[ivx]+)$/.test(w)) && !STOP.has(w));
  if (!words.length) return null;
  const hits = osm.filter((o) => {
    const n = fold(o.tags.name ?? '').split(/[^a-z0-9]+/);
    return words.every((w) => n.includes(w));
  });
  return hits.length === 1 ? hits[0]! : null;
}

const monthDir = (dir: string) => join(dir, 'pharmacy-month');
const monthFile = (dir: string, id: string, month: string) => join(monthDir(dir), `${id}-${month}.json`);

const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  return Math.hypot((b.lat - a.lat) * r, (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r)) * 6371;
};

/** Los meses a bajar: el del turno vigente y, desde el 20, el siguiente (si el sitio ya lo tiene cargado). */
export function monthsToFetch(now: Date): string[] {
  const day = dutyDateAt(now, 0);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const cur = `${y}-${String(m).padStart(2, '0')}`;
  if (d < 20) return [cur];
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return [cur, `${ny}-${String(nm).padStart(2, '0')}`];
}

/**
 * Una pasada: baja el mes de cada fuente (una vez por día y por mes), lo arma y lo guarda. Lo que no se pudo bajar o leer deja el que ya
 * estaba. Borra los meses que ya pasaron. Devuelve las fuentes armadas y las que fallaron.
 */
export async function collectMonths(
  dir: string,
  now: Date,
  fetchImpl: typeof fetch = fetch,
  geocode: GeocodeFn = georefGeocode,
  sources: MonthSource[] = MONTH_SOURCES,
  osmPharmacies?: OsmPharmacies,
): Promise<{ saved: string[]; failed: { id: string; error: string }[] }> {
  const out = { saved: [] as string[], failed: [] as { id: string; error: string }[] };
  mkdirSync(monthDir(dir), { recursive: true });
  const cacheFile = join(monthDir(dir), 'geocode.json');
  let cache: Record<string, { lat: number; lon: number } | null> = {};
  try {
    cache = JSON.parse(readFileSync(cacheFile, 'utf8')) as typeof cache;
  } catch {
    // Primera vez.
  }
  const today = dutyDateAt(now, 0);
  const months = monthsToFetch(now);
  for (const s of sources)
    for (const month of months) {
      try {
        const prev = JSON.parse(readFileSync(monthFile(dir, s.id, month), 'utf8')) as MonthScheme;
        if (prev.fetchedAt && now.getTime() - Date.parse(prev.fetchedAt) < (s.refreshDays ?? 1) * 86_400_000 - 3_600_000) continue;
        if (prev.fetchedAt && dutyDateAt(new Date(prev.fetchedAt), 0) === today) continue;
      } catch {
        // No estaba.
      }
      try {
        let parsed: MonthParsed | null;
        if (s.load) parsed = await s.load(month, fetchImpl, { dir });
        else {
          const res = await fetchImpl(s.url!(month), { headers: UA, signal: AbortSignal.timeout(60_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          parsed = s.parse!(await res.text(), month);
        }
        // Un mes que todavía no cargaron (o casi vacío: enero trae solo el 1.º a fin de diciembre) no se guarda. Las fuentes que dan solo
        // de hoy en adelante (Trenque Lauquen) a fin de mes traen pocos días: alcanza con los que quedan.
        const left = month === months[0] ? daysIn(month) - Number(today.slice(8)) + 1 : daysIn(month);
        if (!parsed || Object.keys(parsed.days).length < Math.min(7, left)) continue;
        const key = (p: DutyPharmacy) => `${s.id}|${p.address}`;
        const all = [...Object.values(parsed.days).flat(), ...(parsed.allDay ?? [])];
        const missing = s.noGeocode ? [] : [...new Map(all.filter((p) => p.lat == null && p.address && !(key(p) in cache)).map((p) => [key(p), p])).values()];
        if (missing.length) {
          try {
            const found = await geocode(missing.map((p) => ({ address: p.address, department: s.department, province: s.province, ...(s.localidad ? { localidad: s.localidad } : {}) })));
            missing.forEach((p, i) => (cache[key(p)] = found[i] ?? null));
          } catch {
            // Georef caído: se arma sin ubicar y se reintenta mañana.
          }
        }
        // Lo que Georef no ubicó, con OpenStreetMap (sin guardarlo en la caché: OSM se actualiza).
        const osm = osmPharmacies && !s.noGeocode ? osmPharmacies(s.center.lat, s.center.lon, (s.radiusKm + 2) * 1000) : [];
        const place = (p: DutyPharmacy): DutyPharmacy => {
          const g = p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : (cache[key(p)] ?? (osm.length ? osmMatch(p, osm) : null));
          const { lat: _lat, lon: _lon, ...rest } = p;
          const base = rest.address ? rest : { ...rest, address: s.city };
          if (!g || distKm(g, s.center) > s.radiusKm + 3) return base;
          return { ...base, lat: Number(g.lat.toFixed(5)), lon: Number(g.lon.toFixed(5)) };
        };
        const days = Object.fromEntries(Object.entries(parsed.days).map(([d, list]) => [d, list.map(place)]));
        writeFileSync(monthFile(dir, s.id, month), JSON.stringify(monthScheme(s, month, parsed.changeHour ?? 8, days, now.toISOString(), (parsed.allDay ?? []).map(place))));
        out.saved.push(`${s.id}-${month}`);
      } catch (e) {
        out.failed.push({ id: `${s.id}-${month}`, error: e instanceof Error ? e.message : String(e) });
      }
    }
  writeFileSync(cacheFile, JSON.stringify(cache));
  // Los meses viejos no se sirven más.
  const cur = months[0]!;
  for (const f of readdirSync(monthDir(dir))) {
    const m = f.match(/-(\d{4}-\d{2})\.json$/);
    if (m && m[1]! < cur) rmSync(join(monthDir(dir), f), { force: true });
  }
  return out;
}

/** Los calendarios del mes guardados que cubren el turno vigente o uno que viene (la app los guarda para usarlos sin conexión). */
export function currentMonths(dir: string, now: Date): MonthScheme[] {
  const out: MonthScheme[] = [];
  let files: string[] = [];
  try {
    files = readdirSync(monthDir(dir)).filter((f) => /-\d{4}-\d{2}\.json$/.test(f));
  } catch {
    return out;
  }
  for (const f of files) {
    try {
      const s = JSON.parse(readFileSync(join(monthDir(dir), f), 'utf8')) as MonthScheme;
      if (s.validTo >= dutyDateAt(now, s.changeHour)) out.push(s);
    } catch {
      // Archivo a medio escribir: se saltea.
    }
  }
  return out;
}
