import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heliIdsFromCsv, parseAirport, titleCase } from './madhel.mjs';

const row = (name, id, lon = -60.78, lat = -32.9) => ({ human_readable_identifier: name, local_identifier: id, the_geom: { geometry: { coordinates: [lon, lat] } } });

test('madhel: controlado, público, con OACI', () => {
  const a = parseAirport(row('ROSARIO / ISLAS MALVINAS - (ROS / SAAR) - DRCE - PÚBLICO CONTROLADO INTERNACIONAL', 'ROS'));
  assert.deepEqual(a, { id: 'ROS', n: 'Rosario / Islas Malvinas', lat: -32.9, lon: -60.78, t: 'ad', icao: 'SAAR', c: 1, p: 1 });
});

test('madhel: no controlado, agroaéreo, militar y guiones largos', () => {
  const a = parseAirport(row('CORONEL BOGADO / AGROSERVICIOS - (ACB) - DRCE - PRIVADO NO CONTROLADO [** USO AGROAÉREO **]', 'ACB'));
  assert.equal(a.c, undefined);
  assert.equal(a.a, 1);
  assert.equal(a.p, undefined);
  const m = parseAirport(row('CÓRDOBA / ESCUELA DE AVIACIÓN MILITAR - (ESC / SACE) – FIR CBA - MILITAR CONTROLADO (FUERZA AÉREA ARGENTINA)', 'ESC'));
  assert.equal(m.c, 1);
  assert.equal(m.m, 1);
  assert.equal(m.icao, 'SACE');
});

test('madhel: helipuertos por el CSV o el nombre; cerrados e inhabilitados afuera', () => {
  assert.equal(parseAirport(row('TIGRE / NORDELTA - (HNB) - DRCE - PRIVADO NO CONTROLADO', 'HNB'), new Set(['HNB'])).t, 'hp');
  assert.equal(parseAirport(row('ALPA CORRAL / HELIPUERTO JUAN Y LUCI - (HAC) - DRNO - PRIVADO NO CONTROLADO', 'HAC')).t, 'hp');
  assert.equal(parseAirport(row('NEUQUÉN / SAN AGUSTÍN - (HSA) - DRCE – PRIVADO NO CONTROLADO - ELEVADO DE USO SANITARIO', 'HSA')).t, 'hp');
  assert.equal(parseAirport(row('BAHÍA BLANCA / HELIPUERTO PBB - (HBP) - DRCE - PRIVADO NO CONTROLADO [** HLP CERRADO (CLSD) **]', 'HBP')), null);
  assert.equal(parseAirport(row('INHABILITADO', 'XXX')), null);
  assert.deepEqual([...heliIdsFromCsv('﻿local;oaci;tipo\n"HNB";"";"Helipuerto"\n"ROS";"SAAR";"Aeródromo"\n')], ['HNB']);
});

test('madhel: nombres en mayúsculas pasan a título', () => {
  assert.equal(titleCase('SAN CARLOS DE BARILOCHE'), 'San Carlos de Bariloche');
  assert.equal(titleCase('ROLDÁN / LA ILUSIÓN'), 'Roldán / La Ilusión');
});
