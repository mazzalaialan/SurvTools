import { beforeEach, describe, expect, it } from 'vitest';
import { useSettings } from '@/core/settings/settings';
import { loadPassStatus, resetPassStatus } from './passStatus';

const body = { fetchedAt: 1, stale: false, passes: { 'Paso Jama': { open: true, hours: '09:00-19:15' }, 'Paso Agua Negra': { open: false } } };

describe('estado en vivo de los pasos', () => {
  beforeEach(() => {
    resetPassStatus();
    useSettings.setState({ settings: { ...useSettings.getState().settings, serverUrl: 'https://srv.example/' } });
  });

  it('lo pide al servidor propio y lo guarda 5 minutos', async () => {
    let t = 0;
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      return new Response(JSON.stringify(body));
    }) as unknown as typeof fetch;
    expect((await loadPassStatus(f, () => t))?.passes['Paso Jama']?.open).toBe(true);
    t += 4 * 60_000;
    await loadPassStatus(f, () => t);
    expect(urls).toEqual(['https://srv.example/api/passes/status']);
    t += 2 * 60_000;
    await loadPassStatus(f, () => t);
    expect(urls).toHaveLength(2);
  });

  it('sin servidor o si falla, no hay estado (el paso se muestra igual)', async () => {
    const bad = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    expect(await loadPassStatus(bad)).toBeNull();
    useSettings.setState({ settings: { ...useSettings.getState().settings, serverUrl: '' } });
    const never = (async () => {
      throw new Error('no debería llamarse');
    }) as unknown as typeof fetch;
    expect(await loadPassStatus(never)).toBeNull();
  });
});
