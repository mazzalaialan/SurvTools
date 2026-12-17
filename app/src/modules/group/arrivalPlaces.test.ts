import { describe, expect, it } from 'vitest';
import { arrivalPlacesText } from './arrivalPlaces';
import type { ServiceData } from '@/modules/emergency/services';

const service = (category: ServiceData['category'], places: ServiceData['places']): ServiceData => ({ country: 'AR', category, generatedAt: '2026-12-16', source: '', places });

describe('lugares para los avisos de llegada', () => {
  it('una línea por lugar, con el tipo y sin tabuladores en los nombres', () => {
    const text = arrivalPlacesText(
      [{ lat: -34.59, lon: -58.637, label: 'Hurlingham,\tBuenos Aires' }],
      service('transport', [
        { name: 'Aeropuerto Internacional Ministro Pistarini', lat: -34.817, lon: -58.54, code: 'EZE' },
        { name: 'Terminal de Ómnibus Mendoza', lat: -32.895, lon: -68.831 },
      ]),
      service('fuel', [{ name: 'YPF', lat: -34.6, lon: -58.64 }]),
    );
    expect(text.split('\n')).toEqual([
      't\t-34.59\t-58.637\tHurlingham, Buenos Aires',
      'a\t-34.817\t-58.54\tAeropuerto Internacional Ministro Pistarini\tEZE',
      'b\t-32.895\t-68.831\tTerminal de Ómnibus Mendoza',
      'f\t-34.6\t-58.64',
    ]);
  });

  it('sin archivos de servicios, solo las localidades', () => {
    expect(arrivalPlacesText([{ lat: 1, lon: 2, label: 'X' }], null, null)).toBe('t\t1\t2\tX');
  });
});
