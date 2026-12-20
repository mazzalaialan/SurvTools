/** Valores de `military=*` que cuentan como instalación o zona de operaciones (RAAC 100.17 g). Los demás (checkpoint, bunker, trench…) no. */
const MILITARY = new Set(['base', 'barracks', 'airfield', 'naval_base', 'office', 'ammunition', 'school', 'academy', 'training_area', 'range', 'danger_area', 'garrison', 'yes']);

/** Fuerzas de seguridad federales (Gendarmería, Prefectura, PSA) en `amenity=police`: el resto de la policía (comisarías) no entra. */
const SECURITY = [[/gendarmer[ií]a/i, 'gna'], [/prefectura/i, 'pna'], [/seguridad aeroportuaria|\bPSA\b/, 'psa']];
/** Cárceles cargadas como policía u oficina pública y no como `amenity=prison`. */
const PRISON_NAME = /\b(unidad (penal|penitenciaria|carcelaria)|c[aá]rcel|alcaid[ií]a|complejo penitenciario|penitenciar[ií]a de)\b/i;

/**
 * Etiquetas de OSM → { k: 'mil' | 'prison' | 'sec', t: tipo } o null. Afuera lo abandonado o en desuso y lo histórico (un búnker viejo, un
 * cuartel convertido en museo).
 */
export function militaryKind(tags) {
  if (tags.disused === 'yes' || tags.abandoned === 'yes' || tags.historic || Object.keys(tags).some((k) => /^(disused|abandoned|was|demolished|razed):/.test(k))) return null;
  if (tags.amenity === 'prison') return { k: 'prison', t: 'prison' };
  if (tags.amenity === 'police' || tags.office === 'government') {
    if (PRISON_NAME.test(tags.name ?? '')) return { k: 'prison', t: 'prison' };
    const s = [tags.name, tags.operator, tags.official_name].filter(Boolean).join(' ');
    const sec = tags.amenity === 'police' && SECURITY.find(([re]) => re.test(s));
    if (sec) return { k: 'sec', t: sec[1] };
  }
  if (tags.military && MILITARY.has(tags.military)) return { k: 'mil', t: tags.military === 'yes' ? 'military' : tags.military };
  if (tags.landuse === 'military' && (!tags.military || MILITARY.has(tags.military))) return { k: 'mil', t: 'military' };
  return null;
}
