import { LINK, ONEWAY, ROUNDABOUT, segLen } from './graph';

/** Armado de grafos chicos para las pruebas (el mismo formato que tools/route-graph/build.mjs). */

export interface TEdge {
  a: number;
  b: number;
  speed: number;
  oneway?: boolean;
  mid?: [number, number][];
  /** Clase (0 autopista); 6 (residencial) si falta. */
  cls?: number;
  /** Solo en la versión 2. */
  name?: string;
  max?: number;
  round?: boolean;
  link?: boolean;
}

/** Con `v2`, arma la versión 2 (nombres, máximas y radares [lat, lon, máxima]). */
export interface V2 {
  cams: [number, number, number][];
  /** Carriles y cartel: [estado (2e o 2e+1), turn:lanes, destination:lanes, cartel]. */
  lanes?: [number, string, string, string][];
  /** Semáforos [lat, lon]. */
  lights?: [number, number][];
}

/** Arma el binario como tools/route-graph/build.mjs (formato VKRG v1). */
export function encode(nodes: [number, number][], edges: TEdge[], turns: { from: number; via: number; to: number; kind: number }[] = [], v2?: V2): ArrayBuffer {
  const N = nodes.length, E = edges.length, R = turns.length;
  const mids = edges.flatMap((e) => e.mid ?? []);
  const S = mids.length;
  const names = [...new Set(edges.map((e) => e.name).filter((x): x is string => !!x))];
  const extra = [...(v2?.lanes ?? []).map(([d, t, de, s]) => `\x01${d}\t${t}\t${de}\t${s}`), ...(v2?.lights ?? []).map(([la, lo]) => `\x02${Math.round(la * 1e6)}\t${Math.round(lo * 1e6)}`)];
  const text = new TextEncoder().encode([...names, ...extra].join('\n'));
  const C = v2?.cams.length ?? 0;
  const bytes = v2
    ? 36 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R + E + 2 * C) + 3 * E + R + C + text.length
    : 24 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R) + 2 * E + R;
  const buf = new ArrayBuffer(bytes);
  new Uint8Array(buf, 0, 4).set([...'VKRG'].map((c) => c.charCodeAt(0)));
  if (v2) new Uint32Array(buf, 4, 8).set([2, N, E, S, R, names.length + extra.length, C, text.length]);
  else new Uint32Array(buf, 4, 5).set([1, N, E, S, R]);
  let off = v2 ? 36 : 24;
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
  if (v2) {
    put(Uint32Array, edges.map((e) => (e.name ? names.indexOf(e.name) : 0xffffffff)));
    put(Int32Array, v2.cams.map((c) => deg(c[0])));
    put(Int32Array, v2.cams.map((c) => deg(c[1])));
  }
  put(Uint8Array, edges.map((e) => e.speed));
  put(Uint8Array, edges.map((e) => (e.oneway ? ONEWAY : 0) | (e.round ? ROUNDABOUT : 0) | (e.link ? LINK : 0) | (e.cls ?? 6)));
  if (v2) put(Uint8Array, edges.map((e) => e.max ?? 0));
  put(Uint8Array, turns.map((t) => t.kind));
  if (v2) {
    put(Uint8Array, v2.cams.map((c) => c[2]));
    new Uint8Array(buf, off, text.length).set(text);
  }
  return buf;
}
