/**
 * Lector de la AIP Argentina, ENR 5.1 (zonas prohibidas, restringidas y peligrosas), desde el texto de `pdftotext -layout`.
 * La tabla tiene tres columnas: 1 identificación, nombre y límites laterales; 2 límites superior e inferior; 3 observaciones. Cada página
 * trae una fila «1   2   3» con la posición de las columnas, que se usa para repartir cada pedazo de renglón. De cada zona se toma la
 * parte en castellano (lo que va antes de «From», «Circle», etc.).
 */

const COORD = /(\d{4}(?:\d{2}(?:\.\d+)?)?)\s*S\s*[-–]\s*(\d{5}(?:\d{2}(?:\.\d+)?)?)\s*W/g;
const HEAD = /^\s*(?:➔\s*)?(SA[PRD])\s+(\d{1,3})\b\s*(.*)$/;
const VERTICAL = /^(FL ?\d+|\d+ ?FT ?(?:AGL|AMSL|MSL)?|GND\/MSL|GND|MSL|SFC|UNL)\b/i;
const ENGLISH = /^(From|Circle|Circumference|Arc|Area|Boundaries|Bounded|Limited|\d+(\.\d+)? ?NM circle|Following|Polygon)\b/;
/** Primer pedazo en inglés de las observaciones (después va la traducción de lo mismo). */
const ENGLISH_REMARK = /^(Overflight|Overflying|Military|Densely|Prohibited|Restricted|Thermoelectric|Uranium|Permanent|It can|Flight|Activity|Operations|Shooting|Firing|Upper|SAR Upper|Exception|Working|Daily|Launch|Integrated|High|Refiner|Fuel|Gas |Nuclear|Steel|Distiller|Destiller|Petrochemical|Residence|Presidential|GOVERNMENT|MINISTRY|Power|Storage|Deposit|Summer|Severe|Strong)/;

/** «410759S» o «3215S» (grados, minutos y segundos opcionales) → grados decimales (negativo: sur u oeste). */
export function dms(s, degDigits) {
  const d = Number(s.slice(0, degDigits)), m = Number(s.slice(degDigits, degDigits + 2)), sec = Number(s.slice(degDigits + 2) || 0);
  return -Math.round((d + m / 60 + sec / 3600) * 1e6) / 1e6;
}

/** Todas las coordenadas de un texto, en orden, como [lon, lat]. */
export function coords(text) {
  return [...text.matchAll(COORD)].map((m) => [dms(m[2], 3), dms(m[1], 2)]);
}

/** Reparte un renglón en las tres columnas según dónde empieza cada pedazo (separados por 3 espacios o más). */
function columns(line, c2, c3) {
  const out = ['', '', ''];
  for (const m of line.replace(/➔/g, ' ').matchAll(/\S+(?: {1,2}\S+)*/g)) {
    const col = m.index < c2 - 12 ? 0 : m.index < Math.min((c2 + c3) / 2, c2 + 8) ? 1 : 2;
    out[col] += (out[col] ? ' ' : '') + m[0];
  }
  return out;
}

/** Metros de un radio «3000 metros», «3 NM», «2,5 km». */
function meters(n, unit) {
  const v = Number(n.replace(',', '.'));
  return /NM|MN/i.test(unit) ? v * 1852 : /km/i.test(unit) ? v * 1000 : v;
}

/**
 * Límite inferior → altura en pies sobre el terreno, o null si no se sabe. GND, SFC, MSL y «GND/MSL» = 0; «1500 FT AGL» = 1500;
 * un FL (o pies sobre el nivel del mar distintos de 0) se toma como alto (no toca a un dron).
 */
export function lowerFt(lower) {
  const l = lower.toUpperCase();
  if (/\b(GND|SFC|MSL)\b/.test(l) && !/\d/.test(l)) return 0;
  const ft = l.match(/(\d+)\s*FT/);
  if (ft) return Number(ft[1]);
  if (/FL\s*\d+/.test(l)) return 100_000;
  return null;
}

const words = (s, list) => s.toLowerCase().split(/[^a-záéíóúñ]+/).filter((w) => list.includes(w)).length;
const EN = ['the', 'of', 'and', 'in', 'with', 'from', 'to', 'for', 'is', 'may', 'be', 'by', 'area', 'flight', 'aircraft', 'activity'];
const ES = ['de', 'la', 'el', 'en', 'y', 'del', 'los', 'las', 'con', 'para', 'por', 'se', 'zona', 'vuelo', 'aeronaves', 'actividad'];
/** Saca la traducción al inglés del final: oraciones en inglés o sin idioma claro, hasta la última en castellano. */
export function spanishOnly(text) {
  const parts = text.split(/(?<=\.)\s+/);
  const en = (p) => words(p, EN) > words(p, ES);
  const neutral = (p) => !words(p, EN) && !words(p, ES);
  // Desde dónde todo es inglés o neutro, empezando por una oración en inglés.
  let k = parts.length;
  while (k > 0 && (en(parts[k - 1]) || neutral(parts[k - 1]))) k--;
  while (k < parts.length && !en(parts[k])) k++;
  if (k === parts.length) return text.trim();
  while (k > 0 && neutral(parts[k - 1])) k--;
  return parts.slice(0, k).join(' ').trim();
}

/** Parte el texto en zonas: { id, type: 'P'|'R'|'D', name, lateral, vertical: [superior, inferior], remarks }. */
export function parseZones(text) {
  const zones = [];
  let c2 = 70, c3 = 110, cur = null, english = false, inName = false;
  // Observaciones sueltas (sin nada en las otras columnas): si viene el nombre de una zona sin un renglón en blanco, son de esa zona.
  let pending = '';
  const remark = (z, c) => {
    if (!z || z.remarksDone || !c) return;
    if (ENGLISH_REMARK.test(c)) z.remarksDone = true;
    else z.remarks += ' ' + c;
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\f/g, '');
    const nums = line.match(/^\s*1\s{5,}2\s{5,}3\s*$/);
    if (nums) {
      c2 = line.indexOf('2');
      c3 = line.lastIndexOf('3');
      continue;
    }
    if (/^\s*(AIP ARGENTINA|DEPARTAMENTO DE INFORMACI|ENR 5\.|ZONAS (PROHIBIDAS|RESTRINGIDAS|PELIGROSAS)|Observaciones|Identificaci|Identification|Límite|Upper limit|Lower limit|limit|\(time|risk|naturaleza|the risk)/.test(line)) continue;
    if (!line.trim()) {
      remark(cur, pending);
      pending = '';
      continue;
    }
    const [a, b, c] = columns(line, c2, c3);
    if (!a && !b) {
      pending += (pending ? ' ' : '') + c;
      continue;
    }
    const head = a.match(HEAD);
    if (!head) {
      remark(cur, pending);
      pending = '';
    }
    if (head) {
      cur = { id: `${head[1]} ${Number(head[2])}`, type: head[1][2], name: head[3].trim(), lateral: '', vertical: [], remarks: '' };
      zones.push(cur);
      remark(cur, pending);
      pending = '';
      english = false;
      inName = true;
    } else if (cur && a) {
      if (ENGLISH.test(a)) english = true;
      // El nombre puede seguir en el renglón de abajo (en mayúsculas, antes de los límites).
      if (inName && /^[A-ZÁÉÍÓÚÑ0-9 ()\-–.,/]+$/.test(a) && !/^(DESDE|CÍRCULO)/.test(a)) cur.name += ' ' + a;
      else {
        inName = false;
        if (!english) cur.lateral += ' ' + a;
      }
    }
    const v = b.match(VERTICAL);
    if (cur && v) cur.vertical.push(v[0].replace(/\s+/g, ' '));
    remark(cur, c);
  }
  remark(cur, pending);
  for (const z of zones) z.remarks = spanishOnly(z.remarks);
  for (const z of zones) {
    z.lateral = z.lateral.replace(/\s+/g, ' ').trim();
    z.remarks = z.remarks.replace(/\s+/g, ' ').trim();
    z.name = z.name.replace(/\s+/g, ' ').trim();
    delete z.remarksDone;
  }
  return zones;
}

/**
 * Geometría de una zona: { circle: [lon, lat, metros] } o { ring: [[lon, lat]…] }, y `approx` cuando la AIP sigue una costa, una
 * avenida, un arco, otra zona o un límite que acá se une en línea recta. null si no hay con qué dibujarla.
 */
export function geometry(lateral) {
  const text = lateral.replace(/\s+/g, ' ');
  const radius = text.match(/(\d+(?:[.,]\d+)?)\s*(metros|m|NM|MN|km)\b/i);
  const center = coords(text.split(/centro en/i)[1] ?? '')[0] ?? coords(text)[0];
  const round = /^(C[íi]rculo|Circunferencia|Arco)\b/i.test(text);
  if (round && radius && center) return { circle: [center[0], center[1], meters(radius[1], radius[2])], approx: /excepto|límite|^Arco/i.test(text) };
  const pts = coords(text);
  if (pts.length >= 3) {
    const ring = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push(ring[0]);
    return { ring, approx: /siguiendo|arco|excepto|límite|costa|continuando|por la/i.test(text) };
  }
  // Un arco alrededor de un punto con el resto siguiendo la costa (Campana): el círculo entero, aproximado.
  if (/arco/i.test(text) && radius && center) return { circle: [center[0], center[1], meters(radius[1], radius[2])], approx: true };
  return null;
}

/** Zonas del paquete: las que tienen con qué dibujarse, con su altura inferior en pies (null: no se pudo leer). */
export function packZones(text, outlines = {}) {
  const r5 = (n) => Math.round(n * 1e5) / 1e5;
  return parseZones(text).flatMap((z) => {
    // Las que la AIP describe por calles (SAR 64) toman el contorno de OSM de outlines.mjs: aproximado.
    const g = geometry(z.lateral) ?? (outlines[z.id] ? { ring: outlines[z.id], approx: true, osm: true } : null);
    if (!g) return [];
    // Superior e inferior; con un solo valor, es el inferior (el superior quedó en la zona de arriba en el PDF).
    const [upper, lower] = z.vertical.length >= 2 ? z.vertical : [null, z.vertical[0] ?? null];
    return [{
      id: z.id,
      t: z.type,
      n: z.name,
      upper,
      lower,
      lowerFt: lower ? lowerFt(lower) : null,
      ...(g.circle ? { circle: [r5(g.circle[0]), r5(g.circle[1]), Math.round(g.circle[2])] } : { ring: g.ring.map(([x, y]) => [r5(x), r5(y)]) }),
      ...(g.approx ? { approx: 1 } : {}),
      ...(g.osm ? { osm: 1 } : {}),
      remarks: z.remarks,
    }];
  });
}

/** Enmienda y fecha de vigencia del pie de página («AMDT AIRAC 1/2026 … 11 JUNIO 2026»). */
export function amendment(text) {
  const m = text.match(/AMDT AIRAC (\d+\/\d{4})\s+(\d{1,2} [A-ZÁÉÍÓÚ]+ \d{4})/);
  return m ? { amdt: m[1], date: m[2] } : null;
}
