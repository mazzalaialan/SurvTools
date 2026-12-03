import { describe, expect, it } from 'vitest';
import { isHls, nearestFm, streamUrl } from './radioListen';

describe('radio por internet y del teléfono', () => {
  it('cada emisora de Radio Nacional tiene su transmisión, con las excepciones al patrón', () => {
    expect(streamUrl({ country: 'AR', call: 'LRA 1', city: 'Ciudad de Buenos Aires' })).toBe('https://sa.mp3.icecast.magma.edge-access.net/sc_rad1');
    expect(streamUrl({ country: 'AR', call: 'LRA 30', city: '' })).toMatch(/sc_rad30$/);
    expect(streamUrl({ country: 'AR', call: 'LRA 25', city: '' })).toMatch(/sc_rad72$/);
    expect(streamUrl({ country: 'AR', call: 'LRA 56', city: '' })).toMatch(/sc_rad34$/);
    expect(streamUrl({ country: 'AR', call: 'LRA 343', city: '' })).toBeNull();
    expect(streamUrl({ country: 'BO', call: 'Red Patria Nueva', city: 'La Paz' })).toBeNull();
  });

  it('en los otros países: una para toda la red (Uruguay), una por ciudad (Paraguay) o por zona, con Santiago para el resto (Chile)', () => {
    expect(streamUrl({ country: 'UY', call: 'CX230 Radio Uruguay', city: 'Rivera' })).toBe('https://radios.iwstreaming.uy/8036/stream');
    expect(streamUrl({ country: 'PY', call: 'Radio Nacional del Paraguay', city: 'Pilar' })).toMatch(/700am$/);
    expect(streamUrl({ country: 'CL', call: 'Radio Bío-Bío', city: 'Puerto Varas' })).toMatch(/biobiopuertomontt\//);
    expect(streamUrl({ country: 'CL', call: 'Radio Bío-Bío', city: 'Arica' })).toMatch(/biobiosantiago\//);
    const rio = streamUrl({ country: 'BR', call: 'Rádio Nacional do Rio de Janeiro', city: 'Rio de Janeiro' });
    expect(rio).toMatch(/radionacionalriodejaneiro\/playlist\.m3u8$/);
    expect(isHls(rio!)).toBe(true);
    expect(isHls(streamUrl({ country: 'UY', call: 'CX26 Radio Uruguay', city: 'Montevideo' })!)).toBe(false);
  });

  it('para sintonizar en el teléfono se elige la más cercana con FM (el teléfono no recibe AM)', () => {
    const list = [
      { call: 'LRA 1', fm: null },
      { call: 'LRA 5', fm: 104.5 },
    ];
    expect(nearestFm(list)?.call).toBe('LRA 5');
    expect(nearestFm([{ call: 'LRA 1', fm: null }])).toBeNull();
  });
});
