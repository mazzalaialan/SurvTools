import { describe, expect, it, vi } from 'vitest';

// El paquete del país (Argentina, el primero) se pide enseguida; la pregunta por los otros se demora hasta abrir `gate`.
let open: () => void = () => {};
const gate = new Promise<void>((ok) => (open = ok));
vi.mock('@/modules/emergency/dataFile', () => ({
  hasDataFile: vi.fn(async (f: string) => {
    if (!f.endsWith('-AR.json')) await gate;
    return false;
  }),
  peekDataFile: vi.fn(async () => null),
  loadDataFile: vi.fn(async () => ({ features: [], sources: {} })),
}));

import { loadPopular, resetPopular } from './popular';

describe('loadPopular', () => {
  it('no devuelve cero paquetes si se vacía la lista mientras lee (carrera con la descarga del país)', async () => {
    const pending = loadPopular();
    await new Promise((r) => setTimeout(r, 0));
    resetPopular(); // la descarga del país terminó justo ahora
    open();
    expect(await pending).toHaveLength(1);
  });
});
