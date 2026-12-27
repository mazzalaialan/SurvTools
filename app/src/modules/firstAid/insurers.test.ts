import { describe, expect, it } from 'vitest';
import data from '../../../public/data/insurers-AR.json';
import { COMMON_INSURERS, officialInsurer } from './insurers';

const KINDS = ['emergency', 'urgent', 'home', 'member', 'appointments', 'other'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const textOrNull = (v: unknown) => v === null || (typeof v === 'string' && v.trim() !== '');

describe('insurers-AR.json (teléfonos oficiales de obras sociales y prepagas)', () => {
  it('tiene el formato publicado: versión, fecha, id únicos, dial válido y fuente y fecha en cada número', () => {
    expect(data.version).toBe(1);
    expect(data.generatedAt).toMatch(DAY);
    const ids = data.insurers.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const phoneIds = data.insurers.flatMap((i) => i.phones.map((p) => p.id));
    expect(new Set(phoneIds).size).toBe(phoneIds.length);
    for (const i of data.insurers) {
      expect(i.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(i.name.trim()).not.toBe('');
      expect(Array.isArray(i.aliases)).toBe(true);
      expect(i.website === null || /^https:\/\//.test(i.website)).toBe(true);
      for (const p of i.phones) {
        expect(p.id.startsWith(`${i.id}-`)).toBe(true);
        expect(KINDS).toContain(p.kind);
        expect(p.label.trim()).not.toBe('');
        expect(p.number.trim()).not.toBe('');
        expect(p.dial).toMatch(/^\+?[0-9*#]+$/);
        // Lo que se marca sale del número que se muestra (en los de letras, «0800 888 66468», el dial puede dejar la última cifra afuera).
        expect(p.number.replace(/\D/g, '').startsWith(p.dial.replace(/\D/g, ''))).toBe(true);
        for (const v of [p.area, p.plan, p.hours]) expect(textOrNull(v)).toBe(true);
        expect(p.source).toMatch(/^https:\/\//);
        expect(p.checkedAt).toMatch(DAY);
      }
    }
  });

  it('los nombres de Argentina de la lista salen del paquete, y se lo encuentra por el nombre escrito de cualquier manera', () => {
    for (const i of data.insurers) expect(COMMON_INSURERS).toContain(i.name);
    expect(officialInsurer('osde')?.id).toBe('osde');
    expect(officialInsurer('Medife')?.id).toBe('medife');
    expect(officialInsurer('INSSJP')?.id).toBe('pami');
    expect(officialInsurer('Accord Salud')).toBeUndefined(); // sin teléfonos confirmados todavía
    expect(officialInsurer('Otra cualquiera')).toBeUndefined();
  });
});
