// Catálogo de emisoras por internet de Radio AM/FM (etapa 2, pedido del dueño, 2026-12-17): un archivo por país, `data/radio-<país>.json`.
// Fuente: Radio Browser (https://www.radio-browser.info), directorio comunitario; «Data license: public domain» (verificado el 2026-12-17 en
// su página principal). Se guarda el crédito igual, en el archivo y en docs/FUENTES-DE-DATOS.md.
// Solo las que pasaron la última verificación de Radio Browser. Las http suenan solo en la APK (RadioService, etapa 3); la web las oculta.
// Uso: node tools/radio-data/build.mjs [AR CL ...]   (sin argumentos, todos los países de la app)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registry } from './registry.mjs';

// Con VIKARG_DATA_OUT escribe en la carpeta que sirve el servidor (server/src/data/update-data.sh).
const OUT = process.env.VIKARG_DATA_OUT || join(dirname(fileURLToPath(import.meta.url)), '../../app/public/data');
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
    let res;
    // Hasta 3 intentos: el servidor comunitario a veces contesta 502 un rato.
    for (let tries = 1; ; tries++) {
      res = await fetch(`${API}/${cc}?hidebroken=true&order=clickcount&reverse=true&limit=1000&offset=${offset}`, { headers: { 'User-Agent': 'SurvTools/1.0' } }).catch(() => null);
      if (res?.ok || tries === 3) break;
      await new Promise((r) => setTimeout(r, 10_000 * tries));
    }
    if (!res?.ok) throw new Error(`${cc}: HTTP ${res?.status ?? 'sin respuesta'}`);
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

const fold = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STOP = new Set(['radio', 'radios', 'fm', 'am', 'web', 'online', 'tv', 'the', 'de', 'da', 'do', 'dos', 'das', 'la', 'el', 'los', 'las', 'del', 'y', 'e', 'en', 'mhz', 'khz', 'oficial', 'stereo', 'estereo', 'digital', 'sat', 'hd']);
/** Palabras de empresa del registro («Sistema Maior de Comunicação», «Fundação…», «Empresa…»): no sirven para reconocer una emisora. */
const CORP = new Set(['sistema', 'comunicacao', 'comunicacoes', 'comunicaciones', 'comunicacion', 'fundacao', 'fundacion', 'empresa', 'sociedade', 'sociedad', 'televisao', 'television', 'radiodifusao', 'radiodifusion', 'radiodifusora', 'asociacion', 'associacao', 'emprendedores', 'producoes', 'grupo', 'rede', 'red', 'comercial', 'ltda', 'sac', 'eirl', 'radiofonica', 'emissora', 'emisora', 'stereo', 'estereo', 'mhz', 'cidade', 'ciudad', 'nova', 'nueva']);
/** El nombre sin «radio», signos ni tildes: «Radio 10» → «10», «Rádio Gaúcha» → «gaucha». */
const bare = (x) => fold(x).replace(/\b(radio|radios|fm|am)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (x) => fold(x).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
/** Los departamentos de Perú que Radio Browser trae en quechua, para que coincidan con el registro y se agrupen juntos. */
const STATE_ALIAS = { hunin: 'Junín', amarumayu: 'Madre de Dios', apurimaq: 'Apurímac', qusqu: 'Cusco', 'san martin': 'San Martín', 'huanuco': 'Huánuco' };
/** Señal distintiva en el nombre o las etiquetas: ZYD823 (Brasil), OCZ-4V (Perú), XQB-148 (Chile), CX58 (Uruguay), ZPV343 (Paraguay). */
const CALLSIGN = /\b(Z[YVZ][A-Z]-?\d{3}|O[ABC][A-Z0-9]-?\d[A-Z]?|X[QR][A-Z]-?\d{2,3}|C[XV]-?\d{1,3}|ZP[A-Z]-?\d{2,3})\b/gi;
const sign = (x) => x.toUpperCase().replace(/[-\s]/g, '');
const NEAR_KM = 120;
function km(a, b) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}

/**
 * Cruza el catálogo con el registro oficial. Con la misma señal distintiva, o con la misma frecuencia en la misma provincia (y cerca, si
 * las dos tienen lugar), es la misma emisora: no se repite. A las que no tienen frecuencia se les pone solo si el nombre coincide con
 * una sola del registro en la provincia (todas sus palabras en el nombre o la localidad de esa). Las del registro que quedan se suman
 * como emisoras «solo por el dial» (sin dirección de internet). Prefiere no poner una frecuencia antes que poner una equivocada.
 */
export function merge(stations, reg, log) {
  const used = new Set();
  const byState = new Map();
  for (const r of reg) {
    const k = fold(r.s);
    if (!byState.has(k)) byState.set(k, []);
    byState.get(k).push(r);
  }
  const bySign = new Map(reg.filter((r) => r.c).map((r) => [sign(r.c), r]));
  const manual = reg.filter((r) => r.m);
  let filled = 0;
  for (const s of stations) {
    const signs = [...`${s.n} ${s.t ?? ''}`.matchAll(CALLSIGN)].map((m) => sign(m[1]));
    const bySignal = signs.map((c) => bySign.get(c)).find(Boolean);
    if (bySignal) {
      used.add(bySignal);
      if (!s.f) (s.f = bySignal.f), filled++, log?.(s, bySignal, 'señal');
      continue;
    }
    // Las de la lista a mano (`m`, emisoras grandes de nombre único) valen en todo el país: el catálogo muchas veces no dice la provincia.
    const cand = [...(byState.get(fold(s.s ?? '')) ?? []), ...manual.filter((r) => fold(r.s) !== fold(s.s ?? ''))].filter(
      (r) => !(s.lat !== undefined && r.lat !== undefined && km(s, r) > NEAR_KM),
    );
    if (s.f) {
      // La misma frecuencia se repite en ciudades lejanas del mismo estado: si hay varias, solo la que comparte una palabra del nombre.
      const same = cand.filter((r) => r.f === s.f);
      const named = same.filter((r) => words(r.n).some((x) => !CORP.has(x) && words(s.n).includes(x)));
      for (const r of same.length === 1 ? same : named) used.add(r);
      continue;
    }
    const w = [...new Set(words(s.n))];
    if (!w.length) continue;
    // «Rádio Inconfidência AM» no es la FM 100.9 de la misma empresa.
    const band = /\bam\b/.test(fold(s.n)) ? 'AM' : /\bfm\b/.test(fold(s.n)) ? 'FM' : null;
    const hits = cand.filter((r) => {
      if (band && !r.f.startsWith(band)) return false;
      if (bare(r.n) === bare(s.n)) return true; // el mismo nombre («Radio 10» y «Radio 10»)
      const name = words(r.n).filter((x) => !CORP.has(x));
      const all = new Set([...name, ...words(r.l)]);
      if (!w.every((x) => all.has(x))) return false;
      // Un número del dial en el nombre («Mega 94», «105 FM») tiene que ser el de esa frecuencia; y si el registro nombra otra, no.
      const fr = r.f.split(' ')[1];
      if (w.some((x) => /^\d{2,3}$/.test(x) && +x >= 87 && +x <= 108 && Math.floor(+fr) !== +x)) return false;
      const other = r.n.match(/(\d{2,3})[,.](\d)/);
      if (other && `${other[1]}.${other[2]}` !== fr) return false;
      // Dos palabras propias en común, o el nombre entero («Radio Haragano» y «Haragano»); una sola palabra suelta no alcanza.
      const common = w.filter((x) => name.includes(x) && !/^\d+$/.test(x));
      // Con una sola palabra («Gazeta», «Cultura») hay muchas en un estado: hace falta además el lugar, en el nombre o a menos de 30 km.
      const state = fold(r.l) === fold(r.s) ? [] : words(r.s); // la ciudad de São Paulo cuenta; «Goiás» en «Bela Vista de Goiás», no
      const here = words(r.l).some((x) => w.includes(x) && !state.includes(x)) || (s.lat !== undefined && r.lat !== undefined && km(s, r) < 30);
      return common.length >= 2 || (common.length === 1 && name.length === 1 && (here || r.m));
    });
    const freqs = new Set(hits.map((r) => r.f));
    if (freqs.size === 1) {
      s.f = hits[0].f;
      filled++;
      log?.(s, hits[0], 'nombre');
      for (const r of hits) used.add(r);
    }
  }
  const seen = new Set();
  const dialOnly = [];
  for (const r of reg) {
    const id = `reg-${r.c ? sign(r.c) : fold(`${r.f}-${r.l}-${r.n}`).replace(/[^a-z0-9]+/g, '-')}`;
    if (used.has(r) || seen.has(id)) continue;
    seen.add(id);
    dialOnly.push({ id, n: r.n, f: r.f, l: r.l, s: r.s, ...(r.lat !== undefined ? { lat: r.lat, lon: r.lon } : {}) });
  }
  return { stations: [...stations, ...dialOnly], filled, matched: used.size, added: dialOnly.length };
}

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
      ...(s.state ? { s: STATE_ALIAS[fold(s.state.trim())] ?? s.state.trim() } : {}),
      ...(s.geo_lat !== null && s.geo_long !== null ? { lat: round(s.geo_lat), lon: round(s.geo_long) } : {}),
      ...(s.bitrate ? { b: s.bitrate } : {}),
      ...(s.hls ? { h: 1 } : {}),
    });
    if (stations.length >= MAX) break;
  }
  const reg = await registry(cc);
  let all = stations;
  if (reg) {
    const m = merge(stations, reg.list);
    all = m.stations;
    console.log(`${cc}: registro ${reg.list.length}; frecuencia puesta a ${m.filled}, ya estaban ${m.matched}, sumadas ${m.added} solo por el dial`);
  }
  // Una sola forma por provincia: los registros vienen sin tildes («Junin», «Rio Negro») y Radio Browser con. Queda la que tiene tildes.
  const best = new Map();
  for (const x of all) {
    if (!x.s) continue;
    const k = fold(x.s);
    const accents = (v) => (v.match(/[^\x00-\x7f]/g) ?? []).length;
    if (!best.has(k) || accents(x.s) > accents(best.get(k))) best.set(k, x.s);
  }
  for (const x of all) if (x.s) x.s = best.get(fold(x.s));
  // Con la hora: si se regenera el mismo día, la app igual nota que es más nueva (compara el texto de la fecha).
  const out = {
    generatedAt: new Date().toISOString().slice(0, 16),
    source: 'Radio Browser (radio-browser.info), dominio público',
    ...(reg ? { registry: { source: reg.source, url: reg.url, date: reg.date ?? new Date().toISOString().slice(0, 10) } } : {}),
    country: cc,
    stations: all,
  };
  writeFileSync(join(OUT, `radio-${cc}.json`), JSON.stringify(out));
  console.log(`${cc}: ${stations.length} emisoras de ${raw.length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const cc of COUNTRIES) await build(cc);
}
