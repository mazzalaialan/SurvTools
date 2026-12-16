import { describe, expect, it } from 'vitest';
import { codeToSecret, dayName, deriveKeys, inviteQr, newOrigin, newSecret, openPacket, parseInviteQr, sealPacket, secretToCode } from './cipher';
import { HEADER_SIZE, MAX_PACKET, MsgType, type Body } from './wire';

const head = { type: MsgType.text, origin: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8), counter: 7, created: 1_800_000_000, expires: 0, ttl: 3 } as const;
const text: Body = { type: MsgType.text, text: 'Hola, ¿dónde están?' };

describe('cifrado del grupo', () => {
  it('el código va y vuelve, en 7 grupos de 4, y se tipea sin cuidado', () => {
    const s = newSecret();
    const code = secretToCode(s);
    expect(code).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{3}$/);
    expect(codeToSecret(code)).toEqual(s);
    expect(codeToSecret(code.toLowerCase().replace(/-/g, ' '))).toEqual(s);
    expect(codeToSecret(code.replace(/0/g, 'O').replace(/1/g, 'l'))).toEqual(s);
  });

  it('el código rechaza cualquier carácter cambiado y casi todos los pares invertidos', () => {
    // Secreto fijo: Luhn deja pasar algunos pares (en 2000 códigos al azar, hasta 2 por código) y al azar la prueba sería intermitente.
    const code = secretToCode(Uint8Array.from({ length: 16 }, (_, i) => i * 17)).replace(/-/g, '');
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let i = 0; i < code.length; i++) {
      for (const c of alphabet) if (c !== code[i]) expect(codeToSecret(code.slice(0, i) + c + code.slice(i + 1))).toBeNull();
    }
    let swapsMissed = 0;
    for (let i = 0; i + 1 < code.length; i++) {
      if (code[i] === code[i + 1]) continue;
      if (codeToSecret(code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2))) swapsMissed++;
    }
    expect(swapsMissed).toBeLessThanOrEqual(1);
    expect(codeToSecret(code.slice(1))).toBeNull();
  });

  it('el QR lleva el nombre y el secreto; rechaza lo que no es una invitación', () => {
    const s = newSecret();
    const qr = inviteQr('Cumbre: Lanín', s);
    expect(parseInviteQr(qr)).toEqual({ name: 'Cumbre: Lanín', secret: s });
    expect(parseInviteQr('https://ejemplo.com')).toBeNull();
    expect(parseInviteQr(qr.slice(0, -1) + (qr.endsWith('0') ? '1' : '0'))).toBeNull();
    expect(parseInviteQr('vikarg-grupo:1:%E0%A4%A:' + qr.split(':').pop())).toBeNull();
  });

  it('un paquete va y vuelve y no pasa de 200 B', async () => {
    const keys = await deriveKeys(newSecret());
    const p = await sealPacket(keys, head, { type: MsgType.text, text: 'x'.repeat(500) });
    expect(p.length).toBeLessThanOrEqual(MAX_PACKET);
    const short = await openPacket(keys, await sealPacket(keys, head, text));
    expect(short?.body).toEqual(text);
    expect(short?.header).toMatchObject({ counter: 7, ttl: 3 });
  });

  it('se rechaza un byte cambiado en la cabecera o el cuerpo, pero no un ttl reenviado', async () => {
    const keys = await deriveKeys(newSecret());
    const p = await sealPacket(keys, head, text);
    for (const i of [1, 14, 20, HEADER_SIZE + 3, p.length - 1]) {
      const bad = p.slice();
      bad[i]! ^= 1;
      expect(await openPacket(keys, bad)).toBeNull();
    }
    const forwarded = p.slice();
    forwarded[HEADER_SIZE - 1] = 2;
    expect((await openPacket(keys, forwarded))?.header.ttl).toBe(2);
  });

  it('lo de otro grupo se descarta por la etiqueta', async () => {
    const [a, b] = await Promise.all([deriveKeys(newSecret()), deriveKeys(newSecret())]);
    expect(a.tag).not.toEqual(b.tag);
    expect(await openPacket(b, await sealPacket(a, head, text))).toBeNull();
  });

  it('el mismo secreto da las mismas claves; el nombre del aire cambia cada día', async () => {
    const s = newSecret();
    const [k1, k2] = await Promise.all([deriveKeys(s), deriveKeys(s.slice())]);
    expect(k1.tag).toEqual(k2.tag);
    expect(await openPacket(k2, await sealPacket(k1, head, text))).not.toBeNull();
    const today = await dayName(k1, 1_800_000_000);
    expect(today).toHaveLength(13);
    expect(await dayName(k2, 1_800_000_000 + 3600)).toBe(today);
    expect(await dayName(k1, 1_800_000_000 + 86_400)).not.toBe(today);
    expect(newOrigin()).toHaveLength(8);
  });
});
