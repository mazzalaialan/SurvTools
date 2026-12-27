import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOWN_AFTER, digitRuns, phoneOnPage, runInsurerWatch, type InsurerPack } from '../src/insurers/watch.ts';

const NOW = new Date('2026-12-27T12:00:00Z');
const phone = (id: string, number: string, source: string, checkedAt = '2026-12-26') => ({ id, label: id, number, dial: number.replace(/\D/g, ''), source, checkedAt });
const PACK: InsurerPack = {
  insurers: [
    { id: 'a', name: 'A', phones: [phone('a-emergencias', '0810 666 1111', 'https://a/contacto'), phone('a-atencion', '0810 555 6733', 'https://a/contacto')] },
    { id: 'b', name: 'B', phones: [phone('b-emergencias', '0800 444 0000', 'https://b/')] },
    { id: 'c', name: 'C', phones: [phone('c-emergencias', '0800 777 7800', 'https://c/')] },
  ],
};
type Pages = Record<string, number | string>;
const fakeFetch = (pages: Pages, calls: string[] = []) =>
  (async (u: string) => {
    if (u === 'pack') return new Response(JSON.stringify(PACK));
    calls.push(u);
    const p = pages[u];
    if (p === undefined) throw new Error('fetch failed');
    return typeof p === 'number' ? new Response('', { status: p }) : new Response(p);
  }) as unknown as typeof fetch;
const mail = () => {
  const sent: { subject: string; text: string }[] = [];
  return { sent, notifier: { send: async (subject: string, text: string) => void sent.push({ subject, text }) } };
};
const OK: Pages = { 'https://a/contacto': '<b>0810.666.1111</b> y <a href="tel:08105556733"><img></a>', 'https://b/': 'Emergencias 0800 444 0000', 'https://c/': '0800-777-7800' };

describe('vigilancia de teléfonos de obras sociales', () => {
  it('compara solo los dígitos: separadores, enlaces tel: y el 011 que puede faltar', () => {
    const runs = digitRuns('Riesgo de vida <span>0810</span>.666.1111 · <a href="tel:08003331128"><img alt=""></a> · CABA 4321-3888 · 0800 - 888 - 66468');
    assert.ok(phoneOnPage('08106661111', runs));
    assert.ok(phoneOnPage('08003331128', runs));
    assert.ok(phoneOnPage('01143213888', runs));
    assert.ok(phoneOnPage('08008886646', runs)); // número con letras (OMINT): el dial deja afuera la última cifra
    assert.ok(!phoneOnPage('08109996300', runs));
    // Dos números distintos no se juntan por estar en la misma línea con texto en el medio.
    assert.ok(!phoneOnPage('11113888', digitRuns('0810 666 1111 urgencias 3888')));
  });

  it('todo al día: no manda correo; una semana después recién vuelve a revisar, sin pedir de nuevo las páginas antes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vikarg-ins-'));
    const { sent, notifier } = mail();
    const calls: string[] = [];
    const r = await runInsurerWatch(dir, 'pack', NOW, notifier, { fetchImpl: fakeFetch(OK, calls) });
    assert.deepEqual(r.issues, []);
    assert.equal(sent.length, 0);
    assert.equal(calls.length, 3); // una vez por página, aunque tenga varios números
    const again = await runInsurerWatch(dir, 'pack', new Date(NOW.getTime() + 86_400_000), notifier, { fetchImpl: fakeFetch(OK, calls) });
    assert.equal(again.ran, false);
    assert.equal(calls.length, 3);
  });

  it('un número que ya no figura, una página que no se deja leer y otra que no responde: un solo correo, sin repetirlo', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vikarg-ins-'));
    const { sent, notifier } = mail();
    const pages: Pages = { 'https://a/contacto': '0810 666 1111 (el de atención se fue)', 'https://b/': '<div id="root"></div>' };
    let r = await runInsurerWatch(dir, 'pack', NOW, notifier, { fetchImpl: fakeFetch(pages) });
    assert.deepEqual(r.issues.map((i) => i.id).sort(), ['manual:https://b/', 'missing:a-atencion']);
    assert.equal(sent.length, 1);
    assert.match(sent[0]!.text, /el 0810 555 6733 ya no figura en https:\/\/a\/contacto/);
    assert.match(sent[0]!.text, /revisalos a mano/);
    // La que no responde se avisa recién después de DOWN_AFTER revisiones seguidas; lo ya avisado no se repite.
    for (let w = 1; w < DOWN_AFTER; w++) {
      r = await runInsurerWatch(dir, 'pack', new Date(NOW.getTime() + w * 7 * 86_400_000), notifier, { fetchImpl: fakeFetch(pages) });
      assert.equal(sent.length, w === DOWN_AFTER - 1 ? 2 : 1);
    }
    assert.ok(r.issues.some((i) => i.id === 'down:https://c/'));
    assert.match(sent[1]!.text, /https:\/\/c\/ no responde desde hace 3 revisiones/);
    assert.match(sent[1]!.text, /Siguen pendientes/);
    // Vuelve todo: un correo con lo que ya no hace falta revisar.
    await runInsurerWatch(dir, 'pack', new Date(NOW.getTime() + 30 * 86_400_000), notifier, { fetchImpl: fakeFetch(OK) });
    assert.equal(sent.length, 3);
    assert.match(sent[2]!.subject, /al día/);
  });

  it('un 403 es «revisar a mano», no caída; un número sin revisión de una persona en más de 6 meses se avisa', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vikarg-ins-'));
    const { sent, notifier } = mail();
    const r = await runInsurerWatch(dir, 'pack', new Date('2027-07-01T12:00:00Z'), notifier, { fetchImpl: fakeFetch({ ...OK, 'https://c/': 403 }) });
    assert.ok(r.issues.some((i) => i.id === 'manual:https://c/'));
    assert.ok(!r.issues.some((i) => i.id.startsWith('down:')));
    assert.equal(r.issues.filter((i) => i.id.startsWith('stale:')).length, 4);
    assert.match(sent[0]!.text, /lleva más de 6 meses sin revisión de una persona/);
  });
});
