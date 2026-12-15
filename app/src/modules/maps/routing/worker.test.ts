import { describe, expect, it, vi } from 'vitest';
import { encode } from './testGraph';
import type { WorkerIn, WorkerOut } from './client';

describe('worker de rutas en auto', () => {
  it('sin zonas, fuera de ellas, con ruta y con un binario roto', async () => {
    const posted: WorkerOut[] = [];
    const scope: { postMessage: (m: WorkerOut) => void; onmessage?: (e: { data: WorkerIn }) => void } = { postMessage: (m) => posted.push(m) };
    vi.stubGlobal('self', scope);
    // El almacenamiento: el worker lee de ahí cada zona.
    const stored = new Map<string, ArrayBuffer>([['roto', new ArrayBuffer(10)], ['a', encode([[-34.6, -58.4], [-34.6, -58.39]], [{ a: 0, b: 1, speed: 36 }])]]);
    vi.stubGlobal('caches', { open: async () => ({ match: async (url: string) => (stored.has(url) ? new Response(stored.get(url)) : undefined) }) });
    const settle = () => new Promise((r) => setTimeout(r, 20));
    await import('./worker');
    const send = (m: WorkerIn) => scope.onmessage!({ data: m });
    const from = { lat: -34.6, lon: -58.4 }, to = { lat: -34.6, lon: -58.39 };

    send({ type: 'route', id: 1, from, to, margin: null, alts: false });
    send({ type: 'load', file: 'roto.bin', cache: 'c', url: 'roto' });
    send({ type: 'route', id: 2, from, to, margin: null, alts: false });
    send({ type: 'load', file: 'a.bin', cache: 'c', url: 'a' });
    send({ type: 'route', id: 3, from: { lat: -35, lon: -58.39 }, to, margin: null, alts: false });
    // El destino a 44 km de toda calle (otra provincia sin bajar): llega hasta lo más cercano de lo bajado.
    send({ type: 'route', id: 7, from, to: { lat: -35, lon: -58.39 }, margin: null, alts: false });
    // Un barrio sobre la calle: no hay otro camino, así que sale igual y dice cuánto pasa cerca.
    send({ type: 'zones', rings: [[[-58.396, -34.601], [-58.394, -34.601], [-58.394, -34.599], [-58.396, -34.599], [-58.396, -34.601]]] });
    send({ type: 'route', id: 4, from, to, margin: 200, alts: false });
    await settle();

    expect(posted.map((p) => [p.id, p.error])).toEqual([[1, 'noPack'], [2, 'noPack'], [3, 'outside'], [7, null], [4, null]]);
    expect(posted[3]!.routes[0]!.points.at(-1)).toEqual([-34.6, -58.39]);
    posted.splice(3, 1);
    expect(posted[3]!.routes).toHaveLength(1);
    expect(posted[3]!.routes[0]!.meters).toBeGreaterThan(900);
    expect(posted[3]!.routes[0]!.penalizedMeters).toBe(posted[3]!.routes[0]!.meters);

    // Con alternativas, la mejor sale ya; un pedido nuevo corta las alternativas del anterior, que termina con lo que tenía.
    posted.length = 0;
    send({ type: 'route', id: 5, from, to, margin: null, alts: true });
    send({ type: 'route', id: 6, from, to, margin: null, alts: false });
    await settle();
    expect(posted.map((p) => [p.id, !!p.more, p.routes.length])).toEqual([[5, true, 1], [6, false, 1], [5, false, 1]]);
    vi.unstubAllGlobals();
  });
});
