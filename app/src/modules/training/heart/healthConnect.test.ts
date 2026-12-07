import { describe, expect, it } from 'vitest';
import { matchSession, type HcSession } from './healthConnect';

const H = 3_600_000;
const s = (id: string, start: number, end: number): HcSession => ({ id, origin: 'com.xiaomi.wearable', type: 53, title: null, start, end, hasRoute: true });

describe('matchSession', () => {
  it('toma el entrenamiento que más se cruza con la salida', () => {
    const list = [s('a', 0, 2 * H), s('b', 1.5 * H, 4 * H)];
    expect(matchSession(list, 1.6 * H, 4 * H)?.id).toBe('b');
  });

  it('acepta el reloj empezado unos minutos antes o después', () => {
    expect(matchSession([s('a', -5 * 60_000, 2 * H + 10 * 60_000)], 0, 2 * H)?.id).toBe('a');
  });

  it('no toma una caminata corta dentro de una salida larga, ni una que no se cruza', () => {
    expect(matchSession([s('corta', H, H + 10 * 60_000)], 0, 5 * H)).toBeNull();
    expect(matchSession([s('otra', 6 * H, 7 * H)], 0, 5 * H)).toBeNull();
  });

  it('una salida corta dentro de un entrenamiento largo del reloj sí coincide, y también un reloj iniciado tarde', () => {
    expect(matchSession([s('largo', 0, 5 * H)], H, 2 * H)?.id).toBe('largo');
    expect(matchSession([s('tarde', 0.8 * H, 2 * H)], 0, 2 * H)?.id).toBe('tarde');
    expect(matchSession([s('muy-tarde', 1.2 * H, 2 * H)], 0, 2 * H)).toBeNull();
  });
});
