import { afterEach, describe, expect, it } from 'vitest';
import { relayRoom, RelayTransport } from './relay';
import { createGroup, GroupDb, GroupSession, joinGroup } from './session';
import { MsgType } from './wire';

describe('relevo por internet', () => {
  it('la sala es la misma que calcula la APK (GroupRelayTest) y cambia cada día', async () => {
    const key = Uint8Array.from({ length: 32 }, (_, i) => i);
    expect(await relayRoom(key, 20438)).toBe('155c10c5508b15433b82f4ea06ec5fcf');
    expect(await relayRoom(key, 20439)).toBe('f06e1ce22c2a1023fbb4589e4e288689');
  });

  const dbs: GroupDb[] = [];
  const sessions: GroupSession[] = [];
  afterEach(async () => {
    await Promise.all(sessions.splice(0).map((s) => s.stop()));
    await new Promise((r) => setTimeout(r, 30));
    await Promise.all(dbs.splice(0).map((db) => db.delete()));
  });

  it('dos teléfonos sin la APK se hablan por el servidor; sin señal, lo propio sale al volver', async () => {
    // Servidor falso con la misma forma que server/src/routes/groupRelay.ts.
    const rooms = new Map<string, string[]>();
    let online = true;
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (!online) throw new TypeError('Failed to fetch');
      const [, room, after] = /group-relay\/([0-9a-f]{32})(?:\?after=(\d+))?$/.exec(url)!;
      const list = rooms.get(room!) ?? [];
      rooms.set(room!, list);
      if (init?.method === 'POST') list.push(...(JSON.parse(String(init.body)) as { packets: string[] }).packets);
      return new Response(JSON.stringify({ packets: list.slice(Number(after ?? 0)), last: list.length }));
    }) as typeof fetch;

    const [dbA, dbB] = [new GroupDb('relay-a'), new GroupDb('relay-b')];
    dbs.push(dbA, dbB);
    const g = await createGroup(dbA, 'Cumbre', 'Vicky');
    await joinGroup(dbB, 'Cumbre', 'Alan', g.secret.slice());
    const [ta, tb] = [new RelayTransport('https://s/api/group-relay', fetcher), new RelayTransport('https://s/api/group-relay', fetcher)];
    const [a, b] = [new GroupSession(dbA, ta), new GroupSession(dbB, tb)];
    sessions.push(a, b);
    await a.start();
    await b.start();

    online = false;
    expect(await a.send({ type: MsgType.text, text: 'Llegué al refugio' })).toBe(0);
    online = true;
    await ta.tick(); // vuelve la señal: sube lo pendiente
    await tb.tick();
    await expect.poll(async () => (await dbB.messages.toArray()).map((m) => m.body)).toEqual([{ type: MsgType.text, text: 'Llegué al refugio' }]);
    expect((await dbB.members.toArray()).map((m) => m.name)).toEqual(['Vicky']); // el «hola» del arranque
    // La confirmación vuelve por el mismo camino.
    await tb.tick();
    await ta.tick();
    await expect.poll(async () => (await dbA.messages.toArray())[0]?.ackedBy?.length).toBe(1);
  });
});
