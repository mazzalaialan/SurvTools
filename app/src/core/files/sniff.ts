/** Tipos de archivo que se aceptan en fotos y estudios, reconocidos por sus primeros bytes (nunca por el nombre ni por el «mime» que diga quien lo manda). */
export type KnownMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export function sniffMime(b: Uint8Array): KnownMime | null {
  const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  return null;
}

/** Tope de un PDF de estudio (un PDF no se comprime como las fotos). */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
