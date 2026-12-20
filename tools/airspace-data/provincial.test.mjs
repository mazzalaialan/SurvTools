import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provincialRule } from './provincial.mjs';

test('áreas provinciales: Río Negro por operador (con o sin tilde), Aconcagua por nombre; APN y municipales no', () => {
  assert.equal(provincialRule({ name: 'Área Natural Protegida Punta Bermeja - La Lobería', operator: 'Provincia de Río Negro' }), 'rn');
  assert.equal(provincialRule({ name: 'Paisaje Protegido Río Limay', operator: 'Provincia de Rio Negro' }), 'rn');
  assert.equal(provincialRule({ name: 'Parque Provincial Aconcagua', operator: 'Provincia de Mendoza' }), 'aconcagua');
  assert.equal(provincialRule({ name: 'Parque Nacional Complejo Islote Lobos', operator: 'Administración de Parques Nacionales' }), null);
  assert.equal(provincialRule({ name: 'Área Natural Protegida Municipal Paso Córdoba', operator: 'Municipalidad de General Roca' }), null);
  assert.equal(provincialRule({ name: 'Reserva Natural Pichi Mahuida', operator: 'Provincia de La Pampa' }), null);
});
