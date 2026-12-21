import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUyEnr51 } from './uyEnr51.mjs';

const text = ` PROHIBITED AREAS

 SU P9 Isla de Flores                               ALT 600 M     DINACIA Resolution 396/2013. See ENR 6.3
 Circle of 1 KM radius centered in point              MSL
 345633S/05555535W

 SU P18 Salto Grande                                ALT 600 M     DINACIA Resolution 450/2009. Salto Grande dam.
 Circle section 5 KM radius centered in               GND         See ENR 6.3
 311700S/0575600W, limited by borderline

 SU P22                                          ALT 600 M     DINACIA Resolution 450/2009. Fauna protection.
 Circle of 5 KM radius centered over point         MSL         See ENR 6.3
 342422S/0534531W (Isla Rasa). Area comprises

 SU P General Prohibited areas                   ALT 600 M     DINACIA Resolution 450/2009.
 Military units:                                   GND         See ENR 6.3

 SU P41 Torre Ejecutiva                        450 M        DINACIA Resolution 092/2015.
 Circle of 950 M radius centered in point     GND-MSL       See ENR 6.3
 345426S/0561200W

 RESTRICTED AREAS

 SU P99 No entra                               ALT 600 M
 Circle of 1 KM radius centered in point
 300000S/0550000W
`;

test('ENR 5.1 de Uruguay: círculos P con radio, techo y norma; sin «P General» ni lo que sigue a las restringidas', () => {
  const z = parseUyEnr51(text);
  assert.deepEqual(z.map((x) => x.id), ['SU P9', 'SU P18', 'SU P22', 'SU P41']);
  assert.deepEqual(z[0], { id: 'SU P9', n: 'Isla de Flores', r: 1000, h: 600, res: 'Res. DINACIA 396/2013', lat: -34.9425, lon: -55.93153 });
  assert.equal(z[1].r, 5000);
  assert.equal(z[2].n, 'Isla Rasa');
  assert.deepEqual([z[3].r, z[3].h], [950, 450]);
});
