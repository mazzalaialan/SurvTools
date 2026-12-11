/**
 * OCR de los carteles de turnos que se publican como imagen (Zárate y Lima; Santa Fe y Santo Tomé). Usa el Tesseract de la imagen Docker
 * de la biblioteca (`vikarg-library-builder`, con español): no hay que instalar nada más. Cada tarjeta o recuadro se recorta con
 * `pdftoppm` (-x -y -W -H) y se lee por separado (`--psm 6`, un bloque de texto), que es mucho más confiable que leer la página entera.
 * El resultado tiene el mismo formato que las transcripciones a mano de `transcripciones/`, y se guarda ahí (queda como histórico).
 *
 * Uso: node tools/pharmacy-duty/ocr.mjs zarate [AAAA-MM] [zarate.pdf] [lima.pdf]
 *      node tools/pharmacy-duty/ocr.mjs santa-fe [AAAA-MM] [afiche.pdf]
 * Sin archivos, baja los PDF. Después: `node tools/pharmacy-duty/build.mjs zarate=… lima=…` con el JSON que escribió.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE = process.env.OCR_IMAGE ?? 'vikarg-library-builder';
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const HERE = dirname(fileURLToPath(import.meta.url));
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Un recorte de una página del PDF a `dpi`, en píxeles de esa resolución; devuelve el PNG. */
function crop(pdf, page, dpi, [x, y, w, h], dir) {
  const out = join(dir, `c-${page}-${x}-${y}`);
  execFileSync('pdftoppm', ['-r', String(dpi), '-f', String(page), '-l', String(page), '-x', String(x), '-y', String(y), '-W', String(w), '-H', String(h), '-png', '-singlefile', pdf, out], {
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  return `${out}.png`;
}

/** Los renglones que lee Tesseract en un PNG (dentro del contenedor, sin red y con la carpeta en solo lectura). */
export function ocr(png, psm = 6) {
  const out = execFileSync(
    'docker',
    ['run', '--rm', '--network', 'none', '-v', `${dirname(png)}:/w:ro`, '--entrypoint', 'tesseract', IMAGE, `/w/${basename(png)}`, '-', '-l', 'spa', '--psm', String(psm)],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

const pages = (pdf) => Number(execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1]);
/** El tamaño de la página en puntos. */
const pageSize = (pdf) => execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/Page size:\s+([\d.]+) x ([\d.]+)/).slice(1).map(Number);

async function download(url, dir) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const p = join(dir, basename(url));
  writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  return p;
}

const pad = (n) => String(n).padStart(2, '0');
const nextMonth = (y, m) => (m === 12 ? [y + 1, 1] : [y, m + 1]);
const prevMonth = (y, m) => (m === 1 ? [y - 1, 12] : [y, m - 1]);

/**
 * Pone fecha a una seguidilla de días del mes (`[número, …]`, en el orden del cartel, con los repetidos entre páginas): si el primero es
 * mayor que 20 es del mes anterior; cada vez que el número baja, pasa al mes siguiente. Saca los repetidos.
 */
export function dateDays(cards, month) {
  let [y, m] = month.split('-').map(Number);
  if (cards.length && cards[0].day > 20) [y, m] = prevMonth(y, m);
  const out = new Map();
  let last = 0;
  for (const c of cards) {
    if (c.day < last) [y, m] = nextMonth(y, m);
    last = c.day;
    out.set(`${y}-${pad(m)}-${pad(c.day)}`, c);
  }
  return out;
}

/* ---------------- Zárate y Lima ---------------- */

const ZARATE_PDFS = { zarate: 'https://colfarmazarate.com/TURNOS-ZARATE.pdf', lima: 'https://colfarmazarate.com/TURNOS-LIMA.pdf' };
const ZARATE_DIR = 'https://www.colfarmazarate.com/administracion-de-turnos/index.js';
// Las 8 tarjetas de cada página (4 por fila, 2 filas), en puntos de una página A4 apaisada (842 × 595).
const CARD_X = [110, 262, 414, 566];
const CARD_Y = [115, 318];
const CARD = [140, 190];

/**
 * El directorio de farmacias del sitio del Colegio (`administracion-de-turnos/index.js`, un objeto de JavaScript: nombre, teléfono y
 * dirección, de Zárate y de Lima). Los turnos de ese archivo no están al día: solo se usa el directorio.
 */
export function parseZarateDirectory(js) {
  const out = { zarate: new Map(), lima: new Map() };
  const i = js.indexOf('const farmacias');
  const body = js.slice(i);
  const li = body.search(/\blima:\s*\[/);
  for (const [town, part] of [
    ['zarate', body.slice(0, li)],
    ['lima', body.slice(li)],
  ]) {
    for (const m of part.matchAll(/farmacia:\s*'([^']*)',\s*tel[eé]fono:\s*'([^']*)',\s*direcci[oó]n:\s*'([^']*)'/g)) {
      if (!m[1].trim()) continue;
      out[town].set(fold(m[1]), { name: m[1].trim(), phone: m[2].trim(), address: m[3].trim() });
    }
  }
  return out;
}

/** Una tarjeta leída: «LUNES 07», y de a pares el nombre (en mayúsculas) y la dirección. */
export function parseZarateCard(lines) {
  const head = lines.findIndex((l) => /^(LUNES|MARTES|MI[EÉ]RCOLES|JUEVES|VIERNES|S[AÁ]BADO|DOMINGO)\s+(\d{1,2})\b/i.test(l));
  if (head < 0) return null;
  const day = Number(lines[head].match(/(\d{1,2})\b/)[1]);
  const rest = lines.slice(head + 1).filter((l) => /[a-z]/i.test(l));
  const pharmacies = [];
  for (let i = 0; i < rest.length; i++) {
    const l = rest[i];
    // Un nombre: casi todo en mayúsculas.
    const upper = l.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
    if (upper && upper === upper.toUpperCase()) {
      const next = rest[i + 1];
      const isAddr = next && next.replace(/[^a-záéíóúñ]/g, '').length > 0;
      pharmacies.push({ name: l, address: isAddr ? next : '' });
      if (isAddr) i++;
    }
  }
  return { day, pharmacies };
}

/** El nombre del directorio que corresponde al que leyó el OCR (igual sin tildes, o el más parecido si difiere en una o dos letras). */
export function matchName(ocrName, dir) {
  const f = fold(ocrName);
  if (dir.has(f)) return dir.get(f).name;
  let best = null;
  for (const [k, v] of dir) {
    const d = lev(f, k);
    if (d <= 2 && (!best || d < best.d)) best = { d, name: v.name };
  }
  return best?.name ?? null;
}

function lev(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return dp[b.length];
}

/**
 * La dirección: la del directorio del sitio si la del OCR se le parece (el OCR confunde letras y números: «Eálix Panola 299» es «Félix
 * Pagola 899»); si no hay directorio o es otra (la farmacia se mudó), la del OCR, con «N*» o «No» como «N°».
 */
export function pickAddress(ocrAddr, dirAddr) {
  const o = (ocrAddr ?? '').replace(/\bN[*o°º]\s*(?=\d)/g, 'N° ').replace(/\s+/g, ' ').trim();
  if (!dirAddr) return o;
  const a = fold(o).replace(/[^a-z0-9]/g, '');
  const b = fold(dirAddr).replace(/[^a-z0-9]/g, '');
  return !a || lev(a, b) <= Math.max(4, Math.round(b.length * 0.3)) ? dirAddr.replace(/\bN[º°]\s*/g, 'N° ').trim() : o;
}

const titleCase = (s) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y)\b/g, (w) => w.toLowerCase());

/** Lee el cartel de una localidad: las tarjetas de todas las páginas, con fecha, y el directorio. */
export function ocrZarateTown(pdf, month, dir, tmp) {
  const [pw] = pageSize(pdf);
  const dpi = 200;
  const k = dpi / 72 / (pw / 842);
  const cards = [];
  for (let p = 1; p <= pages(pdf); p++)
    for (const y of CARD_Y)
      for (const x of CARD_X) {
        const box = [x, y, CARD[0], CARD[1]].map((v) => Math.round(v * k));
        const c = parseZarateCard(ocr(crop(pdf, p, dpi, box, tmp)));
        if (c && c.pharmacies.length) cards.push(c);
      }
  const dated = dateDays(cards, month);
  const pharmacies = {};
  const phones = {};
  const unknown = new Set();
  const days = [];
  for (const [date, c] of dated) {
    const names = c.pharmacies.map((p) => {
      const known = matchName(p.name, dir);
      if (!known) unknown.add(p.name);
      const name = known ?? titleCase(p.name);
      const d = dir.get(fold(name));
      pharmacies[name] ??= pickAddress(p.address, d?.address);
      if (d?.phone) phones[name] = d.phone;
      return name;
    });
    days.push({ date, names });
  }
  return { pharmacies, phones, from: days[0]?.date, days: days.map((d) => d.names), dates: days.map((d) => d.date), unknown: [...unknown] };
}

export async function ocrZarate(month, files = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'ocr-'));
  const dirRes = await fetch(ZARATE_DIR, { headers: UA });
  const dir = dirRes.ok ? parseZarateDirectory(await dirRes.text()) : { zarate: new Map(), lima: new Map() };
  const out = {
    _fuente: `Colegio de Farmacéuticos de Zárate: ${ZARATE_PDFS.zarate} y ${ZARATE_PDFS.lima} (bajados el ${new Date().toISOString().slice(0, 10)}), leídos con OCR (tools/pharmacy-duty/ocr.mjs); teléfonos y direcciones del directorio del sitio (${ZARATE_DIR}). Sin licencia declarada: se usa con crédito.`,
  };
  for (const town of ['zarate', 'lima']) {
    const pdf = files[town] ?? (await download(ZARATE_PDFS[town], tmp));
    const r = ocrZarateTown(pdf, month, dir[town], tmp);
    // Que no falte ningún día entre el primero y el último.
    r.dates.forEach((d, i) => {
      if (i && Date.parse(d) - Date.parse(r.dates[i - 1]) !== 86_400_000) throw new Error(`${town}: falta un día antes del ${d} (el OCR no leyó una tarjeta)`);
    });
    if (r.unknown.length) console.warn(`${town}: no están en el directorio del sitio (revisar el OCR): ${r.unknown.join(', ')}`);
    console.log(`${town}: ${r.dates.length} días (${r.dates[0]} a ${r.dates.at(-1)}), ${Object.keys(r.pharmacies).length} farmacias`);
    delete r.unknown;
    delete r.dates;
    out[town] = r;
  }
  return out;
}

/* ---------------- Santa Fe y Santo Tomé ---------------- */

// Recuadros del afiche (una página de 1150,87 × 1717,8 puntos): los 12 turnos de Santa Fe (3 columnas, 4 filas) y la columna de Santo Tomé.
const SF_COLS = [40, 299, 558];
// Fila: arriba y alto (la de abajo es más alta: lleva los avisos «sólo del …»).
const SF_ROWS = [[377, 300], [685, 300], [984, 300], [1283, 320]];
const SF_W = 262;
const ST_COL = [852, 377, 276, 1310];

/** Los teléfonos de un renglón («452 2268», «155 394565»), solo los dígitos. */
const phonesIn = (l) => [...l.matchAll(/\b(1[56]\d\s?\d{6}|\d{3}\s?\d{4})\b/g)].map((m) => m[1].replace(/\D/g, ''));

/**
 * Los turnos de un recuadro o una columna leída: cada turno empieza con renglones «Desde 8 hs. .. 01/12 - hasta …» y sigue con las
 * farmacias (renglones con teléfono) y los avisos «La farmacia X estará de turno sólo del 01/12 al 02/12».
 */
export function parseAfficheLines(lines, year, month) {
  const turns = [];
  let cur = null;
  let lastWasPharmacy = false;
  const iso = (d, m) => {
    const mm = Number(m);
    const y = mm < month - 6 ? year + 1 : mm > month + 6 ? year - 1 : year;
    return `${y}-${pad(mm)}-${pad(Number(d))}`;
  };
  for (const l of lines) {
    const range = l.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*-?\s*hasta/i);
    if (range) {
      if (!cur || lastWasPharmacy) turns.push((cur = { dates: [], lines: [], only: [] }));
      cur.dates.push(iso(range[1], range[2]));
      lastWasPharmacy = false;
      continue;
    }
    if (!cur) continue;
    const only = l.match(/farm(?:acia|\.)\s+(.+?)\s+estar[aá].*?s[oó]lo\s+del\s+(\d{1,2})\/(\d{1,2})/i);
    if (only) {
      cur.only.push({ name: only[1].replace(/^W\.\s*/, ''), date: iso(only[2], only[3]) });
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

/** Las farmacias conocidas de las transcripciones anteriores (`santa-fe-*.json`), por teléfono y por nombre. */
export function knownAffiche(files, town) {
  const byPhone = new Map();
  const byName = new Map();
  for (const f of files) {
    const t = JSON.parse(readFileSync(f, 'utf8'))[town];
    for (const turn of t?.turns ?? [])
      for (const [name, address, phone] of turn.pharmacies) {
        const e = { name, address, phone };
        if (phone) byPhone.set(phone.replace(/\D/g, ''), e);
        byName.set(fold(name), e);
      }
  }
  return { byPhone, byName };
}

/** Un renglón de farmacia leído → la conocida (por teléfono, después por nombre) o una nueva, marcada para revisar. */
export function afficheLine(l, known) {
  for (const p of phonesIn(l)) if (known.byPhone.has(p)) return { ...known.byPhone.get(p) };
  // El nombre: las palabras hasta los puntos de relleno, que el OCR a veces lee como una «palabra» larga de letras («oncoconanenersos»).
  const words = [];
  for (const w of l.split(/\s+/)) {
    if (/\.{2,}|[=…]/.test(w) || w.length >= 12) {
      const head = w.split(/\.{2,}|[=…]/)[0];
      if (head && head.length < 12) words.push(head);
      break;
    }
    words.push(w);
  }
  const name = words.join(' ').replace(/[^\p{L}\s.'-]/gu, '').trim();
  const f = fold(name);
  if (known.byName.has(f)) return { ...known.byName.get(f) };
  let best = null;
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

function afficheTown(lines, town, year, month, known) {
  const turns = parseAfficheLines(lines, year, month);
  const review = [];
  const out = turns.map((t) => {
    const pharmacies = t.lines.map((l) => afficheLine(l, known));
    for (const p of pharmacies) if (p.review) review.push(`${p.name} ← «${p.review}»`);
    const only = {};
    for (const o of t.only) {
      const f = fold(o.name);
      const p = pharmacies.find((x) => fold(x.name) === f || fold(x.name).includes(f) || f.includes(fold(x.name).split(' ').at(-1)));
      if (p) (only[p.name] ??= []).push(o.date);
      else review.push(`«sólo» de ${o.name} el ${o.date}: no está en el turno`);
    }
    return {
      dates: t.dates.sort(),
      ...(Object.keys(only).length ? { only } : {}),
      pharmacies: pharmacies.map((p) => [p.name, p.address, p.phone]),
    };
  });
  return { turns: out, review };
}

export async function ocrSantaFe(month, file) {
  const tmp = mkdtempSync(join(tmpdir(), 'ocr-'));
  const [year, mm] = month.split('-').map(Number);
  const url = `https://colfarsfe.org.ar/wp-content/uploads/${year}/${pad(mm)}/Afiche-de-Turnos-${MONTHS[mm - 1][0].toUpperCase()}${MONTHS[mm - 1].slice(1)}-${year}.pdf`;
  const pdf = file ?? (await download(url, tmp));
  const [pw] = pageSize(pdf);
  const dpi = 200;
  const k = dpi / 72 / (pw / 1150.87);
  const box = (b) => b.map((v) => Math.round(v * k));
  const prev = readdirSync(join(HERE, 'transcripciones'))
    .filter((f) => /^santa-fe-\d{4}-\d{2}\.json$/.test(f) && f < `santa-fe-${month}.json`)
    .map((f) => join(HERE, 'transcripciones', f));
  const sfLines = [];
  for (const [y, h] of SF_ROWS) for (const x of SF_COLS) sfLines.push(...ocr(crop(pdf, 1, dpi, box([x, y, SF_W, h]), tmp)));
  const stLines = ocr(crop(pdf, 1, dpi, box(ST_COL), tmp));
  const out = { _fuente: `Colegio de Farmacéuticos de la Provincia de Santa Fe, 1.ª Circunscripción: ${file ? basename(file) : url} (bajado el ${new Date().toISOString().slice(0, 10)}), leído con OCR (tools/pharmacy-duty/ocr.mjs); nombres, direcciones y teléfonos de las transcripciones anteriores cuando coinciden. Sin licencia declarada: se usa con crédito.` };
  for (const [town, lines, n] of [
    ['santa-fe', sfLines, 12],
    ['santo-tome', stLines, 9],
  ]) {
    const r = afficheTown(lines, town, year, mm, knownAffiche(prev, town));
    if (r.turns.length !== n) throw new Error(`${town}: el OCR leyó ${r.turns.length} turnos (son ${n})`);
    if (r.review.length) console.warn(`${town}: revisar a mano en el JSON:\n  ${r.review.join('\n  ')}`);
    console.log(`${town}: ${r.turns.length} turnos, ${r.turns.reduce((a, t) => a + t.pharmacies.length, 0)} farmacias`);
    out[town] = { turns: r.turns };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, month = new Date().toISOString().slice(0, 7), ...files] = process.argv.slice(2);
  if (what === 'zarate') {
    const r = await ocrZarate(month, { zarate: files[0], lima: files[1] });
    const path = join(HERE, 'transcripciones', `zarate-lima-${month}.json`);
    writeFileSync(path, JSON.stringify(r, null, 2) + '\n');
    console.log(`Escrito ${path}`);
  } else if (what === 'santa-fe') {
    const r = await ocrSantaFe(month, files[0]);
    const path = join(HERE, 'transcripciones', `santa-fe-${month}.json`);
    writeFileSync(path, JSON.stringify(r, null, 2) + '\n');
    console.log(`Escrito ${path}`);
  } else {
    console.error('Uso: node tools/pharmacy-duty/ocr.mjs zarate|santa-fe [AAAA-MM] [pdf…]');
    process.exit(1);
  }
}

