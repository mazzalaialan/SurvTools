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
 * calendario en JSON de su filial (ver `BAHIA`).
 *
 * Uso: node tools/pharmacy-duty/build.mjs [rosario[=pdf]] [hurlingham[=html]] [castelar|haedo|moron|ituzaingo|villa-tesei[=html]] [bahia-blanca[=turnos.json,farmacias.html]]   (con conexión; sin archivo baja la fuente; sin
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
async function nominatim(address, department) {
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
    const q = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'ar', state: 'Buenos Aires', county: `Partido de ${department}`, street: `${m[2]} ${m[1]}` });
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

async function buildOeste(z, file) {
  const html = await oesteHtmlOf(file);
  const c = oesteCycle(parseOesteSection(html, z.section), z.city);
  const s = { ...z, province: OESTE.province, locality: `dep:${z.department}`, georef: { departamento: z.department } };
  const all = [...c.turns.flat(), ...c.allDay];
  // Georef a veces no responde (HTTP 522 el 2026-12-10): entonces se ubican solo por OpenStreetMap.
  let geo = new Map();
  try {
    // NO_GEOREF=1 lo saltea (cuando está caído, cada intento tarda un minuto y medio).
    if (!process.env.NO_GEOREF) geo = await geocode(all.map((r) => cleanAddress(r.address)), s);
  } catch (e) {
    console.warn(`${z.city}: ${e.message}; se ubican por OpenStreetMap`);
  }
  // Un poco más que el radio: la farmacia de un borde puede quedar del otro lado del centro.
  const reach = (s.radiusKm + 2) * 1000;
  const osm = JSON.parse(readFileSync(OSM, 'utf8')).places.filter((o) => o.name && meters(o, s.center) <= reach);
  for (const r of all) {
    const g = geo.get(cleanAddress(r.address));
    if (g && meters(g, s.center) <= reach) continue;
    const n = await nominatim(cleanAddress(r.address), z.department);
    if (n && meters(n, s.center) <= reach) geo.set(cleanAddress(r.address), n);
    else geo.delete(cleanAddress(r.address));
  }
  let located = 0;
  let byOsm = 0;
  const place = (r) => {
    const p = { name: r.name, address: r.address };
    if (r.phone) p.phone = r.phone;
    let g = geo.get(cleanAddress(r.address));
    if (!g) {
      // La farmacia de OpenStreetMap con el mismo nombre (todas sus palabras distintivas), si hay una sola en la zona.
      const words = norm(r.name)
        .split(' ')
        .filter((w) => w.length > 2 && !['farmacia', 'fcia', 'scs', 'sca', 'srl', 'del', 'las', 'los'].includes(w));
      const hits = words.length ? osm.filter((o) => words.every((w) => norm(o.name).split(' ').includes(w))) : [];
      if (hits.length === 1) {
        g = hits[0];
        byOsm++;
      }
    }
    if (g) {
      p.lat = Number(g.lat.toFixed(5));
      p.lon = Number(g.lon.toFixed(5));
      located++;
    }
    return p;
  };
  const turns = c.turns.map((g) => g.map(place));
  const allDay = c.allDay.map(place);
  const [y, m] = c.from.split('-').map(Number);
  console.log(`${z.city}: ${c.days} días, ${turns.length} grupos; ${all.length} farmacias, ${located} ubicadas (${byOsm} por OSM), ${allDay.length} de 24 h`);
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

/** El ciclo del calendario día por día: la farmacia de todos los días pasa a 24 h; los grupos, en el orden en que aparecen. */
export function bahiaCycle(turnos, today) {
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
    if (ok / days.length >= 0.9) length = n;
  }
  if (!length) throw new Error('Bahía Blanca: el calendario no forma un ciclo');
  // Cada grupo es el que más se repite en su posición del ciclo; los días que no coinciden son especiales.
  const groups = Array.from({ length }, (_, k) => {
    const tally = new Map();
    days.filter((_, i) => i % length === k).forEach((d) => tally.set(keyOf(d), (tally.get(keyOf(d)) ?? 0) + 1));
    return [...tally].sort((a, b) => b[1] - a[1])[0][0].split('|');
  });
  const special = days.filter((d, i) => keyOf(d) !== groups[i % length].join('|')).map((d) => d.fecha);
  const future = special.filter((d) => d >= today);
  if (future.length) throw new Error(`Bahía Blanca: días especiales por venir (${future.join(', ')}): el ciclo no los representa`);
  return { length, groups, always, refDate: days[0].fecha, to: days.at(-1).fecha, special, days: days.length };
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

const BUILDERS = {
  rosario: (file) => buildScheme(ROSARIO, file),
  hurlingham: (file) => buildMonthScheme(HURLINGHAM, file),
  ...Object.fromEntries(OESTE.zones.map((z) => [z.id, (file) => buildOeste(z, file)])),
  'bahia-blanca': (file) => buildBahia(file),
};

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
