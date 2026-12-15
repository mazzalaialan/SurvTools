import { mergeRouteGraphs, parseRouteGraph, snapToGraph, type RouteGraph } from './graph';
import { alternativeRoutes, findRoute, spliceRoute, type RouteOptions } from './search';
import { zonePenalty, type Ring } from './avoid';
import type { WorkerIn, WorkerOut } from './client';

/**
 * Worker de rutas en auto (punto 24, etapa 4): guarda los grafos de las zonas bajadas y calcula ahí, para no trabar la pantalla (leer AMBA
 * tarda ~0,1 s en la PC y la penalidad de los barrios ~0,6 s; en el teléfono, varias veces más).
 */

const graphs = new Map<string, RouteGraph>();
/** Todas las zonas bajadas unidas en un grafo (para viajar de una a otra), con la penalidad de los barrios por margen; se rearma al cambiar. */
let joined: { g: RouteGraph; pen: Map<number, Float32Array> } | null = null;
let rings: Ring[] = [];
/** Milisegundos de cada parte del último cálculo, para medir en el teléfono (se ven en la consola). */
let ms: Record<string, number> = {};
const since = (k: string, t0: number) => (ms[k] = (ms[k] ?? 0) + Math.round(performance.now() - t0));

/** La red vial del país (routes-AR-RED.bin) une las zonas: de ella entra solo lo que queda fuera de las zonas detalladas. */
const isBase = (file: string) => /-RED\.bin$/.test(file);

function current() {
  if (!joined && graphs.size) {
    const parts = [...graphs].map(([file, g]) => ({ g, base: isBase(file) }));
    const t0 = performance.now();
    joined = { g: parts.length === 1 ? parts[0]!.g : mergeRouteGraphs(parts), pen: new Map() };
    since('unir', t0);
  }
  return joined;
}

/** Penalidad de los barrios con ese margen (se arma una vez por grafo unido y margen). */
function penaltyFor(z: NonNullable<typeof joined>, margin: number | null) {
  if (!margin) return undefined;
  let pen = z.pen.get(margin);
  if (!pen) {
    const t0 = performance.now();
    z.pen.set(margin, (pen = zonePenalty(z.g, rings, margin)));
    since('barrios', t0);
  }
  return pen;
}

/** El nodo más cercano a un punto, recorriendo todos (unos 10 ms con 350.000 en la PC; solo cuando no hay calle a 20 km). */
function nearestNode(g: RouteGraph, lat: number, lon: number) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < g.n; i++) {
    const dy = g.lat[i]! / 1e6 - lat, dx = (g.lon[i]! / 1e6 - lon) * k;
    const d = dx * dx + dy * dy;
    if (d < bestD) (bestD = d), (best = i);
  }
  return best;
}

/** Radios con que se vuelve a buscar la calle del destino si no hay ninguna a 1 km. */
const DEST_SNAP_M = [5_000, 20_000];
/** El último pedido de ruta: las alternativas de uno anterior dejan de buscarse. */
let latest = 0;

/** Los mensajes se atienden de a uno y en orden (leer una zona espera al almacenamiento). Un error sale como error del worker, como antes. */
let queue = Promise.resolve();
self.onmessage = ({ data: m }: MessageEvent<WorkerIn>) => {
  queue = queue.then(() => handle(m)).catch((e: unknown) => void setTimeout(() => {
    throw e;
  }));
};

async function handle(m: WorkerIn) {
  // Un binario roto o que falta no se carga: esa zona queda como si no estuviera.
  if (m.type === 'load') {
    let t0 = performance.now();
    try {
      const res = await (await caches.open(m.cache)).match(m.url);
      const buf = res ? await res.arrayBuffer() : null;
      since('leer', t0);
      t0 = performance.now();
      if (buf) graphs.set(m.file, parseRouteGraph(buf));
      else graphs.delete(m.file);
      since('abrir', t0);
    } catch {
      graphs.delete(m.file);
    }
    joined = null;
  } else if (m.type === 'drop') (graphs.delete(m.file), (joined = null));
  else if (m.type === 'splice') {
    const z = current();
    const r = z && spliceRoute(z.g, m.a, m.b, [m.tap.lat, m.tap.lon], m.margin ? z.pen.get(m.margin) : undefined);
    self.postMessage({ id: m.id, routes: r && r !== 'shared' ? [r] : [], error: r === 'shared' ? 'shared' : r ? null : 'noRoute' } satisfies WorkerOut);
  } else if (m.type === 'warm') {
    const z = current();
    if (z) {
      const t0 = performance.now();
      void z.g.grid;
      since('grilla', t0);
      penaltyFor(z, m.margin);
    }
  } else if (m.type === 'zones') {
    rings = m.rings;
    joined?.pen.clear();
  } else {
    latest = m.id;
    const out: WorkerOut = { id: m.id, routes: [], error: graphs.size ? 'outside' : 'noPack' };
    const z = current();
    let t0 = performance.now();
    // El destino puede estar lejos de las calles (el comienzo de una caminata): se va hasta la calle más cercana, buscando cada vez más lejos.
    const s = z && snapToGraph(z.g, m.from.lat, m.from.lon);
    let t = z && snapToGraph(z.g, m.to.lat, m.to.lon);
    for (const far of DEST_SNAP_M) if (z && !t) t = snapToGraph(z.g, m.to.lat, m.to.lon, far);
    // Más lejos todavía (otra provincia u otro país sin bajar): hasta el punto más cercano de lo bajado; la pantalla dice cuánto falta.
    if (z && !t) {
      const n = nearestNode(z.g, m.to.lat, m.to.lon);
      t = snapToGraph(z.g, z.g.lat[n]! / 1e6, z.g.lon[n]! / 1e6);
    }
    since('calle', t0);
    if (z && s && t) {
      const pen = penaltyFor(z, m.margin);
      t0 = performance.now();
      // Primero por jerarquía de calles (search.ts, `hierarchy`); si así no llega, con todas.
      let opts: RouteOptions = { penalty: pen, hierarchy: true };
      let best = findRoute(z.g, s, t, opts);
      if (!best) best = findRoute(z.g, s, t, (opts = { penalty: pen }));
      since('buscar', t0);
      out.error = best ? null : 'noRoute';
      if (best && m.alts) {
        // La mejor sale ya; las alternativas, de a una búsqueda con una pausa en el medio, así un pedido nuevo (otro destino) las corta.
        self.postMessage({ ...out, routes: [best], more: true, ms });
        ms = {};
        const alts = alternativeRoutes(z.g, s, t, best, opts);
        const routes = [best];
        const step = () => {
          const t1 = performance.now();
          const next = latest === m.id ? alts.next() : { done: true, value: undefined };
          since('alternativas', t1);
          if (next.value) routes.push(next.value);
          if (!next.done) return void setTimeout(step, 0);
          self.postMessage({ ...out, routes, ms });
          ms = {};
        };
        setTimeout(step, 0);
        return;
      }
      if (best) out.routes = [best];
    }
    out.ms = ms;
    ms = {};
    self.postMessage(out);
  }
}
