import Dexie, { type Table } from 'dexie';
import { distanceMeters } from '@/core/geo/geo';
import { dayName, deriveKeys, newOrigin, newSecret, openPacket, sealPacket, type GroupKeys } from './cipher';
import { FROM_INBOX, type Transport, type Unsubscribe } from './transport';
import { DEFAULT_TTL, isUrgent, MsgType, type Body, type Position, type TravelMode } from './wire';

/**
 * Modo grupo, etapa 1 (docs/investigaciones/celular-a-celular.md §5): el grupo activo, sus miembros y sus mensajes, y la sesión que los
 * manda y recibe por un Transport.
 *
 * Base aparte (`vikarg-group`), sin cifrar con la bóveda: no entra en las copias de seguridad, «Borrar todos mis datos» la borra (borra
 * toda base `vikarg-…`) y salir del grupo la vacía.
 * shortcut: el secreto del grupo queda en claro en el almacenamiento de la app; cifrarlo con la bóveda si hiciera falta.
 */

/** Lo que vale un «mirando el mapa»: se repite cada minuto mientras el mapa está a la vista. */
export const WATCH_S = 90;

export interface GroupRow {
  key: 'active';
  name: string;
  secret: Uint8Array<ArrayBuffer>;
  myName: string;
  /** Identificador al azar de este teléfono en el grupo. */
  origin: Uint8Array<ArrayBuffer>;
  /** Último contador usado: sube con cada mensaje propio. */
  counter: number;
  /** En pausa: no anuncia ni busca (ahorra batería) y no vuelve solo al abrir la app; la clave y los mensajes quedan. */
  paused?: boolean;
  /** Mensajes recibidos sin leer (se pone en 0 al abrir la pantalla Grupo). */
  unread?: number;
  /** Hasta qué mensaje urgente (su `created`) ya se marcó «Visto». */
  urgentSeenAt?: number;
  /** Entre los sin leer hay un aviso o un pedido de ayuda: la barra lo marca como importante. */
  unreadUrgent?: boolean;
  /** false: no se manda la posición cada 3 minutos (privacidad); «Necesito ayuda» la manda igual. Sin dato: sí. */
  shareLocation?: boolean;
  /** false: solo de teléfono a teléfono; si no, con señal también por el relevo del servidor propio (etapa 4b). Sin dato: sí. */
  relay?: boolean;
  /** true: este teléfono detecta caídas y choques y avisa al grupo (solo la APK). Sin dato: no. */
  detectImpact?: boolean;
  /** Avisar al grupo al llegar de un vuelo o de un viaje largo (solo la APK); prendido salvo `false`. */
  arrivals?: boolean;
  /** Avisarme cuando un compañero llega a uno de mis waypoints o se va (places.ts); prendido salvo `false`. */
  placeAlerts?: boolean;
  /** Avisarme cuando estoy a menos de 300 m de un compañero (places.ts, nearEvent); prendido salvo `false`. */
  nearAlerts?: boolean;
}

export interface MemberRow {
  origin: string;
  name: string;
  /** Segundos Unix del último mensaje o «hola». */
  seenAt: number;
}

/** Nombre para mostrar de cada miembro: si dos usan el mismo, se les suma el comienzo de su identificador («Juan (A3F0)»), siempre el mismo. */
export function memberLabels(members: Iterable<MemberRow>): Map<string, string> {
  const list = [...members];
  const count = new Map<string, number>();
  for (const m of list) count.set(m.name, (count.get(m.name) ?? 0) + 1);
  return new Map(list.map((m) => [m.origin, count.get(m.name)! > 1 ? `${m.name} (${m.origin.slice(0, 4).toUpperCase()})` : m.name]));
}

export interface MessageRow {
  /** `<origen>:<contador>`: el mismo mensaje dos veces se guarda una. */
  id: string;
  origin: string;
  body: Body;
  created: number;
  expires: number;
  mine: boolean;
  /** Oculto por la persona (viejo o sin importancia): no se borra, para que el reenvío de un compañero no lo vuelva a traer. */
  hidden?: boolean;
  /** En lo propio: los orígenes de quienes confirmaron que les llegó (ack). */
  ackedBy?: string[];
}

/** Lo que se confirma al recibirlo: lo que escribe una persona (la posición que acompaña a «Necesito ayuda» va con el pedido). */
export const needsAck = (b: Body) => b.type === MsgType.text || b.type === MsgType.alert || b.type === MsgType.quick || b.type === MsgType.arrival;

/** La última posición de cada compañero (etapa 3, el mapa), con un rastro corto. */
export interface PositionRow extends Position {
  origin: string;
  /** Las últimas posiciones, de la más vieja a la más nueva, en [lon, lat]. */
  trail: [number, number][];
  /** km/h entre esta posición y la anterior (si están a 5 s a 10 min una de otra); en un vehículo salen cada 30 s. */
  speed?: number;
  /** Último transit: tren o subte, y cuándo salió (segundos Unix). Vale mientras la posición diga «vehículo» y siga llegando (mates.ts). */
  rail?: typeof TravelMode.train | typeof TravelMode.subway;
  railAt?: number;
  /** Desde cuándo está en el mismo lugar (segundos Unix) y ese lugar: la primera posición a menos de STILL_M de la actual. */
  since?: number;
  sinceLat?: number;
  sinceLon?: number;
  /** El waypoint propio en el que está (places.ts), con su nombre de cuando llegó; checked: ya se miró una vez (la primera no avisa). */
  placeId?: string;
  placeName?: string;
  placeChecked?: boolean;
  /** Si está cerca mío (nearEvent); sin dato: todavía no se miró. Solo en la web sin la APK: en la APK lo lleva el servicio. */
  near?: boolean;
}

/** Moverse menos que esto (o que la precisión, si es peor) es quedarse en el lugar: no se manda la posición (GroupLinkService.STILL_M). */
export const STILL_M = 100;
export const sameSpot = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, accuracy: number) => distanceMeters(a, b) <= Math.max(STILL_M, accuracy);

/** Velocidad en km/h entre dos posiciones, o undefined si están muy juntas o muy separadas en el tiempo para que valga. */
export function speedKmh(a: Pick<Position, 'lat' | 'lon' | 'time'>, b: Pick<Position, 'lat' | 'lon' | 'time'>): number | undefined {
  const dt = b.time - a.time;
  if (dt < 5 || dt > 600) return undefined;
  return (distanceMeters(a, b) / dt) * 3.6;
}

export class GroupDb extends Dexie {
  group!: Table<GroupRow, string>;
  members!: Table<MemberRow, string>;
  messages!: Table<MessageRow, string>;
  positions!: Table<PositionRow, string>;

  constructor(name = 'vikarg-group') {
    super(name);
    this.version(1).stores({ group: 'key', members: 'origin', messages: 'id, created, expires' });
    this.version(2).stores({ positions: 'origin' });
  }
}

const DAY = 86_400;
/** Los mensajes se guardan una semana; el «hola» viaja con un día de vigencia. */
const KEEP = 7 * DAY;
const MAX_NAME = 40;
const TRAIL = 50;

export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const nowSeconds = () => Math.floor(Date.now() / 1000);

async function saveGroup(db: GroupDb, name: string, myName: string, secret: Uint8Array<ArrayBuffer>): Promise<GroupRow> {
  const row: GroupRow = { key: 'active', name: name.trim().slice(0, MAX_NAME), myName: myName.trim().slice(0, MAX_NAME), secret, origin: newOrigin(), counter: 0 };
  await db.transaction('rw', db.group, db.members, db.messages, db.positions, async () => {
    await Promise.all([db.group.clear(), db.members.clear(), db.messages.clear(), db.positions.clear()]);
    await db.group.put(row);
  });
  return row;
}

/** Grupo nuevo con un secreto al azar (reemplaza al que hubiera). */
export const createGroup = (db: GroupDb, name: string, myName: string) => saveGroup(db, name, myName, newSecret());

/** Unirse con el secreto del QR o del código (reemplaza al grupo que hubiera). */
export const joinGroup = saveGroup;

/** Salir: se borran la clave, los miembros, los mensajes y las posiciones. */
export async function leaveGroup(db: GroupDb): Promise<void> {
  await db.transaction('rw', db.group, db.members, db.messages, db.positions, async () => {
    await Promise.all([db.group.clear(), db.members.clear(), db.messages.clear(), db.positions.clear()]);
  });
}

export const loadGroup = (db: GroupDb) => db.group.get('active');

/** Los nombres del día que se aceptan: ayer, hoy y mañana (relojes corridos o cerca de la medianoche). */
export async function dayNames(keys: GroupKeys, now: number): Promise<{ mine: string; accept: string[] }> {
  const [yesterday, today, tomorrow] = await Promise.all([dayName(keys, now - DAY), dayName(keys, now), dayName(keys, now + DAY)]);
  return { mine: today, accept: [yesterday, today, tomorrow] };
}

export class GroupSession {
  peers: string[] = [];
  /** El último error del transporte (permisos, Bluetooth apagado); vacío si anda. */
  error = '';
  private keys: GroupKeys | null = null;
  private offs: Unsubscribe[] = [];
  private listeners = new Set<() => void>();
  /** Para no pisar el contador si se mandan dos mensajes a la vez. */
  private queue: Promise<unknown> = Promise.resolve();
  private inbox: Promise<unknown> = Promise.resolve();
  /** Cada mensaje nuevo recibido (no los «hola»): para la notificación. drained: llegó con la app cerrada y ya se notificó. */
  onIncoming?: (m: MessageRow, drained: boolean) => void;
  /** Alguien del grupo está mirando el mapa de compañeros (MsgType.watch). */
  onWatch?: () => void;
  /** Se guardó una posición nueva de un compañero (no las viejas que llegan tarde). */
  onPosition?: (origin: string, drained: boolean) => void;

  constructor(
    readonly db: GroupDb,
    private transport: Transport | null,
    private now: () => number = nowSeconds,
  ) {}

  /** Avisa cada cambio (mensaje nuevo, vecinos, error). */
  subscribe(cb: () => void): Unsubscribe {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private changed() {
    this.listeners.forEach((cb) => cb());
  }

  async start(): Promise<void> {
    const group = await loadGroup(this.db);
    if (!group) return;
    this.keys = await deriveKeys(group.secret);
    await this.db.messages.where('expires').below(this.now()).delete();
    await this.db.positions.filter((p) => p.time < this.now() - KEEP).delete();
    if (!this.transport) return;
    const t = this.transport;
    this.offs.push(
      t.onMessage((p, from) => void this.receive(p, from === FROM_INBOX)),
      t.onPeers((peers) => {
        const fresh = peers.some((p) => !this.peers.includes(p));
        this.peers = peers;
        this.changed();
        // Alguien nuevo: le contamos quiénes somos (el nombre no viaja en cada mensaje).
        if (fresh) void this.send({ type: MsgType.hello, name: group.myName });
      }),
    );
    try {
      const { mine, accept } = await dayNames(this.keys, this.now());
      await t.start(mine, accept, { key: this.keys.aesRaw, group: group.name });
      this.error = '';
      // También sin nadie cerca: queda guardado en la malla para quien llegue y viaja por internet, donde no hay vecinos que lo disparen.
      void this.send({ type: MsgType.hello, name: group.myName }).catch(() => undefined);
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    this.peers = t.peers();
    this.changed();
  }

  async stop(): Promise<void> {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.peers = [];
    await this.transport?.stop().catch(() => undefined);
  }

  /** Manda un mensaje; lo propio se guarda aunque no haya nadie cerca. Devuelve a cuántos teléfonos salió. */
  send(body: Body): Promise<number> {
    const run = this.queue.then(() => this.sendNow(body));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async sendNow(body: Body): Promise<number> {
    const group = await loadGroup(this.db);
    if (!group || !this.keys) throw new Error('Sin grupo');
    const counter = group.counter + 1;
    await this.db.group.update('active', { counter });
    const created = this.now();
    const control = body.type === MsgType.hello || body.type === MsgType.ack || body.type === MsgType.watch;
    const expires = created + (body.type === MsgType.watch ? WATCH_S : control ? DAY : KEEP);
    const packet = await sealPacket(this.keys, { type: body.type, origin: group.origin, counter, created, expires, ttl: DEFAULT_TTL }, body);
    // La posición periódica propia no va a la lista, como la recibida.
    if (!control && body.type !== MsgType.beacon) {
      await this.db.messages.put({ id: `${hex(group.origin)}:${counter}`, origin: hex(group.origin), body, created, expires, mine: true });
      this.changed();
    }
    return this.transport ? this.transport.send(packet) : 0;
  }

  /**
   * Un paquete recibido: se descarta si es de otro grupo, está roto, vencido, repetido o es el eco de uno propio. De a uno por vez: la malla
   * puede entregar el mismo paquete dos veces casi juntas, y con dos en paralelo los dos pasaban el control de repetido (se avisaba y se
   * contaba doble).
   */
  receive(packet: Uint8Array, drained = false): Promise<void> {
    const run = this.inbox.then(() => this.receiveNow(packet, drained));
    this.inbox = run.catch(() => undefined);
    return run;
  }

  private async receiveNow(packet: Uint8Array, drained: boolean): Promise<void> {
    if (!this.keys) return;
    const opened = await openPacket(this.keys, packet);
    const group = await loadGroup(this.db);
    if (!opened || !group) return;
    const { header, body } = opened;
    const origin = hex(header.origin);
    if (origin === hex(group.origin) || (header.expires && header.expires < this.now())) return;
    const seenAt = this.now();
    if ((body.type === MsgType.position || body.type === MsgType.beacon) && (await this.savePosition(origin, body))) this.onPosition?.(origin, drained);
    if (body.type === MsgType.transit) {
      // Sin posición guardada todavía no hay a quién marcarle el tren: llega con la próxima vuelta.
      await this.db.positions.update(origin, { rail: body.mode, railAt: header.created });
      await this.db.members.update(origin, { seenAt });
    } else if (body.type === MsgType.beacon) {
      // La posición periódica solo mueve el punto del mapa: no va a la lista ni cuenta como nuevo.
      await this.db.members.update(origin, { seenAt });
    } else if (body.type === MsgType.ack) {
      await this.db.members.update(origin, { seenAt });
      // Solo interesan las confirmaciones de lo propio; las demás pasan por la malla y nada más.
      if (hex(body.origin) !== hex(group.origin)) return;
      await this.db.messages
        .where(':id')
        .equals(`${hex(group.origin)}:${body.counter}`)
        .modify((m) => {
          if (!m.ackedBy?.includes(origin)) m.ackedBy = [...(m.ackedBy ?? []), origin];
        });
    } else if (body.type === MsgType.watch) {
      await this.db.members.update(origin, { seenAt });
      this.onWatch?.();
    } else if (body.type === MsgType.hello) {
      // Lo que se perdió en un corte lo reenvía el lado nativo al reconectarse (GroupMesh, guardar y reenviar).
      await this.db.members.put({ origin, name: body.name, seenAt });
    } else {
      const id = `${origin}:${header.counter}`;
      if (await this.db.messages.get(id)) return;
      const row: MessageRow = { id, origin, body, created: header.created, expires: header.expires || header.created + KEEP, mine: false };
      await this.db.messages.put(row);
      await this.db.members.update(origin, { seenAt });
      // La posición acompaña a «Necesito ayuda»: no cuenta como otro mensaje.
      const urgent = isUrgent(body);
      if (body.type !== MsgType.position)
        await this.db.group
          .where(':id')
          .equals('active')
          .modify((g) => {
            g.unread = (g.unread ?? 0) + 1;
            if (urgent) g.unreadUrgent = true;
          });
      this.changed();
      this.onIncoming?.(row, drained);
      // También lo que llegó con la app cerrada: confirma que llegó al teléfono, aunque se lea después.
      if (needsAck(body)) void this.send({ type: MsgType.ack, origin: header.origin, counter: header.counter }).catch(() => undefined);
      return;
    }
    this.changed();
  }

  /** Guarda la posición si es más nueva que la que había (llegan repetidas y desordenadas al reenviarse). */
  private async savePosition(origin: string, p: Position): Promise<boolean> {
    const { lat, lon, alt, accuracy, time, battery, mode } = p;
    return this.db.transaction('rw', this.db.positions, async () => {
      const old = await this.db.positions.get(origin);
      if (old && old.time >= time) return false;
      const speed = old ? speedKmh(old, p) : undefined;
      const still = old?.since !== undefined && sameSpot({ lat: old.sinceLat!, lon: old.sinceLon! }, p, accuracy);
      const since = still ? { since: old.since, sinceLat: old.sinceLat, sinceLon: old.sinceLon } : { since: time, sinceLat: lat, sinceLon: lon };
      await this.db.positions.put({ origin, lat, lon, alt, accuracy, time, battery, trail: [...(old?.trail ?? []), [lon, lat] as [number, number]].slice(-TRAIL), ...(speed !== undefined && { speed }), ...(mode && { mode }), ...(old?.rail && { rail: old.rail, railAt: old.railAt }), ...since, ...(old?.placeChecked && { placeId: old.placeId, placeName: old.placeName, placeChecked: true }), ...(old?.near !== undefined && { near: old.near }) });
      return true;
    });
  }
}
