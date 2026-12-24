import { afterEach, describe, expect, it } from 'vitest';
import { createGroup, GroupDb, GroupSession, joinGroup, leaveGroup, loadGroup, memberLabels } from './session';
import { deriveKeys, sealPacket } from './cipher';
import { FakeAir } from './transport';
import { MsgType, QuickCode } from './wire';

let n = 0;
const dbs: GroupDb[] = [];
const newDb = () => {
  const db = new GroupDb(`grupo-prueba-${++n}`);
  dbs.push(db);
  return db;
};
/** Las sesiones de cada prueba: se paran y se espera lo que queda en vuelo (confirmaciones, reenvíos) antes de borrar las bases. */
const live: GroupSession[] = [];
class Session extends GroupSession {
  constructor(...a: ConstructorParameters<typeof GroupSession>) {
    super(...a);
    live.push(this);
  }
}
afterEach(async () => {
  await Promise.all(live.splice(0).map((s) => s.stop()));
  await new Promise((r) => setTimeout(r, 30));
  await Promise.all(dbs.splice(0).map((db) => db.delete()));
});

/** Espera a que una condición se cumpla (las entregas y el cifrado son asincrónicos). */
async function until(cond: () => Promise<boolean> | boolean) {
  for (let i = 0; i < 100; i++) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('No pasó');
}

async function pair(now = () => 1_800_000_000) {
  const air = new FakeAir();
  const [dbA, dbB] = [newDb(), newDb()];
  const g = await createGroup(dbA, 'Cumbre', 'Vicky');
  await joinGroup(dbB, 'Cumbre', 'Alan', g.secret.slice());
  const a = new Session(dbA, air.transport(), now);
  const b = new Session(dbB, air.transport(), now);
  await a.start();
  await b.start();
  return { air, a, b, dbA, dbB };
}

describe('nombres de los miembros', () => {
  it('a los nombres repetidos les suma el comienzo del identificador', () => {
    const m = (origin: string, name: string) => ({ origin, name, seenAt: 0 });
    const labels = memberLabels([m('a3f01234', 'Juan'), m('7f001234', 'Juan'), m('11112222', 'Ana')]);
    expect([...labels.values()]).toEqual(['Juan (A3F0)', 'Juan (7F00)', 'Ana']);
  });
});

describe('sesión del grupo', () => {
  it('se encuentran, se presentan con «hola» y se leen los mensajes', async () => {
    const { a, b, dbA, dbB } = await pair();
    expect(a.peers).toHaveLength(1);
    await until(async () => (await dbB.members.toArray()).some((m) => m.name === 'Vicky'));
    await until(async () => (await dbA.members.toArray()).some((m) => m.name === 'Alan'));

    expect(await a.send({ type: MsgType.text, text: 'Llegué al refugio' })).toBe(1);
    await b.send({ type: MsgType.quick, code: QuickCode.ok });
    await until(async () => (await dbB.messages.count()) === 2 && (await dbA.messages.count()) === 2);

    const got = await dbB.messages.orderBy('created').toArray();
    expect(got.map((m) => [m.mine, m.body.type])).toEqual(expect.arrayContaining([[false, MsgType.text], [true, MsgType.quick]]));
    // El «hola» no queda como mensaje.
    expect(got.some((m) => m.body.type === MsgType.hello)).toBe(false);
    // Sin leer: lo recibido suma, lo propio y la posición no.
    const seen: string[] = [];
    b.onIncoming = (m) => seen.push(m.id);
    await a.send({ type: MsgType.position, lat: -41, lon: -71, alt: null, accuracy: 10, time: 0, battery: null });
    await until(async () => seen.length === 1);
    expect((await loadGroup(dbB))?.unread).toBe(1);
    expect((await loadGroup(dbA))?.unread ?? 0).toBe(1);
    expect((await loadGroup(dbB))?.unreadUrgent).toBeFalsy();
    await a.send({ type: MsgType.alert, text: 'Tormenta', eventAt: 0, loud: false });
    await until(async () => seen.length === 2);
    expect(await loadGroup(dbB)).toMatchObject({ unread: 2, unreadUrgent: true });
    // La posición periódica que manda la web mueve el punto del otro y no va a ninguna de las dos listas.
    const listed = [await dbA.messages.count(), await dbB.messages.count()];
    await a.send({ type: MsgType.beacon, lat: -41.5, lon: -71.5, alt: null, accuracy: 8, time: 1, battery: null });
    await until(async () => (await dbB.positions.toArray()).some((p) => p.lat === -41.5));
    expect([await dbA.messages.count(), await dbB.messages.count()]).toEqual(listed);
    // «Mirando el mapa»: avisa al otro y no va a ninguna lista.
    let watched = 0;
    b.onWatch = () => watched++;
    await a.send({ type: MsgType.watch });
    await until(async () => watched === 1);
    expect([await dbA.messages.count(), await dbB.messages.count()]).toEqual(listed);
  });

  it('lo que llegó con la app cerrada se guarda y cuenta, marcado como ya notificado', async () => {
    const db = newDb();
    const g = await createGroup(db, 'Cumbre', 'Alan');
    const b = new Session(db, null, () => 1_800_000_000);
    await b.start();
    const keys = await deriveKeys(g.secret);
    const packet = await sealPacket(keys, { type: MsgType.quick, origin: Uint8Array.of(9, 9, 9, 9, 9, 9, 9, 9), counter: 1, created: 1_800_000_000, expires: 0, ttl: 3 }, { type: MsgType.quick, code: QuickCode.needHelp });
    const seen: boolean[] = [];
    b.onIncoming = (_m, drained) => seen.push(drained);
    await b.receive(packet, true);
    await b.receive(packet, true); // repetido: se descarta
    expect(seen).toEqual([true]);
    expect(await loadGroup(db)).toMatchObject({ unread: 1, unreadUrgent: true });
  });

  it('el mismo paquete recibido dos veces a la vez se cuenta y se avisa una sola vez', async () => {
    const db = newDb();
    const g = await createGroup(db, 'Cumbre', 'Alan');
    const b = new Session(db, null, () => 1_800_000_000);
    await b.start();
    const keys = await deriveKeys(g.secret);
    const packet = await sealPacket(keys, { type: MsgType.text, origin: Uint8Array.of(5, 5, 5, 5, 5, 5, 5, 5), counter: 1, created: 1_800_000_000, expires: 0, ttl: 3 }, { type: MsgType.text, text: 'Hola' });
    let seen = 0;
    b.onIncoming = () => seen++;
    await Promise.all([b.receive(packet), b.receive(packet.slice())]);
    expect(seen).toBe(1);
    expect((await loadGroup(db))?.unread).toBe(1);
  });

  it('la posición periódica mueve el punto del mapa sin ir a la lista; una vieja no pisa a la nueva', async () => {
    const db = newDb();
    const g = await createGroup(db, 'Cumbre', 'Alan');
    const s = new Session(db, null, () => 1_800_000_000);
    await s.start();
    const keys = await deriveKeys(g.secret);
    const origin = Uint8Array.of(7, 7, 7, 7, 7, 7, 7, 7);
    const beacon = (counter: number, time: number, lat: number) =>
      sealPacket(keys, { type: MsgType.beacon, origin, counter, created: time, expires: 0, ttl: 3 }, { type: MsgType.beacon, lat, lon: -71, alt: 900, accuracy: 12, time, battery: 80 });
    await s.receive(await beacon(1_799_999_000, 1_799_999_000, -41));
    await s.receive(await beacon(1_799_999_600, 1_799_999_600, -41.001));
    await s.receive(await beacon(1_799_999_300, 1_799_999_300, -42)); // llegó tarde: no pisa
    const p = await db.positions.get('0707070707070707');
    expect(p).toMatchObject({ lat: -41.001, lon: -71, alt: 900, battery: 80, time: 1_799_999_600, trail: [[-71, -41], [-71, -41.001]] });
    expect(await db.messages.count()).toBe(0);
    expect((await loadGroup(db))?.unread ?? 0).toBe(0);
    // En subte: el aviso aparte se guarda con la posición, no va a la lista y sobrevive a la posición siguiente.
    await s.receive(await sealPacket(keys, { type: MsgType.transit, origin, counter: 0x80000001, created: 1_799_999_650, expires: 0, ttl: 3 }, { type: MsgType.transit, mode: 5 }));
    await s.receive(await beacon(1_799_999_700, 1_799_999_700, -41.002));
    expect(await db.positions.get('0707070707070707')).toMatchObject({ rail: 5, railAt: 1_799_999_650, lat: -41.002 });
    expect(await db.messages.count()).toBe(0);
    // Quieto (menos de 100 m del lugar donde llegó): «desde» no cambia; al moverse más, arranca de nuevo.
    // (las de arriba están a 111 m una de otra: cada una es un lugar nuevo)
    expect((await db.positions.get('0707070707070707'))?.since).toBe(1_799_999_700);
    await s.receive(await beacon(1_799_999_750, 1_799_999_750, -41.0025)); // 55 m
    expect((await db.positions.get('0707070707070707'))).toMatchObject({ since: 1_799_999_700, lat: -41.0025 });
    await s.receive(await beacon(1_799_999_800, 1_799_999_800, -41.01));
    expect((await db.positions.get('0707070707070707'))?.since).toBe(1_799_999_800);
    // La posición de «Necesito ayuda» también mueve el punto, y además va a la lista.
    const help = await sealPacket(keys, { type: MsgType.position, origin, counter: 5, created: 1_800_000_000, expires: 0, ttl: 3 }, { type: MsgType.position, lat: -40, lon: -70, alt: null, accuracy: 5, time: 1_800_000_000, battery: null });
    await s.receive(help);
    expect(await db.positions.get('0707070707070707')).toMatchObject({ lat: -40, lon: -70 });
    expect(await db.messages.count()).toBe(1);
    await leaveGroup(db);
    expect(await db.positions.count()).toBe(0);
  });

  it('lo que se perdió en un corte llega al reconectarse (guardar y reenviar)', async () => {
    let t = 1_800_000_000;
    const air = new FakeAir({ mesh: true });
    const [dbA, dbB] = [newDb(), newDb()];
    const g = await createGroup(dbA, 'Cumbre', 'Vicky');
    await joinGroup(dbB, 'Cumbre', 'Alan', g.secret.slice());
    const [ta, tb] = [air.transport(), air.transport()];
    const a = new Session(dbA, ta, () => t);
    const b = new Session(dbB, tb, () => t);
    await a.start();
    await b.start();
    await until(async () => (await dbA.members.count()) === 1 && (await dbB.members.count()) === 1);

    air.cut(ta, tb);
    await air.flush();
    await a.send({ type: MsgType.quick, code: QuickCode.needHelp });
    await air.flush();
    expect(await dbB.messages.count()).toBe(0);

    t += 60;
    air.join(ta, tb);
    await until(async () => (await dbB.messages.count()) === 1);
    expect((await dbB.messages.toArray())[0]?.body).toEqual({ type: MsgType.quick, code: QuickCode.needHelp });
  });

  it('malla: en fila, lo de la punta llega a la otra punta una sola vez, con el nombre', async () => {
    // A-B-C-D: A y D no se ven; B y C reenvían (etapa 4). La posición también llega y el último no se repite por los dos caminos.
    const air = new FakeAir({ mesh: true });
    const names = ['Vicky', 'Alan', 'Juan', 'Ana'];
    const dbs = names.map(() => newDb());
    const g = await createGroup(dbs[0]!, 'Cumbre', names[0]!);
    for (let i = 1; i < 4; i++) await joinGroup(dbs[i]!, 'Cumbre', names[i]!, g.secret.slice());
    const ts = names.map(() => air.transport());
    for (let i = 0; i < 4; i++) for (let j = i + 2; j < 4; j++) air.cut(ts[i]!, ts[j]!);
    const sessions = dbs.map((db, i) => new Session(db, ts[i]!, () => 1_800_000_000));
    for (const s of sessions) await s.start();
    expect(sessions[0]!.peers).toHaveLength(1);

    await sessions[0]!.send({ type: MsgType.alert, text: 'Bajamos a las 9', eventAt: 0, loud: false });
    await until(async () => (await dbs[3]!.messages.count()) === 1);
    // El «hola» de Vicky salió antes de que existiera el camino hasta Ana: le llega con lo guardado de cada vecino al conectarse.
    await until(async () => (await dbs[3]!.members.toArray()).some((m) => m.name === 'Vicky'));
    await sessions[3]!.send({ type: MsgType.beacon, lat: -41, lon: -71, alt: null, accuracy: 8, time: 1_800_000_000, battery: 50 });
    await until(async () => (await dbs[0]!.positions.count()) === 1);
    for (const db of dbs.slice(1, 3)) expect(await db.messages.count()).toBe(1);
    // Las confirmaciones vuelven por la malla: «lo recibieron 3 de 3».
    await until(async () => (await dbs[0]!.messages.toArray())[0]?.ackedBy?.length === 3);
  });

  it('malla: el grupo se separa en la subida y lo que se dijo llega al juntarse en el refugio', async () => {
    // Vicky y Alan van adelante; Juan y Ana, atrás y sin alcance. Vicky avisa; después Alan se cruza con Juan, y Ana está con Juan.
    const air = new FakeAir({ mesh: true });
    const names = ['Vicky', 'Alan', 'Juan', 'Ana'];
    const dbs = names.map(() => newDb());
    const g = await createGroup(dbs[0]!, 'Cumbre', names[0]!);
    for (let i = 1; i < 4; i++) await joinGroup(dbs[i]!, 'Cumbre', names[i]!, g.secret.slice());
    const ts = names.map(() => air.transport());
    for (const [i, j] of [[0, 2], [0, 3], [1, 2], [1, 3]] as const) air.cut(ts[i]!, ts[j]!);
    const sessions = dbs.map((db, i) => new Session(db, ts[i]!, () => 1_800_000_000));
    for (const s of sessions) await s.start();

    await sessions[0]!.send({ type: MsgType.alert, text: 'Tormenta: volvemos', eventAt: 0, loud: true });
    await until(async () => (await dbs[1]!.messages.count()) === 1);
    await air.flush();
    expect(await dbs[3]!.messages.count()).toBe(0);

    air.cut(ts[0]!, ts[1]!); // Alan baja solo y se encuentra con Juan
    air.join(ts[1]!, ts[2]!);
    await until(async () => (await dbs[3]!.messages.count()) === 1);
    expect((await dbs[3]!.messages.toArray())[0]?.body).toMatchObject({ text: 'Tormenta: volvemos' });
    await until(async () => (await dbs[3]!.members.toArray()).some((m) => m.name === 'Vicky'));
  });

  it('un mensaje repetido, uno de otro grupo o el eco propio no se guardan', async () => {
    const { a, b, dbA, dbB } = await pair();
    const seal = async (db: GroupDb, counter: number) => {
      const g = (await loadGroup(db))!;
      return sealPacket(await deriveKeys(g.secret), { type: MsgType.text, origin: g.origin, counter, created: 1_800_000_000, expires: 0, ttl: 3 }, { type: MsgType.text, text: 'x' });
    };
    const fromA = await seal(dbA, 99);
    await b.receive(fromA);
    await b.receive(fromA); // repetido (llegó por dos caminos)
    expect(await dbB.messages.count()).toBe(1);

    await a.receive(fromA); // eco del propio
    expect(await dbA.messages.count()).toBe(0);

    const dbX = newDb();
    await createGroup(dbX, 'Otro', 'Intruso');
    await b.receive(await seal(dbX, 1));
    expect(await dbB.messages.count()).toBe(1);
  });

  it('los vencidos se descartan al llegar y se borran al empezar', async () => {
    let now = 1_800_000_000;
    const { a, b, dbB } = await pair(() => now);
    await a.send({ type: MsgType.text, text: 'viejo' });
    await until(async () => (await dbB.messages.count()) === 1);
    now += 8 * 86_400;
    await b.stop();
    await b.start();
    expect(await dbB.messages.count()).toBe(0);
  });

  it('el contador no se pisa con dos envíos a la vez y salir borra todo', async () => {
    const db = newDb();
    await createGroup(db, 'Solo', 'Yo');
    const s = new Session(db, null);
    await s.start();
    expect(await Promise.all([s.send({ type: MsgType.text, text: 'a' }), s.send({ type: MsgType.text, text: 'b' })])).toEqual([0, 0]);
    expect((await loadGroup(db))?.counter).toBe(2);
    expect(await db.messages.count()).toBe(2);
    await leaveGroup(db);
    expect(await loadGroup(db)).toBeUndefined();
    expect(await db.messages.count()).toBe(0);
  });

  it('si el transporte no arranca (permisos), queda el error y los mensajes propios igual se guardan', async () => {
    const db = newDb();
    await createGroup(db, 'G', 'Yo');
    const air = new FakeAir();
    const t = air.transport();
    t.start = async () => {
      throw new Error('Faltan permisos');
    };
    const s = new Session(db, t);
    await s.start();
    expect(s.error).toBe('Faltan permisos');
    await s.send({ type: MsgType.quick, code: QuickCode.needHelp });
    expect(await db.messages.count()).toBe(1);
  });
});
