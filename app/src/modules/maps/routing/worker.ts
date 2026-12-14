import { parseRouteGraph, snapToGraph, type RouteGraph } from './graph';
import { findRoutes } from './search';
import { zonePenalty, type Ring } from './avoid';
import type { WorkerIn, WorkerOut } from './client';

/**
 * Worker de rutas en auto (punto 24, etapa 4): guarda los grafos de las zonas bajadas y calcula ahí, para no trabar la pantalla (leer AMBA
 * tarda ~0,1 s en la PC y la penalidad de los barrios ~0,6 s; en el teléfono, varias veces más).
 */

const graphs = new Map<string, { g: RouteGraph; pen: Map<number, Float32Array> }>();
let rings: Ring[] = [];

self.onmessage = ({ data: m }: MessageEvent<WorkerIn>) => {
  // Un binario roto no se carga: esa zona queda como si no estuviera.
  if (m.type === 'load') {
    try {
      graphs.set(m.file, { g: parseRouteGraph(m.buf), pen: new Map() });
    } catch {
      graphs.delete(m.file);
    }
  }
  else if (m.type === 'drop') graphs.delete(m.file);
  else if (m.type === 'zones') {
    rings = m.rings;
    for (const z of graphs.values()) z.pen.clear();
  } else {
    const out: WorkerOut = { id: m.id, routes: [], error: graphs.size ? 'outside' : 'noPack' };
    // La primera zona que tenga calle cerca de los dos puntos.
    for (const z of graphs.values()) {
      const s = snapToGraph(z.g, m.from.lat, m.from.lon), t = snapToGraph(z.g, m.to.lat, m.to.lon);
      if (!s || !t) continue;
      let pen = m.margin ? z.pen.get(m.margin) : undefined;
      if (m.margin && !pen) z.pen.set(m.margin, (pen = zonePenalty(z.g, rings, m.margin)));
      out.routes = findRoutes(z.g, s, t, { penalty: pen });
      out.error = out.routes.length ? null : 'noRoute';
      break;
    }
    self.postMessage(out);
  }
};
