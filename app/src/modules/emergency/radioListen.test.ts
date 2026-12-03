import { describe, expect, it } from 'vitest';
import { nearestFm, streamUrl } from './radioListen';

describe('radio por internet y del teléfono', () => {
  it('cada emisora de Radio Nacional tiene su transmisión, con las excepciones al patrón', () => {
    expect(streamUrl('AR', 'LRA 1')).toBe('https://sa.mp3.icecast.magma.edge-access.net/sc_rad1');
    expect(streamUrl('AR', 'LRA 30')).toMatch(/sc_rad30$/);
    expect(streamUrl('AR', 'LRA 25')).toMatch(/sc_rad72$/);
    expect(streamUrl('AR', 'LRA 56')).toMatch(/sc_rad34$/);
    expect(streamUrl('AR', 'LRA 343')).toBeNull();
    expect(streamUrl('UY', 'LRA 1')).toBeNull();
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
