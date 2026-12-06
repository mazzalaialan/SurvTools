/**
 * Boletines de tsunami del Pacific Tsunami Warning Center (PTWC, NOAA/NWS): los «Tsunami Threat
 * Message» para el Pacífico (producto WEPA40), que nombran los países amenazados y la altura de ola
 * prevista. Es la vía para Chile, Perú, Ecuador y Colombia: el SHOA y el SNAM tienen captcha y el
 * SHN no publica boletines (docs/investigaciones/alertas-nuevas.md). Gobierno de EE. UU. (dominio
 * público); crédito «NOAA/NWS Pacific Tsunami Warning Center».
 *
 * Cómo se lee:
 * - El feed Atom (PHEBAtom.xml) trae solo el ÚLTIMO producto del centro, que puede ser el de Guam,
 *   Samoa o Hawái y no el del Pacífico. Se usa solo para enterarse del número de evento.
 * - Con ese número se piden los mensajes del Pacífico del evento, uno tras otro
 *   (/events/PHEB/AAAA/MM/DD/<evento>/<n>/WEPA40/WEPA40.txt), hasta que el siguiente todavía no
 *   existe (el servidor contesta 403). Vale el último.
 * - El CAP de cada mensaje no sirve para esto: el primer mensaje de Panamá (2026-10-09) nombraba
 *   solo a Colombia en el CAP y a nueve países en el texto. Se lee el texto.
 */

export const PTWC_BASE = 'https://www.tsunami.gov';
export const PTWC_ATOM = `${PTWC_BASE}/events/xml/PHEBAtom.xml`;

/**
 * Nivel de amenaza de un país: 1 = olas peligrosas posibles sin pronóstico todavía, o de 0,3 a 1 m;
 * 2 = de 1 a 3 m; 3 = más de 3 m. Lo de menos de 0,3 m no es amenaza y no se guarda.
 */
export type TsunamiLevel = 1 | 2 | 3;

export interface TsunamiThreat {
  /** Como lo escribe el boletín: «CHILE», «PERU», «WALLIS AND FUTUNA». */
  country: string;
  level: TsunamiLevel;
  /** Primer mensaje: «olas peligrosas posibles», sin altura pronosticada. */
  possible?: boolean;
  /** «Costas a menos de N km del epicentro». */
  withinKm?: number;
}

export interface TsunamiEta {
  place: string;
  region: string;
  lat: number;
  lon: number;
  /** ms */
  at: number;
}

export interface TsunamiBulletin {
  eventId: string;
  number: number;
  /** ms */
  issuedAt: number;
  /** «Final tsunami threat message» o «ya no hay amenaza». */
  final: boolean;
  magnitude?: number;
  lat?: number;
  lon?: number;
  location: string;
  threats: TsunamiThreat[];
  etas: TsunamiEta[];
  url: string;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Eventos que nombra el feed: fecha (AAAA/MM/DD) y número. */
export function parsePtwcAtom(xml: string): { date: string; eventId: string }[] {
  const out = new Map<string, string>();
  for (const m of xml.matchAll(/\/events\/PHEB\/(\d{4}\/\d{2}\/\d{2})\/(\d+)\/\d+\/[A-Z0-9]+\//g)) out.set(m[2]!, m[1]!);
  return [...out].map(([eventId, date]) => ({ date, eventId }));
}

export const bulletinUrl = (date: string, eventId: string, n: number) => `${PTWC_BASE}/events/PHEB/${date}/${eventId}/${n}/WEPA40/WEPA40.txt`;

/** Lista de países de un renglón del boletín: «PANAMA... COLOMBIA... EL SALVADOR AND MEXICO». */
function countryList(text: string): string[] {
  const parts = text
    .replace(/\.\s*$/, '')
    .split(/\.\.\./)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.flatMap((p, i) => {
    // «... AND WALLIS AND FUTUNA»: el AND del principio es el de la lista; el resto es el nombre.
    if (p.startsWith('AND ')) return [p.slice(4).trim()];
    // «... EL SALVADOR AND MEXICO»: el último renglón sin puntos suspensivos antes del AND.
    if (i === parts.length - 1 && parts.length > 1 && / AND /.test(p)) {
      const at = p.indexOf(' AND ');
      return [p.slice(0, at).trim(), p.slice(at + 5).trim()];
    }
    return [p];
  });
}

/** Una sección del boletín: lo que hay entre su título (subrayado con guiones) y el título siguiente. */
function section(text: string, title: RegExp): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l, i) => title.test(l.trim()) && /^-{3,}/.test(lines[i + 1]?.trim() ?? ''));
  if (start < 0) return '';
  const out: string[] = [];
  for (let i = start + 2; i < lines.length; i++) {
    if (/^-{3,}$/.test(lines[i + 1]?.trim() ?? '') && lines[i]!.trim() && !/^-+$/.test(lines[i]!.trim())) break;
    out.push(lines[i]!);
  }
  return out.join('\n');
}

/** Viñetas («  * ...») de una sección, cada una en un solo renglón. */
const bullets = (s: string) =>
  s
    .split(/\n\s*\*\s+/)
    .map((b) => b.replace(/^\s*\*\s+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

function threatLevel(b: string): { level: TsunamiLevel | 0; possible?: boolean } | null {
  if (/GREATER THAN 3 METERS/.test(b)) return { level: 3 };
  if (/\b1 TO 3 METERS/.test(b)) return { level: 2 };
  if (/0\.3 TO 1 METERS?/.test(b)) return { level: 1 };
  if (/LESS THAN 0\.3 METERS?/.test(b)) return { level: 0 };
  if (/HAZARDOUS TSUNAMI WAVES/.test(b)) return { level: 1, possible: true };
  return null;
}

export function parseWepa40(text: string, eventId: string, url: string): TsunamiBulletin | null {
  const t = text.replace(/\r/g, '').toUpperCase();
  const number = Number(/TSUNAMI MESSAGE NUMBER\s+(\d+)/.exec(t)?.[1]);
  const issue = /^\s*(\d{3,4}) UTC \w{3} ([A-Z]{3}) (\d{1,2}) (\d{4})\s*$/m.exec(t);
  if (!number || !issue) return null;
  const hhmm = issue[1]!.padStart(4, '0');
  const year = Number(issue[4]);
  const issuedAt = Date.UTC(year, MONTHS.indexOf(issue[2]!), Number(issue[3]), Number(hhmm.slice(0, 2)), Number(hhmm.slice(2)));

  const params = section(t, /^PRELIMINARY EARTHQUAKE PARAMETERS/);
  const mag = /MAGNITUDE\s+(\d+(?:\.\d+)?)/.exec(params);
  const coord = /COORDINATES\s+([\d.]+)\s+(NORTH|SOUTH)\s+([\d.]+)\s+(EAST|WEST)/.exec(params);
  const location = /LOCATION\s+(.+)/.exec(params)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';

  const forecast = section(t, /^TSUNAMI THREAT FORECAST/);
  const final = /FINAL TSUNAMI THREAT MESSAGE/.test(t) || /NO LONGER A TSUNAMI THREAT/.test(forecast);
  const byCountry = new Map<string, TsunamiThreat>();
  if (!final) {
    for (const b of bullets(forecast)) {
      const lvl = threatLevel(b);
      const list = /COASTS? OF (.+)$/.exec(b)?.[1];
      if (!lvl || !lvl.level || !list) continue;
      const within = /WITHIN (\d+) KM/.exec(b);
      for (const country of countryList(list)) {
        const before = byCountry.get(country);
        if (before && before.level >= lvl.level) continue;
        byCountry.set(country, { country, level: lvl.level, ...(lvl.possible ? { possible: true } : {}), ...(within ? { withinKm: Number(within[1]) } : {}) });
      }
    }
  }

  const etas: TsunamiEta[] = [];
  for (const m of t.matchAll(/^[ \t]*(\S.*?\S)[ \t]{2,}(\S.*?\S)[ \t]{2,}([\d.]+)([NS])[ \t]+([\d.]+)([EW])[ \t]+(\d{4})[ \t]+(\d{2})\/(\d{2})[ \t]*$/gm)) {
    const [, place, region, la, ns, lo, ew, hm, mo, day] = m;
    etas.push({
      place: place!,
      region: region!,
      lat: Number(la) * (ns === 'S' ? -1 : 1),
      lon: Number(lo) * (ew === 'W' ? -1 : 1),
      // Si el boletín sale en diciembre y la llegada es en enero, es del año siguiente.
      at: Date.UTC(Number(mo) < MONTHS.indexOf(issue[2]!) + 1 ? year + 1 : year, Number(mo) - 1, Number(day), Number(hm!.slice(0, 2)), Number(hm!.slice(2))),
    });
  }

  return {
    eventId,
    number,
    issuedAt,
    final,
    ...(mag ? { magnitude: Number(mag[1]) } : {}),
    ...(coord ? { lat: Number(coord[1]) * (coord[2] === 'SOUTH' ? -1 : 1), lon: Number(coord[3]) * (coord[4] === 'WEST' ? -1 : 1) } : {}),
    location,
    threats: [...byCountry.values()],
    etas,
    url,
  };
}

interface Tracked {
  date: string;
  /** Próximo mensaje a pedir. */
  next: number;
  seenAt: number;
  latest?: TsunamiBulletin;
}

/**
 * Sigue los eventos que nombró el feed durante un día: en cada vuelta pide los mensajes nuevos de
 * cada uno. Vive en memoria: si el servidor se reinicia, vuelve a pedir desde el 1 (los avisos ya
 * mandados quedan en hazard_notices y no se repiten).
 */
export class PtwcTracker {
  private events = new Map<string, Tracked>();
  private fetchImpl: typeof fetch;
  private keepMs: number;
  private maxPerTick: number;
  constructor(fetchImpl: typeof fetch = fetch, keepMs = 24 * 3_600_000, maxPerTick = 10) {
    this.fetchImpl = fetchImpl;
    this.keepMs = keepMs;
    this.maxPerTick = maxPerTick;
  }

  private async get(url: string): Promise<string | null> {
    const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg (servidor propio)' } });
    // El mensaje siguiente todavía no existe: el servidor contesta 403 (o 404).
    if (res.status === 403 || res.status === 404) return null;
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.text();
  }

  /** Lee el feed y los mensajes nuevos; devuelve el último boletín de cada evento seguido. */
  async tick(now = Date.now()): Promise<TsunamiBulletin[]> {
    const atom = await this.get(PTWC_ATOM);
    if (atom === null) throw new Error(`${PTWC_ATOM}: sin acceso`);
    for (const { date, eventId } of parsePtwcAtom(atom)) if (!this.events.has(eventId)) this.events.set(eventId, { date, next: 1, seenAt: now });
    for (const [id, ev] of this.events) {
      if (now - ev.seenAt > this.keepMs) {
        this.events.delete(id);
        continue;
      }
      for (let i = 0; i < this.maxPerTick; i++) {
        const url = bulletinUrl(ev.date, id, ev.next);
        const text = await this.get(url);
        if (text === null) break;
        const b = parseWepa40(text, id, url);
        if (b && (!ev.latest || b.number >= ev.latest.number)) ev.latest = b;
        ev.next++;
      }
    }
    return [...this.events.values()].flatMap((e) => (e.latest && now - e.latest.issuedAt <= this.keepMs ? [e.latest] : []));
  }
}
