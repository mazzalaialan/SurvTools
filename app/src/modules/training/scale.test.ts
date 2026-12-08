import { describe, expect, it } from 'vitest';
import { hex, parseScale } from './scale';

/** Arma un anuncio de 13 bytes como lo describe la especificación pública (ESPHome xiaomi_miscale). */
function ad(unit: number, flags: number, raw: number, imp = 0): Uint8Array {
  return Uint8Array.from([unit, flags, 0xea, 0x07, 12, 8, 7, 30, 15, imp & 0xff, imp >> 8, raw & 0xff, raw >> 8]);
}

describe('balanza Xiaomi por Bluetooth', () => {
  it('kg: ×0,01 ÷ 2, estable e impedancia', () => {
    const r = parseScale(ad(0x02, 0x22, 16470, 480))!;
    expect(r.kg).toBe(82.35);
    expect(r.stable).toBe(true);
    expect(r.removed).toBe(false);
    expect(r.impedance).toBe(480);
    expect(r.at).toBe('2026-12-08T07:30:15');
  });

  it('libras pasadas a kg; impedancia sin medir', () => {
    const r = parseScale(ad(0x03, 0x00, 18150, 0))!;
    expect(r.kg).toBeCloseTo(82.33, 2);
    expect(r.stable).toBe(false);
    expect(r.impedance).toBeNull();
    expect(parseScale(ad(0x02, 0x02, 16470, 65534))!.impedance).toBeNull();
  });

  it('bajado de la balanza', () => {
    expect(parseScale(ad(0x02, 0xa2, 16470))!.removed).toBe(true);
  });

  it('descarta lo que no se entiende', () => {
    expect(parseScale(new Uint8Array(10))).toBeNull();
    expect(parseScale(ad(0x01, 0x20, 16470))).toBeNull();
    expect(parseScale(ad(0x02, 0x20, 0))).toBeNull();
    expect(hex(Uint8Array.from([2, 0xa2]))).toBe('02 a2');
  });
});
