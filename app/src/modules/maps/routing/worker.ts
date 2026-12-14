import { mergeRouteGraphs, parseRouteGraph, snapToGraph, type RouteGraph } from './graph';
import { findRoutes } from './search';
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

/** La red vial del país (routes-AR-RED.bin) une las zonas: de ella entra solo lo que queda fuera de las zonas detalladas. */
const isBase = (file: string) => /-RED\.bin$/.test(file);

function current() {
  if (!joined && graphs.size) {
    const parts = [...graphs].map(([file, g]) => ({ g, base: isBase(file) }));
    joined = { g: parts.length === 1 ? parts[0]!.g : mergeRouteGraphs(parts), pen: new Map() };
  }
  return joined;
}

/** Radios con que se vuelve a buscar la calle del destino si no hay ninguna a 1 km. */
const DEST_SNAP_M = [5_000, 20_000];

self.onmessage = ({ data: m }: MessageEvent<WorkerIn>) => {
  // Un binario roto no se carga: esa zona queda como si no estuviera.
  if (m.type === 'load') {
    try {
      graphs.set(m.file, parseRouteGraph(m.buf));
    } catch {
      graphs.delete(m.file);
    }
    joined = null;
  } else if (m.type === 'drop') (graphs.delete(m.file), (joined = null));
  else if (m.type === 'zones') {
    rings = m.rings;
    joined?.pen.clear();
  } else {
    const out: WorkerOut = { id: m.id, routes: [], error: graphs.size ? 'outside' : 'noPack' };
    const z = current();
    // El destino puede estar lejos de las calles (el comienzo de una caminata): se va hasta la calle más cercana, buscando cada vez más lejos.
    const s = z && snapToGraph(z.g, m.from.lat, m.from.lon);
    let t = z && snapToGraph(z.g, m.to.lat, m.to.lon);
    for (const far of DEST_SNAP_M) if (z && !t) t = snapToGraph(z.g, m.to.lat, m.to.lon, far);
    if (z && s && t) {
      let pen = m.margin ? z.pen.get(m.margin) : undefined;
      if (m.margin && !pen) z.pen.set(m.margin, (pen = zonePenalty(z.g, rings, m.margin)));
      out.routes = findRoutes(z.g, s, t, { penalty: pen });
      out.error = out.routes.length ? null : 'noRoute';
    }
    self.postMessage(out);
  }
};
