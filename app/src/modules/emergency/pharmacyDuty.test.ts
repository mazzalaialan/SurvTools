import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dutyDate, dutyItems, dutyNow, schemeAt, turnOn, type DutyData, type DutyScheme } from './pharmacyDuty';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

// Como el turnero 2026 de Rosario: 26 turnos, el 1 de enero es el turno 2.
const scheme: DutyScheme = {
  id: 'rosario',
  city: 'Rosario',
  center: { lat: -32.9468, lon: -60.6393 },
  radiusKm: 15,
  calendar: '2026',
  validFrom: '2026-01-01',
  validTo: '2026-12-31',
  changeHour: 8,
  source: 'Colegio',
  sourceUrl: 'https://example.org',
  cycle: { length: 26, refDate: '2026-01-01', refTurn: 2 },
  turns: Array.from({ length: 26 }, (_, i) => [{ name: `Turno ${i + 1}`, address: 'Calle 1', lat: -32.95, lon: -60.64 }]),
  allDay: [
    { name: 'Siempre', address: 'Calle 2', lat: -32.9, lon: -60.6 },
    { name: 'Turno 1', address: 'Calle 1' },
  ],
};

describe('farmacias de turno', () => {
  it('calcula el turno con el ciclo, igual que la tabla del turnero', () => {
    expect(turnOn(scheme, '2026-01-01')).toBe(2);
    expect(turnOn(scheme, '2026-01-25')).toBe(26);
    expect(turnOn(scheme, '2026-01-26')).toBe(1);
    expect(turnOn(scheme, '2026-11-08')).toBe(1);
    expect(turnOn(scheme, '2026-12-04')).toBe(1);
    expect(turnOn(scheme, '2026-12-31')).toBe(2);
    // Fuera del período sigue contando (en ambos sentidos).
    expect(turnOn(scheme, '2027-01-01')).toBe(3);
    expect(turnOn(scheme, '2025-12-31')).toBe(1);
  });

  it('con la lista de días, usa la lista', () => {
    expect(turnOn({ days: { '2026-12-06': 7 } }, '2026-12-06')).toBe(7);
    expect(turnOn({ days: { '2026-12-06': 7 } }, '2026-12-07')).toBeNull();
  });

  it('antes de las 8 sigue el turno del día anterior', () => {
    expect(dutyDate(scheme, at(2026, 12, 6, 7))).toBe('2026-12-05');
    expect(dutyDate(scheme, at(2026, 12, 6, 8))).toBe('2026-12-06');
    expect(dutyDate(scheme, at(2026, 1, 1, 3))).toBe('2025-12-31');
  });

  it('con cambio a las 8:30, a las 8:15 sigue el turno anterior', () => {
    const h = { ...scheme, changeHour: 8.5 };
    expect(dutyDate(h, new Date(2026, 11, 6, 8, 15))).toBe('2026-12-05');
    expect(dutyDate(h, new Date(2026, 11, 6, 8, 30))).toBe('2026-12-06');
    expect(dutyNow(h, new Date(2026, 11, 6, 9))!.until).toEqual(new Date(2026, 11, 7, 8, 30));
  });

  it('dice hasta cuándo rige y si el calendario venció', () => {
    const d = dutyNow(scheme, at(2026, 12, 6, 7))!;
    expect(d.date).toBe('2026-12-05');
    expect(d.turn).toBe(2);
    expect(d.until).toEqual(new Date(2026, 11, 6, 8));
    expect(d.expired).toBe(false);
    expect(dutyNow(scheme, at(2027, 1, 2))!.expired).toBe(true);
  });

  it('elige el calendario que cubre el lugar', () => {
    const data: DutyData = { country: 'AR', generatedAt: '2026-12-06', source: '', schemes: [scheme] };
    expect(schemeAt(data, -32.95, -60.66)?.id).toBe('rosario');
    expect(schemeAt(data, -34.6, -58.4)).toBeNull();
    expect(schemeAt(null, -32.95, -60.66)).toBeNull();
  });

  it('junta las de turno y las de 24 horas, sin repetir y por distancia', () => {
    const items = dutyItems(dutyNow(scheme, at(2026, 11, 8))!, -32.95, -60.64);
    expect(items.map((i) => [i.name, i.allDay])).toEqual([
      ['Turno 1', false],
      ['Siempre', true],
    ]);
    expect(items[0]?.distance).toBeLessThan(1);
  });

  it('el archivo de la app trae Rosario completo', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const r = data.schemes.find((s) => s.id === 'rosario')!;
    expect(r.turns).toHaveLength(26);
    expect(r.cycle).toEqual({ length: 26, refDate: '2026-01-01', refTurn: 2 });
    expect(r.turns.every((t) => t.length >= 10)).toBe(true);
    expect(r.allDay.length).toBeGreaterThanOrEqual(15);
    const all = [...r.turns.flat(), ...r.allDay];
    // Casi todas ubicadas (Georef), y todas con nombre y dirección.
    expect(all.filter((p) => p.lat != null).length / all.length).toBeGreaterThan(0.85);
    expect(all.every((p) => p.name && p.address)).toBe(true);
  });

  it('el archivo de la app trae Hurlingham: 8 grupos, el del 6/12/2026 coincide con el Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const h = data.schemes.find((s) => s.id === 'hurlingham')!;
    expect(h.turns).toHaveLength(8);
    expect(h.inferred).toBe(true);
    expect(h.changeHour).toBe(8.5);
    const d = dutyNow(h, at(2026, 12, 6))!;
    expect(d.pharmacies.map((p) => p.name).sort()).toEqual(['Farmacia Behigo', 'Farmacia Campagnolo', 'Farmacia Moreno']);
    expect(schemeAt(data, -34.58818, -58.62626)?.id).toBe('hurlingham');
    expect(schemeAt(data, -32.95, -60.66)?.id).toBe('rosario');
  });
});
