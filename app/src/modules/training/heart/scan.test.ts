import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanFor } from './hr';

afterEach(() => vi.useRealTimers());

describe('buscar la banda antes de reconectar (Android)', () => {
  const scanner = (results: string[], fail = false) => {
    const c = {
      requestLEScan: vi.fn(async (_o: unknown, cb: (r: { device: { deviceId: string } }) => void) => {
        if (fail) throw new Error('Bluetooth disabled');
        for (const id of results) cb({ device: { deviceId: id } });
      }),
      stopLEScan: vi.fn(async () => undefined),
    };
    return c as typeof c & Parameters<typeof scanFor>[0];
  };

  it('la encuentra: corta el escaneo enseguida, aunque vengan otras bandas antes', async () => {
    const c = scanner(['otra', 'D2:22:41:9C:EC:05', 'D2:22:41:9C:EC:05']);
    expect(await scanFor(c, 'D2:22:41:9C:EC:05')).toBe(true);
    expect(c.stopLEScan).toHaveBeenCalledTimes(1);
  });

  it('no aparece en el plazo (apagada o lejos): false y deja de escanear', async () => {
    vi.useFakeTimers();
    const c = scanner(['otra']);
    const found = scanFor(c, 'D2:22:41:9C:EC:05', 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await found).toBe(false);
    expect(c.stopLEScan).toHaveBeenCalledTimes(1);
  });

  it('el escaneo falla (Bluetooth apagado): false sin esperar el plazo', async () => {
    expect(await scanFor(scanner([], true), 'x', 60_000)).toBe(false);
  });
});
