import { describe, expect, it, vi } from 'vitest';
import { fromBase64, NearbyTransport, toBase64, type GroupLinkPlugin } from './nearby';
import { FROM_INBOX } from './transport';

function fakePlugin() {
  const listeners: Record<string, ((e: never) => void)[]> = {};
  const plugin = {
    start: vi.fn(async (_o: { name: string; accept: string[]; lowPower: boolean; key?: string; group?: string }) => {}),
    drain: vi.fn(async () => ({ packets: [] as string[] })),
    stop: vi.fn(async () => {}),
    send: vi.fn(async () => ({ sent: 2 })),
    status: vi.fn(async () => ({ peers: ['e1'] })),
    addListener: vi.fn(async (event: string, cb: (e: never) => void) => {
      (listeners[event] ??= []).push(cb);
      return { remove: async () => void (listeners[event] = listeners[event]!.filter((x) => x !== cb)) };
    }),
  };
  const emit = (event: string, e: unknown) => listeners[event]?.forEach((cb) => cb(e as never));
  return { plugin: plugin as unknown as GroupLinkPlugin & typeof plugin, emit };
}

describe('transporte por Nearby', () => {
  it('base64 de ida y vuelta, con todos los valores de un byte', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(fromBase64(toBase64(all))).toEqual(all);
  });

  it('anuncia el nombre del día con un sufijo, manda en base64 y avisa lo recibido y los vecinos', async () => {
    const { plugin, emit } = fakePlugin();
    const t = new NearbyTransport(plugin);
    const peers: string[][] = [];
    const got: [number[], string][] = [];
    t.onPeers((p) => peers.push(p));
    t.onMessage((p, from) => got.push([[...p], from]));

    await t.start('K7QM2XPA', ['K7QM2XPA', 'AYER']);
    const arg = plugin.start.mock.calls[0]![0];
    expect(arg.name).toMatch(/^K7QM2XPA-[0-9a-z]{1,4}$/);
    expect(arg).toMatchObject({ accept: ['K7QM2XPA', 'AYER'], lowPower: true });
    expect(t.peers()).toEqual(['e1']);

    expect(await t.send(Uint8Array.of(1, 2, 255))).toBe(2);
    expect(plugin.send).toHaveBeenCalledWith({ data: toBase64(Uint8Array.of(1, 2, 255)) });

    emit('message', { from: 'e1', data: toBase64(Uint8Array.of(9)) });
    emit('message', { from: 'e1', data: '%%%' }); // roto: se ignora
    emit('peers', { peers: ['e1', 'e2'] });
    expect(got).toEqual([[[9], 'e1']]);
    expect(peers).toEqual([['e1'], ['e1', 'e2']]);

    await t.stop();
    emit('message', { from: 'e1', data: toBase64(Uint8Array.of(8)) });
    expect(got).toHaveLength(1);
    expect(t.peers()).toEqual([]);
  });

  it('le pasa la clave y el nombre del grupo al nativo y levanta lo recibido con la app cerrada', async () => {
    const { plugin } = fakePlugin();
    plugin.drain.mockResolvedValueOnce({ packets: [toBase64(Uint8Array.of(7)), '%%%'] });
    const t = new NearbyTransport(plugin);
    const got: [number[], string][] = [];
    t.onMessage((p, from) => got.push([[...p], from]));
    await t.start('HOY', ['HOY'], { key: Uint8Array.of(1, 2), group: 'Cumbre' });
    expect(plugin.start.mock.calls[0]![0]).toMatchObject({ key: toBase64(Uint8Array.of(1, 2)), group: 'Cumbre' });
    expect(got).toEqual([[[7], FROM_INBOX]]);
  });
});
