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
 * Hurlingham sale de otra forma: la página del municipio con el calendario del mes (ver `HURLINGHAM` y `buildMonthScheme`).
 *
 * Uso: node tools/pharmacy-duty/build.mjs [rosario[=pdf]] [hurlingham[=html]]   (con conexión; sin archivo baja la fuente; sin
 * argumentos rehace todos; los que no se nombran quedan como estaban)
 * Cada año, cuando el Colegio publica el turnero nuevo, se cambia `pdf` y `year` y se vuelve a correr (después, `npm run data-sizes`
 * en app/).
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
  // El calendario publicado es de un solo mes y el ciclo se sigue calculando: hasta fin de año, con el aviso de confirmarlo.
  validTo: '2026-12-31',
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
  [/\bgral\.?\s+/i, 'General '],
  [/\bcnel\.?\s+/i, 'Coronel '],
  [/\bs\.\s*lorenzo/i, 'San Lorenzo'],
  [/\ba\.\s*pellegrini/i, 'Pellegrini'],
  [/\bb\.\s*rondeau/i, 'Rondeau'],
];

/** Lo que Georef entiende: hasta el primer número (sin «Nº», «PB», locales ni «B»), sin abreviaturas. */
function cleanAddress(a) {
  const m = a.replace(/N[º°]\s*/g, '').match(/^(.*?\d+)/);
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

const BUILDERS = { rosario: (file) => buildScheme(ROSARIO, file), hurlingham: (file) => buildMonthScheme(HURLINGHAM, file) };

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
  for (const [id, file] of wanted) {
    if (!BUILDERS[id]) throw new Error(`calendario desconocido: ${id} (hay ${Object.keys(BUILDERS).join(', ')})`);
    built.set(id, await BUILDERS[id](file));
  }
  const schemes = Object.keys(BUILDERS)
    .map((id) => built.get(id) ?? previous.find((p) => p.id === id))
    .filter(Boolean);
  const out = {
    country: 'AR',
    generatedAt: new Date().toISOString().slice(0, 10),
    source: 'Colegios de Farmacéuticos y municipios (calendarios de turnos); ubicación: Georef (datos.gob.ar); teléfonos: © colaboradores de OpenStreetMap (ODbL)',
    schemes,
  };
  writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log(`${OUT}: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB`);
}
