import { readFileSync } from 'node:fs';
import type { DutyPharmacy } from './today.ts';
import { cropPage, fold, lev, ocrLines, ocrWorkspace, pdfInfo } from './ocr.ts';

/**
 * Santa Fe y Santo Tomé: el Colegio de Farmacéuticos de la Provincia de Santa Fe (1.ª Circunscripción) publica el afiche del mes en su
 * página de inicio (https://colfarsfe.org.ar/, «Afiche-de-Turnos-<Mes>-<año>.pdf»), una sola imagen: turnos numerados con sus fechas
 * («Desde 8 hs. 01/12 - hasta 8 hs. 02/12») y las farmacias de cada uno con dirección y teléfono, más algunas que están en un turno «sólo
 * del 01/12 al 02/12». Santa Fe: 12 turnos (3 columnas, 4 filas); Santo Tomé: 9 (una columna). De 8 a 8. Se lee con OCR (ocr.ts),
 * recuadro por recuadro, y cada renglón se corrige con las farmacias conocidas (`data/santa-fe-conocidas.json`, de la transcripción
 * revisada a mano), por teléfono y después por nombre. Sin licencia declarada: se usa con crédito. `robots.txt` deja abierto `uploads`.
 * Antes: tools/pharmacy-duty/ocr.mjs y build.mjs.
 */

export const SANTA_FE_HOME = 'https://colfarsfe.org.ar/';
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n: number) => String(n).padStart(2, '0');

// Recuadros del afiche (una página de 1150,87 × 1717,8 puntos): los 12 turnos de Santa Fe (3 columnas, 4 filas) y la columna de Santo Tomé.
const SF_COLS = [40, 299, 558];
// Fila: arriba y alto (la de abajo es más alta: lleva los avisos «sólo del …»).
const SF_ROWS = [
  [377, 300],
  [685, 300],
  [984, 300],
  [1283, 320],
];
const SF_W = 262;
const ST_COL = [852, 377, 276, 1310];

export type AfficheTown = 'santa-fe' | 'santo-tome';
export const AFFICHE_TURNS: Record<AfficheTown, number> = { 'santa-fe': 12, 'santo-tome': 9 };

/** Los teléfonos de un renglón («452 2268», «155 394565»), solo los dígitos. */
const phonesIn = (l: string) => [...l.matchAll(/\b(1[56]\d\s?\d{6}|\d{3}\s?\d{4})\b/g)].map((m) => m[1]!.replace(/\D/g, ''));

export interface AfficheTurn {
  dates: string[];
  lines: string[];
  only: { name: string; date: string }[];
}

/**
 * Los turnos de un recuadro o una columna leída: cada turno empieza con renglones «Desde 8 hs. .. 01/12 - hasta …» y sigue con las
 * farmacias (renglones con teléfono) y los avisos «La farmacia X estará de turno sólo del 01/12 al 02/12».
 */
export function parseAfficheLines(lines: string[], year: number, month: number): AfficheTurn[] {
  const turns: AfficheTurn[] = [];
  let cur: AfficheTurn | null = null;
  let lastWasPharmacy = false;
  const iso = (d: string, m: string) => {
    const mm = Number(m);
    const y = mm < month - 6 ? year + 1 : mm > month + 6 ? year - 1 : year;
    return `${y}-${pad(mm)}-${pad(Number(d))}`;
  };
  for (const l of lines) {
    const range = l.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*-?\s*hasta/i);
    if (range) {
      if (!cur || lastWasPharmacy) turns.push((cur = { dates: [], lines: [], only: [] }));
      cur.dates.push(iso(range[1]!, range[2]!));
      lastWasPharmacy = false;
      continue;
    }
    if (!cur) continue;
    const only = l.match(/farm(?:acia|\.)\s+(.+?)\s+estar[aá].*?s[oó]lo\s+del\s+(\d{1,2})\/(\d{1,2})/i);
    if (only) {
      cur.only.push({ name: only[1]!.replace(/^W\.\s*/, ''), date: iso(only[2]!, only[3]!) });
      continue;
    }
    if (phonesIn(l).length) {
      cur.lines.push(l);
      lastWasPharmacy = true;
    } else if (cur.lines.length && /\d/.test(l) && !/turno/i.test(l)) {
      // Renglón de continuación de la dirección (Queglas: «Las Flores II - M 8 - …»).
      cur.lines[cur.lines.length - 1] += ` ${l}`;
    }
  }
  return turns;
}

type Known = { byPhone: Map<string, Entry>; byName: Map<string, Entry> };
type Entry = { name: string; address: string; phone: string; review?: string };

/** Las farmacias conocidas de una localidad (`data/santa-fe-conocidas.json`), por teléfono y por nombre. */
export function knownAffiche(town: AfficheTown, data: Record<string, unknown> = JSON.parse(readFileSync(new URL('./data/santa-fe-conocidas.json', import.meta.url), 'utf8'))): Known {
  const byPhone = new Map<string, Entry>();
  const byName = new Map<string, Entry>();
  for (const [name, [address, phone]] of Object.entries((data[town] ?? {}) as Record<string, [string, string]>)) {
    const e = { name, address, phone };
    if (phone) byPhone.set(phone.replace(/\D/g, ''), e);
    byName.set(fold(name), e);
  }
  return { byPhone, byName };
}

/** Un renglón de farmacia leído → la conocida (por teléfono, después por nombre) o una nueva, marcada (`review`). */
export function afficheLine(l: string, known: Known): Entry {
  for (const p of phonesIn(l)) if (known.byPhone.has(p)) return { ...known.byPhone.get(p)! };
  // El nombre: las palabras hasta los puntos de relleno, que el OCR a veces lee como una «palabra» larga de letras («oncoconanenersos»).
  const words: string[] = [];
  for (const w of l.split(/\s+/)) {
    // Un punto suelto («Bosch . Stgo. del Estero») también es relleno.
    if (/^[.\-_=…·,]+$/.test(w)) break;
    if (/\.{2,}|[=…]/.test(w) || w.length >= 12) {
      const head = w.split(/\.{2,}|[=…]/)[0];
      if (head && head.length < 12) words.push(head);
      break;
    }
    words.push(w);
  }
  const name = words
    .join(' ')
    .replace(/[^\p{L}\s.'-]/gu, '')
    .trim();
  const f = fold(name);
  if (known.byName.has(f)) return { ...known.byName.get(f)! };
  let best: { d: number; e: Entry } | null = null;
  for (const [k, v] of known.byName) {
    const d = lev(f, k);
    if (d <= 2 && (!best || d < best.d)) best = { d, e: v };
  }
  if (best) return { ...best.e };
  const ph = phonesIn(l)[0];
  const address = l
    .slice(name.length)
    .replace(/^[\s.=…,a-z]*?(?=[A-Z0-9ÁÉÍÓÚ])/u, '')
    .replace(/\s+\S{0,3}\s*\d{3}\s?\d{4,6}.*$/, '')
    .trim();
  return { name, address, phone: ph ? ph.replace(/^(\d{3})(\d+)$/, '$1 $2') : '', review: l };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * Los turnos leídos de una localidad → las farmacias de cada fecha. Comprueba lo que un error del OCR rompería: que estén todos los
 * turnos, que cada uno vuelva cada `length` días en el orden de su número, que no falte ningún día y que cada farmacia nueva (no está en
 * las conocidas) tenga nombre, dirección y teléfono. Si algo no cierra, error: el mes no se arma y la app sigue con el calendario que trae.
 */
export function afficheDays(turns: AfficheTurn[], town: AfficheTown, known: Known): { days: Record<string, DutyPharmacy[]>; added: string[] } {
  const length = AFFICHE_TURNS[town];
  if (turns.length !== length) throw new Error(`el OCR leyó ${turns.length} turnos (son ${length})`);
  const all = turns.flatMap((t, i) => t.dates.map((d) => [d, i + 1] as const)).sort((a, b) => a[0].localeCompare(b[0]));
  if (!all.length) throw new Error('el afiche no tiene fechas');
  const [refDate, refTurn] = all[0]!;
  for (const [d, t] of all) {
    const want = ((((refTurn - 1 + daysBetween(refDate, d)) % length) + length) % length) + 1;
    if (want !== t) throw new Error(`el ${d} es el turno ${t}, no el ${want} del ciclo de ${length}`);
  }
  all.forEach(([d], i) => {
    if (i && daysBetween(all[i - 1]![0], d) !== 1) throw new Error(`falta un día antes del ${d}`);
  });
  const added: string[] = [];
  const days: Record<string, DutyPharmacy[]> = {};
  for (const t of turns) {
    const entries = t.lines.map((l) => afficheLine(l, known));
    for (const e of entries)
      if (e.review) {
        if (e.name.replace(/[^\p{L}]/gu, '').length < 3 || !/\p{L}{3}/u.test(e.address) || !/\d/.test(e.address) || e.phone.replace(/\D/g, '').length < 7) throw new Error(`renglón que el OCR no pudo leer bien: «${e.review}»`);
        added.push(`${e.name} (${e.address})`);
      }
    // Las «sólo del …»: la farmacia del aviso, solo esas fechas.
    const only = new Map<string, string[]>();
    for (const o of t.only) {
      const f = fold(o.name);
      const p =
        entries.find((x) => fold(x.name) === f || fold(x.name).includes(f) || f.includes(fold(x.name).split(' ').at(-1)!)) ??
        // El OCR también se equivoca en el aviso («Bordigrion» por «Bordignon»).
        entries.find((x) => lev(fold(x.name), f) <= 2);
      if (!p) throw new Error(`«sólo» de ${o.name} el ${o.date}: no está en el turno`);
      only.set(p.name, [...(only.get(p.name) ?? []), o.date]);
    }
    for (const d of t.dates)
      days[d] = entries
        .filter((e) => !only.has(e.name) || only.get(e.name)!.includes(d))
        .map((e) => ({ name: `Farmacia ${e.name}`, address: e.address, ...(e.phone ? { phone: `0342 ${e.phone}` } : {}) }));
  }
  return { days, added };
}

/** Las líneas leídas con OCR del afiche: los 12 recuadros de Santa Fe juntos, y la columna de Santo Tomé. */
export async function ocrAffiche(pdfBytes: Uint8Array): Promise<Record<AfficheTown, string[]>> {
  const ws = ocrWorkspace(pdfBytes);
  try {
    const { width } = await pdfInfo(ws.pdf);
    const dpi = 200;
    const k = dpi / 72 / (width / 1150.87);
    const box = (b: number[]) => b.map((v) => Math.round(v * k)) as [number, number, number, number];
    const sf: string[] = [];
    for (const [y, h] of SF_ROWS) for (const x of SF_COLS) sf.push(...(await ocrLines(await cropPage(ws.pdf, 1, dpi, box([x, y!, SF_W, h!]), ws.dir))));
    const st = await ocrLines(await cropPage(ws.pdf, 1, dpi, box(ST_COL), ws.dir));
    return { 'santa-fe': sf, 'santo-tome': st };
  } finally {
    ws.done();
  }
}

/** El enlace del afiche del mes en la página de inicio (o el de la carpeta del mes, si la página no lo tiene). */
export async function afficheUrl(month: string, fetchImpl: typeof fetch): Promise<string> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const name = MONTHS[m - 1]!;
  const file = `Afiche-de-Turnos-${name[0]!.toUpperCase()}${name.slice(1)}-${y}.pdf`;
  try {
    const res = await fetchImpl(SANTA_FE_HOME, { headers: UA, signal: AbortSignal.timeout(60_000) });
    if (res.ok) {
      const link = [...(await res.text()).matchAll(/href="([^"]+\.pdf)"/gi)].map((x) => x[1]!).find((u) => u.toLowerCase().endsWith(file.toLowerCase()));
      if (link) return link;
    }
  } catch {
    // Se prueba con la carpeta del mes.
  }
  return `${SANTA_FE_HOME}wp-content/uploads/${y}/${pad(m)}/${file}`;
}

const affiches = new Map<string, { at: number; lines: Promise<Record<AfficheTown, string[]>> }>();

/**
 * El mes `month` de una localidad, o null si el afiche de ese mes todavía no está. Las fechas que caen en el mes anterior o el siguiente
 * (el afiche empieza el 30 o el 1.º) quedan afuera. `read` (para las pruebas) reemplaza el OCR.
 */
export async function loadSantaFe(
  town: AfficheTown,
  month: string,
  fetchImpl: typeof fetch,
  read: (pdf: Uint8Array) => Promise<Record<AfficheTown, string[]>> = ocrAffiche,
): Promise<{ changeHour: number; days: Record<string, DutyPharmacy[]> } | null> {
  const url = await afficheUrl(month, fetchImpl);
  const res = await fetchImpl(url, { headers: UA, signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Las dos localidades están en el mismo afiche: se lee una vez (por una hora).
  const bytes = new Uint8Array(await res.arrayBuffer());
  const key = `${url}|${bytes.length}`;
  let hit = affiches.get(key);
  if (!hit || Date.now() - hit.at > 3_600_000 || read !== ocrAffiche) affiches.set(key, (hit = { at: Date.now(), lines: read(bytes) }));
  let lines: string[];
  try {
    lines = (await hit.lines)[town];
  } catch (e) {
    affiches.delete(key);
    throw e;
  }
  const [y, m] = month.split('-').map(Number) as [number, number];
  const { days } = afficheDays(parseAfficheLines(lines, y, m), town, knownAffiche(town));
  const mine = Object.fromEntries(Object.entries(days).filter(([d]) => d.startsWith(`${month}-`)));
  return Object.keys(mine).length ? { changeHour: 8, days: mine } : null;
}
