/** Valores de `military=*` que cuentan como instalación o zona de operaciones (RAAC 100.17 g). Los demás (checkpoint, bunker, trench…) no. */
const MILITARY = new Set(['base', 'barracks', 'airfield', 'naval_base', 'office', 'ammunition', 'school', 'academy', 'training_area', 'range', 'danger_area', 'garrison', 'yes']);

/**
 * Etiquetas de OSM → { k: 'mil' | 'prison', t: tipo } o null. Afuera lo abandonado o en desuso y lo histórico (un búnker viejo, un
 * cuartel convertido en museo).
 */
export function militaryKind(tags) {
  if (tags.disused === 'yes' || tags.abandoned === 'yes' || tags.historic || Object.keys(tags).some((k) => /^(disused|abandoned|was|demolished|razed):/.test(k))) return null;
  if (tags.amenity === 'prison') return { k: 'prison', t: 'prison' };
  if (tags.military && MILITARY.has(tags.military)) return { k: 'mil', t: tags.military === 'yes' ? 'military' : tags.military };
  if (tags.landuse === 'military' && (!tags.military || MILITARY.has(tags.military))) return { k: 'mil', t: 'military' };
  return null;
}
