import type { FastifyInstance } from 'fastify';

/**
 * Relevo del modo grupo por internet (etapa 4b, docs/investigaciones/celular-a-celular.md §5 «Privacidad» y §12): complementa a Nearby
 * cuando hay señal. Guarda paquetes YA CIFRADOS por la app (el servidor no tiene la clave y no puede leerlos) unas horas en una «sala»
 * cuyo nombre la app deriva de la clave del grupo y del día: cambia cada día y no dice qué grupo es.
 *
 * Lo que el servidor sí ve: el nombre de la sala del día, la cabecera en claro de cada paquete (origen al azar, contador, horas), los
 * horarios y la IP. Todo en memoria: un reinicio lo borra (los teléfonos guardan lo vigente y lo vuelven a subir), sin tocar la base.
 *
 * Aviso al instante (long polling): con `?wait=50`, si no hay nada nuevo el pedido queda abierto hasta que llegue algo a la sala o pasen
 * esos segundos, y la respuesta dice `held: true`. Sin `wait`, o un servidor viejo, responde enseguida y la app vuelve a su consulta periódica.
 */

/** Cuánto se guarda un paquete. */
export const KEEP_MS = 6 * 3600_000;
const MAX_PER_ROOM = 500;
const MAX_ROOMS = 5000;
const MAX_PER_POST = 50;
const MAX_PER_GET = 200;
/** Cabecera (27 B) + IV (12) + etiqueta GCM (16) + 1 B de cuerpo, y el tope del formato (wire.ts). */
const MIN_PACKET = 56;
const MAX_PACKET = 200;
const ROOM = /^[0-9a-f]{32}$/;
/** Lo más que se deja esperar un pedido, y cuántos pueden esperar a la vez (más allá responde enseguida, sin `held`). */
export const MAX_WAIT_S = 55;
const MAX_WAITERS = 5000;

interface Item {
  seq: number;
  packet: string;
  at: number;
}

export function createRelayStore(now: () => number = Date.now) {
  const rooms = new Map<string, { items: Item[]; ids: Set<string> }>();
  const waiters = new Map<string, Set<() => void>>();
  let waiting = 0;
  let seq = 0;

  function prune(t: number) {
    for (const [name, room] of rooms) {
      while (room.items.length && room.items[0]!.at < t - KEEP_MS) {
        const old = room.items.shift()!;
        room.ids.delete(idOf(Buffer.from(old.packet, 'base64')));
      }
      if (!room.items.length) rooms.delete(name);
    }
  }

  return {
    /** Suma los paquetes válidos y no repetidos (mismo origen y contador); false si el servidor está lleno de salas. */
    add(name: string, packets: Buffer[]): boolean {
      const t = now();
      let room = rooms.get(name);
      if (!room) {
        if (rooms.size >= MAX_ROOMS) prune(t);
        if (rooms.size >= MAX_ROOMS) return false;
        room = { items: [], ids: new Set() };
        rooms.set(name, room);
      }
      for (const p of packets) {
        const id = idOf(p);
        if (room.ids.has(id)) continue;
        room.ids.add(id);
        room.items.push({ seq: ++seq, packet: p.toString('base64'), at: t });
      }
      while (room.items.length > MAX_PER_ROOM) room.ids.delete(idOf(Buffer.from(room.items.shift()!.packet, 'base64')));
      waiters.get(name)?.forEach((wake) => wake());
      return true;
    },
    /**
     * Espera a que llegue algo a la sala, hasta `ms` o hasta `signal` (el pedido se cortó). false si ya esperan demasiados (no espera).
     */
    wait(name: string, ms: number, signal?: AbortSignal): Promise<boolean> {
      if (waiting >= MAX_WAITERS || signal?.aborted) return Promise.resolve(false);
      waiting++;
      return new Promise((resolve) => {
        const set = waiters.get(name) ?? new Set();
        waiters.set(name, set);
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', done);
          set.delete(done);
          if (!set.size) waiters.delete(name);
          waiting--;
          resolve(true);
        };
        const timer = setTimeout(done, ms);
        set.add(done);
        signal?.addEventListener('abort', done);
      });
    },
    /** Lo llegado después de `after` (el último `seq` que vio quien pide), del más viejo al más nuevo. */
    since(name: string, after: number): { packets: string[]; last: number } {
      prune(now());
      if (after > seq) after = 0; // el servidor se reinició: el contador volvió a empezar
      const items = (rooms.get(name)?.items ?? []).filter((i) => i.seq > after).slice(0, MAX_PER_GET);
      return { packets: items.map((i) => i.packet), last: items.at(-1)?.seq ?? after };
    },
  };
}

/** Origen + contador (bytes 6 a 17 de la cabecera): el mismo mensaje subido por dos teléfonos se guarda una vez. */
const idOf = (p: Buffer) => p.subarray(6, 18).toString('hex');

export const validPacket = (p: Buffer) => p.length >= MIN_PACKET && p.length <= MAX_PACKET && p[0] === 1;

export function groupRelayRoutes(app: FastifyInstance, store = createRelayStore()): void {
  app.post<{ Params: { room: string }; Body: { packets?: unknown } }>('/api/group-relay/:room', { bodyLimit: 32 * 1024 }, async (req, reply) => {
    const list = req.body?.packets;
    if (!ROOM.test(req.params.room) || !Array.isArray(list) || list.length > MAX_PER_POST) return reply.code(400).send({ error: 'bad-request' });
    const packets = list.filter((p): p is string => typeof p === 'string').map((p) => Buffer.from(p, 'base64')).filter(validPacket);
    if (!store.add(req.params.room, packets)) return reply.code(503).header('retry-after', '600').send({ error: 'full' });
    return { ok: true };
  });

  app.get<{ Params: { room: string }; Querystring: { after?: string; wait?: string } }>('/api/group-relay/:room', async (req, reply) => {
    const after = Number(req.query.after ?? 0);
    const wait = Math.min(Number(req.query.wait ?? 0), MAX_WAIT_S);
    if (!ROOM.test(req.params.room) || !Number.isSafeInteger(after) || after < 0 || !(wait >= 0)) return reply.code(400).send({ error: 'bad-request' });
    const now = store.since(req.params.room, after);
    if (!wait || now.packets.length) return wait ? { ...now, held: true } : now;
    const gone = new AbortController();
    reply.raw.on('close', () => gone.abort());
    if (!(await store.wait(req.params.room, wait * 1000, gone.signal))) return now;
    return { ...store.since(req.params.room, after), held: true };
  });
}
