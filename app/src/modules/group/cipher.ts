/**
 * Clave y cifrado del modo grupo (celular a celular, etapa 1). Diseño en docs/investigaciones/celular-a-celular.md §5.
 *
 * Un grupo es un secreto de 128 bits, el mismo en el QR y en el código para dictar. De él salen con HKDF:
 * - la clave AES-256-GCM de los mensajes;
 * - la etiqueta de 4 B de la cabecera, que descarta lo de otros grupos sin descifrar;
 * - el nombre que se anuncia al aire en Nearby, distinto cada día para que un extraño no pueda seguir al mismo teléfono.
 * Limitación conocida: la clave es compartida, así que cualquier miembro puede hacerse pasar por otro.
 */
import { randomBytes } from '../../core/crypto/crypto';
import { decodeBody, decodeHeader, encodeBody, encodeHeader, headerAad, HEADER_SIZE, MAX_PACKET, type Body, type Header } from './wire';

export const SECRET_BYTES = 16;
const IV_BYTES = 12;
/** Crockford: sin I, L, O ni U, para dictar sin confundir. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DATA_CHARS = 26; // 128 bits en base32 (los 2 bits que sobran van en 0)
const QR_PREFIX = 'vikarg-grupo:1:';
const MAX_GROUP_NAME = 40;

export interface GroupKeys {
  aes: CryptoKey;
  /** La misma clave AES en bytes, para el servicio nativo que lee los paquetes con la app cerrada (nearby.ts). */
  aesRaw: Uint8Array<ArrayBuffer>;
  tag: Uint8Array<ArrayBuffer>;
  day: CryptoKey;
}

export function newSecret(): Uint8Array<ArrayBuffer> {
  return randomBytes(SECRET_BYTES);
}

/** Identificador al azar de este teléfono dentro de un grupo (el origen de la cabecera). */
export function newOrigin(): Uint8Array<ArrayBuffer> {
  return randomBytes(8);
}

const subtle = () => globalThis.crypto.subtle;
const utf8 = (s: string) => new TextEncoder().encode(s);

async function hkdf(secret: Uint8Array<ArrayBuffer>, info: string, bits: number): Promise<Uint8Array<ArrayBuffer>> {
  const base = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) }, base, bits));
}

export async function deriveKeys(secret: Uint8Array<ArrayBuffer>): Promise<GroupKeys> {
  if (secret.length !== SECRET_BYTES) throw new Error('El secreto del grupo es de 16 B');
  const [aes, tag, day] = await Promise.all([hkdf(secret, 'vikarg-grupo/aes', 256), hkdf(secret, 'vikarg-grupo/etiqueta', 32), hkdf(secret, 'vikarg-grupo/dia', 256)]);
  return {
    aes: await subtle().importKey('raw', aes, 'AES-GCM', false, ['encrypt', 'decrypt']),
    aesRaw: aes,
    tag,
    day: await subtle().importKey('raw', day, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  };
}

/**
 * Nombre que se anuncia en Nearby el día UTC de unixSeconds (13 caracteres). Cerca de la medianoche, o con los relojes corridos,
 * conviene reconocer también el del día anterior y el del siguiente.
 */
export async function dayName(keys: GroupKeys, unixSeconds: number): Promise<string> {
  const day = new Date(unixSeconds * 1000).toISOString().slice(0, 10);
  const mac = new Uint8Array(await subtle().sign('HMAC', keys.day, utf8(day)));
  return base32(mac.subarray(0, 8));
}

function base32(bytes: Uint8Array): string {
  let out = '';
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(acc >> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(acc << (5 - bits)) & 31];
  return out;
}

/** Luhn módulo 32: detecta todo carácter mal tipeado y casi todos los pares invertidos. */
function luhn32(values: number[], withCheck: boolean): number {
  let factor = withCheck ? 1 : 2;
  let sum = 0;
  for (let i = values.length - 1; i >= 0; i--) {
    const add = factor * values[i]!;
    sum += Math.floor(add / 32) + (add % 32);
    factor = factor === 2 ? 1 : 2;
  }
  return sum % 32;
}

/** Código para dictar o tipear: 26 caracteres del secreto y 1 de control, en grupos de 4 (K7QM-2XPA-…). */
export function secretToCode(secret: Uint8Array): string {
  const data = base32(secret);
  const check = ALPHABET[(32 - luhn32([...data].map((c) => ALPHABET.indexOf(c)), false)) % 32];
  return (data + check).match(/.{1,4}/g)!.join('-');
}

/** Lee un código tipeado (sin importar mayúsculas, guiones ni espacios; O = 0, I y L = 1); null si está mal. */
export function codeToSecret(code: string): Uint8Array<ArrayBuffer> | null {
  const chars = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (chars.length !== DATA_CHARS + 1) return null;
  const values = [...chars].map((c) => ALPHABET.indexOf(c));
  if (values.includes(-1) || luhn32(values, true) !== 0) return null;
  const out = new Uint8Array(SECRET_BYTES);
  let acc = 0;
  let bits = 0;
  let n = 0;
  for (const v of values.slice(0, DATA_CHARS)) {
    acc = ((acc << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out[n++] = (acc >> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  return (acc & ((1 << bits) - 1)) === 0 ? out : null; // los bits que sobran tienen que ser 0
}

/** Texto del QR de invitación: vikarg-grupo:1:<nombre>:<código sin guiones>. */
export function inviteQr(name: string, secret: Uint8Array): string {
  return QR_PREFIX + encodeURIComponent(name.trim().slice(0, MAX_GROUP_NAME)) + ':' + secretToCode(secret).replace(/-/g, '');
}

export function parseInviteQr(text: string): { name: string; secret: Uint8Array<ArrayBuffer> } | null {
  if (!text.startsWith(QR_PREFIX)) return null;
  const [rawName, code, ...rest] = text.slice(QR_PREFIX.length).split(':');
  if (rest.length || rawName == null || code == null) return null;
  const secret = codeToSecret(code);
  try {
    const name = decodeURIComponent(rawName).trim();
    return secret && name && name.length <= MAX_GROUP_NAME ? { name, secret } : null;
  } catch {
    return null;
  }
}

/** Arma el paquete: cabecera en claro + IV + cuerpo cifrado (la cabecera sin el ttl va autenticada). */
export async function sealPacket(keys: GroupKeys, h: Omit<Header, 'groupTag'>, body: Body): Promise<Uint8Array<ArrayBuffer>> {
  if (h.type !== body.type) throw new Error('El tipo de la cabecera no coincide con el cuerpo');
  const head = encodeHeader({ ...h, groupTag: keys.tag });
  const iv = randomBytes(IV_BYTES);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array(headerAad(head)) }, keys.aes, new Uint8Array(encodeBody(body))),
  );
  const out = new Uint8Array(head.length + IV_BYTES + ct.length);
  out.set(head);
  out.set(iv, head.length);
  out.set(ct, head.length + IV_BYTES);
  return out;
}

/** Abre un paquete recibido; null si es de otro grupo, está roto o fue modificado. */
export async function openPacket(keys: GroupKeys, p: Uint8Array): Promise<{ header: Header; body: Body } | null> {
  if (p.length > MAX_PACKET || p.length < HEADER_SIZE + IV_BYTES + 16) return null;
  const header = decodeHeader(p);
  if (!header || header.groupTag.some((b, i) => b !== keys.tag[i])) return null;
  try {
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: p.slice(HEADER_SIZE, HEADER_SIZE + IV_BYTES), additionalData: p.slice(0, HEADER_SIZE - 1) },
      keys.aes,
      p.slice(HEADER_SIZE + IV_BYTES),
    );
    const body = decodeBody(header.type, new Uint8Array(plain));
    return body ? { header, body } : null;
  } catch {
    return null; // la etiqueta GCM no coincide
  }
}
