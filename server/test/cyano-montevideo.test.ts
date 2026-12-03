import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { montevideoCyanoState, MVD_CSV, MVD_PACKAGE, parseMontevideoCsv, POINTS, refreshMontevideoCyano } from '../src/cyano/montevideo.ts';

// Recorte de la muestra real del CSV de playas de la Intendencia de Montevideo, bajada el 2026-12-02 (última muestra del 26/11/2026),
// más algunas filas viejas con «Espuma» y «Presencia».
const SAMPLE = readFileSync(new URL('./fixtures/montevideo-playas.sample.csv', import.meta.url), 'utf8');

test('cianobacterias de Montevideo: una muestra por punto, la más nueva, con el estadío tal cual', () => {
  const pts = parseMontevideoCsv(SAMPLE);
  assert.ok(pts.length >= 19, `puntos: ${pts.length}`);
  assert.equal(new Set(pts.map((p) => p.punto)).size, pts.length);
  const ram = pts.find((p) => p.punto === 'Ramírez')!;
  assert.equal(ram.date, '2026-11-26');
  assert.equal(ram.level, 'VERDE');
  assert.match(ram.text, /^26\/11\/2026\. Ausencia de floraciones \(estadío 0\)/);
  for (const p of pts) assert.ok(p.lat < -34.8 && p.lat > -34.95 && p.lon < -56 && p.lon > -56.45, p.punto);
});

test('cianobacterias de Montevideo: espuma es rojo y presencia es amarillo', () => {
  const head = 'fecha_muestra,desc_abreviada_punto,desc_lugar_muestreo,playa,coliformes,salinidad,temperatura,enterococos,cianobacterias,turbidez,ph,tipo';
  const csv = `${head}\n2027-01-10 10:00,POC,Pocitos en Barreiro,Pocitos,,,,,Espuma,,,Representativo\n2027-01-03 10:00,POC,Pocitos en Barreiro,Pocitos,,,,,Ausencia,,,Representativo\n2027-01-10 10:00,BR,Brava,Brava,,,,,Presencia,,,No Representativo\n2027-01-10 10:00,XX,Desconocida,X,,,,,Espuma,,,Representativo\n`;
  const pts = parseMontevideoCsv(csv);
  assert.equal(pts.length, 2);
  assert.equal(pts.find((p) => p.punto === 'Pocitos en Barreiro')!.level, 'ROJO');
  const br = pts.find((p) => p.punto === 'Brava')!;
  assert.equal(br.level, 'AMARILLO');
  assert.equal(br.approx, true);
});

test('cianobacterias de Montevideo: sigue el CSV que dice el CKAN y guarda lo leído', async () => {
  const db = openDb(':memory:');
  const urls: string[] = [];
  const fake = (async (url: string) => {
    urls.push(url);
    if (url === MVD_PACKAGE) return new Response(JSON.stringify({ result: { resources: [{ format: 'CSV', name: 'Datos de calidad de agua en playas', url: 'https://x/playas.csv' }] } }));
    return new Response(SAMPLE, { headers: { 'last-modified': 'Mon, 01 Dec 2026 12:00:00 GMT' } });
  }) as typeof fetch;
  const st = await refreshMontevideoCyano(db, fake, new Date('2026-12-02T12:00:00Z'));
  assert.deepEqual(urls, [MVD_PACKAGE, 'https://x/playas.csv']);
  assert.equal(st.modifiedAt, '2026-12-01T12:00:00.000Z');
  assert.equal(montevideoCyanoState(db)!.points.length, st.points.length);
  // Si el CKAN falla, va al CSV conocido.
  urls.length = 0;
  const broken = (async (url: string) => (url === MVD_PACKAGE ? new Response('', { status: 500 }) : new Response(SAMPLE))) as typeof fetch;
  await refreshMontevideoCyano(db, (async (u: string, i?: RequestInit) => (urls.push(u), broken(u, i))) as typeof fetch);
  assert.equal(urls[1], MVD_CSV);
  assert.ok(Object.keys(POINTS).length === 22);
});
