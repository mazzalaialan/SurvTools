import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import type { PushSender } from '../src/push.ts';
import { createRelayStore, KEEP_MS } from '../src/routes/groupRelay.ts';

const push: PushSender = { publicKey: 'k', async send() { return true; } };
const ROOM = 'ab'.repeat(16);

/** Un paquete con la forma del formato (la versión, el origen y el contador en la cabecera); el resto no importa: el servidor no lo lee. */
function packet(origin: number, counter: number, size = 80): Buffer {
  const p = Buffer.alloc(size);
  p[0] = 1;
  p.writeUInt32BE(origin, 10);
  p.writeUInt32BE(counter, 14);
  return p;
}

describe('relevo del modo grupo', () => {
  it('guarda lo cifrado por sala, sin repetidos, y entrega solo lo nuevo', async () => {
    const app = await buildApp(loadConfig({ DATA_DIR: ':memory:' }), openDb(':memory:'), push, false);
    const post = (packets: unknown[], room = ROOM) => app.inject({ method: 'POST', url: `/api/group-relay/${room}`, payload: { packets } });
    const get = (after = 0, room = ROOM) => app.inject({ method: 'GET', url: `/api/group-relay/${room}?after=${after}` }).then((r) => r.json());

    assert.equal((await post([packet(1, 1).toString('base64'), packet(1, 2).toString('base64')])).statusCode, 200);
    // El mismo mensaje subido por otro teléfono (con otro ttl), uno que no tiene el formato y uno de más de 200 B: no se guardan.
    const again = packet(1, 1);
    again[26] = 2;
    await post([again.toString('base64'), Buffer.alloc(80).toString('base64'), packet(1, 3, 201).toString('base64'), 42]);
    const first = await get();
    assert.equal(first.packets.length, 2);
    assert.deepEqual(Buffer.from(first.packets[0], 'base64'), packet(1, 1));

    await post([packet(2, 1).toString('base64')]);
    const next = await get(first.last);
    assert.equal(next.packets.length, 1);
    assert.equal((await get(next.last)).packets.length, 0);
    assert.equal((await get(0, 'cd'.repeat(16))).packets.length, 0); // otra sala no ve nada

    assert.equal((await post([], 'no-es-una-sala')).statusCode, 400);
    assert.equal((await post(Array(51).fill(packet(3, 1).toString('base64')))).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: `/api/group-relay/${ROOM}?after=-1` })).statusCode, 400);
  });

  it('aviso al instante: con wait el pedido espera hasta que llega algo a la sala, o hasta el tope', async () => {
    const app = await buildApp(loadConfig({ DATA_DIR: ':memory:' }), openDb(':memory:'), push, false);
    const waiting = app.inject({ method: 'GET', url: `/api/group-relay/${ROOM}?after=0&wait=50` });
    await new Promise((r) => setTimeout(r, 50));
    const t0 = Date.now();
    await app.inject({ method: 'POST', url: `/api/group-relay/${ROOM}`, payload: { packets: [packet(1, 1).toString('base64')] } });
    const got = (await waiting).json();
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(got.packets.length, 1);
    assert.equal(got.held, true);
    // Lo que ya estaba sale enseguida; sin wait no dice held (un cliente nuevo sabe así que el servidor es viejo).
    assert.equal((await app.inject({ method: 'GET', url: `/api/group-relay/${ROOM}?after=0&wait=50` })).json().held, true);
    assert.equal((await app.inject({ method: 'GET', url: `/api/group-relay/${ROOM}?after=0` })).json().held, undefined);
    assert.equal((await app.inject({ method: 'GET', url: `/api/group-relay/${ROOM}?wait=x` })).statusCode, 400);
  });

  it('una espera sin novedades termina al tope o cuando se corta el pedido', async () => {
    const store = createRelayStore();
    const t0 = Date.now();
    assert.equal(await store.wait(ROOM, 30), true);
    assert.ok(Date.now() - t0 >= 25);
    const cut = new AbortController();
    const w = store.wait(ROOM, 60_000, cut.signal);
    cut.abort();
    assert.equal(await w, true);
    // Otra sala no despierta a esta.
    let woke = false;
    const other = store.wait(ROOM, 40).then(() => (woke = true));
    store.add('cd'.repeat(16), [packet(1, 1)]);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(woke, false);
    await other;
  });

  it('borra a las 6 horas y, si el servidor se reinició, entrega desde el principio', () => {
    let t = 1_000_000;
    const store = createRelayStore(() => t);
    store.add(ROOM, [packet(1, 1)]);
    t += KEEP_MS - 1;
    store.add(ROOM, [packet(1, 2)]);
    assert.equal(store.since(ROOM, 0).packets.length, 2);
    t += 2;
    assert.equal(store.since(ROOM, 0).packets.length, 1);
    assert.equal(store.since(ROOM, 999).packets.length, 1); // un `after` de antes del reinicio
    t += KEEP_MS;
    assert.deepEqual(store.since(ROOM, 0), { packets: [], last: 0 });
  });
});
