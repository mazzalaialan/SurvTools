import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

/**
 * OCR de los carteles de farmacias de turno que se publican como imagen (Zárate y Lima, Santa Fe y Santo Tomé, Ushuaia algunos meses):
 * `pdftoppm` recorta cada tarjeta o recuadro del PDF y Tesseract (en español) lo lee por separado (`--psm 6`, un bloque de texto), que es
 * mucho más confiable que leer la página entera. Los dos programas vienen en la imagen Docker del servidor (`tesseract-ocr`,
 * `tesseract-ocr-data-spa` y `poppler-utils` de Alpine): no se usa ningún servicio de afuera. Antes esto lo corría a mano el dueño
 * (tools/pharmacy-duty/ocr.mjs) y había que publicar una versión por mes.
 *
 * Para probarlo en una máquina sin Tesseract: `VIKARG_OCR_IMAGE=<imagen con tesseract>` lo corre dentro de ese contenedor, sin red.
 */

const run = promisify(execFile);

/** Una carpeta temporal para los recortes de un PDF; se borra con `done()`. */
export function ocrWorkspace(pdf: Uint8Array): { pdf: string; dir: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'vikarg-ocr-'));
  const file = join(dir, 'doc.pdf');
  writeFileSync(file, pdf);
  return { pdf: file, dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Cantidad de páginas y tamaño de la primera, en puntos. */
export async function pdfInfo(pdf: string): Promise<{ pages: number; width: number; height: number }> {
  const { stdout } = await run('pdfinfo', [pdf], { encoding: 'utf8' });
  const size = stdout.match(/Page size:\s+([\d.]+) x ([\d.]+)/);
  return { pages: Number(stdout.match(/Pages:\s+(\d+)/)?.[1] ?? 0), width: Number(size?.[1] ?? 0), height: Number(size?.[2] ?? 0) };
}

/** Un recorte de una página a `dpi` (`box` en píxeles de esa resolución: x, y, ancho, alto); devuelve el PNG. */
export async function cropPage(pdf: string, page: number, dpi: number, box: [number, number, number, number], dir: string, rotate = 0): Promise<string> {
  const out = join(dir, `c-${page}-${box.join('-')}${rotate ? `-r${rotate}` : ''}`);
  await run('pdftoppm', ['-r', String(dpi), '-f', String(page), '-l', String(page), '-x', String(box[0]), '-y', String(box[1]), '-W', String(box[2]), '-H', String(box[3]), '-png', '-singlefile', pdf, out]);
  return `${out}.png`;
}

/** La página entera a `dpi`; devuelve el PNG. */
export async function renderPage(pdf: string, page: number, dpi: number, dir: string): Promise<string> {
  const out = join(dir, `p-${page}-${dpi}`);
  await run('pdftoppm', ['-r', String(dpi), '-f', String(page), '-l', String(page), '-png', '-singlefile', pdf, out]);
  return `${out}.png`;
}

/** Los renglones que lee Tesseract en un PNG (vacíos fuera). */
export async function ocrLines(png: string, psm = 6): Promise<string[]> {
  const image = process.env.VIKARG_OCR_IMAGE;
  const args = [png, '-', '-l', 'spa', '--psm', String(psm)];
  const { stdout } = image
    ? await run('docker', ['run', '--rm', '--network', 'none', '-v', `${dirname(png)}:/w:ro`, '--entrypoint', 'tesseract', image, `/w/${basename(png)}`, ...args.slice(1)], { encoding: 'utf8' })
    : await run('tesseract', args, { encoding: 'utf8' });
  return stdout
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/** ¿Están Tesseract y pdftoppm? (Sin ellos, las fuentes con OCR no se arman y la app sigue con el calendario que trae.) */
export async function ocrAvailable(): Promise<boolean> {
  try {
    await run('pdftoppm', ['-v']);
    if (process.env.VIKARG_OCR_IMAGE) return true;
    await run('tesseract', ['--version']);
    return true;
  } catch {
    return false;
  }
}

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Distancia de edición (para emparejar lo que leyó el OCR con el directorio). */
export function lev(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return dp[b.length]!;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Pone fecha a una seguidilla de días (`day`, en el orden del cartel, con los repetidos entre páginas): si el primero es mayor que 20 es
 * del mes anterior; cada vez que el número baja, pasa al mes siguiente. Saca los repetidos.
 */
export function dateDays<T extends { day: number }>(cards: T[], month: string): Map<string, T> {
  let [y, m] = month.split('-').map(Number) as [number, number];
  if (cards.length && cards[0]!.day > 20) [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const out = new Map<string, T>();
  let last = 0;
  for (const c of cards) {
    if (c.day < last) [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
    last = c.day;
    out.set(`${y}-${pad(m)}-${pad(c.day)}`, c);
  }
  return out;
}
