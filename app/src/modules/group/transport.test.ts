import { describe, expect, it } from 'vitest';
import { dayName, deriveKeys, newSecret, openPacket, sealPacket } from './cipher';
import { FakeAir } from './transport';
import { MsgType } from './wire';

const bytes = (...n: number[]) => Uint8Array.from(n);

describe('transporte falso', () => {
  it('conecta solo a quienes se reconocen por el nombre y entrega a todos menos a uno mismo', async () => {
    const air = new FakeAir();
    const [a, b, c, other] = [air.transport(), air.transport(), air.transport(), air.transport()];
    await Promise.all([a.start('G', ['G']), b.start('G', ['G']), c.start('G', ['G']), other.start('X', ['X', 'G'])]);
    expect(a.peers()).toEqual([b.id, c.id]);
    expect(other.peers()).toEqual([]);

    const got: string[] = [];
    for (const t of [a, b, c, other]) t.onMessage((p, from) => got.push(`${t.id}<-${from}:${p[0]}`));
    expect(await a.send(bytes(7))).toBe(2);
    expect(got).toEqual([]); // asincrónico, como la radio
    await air.flush();
    expect(got.sort()).toEqual([`${b.id}<-${a.id}:7`, `${c.id}<-${a.id}:7`]);
  });

  it('cortes, reconexión y parada avisan el cambio de vecinos y frenan las entregas', async () => {
    const air = new FakeAir();
    const [a, b] = [air.transport(), air.transport()];
    const changes: string[][] = [];
    a.onPeers((p) => changes.push(p));
    await a.start('G', ['G']);
    await b.start('G', ['G']);
    let got = 0;
    b.onMessage(() => got++);

    await a.send(bytes(1));
    air.cut(a, b); // se cortó antes de que llegara
    await air.flush();
    expect(got).toBe(0);
    expect(await a.send(bytes(2))).toBe(0);

    air.join(a, b);
    await a.send(bytes(3));
    await air.flush();
    expect(got).toBe(1);

    await b.stop();
    expect(changes).toEqual([[b.id], [], [b.id], []]);
  });

  it('pérdidas a pedido, y cada uno recibe su propia copia', async () => {
    let n = 0;
    const air = new FakeAir({ loss: 0.5, random: () => [0.9, 0.1][n++ % 2]! });
    const [a, b] = [air.transport(), air.transport()];
    await a.start('G', ['G']);
    await b.start('G', ['G']);
    const got: Uint8Array[] = [];
    b.onMessage((p) => got.push(p));
    const p = bytes(1);
    await a.send(p);
    await a.send(bytes(2)); // se pierde
    p[0] = 9;
    await air.flush();
    expect(got).toEqual([bytes(1)]);
  });

  it('con el cifrado: dos teléfonos del mismo grupo se encuentran por el nombre del día y se leen', async () => {
    const secret = newSecret();
    const [ka, kb] = await Promise.all([deriveKeys(secret), deriveKeys(secret.slice())]);
    const now = 1_800_000_000;
    const air = new FakeAir();
    const [a, b] = [air.transport(), air.transport()];
    const nameA = await dayName(ka, now);
    const nameB = await dayName(kb, now);
    await a.start(nameA, [nameA]);
    await b.start(nameB, [nameB]);
    expect(b.peers()).toEqual([a.id]);

    const read = new Promise((resolve) => b.onMessage(async (p) => resolve((await openPacket(kb, p))?.body)));
    const body = { type: MsgType.quick, code: 1 } as const;
    await a.send(await sealPacket(ka, { type: MsgType.quick, origin: new Uint8Array(8), counter: 1, created: now, expires: 0, ttl: 3 }, body));
    expect(await read).toEqual(body);
  });
});
