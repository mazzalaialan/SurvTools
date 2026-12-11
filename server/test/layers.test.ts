import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { cleanName, coverId, describeCover, toForestTile } from '../src/layers/forest.ts';
import { inArgentina, toGeologyTile } from '../src/layers/segemar.ts';
import { tileBounds, tileOf } from '../src/layers/tiles.ts';
import { layersRoutes, type LayerSources } from '../src/routes/layers.ts';
import {
  brUnit, DETAIL_SOURCES, fetchDetailPoint, fetchDetailTile, inDetailCoverage, peAges, sentenceCase, toBrTile, toPeTile, toUyTile, type DetailSource,
} from '../src/layers/geology-detail.ts';
import { clPoint, clTile, setClDetailFile } from '../src/layers/geology-cl.ts';

// Respuestas reales (recortadas) de SEGEMAR y del Ministerio de Ambiente cerca del lago Lolog (16-nov-2026).
const seg = JSON.parse(readFileSync(new URL('./fixtures/segemar-lolog.json', import.meta.url), 'utf8')) as { features: Parameters<typeof toGeologyTile>[1] };
const bap = JSON.parse(readFileSync(new URL('./fixtures/bap-lolog.json', import.meta.url), 'utf8')) as { features: Parameters<typeof toForestTile>[1] };

describe('capas por zona: teselas', () => {
  it('la grilla: el índice sale de la latitud y la longitud', () => {
    const t = tileOf(-40.0, -71.4, 0.4);
    const b = tileBounds(t, 0.4);
    assert.ok(b.west <= -71.4 && -71.4 < b.east && b.south <= -40 && -40 < b.north);
    assert.ok(inArgentina(t));
    assert.ok(!inArgentina(tileOf(0, 0, 0.4)));
  });

  it('geología: arma el diccionario de unidades y los polígonos por índice', () => {
    const t = toGeologyTile({ x: 1, y: 2 }, seg.features);
    assert.ok(t.units.length >= 2, 'varias unidades');
    assert.ok(t.polys.length >= t.units.length);
    for (const p of t.polys) {
      assert.ok(t.units[p.u]);
      for (const ring of p.p) assert.ok(ring.length >= 8 && ring.length % 2 === 0);
    }
    assert.ok(t.units.every((u) => u.name && 'from' in u && 'to' in u));
    // Sin repetir: una unidad con los mismos datos aparece una sola vez.
    assert.equal(new Set(t.units.map((u) => JSON.stringify(u))).size, t.units.length);
  });

  it('bosque: junta por cobertura, arregla «Ñire» y da nombre y color', () => {
    assert.equal(cleanName('ÃƒÆ’Ã¢â‚¬Ëœire'), 'Ñire');
    assert.equal(cleanName('ÃƒÆ’Ã¢â‚¬Ëœire Bajo'), 'Ñire Bajo');
    assert.equal(cleanName('Lenga'), 'Lenga');
    assert.equal(cleanName('Maiten-ÃƒÆ’Ã¢â‚¬Ëœire'), 'Maiten-Ñire');
    assert.equal(describeCover('Lenga Achaparrada').nameEs, 'Lenga achaparrada');
    assert.equal(describeCover('Estepa').nameEs, 'Estepa y pastizal');
    assert.equal(describeCover('mixto Coihue-Cipres').nameEs, 'Bosque mixto');
    assert.equal(describeCover('Coihue-Rauli').nameEs, 'Bosque de coihue, raulí y roble');
    assert.equal(describeCover('Ñire Bajo').nameEs, 'Ñire bajo');
    const t = toForestTile({ x: 1, y: 2 }, bap.features);
    assert.ok(t.ecoregions.length >= 3 && t.ecoregions.length <= 15, 'pocas clases');
    assert.equal(new Set(t.ecoregions.map((e) => e.id)).size, t.ecoregions.length);
    assert.ok(t.ecoregions.every((e) => e.polys.length > 0 && e.color.startsWith('#')));
    assert.ok(!t.ecoregions.some((e) => /Ã/.test(e.name)), 'sin codificación rota');
    assert.equal(coverId('Lenga'), coverId('lenga'));
  });
});

describe('GET /api/layers', () => {
  function build(calls: string[], fail = false) {
    const src: LayerSources = {
      geology: async (x, y) => {
        calls.push(`g${x},${y}`);
        if (fail) throw new Error('caído');
        return { ...toGeologyTile({ x, y }, seg.features), source: 'SEGEMAR, SIGAM, 1:250.000, CC BY 4.0' };
      },
      forest: async (x, y) => {
        calls.push(`f${x},${y}`);
        return toForestTile({ x, y }, bap.features);
      },
      point: async () => ({ name: 'Complejo Colohuincul', litho: 'Migmatitas', from: 'Devónico', to: 'Carbonífero' }),
    };
    let t = 1_000_000;
    const app = Fastify();
    layersRoutes(app, src, () => t);
    return { app, tick: (ms: number) => (t += ms) };
  }
  const geo = tileOf(-40.0, -71.4, 0.4);
  const forest = tileOf(-40.0, -71.4, 0.25);

  it('devuelve la tesela de geología y la guarda (un solo pedido al servicio)', async () => {
    const calls: string[] = [];
    const { app } = build(calls);
    const a = await app.inject(`/api/layers/geology/${geo.x}/${geo.y}`);
    assert.equal(a.statusCode, 200);
    const body = a.json() as { units: unknown[]; stale: boolean; source: string };
    assert.ok(body.units.length > 1 && body.stale === false && /CC BY 4.0/.test(body.source));
    await app.inject(`/api/layers/geology/${geo.x}/${geo.y}`);
    assert.equal(calls.length, 1);
  });

  it('bosque: solo donde hay capa', async () => {
    const { app } = build([]);
    assert.equal((await app.inject(`/api/layers/forest/${forest.x}/${forest.y}`)).statusCode, 200);
    const far = tileOf(-34.6, -58.4, 0.25);
    assert.equal((await app.inject(`/api/layers/forest/${far.x}/${far.y}`)).statusCode, 404);
    assert.equal((await app.inject('/api/layers/geology/abc/1')).statusCode, 404);
  });

  it('si el servicio cae devuelve la copia vieja marcada, y sin copia da 502', async () => {
    const calls: string[] = [];
    let fail = false;
    const src: LayerSources = {
      geology: async (x, y) => {
        if (fail) throw new Error('caído');
        return { ...toGeologyTile({ x, y }, seg.features), source: 'SEGEMAR' };
      },
      forest: async () => assert.fail('no'),
      point: async () => null,
    };
    let t = 5_000_000;
    const app = Fastify();
    layersRoutes(app, src, () => t);
    assert.equal((await app.inject(`/api/layers/geology/${geo.x}/${geo.y}`)).statusCode, 200);
    fail = true;
    t += 8 * 86_400_000; // vencida (7 días) pero dentro de los 60
    const stale = await app.inject(`/api/layers/geology/${geo.x}/${geo.y}`);
    assert.equal(stale.statusCode, 200);
    assert.equal((stale.json() as { stale: boolean }).stale, true);
    const other = tileOf(-41.0, -71.4, 0.4);
    assert.equal((await app.inject(`/api/layers/geology/${other.x}/${other.y}`)).statusCode, 502);
    void calls;
  });

  it('consulta por punto: valida y devuelve la unidad', async () => {
    const { app } = build([]);
    const ok = await app.inject('/api/layers/geology/point?lat=-40.0&lon=-71.4');
    assert.equal((ok.json() as { unit: { name: string } }).unit.name, 'Complejo Colohuincul');
    assert.equal((await app.inject('/api/layers/geology/point?lat=abc&lon=1')).statusCode, 400);
    assert.equal((await app.inject('/api/layers/geology/point?lat=10&lon=10')).json<{ unit: null }>().unit, null);
  });
});

// Respuestas reales (recortadas) del 2026-12-03: MIEM-DINAMIGE (Montevideo), SGB 1:1 M y 1:100.000 (Río de Janeiro), INGEMMET (Cusco).
const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8')) as { features: never[] };

describe('geología con detalle fuera de Argentina', () => {
  it('Uruguay: edad por serie, sistema o era, y nombres sin mayúsculas', () => {
    const t = toUyTile({ x: 1, y: 2 }, fx('miem-uy-montevideo.sample.json').features);
    assert.ok(t.units.length >= 2 && t.polys.length >= t.units.length);
    assert.ok(t.units.every((u) => u.name && u.to && u.scale === 500_000), 'todas con edad y escala');
    assert.ok(!t.units.some((u) => /^[A-ZÁÉÍÓÚÑ ]{6,}\b/.test(u.name)), 'sin nombres en mayúsculas');
    assert.equal(sentenceCase('GRANITOS INDIFERENCIADOS'), 'Granitos indiferenciados');
    assert.equal(sentenceCase('Formación Libertad'), 'Formación Libertad');
  });

  it('Brasil: junta escalas, edades en castellano y la más vieja en «from»', () => {
    const t = toBrTile({ x: 1, y: 2 }, [
      { scale: 1_000_000, features: fx('sgb-1m-rio.sample.json').features },
      { scale: 100_000, features: fx('sgb-100k-rio.sample.json').features },
    ]);
    assert.deepEqual([...new Set(t.units.map((u) => u.scale))].sort(), [100_000, 1_000_000]);
    const ages = new Set(t.units.flatMap((u) => [u.from, u.to]));
    for (const a of ages) assert.ok(['', 'Cuaternario', 'Holoceno', 'Pleistoceno', 'Neógeno', 'Paleógeno', 'Cretácico', 'Jurásico', 'Triásico', 'Pérmico', 'Carbonífero', 'Devónico', 'Silúrico', 'Ordovícico', 'Cámbrico', 'Cenozoico', 'Mesozoico', 'Paleozoico', 'Neoproterozoico', 'Mesoproterozoico', 'Paleoproterozoico', 'Arqueano', 'Plioceno', 'Mioceno', 'Oligoceno', 'Eoceno', 'Paleoceno'].includes(a), a);
    const granito = brUnit({ nome: 'Corpo Granito Teresópolis', sigla: 'x', sistema_min: 'Ordoviciano', sistema_max: 'Cambriano', era_min: 'Paleozóico', era_max: 'Paleozóico' }, 1_000_000);
    assert.equal(granito.from, 'Cámbrico');
    assert.equal(granito.to, 'Ordovícico');
    assert.equal(brUnit({ nome: 'Complexo', sistema_min: 'Ediacarano', era_min: 'Neoproterozóico' }, 100_000).to, 'Neoproterozoico');
  });

  it('Perú: edades por el código, con mayúsculas que importan', () => {
    assert.deepEqual(peAges('PEc-c'), ['Pérmico']);
    assert.deepEqual(peAges('PET-m'), ['Pérmico', 'Triásico']);
    assert.deepEqual(peAges('Peo-k'), ['Eoceno', 'Oligoceno']);
    assert.deepEqual(peAges('P-m'), ['Paleógeno']);
    assert.deepEqual(peAges('NpQ-r'), ['Plioceno', 'Cuaternario']);
    assert.deepEqual(peAges('Qh-al'), ['Holoceno']);
    assert.deepEqual(peAges('Kis-ma'), ['Cretácico']);
    assert.deepEqual(peAges('JsKi-m'), ['Jurásico', 'Cretácico']);
    assert.deepEqual(peAges('PoNm-pu/1'), ['Oligoceno', 'Mioceno']);
    assert.deepEqual(peAges('NP-x'), ['Neoproterozoico']);
    assert.deepEqual(peAges('MNP-cbc-gn'), ['Mesoproterozoico', 'Neoproterozoico']);
    assert.deepEqual(peAges('Xyz-1'), []);
    const t = toPeTile({ x: 1, y: 2 }, fx('ingemmet-100k-cusco.sample.json').features);
    assert.ok(t.units.length >= 10, 'casi todas las unidades');
    assert.ok(!t.units.some((u) => !u.name.trim()), 'sin la unidad vacía (lagunas sin nombre)');
    assert.equal(t.units.find((u) => /Copacabana/.test(u.name))?.to, 'Pérmico');
  });

  it('cobertura y copia comercial: Perú no entra', () => {
    const lima = tileOf(-12.05, -77.04, 0.4);
    assert.ok(inDetailCoverage(lima));
    assert.ok(!inDetailCoverage(lima, true));
    assert.ok(inDetailCoverage(tileOf(-34.9, -56.2, 0.4), true));
    assert.ok(inDetailCoverage(tileOf(-22.9, -43.2, 0.4), true));
    assert.ok(!inDetailCoverage(tileOf(10, 10, 0.4)));
    assert.equal(DETAIL_SOURCES.find((s) => s.id === 'PE')?.nonCommercial, true);
  });

  it('Chile: las cartas de SERNAGEOMIN salen del archivo armado (recorte real de la carta M21, Chañaral)', async () => {
    setClDetailFile(new URL('./fixtures/sernageomin-cartas-cl-2026-12-10.sample.json.gz', import.meta.url).pathname);
    const cl = DETAIL_SOURCES.find((s) => s.id === 'CL')!;
    assert.equal(cl.nonCommercial, true);
    assert.ok(inDetailCoverage(tileOf(-26.2, -70.55, 0.4)));
    const t = await clTile(tileOf(-26.2, -70.55, 0.4));
    assert.equal(t.polys.length, 949);
    assert.ok(t.units.every((u) => u.scale === 100000 || u.scale === 250000));
    assert.ok(t.polys.every((p) => t.units[p.u]));
    const u = await clPoint(-26.2, -70.55);
    assert.equal(u?.name, 'Depósitos coluviales (Qc)');
    assert.equal(u?.from, 'Cuaternario');
    assert.equal(u?.scale, 100000); // la 1:100.000 (M21) le gana a la 1:250.000 (M117) que la pisa
    assert.equal(await clPoint(-26.05, -70.65), null); // el mar
    assert.equal((await clTile(tileOf(-40, -60, 0.4))).polys.length, 0);
    setClDetailFile('/no/existe.json.gz');
    assert.equal(await clPoint(-26.2, -70.55), null);
    assert.equal((await clTile(tileOf(-26.2, -70.55, 0.4))).polys.length, 0);
  });

  it('junta las fuentes que tocan la tesela, con sus créditos; si una falla, falla todo', async () => {
    const unit = (n: string, scale: number) => ({ name: n, litho: '', from: '', to: '', scale });
    const ring = [[-56.3, -34.9, -56.1, -34.9, -56.1, -34.7, -56.3, -34.9]];
    const mk = (id: DetailSource['id'], box: [number, number, number, number], nc = false): DetailSource => ({
      id, credit: `cita ${id}`, boxes: [box], nonCommercial: nc,
      tile: async (t) => {
        return { x: t.x, y: t.y, units: [unit(id, 1)], polys: [{ u: 0, p: ring }] };
      },
      point: async () => (id === 'UY' ? unit('en el punto', 1) : null),
    });
    const list = [mk('AR', [-60, -36, -55, -33]), mk('UY', [-58, -35.5, -53, -30]), mk('PE', [-57, -35.5, -55, -34], true), mk('BR', [0, 0, 1, 1])];
    const t = tileOf(-34.8, -56.2, 0.4);
    const all = await fetchDetailTile(t, false, list);
    assert.deepEqual(all.units.map((u) => u.name), ['AR', 'UY', 'PE']);
    assert.deepEqual(all.polys.map((p) => p.u), [0, 1, 2]);
    assert.equal(all.source, 'cita AR; cita UY; cita PE');
    assert.equal((await fetchDetailTile(t, true, list)).source, 'cita AR; cita UY');
    assert.equal((await fetchDetailPoint(-34.8, -56.2, false, list))?.name, 'en el punto');
    list[1]!.tile = async () => { throw new Error('caído'); };
    await assert.rejects(fetchDetailTile(t, false, list));
  });

  it('la ruta pasa «commercial» y lo guarda aparte', async () => {
    const seen: boolean[] = [];
    const app = Fastify();
    layersRoutes(app, {
      geology: async (x, y, commercial) => (seen.push(commercial), { x, y, units: [], polys: [], source: '' }),
      forest: async () => assert.fail('no'),
      point: async () => null,
    });
    const lima = tileOf(-12.05, -77.04, 0.4);
    assert.equal((await app.inject(`/api/layers/geology/${lima.x}/${lima.y}`)).statusCode, 200);
    assert.equal((await app.inject(`/api/layers/geology/${lima.x}/${lima.y}?commercial=1`)).statusCode, 404);
    const mvd = tileOf(-34.9, -56.2, 0.4);
    await app.inject(`/api/layers/geology/${mvd.x}/${mvd.y}`);
    await app.inject(`/api/layers/geology/${mvd.x}/${mvd.y}?commercial=1`);
    assert.deepEqual(seen, [false, false, true]);
  });
});
