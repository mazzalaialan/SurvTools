import { cropPage, fold, lev, ocrLines, ocrWords, ocrWorkspace, renderPage, rotatePdf, type OcrWord } from './ocr.ts';

/**
 * Ushuaia cuando el PDF del mes es un escaneo (diciembre de 2026: una foto de costado de la hoja firmada). Se endereza con qpdf (se prueba
 * girarlo para un lado y para el otro hasta que se lee el título «FARMACIAS DE TURNO <MES> <AÑO>»), se lee la página entera solo para
 * ubicar la grilla (los días de la semana dan las columnas y los números, los renglones) y después cada casilla por separado, que lee
 * bien los nombres de dos renglones («SAN MARTÍN» «(Kuanip)»). Cada casilla se empareja con los nombres del directorio (el del último
 * mes con texto, o el que viene con el servidor). Si un día queda sin farmacia, o con un nombre que no se reconoce, no se arma.
 */

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const DPI = 200;

/** Solo letras y números, en minúscula: así se comparan lo leído y el directorio. */
const bare = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');

/**
 * Las farmacias del directorio que aparecen en el texto de una casilla, de la más larga a la más corta («SAN MARTIN (Kuanip)» antes que
 * cualquier otra). Cada una se busca en el texto sin espacios ni signos, con hasta un error cada seis letras. Devuelve los nombres y lo
 * que sobró (si sobra texto con letras, la casilla tiene algo que no se reconoce).
 */
export function matchCell(text: string, names: string[]): { names: string[]; rest: string } {
  let rest = bare(text);
  const found: { at: number; name: string }[] = [];
  for (const name of [...names].sort((a, b) => bare(b).length - bare(a).length)) {
    const n = bare(name);
    const tol = Math.floor(n.length / 6);
    let best: { at: number; len: number; d: number } | null = null;
    for (let len = n.length - tol; len <= n.length + tol; len++)
      for (let at = 0; at + len <= rest.length; at++) {
        const d = lev(rest.slice(at, at + len), n);
        if (d <= tol && (!best || d < best.d)) best = { at, len, d };
      }
    if (best) {
      found.push({ at: best.at, name });
      rest = rest.slice(0, best.at) + '#'.repeat(best.len) + rest.slice(best.at + best.len);
    }
  }
  return { names: found.sort((a, b) => a.at - b.at).map((f) => f.name), rest: rest.replace(/#/g, '') };
}

/** La grilla de la página leída: la columna de cada día de la semana y la casilla (en píxeles) de cada número de día. */
export function ushuaiaGrid(words: OcrWord[], days: number, width: number): Map<number, [number, number, number, number]> | null {
  const header = WEEKDAYS.map((d) => words.find((w) => bare(w.text) === d));
  if (header.some((h) => !h)) return null;
  const cols = header.map((h) => h!.x);
  const headY = Math.max(...header.map((h) => h!.y + h!.h));
  // El directorio empieza con el primer «Te:» debajo de la grilla.
  const bottom = Math.min(...words.filter((w) => /^Te:?$/i.test(w.text) && w.y > headY).map((w) => w.y), Infinity);
  if (!Number.isFinite(bottom)) return null;
  const nums = words.filter((w) => /^\d{1,2}$/.test(w.text) && w.y > headY && w.y < bottom && Number(w.text) >= 1 && Number(w.text) <= days);
  // Los renglones: números a menos de 30 px de altura son del mismo; el arriba de cada renglón es el más alto de sus números de una línea.
  const rows: number[] = [];
  for (const n of [...nums].sort((a, b) => a.y - b.y)) if (!rows.length || n.y + n.h - (rows.at(-1) ?? 0) > 60) rows.push(n.y + n.h);
  const cells = new Map<number, [number, number, number, number]>();
  const colW = (cols[6]! - cols[0]!) / 6;
  for (const n of nums) {
    const c = cols.reduce((best, x, i) => (Math.abs(n.x - x) < Math.abs(n.x - cols[best]!) ? i : best), 0);
    if (Math.abs(n.x - cols[c]!) > colW / 3) continue;
    const r = rows.findIndex((y, i) => n.y + n.h >= y - 40 && (i === rows.length - 1 || n.y + n.h < rows[i + 1]! - 40));
    if (r < 0) continue;
    const top = rows[r]! + 4;
    const end = r < rows.length - 1 ? rows[r + 1]! - 24 : Math.min(bottom - 10, top + (rows.length > 1 ? (rows.at(-1)! - rows[0]!) / (rows.length - 1) : 120));
    const x0 = Math.max(0, cols[c]! - 12);
    const x1 = c < 6 ? cols[c + 1]! - 12 : Math.min(width, cols[c]! + colW - 12);
    cells.set(Number(n.text), [Math.round(x0), Math.round(top), Math.round(x1 - x0), Math.round(end - top)]);
  }
  return cells;
}

/**
 * Los nombres de cada día del mes (`día → nombres del directorio`), o null si el escaneo no es de ese mes o no se pudo leer entero.
 * `names`: los nombres del directorio.
 */
export async function ocrUshuaia(pdfBytes: Uint8Array, month: string, names: string[]): Promise<Record<string, string[]> | null> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const title = `farmacias de turno ${MONTHS[m - 1]} ${y}`;
  const ws = ocrWorkspace(pdfBytes);
  try {
    for (const deg of [90, 270, 0]) {
      const pdf = deg ? await rotatePdf(ws.pdf, deg, ws.dir) : ws.pdf;
      const png = await renderPage(pdf, 1, DPI, ws.dir);
      const words = await ocrWords(png, 4);
      const text = fold(words.map((w) => w.text).join(' '));
      if (!text.includes('farmacias de turno')) continue;
      // Es la hoja derecha, pero de otro mes.
      if (!text.includes(title)) return null;
      const width = Math.max(...words.map((w) => w.x + w.w));
      const grid = ushuaiaGrid(words, days, width);
      if (!grid || grid.size !== days) return null;
      const out: Record<string, string[]> = {};
      for (const [d, box] of grid) {
        const lines = await ocrLines(await cropPage(pdf, 1, DPI, box, ws.dir), 6);
        const r = matchCell(lines.join(' '), names);
        // Un día sin farmacia, o con texto que no es del directorio (más de tres letras sueltas): mejor no armar el mes.
        if (!r.names.length || /[a-z]{4,}/.test(r.rest)) return null;
        out[String(d)] = r.names;
      }
      return out;
    }
    return null;
  } finally {
    ws.done();
  }
}
