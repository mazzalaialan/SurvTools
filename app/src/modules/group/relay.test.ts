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
      const [, room, after] = /group-relay\/([0-9a-f]{32})(?:\?after=(\d+))?(?:&wait=\d+)?$/.exec(url)!;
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

  it('aviso al instante: si el servidor sostiene el pedido (held), la vuelta siguiente sale enseguida; si no, espera 30 s', async () => {
    const gets: string[] = [];
    let held = true;
    const fetcher = (async (url: string) => {
      gets.push(url);
      return new Response(JSON.stringify({ packets: [], last: 0, ...(held && url.includes('wait=') && { held: true }) }));
    }) as typeof fetch;
    const t = new RelayTransport('https://s/api/group-relay', fetcher);
    await t.start('g', [], { key: new Uint8Array(32), group: 'g' });
    await expect.poll(() => gets.filter((u) => u.includes('&wait=50')).length).toBeGreaterThan(3);
    held = false; // un servidor viejo: no espera, y la app no lo bombardea
    await new Promise((r) => setTimeout(r, 30));
    const n = gets.length;
    await new Promise((r) => setTimeout(r, 100));
    expect(gets.length).toBe(n);
    await t.stop();
    // Solo la sala de hoy espera; la de ayer se mira sin esperar y una vez por minuto, no en cada vuelta.
    expect(gets.length - gets.filter((u) => u.includes('wait=')).length).toBe(1);
  });
});
