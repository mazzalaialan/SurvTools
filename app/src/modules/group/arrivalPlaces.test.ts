import { describe, expect, it } from 'vitest';
import { arrivalPlacesText } from './arrivalPlaces';
import type { ServiceData } from '@/modules/emergency/services';

const service = (category: ServiceData['category'], places: ServiceData['places']): ServiceData => ({ country: 'AR', category, generatedAt: '2026-12-16', source: '', places });

describe('lugares para los avisos de llegada', () => {
  it('una línea por lugar, con el tipo y sin tabuladores en los nombres; los aeropuertos no (los trae la APK)', () => {
    const text = arrivalPlacesText(
      'AR',
      [{ lat: -34.59, lon: -58.637, label: 'Hurlingham,\tBuenos Aires' }],
      service('transport', [
        { name: 'Aeropuerto Internacional Ministro Pistarini', lat: -34.817, lon: -58.54, code: 'EZE' },
        { name: 'Terminal de Ómnibus Mendoza', lat: -32.895, lon: -68.831 },
        { name: 'Buquebus', lat: -34.6, lon: -58.36, type: 'Terminal de ferry' },
        { name: 'Retiro', lat: -34.59, lon: -58.37, type: 'Estación de tren' },
        { name: '', lat: -34.6, lon: -58.38, type: 'Boca de subte' },
      ]),
      service('fuel', [{ name: 'YPF', lat: -34.6, lon: -58.64 }]),
    );
    expect(text.split('\n')).toEqual([
      'h\tAR',
      't\t-34.59\t-58.637\tHurlingham, Buenos Aires',
      'b\t-32.895\t-68.831\tTerminal de Ómnibus Mendoza',
      'p\t-34.6\t-58.36\tBuquebus',
      's\t-34.6\t-58.38',
      'f\t-34.6\t-58.64',
    ]);
  });

  it('las vías, una línea por tramo con sus enteros', () => {
    expect(arrivalPlacesText('AR', [], null, null, [{ generatedAt: 'x', lines: [[-3459000, -5837000, -3460000, -5837000]] }])).toBe('h\tAR\nl\t-3459000,-5837000,-3460000,-5837000');
  });

  it('sin archivos de servicios, solo las localidades', () => {
    expect(arrivalPlacesText('CL', [{ lat: 1, lon: 2, label: 'X' }], null, null)).toBe('h\tCL\nt\t1\t2\tX');
  });
});
