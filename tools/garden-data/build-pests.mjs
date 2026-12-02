#!/usr/bin/env node
/**
 * Arma app/src/modules/garden/pests.json («Plagas y enfermedades», control agroecológico) desde la investigación.
 *
 *   node tools/garden-data/build-pests.mjs ~/vikarg-fishing-work/huerta/plagas
 *
 * Lee `datos.json` (investigación en castellano, con fuente, licencia y fecha) y, si está, `en.json` (la traducción
 * al inglés de los textos, con la misma forma: plagas.<id>.{reconocer,cuando,prevencion,control} y
 * remedios.<id>.{ingredientes,preparacion,aplicacion,cuidados}); lo que no esté traducido queda en castellano.
 * Copia la investigación a tools/garden-data/plagas-investigacion.json. Valida que los cultivos, plagas, remedios y
 * fuentes nombrados existan, y falla si no.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const dir = process.argv[2];
if (!dir) {
  console.error('Uso: node tools/garden-data/build-pests.mjs <carpeta con datos.json>');
  process.exit(1);
}
const d = JSON.parse(readFileSync(join(dir, 'datos.json'), 'utf8'));
const en = existsSync(join(dir, 'en.json')) ? JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8')) : { plagas: {}, remedios: {} };

const cropsTs = readFileSync(join(root, 'app/src/modules/garden/crops.ts'), 'utf8');
const CROPS = new Set([...cropsTs.matchAll(/^ {4}id: '([a-z-]+)',$/gm)].map((m) => m[1]));
const KIND = { insecto: 'insect', 'ácaro': 'mite', hongo: 'fungus', bacteria: 'bacteria', virus: 'virus', molusco: 'mollusc', nematodo: 'nematode', 'ave/roedor': 'vertebrate' };
const CONF = { alta: 'high', media: 'medium', baja: 'low' };
const FIELD = { reconocer: 'look', cuando: 'when', cultivos: 'crops', prevencion: 'prevent', control: 'control' };

const errors = [];
// `nc`: licencia no comercial (CC BY-NC…): en una copia paga se saca la cita (los datos que solo se apoyan en ella, también).
const sources = d.fuentes.map((f) => ({ id: f.id, name: f.nombre, url: f.url.split(' ')[0], license: f.licencia, date: String(f.consulta).slice(0, 10), ...(/\bNC\b|-NC-|no comercial/i.test(f.licencia) ? { nc: true } : {}) }));
const known = new Set(sources.map((s) => s.id));
const src = (where, list = []) => {
  for (const s of list) if (!known.has(s)) errors.push(`${where}: fuente desconocida «${s}»`);
  return list.filter((s) => known.has(s));
};
const bi = (es, e) => ({ es, en: e ?? es });
const biList = (es = [], e = []) => es.map((x, i) => bi(x, e[i]));

const pests = {};
for (const [id, p] of Object.entries(d.plagas)) {
  const t = en.plagas?.[id] ?? {};
  for (const c of p.cultivos) if (!CROPS.has(c)) errors.push(`${id}: cultivo desconocido «${c}»`);
  if (!KIND[p.tipo]) errors.push(`${id}: tipo desconocido «${p.tipo}»`);
  for (const r of p.remedios ?? []) if (!d.remedios[r]) errors.push(`${id}: remedio desconocido «${r}»`);
  const unsourced = (p.sin_fuente ?? []).map((f) => FIELD[f]).filter(Boolean);
  pests[id] = {
    name: { es: p.nombre.es, en: p.nombre.en ?? p.nombre.es },
    sci: p.cientifico,
    kind: KIND[p.tipo] ?? 'other',
    look: bi(p.reconocer, t.reconocer),
    when: bi(p.cuando, t.cuando),
    crops: p.cultivos.filter((c) => CROPS.has(c)),
    prevent: biList(p.prevencion, t.prevencion),
    control: biList(p.control, t.control),
    remedies: (p.remedios ?? []).filter((r) => d.remedios[r]),
    senasa: !!p.senasa,
    confidence: CONF[p.confianza] ?? 'low',
    src: src(id, p.fuentes),
    ...(unsourced.length ? { unsourced } : {}),
  };
}

const remedies = {};
for (const [id, r] of Object.entries(d.remedios)) {
  const t = en.remedios?.[id] ?? {};
  for (const p of r.sirve) if (!d.plagas[p]) errors.push(`remedio ${id}: plaga desconocida «${p}»`);
  remedies[id] = {
    name: { es: r.nombre.es, en: r.nombre.en ?? r.nombre.es },
    for: r.sirve.filter((p) => d.plagas[p]),
    ingredients: biList(r.ingredientes, t.ingredientes),
    prep: bi(r.preparacion, t.preparacion),
    apply: bi(r.aplicacion, t.aplicacion),
    care: r.cuidados ? bi(r.cuidados, t.cuidados) : null,
    // Minerales (cobre, cal y azufre): se marcan «último recurso» arriba de la tarjeta (decisión del dueño, 2026-12-02).
    ...(r.ultimo_recurso ? { lastResort: true } : {}),
    confidence: CONF[r.confianza] ?? 'low',
    src: src(`remedio ${id}`, r.fuentes),
  };
}

const byCrop = {};
for (const [c, list] of Object.entries(d.por_cultivo)) {
  if (!CROPS.has(c)) errors.push(`por_cultivo: cultivo desconocido «${c}»`);
  for (const p of list) if (!d.plagas[p]) errors.push(`por_cultivo ${c}: plaga desconocida «${p}»`);
  byCrop[c] = list.filter((p) => d.plagas[p]);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const missingEn = Object.keys(d.plagas).filter((id) => !en.plagas?.[id]).length + Object.keys(d.remedios).filter((id) => !en.remedios?.[id]).length;
writeFileSync(join(root, 'app/src/modules/garden/pests.json'), JSON.stringify({ sources, pests, remedies, byCrop }) + '\n');
writeFileSync(join(here, 'plagas-investigacion.json'), JSON.stringify(d, null, 1) + '\n');
console.log(`pests.json: ${Object.keys(pests).length} plagas, ${Object.keys(remedies).length} remedios, ${Object.keys(byCrop).length} cultivos, ${sources.length} fuentes`);
console.log(`Sin traducir al inglés: ${missingEn}; con campos sin fuente: ${Object.values(pests).filter((p) => p.unsourced).length}`);
