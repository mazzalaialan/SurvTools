import { describe, expect, it, vi } from 'vitest';
import { encode } from './testGraph';
import type { WorkerIn, WorkerOut } from './client';

describe('worker de rutas en auto', () => {
  it('sin zonas, fuera de ellas, con ruta y con un binario roto', async () => {
    const posted: WorkerOut[] = [];
    const scope: { postMessage: (m: WorkerOut) => void; onmessage?: (e: { data: WorkerIn }) => void } = { postMessage: (m) => posted.push(m) };
    vi.stubGlobal('self', scope);
    await import('./worker');
    const send = (m: WorkerIn) => scope.onmessage!({ data: m });
    const from = { lat: -34.6, lon: -58.4 }, to = { lat: -34.6, lon: -58.39 };

    send({ type: 'route', id: 1, from, to, margin: null });
    send({ type: 'load', file: 'roto.bin', buf: new ArrayBuffer(10) });
    send({ type: 'route', id: 2, from, to, margin: null });
    send({ type: 'load', file: 'a.bin', buf: encode([[-34.6, -58.4], [-34.6, -58.39]], [{ a: 0, b: 1, speed: 36 }]) });
    send({ type: 'route', id: 3, from, to: { lat: -35, lon: -58.39 }, margin: null });
    // Un barrio sobre la calle: no hay otro camino, así que sale igual y dice cuánto pasa cerca.
    send({ type: 'zones', rings: [[[-58.396, -34.601], [-58.394, -34.601], [-58.394, -34.599], [-58.396, -34.599], [-58.396, -34.601]]] });
    send({ type: 'route', id: 4, from, to, margin: 200 });

    expect(posted.map((p) => [p.id, p.error])).toEqual([[1, 'noPack'], [2, 'noPack'], [3, 'outside'], [4, null]]);
    expect(posted[3]!.routes).toHaveLength(1);
    expect(posted[3]!.routes[0]!.meters).toBeGreaterThan(900);
    expect(posted[3]!.routes[0]!.penalizedMeters).toBe(posted[3]!.routes[0]!.meters);
    vi.unstubAllGlobals();
  });
});
