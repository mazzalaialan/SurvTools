import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { GEOREF } from '../address/georef.ts';
import { localParts } from '../time.ts';
import { historyPath, JUJUY_PAGE, JUJUY_TOWNS } from './history.ts';
import { currentMonths } from './month.ts';

/**
 * Farmacias de turno «solo hoy» con conexión (pendiente 22, etapa 4; docs/investigaciones/farmacias-de-turno.md). Hay ciudades cuyo
 * Colegio publica solo la lista del día, sin calendario: La Plata, Mar del Plata y Batán, Berazategui, Neuquén, Gualeguaychú y 16 localidades de Jujuy (con
 * coordenadas). El servidor ya guarda esa página
 * una vez por día (history.ts); acá se lee, se ubica cada farmacia (La Plata trae las coordenadas; las otras, con Georef) y se arma un
 * calendario de **un solo día** con la misma forma que los de la app (`DutyScheme` de app/src/modules/emergency/pharmacyDuty.ts): un turno,
 * `days` con esa fecha y nada más. Así la app lo suma a los suyos sin lógica nueva, y sin conexión lo muestra solo mientras sea el turno de
 * ese día (nunca una lista vieja).
 *
 * Una consulta por fuente y por día (la del histórico); la lista armada queda en `<dataDir>/pharmacy-today/<fuente>.json` y la ubicación de
 * cada dirección, en `<dataDir>/pharmacy-today/geocode.json`, para no volver a pedirla.
 */

export interface DutyPharmacy {
  name: string;
  address: string;
  phone?: string;
  lat?: number;
  lon?: number;
}

export interface TodaySource {
  id: string;
  city: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  /** Partido o departamento, para Georef. */
  department: string;
  /** Provincia, para Georef (por defecto, Buenos Aires). */
  province?: string;
  source: string;
  /** La página que ve la persona (el enlace de la app). */
  page: string;
  changeHour: number;
  /** Lee la página guardada: la fecha que dice (si la dice), las farmacias de turno y las abiertas siempre (`allDay`). */
  parse: (html: string) => { date?: string; pharmacies: DutyPharmacy[]; allDay?: DutyPharmacy[] };
}

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

const decode = (h: string) =>
  h
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á')
    .replace(/&eacute;/g, 'é')
    .replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó')
    .replace(/&uacute;/g, 'ú')
    .replace(/&ntilde;/g, 'ñ')
    .replace(/&Ntilde;/g, 'Ñ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&');
const text = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** «ANGELUCCI» → «Angelucci»; deja las siglas cortas («SCS») como vienen. */
function title(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|El|E)\b/g, (w) => w.toLowerCase())
    .replace(/\b(Scs|Srl|Sa|Sca|Ii|Iii|Iv)\b/g, (w) => w.toUpperCase())
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());
}
// «NUEVA FARMACIA GORRITI» ya dice farmacia: no se le antepone otra vez.
const farmacia = (name: string) => (/^fcia\b|\bfarmacia\b/i.test(name) ? title(name.replace(/^fcia\.?\s*/i, 'Farmacia ')) : `Farmacia ${title(name)}`);
const dmyToIso = (d: string, m: string, y: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;

/** La Plata: filas `div.tr` con farmacia, dirección, zona, teléfono y el enlace al mapa con las coordenadas. */
export function parseLaPlata(html: string): { pharmacies: DutyPharmacy[] } {
  const pharmacies: DutyPharmacy[] = [];
  for (const row of html.split('<div class="tr">').slice(1)) {
    const cells = [...row.matchAll(/<div class="td">([\s\S]*?)<\/div>/g)].map((m) => m[1] ?? '');
    const field = (label: string) => text(cells.find((c) => new RegExp(`<span>${label}</span>`).test(decode(c))) ?? '').replace(new RegExp(`^${label}\\s*`), '');
    const name = field('Farmacia');
    const address = field('Dirección');
    if (!name || !address) continue;
    const zone = field('Zona');
    const phone = field('Teléfono');
    const at = row.match(/destination=(-?\d+\.\d+),(-?\d+\.\d+)/);
    pharmacies.push({
      name: farmacia(name),
      address: zone && !/^la plata$/i.test(zone) ? `${address} (${zone})` : address,
      ...(phone && phone !== '-' ? { phone } : {}),
      ...(at ? { lat: Number(at[1]), lon: Number(at[2]) } : {}),
    });
  }
  return { pharmacies };
}

/** Mar del Plata: tabla `#tabfarhoy` (farmacia, domicilio, teléfono) y la fecha en el título («el día 11/12/2026 a partir de las 9 hs»). */
export function parseMarDelPlata(html: string): { date?: string; pharmacies: DutyPharmacy[] } {
  const d = decode(html).match(/el d[ií]a (\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const body = html.split('<tbody')[1] ?? '';
  const pharmacies: DutyPharmacy[] = [];
  for (const row of body.split('<tr').slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1] ?? ''));
    const [name, address, phone] = cells;
    if (!name || !address) continue;
    pharmacies.push({ name: farmacia(name), address: title(address), ...(phone && phone !== '-' ? { phone } : {}) });
  }
  return { ...(d ? { date: dmyToIso(d[1]!, d[2]!, d[3]!) } : {}), pharmacies };
}

/** Berazategui: tarjetas `article.tarjeta` con nombre, dirección y «Teléfono:». */
export function parseBerazategui(html: string): { pharmacies: DutyPharmacy[] } {
  const pharmacies: DutyPharmacy[] = [];
  for (const card of html.split('<article class="tarjeta">').slice(1)) {
    const name = text(card.match(/tarjeta-nombre">([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const datos = [...card.matchAll(/<div class="dato">[\s\S]*?<\/svg>\s*<div>([\s\S]*?)<\/div>/g)].map((m) => text(m[1] ?? ''));
    const address = datos.find((x) => !/^(Teléfono|Whatsapp):/i.test(x)) ?? '';
    const phone = (datos.find((x) => /^Teléfono:/i.test(x)) ?? '').replace(/^Teléfono:\s*/i, '');
    if (!name || !address) continue;
    pharmacies.push({ name: farmacia(name), address, ...(phone && phone !== '-' ? { phone } : {}) });
  }
  return { pharmacies };
}

const MONTH_NUM: Record<string, number> = Object.fromEntries(
  ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'].map((m, i) => [m, i + 1]),
);

/**
 * Jujuy (turnosjujuy.com.ar): la fecha («viernes, 11 de diciembre de 2026») y la tabla de escritorio (el `tbody`; abajo la página repite
 * las mismas farmacias en tarjetas para el celular), con farmacia, dirección, teléfono, estado y el enlace al mapa con las coordenadas.
 * «Permanente» es una farmacia abierta siempre: va en `allDay`.
 */
export function parseJujuy(html: string): { date?: string; pharmacies: DutyPharmacy[]; allDay: DutyPharmacy[] } {
  const d = decode(html).match(/(\d{1,2}) de ([a-z]+) de (\d{4})/i);
  const month = d ? MONTH_NUM[d[2]!.toLowerCase()] : undefined;
  const body = html.split('<tbody')[1]?.split('</tbody>')[0] ?? '';
  const pharmacies: DutyPharmacy[] = [];
  const allDay: DutyPharmacy[] = [];
  for (const row of body.split('<tr').slice(1)) {
    const name = text(row.match(/fw-bold text-dark">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const address = text(row.match(/fa-map-marker-alt[^>]*><\/i>([\s\S]*?)<\/div>/)?.[1] ?? '');
    const phone = text(row.match(/fa-phone[^>]*><\/i>([\s\S]*?)<\/div>/)?.[1] ?? '');
    const at = row.match(/maps\?q=(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (!name || !address) continue;
    const p: DutyPharmacy = {
      name: farmacia(name),
      address: title(address.replace(/\bN\s*[º°]\s*/gi, '').replace(/^AVDA?\.\s*/i, 'Av. ')).replace(/^Av\.\s*/, 'Av. '),
      ...(phone && phone !== '-' ? { phone } : {}),
      ...(at ? { lat: Number(at[1]), lon: Number(at[2]) } : {}),
    };
    (/Permanente/i.test(row) ? allDay : pharmacies).push(p);
  }
  return { ...(d && month ? { date: dmyToIso(d[1]!, String(month), d[3]!) } : {}), pharmacies, allDay };
}

/** Los renglones de texto de un trozo de página (sin scripts, estilos ni dibujos). */
const lines = (h: string) =>
  decode(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#8211;/g, '-'))
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/**
 * Neuquén capital: «Farmacias de turno para el día 10/12/2026» y, debajo, por farmacia: nombre, dirección y teléfonos («0299-4422027 -
 * 2994131649»: el primero).
 */
export function parseNeuquen(html: string): { date?: string; pharmacies: DutyPharmacy[] } {
  const i = html.lastIndexOf('Farmacias de turno para');
  if (i < 0) return { pharmacies: [] };
  const ls = lines(html.slice(i, i + 40_000));
  const d = ls[0]!.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const pharmacies: DutyPharmacy[] = [];
  for (let k = 1; k + 2 < ls.length + 1 && ls[k]; k += 3) {
    const [name, address, phone] = [ls[k]!, ls[k + 1] ?? '', ls[k + 2] ?? ''];
    if (!/^[\p{Lu}\d .'-]+$/u.test(name) || !/\d/.test(address) || !/^\d[\d\s-]{6,}$/.test(phone)) break;
    pharmacies.push({ name: farmacia(name), address: address.replace(/\s*N\s*[°º]\s*/g, ' '), phone: phone.split(/\s+-\s+/)[0]!.trim() });
  }
  return { ...(d ? { date: dmyToIso(d[1]!, d[2]!, d[3]!) } : {}), pharmacies };
}

/**
 * Gualeguaychú: bloques «Hoy (hasta las 8am)» y «Mañana (desde las 8am)», con `<h2>` nombre, dirección (enlace al mapa) y teléfono. La
 * página aclara que el turno va de las 8 del día a las 8 del siguiente: «Hoy» es el turno del día en que se lee (después de que la
 * actualizan, a media mañana; por eso se guarda al mediodía). Sin fecha en la página.
 */
export function parseGualeguaychu(html: string): { pharmacies: DutyPharmacy[] } {
  const start = html.search(/<h4>\s*Hoy/);
  const end = html.search(/<h4>\s*Ma[ñn]ana/);
  if (start < 0) return { pharmacies: [] };
  const block = html.slice(start, end > start ? end : undefined);
  const pharmacies: DutyPharmacy[] = [];
  for (const card of block.split(/<h2>/).slice(1)) {
    const name = text(card.split('</h2>')[0] ?? '');
    const address = text(card.match(/fa-map-marker[^>]*><\/i>([\s\S]*?)<\/a>/)?.[1] ?? '');
    const phone = text(card.match(/fa-phone[^>]*><\/i>([\s\S]*?)<\/(?:a|p)>/)?.[1] ?? '');
    if (!name || !address) continue;
    pharmacies.push({ name: farmacia(name), address, ...(phone ? { phone: /^\d{6}$/.test(phone) ? `03446 ${phone}` : phone } : {}) });
  }
  return { pharmacies };
}

export const TODAY_SOURCES: TodaySource[] = [
  {
    id: 'la-plata',
    city: 'La Plata',
    center: { lat: -34.9214, lon: -57.9545 },
    radiusKm: 14,
    department: 'La Plata',
    source: 'Colegio de Farmacéuticos de La Plata',
    page: 'https://www.colfarmalp.org.ar/turnos-la-plata/',
    changeHour: 8.5,
    parse: parseLaPlata,
  },
  {
    id: 'mar-del-plata',
    city: 'Mar del Plata y Batán',
    center: { lat: -38.0055, lon: -57.5426 },
    radiusKm: 15,
    department: 'General Pueyrredón',
    source: 'Colegio de Farmacéuticos de General Pueyrredon',
    page: 'http://www.colfarmamdp.com.ar/',
    changeHour: 9,
    parse: parseMarDelPlata,
  },
  {
    id: 'berazategui',
    city: 'Berazategui',
    center: { lat: -34.7651, lon: -58.2128 },
    radiusKm: 8,
    department: 'Berazategui',
    source: 'Municipio de Berazategui (lista del Colegio de Farmacéuticos)',
    page: 'https://berazategui.gob.ar/farmacias_web/prueba.php',
    changeHour: 8.5,
    parse: parseBerazategui,
  },
  {
    id: 'neuquen',
    city: 'Neuquén',
    center: { lat: -38.9513, lon: -68.0591 },
    radiusKm: 8,
    department: 'Confluencia',
    province: 'Neuquén',
    source: 'Municipalidad de Neuquén',
    page: 'https://www.neuquencapital.gov.ar/farmacias-de-la-ciudad/',
    changeHour: 8,
    parse: parseNeuquen,
  },
  {
    id: 'gualeguaychu',
    city: 'Gualeguaychú',
    center: { lat: -33.0078, lon: -58.511 },
    radiusKm: 5,
    department: 'Gualeguaychú',
    province: 'Entre Ríos',
    source: 'Municipalidad de Gualeguaychú (Círculo Farmacéutico Gualeguaychú)',
    page: 'https://gualeguaychu.gov.ar/farmaciasdeturno',
    changeHour: 8,
    parse: parseGualeguaychu,
  },
  ...JUJUY_TOWNS.map((t) => ({
    id: `jujuy-${t.id}`,
    city: t.city,
    center: t.center,
    radiusKm: t.radiusKm,
    department: t.city,
    province: 'Jujuy',
    source: 'Colegio Farmacéutico de Jujuy',
    page: JUJUY_PAGE,
    changeHour: 8,
    parse: parseJujuy,
  })),
];

/** La fecha del turno vigente a esa hora: antes de `changeHour` sigue el del día anterior. */
export function dutyDateAt(now: Date, changeHour: number): string {
  const { day, hour } = localParts(now, TIME_ZONE);
  const minutes = Number(new Intl.DateTimeFormat('en', { timeZone: TIME_ZONE, minute: '2-digit' }).format(now));
  if (hour + minutes / 60 >= changeHour) return day;
  const prev = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000);
  return prev.toISOString().slice(0, 10);
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** El calendario de un día con la forma de la app (`DutyScheme`), con `today: true` para que lo diga así. */
export function todayScheme(s: TodaySource, day: string, pharmacies: DutyPharmacy[], fetchedAt: string, allDay: DutyPharmacy[] = []) {
  const [, m, d] = day.split('-').map(Number);
  return {
    id: `today-${s.id}`,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    calendar: `${d} de ${MONTHS[(m ?? 1) - 1]}`,
    validFrom: day,
    validTo: day,
    changeHour: s.changeHour,
    source: s.source,
    sourceUrl: s.page,
    today: true,
    fetchedAt,
    days: { [day]: 1 },
    turns: [pharmacies],
    allDay,
  };
}
export type TodayScheme = ReturnType<typeof todayScheme>;

export type GeocodeFn = (items: { address: string; department: string; province?: string; localidad?: string }[]) => Promise<({ lat: number; lon: number } | null)[]>;

/** Georef (`POST /direcciones`), por defecto en la provincia de Buenos Aires; puede tardar casi un minuto. */
export const georefGeocode: GeocodeFn = async (items) => {
  const body = {
    direcciones: items.map((i) => ({
      direccion: i.address.replace(/N[º°]\s*/g, ''),
      provincia: i.province ?? 'Buenos Aires',
      // Con la localidad censal no hace falta el departamento (y en Río Negro uno tiene varias ciudades con las mismas calles).
      ...(i.localidad ? { localidad_censal: i.localidad } : { departamento: i.department }),
      max: 1,
    })),
  };
  const res = await fetch(`${GEOREF}/direcciones`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`georef ${res.status}`);
  const json = (await res.json()) as { resultados?: { direcciones?: { ubicacion?: { lat: number | null; lon: number | null } }[] }[] };
  return items.map((_, i) => {
    const u = json.resultados?.[i]?.direcciones?.[0]?.ubicacion;
    return u?.lat != null && u.lon != null ? { lat: u.lat, lon: u.lon } : null;
  });
};

const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  return Math.hypot((b.lat - a.lat) * r, (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r)) * 6371;
};

const todayDir = (dir: string) => join(dir, 'pharmacy-today');
const todayFile = (dir: string, id: string) => join(todayDir(dir), `${id}.json`);

/**
 * Arma la lista del día de cada fuente cuya página del turno vigente ya está guardada y que todavía no se armó. Lo que Georef no ubica (o
 * ubica lejos de la ciudad) queda sin coordenadas: la app lo lista igual, sin distancia. Devuelve las fuentes armadas.
 */
export async function prepareToday(dir: string, now: Date, geocode: GeocodeFn = georefGeocode, sources: TodaySource[] = TODAY_SOURCES): Promise<string[]> {
  const done: string[] = [];
  const cacheFile = join(todayDir(dir), 'geocode.json');
  let cache: Record<string, { lat: number; lon: number } | null> = {};
  try {
    cache = JSON.parse(readFileSync(cacheFile, 'utf8')) as typeof cache;
  } catch {
    // Primera vez.
  }
  for (const s of sources) {
    const day = dutyDateAt(now, s.changeHour);
    const page = historyPath(dir, s.id, day);
    if (!existsSync(page)) continue;
    try {
      const prev = JSON.parse(readFileSync(todayFile(dir, s.id), 'utf8')) as TodayScheme;
      if (prev.validFrom === day) continue;
    } catch {
      // No estaba armada.
    }
    const parsed = s.parse(gunzipSync(readFileSync(page)).toString('utf8'));
    // La página dice otra fecha (el sitio no se actualizó o ya pasó al día siguiente): no es la lista de este turno.
    if (parsed.date && parsed.date !== day) continue;
    if (!parsed.pharmacies.length) continue;
    const key = (p: DutyPharmacy) => `${s.department}|${p.address}`;
    const all = [...parsed.pharmacies, ...(parsed.allDay ?? [])];
    const missing = all.filter((p) => p.lat == null && !(key(p) in cache));
    if (missing.length) {
      try {
        const found = await geocode(missing.map((p) => ({ address: p.address, department: s.department, ...(s.province ? { province: s.province } : {}) })));
        missing.forEach((p, i) => (cache[key(p)] = found[i] ?? null));
      } catch {
        // Georef caído: se arma igual, sin ubicar (se reintenta al día siguiente con las que falten).
      }
    }
    const located = (p: DutyPharmacy) => {
      const g = p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : cache[key(p)];
      const { lat: _lat, lon: _lon, ...rest } = p;
      if (!g || distKm(g, s.center) > s.radiusKm + 3) return rest;
      return { ...rest, lat: Number(g.lat.toFixed(5)), lon: Number(g.lon.toFixed(5)) };
    };
    mkdirSync(todayDir(dir), { recursive: true });
    writeFileSync(todayFile(dir, s.id), JSON.stringify(todayScheme(s, day, parsed.pharmacies.map(located), now.toISOString(), (parsed.allDay ?? []).map(located))));
    done.push(s.id);
  }
  mkdirSync(todayDir(dir), { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(cache));
  return done;
}

/** Las listas armadas que son del turno vigente. */
export function currentToday(dir: string, now: Date, sources: TodaySource[] = TODAY_SOURCES): TodayScheme[] {
  const out: TodayScheme[] = [];
  for (const s of sources) {
    try {
      const sch = JSON.parse(readFileSync(todayFile(dir, s.id), 'utf8')) as TodayScheme;
      if (sch.validFrom === dutyDateAt(now, s.changeHour)) out.push(sch);
    } catch {
      // Todavía no hay lista de hoy.
    }
  }
  return out;
}

/** `GET /api/pharmacy/today`: `{ schemes }` con las listas del turno vigente (vacío si no hay ninguna). */
export function pharmacyTodayRoutes(app: FastifyInstance, dir: string, now: () => Date = () => new Date()): void {
  app.get('/api/pharmacy/today', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=600');
    // Más los calendarios del mes (pharmacy/month.ts), que la app usa igual.
    return { schemes: [...currentToday(dir, now()), ...currentMonths(dir, now())] };
  });
}
