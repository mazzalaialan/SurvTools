import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';

// Las fotos de la «versión de la app»: se cambian entre pruebas para simular una actualización.
const manifest: { fauna: Record<string, [string, number]> } = { fauna: {} };
vi.mock('./pack-photos.json', () => ({ default: manifest }));
vi.mock('@/modules/emergency/data-sizes.json', () => ({ default: { 'fauna-fotos.zip': 3000 } }));
const settings = { serverUrl: '' };
vi.mock('@/core/settings/settings', () => ({ useSettings: { getState: () => ({ settings }) } }));

/** Cache Storage mínimo en memoria. */
function fakeCaches() {
  const store = new Map<string, string>();
  const cache = {
    match: async (url: string) => (store.has(url) ? new Response(store.get(url)!) : undefined),
    put: async (url: string, res: Response) => void store.set(url, await res.text()),
    delete: async (req: string | { url: string }) => store.delete(typeof req === 'string' ? req : req.url),
    keys: async () => [...store.keys()].map((url) => ({ url })),
  };
  vi.stubGlobal('caches', { open: async () => cache });
  return store;
}

const enc = (s: string) => new TextEncoder().encode(s);
const photo = (name: string) => new URL(`${import.meta.env.BASE_URL}fauna/${name}`, 'https://app.test/').href;

/** La red: el ZIP con las fotos dadas y cada foto suelta. Guarda qué se pidió; `failAfter` corta la conexión después de N fotos. */
function fakeNet(photos: Record<string, string>, failAfter = Infinity) {
  const asked: string[] = [];
  let served = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url);
      if (url.endsWith('data/fauna-fotos.zip')) return new Response(zipSync(Object.fromEntries(Object.entries(photos).map(([n, v]) => [n, enc(v)]))));
      const name = url.split('/').pop()!;
      if (!(name in photos)) return new Response('no', { status: 404 });
      if (served++ >= failAfter) throw new Error('sin conexión');
      return new Response(photos[name], { headers: { 'content-type': 'image/webp' } });
    }),
  );
  return asked;
}

describe('fotos de un paquete: solo lo que falta', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('location', { href: 'https://app.test/' });
    vi.stubGlobal('Capacitor', undefined);
    settings.serverUrl = '';
  });

  it('la primera vez baja el ZIP; después, solo la foto que cambió y borra la que ya no está', async () => {
    const store = fakeCaches();
    manifest.fauna = { 'a.webp': ['h1', 1000], 'b.webp': ['h2', 1000], 'c.webp': ['h3', 1000] };
    let asked = fakeNet({ 'a.webp': 'A', 'b.webp': 'B', 'c.webp': 'C' });
    const { syncPackPhotos, pendingPhotos } = await import('./packPhotos');
    expect((await pendingPhotos('fauna')).full).toBe(true);
    expect(await syncPackPhotos('fauna')).toBe(3);
    expect(asked).toHaveLength(1);
    expect(store.get(photo('b.webp'))).toBe('B');
    expect(await pendingPhotos('fauna')).toEqual({ full: false, names: [], removed: [], bytes: 0 });

    // Nueva versión: cambia «b», sale «c», entra «d».
    manifest.fauna = { 'a.webp': ['h1', 1000], 'b.webp': ['h2-nueva', 400], 'd.webp': ['h4', 300] };
    asked = fakeNet({ 'a.webp': 'A', 'b.webp': 'B2', 'd.webp': 'D' });
    expect(await pendingPhotos('fauna')).toEqual({ full: false, names: ['b.webp', 'd.webp'], removed: ['c.webp'], bytes: 700 });
    expect(await syncPackPhotos('fauna')).toBe(2);
    expect(asked.map((u) => u.split('/').pop())).toEqual(['b.webp', 'd.webp']);
    expect(store.get(photo('b.webp'))).toBe('B2');
    expect(store.has(photo('c.webp'))).toBe(false);
  });

  it('si se corta a la mitad, la próxima vez sigue con lo que falta', async () => {
    fakeCaches();
    manifest.fauna = { 'a.webp': ['h1', 100] };
    fakeNet({ 'a.webp': 'A' });
    const { syncPackPhotos, pendingPhotos } = await import('./packPhotos');
    await syncPackPhotos('fauna');
    // Entran 12 fotos nuevas chicas (menos de la mitad del ZIP): van de a una; la conexión se corta después de 10.
    const nuevas = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`n${i}.webp`, [`x${i}`, 50] as [string, number]]));
    manifest.fauna = { 'a.webp': ['h1', 100], ...nuevas };
    const net = { 'a.webp': 'A', ...Object.fromEntries(Object.keys(nuevas).map((n) => [n, n])) };
    fakeNet(net, 10);
    await expect(syncPackPhotos('fauna')).rejects.toThrow();
    expect((await pendingPhotos('fauna')).names).toEqual(['n10.webp', 'n11.webp']);
    const asked = fakeNet(net);
    expect(await syncPackPhotos('fauna')).toBe(2);
    expect(asked).toHaveLength(2);
  });

  it('con servidor propio, la foto sale de él si es de esta versión; si es de otra, de la web', async () => {
    const { createHash } = await import('node:crypto');
    const h = (v: string) => createHash('sha1').update(v).digest('hex').slice(0, 12);
    const store = fakeCaches();
    manifest.fauna = { 'a.webp': ['h1', 100] };
    fakeNet({ 'a.webp': 'A' });
    const { syncPackPhotos } = await import('./packPhotos');
    await syncPackPhotos('fauna');
    settings.serverUrl = 'https://srv.test/';
    manifest.fauna = { 'a.webp': ['h1', 100], 'b.webp': [h('B-nueva'), 7], 'c.webp': [h('C'), 1] };
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        asked.push(url);
        const img = (v: string) => new Response(v, { headers: { 'content-type': 'image/webp' } });
        if (url === 'https://srv.test/fauna/b.webp') return img('B-vieja'); // el servidor tiene otra versión de esta
        if (url === 'https://srv.test/fauna/c.webp') return img('C');
        if (url.endsWith('/fauna/b.webp')) return img('B-nueva');
        return new Response('no', { status: 404 });
      }),
    );
    expect(await syncPackPhotos('fauna')).toBe(2);
    // Van en paralelo: se piden las tres, y la de la web de «b» después de la del servidor.
    expect([...asked].sort()).toEqual(['https://srv.test/fauna/b.webp', 'https://srv.test/fauna/c.webp', photo('b.webp')].sort());
    expect(asked.indexOf(photo('b.webp'))).toBeGreaterThan(asked.indexOf('https://srv.test/fauna/b.webp'));
    expect(store.get(photo('b.webp'))).toBe('B-nueva');
    expect(store.get(photo('c.webp'))).toBe('C');
  });

  it('solo las fotos que piden los paquetes: del ZIP guarda esas, suelta las que faltan y borra las que nadie pide', async () => {
    const store = fakeCaches();
    manifest.fauna = { 'puma.webp': ['h1', 1000], 'guanaco.webp': ['h2', 1000], 'yacare.webp': ['h3', 1000] };
    let asked = fakeNet({ 'puma.webp': 'P', 'guanaco.webp': 'G', 'yacare.webp': 'Y' });
    const { syncPackPhotos, pendingPhotos, removePackPhotos } = await import('./packPhotos');
    // Un país con puma y guanaco: la primera vez, el ZIP, pero se guardan solo esas dos.
    const chile = new Set(['puma.webp', 'guanaco.webp']);
    expect(await syncPackPhotos('fauna', chile)).toBe(2);
    expect(store.has(photo('yacare.webp'))).toBe(false);
    expect(await pendingPhotos('fauna', chile)).toEqual({ full: false, names: [], removed: [], bytes: 0 });
    // Se suma otro país que comparte el puma: baja solo el yacaré, suelto (el puma ya está).
    const ambos = new Set([...chile, 'yacare.webp']);
    expect(await pendingPhotos('fauna', ambos)).toEqual({ full: false, names: ['yacare.webp'], removed: [], bytes: 1000 });
    asked = fakeNet({ 'puma.webp': 'P', 'guanaco.webp': 'G', 'yacare.webp': 'Y' });
    expect(await syncPackPhotos('fauna', ambos)).toBe(1);
    expect(asked.map((u) => u.split('/').pop())).toEqual(['yacare.webp']);
    // Se borra el primer país: queda lo que usa el otro (puma y yacaré), sin bajar nada.
    asked = fakeNet({});
    await removePackPhotos('fauna', new Set(['puma.webp', 'yacare.webp']));
    expect(asked).toHaveLength(0);
    expect(store.has(photo('guanaco.webp'))).toBe(false);
    expect(store.get(photo('puma.webp'))).toBe('P');
    expect(await pendingPhotos('fauna', new Set(['puma.webp', 'yacare.webp']))).toEqual({ full: false, names: [], removed: [], bytes: 0 });
    // Una parte chica de la carpeta (como los mariscos de Pesca en la de Fauna): sueltas, aunque no haya nada guardado.
    await removePackPhotos('fauna', new Set());
    asked = fakeNet({ 'puma.webp': 'P', 'guanaco.webp': 'G', 'yacare.webp': 'Y' });
    expect((await pendingPhotos('fauna', new Set(['puma.webp']))).full).toBe(false);
    expect(await syncPackPhotos('fauna', new Set(['puma.webp']))).toBe(1);
    expect(asked.map((u) => u.split('/').pop())).toEqual(['puma.webp']);
    // Sin ningún paquete: se borra todo.
    await removePackPhotos('fauna', new Set());
    expect([...store.keys()].filter((k) => k.endsWith('.webp'))).toEqual([]);
  });
});
