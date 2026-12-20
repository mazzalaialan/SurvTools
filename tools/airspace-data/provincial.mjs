/**
 * Áreas protegidas provinciales con regla propia para drones (outlines.mjs): etiquetas de OSM → clave de la regla o null.
 * rn = Río Negro (ANP provinciales, uso recreativo prohibido); aconcagua = Parque Provincial Aconcagua (con autorización).
 * Las municipales, las de otras provincias y las de la APN (que ya van con la Res. APN 9/2021) no entran.
 */
export function provincialRule(tags) {
  if (/^Provincia de R[ií]o Negro$/.test(tags.operator ?? '')) return 'rn';
  if (tags.name === 'Parque Provincial Aconcagua') return 'aconcagua';
  return null;
}
