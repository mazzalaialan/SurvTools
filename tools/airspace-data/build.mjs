#!/usr/bin/env node
/**
 * Paquete de aeródromos y helipuertos por país para «Zonas restringidas → Drones» del mapa sin conexión y para Cercanos (Transporte →
 * Aeropuertos y Helipuertos). Pendiente 32, etapa 1; detalle y reglas en docs/investigaciones/espacio-aereo.md.
 *
 * Argentina (único país por ahora): lista del Madhel de la ANAC (API pública, sin clave; sin licencia declarada: se usa con crédito y con
 * la leyenda «no oficial» que pide GEN 0.1 de la AIP). La lista no dice qué es helipuerto: sale del CSV «lista-aeropuertos» de
 * datos.transporte.gob.ar (CC BY 4.0, 2022) o del nombre. Se dejan afuera los cerrados e inhabilitados.
 *
 * Salida: app/public/data/airspace-AR.json. Después: `npm run data-sizes` en app/.
 *
 * Uso: node tools/airspace-data/build.mjs [lista-madhel.json] [aeropuertos_detalle.csv]   (sin archivos, los baja)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { heliIdsFromCsv, parseAirport } from './madhel.mjs';

const MADHEL = 'https://datos.anac.gob.ar/madhel/api/v2/airports/?format=json';
const CSV = 'https://datos.transporte.gob.ar/dataset/62b3fe5f-ffe6-4d8f-9d59-bfabe75d1ee8/resource/eb54e49e-9a5a-4614-91f4-526c650d0105/download/aeropuertos_detalle.csv';
const OUT = fileURLToPath(new URL('../../app/public/data/airspace-AR.json', import.meta.url));

const [listFile, csvFile] = process.argv.slice(2);
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
};
const list = JSON.parse(listFile ? await readFile(listFile, 'utf8') : await get(MADHEL));
const heliIds = heliIdsFromCsv(csvFile ? await readFile(csvFile, 'utf8') : await get(CSV));
const rows = list.results ?? list;
const aerodromes = rows.map((r) => parseAirport(r, heliIds)).filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
const count = (f) => aerodromes.filter(f).length;
if (aerodromes.length < 500 || count((a) => a.c) < 40) throw new Error(`muy pocos aeródromos (${aerodromes.length}): ¿cambió el formato del Madhel?`);
const updated = rows.map((r) => r.updated_at ?? '').sort().at(-1)?.slice(0, 10) ?? '';
const pack = {
  country: 'AR',
  generatedAt: new Date().toISOString().slice(0, 10),
  source: { name: 'ANAC, Madhel (Manual de Aeródromos y Helipuertos)', url: 'https://ais.anac.gob.ar/madhel/', license: 'sin licencia declarada, con crédito', date: updated },
  heliSource: { name: 'Ministerio de Transporte, lista-aeropuertos', url: 'https://datos.transporte.gob.ar/dataset/lista-aeropuertos', license: 'CC BY 4.0', date: '2022-06-15' },
  aerodromes,
};
await writeFile(OUT, JSON.stringify(pack) + '\n');
console.log(`airspace-AR.json: ${aerodromes.length} (controlados ${count((a) => a.c)}, helipuertos ${count((a) => a.t === 'hp')})`);
