import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '@/core/settings/settings';
import { countryHelp, telOf } from './types';

describe('teléfonos de ayuda del país (plantas, hongos, fauna, fuego)', () => {
  it('Argentina: centro toxicológico y ambulancia', () => {
    const h = countryHelp('AR', 'es');
    expect(h.help).toBe('Centro Nacional de Intoxicaciones (0800-333-0160) o al 107');
    expect(h.fire).toBe('100');
    expect(h.medical).toBe('107 o al 911');
  });

  it('cada país usa sus números, no los argentinos', () => {
    expect(countryHelp('CL', 'es')).toMatchObject({ fire: '132', ambulance: '131', poison: '+56 2 2635 3800' });
    expect(countryHelp('BR', 'pt').help).toBe('o Disque-Intoxicação (Anvisa, rede de centros de informação toxicológica) (0800 722 6001) ou 192');
    expect(countryHelp('UY', 'en').medical).toBe('911');
  });

  it('sin centro toxicológico cargado (Bolivia, Paraguay) queda ambulancia y emergencias', () => {
    const h = countryHelp('BO', 'es');
    expect(h.poison).toBeUndefined();
    expect(h.help).toBe('118 o al 110');
    for (const c of COUNTRIES) expect(countryHelp(c, 'es').help).not.toBe('');
  });

  it('arma el enlace de llamada', () => {
    expect(telOf('0800-333-0160')).toBe('tel:08003330160');
    expect(telOf('+56 2 2635 3800')).toBe('tel:+56226353800');
  });
});
