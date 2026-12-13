#!/usr/bin/env node
/**
 * Arma app/src/modules/garden/food.json («Cuánto plantar para comer») desde la investigación con fuentes.
 *
 *   node tools/garden-data/build-food.mjs ~/vikarg-fishing-work/huerta/comer/datos.json
 *
 * Copia la investigación completa a tools/garden-data/comer-investigacion.json (con fuente, licencia y fecha de cada
 * número) y deja en la app solo lo que usa el planificador. Cultivos sin rendimiento en kg/m² o sin kcal quedan
 * afuera (no se inventan). Lo que se guarda en casa: la estimación de la investigación y, si no hay, los días de
 * `keepsDays` de garden/store.ts (los mismos que usa el vencimiento de la cosecha en el inventario).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const src = process.argv[2];
if (!src) {
  console.error('Uso: node tools/garden-data/build-food.mjs <datos.json>');
  process.exit(1);
}
const d = JSON.parse(readFileSync(src, 'utf8'));

// Días que se guarda en casa, del mismo lugar que usa el inventario.
const store = readFileSync(join(root, 'app/src/modules/garden/store.ts'), 'utf8');
const special = Object.fromEntries([...store.matchAll(/^\s{4}'?([a-z-]+)'?: (\d+),$/gm)].map((m) => [m[1], Number(m[2])]));
const keepDefault = Number(/special\[crop\.id\] \?\? (\d+)/.exec(store)?.[1] ?? 7);

const CONF = { alta: 'high', media: 'medium', baja: 'low' };
const ACT = { sedentaria: 'low', moderada: 'mid', intensa: 'high' };
// Fuentes de licencia no comercial (se apagan en una copia paga; CLAUDE.md, política de datos).
const NON_COMMERCIAL = new Set(['who-2007', 'inia-opsudelar-2008', 'fao-silos-2014', 'fao-papa-2008', 'fao-guia-andinos-2007']);
// La copia que leyó la investigación es de un tercero: en la app va el enlace oficial.
const OFFICIAL_URL = { 'who-2007': 'https://iris.who.int/handle/10665/43411' };

const sources = d.fuentes
  .filter((f) => f.id !== 'estimacion')
  .map((f) => ({
    id: f.id,
    name: f.nombre,
    url: OFFICIAL_URL[f.id] ?? f.url.split(' ')[0],
    license: f.id === 'who-2007' ? 'CC BY-NC-SA 3.0 IGO' : f.licencia,
    date: f.consulta,
    ...(NON_COMMERCIAL.has(f.id) ? { nc: true } : {}),
  }));
const known = new Set(sources.map((s) => s.id));
const ids = (...lists) => [...new Set(lists.flat().filter((x) => known.has(x)))];

const crops = {};
const skipped = [];
for (const [id, c] of Object.entries(d.cultivos)) {
  const y = c.rendimiento_kg_m2;
  if (!y || y.tipico == null || y.min == null || y.max == null || c.kcal_100g?.valor == null) {
    skipped.push(id);
    continue;
  }
  const home = c.conserva_dias?.casa ?? c.conserva_dias?.casa_estimado;
  const k = special[id] ?? keepDefault;
  crops[id] = {
    yield: { min: y.min, max: y.max, typ: y.tipico },
    cycles: c.ciclos_por_anio?.valor ?? 1,
    edible: c.fraccion_comestible?.valor ?? 1,
    kcal: c.kcal_100g.valor,
    protein: c.proteina_100g?.valor ?? 0,
    keeps: home ? { min: home.min, max: home.max } : { min: k, max: k },
    confidence: CONF[c.confianza] ?? 'low',
    src: ids(y.fuente ?? [], c.kcal_100g.fuente ?? [], c.fraccion_comestible?.fuente ?? [], home?.fuente ?? []),
  };
}

const rows = d.necesidades.filas.map((r) => ({
  age: r.edad,
  sex: r.sexo,
  ...(ACT[r.actividad] ? { activity: ACT[r.actividad] } : {}),
  kcal: r.kcal,
  protein: r.proteina_g,
}));

const out = {
  sources,
  crops,
  needs: {
    src: ids(d.necesidades.fuente),
    rows,
    note: {
      es: 'Niños y adolescentes: tablas de FAO (2004). Adultos: estimación con la ecuación de Schofield de FAO (2004) para 70 kg (varón) y 58 kg (mujer) según la actividad. Proteína: nivel seguro de la OMS (2007), 0,83 g por kg en adultos. Embarazo, lactancia y trabajos muy pesados piden más.',
      en: 'Children and teenagers: FAO tables (2004). Adults: estimate with FAO’s Schofield equation (2004) for 70 kg (male) and 58 kg (female) by activity. Protein: WHO safe level (2007), 0.83 g per kg in adults. Pregnancy, breastfeeding and very heavy work need more.',
    },
  },
};

writeFileSync(join(root, 'app/src/modules/garden/food.json'), JSON.stringify(out) + '\n');
writeFileSync(join(here, 'comer-investigacion.json'), JSON.stringify(d, null, 1) + '\n');
console.log(`food.json: ${Object.keys(crops).length} cultivos, ${rows.length} filas de necesidades, ${sources.length} fuentes`);
console.log(`Sin rendimiento o sin kcal (afuera): ${skipped.join(', ')}`);
