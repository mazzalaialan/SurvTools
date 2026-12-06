import { distanceMeters } from '@/core/geo/geo';
import { normPlace } from '@/modules/emergency/places';
import { matchScore, rankOf, wordsOf, type SearchResult } from './search';
import type { StreetPack } from './streets';

/**
 * Calles y cruces de calles en el buscador del mapa (pendiente 20, etapa a2), solo en las provincias bajadas (maps/streets.ts). Se busca en
 * el formato compacto tal como viene, sin armar un objeto por calle: Buenos Aires trae ~90.000 calles y ~300.000 cruces y con objetos no
 * alcanzaría la memoria del celular. Por pack se normalizan una sola vez los nombres (unos miles) y en cada búsqueda se marcan los que
 * coinciden y se recorren los vectores.
 *
 *   «San Martín»                 calles con ese nombre, las más cercanas al centro del mapa primero
 *   «San Martín, Godoy Cruz»     solo las de esa localidad (o de esa provincia: «Belgrano, Mendoza»)
 *   «San Martín y Belgrano»      cruces; también con «e», «esquina», «esq.» o «&», y con «, localidad» al final
 */

export interface StreetQuery {
  street: string;
  /** La otra calle, si es un cruce. */
  cross?: string;
  /** Localidad o provincia, después de la coma. */
  place?: string;
}

const CROSS_SEP = /\s+(?:y|e|esquina|esq\.?)\s+|\s*&\s*/i;

export function parseStreetQuery(query: string): StreetQuery {
  const comma = query.indexOf(',');
  const main = (comma >= 0 ? query.slice(0, comma) : query).trim();
  const place = comma >= 0 ? query.slice(comma + 1).trim() : '';
  const parts = main.split(CROSS_SEP).map((p) => p.trim());
  const out: StreetQuery = { street: main };
  if (parts.length === 2 && parts[0] && parts[1]) {
    out.street = parts[0];
    out.cross = parts[1];
  }
  if (place) out.place = place;
  return out;
}

interface Prepared {
  norm: string[];
  words: string[][];
  placeNorm: string[];
  placeWords: string[][];
  regionNorm: string;
  regionWords: string[];
}

const prepared = new WeakMap<StreetPack, Prepared>();

function prepare(pack: StreetPack): Prepared {
  let p = prepared.get(pack);
  if (!p) {
    const norm = pack.names.map(normPlace);
    const placeNorm = pack.places.map(normPlace);
    const regionNorm = normPlace(pack.regionName);
    p = { norm, words: norm.map(wordsOf), placeNorm, placeWords: placeNorm.map(wordsOf), regionNorm, regionWords: wordsOf(regionNorm) };
    prepared.set(pack, p);
  }
  return p;
}

/** Índices de los nombres que coinciden con lo buscado y su puntaje. */
function matchNames(norm: string[], words: string[][], query: string): Map<number, number> {
  const q = normPlace(query);
  const out = new Map<number, number>();
  if (q.length < 2) return out;
  const qWords = wordsOf(q);
  for (let i = 0; i < norm.length; i++) {
    const s = matchScore(norm[i]!, words[i]!, q, qWords);
    if (s >= 0) out.set(i, s);
  }
  return out;
}

const E5 = 1e5;

/**
 * Calles y cruces de las provincias guardadas que coinciden con lo buscado, con su puntaje y distancia al centro (sin agrupar: se suman a
 * los demás resultados en search.groupResults). `and` une los dos nombres de un cruce («San Martín y Belgrano»).
 */
export function searchStreets(packs: StreetPack[], query: string, center: { lat: number; lon: number }, and = ' y '): SearchResult[] {
  const q = parseStreetQuery(query);
  if (normPlace(q.street).length < 2) return [];
  const out: SearchResult[] = [];
  for (const pack of packs) {
    const p = prepare(pack);
    // Localidad o provincia después de la coma: si es la provincia, valen todas sus calles; si no, solo las de esa localidad.
    let places: Set<number> | null = null;
    if (q.place) {
      const pq = normPlace(q.place);
      const pw = wordsOf(pq);
      if (pq.length >= 2 && matchScore(p.regionNorm, p.regionWords, pq, pw) < 0) {
        places = new Set();
        for (let i = 0; i < p.placeNorm.length; i++) if (matchScore(p.placeNorm[i]!, p.placeWords[i]!, pq, pw) >= 0) places.add(i);
        if (!places.size) continue;
      }
    }
    const detail = (pi: number) => [pi >= 0 ? pack.places[pi] : '', pack.regionName].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
    const push = (kind: 'street' | 'crossing', name: string, score: number, la: number, lo: number, pi: number) => {
      const lat = la / E5;
      const lon = lo / E5;
      const distance = distanceMeters(center, { lat, lon });
      out.push({ kind, name, lat, lon, detail: detail(pi), score, distance, rank: rankOf(score, distance) });
    };

    if (q.cross) {
      const a = matchNames(p.norm, p.words, q.street);
      const b = matchNames(p.norm, p.words, q.cross);
      if (a.size && b.size) {
        const c = pack.crossings;
        for (let i = 0; i + 4 < c.length; i += 5) {
          const n1 = c[i]!, n2 = c[i + 1]!, pi = c[i + 4]!;
          if (places && !places.has(pi)) continue;
          // En el orden en que se escribió: «Belgrano y San Martín» sale así aunque el archivo lo tenga al revés.
          let first = -1, second = -1, score = -1;
          if (a.has(n1) && b.has(n2)) [first, second, score] = [n1, n2, Math.max(a.get(n1)!, b.get(n2)!)];
          else if (a.has(n2) && b.has(n1)) [first, second, score] = [n2, n1, Math.max(a.get(n2)!, b.get(n1)!)];
          if (score < 0) continue;
          push('crossing', `${pack.names[first]}${and}${pack.names[second]}`, score, c[i + 2]!, c[i + 3]!, pi);
        }
      }
    }
    // La calle sola, también cuando parece un cruce: hay nombres con «y» («Ortiz y Herrera»).
    const names = matchNames(p.norm, p.words, q.cross ? `${q.street} ${q.cross}` : q.street);
    if (!names.size) continue;
    const s = pack.streets;
    for (let i = 0; i + 3 < s.length; i += 4) {
      const score = names.get(s[i]!);
      if (score === undefined) continue;
      const pi = s[i + 3]!;
      if (places && !places.has(pi)) continue;
      push('street', pack.names[s[i]!]!, score, s[i + 1]!, s[i + 2]!, pi);
    }
  }
  return out;
}
