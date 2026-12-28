import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { medFinished, medScheduleText, parseTimes } from './medText';

const t = ((k: string) => k) as unknown as TFunction;
const med = { name: 'Fenobarbital', dose: '', schedule: '' };

describe('medicación de mascotas: horarios libres y fechas', () => {
  it('los horarios escritos se ordenan y se limpian', () => {
    expect(parseTimes('20, 8:00 y 14:30; 8')).toEqual(['08:00', '14:30', '20:00']);
    expect(parseTimes('25:00, 9:75, abc')).toEqual([]);
  });
  it('los horarios libres mandan sobre los calculados', () => {
    expect(medScheduleText({ ...med, everyHours: 12, firstTime: '08:00', times: ['08:00', '14:00'] }, t)).toBe('08:00 · 14:00');
    expect(medScheduleText({ ...med, everyHours: 48, times: ['09:00'] }, t)).toBe('medical.freq.48: 09:00');
  });
  it('terminada: con «hasta» ya pasado', () => {
    expect(medFinished({ ...med, until: '2026-12-01' }, '2026-12-27')).toBe(true);
    expect(medFinished({ ...med, until: '2026-12-27' }, '2026-12-27')).toBe(false);
    expect(medFinished(med, '2026-12-27')).toBe(false);
  });
});
