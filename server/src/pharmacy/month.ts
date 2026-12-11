import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dutyDateAt, georefGeocode, type DutyPharmacy, type GeocodeFn } from './today.ts';

/**
 * Farmacias de turno de ciudades que publican **el calendario del mes** sin un ciclo fijo (pendiente 22): Río Negro (turnero del Colegio,
 * 24 localidades). No conviene meterlas en la app (habría que publicar una versión por mes): el servidor baja el mes una vez por día
 * (los encargados lo corrigen sobre la marcha), ubica las direcciones con Georef y lo sirve junto con las listas «solo hoy» en
 * `/api/pharmacy/today`, con la forma de un calendario de la app (`days` con cada fecha del mes). La app lo guarda y lo usa sin conexión
 * hasta que termina el mes. Hacia fin de mes también se baja el siguiente, si ya está cargado.
 *
 * Archivos: `<dataDir>/pharmacy-month/<fuente>-<AAAA-MM>.json` (el calendario armado) y la ubicación de cada dirección en
 * `<dataDir>/pharmacy-month/geocode.json`.
 */

export interface MonthSource {
  id: string;
  city: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  province: string;
  /** Departamento para Georef. */
  department: string;
  /** Localidad censal de Georef (más precisa que el departamento, que puede tener varias ciudades). */
  localidad?: string;
  source: string;
  /** La página del mes (`month` = AAAA-MM). */
  url: (month: string) => string;
  /** Lo que ve la persona (el enlace de la app). */
  page: string;
  /** Lee la página del mes: la hora del cambio de turno (si la dice) y las farmacias de cada fecha. */
  parse: (html: string, month: string) => { changeHour?: number; days: Record<string, DutyPharmacy[]> };
}

const decode = (h: string) =>
  h
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&');
const text = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * Turnero de Río Negro (https://colfarrn.org.ar/turnos/index.php?loc=N&m=AAAA-MM): el calendario del mes es una tabla con una celda por
 * día (`<span class="num">25</span>`) y las farmacias de ese día como enlaces «cómo llegar» (`a.farm`) cuyo destino es la dirección
 * («25 de Mayo 813, Viedma, Río Negro, Argentina») o, en algunas, las coordenadas. Arriba dice el horario («Turno de 8:30 a 8:30», «de 8am
 * a 8am»). Sin teléfono en el calendario.
 */
export function parseRioNegro(html: string, month: string): { changeHour?: number; days: Record<string, DutyPharmacy[]> } {
  const days: Record<string, DutyPharmacy[]> = {};
  // «8:30 a 8:30», «8am a 8am», «9.00 hs a 9.00 hs».
  const h = decode(html).match(/Turno de (\d{1,2})(?:[:.](\d{2}))?\s*(?:am|hs?\.?)?\s*a\s*\d/i);
  for (const cell of html.split('<td').slice(1)) {
    const link = cell.match(/[?&](?:amp;)?dia=(\d{4}-\d{2}-\d{2})"><span class="num">\d+<\/span>/);
    if (!link || !link[1]!.startsWith(month)) continue;
    const list: DutyPharmacy[] = [];
    for (const a of cell.matchAll(/<a class="farm"[^>]*href="[^"]*destination=([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const dest = decodeURIComponent(decode(a[1]!).replace(/\+/g, ' '));
      const name = text(a[2]!);
      if (!name) continue;
      const at = dest.match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/);
      list.push({
        name: /^farmacia\b/i.test(name) ? name : `Farmacia ${name}`,
        address: at ? '' : dest.replace(/,\s*[^,]+,\s*R[ií]o Negro,\s*Argentina$/i, '').trim(),
        ...(at ? { lat: Number(at[1]), lon: Number(at[2]) } : {}),
      });
    }
    if (list.length) days[link[1]!] = list;
  }
  return { ...(h ? { changeHour: Number(h[1]) + Number(h[2] ?? 0) / 60 } : {}), days };
}

const RN = 'Colegio de Farmacéuticos de Río Negro';
const rioNegro = (loc: number, id: string, city: string, center: [number, number], radiusKm: number, department: string, localidad?: string): MonthSource => ({
  id: `rio-negro-${id}`,
  city,
  center: { lat: center[0], lon: center[1] },
  radiusKm,
  province: 'Río Negro',
  department,
  ...(localidad ? { localidad } : {}),
  source: RN,
  url: (month) => `https://colfarrn.org.ar/turnos/index.php?loc=${loc}&m=${month}`,
  page: `https://colfarrn.org.ar/turnos/index.php?loc=${loc}`,
  parse: parseRioNegro,
});

/** Las 24 localidades del turnero (código `loc`, localidad censal de Georef). Investigación: farmacias-relevamiento-provincias-2026-12-11.md §A4. */
export const MONTH_SOURCES: MonthSource[] = [
  rioNegro(1, 'allen', 'Allen', [-38.9795, -67.828], 3, 'General Roca', '62042010'),
  rioNegro(50, 'campo-grande', 'Campo Grande', [-38.6833, -68.1667], 3, 'General Roca'),
  rioNegro(8, 'catriel', 'Catriel', [-37.8815, -67.7946], 3, 'General Roca', '62042360'),
  rioNegro(10, 'chichinales', 'Chichinales', [-39.1149, -66.9425], 2, 'General Roca', '62042380'),
  rioNegro(11, 'chimpay', 'Chimpay', [-39.1649, -66.1458], 2, 'Avellaneda', '62014030'),
  rioNegro(12, 'choele-choel', 'Choele Choel', [-39.2912, -65.6554], 3, 'Avellaneda', '62014040'),
  rioNegro(14, 'cinco-saltos', 'Cinco Saltos', [-38.8276, -68.0661], 3, 'General Roca', '62042390'),
  rioNegro(15, 'cipolletti', 'Cipolletti', [-38.9293, -67.9843], 5, 'General Roca', '62042400'),
  rioNegro(17, 'dina-huapi', 'Dina Huapi', [-41.068, -71.1633], 3, 'Pilcaniyeu', '62070020'),
  rioNegro(18, 'el-bolson', 'El Bolsón', [-41.9685, -71.5355], 4, 'Bariloche', '62021030'),
  rioNegro(20, 'fernandez-oro', 'Fernández Oro', [-38.954, -67.9292], 2, 'General Roca', '62042440'),
  rioNegro(23, 'general-conesa', 'General Conesa', [-40.1062, -64.453], 2, 'Conesa', '62028020'),
  rioNegro(25, 'general-roca', 'General Roca', [-39.0267, -67.5749], 6, 'General Roca', '62042450'),
  rioNegro(27, 'ingeniero-huergo', 'Ingeniero Huergo', [-39.0712, -67.2329], 2, 'General Roca', '62042460'),
  rioNegro(28, 'jacobacci', 'Ingeniero Jacobacci', [-41.3268, -69.5441], 3, '25 de Mayo', '62091050'),
  rioNegro(30, 'lamarque', 'Lamarque', [-39.4251, -65.7021], 2, 'Avellaneda', '62014070'),
  rioNegro(31, 'las-grutas', 'Las Grutas', [-40.8061, -65.0847], 3, 'San Antonio', '62077010'),
  rioNegro(33, 'luis-beltran', 'Luis Beltrán', [-39.3107, -65.7636], 2, 'Avellaneda', '62014080'),
  rioNegro(40, 'rio-colorado', 'Río Colorado', [-38.9908, -64.0959], 3, 'Pichi Mahuida', '62063020'),
  rioNegro(5, 'bariloche', 'San Carlos de Bariloche', [-41.1335, -71.3101], 12, 'Bariloche', '62021060'),
  rioNegro(41, 'san-antonio-oeste', 'San Antonio Oeste', [-40.7331, -64.957], 3, 'San Antonio', '62077050'),
  rioNegro(44, 'valcheta', 'Valcheta', [-40.6766, -66.1671], 2, 'Valcheta', '62084060'),
  rioNegro(45, 'viedma', 'Viedma', [-40.8083, -62.9947], 5, 'Adolfo Alsina', '62007090'),
  rioNegro(48, 'villa-regina', 'Villa Regina', [-39.1016, -67.0795], 3, 'General Roca', '62042560'),
];

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** El calendario del mes con la forma de la app: un turno por cada conjunto distinto de farmacias y `days` con el de cada fecha. */
export function monthScheme(s: MonthSource, month: string, changeHour: number, days: Record<string, DutyPharmacy[]>, fetchedAt: string) {
  const dates = Object.keys(days).sort();
  const turns: DutyPharmacy[][] = [];
  const index = new Map<string, number>();
  const byDate: Record<string, number> = {};
  for (const d of dates) {
    const list = days[d]!;
    const key = list.map((p) => `${p.name}|${p.address}`).join('/');
    if (!index.has(key)) index.set(key, turns.push(list));
    byDate[d] = index.get(key)!;
  }
  const [y, m] = month.split('-').map(Number);
  return {
    id: `month-${s.id}-${month}`,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    calendar: `${MONTHS[(m ?? 1) - 1]} de ${y}`,
    validFrom: dates[0]!,
    validTo: dates.at(-1)!,
    changeHour,
    source: s.source,
    sourceUrl: s.page,
    today: false,
    fetchedAt,
    days: byDate,
    turns,
    allDay: [] as DutyPharmacy[],
  };
}
export type MonthScheme = ReturnType<typeof monthScheme>;

const monthDir = (dir: string) => join(dir, 'pharmacy-month');
const monthFile = (dir: string, id: string, month: string) => join(monthDir(dir), `${id}-${month}.json`);

const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  return Math.hypot((b.lat - a.lat) * r, (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r)) * 6371;
};

/** Los meses a bajar: el del turno vigente y, desde el 20, el siguiente (si el sitio ya lo tiene cargado). */
export function monthsToFetch(now: Date): string[] {
  const day = dutyDateAt(now, 0);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const cur = `${y}-${String(m).padStart(2, '0')}`;
  if (d < 20) return [cur];
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return [cur, `${ny}-${String(nm).padStart(2, '0')}`];
}

/**
 * Una pasada: baja el mes de cada fuente (una vez por día y por mes), lo arma y lo guarda. Lo que no se pudo bajar o leer deja el que ya
 * estaba. Borra los meses que ya pasaron. Devuelve las fuentes armadas y las que fallaron.
 */
export async function collectMonths(
  dir: string,
  now: Date,
  fetchImpl: typeof fetch = fetch,
  geocode: GeocodeFn = georefGeocode,
  sources: MonthSource[] = MONTH_SOURCES,
): Promise<{ saved: string[]; failed: { id: string; error: string }[] }> {
  const out = { saved: [] as string[], failed: [] as { id: string; error: string }[] };
  mkdirSync(monthDir(dir), { recursive: true });
  const cacheFile = join(monthDir(dir), 'geocode.json');
  let cache: Record<string, { lat: number; lon: number } | null> = {};
  try {
    cache = JSON.parse(readFileSync(cacheFile, 'utf8')) as typeof cache;
  } catch {
    // Primera vez.
  }
  const today = dutyDateAt(now, 0);
  const months = monthsToFetch(now);
  for (const s of sources)
    for (const month of months) {
      try {
        const prev = JSON.parse(readFileSync(monthFile(dir, s.id, month), 'utf8')) as MonthScheme;
        if (prev.fetchedAt && dutyDateAt(new Date(prev.fetchedAt), 0) === today) continue;
      } catch {
        // No estaba.
      }
      try {
        const res = await fetchImpl(s.url(month), { headers: { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' }, signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = s.parse(await res.text(), month);
        // Un mes que todavía no cargaron (o casi vacío: enero trae solo el 1.º a fin de diciembre) no se guarda.
        if (Object.keys(parsed.days).length < 7) continue;
        const key = (p: DutyPharmacy) => `${s.id}|${p.address}`;
        const all = Object.values(parsed.days).flat();
        const missing = [...new Map(all.filter((p) => p.lat == null && p.address && !(key(p) in cache)).map((p) => [key(p), p])).values()];
        if (missing.length) {
          try {
            const found = await geocode(missing.map((p) => ({ address: p.address, department: s.department, province: s.province, ...(s.localidad ? { localidad: s.localidad } : {}) })));
            missing.forEach((p, i) => (cache[key(p)] = found[i] ?? null));
          } catch {
            // Georef caído: se arma sin ubicar y se reintenta mañana.
          }
        }
        const place = (p: DutyPharmacy): DutyPharmacy => {
          const g = p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : cache[key(p)];
          const { lat: _lat, lon: _lon, ...rest } = p;
          const base = rest.address ? rest : { ...rest, address: s.city };
          if (!g || distKm(g, s.center) > s.radiusKm + 3) return base;
          return { ...base, lat: Number(g.lat.toFixed(5)), lon: Number(g.lon.toFixed(5)) };
        };
        const days = Object.fromEntries(Object.entries(parsed.days).map(([d, list]) => [d, list.map(place)]));
        writeFileSync(monthFile(dir, s.id, month), JSON.stringify(monthScheme(s, month, parsed.changeHour ?? 8, days, now.toISOString())));
        out.saved.push(`${s.id}-${month}`);
      } catch (e) {
        out.failed.push({ id: `${s.id}-${month}`, error: e instanceof Error ? e.message : String(e) });
      }
    }
  writeFileSync(cacheFile, JSON.stringify(cache));
  // Los meses viejos no se sirven más.
  const cur = months[0]!;
  for (const f of readdirSync(monthDir(dir))) {
    const m = f.match(/-(\d{4}-\d{2})\.json$/);
    if (m && m[1]! < cur) rmSync(join(monthDir(dir), f), { force: true });
  }
  return out;
}

/** Los calendarios del mes guardados que cubren el turno vigente o uno que viene (la app los guarda para usarlos sin conexión). */
export function currentMonths(dir: string, now: Date): MonthScheme[] {
  const out: MonthScheme[] = [];
  let files: string[] = [];
  try {
    files = readdirSync(monthDir(dir)).filter((f) => /-\d{4}-\d{2}\.json$/.test(f));
  } catch {
    return out;
  }
  for (const f of files) {
    try {
      const s = JSON.parse(readFileSync(join(monthDir(dir), f), 'utf8')) as MonthScheme;
      if (s.validTo >= dutyDateAt(now, s.changeHour)) out.push(s);
    } catch {
      // Archivo a medio escribir: se saltea.
    }
  }
  return out;
}
