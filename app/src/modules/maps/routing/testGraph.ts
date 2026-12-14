import { ONEWAY, segLen } from './graph';

/** Armado de grafos chicos para las pruebas (el mismo formato que tools/route-graph/build.mjs). */

export interface TEdge {
  a: number;
  b: number;
  speed: number;
  oneway?: boolean;
  mid?: [number, number][];
  /** Clase (0 autopista); 6 (residencial) si falta. */
  cls?: number;
}

/** Arma el binario como tools/route-graph/build.mjs (formato VKRG v1). */
export function encode(nodes: [number, number][], edges: TEdge[], turns: { from: number; via: number; to: number; kind: number }[] = []): ArrayBuffer {
  const N = nodes.length, E = edges.length, R = turns.length;
  const mids = edges.flatMap((e) => e.mid ?? []);
  const S = mids.length;
  const bytes = 24 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R) + 2 * E + R;
  const buf = new ArrayBuffer(bytes);
  new Uint8Array(buf, 0, 4).set([...'VKRG'].map((c) => c.charCodeAt(0)));
  new Uint32Array(buf, 4, 5).set([1, N, E, S, R]);
  let off = 24;
  const put = <T extends Int32Array | Uint32Array | Uint8Array>(C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }, vals: number[]) => {
    new C(buf, off, vals.length).set(vals);
    off += vals.length * C.BYTES_PER_ELEMENT;
  };
  const deg = (x: number) => Math.round(x * 1e6);
  put(Int32Array, nodes.map((n) => deg(n[0])));
  put(Int32Array, nodes.map((n) => deg(n[1])));
  put(Uint32Array, edges.map((e) => e.a));
  put(Uint32Array, edges.map((e) => e.b));
  put(Uint32Array, edges.map((e) => {
    const pts = [nodes[e.a]!, ...(e.mid ?? []), nodes[e.b]!];
    return Math.round(pts.slice(1).reduce((s, p, i) => s + segLen(pts[i]!, p), 0) * 10);
  }));
  let k = 0;
  put(Uint32Array, [...edges.map((e) => ((k += e.mid?.length ?? 0), k - (e.mid?.length ?? 0))), S]);
  put(Int32Array, mids.map((p) => deg(p[0])));
  put(Int32Array, mids.map((p) => deg(p[1])));
  put(Uint32Array, turns.map((t) => t.from));
  put(Uint32Array, turns.map((t) => t.via));
  put(Uint32Array, turns.map((t) => t.to));
  put(Uint8Array, edges.map((e) => e.speed));
  put(Uint8Array, edges.map((e) => (e.oneway ? ONEWAY : 0) | (e.cls ?? 6)));
  put(Uint8Array, turns.map((t) => t.kind));
  return buf;
}
