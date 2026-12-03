import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { aicCyanoState, aicPdfItems, aicPdfUrl, aicPoint, parseAicItems, refreshAicCyano } from '../src/cyano/aic.ts';
import { parseUyList, refreshUyCyano, uyPoints, type UyNotice } from '../src/cyano/uruguay.ts';

// PDF real de la AIC del 30/11/2026 y lista real de comunicados del Ministerio de Ambiente de Uruguay, bajados el 2026-12-02.
// pdfjs se queda con el buffer: una copia nueva cada vez.
const aicPdf = () => new Uint8Array(readFileSync(new URL('./fixtures/aic-ramos-mexia-2026-11-30.sample.pdf', import.meta.url)));
const UY_HTML = readFileSync(new URL('./fixtures/uy-ambiente-comunicados.sample.html', import.meta.url), 'utf8');

test('AIC: la dirección del PDF de un día', () => {
  assert.equal(aicPdfUrl(new Date('2026-11-30T00:00:00Z')), 'https://www.aic.gob.ar/sitio/archivos/202611/30-11-26.pdf');
  assert.equal(aicPdfUrl(new Date('2026-12-01T00:00:00Z'), new Date('2026-11-01T00:00:00Z')), 'https://www.aic.gob.ar/sitio/archivos/202611/01-12-26.pdf');
});

test('AIC: las tres filas del pronóstico real, con el cambio de mes y el texto tal cual', async () => {
  const days = parseAicItems(await aicPdfItems(aicPdf()));
  assert.deepEqual(
    days.map((d) => [d.date, d.level, d.density]),
    [
      ['2026-11-30', 2, '2000-15000 cél/mL'],
      ['2026-12-01', 2, '2000-15000 cél/mL'],
      ['2026-12-02', 1, '500-2000 cél/mL'],
    ],
  );
  assert.match(days[0]!.text, /^Agua de color verde .*RIESGO MEDIO, evitar contacto con manchas verdes\. Especial cuidado con los niños y mascotas\.$/);
  assert.match(days[2]!.text, /yerba dispersa.*RIESGO BAJO, puede ingresar al agua\./);
  const p = aicPoint(days, '2026-12-01', 'u')!;
  assert.equal(p.level, 'NARANJA');
  assert.match(p.text, /^01\/12\/2026\. Nivel de alerta 2 .*Pronóstico: 02\/12\/2026: nivel 1\. AIC, pronóstico del 30\/11\/2026/);
  assert.equal(aicPoint(days, '2026-12-05', 'u')!.level, 'AMARILLO');
});

test('AIC: busca hacia atrás hasta el último PDF y, fuera de temporada, deja lo anterior', async () => {
  const db = openDb(':memory:');
  const asked: string[] = [];
  const fake = (async (url: string) => {
    asked.push(url);
    return url.endsWith('/202611/30-11-26.pdf') ? new Response(aicPdf(), { headers: { 'content-type': 'application/pdf' } }) : new Response('no', { status: 404 });
  }) as typeof fetch;
  const st = await refreshAicCyano(db, fake, new Date('2026-12-02T15:00:00Z'));
  assert.equal(st!.points[0]!.date, '2026-12-02');
  assert.ok(asked.includes('https://www.aic.gob.ar/sitio/archivos/202611/01-12-26.pdf'), 'en el cambio de mes prueba la carpeta anterior');
  const none = (async () => new Response('no', { status: 404 })) as typeof fetch;
  assert.equal(await refreshAicCyano(db, none, new Date('2027-06-01T15:00:00Z')), null);
  assert.equal(aicCyanoState(db)!.points[0]!.punto, 'Embalse Ramos Mexía');
});

test('Uruguay: la lista real, solo los de cianobacterias con un cuerpo de agua conocido', async () => {
  const list = parseUyList(UY_HTML);
  assert.ok(list.length >= 5);
  assert.equal(list[0]!.date, '2026-11-30');
  assert.equal(list[0]!.title, 'Presencia de floraciones de cianobacterias en Laguna del Sauce (Maldonado)');
  const { points, unknown } = uyPoints(list, new Date('2026-12-02T12:00:00Z'));
  assert.equal(unknown, 0);
  assert.equal(points.length, 1);
  assert.equal(points[0]!.level, 'NARANJA');
  assert.match(points[0]!.text, /^30\/11\/2026\. Presencia de floraciones .*En los últimos días se detectó/);
  // Un mes y medio después ya no se muestra.
  assert.equal(uyPoints(list, new Date('2027-01-15T12:00:00Z')).points.length, 0);
  const db = openDb(':memory:');
  const st = await refreshUyCyano(db, (async () => new Response(UY_HTML)) as typeof fetch, new Date('2026-12-02T12:00:00Z'));
  assert.equal(st.points.length, 1);
});

test('Uruguay: el más nuevo de cada laguna manda; un fin de floración es verde y uno desconocido se cuenta', () => {
  const n = (date: string, title: string): UyNotice => ({ date, title, summary: 'disminuyó pero sigue', url: 'u' });
  const { points, unknown } = uyPoints(
    [n('2026-11-20', 'Presencia de floraciones de cianobacterias en Laguna Garzón'), n('2026-11-28', 'Finalizó la floración de cianobacterias en Laguna Garzón'), n('2026-11-28', 'Cianobacterias en el arroyo Inventado'), n('2026-11-29', 'Floración de cianobacterias en el embalse de Salto Grande')],
    new Date('2026-12-02T12:00:00Z'),
  );
  assert.equal(unknown, 1);
  assert.deepEqual(points.map((p) => [p.punto, p.level, p.approx ?? false]), [['Embalse de Salto Grande', 'NARANJA', true], ['Laguna Garzón', 'VERDE', false]]);
});
