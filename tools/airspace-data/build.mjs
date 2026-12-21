#!/usr/bin/env node
/**
 * Paquete de aeródromos y helipuertos por país para «Zonas restringidas → Drones» del mapa sin conexión y para Cercanos (Transporte →
 * Aeropuertos y Helipuertos). Pendiente 32, etapa 1; detalle y reglas en docs/investigaciones/espacio-aereo.md.
 *
 * Argentina (único país por ahora): lista del Madhel de la ANAC (API pública, sin clave; sin licencia declarada: se usa con crédito y con
 * la leyenda «no oficial» que pide GEN 0.1 de la AIP). La lista no dice qué es helipuerto: sale del CSV «lista-aeropuertos» de
 * datos.transporte.gob.ar (CC BY 4.0, 2022) o del nombre. Se dejan afuera los cerrados e inhabilitados.
 *
 * Zonas prohibidas, restringidas y peligrosas (P/R/D): AIP Argentina, ENR 5.1, leída del PDF con `pdftotext -layout` (enr51.mjs).
 * Ojo con la enmienda: el índice de la AIP publica la vigente y la próxima; se usa la vigente (ENR51 abajo).
 *
 * Salida: app/public/data/airspace-AR.json. Después: `npm run data-sizes` en app/.
 *
 * Uso: node tools/airspace-data/build.mjs [lista-madhel.json] [aeropuertos_detalle.csv] [enr_5_1.txt]   (sin archivos, los baja; el
 * PDF de la ENR 5.1 necesita pdftotext, de poppler-utils)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heliIdsFromCsv, parseAirport } from './madhel.mjs';
import { amendment, packZones } from './enr51.mjs';

const MADHEL = 'https://datos.anac.gob.ar/madhel/api/v2/airports/?format=json';
const CSV = 'https://datos.transporte.gob.ar/dataset/62b3fe5f-ffe6-4d8f-9d59-bfabe75d1ee8/resource/eb54e49e-9a5a-4614-91f4-526c650d0105/download/aeropuertos_detalle.csv';
/** ENR 5.1 vigente (AMDT AIRAC 1/2026, 11 de junio de 2026). Al cambiar la enmienda, poner acá el enlace nuevo del índice de la AIP. */
const ENR51 = 'https://ais.anac.gob.ar/descarga/aip-69e0f3e44be60';
/** Helipuertos que no dicen serlo ni en el Madhel ni en el CSV: Lanari, `heliport` en OurAirports (dominio público, 2026-12-21). */
const EXTRA_HELI = ['HAL'];
const OUT = fileURLToPath(new URL('../../app/public/data/airspace-AR.json', import.meta.url));

const [listFile, csvFile, enrFile] = process.argv.slice(2);
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
};
const list = JSON.parse(listFile ? await readFile(listFile, 'utf8') : await get(MADHEL));
const heliIds = heliIdsFromCsv(csvFile ? await readFile(csvFile, 'utf8') : await get(CSV));
const enrText = enrFile ? await readFile(enrFile, 'utf8') : await enrFromPdf();
// Contornos de OSM para las zonas descritas por calles (outlines.mjs).
const outlines = JSON.parse(await readFile(fileURLToPath(new URL('./outlines-AR.json', import.meta.url)), 'utf8'));
const zones = packZones(enrText, outlines.zones);
const amdt = amendment(enrText);
for (const id of EXTRA_HELI) heliIds.add(id);
if (zones.length < 60 || !amdt) throw new Error(`ENR 5.1: ${zones.length} zonas, enmienda ${amdt?.amdt}: ¿cambió el formato?`);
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
  enr51: { name: `ANAC, AIP Argentina, ENR 5.1, AMDT AIRAC ${amdt.amdt}`, url: ENR51, license: 'sin licencia declarada, con crédito', date: amdt.date.toLowerCase() },
  zones,
  // Áreas protegidas provinciales con regla de drones (Río Negro, Aconcagua), de OSM.
  areas: outlines.areas ?? [],
  ...(zones.some((z) => z.osm) || outlines.areas?.length ? { osmSource: outlines.source } : {}),
};
// Las radioayudas (navaids.mjs) se suman aparte: se conservan las que ya tenía el archivo.
const previous = JSON.parse(await readFile(OUT, 'utf8').catch(() => '{}'));
if (previous.navaids) Object.assign(pack, { navaids: previous.navaids, navaidSource: previous.navaidSource });
await writeFile(OUT, JSON.stringify(pack) + '\n');
console.log(`airspace-AR.json: ${aerodromes.length} (controlados ${count((a) => a.c)}, helipuertos ${count((a) => a.t === 'hp')}); ENR 5.1 ${amdt.amdt}: ${zones.length} zonas (${zones.filter((z) => z.lowerFt !== null && z.lowerFt <= 400).length} desde el suelo)`);

async function enrFromPdf() {
  const dir = mkdtempSync(join(tmpdir(), 'enr51-'));
  const pdf = join(dir, 'enr51.pdf');
  const res = await fetch(ENR51, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${ENR51}: ${res.status}`);
  await writeFile(pdf, Buffer.from(await res.arrayBuffer()));
  execFileSync('pdftotext', ['-layout', pdf, join(dir, 'enr51.txt')]);
  return readFile(join(dir, 'enr51.txt'), 'utf8');
}
