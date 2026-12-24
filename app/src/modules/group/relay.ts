import { fromBase64, toBase64 } from './nearby';
import type { GroupInfo, Transport, Unsubscribe } from './transport';

/**
 * Internet como transporte del modo grupo en la app web, sin la APK (etapa 4b E3; por ejemplo, en un iPhone): sube los paquetes ya
 * cifrados al relevo del servidor propio (server/src/routes/groupRelay.ts) y, mientras la app está abierta, baja lo nuevo: el pedido
 * queda esperando en el servidor hasta que llega algo (aviso al instante, `wait`); con un servidor viejo o sin señal, cada 30 s.
 * En la APK lo hace el lado nativo (GroupRelay.java, también con la app cerrada), con la misma sala: los dos se ven.
 * No hay vecinos: peers() queda vacío; la sesión manda el «hola» al arrancar.
 */

export const RELAY_FROM = 'internet';
const EVERY_MS = 30_000;
/** Lo que espera el servidor antes de responder sin novedades (su tope es 55 s). */
export const WAIT_S = 50;
const DAY_MS = 86_400_000;

/** Nombre de la sala de un día (días desde 1970, UTC): 16 B del HMAC-SHA256 de la clave del grupo, como GroupRelay.room en Java. */
export async function relayRoom(key: Uint8Array<ArrayBuffer>, day: number): Promise<string> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`vikarg-relay|${day}`)));
  return Array.from(mac.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class RelayTransport implements Transport {
  private key: Uint8Array<ArrayBuffer> | null = null;
  /** Corta la vuelta en curso (la espera en el servidor y la pausa entre vueltas). */
  private running: AbortController | null = null;
  private after = new Map<string, number>();
  /** La sala de ayer (relojes, medianoche) se mira como mucho una vez por minuto: con el aviso al instante, cada novedad despierta otra vuelta. */
  private yesterdayAt = -Infinity;
  /** Lo que no se pudo subir (sin señal): se reintenta en cada vuelta. */
  private pending: string[] = [];
  private cbs = new Set<(packet: Uint8Array, from: string) => void>();

  /** url: `…/api/group-relay`. */
  constructor(
    private url: string,
    private fetcher: typeof fetch = (...a) => fetch(...a),
    private now: () => number = Date.now,
  ) {}

  async start(_name: string, _accept: readonly string[], info?: GroupInfo) {
    if (!info) throw new Error('Sin clave del grupo');
    this.key = Uint8Array.from(info.key);
    this.running?.abort();
    const run = new AbortController();
    this.running = run;
    void this.loop(run.signal);
  }

  async stop() {
    this.running?.abort();
    this.running = null;
    this.key = null;
  }

  private async loop(signal: AbortSignal) {
    while (!signal.aborted) {
      const held = await this.tick(WAIT_S, signal);
      if (!held) await new Promise((r) => { const t = setTimeout(r, EVERY_MS); signal.addEventListener('abort', () => { clearTimeout(t); r(0); }); });
    }
  }

  /** Devuelve 0: no hay teléfonos al lado; el paquete queda en el servidor para los del grupo. */
  async send(packet: Uint8Array) {
    this.pending.push(toBase64(packet));
    await this.upload();
    return 0;
  }

  peers() {
    return [];
  }

  onMessage(cb: (packet: Uint8Array, from: string) => void): Unsubscribe {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }

  onPeers(): Unsubscribe {
    return () => undefined;
  }

  /**
   * Una vuelta: sube lo pendiente y baja lo nuevo de la sala de ayer y de hoy. Con `wait`, la de hoy espera en el servidor; true si el
   * servidor la sostuvo (`held`), y entonces la vuelta siguiente puede ir enseguida.
   */
  async tick(wait = 0, signal?: AbortSignal): Promise<boolean> {
    await this.upload();
    const today = Math.floor(this.now() / DAY_MS);
    let held = false;
    for (const day of [today - 1, today]) {
      if (!this.key) return false;
      if (day !== today && wait) {
        if (this.now() - this.yesterdayAt < 60_000) continue;
        this.yesterdayAt = this.now();
      }
      const room = await relayRoom(this.key, day);
      const w = day === today ? wait : 0;
      try {
        const r = await this.fetcher(`${this.url}/${room}?after=${this.after.get(room) ?? 0}${w ? `&wait=${w}` : ''}`, signal && { signal });
        if (!r.ok) continue;
        const res = (await r.json()) as { packets: string[]; last: number; held?: boolean };
        const { packets, last } = res;
        if (w && res.held) held = true;
        this.after.set(room, last);
        for (const p of packets) {
          let packet: Uint8Array;
          try {
            packet = fromBase64(p);
          } catch {
            continue;
          }
          this.cbs.forEach((cb) => cb(packet, RELAY_FROM));
        }
      } catch {
        // Sin señal: en la próxima vuelta.
      }
    }
    return held;
  }

  private async upload() {
    if (!this.key || !this.pending.length) return;
    const batch = this.pending.slice(0, 50);
    const room = await relayRoom(this.key, Math.floor(this.now() / DAY_MS));
    try {
      const r = await this.fetcher(`${this.url}/${room}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ packets: batch }) });
      if (r.ok) this.pending = this.pending.filter((p) => !batch.includes(p));
    } catch {
      // Sin señal: queda pendiente.
    }
  }
}
