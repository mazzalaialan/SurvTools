// Registros oficiales de emisoras (pedido del dueño, 2026-12-17): la frecuencia del dial, para sintonizar con una radio a pila sin internet.
// Radio Browser no tiene frecuencias; estos registros sí. Cada país devuelve una lista normalizada:
//   { f: 'FM 94.7' | 'AM 1160', n: nombre, l: localidad, s: provincia o estado, lat?, lon?, c?: señal distintiva }
// Fuentes, licencia y fecha en docs/FUENTES-DE-DATOS.md (investigación del 2026-12-17).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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
    // Siglas sin vocales («CRP», «TV») en mayúsculas.
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : !/[aeiouáéíóúâêôãõy]/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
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

const BY_COUNTRY = { BR: brazil, PE: peru };

/** El registro de un país, o null si no hay (Argentina, Bolivia: sin padrón abierto). */
export async function registry(cc) {
  return BY_COUNTRY[cc] ? BY_COUNTRY[cc]() : null;
}
