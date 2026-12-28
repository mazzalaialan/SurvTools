import { describe, expect, it } from 'vitest';
import { sniffMime } from './sniff';

describe('tipo de archivo por contenido', () => {
  it('reconoce JPEG, PNG, WebP y PDF, y nada más', () => {
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffMime(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffMime(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf');
    expect(sniffMime(new TextEncoder().encode('<html>'))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});
