import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeRouteGraphs, parseRouteGraph, snapToGraph } from './graph';
import { findRoute, type RouteOptions } from './search';
import { DEFAULT_AVOID_MARGIN, nearZones, ZONE_MINOR_M, zonePenalty, type Ring } from './avoid';

/**
 * Medición con un grafo real (no corre sola): ROUTE_BIN=/ruta/routes-AR-AMBA.bin npx vitest run src/modules/maps/routing/bench.test.ts
 * Con POPULAR=public/data/popular-AR.json mide también esquivar los barrios populares.
 */
const BIN = process.env.ROUTE_BIN;

describe.skipIf(!BIN)('medición con un grafo real', () => {
  it('carga, rutas conocidas, bidireccional contra un solo lado y zonas', () => {
    let t0 = performance.now();
    const file = readFileSync(BIN!);
    const g = parseRouteGraph(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    console.log(`carga ${(performance.now() - t0).toFixed(0)} ms: ${g.n} nodos, ${g.e} aristas`);

    const P: Record<string, [number, number]> = {
      obelisco: [-34.6037, -58.3816], aeroparque: [-34.5592, -58.4156], ezeiza: [-34.815, -58.5348], quilmes: [-34.7206, -58.2546],
      moreno: [-34.6506, -58.7897], tigre: [-34.4258, -58.5797], laMatanza: [-34.7686, -58.6286],
    };
    const snap = (k: string) => snapToGraph(g, ...P[k]!)!;
    for (const k of ['aeroparque', 'obelisco']) {
      const s = snap(k);
      console.log(`${k}: arista ${s.e} clase ${g.flags[s.e]! & 15} vel ${g.speed[s.e]} mano única ${!!(g.flags[s.e]! & 16)} a ${s.distM.toFixed(0)} m (${s.lat.toFixed(5)}, ${s.lon.toFixed(5)})`);
    }
    for (const [a, b] of [['obelisco', 'aeroparque'], ['aeroparque', 'obelisco'], ['obelisco', 'ezeiza'], ['quilmes', 'moreno'], ['tigre', 'laMatanza']] as const) {
      t0 = performance.now();
      const r = findRoute(g, snap(a), snap(b))!;
      console.log(`${a} → ${b}: ${(r.seconds / 60).toFixed(0)} min, ${(r.meters / 1000).toFixed(1)} km (${(performance.now() - t0).toFixed(0)} ms, ${r.settled} estados)`);
      expect(r).not.toBeNull();
    }

    // Pares al azar por distancia en línea recta.
    let seed = 1;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const buckets: [string, number, number][] = [['<2 km', 0, 2e3], ['2-10 km', 2e3, 1e4], ['10-30 km', 1e4, 3e4], ['>30 km', 3e4, 1e9]];
    for (const [name, lo, hi] of buckets) {
      const tb: number[] = [], tu: number[] = [], sb: number[] = [], su: number[] = [];
      for (let tries = 0; tb.length < 30 && tries < 100000; tries++) {
        const a = Math.floor(rnd() * g.n), b = Math.floor(rnd() * g.n);
        const d = Math.hypot((g.lat[a]! - g.lat[b]!) * 0.11132, (g.lon[a]! - g.lon[b]!) * 0.0917);
        if (d < lo || d >= hi) continue;
        const s = snapToGraph(g, g.lat[a]! / 1e6, g.lon[a]! / 1e6)!, t = snapToGraph(g, g.lat[b]! / 1e6, g.lon[b]! / 1e6)!;
        let x = performance.now();
        const rb = findRoute(g, s, t);
        tb.push(performance.now() - x);
        x = performance.now();
        const ru = findRoute(g, s, t, { bidirectional: false });
        tu.push(performance.now() - x);
        if (rb && ru) expect(rb.seconds).toBeCloseTo(ru.seconds, 3);
        sb.push(rb?.settled ?? 0);
        su.push(ru?.settled ?? 0);
      }
      const med = (l: number[]) => [...l].sort((p, q) => p - q)[Math.floor(l.length / 2)]!;
      const p95 = (l: number[]) => [...l].sort((p, q) => p - q)[Math.floor(l.length * 0.95)]!;
      console.log(`${name}: bidireccional ${med(tb).toFixed(1)} ms (p95 ${p95(tb).toFixed(0)}), ${med(sb)} estados · un lado ${med(tu).toFixed(1)} ms (p95 ${p95(tu).toFixed(0)}), ${med(su)} estados`);
    }

    if (process.env.POPULAR) {
      const fc = JSON.parse(readFileSync(process.env.POPULAR, 'utf8')) as { features: { geometry: { type: string; coordinates: unknown } }[] };
      const rings: Ring[] = [];
      for (const f of fc.features) {
        const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Ring[][];
        for (const p of polys) if (p[0]) rings.push(p[0]);
      }
      t0 = performance.now();
      const pen = zonePenalty(g, rings, DEFAULT_AVOID_MARGIN);
      const n = pen.filter((x) => x > 1).length;
      console.log(`zonas: ${rings.length} polígonos, ${n} aristas penalizadas a ${DEFAULT_AVOID_MARGIN} m (${(performance.now() - t0).toFixed(0)} ms)`);
      for (const [a, b] of [['obelisco', 'ezeiza'], ['quilmes', 'moreno'], ['tigre', 'laMatanza']] as const) {
        const plain = findRoute(g, snap(a), snap(b))!;
        const plainNear = findRoute(g, snap(a), snap(b), { penalty: zonePenalty(g, rings, DEFAULT_AVOID_MARGIN, 1.0001) })!;
        const av = findRoute(g, snap(a), snap(b), { penalty: pen })!;
        console.log(`${a} → ${b} esquivando: ${(av.seconds / 60).toFixed(0)} min, ${(av.meters / 1000).toFixed(1)} km, ${av.penalizedMeters.toFixed(0)} m cerca (sin esquivar: ${(plain.seconds / 60).toFixed(0)} min, ${(plain.meters / 1000).toFixed(1)} km, ${plainNear.penalizedMeters.toFixed(0)} m cerca)`);
      }
    }
  }, 600_000);
});

/**
 * Viaje largo entre zonas unidas, como en el worker: ROUTE_JOIN=/ruta/routes-AR-AMBA.bin,/ruta/routes-AR-RED.bin (las -RED.bin son la red
 * del país) npx vitest run src/modules/maps/routing/bench.test.ts. Con POPULAR, también esquivando los barrios.
 */
const JOIN = process.env.ROUTE_JOIN;

describe.skipIf(!JOIN)('medición Hurlingham → Mendoza con zonas unidas', () => {
  it('con y sin jerarquía de calles', () => {
    const parts = JOIN!.split(',').map((f) => {
      const b = readFileSync(f);
      return { g: parseRouteGraph(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), base: /-RED\.bin$/.test(f) };
    });
    const g = mergeRouteGraphs(parts);
    const s = snapToGraph(g, -34.5886, -58.6389)!;
    const t = snapToGraph(g, -32.8895, -68.8458) ?? snapToGraph(g, -32.8895, -68.8458, 20_000)!;
    let rings: Ring[] = [];
    if (process.env.POPULAR) {
      const fc = JSON.parse(readFileSync(process.env.POPULAR, 'utf8')) as { features: { geometry: { type: string; coordinates: unknown } }[] };
      rings = fc.features.flatMap((f) => ((f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Ring[][]).map((p) => p[0]!));
    }
    const pen = rings.length ? zonePenalty(g, rings, DEFAULT_AVOID_MARGIN) : undefined;
    let t0 = performance.now();
    const near = rings.length ? nearZones(g, rings, ZONE_MINOR_M) : undefined;
    console.log(`${g.n} nodos, ${g.e} aristas; cerca de barrios ${(performance.now() - t0).toFixed(0)} ms`);
    for (const [name, opts] of ([
      ['todas', {}],
      ['jerarquía', { hierarchy: {} }],
      ...(pen ? [['todas esquivando', { penalty: pen }], ['jerarquía esquivando', { penalty: pen, hierarchy: { near } }]] : []),
    ] as [string, RouteOptions][]).flatMap((x) => [x, x, x])) {
      t0 = performance.now();
      const r = findRoute(g, s, t, opts)!;
      console.log(`${name}: ${(performance.now() - t0).toFixed(0)} ms, ${r.settled} estados, ${(r.seconds / 60).toFixed(0)} min, ${(r.meters / 1000).toFixed(1)} km, ${r.cams.length} radares, ${r.lights.length} semáforos`);
    }
  }, 600_000);
});
