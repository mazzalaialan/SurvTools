import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import { HF_KEEP_MS, hfSummary, loadDrap, parseDrap, parseStations, saveDrap, saveReadings } from '../src/hf/ionosondes.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';

// Respuestas reales del 2026-12-11 ~20:10 UTC: las ionosondas de Sudamérica de KC2G (más Austin, fuera del recorte) y el D-RAP del SWPC.
const stationsJson = JSON.parse(readFileSync(new URL('./fixtures/kc2g-stations-2026-12-11.sample.json', import.meta.url), 'utf8')) as unknown;
const drapText = readFileSync(new URL('./fixtures/swpc-drap-2026-12-11.sample.txt', import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-11T20:10:00Z');

describe('propagación de HF (ionosondas y D-RAP)', () => {
  it('se queda con las ionosondas de Sudamérica con lectura reciente', () => {
    const rows = parseStations(stationsJson, NOW);
    const codes = rows.map((r) => r.station.code).sort();
    // Bahía Blanca y Tucumán (INGV), Campo Grande, São Luís y Boa Vista (GIRO); las paradas (Port Stanley, Jicamarca, Cachoeira) y Austin, afuera.
    assert.equal(rows.length, 5, codes.join());
    const bb = rows.find((r) => r.station.code === 'BBJ3R')!;
    assert.equal(bb.station.lon, -62.3);
    // KC2G le pega el código al nombre de Tucumán («Tucuman, Argentina TUJ2O»).
    assert.equal(rows.find((r) => r.station.code === 'TUJ2O')!.station.name, 'Tucuman, Argentina');
    assert.equal(bb.reading.fof2, 10.8);
    assert.equal(bb.reading.mufd, 35.3);
    assert.equal(bb.reading.at, Date.parse('2026-12-11T19:50:00Z'));
  });

  it('descarta lecturas sin confianza o fuera de lo físico', () => {
    const base = { fof2: 8, mufd: 25, cs: 90, time: '2026-12-11T20:00:00', station: { code: 'X', name: 'X', latitude: '-30', longitude: '300' } };
    assert.equal(parseStations([base], NOW).length, 1);
    assert.equal(parseStations([{ ...base, cs: 0 }], NOW).length, 0);
    assert.equal(parseStations([{ ...base, fof2: 40 }], NOW).length, 0);
    assert.equal(parseStations([{ ...base, mufd: null }], NOW).length, 0);
    assert.throws(() => parseStations({}, NOW));
  });

  it('recorta el D-RAP a Sudamérica', () => {
    const d = parseDrap(drapText);
    assert.equal(d.validAt, Date.parse('2026-12-11T20:16:00Z'));
    assert.equal(d.lons[0], -94);
    assert.equal(d.lons.at(-1), -30);
    assert.equal(d.lats[0], 15);
    assert.ok(d.lats.at(-1)! >= -60);
    assert.equal(d.mhz.length, d.lats.length);
    assert.ok(d.mhz.every((row) => row.length === d.lons.length && row.every(Number.isFinite)));
    assert.throws(() => parseDrap('basura'));
  });

  it('guarda sin repetir, borra lo viejo y arma la mediana por hora UTC', () => {
    const db = openDb(':memory:');
    const st = { code: 'TUJ2O', name: 'Tucumán', lat: -26.9, lon: -65.4 };
    const at = (d: number, h: number) => NOW - d * 86_400_000 + (h - 20) * 3_600_000;
    const rows = [
      { station: st, reading: { code: 'TUJ2O', at: at(1, 18), fof2: 10, mufd: 30 } },
      { station: st, reading: { code: 'TUJ2O', at: at(2, 18), fof2: 12, mufd: 34 } },
      { station: st, reading: { code: 'TUJ2O', at: at(3, 18), fof2: 20, mufd: 50 } },
      { station: st, reading: { code: 'TUJ2O', at: at(0, 4), fof2: 4, mufd: 14 } },
      { station: st, reading: { code: 'TUJ2O', at: NOW - HF_KEEP_MS - 1, fof2: 1, mufd: 2 } },
    ];
    assert.equal(saveReadings(db, rows, NOW), 5);
    assert.equal(saveReadings(db, rows.slice(0, 2), NOW), 0);
    const [s] = hfSummary(db, NOW);
    assert.equal(s!.code, 'TUJ2O');
    assert.equal(s!.fof2[18], 12);
    assert.equal(s!.mufd[18], 34);
    assert.equal(s!.days[18], 3);
    assert.equal(s!.fof2[4], 4);
    assert.equal(s!.fof2[12], null);
    assert.equal(s!.last!.fof2, 4);
    // La de hace más de 27 días se borró.
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM hf_readings').get() as { n: number }).n, 4);
  });

  it('GET /api/hf manda estaciones y D-RAP', async () => {
    const db = openDb(':memory:');
    saveReadings(db, parseStations(stationsJson, NOW), NOW);
    saveDrap(db, parseDrap(drapText));
    assert.ok(loadDrap(db));
    const app = await buildApp(loadConfig({ DATA_DIR: ':memory:' }), db, { publicKey: 'k', send: async () => true }, false);
    const res = await app.inject({ method: 'GET', url: '/api/hf' });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { stations: unknown[]; drap: { validAt: string }; credits: string };
    assert.ok(Array.isArray(body.stations));
    assert.ok(body.credits.includes('KC2G'));
    assert.equal(body.drap.validAt, '2026-12-11T20:16:00.000Z');
    await app.close();
  });
});
