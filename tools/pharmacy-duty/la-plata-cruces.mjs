/**
 * Escribe la tabla de cruces de calles de La Plata para el servidor (`server/src/pharmacy/data/la-plata-cruces.json`), de OpenStreetMap
 * (extracto local de Argentina, `OSM_PBF`; hace falta `osmium`). Uso: node tools/pharmacy-duty/la-plata-cruces.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { laPlataCrossingTable } from './build.mjs';

const out = fileURLToPath(new URL('../../server/src/pharmacy/data/la-plata-cruces.json', import.meta.url));
mkdirSync(new URL('../../server/src/pharmacy/data/', import.meta.url), { recursive: true });
const table = laPlataCrossingTable();
const json = JSON.stringify({
  _fuente: `Cruces de calles numeradas de La Plata (sin Berisso, Ensenada, Berazategui ni Florencio Varela), de OpenStreetMap; armado el ${new Date().toISOString().slice(0, 10)} con tools/pharmacy-duty/la-plata-cruces.mjs. © colaboradores de OpenStreetMap, ODbL.`,
  crossings: table,
});
writeFileSync(out, json + '\n');
console.log(`${out}: ${Object.keys(table).length} cruces, ${(json.length / 1024).toFixed(1)} KB`);
