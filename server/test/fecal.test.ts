import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { PushSender } from '../src/push.ts';
import { IMA_MAP, imaFecalState, imaReportDate, parseImaMap, refreshImaFecal } from '../src/fecal/ima.ts';
import { iatBulletinDate, parseIatGeojson, refreshIatFecal } from '../src/fecal/iat.ts';
import { mvdFecalState, parseMvdFlags, refreshMvdFecal } from '../src/fecal/montevideo.ts';
import { fecalLevel } from '../src/fecal/types.ts';

// Recortes de las respuestas reales bajadas el 2026-12-03 (~/vikarg-fishing-work/cianobacterias/muestras3/).
const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const IMA_MAP_BODY = fx('ima-sc-mapa.sample.html');
const IMA_HOME = fx('ima-sc-home.sample.html');
const IAT = JSON.parse(fx('iat-pr-balneabilidade.sample.geojson')) as unknown;
const MVD = JSON.parse(fx('mvd-casillas.sample.json')) as { features: { properties: Record<string, unknown> }[] };

test('balneabilidad: la condición del organismo, con y sin tilde', () => {
  assert.equal(fecalLevel('IMPRÓPRIO'), 'IMPROPIA');
  assert.equal(fecalLevel('Própria'), 'PROPIA');
  assert.equal(fecalLevel('Sem Informação'), null);
});

test('IMA SC: los puntos del mapa con coordenadas, condición tal cual y la fecha del último informe', () => {
  assert.equal(imaReportDate(IMA_HOME), '2026-11-27');
  const pts = parseImaMap(IMA_MAP_BODY, '2026-11-27');
  assert.equal(pts.length, 24);
  assert.equal(pts.filter((p) => p.level === 'IMPROPIA').length, 12);
  const p = pts[0]!;
  assert.equal(p.municipio, 'Balneário Arroio do Silva');
  assert.equal(p.punto, 'Praia do Arroio do Silva, Ponto 01');
  assert.match(p.text, /^IMPRÓPRIO\. Em frente/);
  assert.equal(p.date, '2026-11-27');
  for (const q of pts) assert.ok(q.lat < -25 && q.lat > -30 && q.lon < -48 && q.lon > -50, q.punto);
});

test('IMA SC: lee la home y el mapa, y guarda lo leído', async () => {
  const db = openDb(':memory:');
  const big = `[${Array.from({ length: 3 }, () => IMA_MAP_BODY.trim().slice(1, -1)).join(',')}]\n<html>`;
  const fake = (async (url: string) => new Response(url === IMA_MAP ? big : IMA_HOME)) as typeof fetch;
  const st = await refreshImaFecal(db, fake, new Date('2026-12-03T12:00:00Z'));
  assert.equal(st.points.length, 72);
  assert.equal(imaFecalState(db)!.points[0]!.date, '2026-11-27');
  // Un mapa casi vacío es una falla: queda lo anterior.
  await assert.rejects(refreshImaFecal(db, (async () => new Response('[]')) as typeof fetch));
  assert.equal(imaFecalState(db)!.points.length, 72);
});

test('IAT PR: situación actual con su coordenada; la temporada pasada sin fecha del último boletín queda sin fecha', () => {
  const pts = parseIatGeojson(IAT);
  assert.equal(pts.length, 16);
  const gn2 = pts.find((p) => p.punto.includes('RIO DO TENENTE'))!;
  assert.equal(gn2.level, 'IMPROPIA');
  assert.equal(gn2.municipio, 'Guaratuba');
  assert.equal(gn2.text, 'Impróprio');
  // b9 tiene condición pero b9_data viene vacío: no se inventa la fecha.
  assert.equal(gn2.date, null);
  // Temporada nueva: el último boletín con condición trae fecha (18/12/2026, 00:00 de Brasil).
  assert.equal(iatBulletinDate({ b1: 'Próprio', b1_data: Date.parse('2026-12-18T03:00:00Z'), b2: 'Sem Informação', b2_data: null }), '2026-12-18');
});

test('IAT PR: refresca y rechaza una capa vacía', async () => {
  const db = openDb(':memory:');
  const many = { features: Array.from({ length: 2 }, () => (IAT as { features: unknown[] }).features).flat() };
  const st = await refreshIatFecal(db, (async () => new Response(JSON.stringify(many))) as typeof fetch);
  assert.equal(st.points.length, 32);
  await assert.rejects(refreshIatFecal(db, (async () => new Response(JSON.stringify({ features: [] }))) as typeof fetch));
});

test('Montevideo: una playa por grupo de puestos, con la bandera sanitaria, su causa y su vencimiento', () => {
  const pts = parseMvdFlags(MVD, new Date('2026-12-03T04:00:00Z'));
  assert.deepEqual(pts.map((p) => p.punto).sort(), ['Buceo', 'Carrasco', 'Del Cerro', 'Pocitos', 'Ramírez']);
  const poc = pts.find((p) => p.punto === 'Pocitos')!;
  assert.equal(poc.level, 'IMPROPIA');
  assert.equal(poc.text, 'Bandera sanitaria. Se recomienda no bañarse en las 24hs posteriores a lluvias.');
  assert.equal(poc.validUntil, '2026-12-02T23:00:00.000Z');
  assert.equal(poc.date, '2026-12-02');
  assert.ok(poc.lat < -34.9 && poc.lon > -56.2);
  // Sin bandera en ningún puesto: apta.
  const clear = structuredClone(MVD);
  for (const f of clear.features) f.properties.healthFlag = 'false';
  assert.ok(parseMvdFlags(clear).every((p) => p.level === 'PROPIA' && p.text === 'Sin bandera sanitaria.'));
  // Con bandera en un solo puesto de Carrasco, toda la playa va como no apta.
  const one = structuredClone(clear);
  one.features.find((f) => f.properties.beach === 'carrasco')!.properties.healthFlag = 'true';
  assert.equal(parseMvdFlags(one).find((p) => p.punto === 'Carrasco')!.level, 'IMPROPIA');
});

test('Montevideo: guarda lo leído y GET /api/fecal devuelve las tres fuentes', async () => {
  const db = openDb(':memory:');
  await refreshMvdFecal(db, (async () => new Response(JSON.stringify(MVD))) as typeof fetch);
  assert.equal(mvdFecalState(db)!.points.length, 5);
  const push = { publicKey: 'k', async send() { return true; } } as unknown as PushSender;
  const app = await buildApp(loadConfig({ DATA_DIR: ':memory:' }), db, push, false);
  const res = await app.inject({ method: 'GET', url: '/api/fecal' });
  assert.equal(res.statusCode, 200);
  const body = res.json() as Record<string, { points: unknown[] } | null>;
  assert.equal(body.montevideo!.points.length, 5);
  assert.equal(body.ima, null);
  assert.equal(body.iat, null);
  await app.close();
});
