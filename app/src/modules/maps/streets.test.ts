import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/core/settings/settings', () => ({ useSettings: { getState: () => ({ settings: { serverUrl: 'https://srv.test/' } }) } }));

/** Cache Storage mínimo en memoria. */
function fakeCaches() {
  const store = new Map<string, string>();
  const cache = {
    match: async (url: string) => (store.has(url) ? new Response(store.get(url)!) : undefined),
    put: async (url: string, res: Response) => void store.set(url, await res.text()),
    delete: async (url: string) => store.delete(url),
  };
  vi.stubGlobal('caches', { open: async () => cache });
  return store;
}

const key = (file: string) => new URL(`${import.meta.env.BASE_URL}data/${file}`, location.href).href;

const INDEX_AR = {
  country: 'AR',
  osmDate: '2026-12-05',
  generatedAt: '2026-12-06',
  license: 'ODbL',
  regions: [
    { region: 'AR-M', name: 'Mendoza', file: 'streets-AR-M.json', bytes: 1222515 },
    { region: 'AR-C', name: 'Ciudad Autónoma de Buenos Aires', file: 'streets-AR-C.json', bytes: 628947 },
  ],
};
const PACK_M = { country: 'AR', region: 'AR-M', regionName: 'Mendoza', generatedAt: '2026-12-06', places: ['Godoy Cruz'], names: ['San Martín'], streets: [0, -3292000, -6884000, 0], crossings: [] };

function fakeNet(routes: Record<string, unknown>) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url);
      return url in routes ? new Response(JSON.stringify(routes[url])) : new Response('no', { status: 404 });
    }),
  );
  return asked;
}

describe('calles y cruces por provincia (descarga opcional)', () => {
  beforeEach(() => {
    vi.resetModules();
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    vi.stubGlobal('location', { href: 'https://app.test/' });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('lee la lista de provincias del servidor y marca cada una como bajada, desactualizada o faltante', async () => {
    const store = fakeCaches();
    store.set(key('streets-AR-M.json'), JSON.stringify({ ...PACK_M, generatedAt: '2026-11-01' }));
    fakeNet({ 'https://srv.test/api/data/streets-AR.json': INDEX_AR, 'https://srv.test/api/data/index.json': { files: {} } });
    const { useStreetStore } = await import('./streets');
    await useStreetStore.getState().check();
    const s = useStreetStore.getState();
    expect(s.index.AR?.regions.map((r) => r.name)).toEqual(['Mendoza', 'Ciudad Autónoma de Buenos Aires']);
    expect(s.regions['streets-AR-M.json']).toBe('outdated');
    expect(s.regions['streets-AR-C.json']).toBe('missing');
    // Chile no está en el servidor: sin lista, no se ofrece.
    expect(s.index.CL).toBeNull();
    // La lista queda guardada para mostrarla sin conexión.
    expect(store.has(key('streets-AR.json'))).toBe(true);
  });

  it('sin conexión y sin la lista guardada no pide nada', async () => {
    fakeCaches();
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const asked = fakeNet({});
    const { useStreetStore } = await import('./streets');
    await useStreetStore.getState().check();
    expect(useStreetStore.getState().index.AR).toBeNull();
    expect(asked).toEqual([]);
  });

  it('baja una provincia del servidor, la guarda tal cual y la borra', async () => {
    const store = fakeCaches();
    const asked = fakeNet({ 'https://srv.test/api/data/streets-AR.json': INDEX_AR, 'https://srv.test/api/data/streets-AR-M.json': PACK_M, 'https://srv.test/api/data/index.json': { files: {} } });
    const { useStreetStore, storedStreetFiles, loadStreetPack } = await import('./streets');
    await useStreetStore.getState().download('streets-AR-M.json');
    expect(asked).toContain('https://srv.test/api/data/streets-AR-M.json');
    expect(useStreetStore.getState().regions['streets-AR-M.json']).toBe('ready');
    expect(await storedStreetFiles()).toEqual(['streets-AR-M.json']);
    expect((await loadStreetPack('streets-AR-M.json'))?.names).toEqual(['San Martín']);
    await useStreetStore.getState().remove('streets-AR-M.json');
    expect(store.has(key('streets-AR-M.json'))).toBe(false);
    expect(useStreetStore.getState().regions['streets-AR-M.json']).toBe('missing');
    expect(await loadStreetPack('streets-AR-M.json')).toBeNull();
  });

  it('no baja nada que no sea un archivo de provincia', async () => {
    fakeCaches();
    const asked = fakeNet({});
    const { useStreetStore } = await import('./streets');
    await useStreetStore.getState().download('../secreto.json');
    expect(asked).toEqual([]);
  });

  it('una respuesta sin fecha no se guarda', async () => {
    const store = fakeCaches();
    fakeNet({ 'https://srv.test/api/data/streets-AR.json': INDEX_AR, 'https://srv.test/api/data/streets-AR-M.json': { names: [] }, 'https://srv.test/api/data/index.json': { files: {} } });
    const { useStreetStore } = await import('./streets');
    await useStreetStore.getState().download('streets-AR-M.json');
    expect(store.has(key('streets-AR-M.json'))).toBe(false);
  });
});
