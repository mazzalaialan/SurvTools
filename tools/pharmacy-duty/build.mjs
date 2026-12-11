#!/usr/bin/env node
/**
 * Farmacias de turno (pendiente 22, etapa 1; investigación en docs/investigaciones/farmacias-de-turno.md).
 *
 * Genera `app/public/data/pharmacy-duty-<país>.json` con los calendarios de turnos que se pueden usar SIN CONEXIÓN: Rosario y Hurlingham. Rosario,
 * cuyo Colegio publica un turnero anual (PDF con texto) con 26 turnos que rotan de a uno por día sin cortar. El teléfono calcula el
 * turno del día con el ciclo (`cycle`) y muestra la lista de ese turno (app/src/modules/emergency/pharmacyDuty.ts).
 *
 * Pasos:
 * 1. Baja el PDF y lo pasa a texto (`pdftotext -layout`, de poppler-utils).
 * 2. Lee la tabla «mes × turno» y comprueba que todos los días del año siguen un único ciclo; si no, el archivo lleva el turno de cada
 *    día (`days`) en lugar del ciclo.
 * 3. Lee las 26 listas (sección, farmacia y dirección) y la de las abiertas las 24 horas.
 * 4. Ubica cada dirección con la API Georef del Estado argentino (`POST /direcciones`, datos abiertos; la misma que usa
 *    server/src/address/georef.ts). La que no se ubica queda sin coordenadas: la app la lista igual, sin distancia.
 * 5. Le suma el teléfono de la farmacia de OpenStreetMap (`pharmacy-AR.json`, ODbL) que esté a menos de 150 m y tenga el mismo nombre.
 *
 * Licencia: el Colegio no declara ninguna; por la política del proyecto (CLAUDE.md) se usa como CC BY, con crédito visible al Colegio,
 * el enlace al turnero y el año del calendario. Siempre se muestra como informativo («llamá antes de ir»).
 *
 * Hurlingham sale de otra forma: la página del municipio con el calendario del mes (ver `HURLINGHAM` y `buildMonthScheme`). Castelar, Haedo,
 * Morón, Ituzaingó y Villa Tesei, del calendario de la filial que publica Ituzaingó Digital (ver `OESTE` y `buildOeste`). Bahía Blanca, del
 * calendario en JSON de su filial (ver `BAHIA`). Tucumán, del sitio de su Colegio, que da las de turno de cualquier día (ver `TUCUMAN`).
 * Tandil, del JSON de FarmaTurno Tandil (ver `TANDIL`); San Luis, del DOCX anual de su Colegio, con turnos de 8 a 24 (ver `SAN_LUIS`); San
 * Fernando, del turnero HTML del mes de su Colegio (ver `SAN_FERNANDO`). Rawson y Playa Unión, y Rada Tilly, de los XLS mensuales del
 * Colegio del Chubut, con ciclo fijo (ver `CHUBUT`; hace falta LibreOffice).
 *
 * Uso: node tools/pharmacy-duty/build.mjs [rosario[=pdf]] [hurlingham[=html]] [castelar|haedo|moron|ituzaingo|villa-tesei[=html]] [bahia-blanca[=turnos.json,farmacias.html]]
 *   [tucuman[=AAAA-MM-DD] y las demás localidades de `TUCUMAN.zones`] [tandil[=shifts.json,pharmacies.json]] [san-luis[=docx]]
 *   [san-fernando[=html]] [rawson|rada-tilly[=nov.xls,dic.xls]]   (con conexión; sin archivo baja la fuente; sin
 * argumentos rehace todos; los que no se nombran quedan como estaban)
 * Cada año, cuando el Colegio publica el turnero nuevo, se cambia `pdf` y `year` y se vuelve a correr (después, `npm run data-sizes`
 * en app/).
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/public/data/pharmacy-duty-AR.json', import.meta.url));
const OSM = fileURLToPath(new URL('../../app/public/data/pharmacy-AR.json', import.meta.url));
const GEOREF = 'https://apis.datos.gob.ar/georef/api/direcciones';

const ROSARIO = {
  id: 'rosario',
  city: 'Rosario',
  province: 'Santa Fe',
  department: 'Rosario',
  // Localidad censal de Georef: el departamento Rosario incluye Villa Gobernador Gálvez, Funes, Pérez…, y con él una «Rioja 883» caía allá.
  locality: '82084270',
  georef: { localidad_censal: '82084270' },
  // Centro de la ciudad y radio en que se ofrece el calendario (el ejido y Funes, Granadero Baigorria o Villa Gobernador Gálvez cerca).
  center: { lat: -32.9468, lon: -60.6393 },
  radiusKm: 15,
  year: 2026,
  pdf: 'https://www.cfsf2.org.ar/wp-content/uploads/2026/05/Turnero-2026.pdf',
  source: 'Colegio de Farmacéuticos de Santa Fe, 2.ª Circunscripción (Departamento de Inspección de Farmacia)',
  sourceUrl: 'https://www.cfsf2.org.ar/',
  changeHour: 8,
};

/**
 * Hurlingham (Provincia de Buenos Aires): el municipio publica en su página el calendario del mes (HTML), día por día, con 3 o 4
 * farmacias por día (nombre y dirección, sin teléfono). Son 8 grupos que rotan de a uno por día, de 8:30 a 8:30; los turnos los fija la
 * filial Morón, Hurlingham e Ituzaingó del Colegio de Farmacéuticos. La página es de julio de 2026 y no publica meses siguientes: el ciclo
 * se deduce de ese mes y se contrastó el 2026-12-06 con la lista del día del Colegio (coincidió). Por eso la app avisa que se confirme por
 * teléfono (`inferred`).
 */
const HURLINGHAM = {
  id: 'hurlingham',
  city: 'Hurlingham',
  province: 'Buenos Aires',
  locality: 'dep:Hurlingham',
  georef: { departamento: 'Hurlingham' },
  // El partido entero (Hurlingham, William C. Morris y Villa Tesei) entra en unos 5 km.
  center: { lat: -34.5925, lon: -58.6385 },
  radiusKm: 5,
  year: 2026,
  page: 'https://www.hurlingham.gob.ar/farmacias-de-turno/',
  source: 'Municipio de Hurlingham (turnos de la filial Morón, Hurlingham e Ituzaingó del Colegio de Farmacéuticos de la Provincia de Buenos Aires)',
  sourceUrl: 'https://www.hurlingham.gob.ar/farmacias-de-turno/',
  // De 8:30 a 8:30.
  changeHour: 8.5,
  // El calendario publicado es de un solo mes y el ciclo se sigue calculando, con el aviso de confirmarlo. Contrastado otra vez el
  // 2026-12-10 con la lista del día del Colegio y con el calendario de Ituzaingó Digital (diciembre y enero siguen el mismo ciclo).
  validTo: '2027-06-30',
};

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dayOfYear = (y, m, d) => Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / 86_400_000);

/** «MENDOZA 742» → «Mendoza 742» (la app muestra la dirección así; el PDF viene en mayúsculas). */
function title(s) {
  return s
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|El)\b/g, (w) => w.toLowerCase())
    // Números romanos («María III»).
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b/g, (w) => w.toUpperCase())
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());
}

/**
 * La tabla del principio: una fila por renglón con 26 columnas (turno 1 a 26) de «-» o un día. Cada mes ocupa dos o tres renglones; el
 * renglón que trae un 1 empieza un mes nuevo. Devuelve el turno de cada fecha.
 */
export function parseCalendar(lines, year) {
  const start = lines.findIndex((l) => /MES\/TURNO/.test(l));
  const end = lines.findIndex((l, i) => i > start && /FARMACIAS DE TURNO N/.test(l));
  const days = new Map();
  let month = -1;
  for (const raw of lines.slice(start + 1, end)) {
    const label = MONTHS.findIndex((m) => norm(raw).startsWith(m));
    const cells = raw.replace(/^\s*\p{L}+/u, label >= 0 ? '' : '$&').trim().split(/\s+/).filter(Boolean);
    if (cells.length !== 26 || !cells.every((c) => c === '-' || /^\d{1,2}$/.test(c))) continue;
    if (cells.includes('1')) month++;
    cells.forEach((c, j) => {
      if (c !== '-') days.set(iso(year, month, Number(c)), j + 1);
    });
  }
  return days;
}

/** Si todos los días siguen «turno = (día del año + k) mod n + 1», el ciclo; si no, null. */
export function cycleOf(days, year, length) {
  const first = days.get(iso(year, 0, 1));
  if (!first) return null;
  for (const [date, turn] of days) {
    const [y, m, d] = date.split('-').map(Number);
    if (((dayOfYear(y, m - 1, d) + first - 1) % length) + 1 !== turn) return null;
  }
  return { length, refDate: iso(year, 0, 1), refTurn: first };
}

/** Separa «NOMBRE    DIRECCIÓN 123» (con dos o más espacios en medio); si vienen pegados con uno solo, devuelve las variantes. */
function splitRow(text) {
  const parts = text.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return [{ name: parts.slice(0, -1).join(' '), address: parts.at(-1) }];
  const words = text.trim().split(/\s+/);
  // El número de puerta: la primera palabra solo de cifras («1698», «901/907») que no sea parte del nombre de la calle («9 de Julio»).
  const num = words.findIndex((w, i) => i > 0 && /^\d+(\/\d+)?$/.test(w) && !/^de$/i.test(words[i + 1] ?? ''));
  if (num < 2) return [];
  // La dirección son las últimas k palabras antes del número (de la más larga a la más corta); Georef decide cuál existe.
  const out = [];
  for (let k = num - 1; k >= 1; k--) out.push({ name: words.slice(0, num - k).join(' '), address: words.slice(num - k).join(' ') });
  return out;
}

/** Las listas «FARMACIAS DE TURNO Nº n» (sección, farmacia, dirección) y la de las abiertas las 24 horas (la misma en cada hoja). */
export function parseLists(lines) {
  const turns = new Map();
  let allDay = [];
  let turn = 0;
  let mode = null;
  for (const line of lines) {
    const head = line.match(/FARMACIAS DE TURNO N[º°]\s*(\d+)/);
    if (head) {
      turn = Number(head[1]);
      mode = 'turn';
      if (!turns.has(turn)) turns.set(turn, []);
      continue;
    }
    if (/FARMACIAS ABIERTAS LAS 24 HORAS/.test(line)) {
      mode = 'allday';
      continue;
    }
    if (/NOMINA PROVISTA|DE GUARDIA|SECCION/.test(line) || !line.trim()) {
      if (/NOMINA PROVISTA/.test(line)) mode = null;
      continue;
    }
    if (mode === 'turn') {
      // Sección al principio: «1º», «10», «Sub. Com 21º», «SUB.COM. 20».
      const m = line.match(/^\s*((?:sub\.?\s*com\.?\s*)?\d+\s*[º°]?)?\s+(\S.*\d.*)$/i);
      if (!m) continue;
      const variants = splitRow(m[2]);
      if (variants.length) turns.get(turn).push({ section: (m[1] ?? '').replace(/\s+/g, ' ').trim(), variants });
    } else if (mode === 'allday' && allDay.length < 40) {
      // Dos columnas por renglón: «Fcia NOMBRE  DIRECCIÓN   Fcia NOMBRE  DIRECCIÓN».
      for (const cell of line.split(/(?=\bFcia\.?\s)/)) {
        const text = cell.replace(/^Fcia\.?\s+/, '').trim();
        const variants = splitRow(text);
        if (variants.length) allDay.push({ section: '', variants });
      }
    }
  }
  // Las 24 horas se repiten en cada hoja: se quedan las de la primera.
  const seen = new Set();
  allDay = allDay.filter((r) => {
    const k = norm(r.variants[0].name + r.variants[0].address);
    return !seen.has(k) && seen.add(k);
  });
  return { turns, allDay };
}

/** Abreviaturas del turnero que Georef no entiende («Ov. Lagos» es «Ovidio Lagos»). Se sacan «Av.» y «Bv.»: Georef busca por el nombre. */
const ABBREVIATIONS = [
  [/^(av|avda|bv|bvard|boulevard|avenida)\.?\s+/i, ''],
  [/\bov\.?\s+/i, 'Ovidio '],
  [/\b(pcias|prov|pvcias)\.?\s+unidas/i, 'Provincias Unidas'],
  [/\bpte\.?\s+/i, 'Presidente '],
  [/\bsto\.?\s+/i, 'Santo '],
  [/^b\.\s*araoz/i, 'Benjamín Aráoz'],
  [/\bgral\.?\s+/i, 'General '],
  [/\bcnel\.?\s+/i, 'Coronel '],
  [/\bs\.\s*lorenzo/i, 'San Lorenzo'],
  [/\ba\.\s*pellegrini/i, 'Pellegrini'],
  [/\bb\.\s*rondeau/i, 'Rondeau'],
];

/**
 * Lo que Georef entiende: hasta el primer número (sin «Nº», «PB», locales ni «B»), sin abreviaturas. Si la calle empieza con un número
 * («24 de Septiembre 1050»), ese número es parte del nombre: se corta en el número siguiente.
 */
function cleanAddress(a) {
  const m = a.replace(/N[º°]\s*/g, '').match(/^(\d*\D.*?\d+)/);
  let out = (m ? m[1] : a).replace(/\s+/g, ' ').trim();
  for (const [re, to] of ABBREVIATIONS) out = out.replace(re, to);
  return out;
}

/** Respuestas de Georef guardadas entre corridas (tarda casi un minuto por consulta): `~/.cache/vikarg-georef.json`. */
const CACHE = join(homedir(), '.cache', 'vikarg-georef.json');
const readCache = () => {
  try {
    return JSON.parse(readFileSync(CACHE, 'utf8'));
  } catch {
    return {};
  }
};

async function geocode(addresses, s) {
  const out = new Map();
  const cache = readCache();
  const keyOf = (d) => `${s.locality}|${d}`;
  for (const d of addresses) if (cache[keyOf(d)] !== undefined && cache[keyOf(d)] !== null) out.set(d, cache[keyOf(d)]);
  const list = [...new Set(addresses)].filter((d) => cache[keyOf(d)] === undefined);
  // Georef puede tardar casi un minuto por consulta: van de a 50, con reintentos.
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    let json = null;
    for (let attempt = 1; attempt <= 3 && !json; attempt++) {
      try {
        const res = await fetch(GEOREF, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ direcciones: chunk.map((d) => ({ direccion: d, provincia: s.province, ...s.georef, max: 1 })) }),
          signal: AbortSignal.timeout(600_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        json = await res.json();
      } catch (e) {
        console.warn(`Georef ${i}-${i + chunk.length}: ${e.message} (intento ${attempt})`);
      }
    }
    if (!json) throw new Error('Georef no responde');
    json.resultados.forEach((r, j) => {
      const d = r.direcciones?.[0];
      const g = d?.ubicacion?.lat != null ? { lat: d.ubicacion.lat, lon: d.ubicacion.lon, street: d.calle?.nombre ?? '' } : null;
      cache[keyOf(chunk[j])] = g;
      if (g) out.set(chunk[j], g);
    });
    mkdirSync(join(homedir(), '.cache'), { recursive: true });
    writeFileSync(CACHE, JSON.stringify(cache));
    console.log(`Georef: ${Math.min(i + 50, list.length)} de ${list.length}`);
  }
  return out;
}

/** La variante cuya calle reconoce Georef con todas sus palabras (la más larga primero: «San Martín» antes que «Martín»). */
function pick(variants, geo, s) {
  for (const v of variants) {
    const g = geo.get(cleanAddress(v.address));
    // Lo que cae lejos de la ciudad es otra calle con el mismo nombre: no se usa.
    if (!g || meters(g, s.center) > s.radiusKm * 1000) continue;
    const street = norm(g.street);
    const words = norm(cleanAddress(v.address).replace(/\d+.*$/, '')).split(' ').filter((w) => w.length > 2 && !['bv', 'av', 'avenida', 'boulevard'].includes(w));
    if (variants.length === 1 || words.every((w) => street.includes(w))) return { ...v, geo: g };
  }
  // Sin ubicar: la división con la dirección más corta («Via Cordoba» / «Córdoba 5753»), que es la más probable.
  return { ...variants.at(-1), geo: null };
}

const meters = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6_371_000;
};

async function buildScheme(s, pdfPath) {
  let file = pdfPath;
  if (!file) {
    const res = await fetch(s.pdf);
    if (!res.ok) throw new Error(`${s.pdf}: HTTP ${res.status}`);
    file = join(mkdtempSync(join(tmpdir(), 'duty-')), 'turnero.pdf');
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const lines = text.split('\n');
  const days = parseCalendar(lines, s.year);
  const daysInYear = dayOfYear(s.year, 11, 31) + 1;
  if (days.size !== daysInYear) throw new Error(`calendario: ${days.size} días de ${daysInYear}`);
  const { turns, allDay } = parseLists(lines);
  const n = Math.max(...turns.keys());
  if (n !== 26 || [...turns.values()].some((l) => l.length < 5)) throw new Error(`listas: ${turns.size} turnos, alguno con menos de 5 farmacias`);
  const cycle = cycleOf(days, s.year, n);

  const rows = [...[...turns.values()].flat(), ...allDay];
  const geo = await geocode(rows.flatMap((r) => r.variants.map((v) => cleanAddress(v.address))), s);
  const osm = JSON.parse(readFileSync(OSM, 'utf8')).places.filter((p) => p.phone && meters(p, s.center) < (s.radiusKm + 5) * 1000);
  let located = 0;
  let phones = 0;
  const place = (r) => {
    const v = pick(r.variants, geo, s);
    const p = { name: title(v.name), address: title(v.address.replace(/\s+/g, ' ')) };
    if (r.section) p.section = r.section.replace(/[º°]/g, '').replace(/sub\.?\s*com\.?\s*/i, 'Subcom. ');
    if (v.geo) {
      p.lat = Number(v.geo.lat.toFixed(5));
      p.lon = Number(v.geo.lon.toFixed(5));
      located++;
      // Teléfono de OSM: la farmacia del mismo nombre a menos de 150 m.
      const words = norm(v.name).split(' ').filter((w) => w.length > 2 && w !== 'farmacia');
      const hit = osm.find((o) => meters(o, p) < 150 && words.length > 0 && words.every((w) => norm(o.name).includes(w)));
      if (hit) {
        p.phone = hit.phone;
        phones++;
      }
    }
    return p;
  };
  const turnList = Array.from({ length: n }, (_, i) => turns.get(i + 1).map(place));
  const allDayList = allDay.map(place);
  const total = rows.length;
  console.log(`${s.city}: ${days.size} días, ${n} turnos, ciclo ${cycle ? 'sí' : 'NO'}; ${total} farmacias, ${located} ubicadas (${Math.round((100 * located) / total)} %), ${phones} con teléfono de OSM`);
  return {
    id: s.id,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    calendar: String(s.year),
    validFrom: iso(s.year, 0, 1),
    validTo: iso(s.year, 11, 31),
    changeHour: s.changeHour,
    source: s.source,
    sourceUrl: s.sourceUrl,
    document: s.pdf,
    ...(cycle ? { cycle } : { days: Object.fromEntries(days) }),
    turns: turnList,
    allDay: allDayList,
  };
}

/** La página del municipio pasada a renglones de texto. */
function htmlLines(html) {
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|li|tr|td|div|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Días del calendario mensual de Hurlingham: «Semana del 27 al 31 de julio», «Lun27», «Farmacia Brussolo (Marqués de Avilés 1832)». */
export function parseMonthPage(lines) {
  const days = [];
  let month = null;
  let day = null;
  for (const l of lines) {
    const w = l.match(/^\d{1,2} al \d{1,2} de (\p{L}+)/u);
    if (w) {
      const m = MONTHS.indexOf(norm(w[1]));
      if (month != null && m !== month) throw new Error(`la página trae dos meses: ${MONTHS[month]} y ${w[1]}`);
      month = m;
      continue;
    }
    const d = l.match(/^(Lun|Mar|Mié|Mie|Jue|Vie|Sáb|Sab|Dom)\s*(\d{1,2})$/);
    if (d) {
      day = { day: Number(d[2]), list: [] };
      days.push(day);
      continue;
    }
    const f = l.match(/^(Farmacia .+?) \((.+)\)$/);
    if (f && day) day.list.push({ name: f[1], address: f[2] });
  }
  if (month == null || month < 0) throw new Error('no se encontró el mes del calendario');
  return { month, days };
}

/** Los grupos en el orden en que aparecen y el ciclo, comprobado contra todos los días del mes. */
export function groupsOf({ month, days }, year) {
  const groups = [];
  const index = new Map();
  const seq = days.map((d) => {
    const key = d.list.map((p) => norm(p.name)).sort().join('|');
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push(d.list);
    }
    return { date: iso(year, month, d.day), turn: index.get(key) + 1 };
  });
  const n = groups.length;
  const first = seq[0];
  const ok = seq.every((x, i) => days[i].day === days[0].day + i && x.turn === (i % n) + 1);
  if (!ok || n < 2 || seq.length < 2 * n) throw new Error(`Hurlingham: ${seq.length} días y ${n} grupos que no forman un ciclo`);
  return { groups, cycle: { length: n, refDate: first.date, refTurn: 1 }, from: first.date };
}

async function buildMonthScheme(s, htmlPath) {
  let html;
  if (htmlPath) html = readFileSync(htmlPath, 'utf8');
  else {
    const res = await fetch(s.page);
    if (!res.ok) throw new Error(`${s.page}: HTTP ${res.status}`);
    html = await res.text();
  }
  const page = parseMonthPage(htmlLines(html));
  const { groups, cycle, from } = groupsOf(page, s.year);
  const rows = groups.flat();
  const geo = await geocode(rows.map((r) => cleanAddress(r.address)), s);
  const osm = JSON.parse(readFileSync(OSM, 'utf8')).places.filter((p) => p.phone && meters(p, s.center) < (s.radiusKm + 5) * 1000);
  let located = 0;
  let phones = 0;
  const place = (r) => {
    const p = { name: r.name, address: r.address };
    const g = geo.get(cleanAddress(r.address));
    if (g && meters(g, s.center) <= s.radiusKm * 1000) {
      p.lat = Number(g.lat.toFixed(5));
      p.lon = Number(g.lon.toFixed(5));
      located++;
      const words = norm(r.name).split(' ').filter((w) => w.length > 2 && w !== 'farmacia');
      const hit = osm.find((o) => meters(o, p) < 150 && words.length > 0 && words.every((w) => norm(o.name).includes(w)));
      if (hit) {
        p.phone = hit.phone;
        phones++;
      }
    }
    return p;
  };
  const turns = groups.map((g) => g.map(place));
  console.log(`${s.city}: ${page.days.length} días de ${MONTHS[page.month]}, ${groups.length} grupos; ${rows.length} farmacias, ${located} ubicadas, ${phones} con teléfono de OSM`);
  return {
    id: s.id,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    calendar: `${MONTHS[page.month]} de ${s.year}`,
    validFrom: from,
    validTo: s.validTo,
    changeHour: s.changeHour,
    source: s.source,
    sourceUrl: s.sourceUrl,
    document: s.page,
    inferred: true,
    cycle,
    turns,
    allDay: [],
  };
}

/**
 * El resto de la filial Morón, Hurlingham e Ituzaingó del Colegio de Farmacéuticos (investigación del 2026-12-10): cada localidad rota
 * grupos fijos, uno por día, de 8:30 a 8:30 (Castelar 18, Haedo-El Palomar 9, Ituzaingó 15, Morón 10, Villa Tesei 11). El Colegio solo
 * publica la lista del día; el calendario con las farmacias de cada grupo (nombre, dirección y teléfono) y dos meses día por día lo
 * publica Ituzaingó Digital (medio local, sin licencia declarada: se usa con crédito). El ciclo se comprueba contra todos los días de los
 * dos meses, y el 2026-12-10 los grupos coincidieron farmacia por farmacia con la lista del Colegio en todas las localidades.
 * Una farmacia que está en todos los grupos (NIJUL en Castelar) es de 24 horas: va a `allDay`.
 */
const OESTE_PAGE = 'https://www.ituzaingo-digital.com.ar/farmacias/';
const OESTE = {
  source: 'Filial Morón, Hurlingham e Ituzaingó del Colegio de Farmacéuticos de la Provincia de Buenos Aires (calendario publicado por Ituzaingó Digital)',
  sourceUrl: 'https://www.colfarmamoron.org.ar/',
  province: 'Buenos Aires',
  changeHour: 8.5,
  validTo: '2027-06-30',
  zones: [
    { id: 'castelar', city: 'Castelar', section: 'Castelar', department: 'Morón', center: { lat: -34.6517, lon: -58.6447 }, radiusKm: 4 },
    { id: 'haedo', city: 'Haedo y El Palomar', section: 'Haedo', department: 'Morón', center: { lat: -34.6355, lon: -58.5925 }, radiusKm: 4 },
    { id: 'moron', city: 'Morón', section: 'Morón', department: 'Morón', center: { lat: -34.6534, lon: -58.6198 }, radiusKm: 4 },
    { id: 'ituzaingo', city: 'Ituzaingó', section: 'Ituzaingó', department: 'Ituzaingó', center: { lat: -34.6584, lon: -58.6800 }, radiusKm: 5 },
    { id: 'villa-tesei', city: 'Villa Tesei', section: 'Villa Tesei', department: 'Hurlingham', center: { lat: -34.6180, lon: -58.6390 }, radiusKm: 3 },
  ],
};

const strip = (h) =>
  h
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Una sección de la página («Castelar: Farmacias de turno»): los grupos (sin el bloque «de turno hoy», que repite uno) y los dos meses
 * del calendario. El título del segundo mes viene mal («Enero 2026» después de «Diciembre 2026»): se toma el mes siguiente al primero,
 * y se comprueba que el día 1 de cada mes caiga en el día de la semana que corresponde.
 */
export function parseOesteSection(html, name) {
  const start = html.indexOf(`>${name}: Farmacias de turno<`);
  if (start < 0) throw new Error(`no está la sección ${name}`);
  const next = html.indexOf('class="title-seccion"', start + 20);
  const sec = html.slice(start, next < 0 ? undefined : next);
  const groups = new Map();
  for (const m of sec.matchAll(/<div class="G([A-Z]) farmacia-grupo[^"]*">([\s\S]*?)<\/div>/g)) {
    const list = [];
    for (const f of m[2].matchAll(/<strong>([\s\S]*?)<\/strong>([\s\S]*?)(?:<\/?br|<\/p>)/g)) {
      const fname = strip(f[1]).replace(/:$/, '').replace(/^Fcia\.?\s*/i, '');
      const [address = '', phone = ''] = strip(f[2]).split('|').map((x) => x.trim());
      list.push({ name: `Farmacia ${fname}`, address, phone });
    }
    groups.set(m[1], list);
  }
  const months = [];
  for (const t of sec.matchAll(/<table class="farmacia-table"[\s\S]*?<\/table>/g)) {
    const cap = strip(t[0].match(/<caption>([\s\S]*?)<\/caption>/)?.[1] ?? '').split(' ');
    const rows = [...t[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].slice(1);
    const days = [];
    for (const r of rows) {
      [...r[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].forEach((c, col) => {
        const letter = c[2].match(/<p>\s*([A-Z])\s*<\/p>/)?.[1];
        const day = Number(c[2].match(/<sup>\s*(\d+)\s*<\/sup>/)?.[1]);
        if (letter && day) days.push({ day, col, letter });
      });
    }
    months.push({ caption: cap, days });
  }
  if (months.length < 1) throw new Error(`${name}: sin calendario`);
  const m0 = MONTHS.indexOf(norm(months[0].caption[0]));
  const y0 = Number(months[0].caption[1]);
  if (m0 < 0 || !y0) throw new Error(`${name}: mes ilegible «${months[0].caption.join(' ')}»`);
  const seq = [];
  months.forEach((m, i) => {
    const y = y0 + Math.floor((m0 + i) / 12);
    const mo = (m0 + i) % 12;
    for (const d of m.days) {
      // Columna 0 = lunes.
      const wd = (new Date(Date.UTC(y, mo, d.day)).getUTCDay() + 6) % 7;
      if (wd !== d.col) throw new Error(`${name}: el ${d.day} de ${MONTHS[mo]} de ${y} no cae en la columna ${d.col}`);
      seq.push({ date: iso(y, mo, d.day), letter: d.letter });
    }
  });
  return { groups, seq };
}

/** El ciclo (grupo A = turno 1) comprobado contra todos los días; las farmacias de todos los grupos pasan a `allDay`. */
export function oesteCycle({ groups, seq }, name) {
  const letters = [...groups.keys()].sort();
  const n = letters.length;
  if (n < 2 || letters.some((l, i) => l.charCodeAt(0) !== 65 + i)) throw new Error(`${name}: grupos ${letters.join('')}`);
  const turnOf = (l) => l.charCodeAt(0) - 64;
  const ref = seq[0];
  const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  for (const x of seq) {
    const expected = ((((day(x.date) - day(ref.date) + turnOf(ref.letter) - 1) % n) + n) % n) + 1;
    if (turnOf(x.letter) !== expected) throw new Error(`${name}: el ${x.date} es ${x.letter} y el ciclo de ${n} da ${String.fromCharCode(64 + expected)}`);
  }
  if (seq.length < 2 * n) throw new Error(`${name}: ${seq.length} días no alcanzan para comprobar un ciclo de ${n}`);
  const key = (p) => norm(p.name);
  const lists = letters.map((l) => groups.get(l));
  const everywhere = new Set(lists[0].map(key).filter((k) => lists.every((g) => g.some((p) => key(p) === k))));
  return {
    turns: lists.map((g) => g.filter((p) => !everywhere.has(key(p)))),
    allDay: lists[0].filter((p) => everywhere.has(key(p))),
    cycle: { length: n, refDate: ref.date, refTurn: turnOf(ref.letter) },
    from: ref.date,
    days: seq.length,
  };
}

/**
 * Nominatim (el buscador de direcciones de OpenStreetMap, ODbL) cuando Georef no ubica o no responde: búsqueda estructurada por calle y
 * altura dentro del partido; solo vale si da la casa (`place/house`) o un edificio, no la calle entera. Su política pide como mucho una
 * consulta por segundo y un User-Agent propio: van de a una, con caché en `~/.cache/vikarg-nominatim.json`.
 */
const NOMINATIM_CACHE = join(homedir(), '.cache', 'vikarg-nominatim.json');
async function nominatim(address, department, state = 'Buenos Aires', county = `Partido de ${department}`, city = '') {
  let cache = {};
  try {
    cache = JSON.parse(readFileSync(NOMINATIM_CACHE, 'utf8'));
  } catch {
    // Primera vez.
  }
  const key = `${department}|${address}`;
  if (key in cache) return cache[key];
  const m = address.match(/^(.*?)\s+(\d+)/);
  let out = null;
  if (m) {
    const q = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'ar', state, ...(county ? { county } : {}), ...(city ? { city } : {}), street: `${m[2]} ${m[1]}` });
    await new Promise((r) => setTimeout(r, 1100));
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: { 'user-agent': 'VikArg-data-builder/1.0 (contacto.vikarg@gmail.com)' } });
    if (!res.ok) throw new Error(`Nominatim: HTTP ${res.status}`);
    const hit = (await res.json())[0];
    if (hit && (hit.type === 'house' || hit.category === 'building')) out = { lat: Number(hit.lat), lon: Number(hit.lon) };
  }
  cache[key] = out;
  mkdirSync(join(homedir(), '.cache'), { recursive: true });
  writeFileSync(NOMINATIM_CACHE, JSON.stringify(cache));
  return out;
}

let oesteHtml = null;
async function oesteHtmlOf(file) {
  if (file) return readFileSync(file, 'utf8');
  if (!oesteHtml) {
    const res = await fetch(OESTE_PAGE, { headers: { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' } });
    if (!res.ok) throw new Error(`${OESTE_PAGE}: HTTP ${res.status}`);
    oesteHtml = await res.text();
  }
  return oesteHtml;
}

/**
 * Ubica las farmacias de una localidad: Georef; si no ubica o queda lejos, Nominatim (solo si da la casa); por último, la farmacia de
 * OpenStreetMap con el mismo nombre, si hay una sola en la zona. `s` lleva `center`, `radiusKm`, `province`, `locality` (clave de la caché),
 * `georef` (filtro de Georef) y `department`; `nominatimArea` cambia el estado, el partido o departamento y la ciudad de Nominatim (por
 * defecto, Provincia de Buenos Aires y el partido). Devuelve `place(r)`, que arma la farmacia de la app con sus coordenadas, y la cuenta de ubicadas.
 */
async function locator(all, s, label) {
  // Georef a veces no responde (HTTP 522 el 2026-12-10): entonces se ubican solo por OpenStreetMap.
  let geo = new Map();
  try {
    // NO_GEOREF=1 lo saltea (cuando está caído, cada intento tarda un minuto y medio).
    if (!process.env.NO_GEOREF && !s.noGeoref) geo = await geocode(all.map((r) => cleanAddress(r.address)), s);
  } catch (e) {
    console.warn(`${label}: ${e.message}; se ubican por OpenStreetMap`);
  }
  // Un poco más que el radio: la farmacia de un borde puede quedar del otro lado del centro.
  const reach = (s.radiusKm + 2) * 1000;
  const osm = JSON.parse(readFileSync(OSM, 'utf8')).places.filter((o) => o.name && meters(o, s.center) <= reach);
  for (const r of all) {
    const g = geo.get(cleanAddress(r.address));
    if (g && meters(g, s.center) <= reach) continue;
    // «Bº 142 Viv M 329 C 26» (barrio, manzana y casa) no es una calle: Nominatim daría cualquier casa con ese número.
    if (/^(b[º°]|barrio|mza|manzana)\b/i.test(cleanAddress(r.address))) {
      geo.delete(cleanAddress(r.address));
      continue;
    }
    const n = await nominatim(cleanAddress(r.address), s.department, ...(s.nominatimArea ?? []));
    if (n && meters(n, s.center) <= reach) geo.set(cleanAddress(r.address), n);
    else geo.delete(cleanAddress(r.address));
  }
  const stats = { located: 0, byOsm: 0 };
  const place = (r) => {
    const p = { name: r.name, address: r.address };
    if (r.phone) p.phone = r.phone;
    let g = geo.get(cleanAddress(r.address));
    if (!g) {
      // La farmacia de OpenStreetMap con el mismo nombre (todas sus palabras distintivas), si hay una sola en la zona. Los números y los
      // romanos también cuentan: «Quintana IV» no es la «Quintana III» de OSM.
      const words = norm(r.name)
        .split(' ')
        .filter((w) => (w.length > 2 || /^(\d+|[ivx]+)$/.test(w)) && !['farmacia', 'fcia', 'scs', 'sca', 'srl', 'del', 'las', 'los'].includes(w));
      const hits = words.length ? osm.filter((o) => words.every((w) => norm(o.name).split(' ').includes(w))) : [];
      if (hits.length === 1) {
        g = hits[0];
        stats.byOsm++;
      }
    }
    if (g) {
      p.lat = Number(g.lat.toFixed(5));
      p.lon = Number(g.lon.toFixed(5));
      stats.located++;
    }
    return p;
  };
  return { place, stats };
}

async function buildOeste(z, file) {
  const html = await oesteHtmlOf(file);
  const c = oesteCycle(parseOesteSection(html, z.section), z.city);
  const s = { ...z, province: OESTE.province, locality: `dep:${z.department}`, georef: { departamento: z.department } };
  const { place, stats } = await locator([...c.turns.flat(), ...c.allDay], s, z.city);
  const turns = c.turns.map((g) => g.map(place));
  const allDay = c.allDay.map(place);
  const [y, m] = c.from.split('-').map(Number);
  console.log(`${z.city}: ${c.days} días, ${turns.length} grupos; ${turns.flat().length + allDay.length} farmacias, ${stats.located} ubicadas (${stats.byOsm} por OSM), ${allDay.length} de 24 h`);
  return {
    id: z.id,
    city: z.city,
    center: z.center,
    radiusKm: z.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y}`,
    validFrom: c.from,
    validTo: OESTE.validTo,
    changeHour: OESTE.changeHour,
    source: OESTE.source,
    sourceUrl: OESTE.sourceUrl,
    document: OESTE_PAGE,
    inferred: true,
    cycle: c.cycle,
    turns,
    allDay,
  };
}

/**
 * Bahía Blanca: el Colegio (filial Bahía Blanca) publica el calendario día por día en JSON, sin clave (lo usa el widget de su sitio), y
 * la lista de farmacias con dirección, teléfono y coordenadas en la página «farmacias» (datos de Astro embebidos en el HTML); se cruzan
 * por id, sin geocodificar. Son 12 grupos de 5 o 6 farmacias que rotan de a uno por día, de 8:30 a 8:30.
 * Hay días especiales con más farmacias (3 al 5 de diciembre de 2026): si están en el pasado se ignoran; uno futuro corta el armado,
 * porque el ciclo no lo representa. El `robots.txt` del sitio solo cierra /admin/ y /matriculados/; las otras rutas de la API piden clave
 * y no se usan.
 */
const BAHIA = {
  id: 'bahia-blanca',
  city: 'Bahía Blanca',
  center: { lat: -38.7183, lon: -62.2663 },
  radiusKm: 10,
  turnos: 'https://api.colfarmabb.org.ar/api.php?endpoint=public_turnos',
  farmacias: 'https://colfarmabb.org.ar/farmacias',
  source: 'Colegio de Farmacéuticos de la Provincia de Buenos Aires, filial Bahía Blanca',
  sourceUrl: 'https://colfarmabb.org.ar/',
  changeHour: 8.5,
};

const decodeHtml = (h) => h.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Las farmacias de la página (id → nombre, dirección, teléfono y coordenadas). */
export function parseBahiaPharmacies(html) {
  const out = new Map();
  const re = /"id":\[0,"([^"]+)"\],"nombre":\[0,"([^"]*)"\],"direccion":\[0,"([^"]*)"\][^{}]*?"telefono":\[0,"([^"]*)"\][\s\S]*?"coordenadas":\[0,\{"lat":\[0,(-?[\d.]+)\],"lng":\[0,(-?[\d.]+)\]/g;
  for (const m of decodeHtml(html).matchAll(re)) {
    if (out.has(m[1])) continue;
    const p = { name: m[2], address: m[3], lat: Number(Number(m[5]).toFixed(5)), lon: Number(Number(m[6]).toFixed(5)) };
    if (m[4]) p.phone = m[4];
    out.set(m[1], p);
  }
  return out;
}

/**
 * El ciclo de un calendario día por día (`{ fecha, farmaciasIds }[]`): la farmacia de todos los días pasa a 24 h; los grupos, en el orden
 * en que aparecen. Opciones (las usa Tandil): `recent`, cuántas apariciones de cada posición del ciclo cuentan, de las últimas (un grupo
 * que cambió hace meses no debe ganar por las viejas); `minMatch`, la parte de los días que tiene que repetir el del ciclo (con muchos
 * canjes es menor); `exceptions`, en lugar de cortar con los días especiales por venir, los devuelve en `future` para la app.
 */
export function bahiaCycle(turnos, today, { name = 'Bahía Blanca', recent = Infinity, minMatch = 0.9, exceptions = false } = {}) {
  // El JSON trae restos de prueba (2023-10-01 con ids 1 y 2): se queda el tramo más largo de días seguidos con ids de texto.
  const sorted = turnos.filter((t) => t.farmaciasIds.every((id) => typeof id === 'string')).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const dayN = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  let best = [];
  let run = [];
  for (const t of sorted) {
    run = run.length && dayN(t.fecha) - dayN(run.at(-1).fecha) === 1 ? [...run, t] : [t];
    if (run.length > best.length) best = run;
  }
  const days = best;
  const count = new Map();
  for (const d of days) for (const id of new Set(d.farmaciasIds)) count.set(id, (count.get(id) ?? 0) + 1);
  // Una farmacia que está todos los días es de 24 h. Del Ángel SCS está en 9 de los 12 grupos (2026-12-10): no lo es y queda en sus grupos.
  const always = [...count].filter(([, n]) => n === days.length).map(([id]) => id);
  const keyOf = (d) => d.farmaciasIds.filter((id) => !always.includes(id)).sort().join('|');
  // El largo del ciclo: el período más corto con el que coincide la mayoría de los días.
  let length = 0;
  for (let n = 2; n <= 40 && !length; n++) {
    const ok = days.filter((d, i) => i + n >= days.length || keyOf(d) === keyOf(days[i + n])).length;
    if (ok / days.length >= minMatch) length = n;
  }
  if (!length) throw new Error(`${name}: el calendario no forma un ciclo`);
  // Cada grupo es el que más se repite en su posición del ciclo; los días que no coinciden son especiales.
  const groups = Array.from({ length }, (_, k) => {
    const tally = new Map();
    days
      .filter((_, i) => i % length === k)
      .slice(-recent)
      .forEach((d, j) => tally.set(keyOf(d), { n: (tally.get(keyOf(d))?.n ?? 0) + 1, last: j }));
    // Empate: el más reciente (solo con `recent`; si no, el que apareció primero, como siempre).
    return [...tally].sort((a, b) => b[1].n - a[1].n || (recent < Infinity ? b[1].last - a[1].last : 0))[0][0].split('|');
  });
  const specialDays = days.filter((d, i) => keyOf(d) !== groups[i % length].join('|'));
  const special = specialDays.map((d) => d.fecha);
  const future = specialDays.filter((d) => d.fecha >= today).map((d) => ({ fecha: d.fecha, ids: keyOf(d).split('|') }));
  if (future.length && !exceptions) throw new Error(`${name}: días especiales por venir (${future.map((d) => d.fecha).join(', ')}): el ciclo no los representa`);
  return { length, groups, always, refDate: days[0].fecha, to: days.at(-1).fecha, special, future, days: days.length };
}

async function buildBahia(file) {
  // Con archivo: «turnos.json,farmacias.html» ya bajados.
  const [tf, ff] = file ? file.split(',') : [];
  const get = async (url) => {
    const res = await fetch(url, { headers: { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' } });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.text();
  };
  const turnos = JSON.parse(tf ? readFileSync(tf, 'utf8') : await get(BAHIA.turnos)).turnos;
  const pharmacies = parseBahiaPharmacies(ff ? readFileSync(ff, 'utf8') : await get(BAHIA.farmacias));
  // El calendario a veces trae el nombre en lugar del id («Farmacia Cushie»): se pasa a id como lo arma el sitio.
  const slug = (x) => norm(x).replace(/ /g, '-');
  for (const t of turnos) t.farmaciasIds = t.farmaciasIds.map((id) => (typeof id !== 'string' || pharmacies.has(id) ? id : slug(id)));
  const c = bahiaCycle(turnos, new Date().toISOString().slice(0, 10));
  // La que falta en la lista del Colegio se busca en OpenStreetMap por nombre (2026-12-10: «farmacia-12-de-octubre»).
  const osm = JSON.parse(readFileSync(OSM, 'utf8')).places.filter((o) => o.name && meters(o, BAHIA.center) < BAHIA.radiusKm * 1000);
  for (const id of new Set([...c.groups.flat(), ...c.always])) {
    if (pharmacies.has(id)) continue;
    const name = id.replace(/^farmacia-/, '').replace(/-/g, ' ');
    const hit = osm.filter((o) => norm(o.name).replace(/^farmacia /, '') === name);
    if (hit.length !== 1 || !hit[0].address) throw new Error(`Bahía Blanca: «${id}» no está en la lista del Colegio ni en OSM`);
    const o = hit[0];
    pharmacies.set(id, { name: `Farmacia ${o.name.replace(/^farmacia /i, '')}`, address: o.address, lat: o.lat, lon: o.lon, ...(o.phone ? { phone: o.phone } : {}) });
    console.warn(`Bahía Blanca: «${id}» sale de OpenStreetMap (${o.address})`);
  }
  console.log(`Bahía Blanca: ${c.days} días (${c.refDate} a ${c.to}), ciclo de ${c.length}; días especiales ignorados: ${c.special.join(', ') || 'ninguno'}`);
  const [y, m] = c.refDate.split('-').map(Number);
  return {
    id: BAHIA.id,
    city: BAHIA.city,
    center: BAHIA.center,
    radiusKm: BAHIA.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: c.refDate,
    // El calendario publicado llega hasta `to`; el ciclo se sigue calculando unos meses, con el aviso de confirmarlo.
    validTo: '2027-06-30',
    changeHour: BAHIA.changeHour,
    source: BAHIA.source,
    sourceUrl: BAHIA.sourceUrl,
    document: BAHIA.farmacias,
    inferred: true,
    cycle: { length: c.length, refDate: c.refDate, refTurn: 1 },
    turns: c.groups.map((g) => g.map((id) => pharmacies.get(id))),
    allDay: c.always.map((id) => pharmacies.get(id)),
  };
}

/**
 * Tucumán: el Colegio de Farmacéuticos (COFATUC) publica en su sitio las de turno de cualquier día, también de los que vienen: el widget
 * de su página pide `admin-ajax.php?action=fdt_dia&fecha=AAAA-MM-DD` (WordPress; el `robots.txt` del sitio permite admin-ajax.php) y
 * recibe, por localidad, «Turno N» y sus farmacias con dirección y teléfono. Cada localidad rota sus turnos de a uno por día, de 8 a 8
 * («desde las 8:00 hs del día indicado hasta las 08:00 hs del día siguiente»), con ciclos de 22 (San Miguel y alrededores), 15, 10, 8 o 4
 * días. Las localidades chicas no tienen farmacia en todos los turnos: ese día la lista queda vacía.
 *
 * Se piden `TUCUMAN.days` días desde hoy (de a uno, con pausa; caché en `~/.cache/vikarg-cofatuc/`), se deduce el ciclo de cada localidad
 * y se comprueba contra todos los días. Si una localidad tiene pocos días observados y coincide día por día con una que se ve todos los
 * días, toma su ciclo (El Colmenar: con 6 días también cerraría un ciclo de 11, pero sigue el de San Miguel, de 22).
 */
const TUCUMAN = {
  ajax: 'https://cofatuc.org.ar/wordpress/wp-admin/admin-ajax.php',
  page: 'https://cofatuc.org.ar/farmacias-de-turno-2/',
  source: 'Colegio de Farmacéuticos de Tucumán (COFATUC)',
  sourceUrl: 'https://cofatuc.org.ar/',
  province: 'Tucumán',
  changeHour: 8,
  days: 60,
  validTo: '2027-06-30',
  // Centro aproximado de cada localidad y radio en que se ofrece; `department` (Georef) solo donde es seguro.
  zones: [
    { loc: 'San Miguel de Tucumán', id: 'tucuman', department: 'Capital', center: { lat: -26.8303, lon: -65.2038 }, radiusKm: 6 },
    { loc: 'Yerba Buena', id: 'yerba-buena', department: 'Yerba Buena', center: { lat: -26.8166, lon: -65.317 }, radiusKm: 4 },
    { loc: 'Tafí Viejo', id: 'tafi-viejo', department: 'Tafí Viejo', center: { lat: -26.732, lon: -65.261 }, radiusKm: 4 },
    { loc: 'Las Talitas', id: 'las-talitas', department: 'Tafí Viejo', center: { lat: -26.775, lon: -65.21 }, radiusKm: 3 },
    { loc: 'El Colmenar', id: 'el-colmenar', center: { lat: -26.778, lon: -65.195 }, radiusKm: 2.5 },
    { loc: 'Villa Mariano Moreno', id: 'villa-mariano-moreno', center: { lat: -26.79, lon: -65.18 }, radiusKm: 2.5 },
    { loc: 'Villa Carmela', id: 'villa-carmela', center: { lat: -26.768, lon: -65.272 }, radiusKm: 2.5 },
    { loc: 'Banda del Río Salí', id: 'banda-del-rio-sali', department: 'Cruz Alta', center: { lat: -26.84, lon: -65.162 }, radiusKm: 3 },
    { loc: 'Alderetes', id: 'alderetes', department: 'Cruz Alta', center: { lat: -26.819, lon: -65.142 }, radiusKm: 3 },
    { loc: 'Lastenia', id: 'lastenia', department: 'Cruz Alta', center: { lat: -26.86, lon: -65.159 }, radiusKm: 2.5 },
    { loc: 'Los Gutiérrez', id: 'los-gutierrez', department: 'Cruz Alta', center: { lat: -26.806, lon: -65.141 }, radiusKm: 2.5 },
    { loc: 'San Andrés', id: 'san-andres', department: 'Cruz Alta', center: { lat: -26.888, lon: -65.194 }, radiusKm: 2.5 },
    { loc: 'El Manantial', id: 'el-manantial', department: 'Lules', center: { lat: -26.847, lon: -65.28 }, radiusKm: 3 },
    { loc: 'Lules', id: 'lules', department: 'Lules', center: { lat: -26.922, lon: -65.338 }, radiusKm: 4 },
    { loc: 'Famaillá', id: 'famailla', department: 'Famaillá', center: { lat: -27.055, lon: -65.402 }, radiusKm: 4 },
    { loc: 'Bella Vista', id: 'bella-vista-tuc', department: 'Leales', center: { lat: -27.033, lon: -65.307 }, radiusKm: 4 },
    { loc: 'Monteros', id: 'monteros', department: 'Monteros', center: { lat: -27.165, lon: -65.497 }, radiusKm: 4 },
    { loc: 'Simoca', id: 'simoca', department: 'Simoca', center: { lat: -27.263, lon: -65.358 }, radiusKm: 4 },
    { loc: 'Concepción', id: 'concepcion-tuc', department: 'Chicligasta', center: { lat: -27.346, lon: -65.593 }, radiusKm: 4 },
    { loc: 'Aguilares', id: 'aguilares', department: 'Río Chico', center: { lat: -27.433, lon: -65.615 }, radiusKm: 4 },
    { loc: 'Juan Bautista Alberdi', id: 'juan-bautista-alberdi', department: 'Juan Bautista Alberdi', center: { lat: -27.586, lon: -65.617 }, radiusKm: 4 },
    { loc: 'La Cocha', id: 'la-cocha', department: 'La Cocha', center: { lat: -27.77, lon: -65.588 }, radiusKm: 4 },
  ],
};

/** Un día de COFATUC (el HTML de `fdt_dia`) → localidad → { turn, pharmacies }. */
export function parseTucumanDay(html) {
  const out = new Map();
  for (const sec of html.split('<section class="fdt-loc"').slice(1)) {
    const loc = decodeHtml(sec.match(/data-loc="([^"]*)"/)?.[1] ?? '');
    const turn = Number(sec.match(/fdt-loc-turno">\s*Turno\s+(\d+)/)?.[1]);
    if (!loc || !turn) continue;
    const pharmacies = sec
      .split('<article')
      .slice(1)
      .map((a) => {
        const name = decodeHtml(strip(a.match(/fdt-card-name">([\s\S]*?)<\/h4>/)?.[1] ?? '')).replace(/^Farmacia\s+/i, '');
        const address = strip(a.match(/fdt-card-line">[\s\S]*?<span>([\s\S]*?)<\/span>/)?.[1] ?? '');
        const phone = strip(a.match(/href="tel:[^"]*">([\s\S]*?)<\/a>/)?.[1] ?? '');
        return { name: `Farmacia ${title(name)}`, address, ...(phone ? { phone } : {}) };
      })
      .filter((p) => p.address);
    out.set(loc, { turn, pharmacies });
  }
  return out;
}

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const turnAt = (L, ref, refTurn, date) => ((((daysBetween(ref, date) + refTurn - 1) % L) + L) % L) + 1;

/**
 * El ciclo de cada localidad a partir de lo observado: `obs` es localidad → [fecha, turno][] (ordenado). Devuelve localidad → { length,
 * refDate, refTurn } o tira error si una localidad no sigue ningún ciclo de hasta 40 días.
 */
export function tucumanCycles(obs, allDates) {
  const consistent = (list, L) => list.every(([d, t]) => t <= L && turnAt(L, list[0][0], list[0][1], d) === t);
  const smallest = (list) => {
    for (let L = Math.max(...list.map(([, t]) => t)); L <= 40; L++) if (consistent(list, L)) return L;
    return null;
  };
  const out = new Map();
  // Primero las que se ven todos los días: su ciclo es seguro.
  const full = [...obs].filter(([, list]) => list.length === allDates.length);
  for (const [loc, list] of full) {
    const L = smallest(list);
    if (!L || L * 2 > list.length) throw new Error(`Tucumán, ${loc}: sin ciclo claro en ${list.length} días`);
    out.set(loc, { length: L, refDate: list[0][0], refTurn: list[0][1] });
  }
  for (const [loc, list] of obs) {
    if (out.has(loc)) continue;
    const same = [...out.values()].find((c) => list.every(([d, t]) => turnAt(c.length, c.refDate, c.refTurn, d) === t));
    if (same) {
      out.set(loc, { ...same });
      continue;
    }
    const L = smallest(list);
    if (!L) throw new Error(`Tucumán, ${loc}: no sigue ningún ciclo`);
    const [d0, t0] = list[0];
    out.set(loc, { length: L, refDate: allDates[0], refTurn: turnAt(L, d0, t0, allDates[0]) });
    console.warn(`Tucumán, ${loc}: ciclo propio de ${L} días (con ${list.length} días observados)`);
  }
  return out;
}

async function tucumanDay(date) {
  const dir = join(homedir(), '.cache', 'vikarg-cofatuc');
  const file = join(dir, `${date}.json`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // No está en la caché.
  }
  await new Promise((r) => setTimeout(r, 1500));
  const res = await fetch(`${TUCUMAN.ajax}?action=fdt_dia&fecha=${date}`, { headers: { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' } });
  if (!res.ok) throw new Error(`COFATUC ${date}: HTTP ${res.status}`);
  const json = await res.json();
  if (!json.success || json.data?.fecha !== date) throw new Error(`COFATUC ${date}: respuesta inesperada`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(json));
  return json;
}

let tucumanSchemes = null;
/** Todas las localidades juntas (una sola descarga); `from` = AAAA-MM-DD del primer día (por defecto, hoy). */
async function buildTucumanAll(from) {
  const start = from || new Date().toISOString().slice(0, 10);
  const dates = Array.from({ length: TUCUMAN.days }, (_, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  const obs = new Map();
  const lists = new Map(); // localidad → turno → farmacias (por nombre y dirección)
  for (const date of dates) {
    for (const [loc, { turn, pharmacies }] of parseTucumanDay((await tucumanDay(date)).data.html)) {
      if (!obs.has(loc)) obs.set(loc, []);
      obs.get(loc).push([date, turn]);
      if (!lists.has(loc)) lists.set(loc, new Map());
      const byTurn = lists.get(loc);
      if (!byTurn.has(turn)) byTurn.set(turn, new Map());
      const seen = byTurn.get(turn);
      if (seen.size && pharmacies.some((p) => !seen.has(norm(p.name + ' ' + p.address)))) console.warn(`Tucumán, ${loc}, turno ${turn}: cambia la lista el ${date}`);
      for (const p of pharmacies) seen.set(norm(p.name + ' ' + p.address), p);
    }
  }
  const cycles = tucumanCycles(obs, dates);
  const known = new Set(TUCUMAN.zones.map((z) => z.loc));
  for (const loc of obs.keys()) if (!known.has(loc)) console.warn(`Tucumán: localidad nueva «${loc}», sin centro (agregarla a TUCUMAN.zones)`);
  const out = new Map();
  for (const z of TUCUMAN.zones) {
    const c = cycles.get(z.loc);
    if (!c) {
      console.warn(`Tucumán: «${z.loc}» no aparece en ${dates.length} días`);
      continue;
    }
    const byTurn = lists.get(z.loc);
    let turns = Array.from({ length: c.length }, (_, i) => [...(byTurn.get(i + 1)?.values() ?? [])]);
    // La que está en todos los turnos es de 24 horas.
    const key = (p) => norm(p.name + ' ' + p.address);
    const always = c.length > 1 ? turns[0].filter((p) => turns.every((t) => t.some((q) => key(q) === key(p)))) : [];
    const alwaysKeys = new Set(always.map(key));
    turns = turns.map((t) => t.filter((p) => !alwaysKeys.has(key(p))));
    const s = {
      ...z,
      city: z.loc,
      province: TUCUMAN.province,
      locality: `tuc:${z.department ?? z.loc}`,
      georef: z.department ? { departamento: z.department } : {},
      department: z.department ?? '',
      nominatimArea: [TUCUMAN.province, z.department ? `Departamento ${z.department}` : ''],
      // Georef no tiene la numeración de las calles de Tucumán (2026-12-10: 0 resultados en San Miguel): directo a Nominatim.
      noGeoref: true,
    };
    const { place, stats } = await locator([...turns.flat(), ...always], s, z.loc);
    const placed = turns.map((t) => t.map(place));
    const allDay = always.map(place);
    const total = placed.flat().length + allDay.length;
    console.log(`Tucumán, ${z.loc}: ciclo de ${c.length} (${obs.get(z.loc).length} días vistos); ${total} farmacias, ${stats.located} ubicadas (${stats.byOsm} por OSM), ${allDay.length} de 24 h`);
    const [y, m] = dates[0].split('-').map(Number);
    out.set(z.id, {
      id: z.id,
      city: z.loc,
      center: z.center,
      radiusKm: z.radiusKm,
      calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
      validFrom: dates[0],
      validTo: TUCUMAN.validTo,
      changeHour: TUCUMAN.changeHour,
      source: TUCUMAN.source,
      sourceUrl: TUCUMAN.sourceUrl,
      document: TUCUMAN.page,
      inferred: true,
      cycle: c,
      turns: placed,
      allDay,
    });
  }
  return out;
}

async function buildTucuman(id, from) {
  if (!tucumanSchemes) tucumanSchemes = await buildTucumanAll(from);
  return tucumanSchemes.get(id) ?? null;
}

/**
 * Tandil: «FarmaTurno Tandil» (https://farmaciasdeturnotandil.com.ar/, el sitio que enlaza la Municipalidad en su menú «Farmacias de
 * turno») publica en JSON el calendario día por día (`/api/shifts`, junio a diciembre de 2026) y las farmacias con dirección y teléfono
 * (`/api/pharmacies`, sin coordenadas). Son 13 grupos de 3 o 4 farmacias que rotan de a uno por día, de 8:30 a 8:30, pero con canjes
 * frecuentes (feriados, refuerzos: uno cada diez días) y un grupo que cambió en octubre de 2026 (Brasil pasó de un grupo a otro): los
 * grupos salen de las últimas apariciones de cada posición y los días que el calendario se aparta por venir van en `exceptions`.
 * El pie del sitio dice «Todos los derechos reservados»: protege la página, no los datos (decisión del dueño, 2026-12-11); se usan con
 * crédito. `robots.txt`: `Allow: /`. Investigación: docs/investigaciones/farmacias-relevamiento-ba-2026-12-11.md §1.4.
 */
const TANDIL = {
  id: 'tandil',
  city: 'Tandil',
  province: 'Buenos Aires',
  department: 'Tandil',
  center: { lat: -37.3217, lon: -59.1332 },
  radiusKm: 6,
  shifts: 'https://farmaciasdeturnotandil.com.ar/api/shifts',
  pharmacies: 'https://farmaciasdeturnotandil.com.ar/api/pharmacies',
  source: 'FarmaTurno Tandil (sitio enlazado por la Municipalidad de Tandil)',
  sourceUrl: 'https://farmaciasdeturnotandil.com.ar/',
  changeHour: 8.5,
  // Los grupos cambiaron dentro de los 7 meses publicados: el ciclo se sigue calculando menos tiempo que en las otras ciudades.
  validTo: '2027-03-31',
};

const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
async function getText(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** «444 0076» → «0249 444 0076» (el sitio da el número sin la característica de Tandil). */
export const tandilPhone = (t) => (t && t.replace(/\D/g, '').length === 7 ? `0249 ${t.trim()}` : (t ?? '').trim());

async function buildTandil(file) {
  // Con archivo: «shifts.json,pharmacies.json» ya bajados.
  const [sf, pf] = file ? file.split(',') : [];
  const shifts = JSON.parse(sf ? readFileSync(sf, 'utf8') : await getText(TANDIL.shifts));
  const list = JSON.parse(pf ? readFileSync(pf, 'utf8') : await getText(TANDIL.pharmacies));
  const today = new Date().toISOString().slice(0, 10);
  const c = bahiaCycle(
    shifts.map((x) => ({ fecha: x.date, farmaciasIds: x.pharmacyIds })),
    today,
    // 5 apariciones son unos dos meses; con un canje cada diez días, el 70 % de los días repite el del ciclo.
    { name: 'Tandil', recent: 5, minMatch: 0.6, exceptions: true },
  );
  if (c.length !== 13) console.warn(`Tandil: ciclo de ${c.length} días (la investigación dio 13)`);
  const byId = new Map(
    list.map((p) => [p.id, { name: `Farmacia ${title(p.nombre).replace(/\bS\.c\.s\.?/i, 'S.C.S.')}`, address: p.direccion.trim(), ...(p.telefono ? { phone: tandilPhone(p.telefono) } : {}) }]),
  );
  const ids = [...new Set([...c.groups.flat(), ...c.always, ...c.future.flatMap((f) => f.ids)])];
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`Tandil: sin datos de ${missing.join(', ')}`);
  const s = { ...TANDIL, locality: 'dep:Tandil', georef: { departamento: 'Tandil' } };
  const { place, stats } = await locator(ids.map((id) => byId.get(id)), s, 'Tandil');
  const placed = new Map(ids.map((id) => [id, place(byId.get(id))]));
  const turns = [...c.groups, ...c.future.map((f) => f.ids)].map((g) => g.map((id) => placed.get(id)));
  const exceptions = Object.fromEntries(c.future.map((f, i) => [f.fecha, c.length + i + 1]));
  console.log(
    `Tandil: ${c.days} días (${c.refDate} a ${c.to}), ciclo de ${c.length}; ${ids.length} farmacias, ${stats.located} ubicadas (${stats.byOsm} por OSM); ` +
      `días especiales pasados: ${c.special.length - c.future.length}, por venir: ${c.future.map((f) => f.fecha).join(', ') || 'ninguno'}`,
  );
  const [y, m] = c.refDate.split('-').map(Number);
  return {
    id: TANDIL.id,
    city: TANDIL.city,
    center: TANDIL.center,
    radiusKm: TANDIL.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: c.refDate,
    validTo: TANDIL.validTo,
    changeHour: TANDIL.changeHour,
    source: TANDIL.source,
    sourceUrl: TANDIL.sourceUrl,
    document: TANDIL.sourceUrl,
    inferred: true,
    cycle: { length: c.length, refDate: c.refDate, refTurn: 1 },
    ...(c.future.length ? { exceptions } : {}),
    turns,
    allDay: c.always.map((id) => placed.get(id)),
  };
}

/**
 * San Luis (capital): el Colegio de Farmacéuticos de San Luis publica un archivo por localidad y por año (DOCX con texto). Trae la tabla
 * «día × mes» con la letra del grupo (A a O), las «REFERENCIAS» con las 5 farmacias de cada grupo (nombre, dirección y casi siempre
 * teléfono) y dos «turnos permanentes». Los 15 grupos rotan de a uno por día sin cortar (los 365 días de 2026), de 8 a 24 («sin
 * excepción»): el archivo lleva `endHour` 24 y de 0 a 8 la app no muestra ninguna de turno. Las permanentes también cumplen ese horario
 * (el documento no dice que abran las 24 horas): van en cada grupo, no en `allDay`. Sin licencia declarada: se usa con crédito.
 * `robots.txt` permite todo con `Crawl-delay: 60`; es un pedido al año. Investigación: farmacias-relevamiento-provincias-2026-12-11.md §A1.
 * Cada año: cambiar `year` y, si cambia, el enlace del archivo (`file`).
 */
const SAN_LUIS = {
  id: 'san-luis',
  city: 'San Luis',
  province: 'San Luis',
  department: 'Juan Martín de Pueyrredón',
  center: { lat: -33.3017, lon: -66.3378 },
  radiusKm: 6,
  year: 2026,
  file: 'https://www.colfarsl.org.ar/download/farmacia-de-turno-san-luis/?wpdmdl=1361',
  page: 'https://www.colfarsl.org.ar/download/farmacia-de-turno-san-luis/',
  source: 'Colegio de Farmacéuticos de San Luis',
  sourceUrl: 'https://www.colfarsl.org.ar/farmacias-de-turno/',
  changeHour: 8,
  endHour: 24,
};

/** El texto de los párrafos de un trozo de document.xml, unidos con « / ». */
const docxText = (x) =>
  [...x.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
    .map((p) => decodeHtml([...p[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('')))
    .join(' / ');
/** Las tablas de document.xml: tabla → fila → celda (texto). */
const docxTables = (xml) =>
  [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map((t) =>
    [...t[0].matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map((r) => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => docxText(c[0]).trim())),
  );

/** «2664449281», «4429105» (sin característica) o «2657213808 - 2664746692» (el primero). */
const sanLuisPhone = (t) => {
  const first = (t.replace(/\//g, ' ').match(/\d[\d ]{5,}\d/)?.[0] ?? '').replace(/\s+/g, '');
  return first.length === 7 ? `266 ${first}` : first;
};

/**
 * Las farmacias de una celda de «REFERENCIAS». Cada una es «Nombre: dirección-Tel número», separadas por párrafos (« / ») o pegadas
 * («…-Tel 2664457555Puntana: Av España 571»); un párrafo también puede cortar una dirección («(E) Bº / AMPYA-Tel»). Lo único seguro son
 * los dos puntos después del nombre: el nombre empieza al principio, después de « / » o pegado a una cifra.
 */
export function parseSanLuisCell(text) {
  const heads = [...text.matchAll(/(?:^|\s\/\s|(?<=\d))([A-ZÁÉÍÓÚÑ][^:/]*?):/gu)];
  return heads
    .map((h, i) => {
      const body = text.slice(h.index + h[0].length, heads[i + 1]?.index ?? text.length).replace(/\s+\/\s*/g, ' ').replace(/\s+/g, ' ').trim();
      const [address, tel = ''] = body.split(/-\s*Tel\b/i);
      const phone = sanLuisPhone(tel);
      return { name: `Farmacia ${h[1].trim()}`, address: address.replace(/[\s-]+$/, '').trim(), ...(phone ? { phone } : {}) };
    })
    .filter((p) => p.address);
}

/** El documento: turno (1 = A) de cada fecha, las farmacias de cada grupo y las permanentes. */
export function parseSanLuisDocx(xml, year) {
  const tables = docxTables(xml);
  const cal = tables.find((t) => /^DIA$/i.test(t[0]?.[0] ?? '') && t[0].length === 13);
  const refs = tables.find((t) => t.length && t.every((r) => r.length % 2 === 0) && /^[A-O]\b/.test(t[0][0]));
  if (!cal || !refs) throw new Error('San Luis: no están las tablas del calendario y de las referencias');
  const days = new Map();
  for (const row of cal.slice(1)) {
    const day = Number(row[0]);
    row.slice(1).forEach((letter, m) => {
      if (/^[A-Z]$/.test(letter)) days.set(iso(year, m, day), letter.charCodeAt(0) - 64);
    });
  }
  const groups = new Map();
  for (const row of refs)
    for (let i = 0; i < row.length; i += 2) {
      const letter = row[i].replace(/[^A-Z]/g, '');
      if (letter.length === 1) groups.set(letter.charCodeAt(0) - 64, parseSanLuisCell(row[i + 1]));
    }
  // «FCIA LOS ALAMOS: PRINGLES Nº 911 - TE: 2664446695 - 2664402406».
  const permanent = [];
  const body = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, '');
  for (const m of docxText(body).matchAll(/FCIA\s+([^:/]+?):\s*([^/]+?)\s*-\s*TE:\s*([\d\s-]+)/gi))
    permanent.push({ name: `Farmacia ${title(m[1].trim())}`, address: title(m[2].replace(/N[º°]\s*/g, '').trim()), phone: sanLuisPhone(m[3]) });
  return { days, groups, permanent };
}

async function buildSanLuis(file) {
  let path = file;
  if (!path) {
    const res = await fetch(SAN_LUIS.file, { headers: UA });
    if (!res.ok) throw new Error(`${SAN_LUIS.file}: HTTP ${res.status}`);
    path = join(mkdtempSync(join(tmpdir(), 'duty-')), 'san-luis.docx');
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const xml = execFileSync('unzip', ['-p', path, 'word/document.xml'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const { days, groups, permanent } = parseSanLuisDocx(xml, SAN_LUIS.year);
  const daysInYear = dayOfYear(SAN_LUIS.year, 11, 31) + 1;
  const n = Math.max(...groups.keys());
  if (days.size !== daysInYear) throw new Error(`San Luis: ${days.size} días de ${daysInYear}`);
  if (n !== 15 || groups.size !== 15 || [...groups.values()].some((g) => g.length < 4)) throw new Error(`San Luis: ${groups.size} grupos, alguno con menos de 4 farmacias`);
  if (permanent.length < 1) throw new Error('San Luis: no están los turnos permanentes');
  const cycle = cycleOf(days, SAN_LUIS.year, n);
  const s = {
    ...SAN_LUIS,
    locality: 'sl:San Luis',
    georef: { departamento: SAN_LUIS.department },
    nominatimArea: [SAN_LUIS.province, '', 'San Luis'],
  };
  const all = [...[...groups.values()].flat(), ...permanent];
  const { place, stats } = await locator(all, s, 'San Luis');
  const perm = permanent.map(place);
  const turns = Array.from({ length: n }, (_, i) => [...groups.get(i + 1).map(place), ...perm]);
  console.log(`San Luis: ${days.size} días, ${n} grupos, ciclo ${cycle ? 'sí' : 'NO'}; ${all.length} farmacias, ${stats.located} ubicadas (${stats.byOsm} por OSM), ${perm.length} permanentes`);
  return {
    id: SAN_LUIS.id,
    city: SAN_LUIS.city,
    center: SAN_LUIS.center,
    radiusKm: SAN_LUIS.radiusKm,
    calendar: String(SAN_LUIS.year),
    validFrom: iso(SAN_LUIS.year, 0, 1),
    validTo: iso(SAN_LUIS.year, 11, 31),
    changeHour: SAN_LUIS.changeHour,
    endHour: SAN_LUIS.endHour,
    source: SAN_LUIS.source,
    sourceUrl: SAN_LUIS.sourceUrl,
    document: SAN_LUIS.page,
    ...(cycle ? { cycle } : { days: Object.fromEntries(days) }),
    turns,
    allDay: [],
  };
}

/**
 * San Fernando (Provincia de Buenos Aires: San Fernando, Victoria y Virreyes): el Colegio de Farmacéuticos de San Fernando publica el
 * turnero del mes en su sitio (HTML: una fila con dos fechas, «Martes 1:» o «Viernes 01/01/2027:», y otra con las farmacias de cada una,
 * «Melesi: 9 de Julio 1493 San Fdo.», una por renglón). Una o dos farmacias por día, de 8:30 a 8:30, en 17 grupos que rotan sin cortar
 * (diciembre de 2026 y los primeros días de enero). El ciclo se deduce del mes publicado y se comprueba contra todos los días. Sin teléfono
 * ni coordenadas; sin licencia declarada: se usa con crédito. Investigación: farmacias-relevamiento-ba-2026-12-11.md §1.1.
 */
const SAN_FERNANDO = {
  id: 'san-fernando',
  city: 'San Fernando',
  province: 'Buenos Aires',
  department: 'San Fernando',
  center: { lat: -34.455, lon: -58.565 },
  radiusKm: 5,
  page: 'https://colfarmasanfdo.org.ar/turnero.html',
  source: 'Colegio de Farmacéuticos de San Fernando',
  sourceUrl: 'https://colfarmasanfdo.org.ar/',
  changeHour: 8.5,
  validTo: '2027-06-30',
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const SF_TOWNS = [
  [/\s+(San Fdo|S\.\s*F)\.?$/i, ''],
  [/\s+Vict\.?$/i, ', Victoria'],
  [/\s+Virr\.?$/i, ', Virreyes'],
];

/** Los días del turnero (fecha y farmacias), comprobando que cada fecha caiga en el día de la semana que dice. */
export function parseSanFernando(html) {
  const y0 = Number(html.match(/data-turnero-cal-year="(\d{4})"/)?.[1]);
  const m0 = Number(html.match(/data-turnero-cal-month="(\d{1,2})"/)?.[1]);
  if (!y0 || !m0) throw new Error('San Fernando: sin mes del turnero');
  const rows = [...html.matchAll(/<tr( class="fecha")?>([\s\S]*?)<\/tr>/g)];
  const out = [];
  rows.forEach((r, i) => {
    if (!r[1]) return;
    const cells = (x) => [...x.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const dates = cells(r[2]).map((c) => strip(c));
    const lists = cells(rows[i + 1]?.[2] ?? '');
    dates.forEach((label, j) => {
      const full = label.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      const d = full ? Number(full[1]) : Number(label.match(/(\d{1,2})\s*:/)?.[1]);
      const mo = full ? Number(full[2]) - 1 : m0 - 1;
      const y = full ? Number(full[3]) : y0;
      if (!d) throw new Error(`San Fernando: fecha ilegible «${label}»`);
      const wd = WEEKDAYS[new Date(Date.UTC(y, mo, d)).getUTCDay()];
      if (!norm(label).startsWith(wd)) throw new Error(`San Fernando: el ${d}/${mo + 1}/${y} no es ${label}`);
      const list = (lists[j] ?? '')
        .split(/<br\s*\/?>/i)
        .map((l) => strip(l))
        .filter(Boolean)
        .map((l) => {
          const m = l.match(/^([^:]+):\s*(.+)$/);
          if (!m) throw new Error(`San Fernando: renglón ilegible «${l}»`);
          let address = m[2].trim();
          for (const [re, to] of SF_TOWNS) address = address.replace(re, to);
          return { name: `Farmacia ${m[1].trim()}`, address: address.replace(/^Av\.\s*/i, 'Av. ') };
        });
      if (!list.length) throw new Error(`San Fernando: el ${d}/${mo + 1} no tiene farmacias`);
      out.push({ date: iso(y, mo, d), list });
    });
  });
  return out;
}

/** El ciclo más corto con el que cada día repite las farmacias del día que está un ciclo antes (al menos dos vueltas). */
export function sanFernandoCycle(seq, name = 'San Fernando') {
  // Con la dirección: Rawson tiene dos «Farmacias Patagónicas».
  const key = (d) => d.list.map((p) => norm(`${p.name} ${p.address}`)).sort().join('|');
  seq.forEach((d, i) => {
    if (i && daysBetween(seq[i - 1].date, d.date) !== 1) throw new Error(`${name}: falta un día antes del ${d.date}`);
  });
  for (let L = 2; 2 * L <= seq.length; L++)
    if (seq.every((d, i) => i + L >= seq.length || key(d) === key(seq[i + L])))
      return { groups: seq.slice(0, L).map((d) => d.list), cycle: { length: L, refDate: seq[0].date, refTurn: 1 } };
  throw new Error(`${name}: ${seq.length} días que no forman un ciclo`);
}

async function buildSanFernando(file) {
  const html = file ? readFileSync(file, 'utf8') : await getText(SAN_FERNANDO.page);
  const seq = parseSanFernando(html);
  const { groups, cycle } = sanFernandoCycle(seq);
  if (cycle.length !== 17) console.warn(`San Fernando: ciclo de ${cycle.length} días (la investigación dio 17)`);
  const s = { ...SAN_FERNANDO, locality: 'dep:San Fernando', georef: { departamento: SAN_FERNANDO.department } };
  // Georef y Nominatim buscan sin la localidad («, Victoria»).
  const lookup = (p) => ({ ...p, address: p.address.replace(/,.*$/, '') });
  const uniq = [...new Map(groups.flat().map((p) => [norm(p.name + ' ' + p.address), p])).values()];
  const { place, stats } = await locator(uniq.map(lookup), s, 'San Fernando');
  const turns = groups.map((g) => g.map((p) => ({ ...place(lookup(p)), address: p.address })));
  const [y, m] = cycle.refDate.split('-').map(Number);
  console.log(`San Fernando: ${seq.length} días (${seq[0].date} a ${seq.at(-1).date}), ciclo de ${cycle.length}; ${uniq.length} farmacias, ${stats.located} ubicadas (${stats.byOsm} por OSM)`);
  return {
    id: SAN_FERNANDO.id,
    city: SAN_FERNANDO.city,
    center: SAN_FERNANDO.center,
    radiusKm: SAN_FERNANDO.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y}`,
    validFrom: cycle.refDate,
    validTo: SAN_FERNANDO.validTo,
    changeHour: SAN_FERNANDO.changeHour,
    source: SAN_FERNANDO.source,
    sourceUrl: SAN_FERNANDO.sourceUrl,
    document: SAN_FERNANDO.page,
    inferred: true,
    cycle,
    turns,
    allDay: [],
  };
}

/**
 * Chubut: el Colegio Profesional de Farmacéuticos de la Provincia del Chubut publica un XLS por ciudad y por mes
 * (https://farmaceuticoschubut.com.ar/farmacias-de-turno/), una fila por día: día de la semana, número del día y la farmacia con la
 * dirección en el mismo texto. Rawson y Playa Unión (una sola planilla) rotan 8 farmacias de a una por día (Patagónicas de Rawson, dos
 * días seguidos); Rada Tilly (hoja aparte del archivo de Comodoro), 6, de 9 a 9. Se comprobó con noviembre y diciembre de 2026: el
 * ciclo se cumple todos los días y sigue al pasar de mes, así que se calcula sin conexión (`inferred`, como San Fernando). La planilla
 * de Rawson no dice el horario: se toma el de 9 a 9 del resto del Colegio, y la app pide confirmar por teléfono. El pie del sitio dice
 * «Todos los derechos reservados»: protege la página, no los datos (decisión del dueño, 2026-12-11); se usan con crédito. `robots.txt`
 * deja abierto `uploads`. Investigación: farmacias-relevamiento-provincias-2026-12-11.md §A2. Lee el XLS con LibreOffice (`soffice`).
 * Para renovarlo, cambiar `files` por los dos últimos meses (los nombres de archivo cambian cada mes: tomarlos de la página).
 */
const CHUBUT = {
  province: 'Chubut',
  source: 'Colegio Profesional de Farmacéuticos de la Provincia del Chubut',
  sourceUrl: 'https://farmaceuticoschubut.com.ar/farmacias-de-turno/',
  changeHour: 9,
  validTo: '2027-06-30',
  zones: [
    {
      id: 'rawson',
      city: 'Rawson y Playa Unión',
      center: { lat: -43.31, lon: -65.076 },
      radiusKm: 5,
      sheet: 'Hoja1',
      files: [
        { month: '2026-11', url: 'https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/2026-11-1.xls' },
        { month: '2026-12', url: 'https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/2026-12.xls' },
      ],
      // Localidades censales de Georef: el departamento Rawson incluye Trelew, con calles del mismo nombre.
      towns: [
        { name: 'Rawson', re: /^Rawson\b/i, localidad: '26077030' },
        { name: 'Playa Unión', re: /^Playa Uni[oó]n\b/i, localidad: '26077020' },
      ],
      // La planilla no separa el nombre de la dirección: los nombres van acá (uno nuevo hace fallar el armado, y se suma).
      names: [
        [/^SOCIAL 20\b/i, 'Farmacia Social 20'],
        [/^SOCIAL 32\b/i, 'Farmacia Social 32'],
        [/^SAN MARTIN\b/i, 'Farmacia San Martín'],
        [/^FADA\b/i, 'Farmacia Fada'],
        [/^PATAGONICAS\b/i, 'Farmacias Patagónicas'],
        [/^DE LA BAHIA\b/i, 'Farmacia De la Bahía'],
      ],
      length: 8,
    },
    {
      id: 'rada-tilly',
      city: 'Rada Tilly',
      center: { lat: -45.9239, lon: -67.5574 },
      radiusKm: 3,
      sheet: 'RADA TILLY',
      files: [
        { month: '2026-11', url: 'https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/10/TURNOS-NOVIEMBRE-2026.xls' },
        { month: '2026-12', url: 'https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/TURNOS-DICIEMBRE-2026.xls' },
      ],
      towns: [{ name: 'Rada Tilly', re: /^$/, localidad: '26021050' }],
      length: 6,
    },
  ],
};

/** Los renglones de un CSV de LibreOffice (separado por comas, texto entre comillas si hace falta). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\n') row.push(cell), rows.push(row), (row = []), (cell = '');
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

/** Las hojas de un XLS como renglones (`{ hoja: filas }`), con LibreOffice. */
function xlsSheets(path) {
  const dir = mkdtempSync(join(tmpdir(), 'duty-xls-'));
  // 44 = coma, 34 = comillas, 76 = UTF-8; el último -1 exporta todas las hojas (una por archivo, «<nombre>-<hoja>.csv»).
  execFileSync('soffice', ['--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1', '--outdir', dir, path], { stdio: 'ignore' });
  const base = path.replace(/^.*\//, '').replace(/\.xlsx?$/i, '');
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.startsWith(`${base}-`) && f.endsWith('.csv'))
      .map((f) => [f.slice(base.length + 1, -4).trim(), parseCsv(readFileSync(join(dir, f), 'utf8'))]),
  );
}

const WEEKDAYS_UP = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];

/**
 * Los días de una planilla del mes («MARTES,1,SOCIAL 20 Murga 344»): fecha y texto de la farmacia. Comprueba que el título sea de ese
 * mes, que cada número caiga en el día de la semana que dice y que estén todos los días del mes.
 */
export function chubutDays(rows, month) {
  const [y, m] = month.split('-').map(Number);
  const titleRow = rows.slice(0, 3).map((r) => r.join(' ')).join(' ');
  if (!norm(titleRow).includes(MONTHS[m - 1])) throw new Error(`Chubut: la planilla no es de ${MONTHS[m - 1]} («${titleRow.trim()}»)`);
  const out = [];
  for (const r of rows) {
    const wd = norm(r[0] ?? '').toUpperCase();
    const d = Number(r[1]);
    if (!WEEKDAYS_UP.includes(wd) || !d) continue;
    const date = iso(y, m - 1, d);
    if (WEEKDAYS_UP[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] !== wd) throw new Error(`Chubut: el ${date} no es ${r[0]}`);
    const text = r.slice(2).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) throw new Error(`Chubut: el ${date} no tiene farmacia`);
    out.push({ date, text });
  }
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (out.length !== days) throw new Error(`Chubut: ${out.length} días de ${days} en ${month}`);
  return out;
}

/** «4452425» → «0297 445 2425»; «154269303» → «0297 15 426 9303»; «2974117061», igual. */
const radaPhone = (t) => {
  const n = t.replace(/\D/g, '');
  if (n.length === 7) return `0297 ${n.slice(0, 3)} ${n.slice(3)}`;
  if (n.length === 9 && n.startsWith('15')) return `0297 15 ${n.slice(2, 5)} ${n.slice(5)}`;
  return n;
};

/**
 * La farmacia de un renglón. Rada Tilly: «FARMACIA CRISTAL RADA- COLTRALMIRANTE GUERRICO N° 132- 2974117061» (nombre, dirección y
 * teléfono separados por guiones). Rawson: «FADA Playa Union J Hernandez 507» (nombre de `z.names`, la localidad y la dirección; si no
 * hay dirección, la localidad sola). Devuelve también la localidad, para ubicarla con la de Georef que corresponde.
 */
export function chubutPharmacy(text, z) {
  if (!z.names) {
    const [name, address, phone = ''] = text.split(/\s*-\s+|\s+-\s*/);
    if (!address) throw new Error(`${z.city}: renglón ilegible «${text}»`);
    const a = title(address.replace(/N[º°]\s*/g, '').replace(/^COLTRALMIRANTE\b/i, 'Contralmirante')).replace(/\bAv\s+Aca\b/, 'Av. ACA').replace(/^Av\s/, 'Av. ');
    const p = radaPhone(phone);
    return { town: z.towns[0], name: title(name.replace(/^FARMACIA\s+/i, 'Farmacia ')).replace(/\bXii\b/, 'XII'), address: a, ...(p ? { phone: p } : {}) };
  }
  const hit = z.names.find(([re]) => re.test(text));
  if (!hit) throw new Error(`${z.city}: farmacia nueva «${text}» (sumarla a names)`);
  let rest = text.replace(hit[0], '').trim();
  const town = z.towns.find((t) => t.re.test(rest)) ?? z.towns[0];
  rest = rest.replace(town.re, '').trim();
  const address = rest
    .replace(/^Avda\.?\s+/i, 'Av. ')
    .replace(/^J\s+Hernandez\b/i, 'José Hernández')
    .replace(/\s+/g, ' ');
  return { town, name: hit[1], address: address ? (town === z.towns[0] ? address : `${address}, ${town.name}`) : town.name };
}

async function buildChubut(z, file) {
  // Con archivo: «nov.xls,dic.xls» ya bajados, en el orden de `files`.
  const paths = file ? file.split(',') : [];
  const days = [];
  for (const [i, f] of z.files.entries()) {
    let path = paths[i];
    if (!path) {
      const res = await fetch(f.url, { headers: UA });
      if (!res.ok) throw new Error(`${f.url}: HTTP ${res.status}`);
      path = join(mkdtempSync(join(tmpdir(), 'duty-')), f.url.replace(/^.*\//, ''));
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    }
    const sheets = xlsSheets(path);
    const rows = sheets[z.sheet];
    if (!rows) throw new Error(`${z.city}: ${path} sin la hoja «${z.sheet}» (tiene ${Object.keys(sheets).join(', ') || 'ninguna'})`);
    days.push(...chubutDays(rows, f.month));
  }
  const seq = days.map((d) => ({ date: d.date, list: [chubutPharmacy(d.text, z)] }));
  const { groups, cycle } = sanFernandoCycle(seq, z.city);
  if (cycle.length !== z.length) throw new Error(`${z.city}: ciclo de ${cycle.length} días (se comprobó ${z.length})`);
  // Cada farmacia, ubicada con la localidad censal de su pueblo.
  const places = new Map();
  let located = 0;
  for (const town of z.towns) {
    const mine = [...new Map(groups.flat().filter((p) => p.town === town).map((p) => [p.address, p])).values()];
    if (!mine.length) continue;
    const s = {
      ...z,
      province: CHUBUT.province,
      department: town.name,
      locality: town.localidad,
      georef: { localidad_censal: town.localidad },
      nominatimArea: [CHUBUT.province, '', town.name],
    };
    // Georef y Nominatim, sin la localidad del final («, Playa Unión»).
    const lookup = (p) => ({ name: p.name, address: p.address.replace(/,.*$/, ''), ...(p.phone ? { phone: p.phone } : {}) });
    const { place, stats } = await locator(mine.map(lookup), s, z.city);
    for (const p of mine) places.set(p.address, { ...place(lookup(p)), address: p.address });
    located += stats.located;
  }
  const turns = groups.map((g) => g.map((p) => places.get(p.address)));
  const [y, m] = cycle.refDate.split('-').map(Number);
  console.log(`${z.city}: ${seq.length} días (${seq[0].date} a ${seq.at(-1).date}), ciclo de ${cycle.length}; ${places.size} farmacias, ${located} ubicadas`);
  return {
    id: z.id,
    city: z.city,
    center: z.center,
    radiusKm: z.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: cycle.refDate,
    validTo: CHUBUT.validTo,
    changeHour: CHUBUT.changeHour,
    source: CHUBUT.source,
    sourceUrl: CHUBUT.sourceUrl,
    document: CHUBUT.sourceUrl,
    inferred: true,
    cycle,
    turns,
    allDay: [],
  };
}

/**
 * La Plata: el Colegio de Farmacéuticos de La Plata publica cada mes un PDF con texto que se pisa (`lp.pdf`): dos mitades de 16 días
 * (1 a 16 y 17 a 31, más el 1.º del mes siguiente), cada día con una letra de grupo (A a P) y 4 columnas (zonas) de 4 a 6 farmacias, de
 * 8:30 a 8:30. **Solo trae la esquina** («7 Y 86», «44 E/ 201 Y 202», «DG.73 Y 34»): ni nombre, ni teléfono, ni coordenadas.
 * - El ciclo es de 16 días, pero entre una vuelta y la siguiente cambian 2 o 3 farmacias por grupo: los grupos salen de la segunda mitad
 *   (la vuelta más nueva) y los días de la primera que todavía no pasaron y difieren van en `exceptions`.
 * - Las esquinas se ubican con las calles de OpenStreetMap (extracto local de Argentina, `OSM_PBF`; hace falta `osmium`): el cruce de las
 *   dos calles, o el medio de la cuadra para «E/». Georef no ubica esquinas. Se descartan las calles de Berisso, Ensenada, Berazategui y
 *   Florencio Varela, que también tienen calles numeradas.
 * - Nombre, teléfono y ubicación exacta salen de la lista del día del Colegio (`/turnos-la-plata/`, que el servidor guarda a diario) cuando
 *   la esquina coincide; sin eso, la farmacia figura como «Farmacia» con la esquina.
 * Sin licencia declarada: se usa con crédito. `robots.txt` solo cierra /wp-admin/. Investigación: farmacias-relevamiento-ba-2026-12-11.md §1.2.
 */
const LA_PLATA = {
  id: 'la-plata',
  city: 'La Plata',
  center: { lat: -34.9214, lon: -57.9545 },
  radiusKm: 14,
  pdf: 'https://www.colfarmalp.org.ar/wp-content/uploads/turnos/lp.pdf',
  today: 'https://www.colfarmalp.org.ar/turnos-la-plata/',
  source: 'Colegio de Farmacéuticos de La Plata',
  sourceUrl: 'https://www.colfarmalp.org.ar/turnos-la-plata/',
  changeHour: 8.5,
  bbox: [-58.25, -35.1, -57.85, -34.82],
  exclude: ['Partido de Berisso', 'Partido de Ensenada', 'Partido de Berazategui', 'Partido de Florencio Varela'],
  validTo: '2027-06-30',
};
const OSM_PBF = process.env.OSM_PBF ?? join(homedir(), 'vikarg-trails-work', 'argentina-latest.osm.pbf');

const WEEKDAY_RE = /^(lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\.?$/i;

/**
 * Las palabras del PDF (`pdftotext -bbox`) → fecha y esquinas de cada día. Cada mitad de la hoja tiene 16 bloques que empiezan con el día
 * de la semana; en la columna de la izquierda de cada mitad van el día de la semana, la letra y el número del día; el resto son las
 * esquinas, una por renglón dentro de cada columna. `year` y `month` (1-12) son los del título.
 */
export function parseLaPlataPdf(words, year, month) {
  const halves = [
    { label: [0, 30], cols: [30, 95, 158, 229, 300] },
    { label: [300, 326], cols: [326, 389, 452, 523, 600] },
  ];
  const out = [];
  for (const h of halves) {
    const inLabel = (w) => w.x >= h.label[0] && w.x < h.label[1];
    const starts = words.filter((w) => inLabel(w) && WEEKDAY_RE.test(w.t)).map((w) => w.y).sort((a, b) => a - b);
    if (starts.length !== 16) throw new Error(`La Plata: ${starts.length} días en una mitad (se esperan 16)`);
    const blockOf = (y) => {
      let b = -1;
      starts.forEach((s, i) => (y >= s - 1.5 ? (b = i) : null));
      return b;
    };
    const blocks = starts.map(() => ({ day: 0, lines: new Map() }));
    for (const w of words) {
      if (w.x < h.label[0] || w.x >= h.cols.at(-1)) continue;
      const b = blockOf(w.y);
      if (b < 0) continue;
      if (inLabel(w)) {
        if (/^\d{2}$/.test(w.t)) blocks[b].day = Number(w.t);
        continue;
      }
      const col = h.cols.findIndex((c, i) => w.x >= c && w.x < h.cols[i + 1]);
      const key = `${col}|${Math.round(w.y)}`;
      // Renglones a 1 punto de distancia son el mismo.
      const near = [...blocks[b].lines.keys()].find((k) => k.split('|')[0] === String(col) && Math.abs(Number(k.split('|')[1]) - w.y) <= 1.5);
      const k = near ?? key;
      blocks[b].lines.set(k, [...(blocks[b].lines.get(k) ?? []), w]);
    }
    let m = month;
    let y = year;
    let prev = 0;
    for (const b of blocks) {
      if (!b.day) throw new Error('La Plata: un bloque sin número de día');
      // La segunda mitad termina con el 1.º del mes siguiente.
      if (b.day < prev) (m = m === 12 ? 1 : m + 1), (y = m === 1 ? y + 1 : y);
      prev = b.day;
      const corners = [...b.lines.values()]
        .map((ws) => ws.sort((a, c) => a.x - c.x).map((w) => w.t).join(' ').trim())
        .filter((t) => t && t !== '.');
      out.push({ date: iso(y, m - 1, b.day), corners });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Una calle de La Plata: «7», «520bis», «dg73». */
const lpStreet = (t) => {
  const m = t.match(/^(DG\.?\s*)?(\d+)\s*(BIS)?$/i);
  return m ? `${m[1] ? 'dg' : ''}${m[2]}${m[3] ? 'bis' : ''}` : null;
};
const STREET_TOKEN = String.raw`(?:DG\.?\s*)?\d+(?:\s*BIS\b)?`;

/**
 * La esquina de un texto del PDF o de la lista del día: `{ on, from, to }` para «A E/ B Y C» (entre B y C, por A) o `{ on, at }` para
 * «A Y B» o «A ESQ B». Un paréntesis con otra esquina («DG.73 Y 34(29 Y 34)», «DG.73 (3 Y 64)») va como alternativa (`alt`). null si no es
 * una esquina («En Chango Mas»).
 */
export function lpCorner(text) {
  // «21 nro 509 e/ 42 y 43», «50 Nro 1051 Esq. 16»: el número de la puerta no sirve para la esquina.
  const t = text.replace(/\bnro\.?\s*\d+/gi, ' ').replace(/\s+/g, ' ').trim();
  const paren = t.match(/\(([^)]*)\)/)?.[1];
  const main = t.replace(/\([^)]*\)/g, ' ').trim();
  const parse = (s) => {
    const between = s.match(new RegExp(`^(${STREET_TOKEN})\\s*E\\/\\s*(${STREET_TOKEN})\\s*Y\\s*(${STREET_TOKEN})`, 'i'));
    if (between) {
      const [on, from, to] = between.slice(1).map(lpStreet);
      return on && from && to ? { on, from, to } : null;
    }
    const corner = s.match(new RegExp(`^(${STREET_TOKEN})\\s*(?:Y|ESQ\\.?)\\s*(${STREET_TOKEN})`, 'i'));
    if (corner) {
      const [on, at] = corner.slice(1).map(lpStreet);
      return on && at ? { on, at } : null;
    }
    return null;
  };
  const c = parse(main) ?? (paren ? parse(paren) : null);
  if (!c) return null;
  const alt = paren && parse(main) ? parse(paren) : null;
  return alt ? { ...c, alt } : c;
}
/** Clave para cruzar la esquina del PDF con la de la lista del día. */
const lpKey = (c) => (c ? (c.at ? [c.on, c.at].sort().join('+') : `${c.on}:${[c.from, c.to].sort().join('-')}`) : '');

/** «Calle 7», «Avenida 7», «Calle 520 Bis», «Diagonal 73» → la calle de La Plata; null si no es numerada. */
const osmStreet = (name) => {
  const m = name.match(/^(Calle|Avenida|Diagonal)\s+(\d+)(\s+Bis)?$/i);
  return m ? `${/^diagonal/i.test(m[1]) ? 'dg' : ''}${m[2]}${m[3] ? 'bis' : ''}` : null;
};

function inPolygon(pt, rings) {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

/**
 * Los puntos de cada calle numerada (`calle → [[lon, lat], …]`) y los cruces (`"a+b" → [[lon, lat], …]`), de OSM. Se guarda en
 * `~/.cache/vikarg-laplata-streets.json` (rehacerlo: borrar el archivo).
 */
function laPlataStreets() {
  const cache = join(homedir(), '.cache', 'vikarg-laplata-streets.json');
  try {
    return JSON.parse(readFileSync(cache, 'utf8'));
  } catch {
    // Se arma.
  }
  const dir = mkdtempSync(join(tmpdir(), 'duty-osm-'));
  const box = join(dir, 'box.pbf');
  const [w, s, e, n] = LA_PLATA.bbox;
  execFileSync('osmium', ['extract', '-b', `${w - 0.3},${s - 0.3},${e + 0.3},${n + 0.3}`, '-s', 'smart', OSM_PBF, '-o', box], { stdio: 'ignore' });
  const read = (filter, geom) => {
    const pbf = join(dir, `${geom}.pbf`);
    const seq = join(dir, `${geom}.geojsonseq`);
    execFileSync('osmium', ['tags-filter', box, filter, '-o', pbf], { stdio: 'ignore' });
    execFileSync('osmium', ['export', pbf, '-f', 'geojsonseq', `--geometry-types=${geom}`, '-o', seq], { stdio: 'ignore' });
    return readFileSync(seq, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l.replace(/^\x1e/, '')));
  };
  const excluded = read('r/boundary=administrative', 'polygon')
    .filter((f) => LA_PLATA.exclude.includes(f.properties.name))
    .map((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates));
  if (excluded.length !== LA_PLATA.exclude.length) throw new Error(`La Plata: ${excluded.length} partidos para descartar de ${LA_PLATA.exclude.length}`);
  const streets = {};
  const byPoint = new Map();
  for (const f of read('w/highway', 'linestring')) {
    const st = f.properties.name && osmStreet(f.properties.name);
    if (!st) continue;
    const pts = f.geometry.coordinates;
    const mid = pts[Math.floor(pts.length / 2)];
    if (mid[0] < w || mid[0] > e || mid[1] < s || mid[1] > n) continue;
    if (excluded.some((mp) => mp.some((rings) => inPolygon(mid, rings)))) continue;
    (streets[st] ??= []).push(...pts);
    for (const p of pts) {
      const k = `${p[0]},${p[1]}`;
      byPoint.set(k, (byPoint.get(k) ?? new Set()).add(st));
    }
  }
  const crossings = {};
  for (const [k, set] of byPoint) {
    if (set.size < 2) continue;
    const p = k.split(',').map(Number);
    const list = [...set];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) (crossings[[list[i], list[j]].sort().join('+')] ??= []).push(p);
  }
  const out = { streets: Object.keys(streets).length, crossings };
  mkdirSync(join(homedir(), '.cache'), { recursive: true });
  writeFileSync(cache, JSON.stringify(out));
  return out;
}

/**
 * El punto de un cruce. Las avenidas con dos manos dan varios puntos juntos: se promedian. Si hay puntos a más de 400 m entre sí, la misma
 * esquina existe en dos lugares (numeraciones que se repiten): no se usa.
 */
function lpCrossing(crossings, a, b) {
  const pts = crossings[[a, b].sort().join('+')];
  if (!pts?.length) return null;
  const c = { lon: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length };
  if (pts.some((p) => meters({ lat: p[1], lon: p[0] }, c) > 400)) return null;
  return c;
}

/**
 * La tabla de cruces que usa el servidor para el calendario del mes de La Plata (server/src/pharmacy/laPlata.ts): `"a+b" → [lon, lat]`,
 * un punto por cruce (el promedio de `lpCrossing`), sin los que existen en dos lugares. Datos © colaboradores de OpenStreetMap (ODbL).
 * Se rehace con `node tools/pharmacy-duty/la-plata-cruces.mjs` cuando cambian las calles (rara vez).
 */
export function laPlataCrossingTable() {
  const { crossings } = laPlataStreets();
  const out = {};
  for (const k of Object.keys(crossings).sort()) {
    const [a, b] = k.split('+');
    const c = lpCrossing(crossings, a, b);
    if (c) out[k] = [Number(c.lon.toFixed(5)), Number(c.lat.toFixed(5))];
  }
  return out;
}

/** El lugar de una esquina: el cruce, o el medio de la cuadra («E/»). */
export function lpPlace(crossings, c) {
  if (!c) return null;
  const one = (x) => {
    if (x.at) return lpCrossing(crossings, x.on, x.at);
    const a = lpCrossing(crossings, x.on, x.from);
    const b = lpCrossing(crossings, x.on, x.to);
    // Una cuadra de La Plata tiene unos 120 m: dos cruces más lejos no son la misma cuadra.
    if (!a || !b || meters(a, b) > 250) return a && !b ? a : !a && b ? b : null;
    return { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
  };
  return one(c) ?? (c.alt ? one(c.alt) : null);
}

/** La lista del día del Colegio (la misma página que lee server/src/pharmacy/today.ts): farmacia, dirección, teléfono y coordenadas. */
export function parseLaPlataToday(html) {
  const out = [];
  for (const row of html.split('<div class="tr">').slice(1)) {
    const cells = [...row.matchAll(/<div class="td">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
    // La página escribe «Direcci&oacute;n»: se compara el rótulo sin acentos ni entidades.
    const label = (c) => norm(decodeHtml(c.match(/<span>([^<]*)<\/span>/)?.[1] ?? '').replace(/&(\w)acute;/g, '$1'));
    const field = (name) => strip(cells.find((c) => label(c) === norm(name))?.replace(/<span>[^<]*<\/span>/, '') ?? '');
    const name = field('Farmacia');
    const address = field('Dirección');
    if (!name || !address) continue;
    const phone = field('Teléfono');
    const at = row.match(/destination=(-?\d+\.\d+),(-?\d+\.\d+)/);
    out.push({
      name: /^farmacia\b/i.test(name) ? title(name) : `Farmacia ${title(name)}`,
      address,
      ...(phone && phone !== '-' ? { phone } : {}),
      ...(at ? { lat: Number(at[1]), lon: Number(at[2]) } : {}),
    });
  }
  return out;
}

async function buildLaPlata(file) {
  // Con archivo: «lp.pdf[,dia1.html,dia2.html…]» (listas del día guardadas, por ejemplo del histórico del servidor).
  const [pdfArg, ...todayFiles] = file ? file.split(',') : [];
  let pdf = pdfArg;
  if (!pdf) {
    const res = await fetch(LA_PLATA.pdf, { headers: UA });
    if (!res.ok) throw new Error(`${LA_PLATA.pdf}: HTTP ${res.status}`);
    pdf = join(mkdtempSync(join(tmpdir(), 'duty-')), 'lp.pdf');
    writeFileSync(pdf, Buffer.from(await res.arrayBuffer()));
  }
  const bbox = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8' });
  const words = [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="[\d.]+">([^<]*)<\/word>/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    t: decodeHtml(m[3]),
  }));
  const head = words.filter((w) => w.y < 40).map((w) => w.t).join(' ');
  const mm = norm(head).match(new RegExp(`(${MONTHS.join('|')}) (\\d{4})`));
  if (!mm) throw new Error(`La Plata: sin mes en el título («${head}»)`);
  const days = parseLaPlataPdf(words, Number(mm[2]), MONTHS.indexOf(mm[1]) + 1);
  for (let i = 1; i < days.length; i++) if (daysBetween(days[i - 1].date, days[i].date) !== 1) throw new Error(`La Plata: falta un día antes del ${days[i].date}`);
  if (days.length !== 32) console.warn(`La Plata: ${days.length} días (se esperan 32)`);
  // Listas del día: nombre, teléfono y coordenadas por esquina.
  const todays = todayFiles.length ? todayFiles.map((f) => readFileSync(f, 'utf8')) : [await getText(LA_PLATA.today)];
  const known = new Map();
  for (const h of todays)
    for (const p of parseLaPlataToday(h)) {
      const k = lpKey(lpCorner(p.address));
      if (k) known.set(k, p);
    }
  const { streets, crossings } = laPlataStreets();
  const L = 16;
  const keyOfDay = (d) => d.corners.map((c) => lpKey(lpCorner(c)) || norm(c)).sort().join('|');
  // Grupos: la última aparición de cada posición del ciclo.
  const ref = days[0].date;
  const pos = (d) => daysBetween(ref, d.date) % L;
  const groups = [];
  for (const d of days) groups[pos(d)] = d;
  if (groups.filter(Boolean).length !== L) throw new Error('La Plata: el mes no cubre las 16 posiciones del ciclo');
  const today = new Date().toISOString().slice(0, 10);
  const special = days.filter((d) => d.date >= today && keyOfDay(d) !== keyOfDay(groups[pos(d)]));
  let changed = 0;
  let total = 0;
  for (const d of days) {
    const g = new Set(groups[pos(d)].corners.map(norm));
    total += d.corners.length;
    changed += d.corners.filter((c) => !g.has(norm(c))).length;
  }
  const stats = { pdf: 0, named: 0, placed: 0 };
  const cache = new Map();
  const pharmacy = (corner) => {
    if (cache.has(corner)) return cache.get(corner);
    const c = lpCorner(corner);
    const k = known.get(lpKey(c));
    const addr = corner.replace(/\s+/g, ' ').replace(/\s*E\/\s*/gi, ' e/ ').replace(/\bY\b/g, 'y').replace(/\bESQ\b/gi, 'esq.').replace(/\bDG\.\s*/gi, 'Diag. ').replace(/\bBIS\b/gi, 'bis').replace(/\s+/g, ' ').trim();
    const g = k?.lat != null ? { lat: k.lat, lon: k.lon } : lpPlace(crossings, c);
    const p = { name: k?.name ?? 'Farmacia', address: addr, ...(k?.phone ? { phone: k.phone } : {}), ...(g ? { lat: Number(g.lat.toFixed(5)), lon: Number(g.lon.toFixed(5)) } : {}) };
    stats.pdf++;
    if (k) stats.named++;
    if (g) stats.placed++;
    cache.set(corner, p);
    return p;
  };
  const turns = [...groups, ...special].map((d) => d.corners.map(pharmacy));
  const exceptions = Object.fromEntries(special.map((d, i) => [d.date, L + i + 1]));
  console.log(
    `La Plata: ${days.length} días (${days[0].date} a ${days.at(-1).date}), ciclo de ${L}; ${changed} de ${total} esquinas cambian entre vueltas; ` +
      `${stats.pdf} farmacias, ${stats.named} con nombre (listas del día: ${todays.length}), ${stats.placed} ubicadas; ${streets} calles de OSM; ` +
      `días que se apartan por venir: ${special.map((d) => d.date).join(', ') || 'ninguno'}`,
  );
  const [y, m] = ref.split('-').map(Number);
  return {
    id: LA_PLATA.id,
    city: LA_PLATA.city,
    center: LA_PLATA.center,
    radiusKm: LA_PLATA.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: ref,
    validTo: LA_PLATA.validTo,
    changeHour: LA_PLATA.changeHour,
    source: LA_PLATA.source,
    sourceUrl: LA_PLATA.sourceUrl,
    document: LA_PLATA.pdf,
    inferred: true,
    cycle: { length: L, refDate: ref, refTurn: 1 },
    ...(special.length ? { exceptions } : {}),
    turns,
    allDay: [],
  };
}

/** La transcripción más nueva de `transcripciones/` con ese prefijo (`<prefijo>-AAAA-MM.json`). */
function latestTranscription(prefix) {
  const dir = fileURLToPath(new URL('./transcripciones/', import.meta.url));
  const files = readdirSync(dir).filter((f) => new RegExp(`^${prefix}-\\d{4}-\\d{2}\\.json$`).test(f)).sort();
  return join(dir, files.at(-1));
}

/**
 * Zárate y Lima (partido de Zárate): el Colegio de Farmacéuticos de Zárate publica el cartel del mes en PDF (una imagen por semana, sin
 * texto: https://colfarmazarate.com/TURNOS-ZARATE.pdf y TURNOS-LIMA.pdf). Se lee con OCR (`ocr.mjs zarate`: un JSON por mes en
 * `transcripciones/`, con fuente y fecha, que queda como histórico); teléfonos y direcciones, del directorio del sitio. Zárate: 13 grupos
 * de 3 farmacias que rotan de a uno por día, con canjes sueltos (el 20, el 24 y el 26 de diciembre de 2026), que van en `exceptions`;
 * Lima: 4 farmacias, de a una por día, sin cortes. De 8:30 a 8:30. Sin licencia declarada: se usa con crédito. Investigación:
 * farmacias-relevamiento-ba-2026-12-11.md. Para renovarlo: `node tools/pharmacy-duty/ocr.mjs zarate AAAA-MM` y después `build.mjs zarate lima`.
 */
const ZARATE = {
  source: 'Colegio de Farmacéuticos de Zárate',
  sourceUrl: 'https://colfarmazarate.com/',
  changeHour: 8.5,
  validTo: '2027-03-31',
  // El último mes leído (`ocr.mjs zarate` escribe uno por mes y quedan los anteriores).
  file: latestTranscription('zarate-lima'),
  zones: [
    { id: 'zarate', key: 'zarate', city: 'Zárate', center: { lat: -34.0957, lon: -59.0243 }, radiusKm: 5, localidad: '06882040', length: 13, pdf: 'https://colfarmazarate.com/TURNOS-ZARATE.pdf' },
    { id: 'lima', key: 'lima', city: 'Lima', center: { lat: -34.0447, lon: -59.1961 }, radiusKm: 3, localidad: '06882030', length: 4, pdf: 'https://colfarmazarate.com/TURNOS-LIMA.pdf' },
  ],
};

/**
 * El ciclo más corto que sigue al menos el 85 % de los días (los grupos, de la primera vuelta) y los días que se apartan: los de hoy
 * en adelante van como turnos aparte (`exceptions`, como Tandil); los pasados no importan.
 */
export function cycleWithExceptions(seq, today, name) {
  const key = (l) => l.map((p) => norm(p.name)).sort().join('|');
  for (let L = 2; 2 * L <= seq.length; L++) {
    const off = seq.filter((d, i) => key(d.list) !== key(seq[i % L].list));
    if (off.length > seq.length * 0.15) continue;
    const future = off.filter((d) => d.date >= today);
    return {
      groups: seq.slice(0, L).map((d) => d.list),
      cycle: { length: L, refDate: seq[0].date, refTurn: 1 },
      future,
      exceptions: Object.fromEntries(future.map((d, i) => [d.date, L + i + 1])),
      off: off.map((d) => d.date),
    };
  }
  throw new Error(`${name}: ${seq.length} días que no forman un ciclo`);
}

async function buildZarate(z, file) {
  const t = JSON.parse(readFileSync(file || ZARATE.file, 'utf8'))[z.key];
  const pharmacy = (n) => {
    if (!t.pharmacies[n]) throw new Error(`${z.city}: «${n}» no está en el directorio de la transcripción`);
    return { name: `Farmacia ${n}`, address: t.pharmacies[n], ...(t.phones?.[n] ? { phone: t.phones[n] } : {}) };
  };
  const seq = t.days.map((names, i) => ({ date: addDays(t.from, i), list: names.map(pharmacy) }));
  const today = new Date().toISOString().slice(0, 10);
  const c = cycleWithExceptions(seq, today, z.city);
  if (c.cycle.length !== z.length) throw new Error(`${z.city}: ciclo de ${c.cycle.length} días (se transcribió uno de ${z.length})`);
  const s = {
    ...z,
    province: 'Buenos Aires',
    department: 'Zárate',
    locality: z.localidad,
    georef: { localidad_censal: z.localidad },
    nominatimArea: ['Buenos Aires', '', z.city],
  };
  const uniq = Object.keys(t.pharmacies).map(pharmacy);
  const { place, stats } = await locator(uniq, s, z.city);
  const placed = new Map(uniq.map((p) => [p.name, place(p)]));
  const turns = [...c.groups, ...c.future.map((d) => d.list)].map((g) => g.map((p) => placed.get(p.name)));
  console.log(
    `${z.city}: ${seq.length} días (${seq[0].date} a ${seq.at(-1).date}), ciclo de ${c.cycle.length}; ${uniq.length} farmacias, ` +
      `${stats.located} ubicadas; días fuera del ciclo: ${c.off.join(', ') || 'ninguno'}`,
  );
  const [y, m] = c.cycle.refDate.split('-').map(Number);
  return {
    id: z.id,
    city: z.city,
    center: z.center,
    radiusKm: z.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: c.cycle.refDate,
    validTo: ZARATE.validTo,
    changeHour: ZARATE.changeHour,
    source: ZARATE.source,
    sourceUrl: ZARATE.sourceUrl,
    document: z.pdf,
    inferred: true,
    cycle: c.cycle,
    ...(c.future.length ? { exceptions: c.exceptions } : {}),
    turns,
    allDay: [],
  };
}

/**
 * Santa Fe y Santo Tomé: el Colegio de Farmacéuticos de la Provincia de Santa Fe (1.ª Circunscripción) publica el afiche del mes
 * (https://colfarsfe.org.ar/, «Afiche de Turnos <Mes> <año>»), una sola imagen: turnos numerados con sus fechas («Desde 8 hs. 01/12 -
 * hasta 8 hs. 02/12») y las farmacias de cada uno con dirección y teléfono, más algunas que están en un turno «sólo del 01/12 al
 * 02/12» (van en `exceptions`). Santa Fe: 12 turnos; Santo Tomé: 9. De 8 a 8. Se transcribió a mano el de diciembre de 2026
 * (`transcripciones/santa-fe-2026-12.json`, con fuente y fecha; cada mes se suma uno nuevo y quedan los anteriores como histórico).
 * Sin licencia declarada: se usa con crédito. `robots.txt` deja abierto `uploads`. Investigación: farmacias-de-turno.md.
 */
const SANTA_FE = {
  source: 'Colegio de Farmacéuticos de la Provincia de Santa Fe (1.ª Circunscripción)',
  sourceUrl: 'https://colfarsfe.org.ar/',
  document: 'https://colfarsfe.org.ar/wp-content/uploads/2026/12/Afiche-de-Turnos-Diciembre-2026.pdf',
  changeHour: 8,
  validTo: '2027-03-31',
  file: latestTranscription('santa-fe'),
  zones: [
    { id: 'santa-fe', city: 'Santa Fe', center: { lat: -31.6333, lon: -60.7 }, radiusKm: 8, localidad: '82063170', length: 12 },
    { id: 'santo-tome', city: 'Santo Tomé', center: { lat: -31.663, lon: -60.7618 }, radiusKm: 4, localidad: '82063180', length: 9 },
  ],
};

/**
 * Los turnos numerados de un afiche (cada uno con sus fechas) como ciclo: comprueba que cada turno vuelva cada `length` días y que los
 * turnos sigan el orden del número. Las farmacias «solo ese día» (`only`) salen del grupo y, en sus días de hoy en adelante, van como
 * turnos aparte (`exceptions`).
 */
export function afficheCycle(turns, length, today, name) {
  if (turns.length !== length) throw new Error(`${name}: ${turns.length} turnos (se esperaban ${length})`);
  const all = turns.flatMap((t, i) => t.dates.map((d) => [d, i + 1])).sort((a, b) => a[0].localeCompare(b[0]));
  const [refDate, refTurn] = all[0];
  for (const [d, t] of all) {
    const want = ((((refTurn - 1 + daysBetween(refDate, d)) % length) + length) % length) + 1;
    if (want !== t) throw new Error(`${name}: el ${d} es el turno ${t}, no el ${want} del ciclo de ${length}`);
  }
  all.forEach(([d], i) => {
    if (i && daysBetween(all[i - 1][0], d) !== 1) throw new Error(`${name}: falta un día antes del ${d}`);
  });
  const groups = turns.map((t) => t.pharmacies.filter((p) => !t.only?.[p.name]));
  const extra = [];
  const exceptions = {};
  turns.forEach((t, i) => {
    const byDate = {};
    for (const [n, dates] of Object.entries(t.only ?? {})) {
      const p = t.pharmacies.find((x) => x.name === n);
      if (!p) throw new Error(`${name}: «${n}» (solo algunos días) no está en el turno ${i + 1}`);
      for (const d of dates) {
        if (!t.dates.includes(d)) throw new Error(`${name}: «${n}» el ${d}, que no es del turno ${i + 1}`);
        (byDate[d] ??= []).push(p);
      }
    }
    for (const [d, ps] of Object.entries(byDate).sort()) {
      if (d < today) continue;
      extra.push([...groups[i], ...ps]);
      exceptions[d] = length + extra.length;
    }
  });
  return { groups, extra, exceptions, cycle: { length, refDate, refTurn }, from: all[0][0], to: all.at(-1)[0] };
}

async function buildSantaFe(z, file) {
  const t = JSON.parse(readFileSync(file || SANTA_FE.file, 'utf8'))[z.id];
  const turns = t.turns.map((x) => ({
    ...x,
    pharmacies: x.pharmacies.map(([n, address, phone]) => ({ name: n, address, ...(phone ? { phone: `0342 ${phone}` } : {}) })),
  }));
  const today = new Date().toISOString().slice(0, 10);
  const c = afficheCycle(turns, z.length, today, z.city);
  const s = {
    ...z,
    province: 'Santa Fe',
    department: 'La Capital',
    locality: z.localidad,
    georef: { localidad_censal: z.localidad },
    nominatimArea: ['Santa Fe', '', z.city],
  };
  const named = (p) => ({ ...p, name: `Farmacia ${p.name}` });
  // Georef y Nominatim, sin «, local 2» ni el barrio.
  const lookup = (p) => ({ ...named(p), address: p.address.replace(/,.*$/, '').replace(/\s+P\.B\.$/, '') });
  const uniq = [...new Map(turns.flatMap((x) => x.pharmacies).map((p) => [`${p.name}|${p.address}`, p])).values()];
  const { place, stats } = await locator(uniq.map(lookup), s, z.city);
  const placed = new Map(uniq.map((p) => [`${p.name}|${p.address}`, { ...place(lookup(p)), address: p.address }]));
  const out = [...c.groups, ...c.extra].map((g) => g.map((p) => placed.get(`${p.name}|${p.address}`)));
  console.log(
    `${z.city}: ${c.from} a ${c.to}, ciclo de ${z.length}; ${uniq.length} farmacias, ${stats.located} ubicadas; ` +
      `solo algunos días, por venir: ${Object.keys(c.exceptions).join(', ') || 'ninguno'}`,
  );
  const [y, m] = c.to.split('-').map(Number);
  return {
    id: z.id,
    city: z.city,
    center: z.center,
    radiusKm: z.radiusKm,
    calendar: `${MONTHS[m - 1]} de ${y} en adelante`,
    validFrom: c.from,
    validTo: SANTA_FE.validTo,
    changeHour: SANTA_FE.changeHour,
    source: SANTA_FE.source,
    sourceUrl: SANTA_FE.sourceUrl,
    document: SANTA_FE.document,
    inferred: true,
    cycle: c.cycle,
    ...(Object.keys(c.exceptions).length ? { exceptions: c.exceptions } : {}),
    turns: out,
    allDay: [],
  };
}

const BUILDERS = {
  rosario: (file) => buildScheme(ROSARIO, file),
  hurlingham: (file) => buildMonthScheme(HURLINGHAM, file),
  ...Object.fromEntries(OESTE.zones.map((z) => [z.id, (file) => buildOeste(z, file)])),
  'bahia-blanca': (file) => buildBahia(file),
  // `tucuman=AAAA-MM-DD` arma desde esa fecha (por defecto, hoy); una sola descarga para todas las localidades.
  ...Object.fromEntries(TUCUMAN.zones.map((z) => [z.id, (from) => buildTucuman(z.id, from)])),
  tandil: (file) => buildTandil(file),
  'san-luis': (file) => buildSanLuis(file),
  'san-fernando': (file) => buildSanFernando(file),
  ...Object.fromEntries(CHUBUT.zones.map((z) => [z.id, (file) => buildChubut(z, file)])),
  'la-plata': (file) => buildLaPlata(file),
  ...Object.fromEntries(ZARATE.zones.map((z) => [z.id, (file) => buildZarate(z, file)])),
  ...Object.fromEntries(SANTA_FE.zones.map((z) => [z.id, (file) => buildSantaFe(z, file)])),
};

/**
 * Farmacias abiertas las 24 horas que publican Colegios, círculos farmacéuticos y municipios de ciudades sin calendario de turnos que la
 * app lea (o cuyo calendario no las trae): `farmacias-24h.json` (relevamiento con fuente, enlace y fecha de cada lista; se renueva a mano
 * cuando cambia). Una «lista solo 24 h» por localidad (`allDayOnly`: ciclo de 1 con el turno vacío). El centro y la localidad censal salen
 * de Georef (`localidades-censales`); cada farmacia se ubica con Georef, Nominatim y OSM como las demás. Uso: `build.mjs 24h[=archivo]`.
 */
const H24_FILE = fileURLToPath(new URL('./farmacias-24h.json', import.meta.url));
const slugOf = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function censusLocality(city, province) {
  const url = `https://apis.datos.gob.ar/georef/api/localidades-censales?nombre=${encodeURIComponent(city)}&provincia=${encodeURIComponent(province)}&max=1&campos=id,nombre,centroide,departamento.nombre,provincia.nombre`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const l = (await res.json()).localidades_censales?.[0];
      return l ? { id: l.id, center: { lat: l.centroide.lat, lon: l.centroide.lon }, department: l.departamento?.nombre ?? '', province: l.provincia?.nombre ?? province } : null;
    } catch (e) {
      console.warn(`Georef ${city}: ${e.message} (intento ${attempt})`);
    }
  }
  return null;
}

async function build24h(file) {
  const t = JSON.parse(readFileSync(file || H24_FILE, 'utf8'));
  const groups = new Map();
  for (const f of t.farmacias) {
    const key = `${f.localidad}|${f.provincia}`;
    (groups.get(key) ?? groups.set(key, []).get(key)).push(f);
  }
  const out = [];
  for (const [key, list] of groups) {
    const [city, province] = key.split('|');
    const src = t.fuentes[list[0].fuente];
    if (!src) throw new Error(`24 h: «${list[0].fuente}» no está en fuentes`);
    const loc = await censusLocality(city, province);
    if (!loc) {
      console.warn(`24 h: ${city} (${province}) no está en Georef: se saltea`);
      continue;
    }
    // Las capitales y ciudades grandes, con más radio.
    const radiusKm = list.length >= 8 ? 12 : list.length >= 3 ? 8 : 5;
    const s = { city, center: loc.center, radiusKm, province: loc.province, department: loc.department, locality: loc.id, georef: { localidad_censal: loc.id }, nominatimArea: [loc.province, '', city] };
    const rows = list.map((f) => ({ name: /^farmacia\b/i.test(f.nombre) ? f.nombre : `Farmacia ${f.nombre}`, address: f.direccion, ...(f.telefono ? { phone: f.telefono } : {}) }));
    const { place, stats } = await locator(rows, s, city);
    console.log(`24 h ${city} (${province}): ${rows.length} farmacias, ${stats.located} ubicadas`);
    out.push({
      id: `24h-${slugOf(city)}-${slugOf(loc.province)}`,
      city,
      center: loc.center,
      radiusKm,
      calendar: `consultada el ${src.fecha}`,
      validFrom: src.fecha,
      validTo: addDays(src.fecha, 365),
      changeHour: 0,
      source: src.organismo,
      sourceUrl: src.url,
      allDayOnly: true,
      cycle: { length: 1, refDate: src.fecha, refTurn: 1 },
      turns: [[]],
      allDay: rows.map(place),
    });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Argumentos: `id` o `id=archivo` (el PDF o la página ya bajados). Sin argumentos, todos. Los que no se nombran quedan como estaban.
  const args = process.argv.slice(2).map((a) => a.split('='));
  const wanted = args.length ? args : Object.keys(BUILDERS).map((id) => [id]);
  let previous = [];
  try {
    previous = JSON.parse(readFileSync(OUT, 'utf8')).schemes ?? [];
  } catch {
    // Primera vez.
  }
  const built = new Map();
  let h24 = null;
  for (const [id, file] of wanted) {
    // Las listas de 24 h son varias (una por localidad): reemplazan juntas a las anteriores.
    if (id === '24h') {
      h24 = await build24h(file);
      continue;
    }
    if (!BUILDERS[id]) throw new Error(`calendario desconocido: ${id} (hay ${Object.keys(BUILDERS).join(', ')}, 24h)`);
    built.set(id, await BUILDERS[id](file));
  }
  const schemes = [
    ...Object.keys(BUILDERS)
      .map((id) => built.get(id) ?? previous.find((p) => p.id === id))
      .filter(Boolean),
    ...(h24 ?? previous.filter((p) => p.id.startsWith('24h-'))),
  ];
  const out = {
    country: 'AR',
    generatedAt: new Date().toISOString().slice(0, 10),
    source: 'Colegios de Farmacéuticos y municipios (calendarios de turnos); ubicación: Georef (datos.gob.ar); teléfonos: © colaboradores de OpenStreetMap (ODbL)',
    schemes,
  };
  writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log(`${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB`);
}
