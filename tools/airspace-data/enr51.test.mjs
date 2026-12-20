import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coords, geometry, lowerFt, packZones, spanishOnly } from './enr51.mjs';

// Dos zonas copiadas tal cual del texto de la ENR 5.1 (AMDT AIRAC 1/2026), con la fila «1 2 3» que da las columnas.
const fixture = readFileSync(new URL('./enr51.fixture.txt', import.meta.url), 'utf8');

test('enr 5.1: polígono y círculo, con límites y observaciones en castellano', () => {
  const [p, c] = packZones(fixture);
  assert.equal(p.id, 'SAP 3');
  assert.equal(p.t, 'P');
  assert.equal(p.n, 'SAN CARLOS DE BARILOCHE');
  assert.deepEqual([p.upper, p.lower, p.lowerFt], ['3000 FT', 'GND', 0]);
  assert.equal(p.ring.length, 5);
  assert.deepEqual(p.ring[0], [-70.90111, -41.13306]);
  assert.equal(p.remarks, 'Prohibido el sobrevuelo. Permanente. Planta de enriquecimiento de Uranio.');
  assert.equal(c.id, 'SAP 4');
  assert.deepEqual(c.circle, [-60.28222, -33.45457, 800]);
  assert.equal(c.remarks, 'Prohibido el sobrevuelo. Permanente. Central termoeléctrica. Turbulencia por emisión de gases.');
});

test('enr 5.1: coordenadas con y sin segundos, guiones largos; radios en NM', () => {
  assert.deepEqual(coords('3215S-06428W, 320907S – 0640930W'), [[-64.466667, -32.25], [-64.158333, -32.151944]]);
  assert.equal(geometry('Círculo de 3 NM de radio con centro en 3215S-06428W, excepto límites zona prohibida SAP 62.').circle[2], 5556);
  assert.equal(geometry('Círculo con centro en 345412S-0583659W y radio de 600 M (0.32NM)').circle[2], 600);
  assert.equal(geometry('Desde 343158S-0582750W, siguiendo la línea de costa hasta 343928S-0581902W, 344046S-0582020W hasta 343158S-0582750W.').approx, true);
  assert.equal(geometry('Limitada por el circuito de AV. Circunvalación.'), null);
});

test('enr 5.1: altura inferior y recorte del inglés', () => {
  assert.equal(lowerFt('GND/MSL'), 0);
  assert.equal(lowerFt('2000 FT AGL'), 2000);
  assert.equal(lowerFt('FL 100'), 100_000);
  assert.equal(spanishOnly('Prohibido el vuelo de aeronaves no tripuladas. Olivos Presidential Residence. H24. Restricted flight zone for all types of aircraft.'), 'Prohibido el vuelo de aeronaves no tripuladas.');
  assert.equal(spanishOnly('Prohibido el sobrevuelo. Permanente. Instalaciones militares.'), 'Prohibido el sobrevuelo. Permanente. Instalaciones militares.');
});

test('zona descrita por calles: sin coordenadas en la AIP, toma el contorno de OSM y queda aproximada', () => {
  const text = `  SAR 64 CIUDAD DE CÓRDOBA                                                                 Zona densamente poblada. H24.
  Limitada por el circuito de AV. Circunvalación Agustín Tosco.                            Prohibido el vuelo de aeronaves monomotores.
                                                                         2500 FT
                                                                          GND
`;
  const ring = [[-64.2, -31.4], [-64.1, -31.4], [-64.1, -31.3], [-64.2, -31.4]];
  assert.equal(packZones(text).length, 0);
  const [z] = packZones(text, { 'SAR 64': ring });
  assert.equal(z.id, 'SAR 64');
  assert.deepEqual(z.ring, ring);
  assert.equal(z.approx, 1);
  assert.equal(z.osm, 1);
  assert.equal(z.lower, 'GND');
});
