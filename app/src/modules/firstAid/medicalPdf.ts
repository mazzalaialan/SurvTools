import { LOGO_MM, PDF_FONT, loadLogo, mmToPx as mm } from '@/core/pdf/brand';
import { jpegPagePdf } from '@/core/pdf/jpegPdf';
import type { MedicalSheet } from './medicalSheet';
import { wrap } from './shoppingPdf';

/**
 * Ficha médica en PDF A4, como la lista de compras del botiquín (shoppingPdf.ts): logo y nombre de la app arriba, la foto a la derecha,
 * las alergias en un recuadro rojo, y las secciones una debajo de otra; si no entra, sigue en otra hoja con el encabezado repetido.
 */
export interface MedicalPdfInput {
  sheet: MedicalSheet;
  appName: string;
  motto: string;
  subtitle: string;
  allergiesLabel: string;
  footer: string;
  pageLabel: (page: number, total: number) => string;
  photo?: ImageBitmap | null;
}

const PAGE = { w: 210, h: 297, margin: 15 };
const HEADER_H = 22;
const FOOTER_H = 18;
const PHOTO_MM = 32;
const LINE = 4.6;
const font = (size: number, bold = false, italic = false) => `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${mm(size)}px ${PDF_FONT}`;

function newPage(input: MedicalPdfInput, logo: CanvasImageSource | null) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(mm(PAGE.w));
  canvas.height = Math.round(mm(PAGE.h));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const x = PAGE.margin;
  const w = PAGE.w - 2 * PAGE.margin;
  const tx = x + (logo ? LOGO_MM + 3 : 0);
  if (logo) ctx.drawImage(logo, mm(x), mm(PAGE.margin + 0.5), mm(LOGO_MM), mm(LOGO_MM));
  text(ctx, input.sheet.title, tx, PAGE.margin + 7, 6.5, { bold: true, maxWidth: x + w - tx });
  text(ctx, input.subtitle, tx, PAGE.margin + 12.2, 3.4, { color: '#444' });
  text(ctx, input.appName, x + w, PAGE.margin + 12.2, 3, { color: '#444', align: 'right' });
  line(ctx, x, PAGE.margin + HEADER_H - 4, x + w, '#111', 0.4);
  return { canvas, ctx };
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, o: { bold?: boolean; italic?: boolean; color?: string; align?: CanvasTextAlign; maxWidth?: number } = {}) {
  ctx.font = font(size, o.bold, o.italic);
  ctx.fillStyle = o.color ?? '#111';
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  let out = s;
  if (o.maxWidth) while (out.length > 1 && ctx.measureText(out).width > mm(o.maxWidth)) out = out.slice(0, -1);
  ctx.fillText(out === s ? s : `${out}…`, mm(x), mm(y));
}

function line(ctx: CanvasRenderingContext2D, x1: number, y: number, x2: number, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = mm(width);
  ctx.beginPath();
  ctx.moveTo(mm(x1), mm(y));
  ctx.lineTo(mm(x2), mm(y));
  ctx.stroke();
}

/** Dibuja las hojas; devuelve los canvas (el pie con «Hoja N de M» se pone al final, cuando se sabe cuántas son). */
export function drawMedicalPages(input: MedicalPdfInput, logo: CanvasImageSource | null): HTMLCanvasElement[] {
  const x = PAGE.margin;
  const w = PAGE.w - 2 * PAGE.margin;
  const bottom = PAGE.h - PAGE.margin - FOOTER_H;
  const pages = [newPage(input, logo)];
  let { ctx } = pages[0]!;
  let y = PAGE.margin + HEADER_H;
  const ensure = (h: number) => {
    if (y + h <= bottom) return;
    pages.push(newPage(input, logo));
    ctx = pages.at(-1)!.ctx;
    y = PAGE.margin + HEADER_H;
  };

  // Foto arriba a la derecha (solo en la primera hoja): el texto de arriba deja ese lugar libre.
  let textW = w;
  if (input.photo) {
    // Recorte cuadrado del centro, para no deformarla.
    const side = Math.min(input.photo.width, input.photo.height);
    ctx.drawImage(input.photo, (input.photo.width - side) / 2, (input.photo.height - side) / 2, side, side, mm(x + w - PHOTO_MM), mm(y), mm(PHOTO_MM), mm(PHOTO_MM));
    textW = w - PHOTO_MM - 4;
  }
  const photoBottom = input.photo ? y + PHOTO_MM + 3 : 0;

  if (input.sheet.alert) {
    ctx.font = font(4);
    const lines = wrap(ctx, input.sheet.alert, mm(textW - 6), 6);
    const h = 8 + lines.length * LINE;
    ctx.fillStyle = '#fdecea';
    ctx.fillRect(mm(x), mm(y), mm(textW), mm(h));
    ctx.strokeStyle = '#c62828';
    ctx.lineWidth = mm(0.6);
    ctx.strokeRect(mm(x), mm(y), mm(textW), mm(h));
    text(ctx, input.allergiesLabel.toUpperCase(), x + 3, y + 5, 3.4, { bold: true, color: '#b71c1c' });
    lines.forEach((ln, i) => text(ctx, ln, x + 3, y + 9.6 + i * LINE, 4, { bold: true, color: '#7f0000' }));
    y += h + 4;
  }

  for (const section of input.sheet.sections) {
    const width = () => (y < photoBottom ? textW : w);
    ensure(14);
    ctx.fillStyle = '#eceff1';
    ctx.fillRect(mm(x), mm(y), mm(width()), mm(6.4));
    text(ctx, section.title, x + 1.5, y + 4.4, 3.7, { bold: true });
    y += 8.4;
    for (const r of section.rows) {
      const labelW = r.label ? Math.min(52, width() * 0.36) : 0;
      ctx.font = font(3.7);
      const lines = wrap(ctx, r.value, mm(width() - labelW - 3), 40);
      ensure(lines.length * LINE + 1.5);
      if (r.label) {
        ctx.font = font(3.2, true);
        wrap(ctx, r.label, mm(labelW - 2), 2).forEach((ln, i) => text(ctx, ln, x + 1.5, y + 3.4 + i * 3.6, 3.2, { bold: true, color: '#444' }));
      }
      lines.forEach((ln, i) => text(ctx, ln, x + 1.5 + labelW, y + 3.4 + i * LINE, 3.7));
      y += Math.max(lines.length * LINE, r.label.length > 30 ? 7.2 : 0) + 1.5;
      line(ctx, x, y - 0.6, x + width(), '#d5d9dd', 0.15);
    }
    y += 3;
  }

  // Pie de cada hoja: aviso, frase de la app y número de hoja.
  const fy = PAGE.h - PAGE.margin;
  pages.forEach(({ ctx: c }, i) => {
    line(c, x, fy - FOOTER_H + 6, x + w, '#999', 0.2);
    c.font = font(2.8);
    wrap(c, input.footer, mm(w), 3).forEach((ln, j) => text(c, ln, x, fy - FOOTER_H + 10 + j * 3.4, 2.8, { color: '#444' }));
    text(c, input.motto, x + w / 2, fy + 1.5, 3.4, { italic: true, bold: true, color: '#333', align: 'center' });
    text(c, input.pageLabel(i + 1, pages.length), x + w, fy + 1.5, 2.8, { color: '#444', align: 'right' });
  });
  return pages.map((p) => p.canvas);
}

export async function makeMedicalPdf(input: MedicalPdfInput): Promise<{ pdf: Uint8Array; pages: number }> {
  const logo = await loadLogo();
  const canvases = drawMedicalPages(input, logo);
  const rendered = [];
  for (const c of canvases) {
    const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEG'))), 'image/jpeg', 0.92));
    rendered.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: c.width, heightPx: c.height });
  }
  return { pdf: jpegPagePdf({ pages: rendered, pageWmm: PAGE.w, pageHmm: PAGE.h, title: input.sheet.title }), pages: rendered.length };
}
