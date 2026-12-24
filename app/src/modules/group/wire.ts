/**
 * Formato de los mensajes del modo grupo (celular a celular, etapa 1). Binario y compacto: un paquete entero entra en 200 B para que
 * después pueda viajar igual por LoRa (Meshtastic o MeshCore). Diseño en docs/investigaciones/celular-a-celular.md §5.
 *
 * Paquete = cabecera en claro (27 B) + cuerpo cifrado (IV 12 B + cuerpo + etiqueta GCM 16 B). Este archivo arma y lee la cabecera y el
 * cuerpo sin cifrar; el cifrado va aparte. La cabecera, salvo el ttl (último byte, cambia al reenviar), es el dato autenticado del GCM.
 */

export const WIRE_VERSION = 1;
export const MAX_PACKET = 200;
export const HEADER_SIZE = 27;
/** IV + etiqueta del AES-GCM. */
export const CIPHER_OVERHEAD = 12 + 16;
/** Lo que le queda al cuerpo sin cifrar para que el paquete no pase de MAX_PACKET. */
export const MAX_BODY = MAX_PACKET - HEADER_SIZE - CIPHER_OVERHEAD;
/** El nombre de un miembro viaja solo en «hola», al conectarse. */
export const MAX_NAME = 40;
export const DEFAULT_TTL = 3;

/**
 * Tipos de mensaje. Reservados para guardar y reenviar con resumen y pedido (§3.6, cuando haga falta por LoRa): 6 resumen, 7 pedido.
 * position acompaña a «Necesito ayuda» y va a la lista; beacon es la posición periódica (etapa 3): solo actualiza el mapa de compañeros.
 * ack (etapa 4) confirma que un mensaje llegó: «lo recibieron N de M». arrival lo manda solo el servicio nativo al llegar de un viaje
 * (TripWatch.java): un lugar («Hurlingham, Buenos Aires») o un vuelo (de y a, códigos de aeropuerto). transit (0.182.0) acompaña a cada
 * posición mientras va en tren o en subte: la posición sigue diciendo «vehículo», porque las APK de antes descartan la posición entera
 * con un modo que no conocen; un tipo desconocido, en cambio, lo ignoran sin perder nada (decisión del dueño, 2026-12-19).
 * watch (control, un byte) dice «alguien está mirando el mapa de compañeros»: mientras llegue, todos mandan la posición cada 15 s.
 */
export const MsgType = { text: 1, alert: 2, position: 3, quick: 4, hello: 5, ack: 8, beacon: 9, arrival: 10, transit: 11, watch: 12 } as const;
export type MsgType = (typeof MsgType)[keyof typeof MsgType];

/**
 * Mensajes rápidos: un byte en vez del texto, para usarlos con una mano. Los called* salen solos al tocar llamar a emergencias,
 * a una ambulancia o a los bomberos en «Pedir ayuda»; impact lo manda el servicio nativo ante una caída o un choque que nadie descartó
 * (GroupLinkService). El grupo los recibe como un pedido de ayuda.
 */
export const QuickCode = { ok: 1, stopHere: 2, needHelp: 3, comingBack: 4, calledEmergency: 5, calledHealth: 6, calledFire: 7, impact: 8 } as const;
export type QuickCode = (typeof QuickCode)[keyof typeof QuickCode];

export interface Header {
  type: MsgType;
  /** Primeros 4 B del HMAC de la clave del grupo: descarta rápido lo de otros grupos sin descifrar. */
  groupTag: Uint8Array;
  /** Identificador al azar del teléfono en este grupo (8 B), no el nombre del aparato. */
  origin: Uint8Array;
  /** Sube con cada mensaje del origen; con el origen descarta duplicados. */
  counter: number;
  /** Segundos Unix. */
  created: number;
  /** Segundos Unix; 0 = no vence. */
  expires: number;
  /** Saltos que le quedan. */
  ttl: number;
}

export interface Position {
  lat: number;
  lon: number;
  /** Metros; null si no hay. */
  alt: number | null;
  /** Metros. */
  accuracy: number;
  /** Segundos Unix de la posición (puede ser anterior al mensaje). */
  time: number;
  /** 0-100; null si no se sabe. */
  battery: number | null;
  /** Cómo se mueve (lo manda la APK: auto, avión o barco); sin él, a pie o no se sabe. */
  mode?: TravelMode;
}

/** Byte 17 de una posición; a pie no se manda (17 B, como la 0.178.0). Igual que GroupInbox.java. Tren y subte nunca van en la posición: van en transit. */
export const TravelMode = { onFoot: 0, vehicle: 1, plane: 2, boat: 3, train: 4, subway: 5 } as const;
export type TravelMode = (typeof TravelMode)[keyof typeof TravelMode];

export type Body =
  | { type: typeof MsgType.text; text: string }
  /** eventAt: hora del evento en segundos Unix (0 = sin hora); loud: suena aunque el teléfono esté en silencio. */
  | { type: typeof MsgType.alert; text: string; eventAt: number; loud: boolean }
  | ({ type: typeof MsgType.position | typeof MsgType.beacon } & Position)
  | { type: typeof MsgType.quick; code: QuickCode }
  | { type: typeof MsgType.hello; name: string }
  /** El mensaje que llegó: su origen (8 B) y su contador. */
  | { type: typeof MsgType.ack; origin: Uint8Array; counter: number }
  /** Va en tren o en subte (un byte, 4 o 5): vale para la posición de ese compañero con modo «vehículo». */
  | { type: typeof MsgType.transit; mode: typeof TravelMode.train | typeof TravelMode.subway }
  | { type: typeof MsgType.watch }
  /** Llegada de un viaje: a un lugar de la app (place), a una ciudad del mundo (place y country) o un vuelo (from, to). */
  | { type: typeof MsgType.arrival; place: string; country?: string; boat?: true }
  | { type: typeof MsgType.arrival; from: string; to: string }
  /** Aterrizó en otro país: el aeropuerto, el país (ISO 3166-1, «ES») y la ciudad si se sabe. */
  | { type: typeof MsgType.arrival; airport: string; country: string; city?: string };

const TYPES = new Set<number>(Object.values(MsgType));
const QUICK = new Set<number>(Object.values(QuickCode));
const NO_ALT = -32768;
const NO_BATTERY = 255;
const ALERT_PREFIX = 5;
const POSITION_SIZE = 17;
/** Primer byte de un arrival (como TripWatch.PLACE, FLIGHT y LANDED). */
const ARRIVAL_PLACE = 1;
const ARRIVAL_FLIGHT = 2;
const ARRIVAL_LANDED = 3;
const ARRIVAL_CITY = 4;
const ARRIVAL_BOAT = 5;
const ACK_SIZE = 12;

/** Un pedido de ayuda: «Necesito ayuda» o una llamada a emergencias. Suena como alarma y va con la ubicación. */
export const isHelp = (b: Body) => b.type === MsgType.quick && (b.code === QuickCode.needHelp || b.code >= QuickCode.calledEmergency);

/** Mensajes que se muestran destacados y piden atención. */
export function isUrgent(b: Body): boolean {
  return b.type === MsgType.alert || isHelp(b);
}

/** UTF-8 recortado a max bytes sin partir un carácter. */
export function utf8Clip(s: string, max: number): Uint8Array {
  const bytes = new TextEncoder().encode(s);
  if (bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end--; // byte de continuación: retroceder al inicio del carácter
  return bytes.subarray(0, end);
}

const u32 = (n: number) => Math.max(0, Math.min(0xffffffff, Math.round(n)));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

export function encodeHeader(h: Header): Uint8Array {
  if (h.groupTag.length !== 4 || h.origin.length !== 8) throw new Error('groupTag de 4 B y origin de 8 B');
  const out = new Uint8Array(HEADER_SIZE);
  const v = new DataView(out.buffer);
  out[0] = WIRE_VERSION;
  out[1] = h.type;
  out.set(h.groupTag, 2);
  out.set(h.origin, 6);
  v.setUint32(14, u32(h.counter));
  v.setUint32(18, u32(h.created));
  v.setUint32(22, u32(h.expires));
  out[26] = clamp(h.ttl, 0, 255);
  return out;
}

/** Lee la cabecera de un paquete recibido; null si es de otra versión, de un tipo desconocido o está cortado. */
export function decodeHeader(p: Uint8Array): Header | null {
  if (p.length < HEADER_SIZE) return null;
  const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
  const type = v.getUint8(1);
  if (v.getUint8(0) !== WIRE_VERSION || !TYPES.has(type)) return null;
  return {
    type: type as MsgType,
    groupTag: p.slice(2, 6),
    origin: p.slice(6, 14),
    counter: v.getUint32(14),
    created: v.getUint32(18),
    expires: v.getUint32(22),
    ttl: v.getUint8(26),
  };
}

/** Parte de la cabecera que autentica el GCM: todo menos el ttl. */
export function headerAad(p: Uint8Array): Uint8Array {
  return p.subarray(0, HEADER_SIZE - 1);
}

/** Cuerpo sin cifrar. Los textos se recortan para que el paquete entre en MAX_PACKET. */
export function encodeBody(b: Body): Uint8Array {
  switch (b.type) {
    case MsgType.text:
      return utf8Clip(b.text, MAX_BODY);
    case MsgType.alert: {
      const text = utf8Clip(b.text, MAX_BODY - ALERT_PREFIX);
      const out = new Uint8Array(ALERT_PREFIX + text.length);
      new DataView(out.buffer).setUint32(0, u32(b.eventAt));
      out[4] = b.loud ? 1 : 0;
      out.set(text, ALERT_PREFIX);
      return out;
    }
    case MsgType.position:
    case MsgType.beacon: {
      const out = new Uint8Array(b.mode ? POSITION_SIZE + 1 : POSITION_SIZE);
      const v = new DataView(out.buffer);
      v.setInt32(0, Math.round(b.lat * 1e5));
      v.setInt32(4, Math.round(b.lon * 1e5));
      v.setInt16(8, b.alt == null ? NO_ALT : clamp(b.alt, -32767, 32767));
      v.setUint16(10, clamp(b.accuracy, 0, 65535));
      v.setUint32(12, u32(b.time));
      out[16] = b.battery == null ? NO_BATTERY : clamp(b.battery, 0, 100);
      if (b.mode) out[17] = b.mode;
      return out;
    }
    case MsgType.quick:
      return Uint8Array.of(b.code);
    case MsgType.hello:
      return utf8Clip(b.name, MAX_NAME);
    case MsgType.arrival: {
      const text = utf8Clip('from' in b ? `${b.from}\n${b.to}` : 'airport' in b ? [b.airport, b.country, ...(b.city ? [b.city] : [])].join('\n') : b.country ? `${b.place}\n${b.country}` : b.place, MAX_BODY - 1);
      const out = new Uint8Array(1 + text.length);
      out[0] = 'from' in b ? ARRIVAL_FLIGHT : 'airport' in b ? ARRIVAL_LANDED : b.boat ? ARRIVAL_BOAT : b.country ? ARRIVAL_CITY : ARRIVAL_PLACE;
      out.set(text, 1);
      return out;
    }
    case MsgType.transit:
      return Uint8Array.of(b.mode);
    case MsgType.watch:
      return Uint8Array.of(1); // un byte: el relevo no acepta cuerpos vacíos
    case MsgType.ack: {
      const out = new Uint8Array(ACK_SIZE);
      out.set(b.origin.subarray(0, 8));
      new DataView(out.buffer).setUint32(8, u32(b.counter));
      return out;
    }
  }
}

/** Lee un cuerpo ya descifrado; null si no tiene la forma de su tipo (viene de la radio: no se confía). */
export function decodeBody(type: MsgType, d: Uint8Array): Body | null {
  const text = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  try {
    switch (type) {
      case MsgType.text:
        return d.length > 0 && d.length <= MAX_BODY ? { type, text: text(d) } : null;
      case MsgType.alert:
        if (d.length <= ALERT_PREFIX || d.length > MAX_BODY || v.getUint8(4) > 1) return null;
        return { type, eventAt: v.getUint32(0), loud: v.getUint8(4) === 1, text: text(d.subarray(ALERT_PREFIX)) };
      case MsgType.position:
      case MsgType.beacon: {
        if (d.length !== POSITION_SIZE && d.length !== POSITION_SIZE + 1) return null;
        const mode = d.length > POSITION_SIZE ? d[17]! : 0;
        if (mode > TravelMode.boat) return null;
        const lat = v.getInt32(0) / 1e5;
        const lon = v.getInt32(4) / 1e5;
        const bat = v.getUint8(16);
        if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (bat > 100 && bat !== NO_BATTERY)) return null;
        const alt = v.getInt16(8);
        return { type, lat, lon, alt: alt === NO_ALT ? null : alt, accuracy: v.getUint16(10), time: v.getUint32(12), battery: bat === NO_BATTERY ? null : bat, ...(mode ? { mode: mode as TravelMode } : {}) };
      }
      case MsgType.watch:
        return d.length === 1 ? { type } : null;
      case MsgType.quick:
        return d.length === 1 && QUICK.has(v.getUint8(0)) ? { type, code: v.getUint8(0) as QuickCode } : null;
      case MsgType.hello:
        return d.length > 0 && d.length <= MAX_NAME ? { type, name: text(d) } : null;
      case MsgType.arrival: {
        if (d.length < 2 || d.length > MAX_BODY) return null;
        const s = text(d.subarray(1));
        if (d[0] === ARRIVAL_PLACE) return { type, place: s };
        if (d[0] === ARRIVAL_BOAT) {
          const [place, country, ...more] = s.split('\n');
          if (!place || more.length > 0 || (country !== undefined && !/^[A-Z]{2}$/.test(country))) return null;
          return country ? { type, place, country, boat: true } : { type, place, boat: true };
        }
        const [a, b, city, ...rest] = s.split('\n');
        if (!a || !b || rest.length > 0) return null;
        if (d[0] === ARRIVAL_FLIGHT) return city === undefined ? { type, from: a, to: b } : null;
        if (d[0] === ARRIVAL_CITY) return city === undefined && /^[A-Z]{2}$/.test(b) ? { type, place: a, country: b } : null;
        if (d[0] !== ARRIVAL_LANDED || !/^[A-Z]{2}$/.test(b)) return null;
        return city ? { type, airport: a, country: b, city } : { type, airport: a, country: b };
      }
      case MsgType.transit:
        return d.length === 1 && (d[0] === TravelMode.train || d[0] === TravelMode.subway) ? { type, mode: d[0] } : null;
      case MsgType.ack:
        return d.length === ACK_SIZE ? { type, origin: d.slice(0, 8), counter: v.getUint32(8) } : null;
    }
  } catch {
    return null; // UTF-8 inválido
  }
  return null;
}
