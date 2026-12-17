// Catálogo de emisoras por internet de Radio AM/FM (etapa 2, pedido del dueño, 2026-12-17): un archivo por país, `data/radio-<país>.json`.
// Fuente: Radio Browser (https://www.radio-browser.info), directorio comunitario; «Data license: public domain» (verificado el 2026-12-17 en
// su página principal). Se guarda el crédito igual, en el archivo y en docs/FUENTES-DE-DATOS.md.
// Solo las que pasaron la última verificación de Radio Browser. Las http suenan solo en la APK (RadioService, etapa 3); la web las oculta.
// Uso: node tools/radio-data/build.mjs [AR CL ...]   (sin argumentos, todos los países de la app)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../app/public/data');
const API = 'https://de1.api.radio-browser.info/json/stations/bycountrycodeexact';
const COUNTRIES = process.argv.slice(2).length ? process.argv.slice(2) : ['AR', 'CL', 'UY', 'PY', 'BO', 'PE', 'BR'];
/** Hasta cuántas por país (las más escuchadas): el archivo queda chico y la lista sigue sirviendo. */
const MAX = 3000;

/** Género para los filtros de la ficha, por las etiquetas de la emisora. Una emisora puede tener más de uno. */
const GENRES = {
  n: /news|noticia|notícia|informa|talk|hablada|periodis|jornalis|politic|actualidad|am\b/,
  s: /sport|deport|esport|fútbol|futbol|futebol/,
  m: /music|músic|rock|pop|folk|cumbia|tango|jazz|cl[aá]sic|classic|electr|dance|regga|latin|hits|sertanejo|samba|mpb|gospel|cristian|romántic|romantic|salsa|bachata|tropical|blues|metal|indie|oldies|80s|90s|cuarteto|chamamé|forró|pagode|axé|huayno|chicha|criolla|andina|cueca|vallenato/,
};

export function genres(tags) {
  const t = tags.toLowerCase();
  return Object.entries(GENRES).filter(([, re]) => re.test(t)).map(([g]) => g).join('');
}

async function fetchAll(cc) {
  const all = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${API}/${cc}?hidebroken=true&order=clickcount&reverse=true&limit=1000&offset=${offset}`, { headers: { 'User-Agent': 'SurvTools/1.0' } });
    if (!res.ok) throw new Error(`${cc}: HTTP ${res.status}`);
    const page = await res.json();
    all.push(...page);
    if (page.length < 1000) return all;
    await new Promise((r) => setTimeout(r, 1000)); // a ritmo bajo: es un servicio comunitario
  }
}

/**
 * Frecuencia del dial («FM 99.9», «AM 790») para sintonizarla con una radio a pila sin internet (pedido del dueño, 2026-12-17).
 * Radio Browser no tiene ese dato: sale del nombre o las etiquetas («La 100 - 99.9 FM», «Cadena AM 1470») y, si no, de la dirección de
 * StreamTheWorld («…/AM790_56AAC», «…/FM999»). FM: 87.5 a 108 MHz con decimal; AM: 530 a 1710 kHz y solo con la palabra AM al lado.
 */
export function dial(text, url = '') {
  const t = ` ${text.toLowerCase().replace(/(\d),(\d)\b/g, '$1.$2')} `;
  // «(?!\d|\.\d)»: un punto al final («Blue FM 100.7.») no cuenta, pero «5.1.2» sí descarta.
  let m = t.match(/\bf\.?m\.?\s*-?\s*(\d{2,3}\.\d)(?!\d|\.\d)/) || t.match(/(?<![\d.])(\d{2,3}\.\d)\s*(?:fm|f\.m|mhz)/) || t.match(/(?<![\d.])(\d{2,3}\.\d)(?!\d|\.\d)/);
  if (m && +m[1] >= 87.5 && +m[1] <= 108) return `FM ${(+m[1]).toFixed(1)}`;
  m = t.match(/\ba\.?m\.?\s*-?\s*(\d{3,4})\b/) || t.match(/\b(\d{3,4})\s*(?:a\.?m\b|khz)/);
  if (m && +m[1] >= 530 && +m[1] <= 1710) return `AM ${+m[1]}`;
  m = url.match(/streamtheworld\.com\/.*\/(AM|FM)(\d{3,4})(?=[_.]|$|AAC)/i);
  if (m) {
    const f = m[1].toUpperCase() === 'FM' ? +m[2] / 10 : +m[2];
    if (m[1].toUpperCase() === 'FM' ? f >= 87.5 && f <= 108 : f >= 530 && f <= 1710) return m[1].toUpperCase() === 'FM' ? `FM ${f.toFixed(1)}` : `AM ${f}`;
  }
  return undefined;
}

const COUNTRY_TAG = /^(argentina|brasil|brazil|chile|per[uú]|uruguay|paraguay|bolivia|latin ?america|latinoam[eé]rica|south america|español|spanish|portugu[eê]s|portuguese)$/i;

const round = (x) => (x === null || x === undefined ? undefined : Math.round(x * 1e4) / 1e4);

async function build(cc) {
  const raw = await fetchAll(cc);
  const seen = new Set();
  const stations = [];
  for (const s of raw) {
    const url = s.url_resolved || s.url;
    const name = s.name.trim().replace(/\s+/g, ' ');
    if (!s.lastcheckok || !/^https?:\/\//.test(url) || !name) continue;
    const key = `${name.toLowerCase()}|${url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Sin las etiquetas que repiten el país, la provincia, la frecuencia o el nombre (no ayudan a elegir).
    const state = (s.state ?? '').toLowerCase();
    const tags = s.tags
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && !COUNTRY_TAG.test(x) && !/^[\d.,]+( ?(fm|am|mhz|khz))?$/i.test(x) && !(state && state.includes(x.toLowerCase())) && !name.toLowerCase().includes(x.toLowerCase()))
      .slice(0, 4)
      .join(', ');
    const f = dial(`${name} ${s.tags}`, s.url);
    stations.push({
      id: s.stationuuid,
      n: name,
      u: url,
      ...(f ? { f } : {}),
      ...(tags ? { t: tags } : {}),
      ...(genres(`${tags} ${name}`) ? { g: genres(`${tags} ${name}`) } : {}),
      ...(s.state ? { s: s.state.trim() } : {}),
      ...(s.geo_lat !== null && s.geo_long !== null ? { lat: round(s.geo_lat), lon: round(s.geo_long) } : {}),
      ...(s.bitrate ? { b: s.bitrate } : {}),
      ...(s.hls ? { h: 1 } : {}),
    });
    if (stations.length >= MAX) break;
  }
    // Con la hora: si se regenera el mismo día, la app igual nota que es más nueva (compara el texto de la fecha).
  const out = { generatedAt: new Date().toISOString().slice(0, 16), source: 'Radio Browser (radio-browser.info), dominio público', country: cc, stations };
  writeFileSync(join(OUT, `radio-${cc}.json`), JSON.stringify(out));
  console.log(`${cc}: ${stations.length} emisoras de ${raw.length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const cc of COUNTRIES) await build(cc);
}
