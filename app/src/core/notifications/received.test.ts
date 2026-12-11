import { describe, expect, it } from 'vitest';
import { describePush } from './received';
import { lightningNotification } from './format';

describe('describePush («Avisos recibidos»)', () => {
  const at = Date.parse('2026-12-11T15:00:00Z');
  const lightning = { placeId: 'casa', label: 'Casa', distanceKm: 12, bearing: 90, fixAt: null };

  it('arma el mismo texto que la notificación de la web, con la hora del envío, y la pantalla que abre', () => {
    expect(describePush({ type: 'lightning', lightning }, 'es', at)).toEqual({ ...lightningNotification(lightning, 'es', at), url: '#/weather/forecast' });
    expect(describePush({ type: 'outing', outing: { outingId: 'a b', title: 'T', body: 'B' } }, 'es', at)).toEqual({ title: 'T', body: 'B', url: '#/training/outings/a%20b' });
  });

  it('un tipo desconocido o sin datos no se muestra', () => {
    expect(describePush({ type: 'algo-nuevo' }, 'es', at)).toBeNull();
    expect(describePush({ type: 'rain' }, 'es', at)).toBeNull();
  });
});
