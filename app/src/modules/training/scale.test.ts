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

  it('anuncios reales de la XMTZC05HM del dueño (2026-12-09): midiendo, estable y con impedancia; reloj sin poner', () => {
    const real = (s: string) => Uint8Array.from(s.split(' ').map((x) => parseInt(x, 16)));
    const midiendo = parseScale(real('02 04 b2 07 01 0f 03 0f 2a 00 00 72 47'))!;
    expect(midiendo.kg).toBe(91.45);
    expect(midiendo.stable).toBe(false);
    expect(midiendo.at).toBeNull(); // la balanza dice 1970-01-15: se descarta
    const sinImp = parseScale(real('02 24 b2 07 01 0f 03 0f 2a fe ff 72 47'))!;
    expect(sinImp.stable).toBe(true);
    expect(sinImp.impedance).toBeNull(); // 0xfffe sin la bandera de impedancia
    const conImp = parseScale(real('02 26 b2 07 01 0f 03 0f 2a bb 01 72 47'))!;
    expect(conImp.kg).toBe(91.45);
    expect(conImp.impedance).toBe(443);
    const bajado = parseScale(real('02 04 b2 07 01 0f 03 10 0f 00 00 1e 00'))!; // ya se bajó: esta balanza no prende el bit 7
    expect(bajado.kg).toBe(0.15);
    expect(bajado.removed).toBe(false);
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
