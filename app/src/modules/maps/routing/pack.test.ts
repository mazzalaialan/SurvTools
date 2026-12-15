import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encode } from './testGraph';

vi.mock('@/core/settings/settings', () => ({ useSettings: { getState: () => ({ settings: { serverUrl: 'https://srv.test/' } }) } }));

/** Cache Storage mínimo en memoria, que guarda el cuerpo binario y los encabezados. */
function fakeCaches() {
  const store = new Map<string, { body: ArrayBuffer; headers: Headers }>();
  const cache = {
    match: async (url: string) => (store.has(url) ? new Response(store.get(url)!.body, { headers: store.get(url)!.headers }) : undefined),
    put: async (url: string, res: Response) => void store.set(url, { body: await res.arrayBuffer(), headers: new Headers(res.headers) }),
    delete: async (url: string) => store.delete(url),
  };
  vi.stubGlobal('caches', { open: async () => cache });
  return store;
}

const key = (file: string) => new URL(`${import.meta.env.BASE_URL}data/${file}`, location.href).href;
const INDEX_AR = {
  country: 'AR',
  osmDate: '2026-12-05',
  generatedAt: '2026-12-13',
  license: 'ODbL',
  regions: [{ region: 'AR-AMBA', name: 'Ciudad de Buenos Aires y conurbano', file: 'routes-AR-AMBA.bin', bytes: 1234 }],
};
const GRAPH = encode([[-34.6, -58.4], [-34.6, -58.39]], [{ a: 0, b: 1, speed: 30 }]);

function fakeNet(routes: Record<string, unknown>) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url);
      const r = routes[url];
      return r === undefined ? new Response('no', { status: 404 }) : new Response(r instanceof ArrayBuffer ? r : JSON.stringify(r));
    }),
  );
  return asked;
}

describe('rutas en auto por zona (descarga opcional)', () => {
  beforeEach(() => {
    vi.resetModules();
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    vi.stubGlobal('location', { href: 'https://app.test/' });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('baja una zona, la guarda con la fecha de la lista, la lee y la borra', async () => {
    const store = fakeCaches();
    fakeNet({ 'https://srv.test/api/data/routes-AR.json': INDEX_AR, 'https://srv.test/api/data/routes-AR-AMBA.bin': GRAPH, 'https://srv.test/api/data/index.json': { files: {} } });
    const { useRouteStore, loadRouteGraph } = await import('./pack');
    await useRouteStore.getState().check();
    expect(useRouteStore.getState().regions['routes-AR-AMBA.bin']).toBe('missing');
    await useRouteStore.getState().download('routes-AR-AMBA.bin');
    expect(useRouteStore.getState().regions['routes-AR-AMBA.bin']).toBe('ready');
    expect((await loadRouteGraph('routes-AR-AMBA.bin'))?.e).toBe(1);
    // Una lista más nueva la marca para actualizar.
    store.get(key('routes-AR-AMBA.bin'))!.headers.set('x-vikarg-date', '2026-09-01');
    await useRouteStore.getState().check();
    expect(useRouteStore.getState().regions['routes-AR-AMBA.bin']).toBe('outdated');
    await useRouteStore.getState().remove('routes-AR-AMBA.bin');
    expect(store.has(key('routes-AR-AMBA.bin'))).toBe(false);
    expect(await loadRouteGraph('routes-AR-AMBA.bin')).toBeNull();
  });

  it('una descarga cortada o que no es un grafo no se guarda', async () => {
    const store = fakeCaches();
    fakeNet({ 'https://srv.test/api/data/routes-AR.json': INDEX_AR, 'https://srv.test/api/data/routes-AR-AMBA.bin': GRAPH.slice(0, GRAPH.byteLength - 3), 'https://srv.test/api/data/index.json': { files: {} } });
    const { useRouteStore } = await import('./pack');
    await useRouteStore.getState().check();
    await useRouteStore.getState().download('routes-AR-AMBA.bin');
    expect(store.has(key('routes-AR-AMBA.bin'))).toBe(false);
    expect(useRouteStore.getState().regions['routes-AR-AMBA.bin']).toBe('missing');
  });

  it('sola, como mucho cada 12 horas, vuelve a bajar las zonas guardadas que cambiaron', async () => {
    const store = fakeCaches();
    const asked = fakeNet({ 'https://srv.test/api/data/routes-AR.json': INDEX_AR, 'https://srv.test/api/data/routes-AR-AMBA.bin': GRAPH, 'https://srv.test/api/data/index.json': { files: {} } });
    const { useRouteStore, updateRouteZones } = await import('./pack');
    await useRouteStore.getState().download('routes-AR-AMBA.bin');
    store.get(key('routes-AR-AMBA.bin'))!.headers.set('x-vikarg-date', '2026-09-01');
    asked.length = 0;
    expect(await updateRouteZones()).toBe(1);
    expect(asked).toContain('https://srv.test/api/data/routes-AR-AMBA.bin');
    expect(useRouteStore.getState().regions['routes-AR-AMBA.bin']).toBe('ready');
    // Otra vez enseguida: no pregunta nada.
    store.get(key('routes-AR-AMBA.bin'))!.headers.set('x-vikarg-date', '2026-09-01');
    asked.length = 0;
    expect(await updateRouteZones()).toBe(0);
    expect(asked).toEqual([]);
  });

  it('no baja nada que no sea un archivo de zona', async () => {
    fakeCaches();
    const asked = fakeNet({});
    const { useRouteStore } = await import('./pack');
    await useRouteStore.getState().download('../secreto.bin');
    expect(asked).toEqual([]);
  });
});
