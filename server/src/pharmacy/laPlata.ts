import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { historyPath } from './history.ts';
import { parseLaPlata, type DutyPharmacy } from './today.ts';

/**
 * La Plata: el calendario del mes que publica el Colegio de Farmacéuticos de La Plata en PDF con texto (`lp.pdf`, el mismo nombre todos
 * los meses): dos mitades de 16 días (1 a 16 y 17 a fin de mes, más el 1.º del siguiente), cada día con 4 columnas (zonas) de 4 a 6
 * farmacias, de 8:30 a 8:30. **Solo trae la esquina** («7 Y 86», «44 E/ 201 Y 202», «DG.73 Y 34»): el nombre, el teléfono y la ubicación
 * exacta salen de las listas del día que el servidor ya guarda en el histórico (`pharmacy-history/la-plata/`, history.ts) cuando la esquina
 * coincide; las demás se ubican con la tabla de cruces de calles de OpenStreetMap (`data/la-plata-cruces.json`, la arma
 * tools/pharmacy-duty/la-plata-cruces.mjs) y figuran como «Farmacia» con la esquina. Antes este mes se armaba a mano y se metía en la app
 * (tools/pharmacy-duty/build.mjs); ahora lo baja solo el servidor (month.ts) y la app lo guarda para usarlo sin conexión.
 * Sin licencia declarada: se usa con crédito. `robots.txt` solo cierra /wp-admin/.
 */

export const LA_PLATA_PDF = 'https://www.colfarmalp.org.ar/wp-content/uploads/turnos/lp.pdf';

/** Un texto del PDF con su posición: `x` desde la izquierda y `y` hacia abajo (la línea de base), en puntos. */
export interface LpItem {
  str: string;
  x: number;
  y: number;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAY = /^(lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\.?$/i;

/**
 * Los textos del PDF → el mes del título y las esquinas de cada día. Cada mitad tiene 16 bloques que empiezan con el día de la semana; en
 * la columna de la izquierda de cada mitad van el día de la semana, la letra del grupo y el número del día; el resto son las esquinas, una
 * por renglón dentro de cada columna. null si el título no dice el mes o la grilla no tiene la forma esperada.
 */
export function parseLaPlataPdf(items: LpItem[]): { month: string; days: { date: string; corners: string[] }[] } | null {
  const head = items.filter((i) => i.y < 45).map((i) => i.str).join(' ');
  const mm = norm(head).match(new RegExp(`(${MONTHS.join('|')}) (\\d{4})`));
  if (!mm) return null;
  const year = Number(mm[2]);
  const month = MONTHS.indexOf(mm[1]!) + 1;
  const halves = [
    { label: [0, 30], cols: [30, 95, 158, 229, 300] },
    { label: [300, 326], cols: [326, 389, 452, 523, 600] },
  ];
  const out: { date: string; corners: string[] }[] = [];
  for (const h of halves) {
    const inLabel = (i: LpItem) => i.x >= h.label[0]! && i.x < h.label[1]!;
    const starts = items
      .filter((i) => inLabel(i) && WEEKDAY.test(i.str))
      .map((i) => i.y)
      .sort((a, b) => a - b);
    if (starts.length !== 16) return null;
    // La primera esquina queda un punto más arriba que el día de la semana.
    const blockOf = (y: number) => starts.reduce((b, s, i) => (y >= s - 2 ? i : b), -1);
    const blocks = starts.map(() => ({ day: 0, lines: new Map<string, LpItem[]>() }));
    for (const it of items) {
      if (it.x < h.label[0]! || it.x >= h.cols.at(-1)!) continue;
      const b = blockOf(it.y);
      if (b < 0) continue;
      if (inLabel(it)) {
        if (/^\d{2}$/.test(it.str)) blocks[b]!.day = Number(it.str);
        continue;
      }
      const col = h.cols.findIndex((c, i) => it.x >= c && it.x < h.cols[i + 1]!);
      // Textos a un punto y medio de altura son el mismo renglón.
      const lines = blocks[b]!.lines;
      const near = [...lines.keys()].find((k) => k.split('|')[0] === String(col) && Math.abs(Number(k.split('|')[1]) - it.y) <= 1.5);
      const k = near ?? `${col}|${it.y}`;
      lines.set(k, [...(lines.get(k) ?? []), it]);
    }
    let m = month;
    let y = year;
    let prev = 0;
    for (const b of blocks) {
      if (!b.day) return null;
      // La segunda mitad termina con el 1.º del mes siguiente.
      if (b.day < prev) {
        m = m === 12 ? 1 : m + 1;
        if (m === 1) y++;
      }
      prev = b.day;
      const corners = [...b.lines.values()]
        .map((ws) =>
          ws
            .sort((a, c) => a.x - c.x)
            .map((w) => w.str)
            .join(' ')
            .trim(),
        )
        .filter((t) => t && t !== '.');
      out.push({ date: `${y}-${pad(m)}-${pad(b.day)}`, corners });
    }
  }
  return { month: `${year}-${pad(month)}`, days: out.sort((a, b) => (a.date < b.date ? -1 : 1)) };
}

/** Una calle de La Plata: «7», «520bis», «dg73». */
const lpStreet = (t: string) => {
  const m = t.match(/^(DG\.?\s*)?(\d+)\s*(BIS)?$/i);
  return m ? `${m[1] ? 'dg' : ''}${m[2]}${m[3] ? 'bis' : ''}` : null;
};
const STREET = String.raw`(?:DG\.?\s*)?\d+(?:\s*BIS\b)?`;

export type LpCorner = { on: string; at: string; from?: undefined; to?: undefined; alt?: LpCorner } | { on: string; from: string; to: string; at?: undefined; alt?: LpCorner };

/**
 * La esquina de un texto del PDF o de la lista del día: `{ on, from, to }` para «A E/ B Y C» (entre B y C, por A) o `{ on, at }` para
 * «A Y B» o «A ESQ B». Un paréntesis con otra esquina («DG.73 Y 34(29 Y 34)») va como alternativa (`alt`). null si no es una esquina.
 */
export function lpCorner(text: string): LpCorner | null {
  // «21 nro 509 e/ 42 y 43»: el número de la puerta no sirve para la esquina.
  const t = text
    .replace(/\bnro\.?\s*\d+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const paren = t.match(/\(([^)]*)\)/)?.[1];
  const main = t.replace(/\([^)]*\)/g, ' ').trim();
  const parse = (s: string): LpCorner | null => {
    const between = s.match(new RegExp(`^(${STREET})\\s*E\\/\\s*(${STREET})\\s*Y\\s*(${STREET})`, 'i'));
    if (between) {
      const [on, from, to] = between.slice(1).map((x) => lpStreet(x!));
      return on && from && to ? { on, from, to } : null;
    }
    const corner = s.match(new RegExp(`^(${STREET})\\s*(?:Y|ESQ\\.?)\\s*(${STREET})`, 'i'));
    if (corner) {
      const [on, at] = corner.slice(1).map((x) => lpStreet(x!));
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
export const lpKey = (c: LpCorner | null) => (c ? (c.at ? [c.on, c.at].sort().join('+') : `${c.on}:${[c.from, c.to].sort().join('-')}`) : '');

type Crossings = Record<string, [number, number]>;
let crossingsCache: Crossings | null = null;
function laPlataCrossings(): Crossings {
  if (!crossingsCache) {
    const file = join(dirname(new URL(import.meta.url).pathname), 'data', 'la-plata-cruces.json');
    crossingsCache = (JSON.parse(readFileSync(file, 'utf8')) as { crossings: Crossings }).crossings;
  }
  return crossingsCache;
}

const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  return Math.hypot(x, (b.lat - a.lat) * r) * 6_371_000;
};

/** El lugar de una esquina: el cruce, o el medio de la cuadra («E/»). */
export function lpPlace(c: LpCorner | null, crossings: Crossings = laPlataCrossings()): { lat: number; lon: number } | null {
  if (!c) return null;
  const cross = (a: string, b: string) => {
    const p = crossings[[a, b].sort().join('+')];
    return p ? { lon: p[0], lat: p[1] } : null;
  };
  const one = (x: LpCorner) => {
    if (x.at) return cross(x.on, x.at);
    const a = cross(x.on, x.from!);
    const b = cross(x.on, x.to!);
    // Una cuadra de La Plata tiene unos 120 m: dos cruces más lejos no son la misma cuadra.
    if (!a || !b || meters(a, b) > 250) return a && !b ? a : !a && b ? b : null;
    return { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
  };
  return one(c) ?? (c.alt ? one(c.alt) : null);
}

/** «58 E/21 Y 22 DG.75» → «58 e/ 21 y 22 Diag. 75». */
const lpAddress = (corner: string) =>
  corner
    .replace(/\s+/g, ' ')
    .replace(/\s*E\/\s*/gi, ' e/ ')
    .replace(/\bY\b/g, 'y')
    .replace(/\bESQ\b/gi, 'esq.')
    .replace(/\bDG\.\s*/gi, 'Diag. ')
    .replace(/\bBIS\b/gi, 'bis')
    .replace(/\s+/g, ' ')
    .trim();

/** Las farmacias de las listas del día guardadas (de la más vieja a la más nueva), por esquina. */
export function laPlataKnown(dir: string): Map<string, DutyPharmacy> {
  const known = new Map<string, DutyPharmacy>();
  const folder = dirname(historyPath(dir, 'la-plata', '2000-01-01'));
  if (!existsSync(folder)) return known;
  for (const f of readdirSync(folder).filter((x) => x.endsWith('.html.gz')).sort()) {
    try {
      for (const p of parseLaPlata(gunzipSync(readFileSync(join(folder, f))).toString('utf8')).pharmacies) {
        // La lista del día agrega la zona entre paréntesis («… (City Bell)»): no es parte de la esquina.
        const k = lpKey(lpCorner(p.address.replace(/\s*\([^)]*\)\s*$/, '')));
        if (k) known.set(k, p);
      }
    } catch {
      // Página a medio guardar: se saltea.
    }
  }
  return known;
}

/** Los días del mes `month` del PDF, con nombre, teléfono y ubicación cuando se conocen. */
export function laPlataMonth(parsed: { month: string; days: { date: string; corners: string[] }[] }, month: string, known: Map<string, DutyPharmacy>, crossings?: Crossings): Record<string, DutyPharmacy[]> | null {
  if (parsed.month !== month) return null;
  const memo = new Map<string, DutyPharmacy>();
  const pharmacy = (corner: string): DutyPharmacy => {
    const hit = memo.get(corner);
    if (hit) return hit;
    const c = lpCorner(corner);
    const k = known.get(lpKey(c));
    const g = k?.lat != null && k.lon != null ? { lat: k.lat, lon: k.lon } : lpPlace(c, crossings);
    const p: DutyPharmacy = {
      name: k?.name ?? 'Farmacia',
      address: lpAddress(corner),
      ...(k?.phone ? { phone: k.phone } : {}),
      ...(g ? { lat: Number(g.lat.toFixed(5)), lon: Number(g.lon.toFixed(5)) } : {}),
    };
    memo.set(corner, p);
    return p;
  };
  const days: Record<string, DutyPharmacy[]> = {};
  for (const d of parsed.days) if (d.date.startsWith(`${month}-`) && d.corners.length) days[d.date] = d.corners.map(pharmacy);
  return days;
}
