// Registros oficiales de emisoras (pedido del dueño, 2026-12-17): la frecuencia del dial, para sintonizar con una radio a pila sin internet.
// Radio Browser no tiene frecuencias; estos registros sí. Cada país devuelve una lista normalizada:
//   { f: 'FM 94.7' | 'AM 1160', n: nombre, l: localidad, s: provincia o estado, lat?, lon?, c?: señal distintiva }
// Fuentes, licencia y fecha en docs/FUENTES-DE-DATOS.md (investigación del 2026-12-17).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE = join(dirname(fileURLToPath(import.meta.url)), '.cache');
const UA = { 'User-Agent': 'VikArg-Prepping-Tools/1.0' };
const DAY_MS = 86_400_000;

/** Baja un archivo (o usa el de la caché si tiene menos de un día) y lo devuelve como texto latin-1. */
async function download(name, url) {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, name);
  if (!existsSync(file) || Date.now() - statSync(file).mtimeMs > DAY_MS) {
    const res = await fetch(url, { headers: UA });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFileSync(file, 'latin1');
}

/** Una línea de CSV con comillas («"a;b";c»). Ningún registro tiene saltos de línea dentro de un campo. */
export function splitCsvLine(line, sep = ';') {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) out.push(cur), (cur = '');
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function rows(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = splitCsvLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((l) => Object.fromEntries(splitCsvLine(l).map((v, i) => [head[i], v.trim()])));
}

const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'y', 'la', 'el', 'del', 'los', 'las']);
/** «RADIO GAUCHA S A» → «Radio Gaucha»: sin la forma societaria y con mayúscula inicial. */
export const niceName = (raw) => titleCase(raw.replace(/[\s,.-]+(LTDA\.?|LIMITADA|S\.?\s?\/?\s?A\.?C?\.?|S\.?R\.?L\.?|E\.?I\.?R\.?L\.?|EIRELI|EPP|ME)$/i, ''));
/** «SAN JUAN DE LURIGANCHO» → «San Juan de Lurigancho». */
export function titleCase(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .split(' ')
    // Siglas sin vocales («CRP», «TV») en mayúsculas; mayúscula también después de un guion («Alto Hospicio-Iquique»).
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : /^[a-zñ]{2,4}$/.test(w) && !/[aeiouy]/.test(w) ? w.toUpperCase() : w.replace(/(^|[-/(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())))
    .join(' ');
}
const num = (x) => (x ? Number(x.replace(',', '.')) : NaN);
const round3 = (x) => Math.round(x * 1000) / 1000;

const UF = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás',
  MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco',
  PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina',
  SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};
/** Estados en que la emisora está en el aire o casi seguro: licenciada, con la licencia vencida en renovación, o esperando un trámite. */
const BR_ON_AIR = /Licenciado|RF vencida|Aguardando Dados da Esta|Aguardando Ato de RF/;

/**
 * Brasil: datos abiertos del Ministerio de Comunicaciones (extraídos a diario del Mosaico de Anatel), dominio público. CSV de ~108 MB
 * con todos los servicios; quedan FM y OM (AM) con titular. Las coordenadas del plan básico; las de la licencia vienen en 0.
 */
async function brazil() {
  const text = await download('br.csv', 'https://s3.mcom.gov.br/radcom/SCR_DADOS_RADIODIFUSAO_TV_GTVD_RTV_RTVD_FM_OM.csv');
  const out = [];
  for (const r of rows(text)) {
    if ((r.SiglaServico !== 'FM' && r.SiglaServico !== 'OM') || !r.licensee || !BR_ON_AIR.test(r.Status_descricao)) continue;
    const fr = num(r.frequency);
    if (!fr) continue;
    const lat = num(r.srd_planobasico_MedLatitudeDecimal);
    const lon = num(r.srd_planobasico_MedLongitudeDecimal);
    out.push({
      f: r.SiglaServico === 'FM' ? `FM ${fr.toFixed(1)}` : `AM ${Math.round(fr)}`,
      n: niceName(r.licenca_entidade_NomeFantasia || r.licensee),
      l: r.NomeMunicipio || r.srd_planobasico_NomeMunicipio,
      s: UF[r.SiglaUF || r.srd_planobasico_SiglaUF] ?? r.SiglaUF,
      ...(lat && lon ? { lat: round3(lat), lon: round3(lon) } : {}),
      ...(r.licenca_estacao_NomeIndicativo ? { c: r.licenca_estacao_NomeIndicativo } : {}),
    });
  }
  return { source: 'Ministério das Comunicações / Anatel (dados abertos, domínio público)', url: 'https://www.gov.br/mcom/pt-br/acesso-a-informacao/dados-abertos', list: out };
}

const PE_PAGE = 'https://www.datosabiertos.gob.pe/dataset/autorizaciones-vigentes-de-radiodifusi%C3%B3n-sonora-2025-2026-i-semestre-ministerio-de';
const PE_CSV = 'https://www.datosabiertos.gob.pe/sites/default/files/Sonora%20-%20Autorizaciones%20Vigentes_I_Sem2026.csv';

/**
 * Perú: autorizaciones vigentes de radiodifusión sonora del MTC (datos abiertos, licencia no declarada: se usa con crédito). Semestral; el
 * archivo junta varios cortes y queda el último. Sin coordenadas: la localidad es el distrito.
 * shortcut: la página del conjunto tiene el semestre en la dirección; cuando el MTC abra una página nueva, actualizar PE_PAGE.
 */
async function peru() {
  let url = PE_CSV;
  try {
    const html = await (await fetch(PE_PAGE, { headers: UA })).text();
    const links = [...html.matchAll(/href="([^"]*Sonora[^"]*\.csv)"/gi)].map((m) => new URL(m[1], PE_PAGE).href);
    if (links.length) url = links.sort().at(-1);
  } catch {
    /* sin la página, el último conocido */
  }
  const all = rows(await download('pe.csv', url));
  const last = all.reduce((m, r) => (r.FECHA_CORTE > m ? r.FECHA_CORTE : m), '');
  const out = [];
  for (const r of all) {
    if (r.FECHA_CORTE !== last || (r.BANDA !== 'FM' && r.BANDA !== 'OM')) continue;
    const fr = num(r.FRECUENCIA);
    if (!fr) continue;
    out.push({
      f: r.BANDA === 'FM' ? `FM ${fr.toFixed(1)}` : `AM ${Math.round(fr)}`,
      n: niceName(r.RAZON_SOCIAL),
      l: titleCase(r.DISTRITO === r.PROVINCIA ? r.DISTRITO : `${r.DISTRITO}, ${r.PROVINCIA}`),
      s: titleCase(r.DEPARTAMENTO),
      ...(r.INDICATIVO ? { c: r.INDICATIVO } : {}),
    });
  }
  return { source: 'Ministerio de Transportes y Comunicaciones del Perú (datos abiertos)', url: PE_PAGE, date: `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6, 8)}`, list: out };
}

/** Las hojas de una planilla (xlsx u ods) como CSV, con LibreOffice, como tools/pharmacy-duty. */
function sheets(file) {
  const dir = join(CACHE, `${basename(file)}-csv`);
  mkdirSync(dir, { recursive: true });
  execFileSync('soffice', ['--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1', '--outdir', dir, file], { stdio: 'ignore' });
  const base = basename(file).replace(/\.\w+$/, '');
  return Object.fromEntries(readdirSync(dir).filter((f) => f.startsWith(`${base}-`)).map((f) => [f.slice(base.length + 1, -4), readFileSync(join(dir, f), 'utf8')]));
}
/** Filas de una hoja desde la línea del encabezado (la que empieza con `first`). */
function sheetRows(csv, first) {
  const lines = csv.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(first));
  if (at < 0) return [];
  const head = splitCsvLine(lines[at], ',').map((h) => h.trim());
  return lines.slice(at + 1).filter((l) => l.replace(/,/g, '').trim()).map((l) => Object.fromEntries(splitCsvLine(l, ',').map((v, i) => [head[i], v.trim()])));
}
async function downloadFile(name, url) {
  await download(name, url);
  return join(CACHE, name);
}

const CL_REG = {
  1: 'Tarapacá', 2: 'Antofagasta', 3: 'Atacama', 4: 'Coquimbo', 5: 'Valparaíso', 6: "Libertador General Bernardo O'Higgins", 7: 'Maule', 8: 'Biobío',
  9: 'La Araucanía', 10: 'Los Lagos', 11: 'Aisén del General Carlos Ibañez del Campo', 12: 'Magallanes', 13: 'Región Metropolitana de Santiago',
  14: 'Los Ríos', 15: 'Arica y Parinacota',
};
/** «202053» → 20°20'53" (sur u oeste: negativo). Datum PSAD56 en muchas: unos cientos de metros, no importa para una emisora. */
function dms(x) {
  if (!/^\d{5,7}$/.test(x) || +x === 0) return NaN;
  const d = +x.slice(0, -4);
  return -(d + +x.slice(-4, -2) / 60 + +x.slice(-2) / 3600);
}

/**
 * Chile: radiodifusión sonora de Subtel en datos.gob.cl (CC BY). El último publicado es de junio de 2017: puede haber cambiado. Trae el
 * nombre de la radio, la zona de servicio y las coordenadas de la planta. AM, FM, mínima cobertura (MC) y comunitarias (RC); sin onda corta.
 */
async function chile() {
  const file = await downloadFile('cl.xlsx', 'https://datos.gob.cl/dataset/f6e1fca9-246b-46fc-8d76-ee3152e1d6d3/resource/ecc242fe-0cef-41cc-b58f-cdb67361cb22/download/actualiza-junio-2017-web-radiodifusion.xlsx');
  const out = [];
  for (const r of sheetRows(sheets(file).Listado ?? '', 'SEÑAL')) {
    const ts = r['T S'];
    const fr = num(r['FRECUENCIA PRINCIPAL']);
    if (!['AM', 'FM', 'MC', 'RC'].includes(ts) || !fr) continue;
    const am = ts === 'AM';
    const khz = am ? (fr < 10 ? fr * 1000 : fr) : 0; // en AM, a veces «1,14» (MHz) y a veces «1140»
    const lat = dms(r.LATPTA);
    const lon = dms(r.LONGPTA);
    out.push({
      f: am ? `AM ${Math.round(khz)}` : `FM ${fr.toFixed(1)}`,
      n: /no inform/i.test(r.NOMBRERADIO) || !r.NOMBRERADIO ? niceName(r.CONCESIONARIA) : titleCase(r.NOMBRERADIO),
      l: titleCase(r.ZONASERVICIO),
      s: CL_REG[+r.REG] ?? '',
      ...(lat && lon ? { lat: round3(lat), lon: round3(lon) } : {}),
      ...(r['SEÑAL'] ? { c: r['SEÑAL'] } : {}),
    });
  }
  return { source: 'Subsecretaría de Telecomunicaciones de Chile (datos.gob.cl, CC BY, junio de 2017: puede haber cambiado)', url: 'https://datos.gob.cl/organization/subsecretaria_de_telecomunicaciones', date: '2017-06-30', list: out };
}

/**
 * Uruguay: datos técnicos de emisoras de URSEC (licencia no declarada: se usa con crédito). Actualizado a marzo de 2019. AM, FM y FM
 * comunitarias (FMC), con nombre de fantasía, localidad y coordenadas.
 */
async function uruguay() {
  const file = await downloadFile('uy.ods', 'https://www.gub.uy/unidad-reguladora-servicios-comunicaciones/sites/unidad-reguladora-servicios-comunicaciones/files/2019-03/DATOS%20TECNICOS%20AM-FM-TV%200001.ods');
  const all = sheets(file);
  const out = [];
  for (const sheet of ['AM', 'FM', 'FMC']) {
    for (const r of sheetRows(all[sheet] ?? '', 'CARAC')) {
      const fr = num((r.FREC ?? '').replace(/[^\d,.]/g, '').replace(/\.$/, ''));
      if (!fr || !r.CARAC) continue;
      const lat = num(r.LATITUD_S);
      const lon = num(r.LONGITUD_W);
      out.push({
        f: sheet === 'AM' ? `AM ${Math.round(fr)}` : `FM ${fr.toFixed(1)}`,
        n: titleCase(r['NOMBRE FANTASIA'] || r.CARAC),
        l: titleCase(r.LOCALIDAD),
        s: titleCase(r.DEPARTAMEN ?? r.DEPARTAMENTO ?? ''),
        ...(lat && lon ? { lat: round3(lat), lon: round3(lon) } : {}),
        c: r.CARAC,
      });
    }
  }
  return { source: 'Unidad Reguladora de Servicios de Comunicaciones de Uruguay (URSEC), marzo de 2019: puede haber cambiado', url: 'https://www.gub.uy/unidad-reguladora-servicios-comunicaciones/datos-y-estadisticas/datos/listado-de-datos-tecnicos', date: '2019-03-15', list: out };
}

const PY_PAGE = 'https://www.conatel.gov.py/registro-n-s-t/';
const PY_LISTS = [
  { re: /Modulacion-de-Fe?cuencia[^"]*FM-Comercial[^"]*\.pdf/i, band: 'FM', name: /^ESTACI/i, loc: /^LOCALIDAD/i, dep: /^DEPARTAMENTO/i },
  { re: /Sonora_AM[^"]*\.pdf/i, band: 'AM', name: /^ESTACI/i, loc: /^LOCALIDAD/i, dep: /^DEPARTAMENTO/i },
  { re: /Pequena-y-Mediana-Cobertura[^"]*\.pdf/i, band: 'FM', name: /^Estaci/i, loc: /^Localidad/i, dep: /^Dpto/i },
];
const fold = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Departamentos de Paraguay, con las formas del registro. El trozo empieza con el nombre (a veces le sigue la localidad). */
const PY_DEPTS = [
  ['Asunción', /^(capital|asuncion)\b/], ['Concepción', /^concepcion\b/], ['San Pedro', /^san pedro\b/], ['Cordillera', /^cordillera\b/],
  ['Guairá', /^guaira\b/], ['Caaguazú', /^caaguazu\b/], ['Caazapá', /^caazapa\b/], ['Itapúa', /^itapua\b/], ['Misiones', /^misiones\b/],
  ['Paraguarí', /^paraguari\b/], ['Alto Paraná', /^alto parana\b/], ['Central', /^central\b/], ['Ñeembucú', /^neembucu\b/],
  ['Amambay', /^amambay\b/], ['Canindeyú', /^canindeyu\b/], ['Presidente Hayes', /^(presidente|pdte\.?) hayes\b/], ['Boquerón', /^boqueron\b/],
  ['Alto Paraguay', /^alto paraguay\b/],
];
/** Trozos de una línea separados por dos o más espacios, con la columna del medio de cada uno. */
const pieces = (line) => [...line.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ text: m[0], mid: m.index + m[0].length / 2, start: m.index }));

/**
 * Una lista de CONATEL en PDF (`pdftotext -layout`). Cada emisora tiene una línea con la señal (ZP…) y la frecuencia; el nombre, la
 * localidad o el departamento a veces siguen en la línea de arriba o la de abajo. Cada trozo va a la columna del encabezado más cercana.
 */
export function parseConatel(text, { band, name, loc, dep }) {
  const lines = text.split('\n');
  const out = [];
  let cols = null;
  const near = (p) => cols.reduce((best, c) => (Math.abs(c.mid - p.mid) < Math.abs(best.mid - p.mid) ? c : best)).text;
  const freqRe = band === 'FM' ? /^\d{2,3},\d$/ : /^\d{3,4}$/;
  for (let i = 0; i < lines.length; i++) {
    const ps = pieces(lines[i]);
    if (ps.some((p) => /^indicativo$/i.test(p.text))) {
      cols = ps;
      continue;
    }
    if (!cols) continue;
    const signal = lines[i].match(/^\s*(?:\d+\s+)?(Z[PA][A-Z]?\s?\d+)\s/);
    if (!signal) continue;
    const field = {};
    for (const p of ps) (field[near(p)] ??= []).push(p.text);
    const colOf = (re) => cols.find((c) => re.test(c.text))?.text;
    const fr = ps.map((p) => p.text).find((t) => freqRe.test(t));
    if (!fr) continue;
    // El nombre: lo que sigue a la señal, si queda antes de la mitad entre los encabezados del nombre y del titular (los nombres cortos
    // empiezan bastante antes que su encabezado). Si no está en la línea, partido arriba o abajo (sin pasar a otra emisora ni al encabezado).
    const mid = (re) => cols.find((c) => re.test(c.text))?.mid ?? 0;
    const holder = /^(licenciatario|autorizado)/i;
    const sigEnd = ps.find((p) => p.text.replace(/\s/g, '') === signal[1].replace(/\s/g, ''))?.start ?? 0;
    const limit = (mid(name) + mid(holder)) / 2;
    const isName = (p) => p.start > sigEnd + 2 && p.mid < limit;
    let n = ps.filter(isName).map((p) => p.text).join(' ');
    if (!n) {
      const around = [lines[i - 1], lines[i + 1]].filter((l) => l !== undefined && !/^\s*(?:\d+\s+)?Z[PA]/.test(l) && !/indicativo/i.test(l));
      n = around.flatMap((l) => pieces(l).filter(isName).map((p) => p.text)).join(' ');
    }
    const fNum = num(fr);
    // El departamento, por nombre entre los trozos de después de la frecuencia (las columnas no siempre están bajo su encabezado):
    // «Pdte. Hayes», «10 Canindeyú», «Misiones Santa María» (departamento y localidad juntos).
    const after = ps.slice(ps.findIndex((p) => p.text === fr) + 1);
    let s = '';
    let deptPiece = null;
    let l = (field[colOf(loc)] ?? []).join(' ');
    for (const p of after) {
      const clean = p.text.replace(/^\d+\s+/, '');
      const t = fold(clean);
      const d = PY_DEPTS.find(([, re]) => re.test(t));
      if (!d) continue;
      s = d[0];
      deptPiece = p;
      const rest = clean.slice(t.match(d[1])[0].length).trim(); // sin tildes tiene el mismo largo (letras precompuestas)
      if (rest && (!l || l === p.text)) l = rest;
      if (l === p.text && after.filter((q) => q.text === p.text).length < 2) l = '';
      break;
    }
    // Sin el número de resolución («1893/2023 Limpio») ni un teléfono que cayó en la columna.
    const place = (t) => t.replace(/^[\d/.-]+\s+/, '').trim();
    // Una localidad: letras, sin números largos ni pinta de dirección. Puede llamarse como el departamento (Concepción, Caazapá).
    const isPlace = (t) => /\p{L}{3}/u.test(t) && !/\d{3}/.test(t) && !/\b(ruta|calle|bo\.|barrio|avda?\.?|esq\.?|c\/)\b/i.test(t);
    l = place(l);
    if (!isPlace(l)) l = after.filter((p) => p !== deptPiece).map((p) => place(p.text)).find(isPlace) ?? '';
    out.push({
      f: band === 'FM' ? `FM ${fNum.toFixed(1)}` : `AM ${fNum}`,
      n: titleCase(n || (field[cols.find((c) => holder.test(c.text))?.text] ?? []).join(' ') || signal[1]),
      l: titleCase(l),
      s,
      c: signal[1].replace(/\s/g, ''),
    });
  }
  return out;
}

/** Paraguay: registro de servicios de telecomunicaciones de CONATEL (licencia no declarada: se usa con crédito). Tres listas en PDF. */
async function paraguay() {
  const html = await (await fetch(PY_PAGE, { headers: UA })).text();
  const links = [...new Set([...html.matchAll(/https?:\/\/[^"']+\.pdf/gi)].map((m) => m[0]))];
  const out = [];
  let date = '';
  for (const [k, spec] of PY_LISTS.entries()) {
    const url = links.filter((l) => spec.re.test(l)).sort().at(-1);
    if (!url) throw new Error(`Paraguay: no está la lista ${k} en ${PY_PAGE}`);
    const pdf = await downloadFile(`py-${k}.pdf`, url);
    const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
    out.push(...parseConatel(text, spec));
    const ym = url.match(/uploads\/(\d{4})\/(\d{2})\//);
    if (ym && `${ym[1]}-${ym[2]}` > date) date = `${ym[1]}-${ym[2]}`;
  }
  return { source: 'Comisión Nacional de Telecomunicaciones de Paraguay (CONATEL)', url: PY_PAGE, date, list: out };
}

/**
 * Argentina y Bolivia no tienen padrón abierto de emisoras: una lista propia de las grandes (sobre todo AM, que llegan lejos), con la
 * frecuencia tomada de la página de cada emisora (fuente y fecha de cada una en el archivo). `m` = de la lista a mano.
 */
function manualList(cc) {
  const all = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'manual.json'), 'utf8'));
  const list = (all[cc] ?? []).map(({ src, conf, ...r }) => ({ ...r, m: 1 })); // eslint-disable-line no-unused-vars
  return { source: all.source, url: all.url, date: all.date, list };
}

const BY_COUNTRY = { BR: brazil, PE: peru, CL: chile, UY: uruguay, PY: paraguay, AR: () => manualList('AR'), BO: () => manualList('BO') };

/** El registro de un país, o null si no hay (Argentina, Bolivia: sin padrón abierto). */
export async function registry(cc) {
  return BY_COUNTRY[cc] ? BY_COUNTRY[cc]() : null;
}
