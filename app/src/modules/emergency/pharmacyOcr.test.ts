import { describe, expect, it } from 'vitest';

/** Herramienta de generación (JS sin tipos): se carga con un especificador variable para que tsc no la analice. */
const toolPath = new URL('../../../../tools/pharmacy-duty/ocr.mjs', import.meta.url).href;
interface Entry {
  name: string;
  address: string;
  phone: string;
  review?: string;
}
interface Known {
  byPhone: Map<string, Entry>;
  byName: Map<string, Entry>;
}
interface Tool {
  parseZarateCard(lines: string[]): { day: number; pharmacies: { name: string; address: string }[] } | null;
  dateDays(cards: { day: number }[], month: string): Map<string, { day: number }>;
  matchName(name: string, dir: Map<string, { name: string }>): string | null;
  pickAddress(ocr: string, dir?: string): string;
  parseZarateDirectory(js: string): { zarate: Map<string, Entry>; lima: Map<string, Entry> };
  parseAfficheLines(lines: string[], year: number, month: number): { dates: string[]; lines: string[]; only: { name: string; date: string }[] }[];
  afficheLine(line: string, known: Known): Entry;
}
const tool = (await import(/* @vite-ignore */ toolPath)) as Tool;

// Renglones tal como los devuelve Tesseract (diciembre de 2026, con sus errores).
describe('OCR de carteles de farmacias (tools/pharmacy-duty/ocr.mjs)', () => {
  it('Zárate: una tarjeta, las fechas de las tarjetas (con el 30 de noviembre al principio) y los nombres del directorio', () => {
    const card = tool.parseZarateCard(['LUNES 07', 'SOCIAL ESPAÑOLA', 'Independencia 899', 'VAN MARREWIJK', 'Justa Lima 1877', 'C.R. SALUD', 'Sarmiento 540'])!;
    expect(card.day).toBe(7);
    expect(card.pharmacies).toEqual([
      { name: 'SOCIAL ESPAÑOLA', address: 'Independencia 899' },
      { name: 'VAN MARREWIJK', address: 'Justa Lima 1877' },
      { name: 'C.R. SALUD', address: 'Sarmiento 540' },
    ]);
    const dates = tool.dateDays([{ day: 30 }, { day: 1 }, { day: 2 }, { day: 2 }, { day: 31 }], '2026-12');
    expect([...dates.keys()]).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-31']);
    const dir = tool.parseZarateDirectory(
      "const farmacias = {\n zárate: [ { farmacia: 'Palacios', teléfono: '03487-1', dirección: 'Félix Pagola 899' }, { farmacia: 'Pérez Márquez', teléfono: '', dirección: 'Rivadavia 545' } ],\n lima: [ { farmacia: 'Fernández', teléfono: '03487-480387', dirección: 'Av. 11 Nº 500' } ],\n}",
    );
    expect(tool.matchName('PÉREZ MÁRQUEZ', dir.zarate)).toBe('Pérez Márquez');
    expect(tool.matchName('PALACIQS', dir.zarate)).toBe('Palacios');
    expect(tool.matchName('FERNANDEZ', dir.lima)).toBe('Fernández');
    expect(tool.matchName('NUEVA', dir.zarate)).toBeNull();
    // La dirección del directorio si se parece; si no hay, la del OCR con «N°».
    expect(tool.pickAddress('Eálix Panola 299', 'Félix Pagola 899')).toBe('Félix Pagola 899');
    expect(tool.pickAddress('Calle 7 No 324', undefined)).toBe('Calle 7 N° 324');
    expect(tool.pickAddress('Av. Gallesio 416', 'Ruta 6 km 3')).toBe('Av. Gallesio 416');
  });

  it('Santa Fe: turnos con sus fechas, avisos «sólo del …» y farmacias reconocidas por el teléfono o el nombre', () => {
    const lines = [
      'Desde 8 hs. .. 01/12 - hasta 8 hs. .. 02/12',
      'Desde 8 hs. .. 13/12 - hasta 8 hs. .. 14/12',
      'Banchi0 ............... Irigoyen Freyre 2200 TY 452 2268',
      'BIUNO oncoconanenersosononas AV. Gral. Paz 5550 ** 460 2204',
      'AZANZA cemmenrersnsesnarsesno» SAM Martín 3001 TB 481 1118',
      'La farmacia Azanza estará de turno sólo del 01/12 al 02/12.',
      'DECIMO TURNO',
      'Desde 8 hs. .. 31/12 - hasta 8 hs. .. 01/01',
      'QueglaS ............... 12 de Infantería 4400',
      'Las Flores Il - M 8 - Dto. 379 - P. Baja ** 489 7439',
    ];
    const turns = tool.parseAfficheLines(lines, 2026, 12);
    expect(turns.map((t) => t.dates)).toEqual([['2026-12-01', '2026-12-13'], ['2026-12-31']]);
    expect(turns[0]!.lines).toHaveLength(3);
    expect(turns[0]!.only).toEqual([{ name: 'Azanza', date: '2026-12-01' }]);
    // El renglón que sigue en otro renglón se une al anterior.
    expect(turns[1]!.lines[0]).toContain('Las Flores');
    const known: Known = {
      byPhone: new Map([['4522268', { name: 'Banchio', address: 'Irigoyen Freyre 2200', phone: '452 2268' }]]),
      byName: new Map([['bruno', { name: 'Bruno', address: 'Av. Gral. Paz 5550', phone: '460 2204' }]]),
    };
    expect(tool.afficheLine(lines[2]!, known)).toEqual({ name: 'Banchio', address: 'Irigoyen Freyre 2200', phone: '452 2268' });
    // Sin teléfono conocido: por el nombre («BIUNO» está a dos letras de «bruno»).
    expect(tool.afficheLine(lines[3]!, known).name).toBe('Bruno');
    // Desconocida: queda marcada para revisar.
    expect(tool.afficheLine(lines[4]!, known).review).toBe(lines[4]);
  });
});
