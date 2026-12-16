/**
 * Capa de transporte del modo grupo: mueve paquetes ya cifrados entre teléfonos cercanos, sin leerlos. La implementación real es
 * Nearby Connections (plugin nativo, parte 4); FakeAir es una versión en memoria para las pruebas, con pérdidas y cortes a pedido.
 * Tenerla separada deja cambiar Nearby por BLE propio o LoRa sin tocar el resto (riesgo 3 de docs/investigaciones/celular-a-celular.md §6).
 */

import { HEADER_SIZE } from './wire';

export type Unsubscribe = () => void;

/** `from` de los paquetes que llegaron con la app cerrada y la web levanta al abrirse: ya se avisaron con una notificación nativa. */
export const FROM_INBOX = 'inbox';

/** Para el lado nativo, que con la app cerrada lee y notifica: la clave AES del grupo y su nombre. */
export interface GroupInfo {
  key: Uint8Array;
  group: string;
}

export interface Transport {
  /** Empieza a anunciarse con `name` y a conectarse solo con quien anuncie alguno de `accept` (los nombres del día del grupo). */
  start(name: string, accept: readonly string[], info?: GroupInfo): Promise<void>;
  stop(): Promise<void>;
  /** Manda el paquete a todos los conectados; devuelve a cuántos. */
  send(packet: Uint8Array): Promise<number>;
  peers(): string[];
  onMessage(cb: (packet: Uint8Array, from: string) => void): Unsubscribe;
  onPeers(cb: (peers: string[]) => void): Unsubscribe;
}

function listeners<A extends unknown[]>() {
  const set = new Set<(...a: A) => void>();
  return {
    add(cb: (...a: A) => void): Unsubscribe {
      set.add(cb);
      return () => set.delete(cb);
    },
    emit: (...a: A) => set.forEach((cb) => cb(...a)),
  };
}

export interface FakeAirOptions {
  /** Probabilidad (0-1) de que se pierda cada paquete. */
  loss?: number;
  random?: () => number;
  /**
   * Como GroupLink + GroupMesh en Java (etapa 4): cada teléfono reenvía lo nuevo a sus otros vecinos con un salto menos, descarta los
   * repetidos y le da lo guardado a cada vecino que se conecta (guardar y reenviar, sin el tope de 24 h ni el último por compañero).
   */
  mesh?: boolean;
  /** Segundos Unix, para no reenviar lo vencido. */
  now?: () => number;
}

/** El «aire» compartido por varios teléfonos simulados. Las entregas son asincrónicas, como en la radio: esperar con flush(). */
export class FakeAir {
  private nodes: FakeTransport[] = [];
  private cuts = new Set<string>();
  private seq = 0;

  constructor(readonly opts: FakeAirOptions = {}) {}

  /** Un teléfono nuevo en este aire. */
  transport(): FakeTransport {
    const t = new FakeTransport(this, `fake${++this.seq}`);
    this.nodes.push(t);
    return t;
  }

  /** Corta el enlace entre dos teléfonos (se alejaron o hay una loma en el medio). */
  cut(a: FakeTransport, b: FakeTransport) {
    this.cuts.add(pairKey(a, b));
    this.relink();
  }

  join(a: FakeTransport, b: FakeTransport) {
    this.cuts.delete(pairKey(a, b));
    this.relink();
  }

  /** Espera a que lleguen los paquetes ya mandados. */
  flush(): Promise<void> {
    return new Promise((r) => setTimeout(r, 0));
  }

  /** @internal */
  relink() {
    for (const a of this.nodes) {
      const want = this.nodes.filter((b) => b !== a && linked(a, b) && !this.cuts.has(pairKey(a, b))).map((b) => b.id);
      a._setPeers(want);
    }
  }

  /** @internal */
  deliver(from: FakeTransport, packet: Uint8Array, except?: string, only?: string): number {
    const to = this.nodes.filter((n) => from.peers().includes(n.id) && n.id !== except && (!only || n.id === only));
    const random = this.opts.random ?? Math.random;
    for (const n of to) {
      if (random() < (this.opts.loss ?? 0)) continue;
      const copy = packet.slice(); // cada teléfono recibe su copia, como por la radio
      setTimeout(() => n._receive(copy, from.id), 0);
    }
    return to.length;
  }
}

const pairKey = (a: FakeTransport, b: FakeTransport) => [a.id, b.id].sort().join('|');
const linked = (a: FakeTransport, b: FakeTransport) =>
  a.running && b.running && a.accept.includes(b.name) && b.accept.includes(a.name);

export class FakeTransport implements Transport {
  running = false;
  name = '';
  accept: readonly string[] = [];
  private connected: string[] = [];
  private messages = listeners<[Uint8Array, string]>();
  private peerChanges = listeners<[string[]]>();

  constructor(
    private air: FakeAir,
    readonly id: string,
  ) {}

  async start(name: string, accept: readonly string[]) {
    Object.assign(this, { running: true, name, accept });
    this.air.relink();
  }

  async stop() {
    this.running = false;
    this.air.relink();
  }

  async send(packet: Uint8Array) {
    if (this.fresh(packet)) this.store.push(packet);
    return this.running ? this.air.deliver(this, packet) : 0;
  }

  private seen = new Set<string>();
  private store: Uint8Array[] = [];

  /** Como GroupMesh.fresh, sin la regla de la posición vieja: true la primera vez que pasa (origen + contador). */
  private fresh(p: Uint8Array): boolean {
    const id = p.subarray(6, 18).join();
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    return true;
  }

  peers() {
    return [...this.connected];
  }

  onMessage(cb: (packet: Uint8Array, from: string) => void) {
    return this.messages.add(cb);
  }

  onPeers(cb: (peers: string[]) => void) {
    return this.peerChanges.add(cb);
  }

  /** @internal */
  _setPeers(ids: string[]) {
    if (ids.join() === this.connected.join()) return;
    const fresh = ids.filter((id) => !this.connected.includes(id));
    this.connected = ids;
    if (this.air.opts.mesh) for (const id of fresh) for (const p of this.store) this.air.deliver(this, p, undefined, id);
    this.peerChanges.emit(this.peers());
  }

  /** @internal */
  _receive(packet: Uint8Array, from: string) {
    if (!this.running || !this.connected.includes(from)) return;
    const ttl = HEADER_SIZE - 1;
    const expires = packet.length >= HEADER_SIZE ? new DataView(packet.buffer, packet.byteOffset).getUint32(22) : 0;
    if (this.air.opts.mesh) {
      if (!this.fresh(packet)) return;
      this.store.push(packet);
      if (packet[ttl]! > 0 && !(expires && expires < (this.air.opts.now?.() ?? Date.now() / 1000))) {
        const next = packet.slice();
        next[ttl] = packet[ttl]! - 1;
        this.air.deliver(this, next, from);
      }
    }
    this.messages.emit(packet, from);
  }
}
