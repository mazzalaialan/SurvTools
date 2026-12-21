#!/usr/bin/env node
/**
 * Radioayudas de la Argentina para la subcapa Antenas (pendiente 32): RAAC 77.110 a.1, un objeto a menos de 1000 m de una ayuda para la
 * navegación aérea necesita autorización de la ANAC. La ENR 4.1 de la AIP está en ais.anac.gob.ar, que no contesta a la IP del servidor
 * desde el 2026-12-20; mientras tanto, la lista de OurAirports (dominio público; VOR, VOR-DME y NDB con coordenadas). Puede traer alguna
 * radioayuda ya dada de baja.
 *
 * Suma `navaids` y `navaidSource` a app/public/data/airspace-AR.json (build.mjs los conserva al regenerar). Después: `npm run data-sizes`
 * en app/.
 * Uso: node tools/airspace-data/navaids.mjs navaids.csv   (https://davidmegginson.github.io/ourairports-data/navaids.csv)
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/public/data/airspace-AR.json', import.meta.url));
const csv = process.argv[2];
const r5 = (n) => Math.round(n * 1e5) / 1e5;

/** Una línea de CSV con comillas (los nombres no traen comillas dobles adentro). */
const cells = (line) => [...line.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]).slice(0, -1);

const [head, ...rows] = readFileSync(csv, 'utf8').trim().split('\n').map(cells);
const col = (name) => head.indexOf(name);
const navaids = rows
  .filter((r) => r[col('iso_country')] === 'AR')
  .map((r) => ({ id: r[col('ident')], n: r[col('name')], t: r[col('type')], lat: r5(Number(r[col('latitude_deg')])), lon: r5(Number(r[col('longitude_deg')])) }))
  .filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon));
if (navaids.length < 100) throw new Error(`muy pocas radioayudas (${navaids.length}): ¿cambió el CSV?`);

const pack = JSON.parse(readFileSync(OUT, 'utf8'));
pack.navaids = navaids;
pack.navaidSource = { name: 'OurAirports, navaids', url: 'https://ourairports.com/data/', license: 'dominio público', date: statSync(csv).mtime.toISOString().slice(0, 10) };
writeFileSync(OUT, JSON.stringify(pack) + '\n');
console.log(`airspace-AR.json: ${navaids.length} radioayudas`);
