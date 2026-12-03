/** Colores por período geológico (paleta de la Comisión Internacional de Estratigrafía, suavizada) para pintar el mapa. */
export const PERIODS: [string, string][] = [
  ['Holoceno', '#f6e8a0'],
  ['Pleistoceno', '#f9f0a8'],
  ['Cuaternario', '#f9f27f'],
  ['Neógeno', '#ffe619'],
  ['Plioceno', '#ffee66'],
  ['Mioceno', '#ffe94d'],
  ['Paleógeno', '#fd9a52'],
  ['Oligoceno', '#fdb46c'],
  ['Eoceno', '#fda75f'],
  ['Paleoceno', '#fdc07a'],
  ['Terciario', '#fdb462'],
  ['Cenozoico', '#fdc07a'],
  ['Mesozoico', '#67c5ca'],
  ['Cretácico', '#7fc64e'],
  ['Jurásico', '#34b2c9'],
  ['Triásico', '#a064a8'],
  ['Pérmico', '#f04028'],
  ['Carbonífero', '#67a599'],
  ['Devónico', '#cb8c37'],
  ['Silúrico', '#b3e1b6'],
  ['Ordovícico', '#009270'],
  ['Cámbrico', '#7fa056'],
  ['Precámbrico', '#f74370'],
  ['Paleozoico', '#99c08d'],
  ['Proterozoico', '#f73563'],
  ['Neoproterozoico', '#fea8a8'],
  ['Mesoproterozoico', '#fdb462'],
  ['Paleoproterozoico', '#f7677e'],
  ['Arqueano', '#f0047f'],
];
const OTHER = '#bdbdbd';
/** Color del período más joven que nombra la edad («Proterozoico superior» → Proterozoico). */
export function periodColor(age: string | null | undefined): string {
  const a = String(age ?? '').toLowerCase();
  if (!a) return OTHER;
  // «Neoproterozoico» antes que «Proterozoico»: el más específico primero.
  const hit = [...PERIODS].sort((x, y) => y[0].length - x[0].length).find(([n]) => a.includes(n.toLowerCase()));
  return hit ? hit[1] : OTHER;
}

/**
 * La leyenda de la capa (pedido pendiente desde el 2026-11-16: hoy era una sola frase): los períodos principales, del más joven al más
 * viejo, con el mismo color que el mapa y su edad en millones de años (Carta Cronoestratigráfica Internacional, ICS 2023). `key` es la
 * clave del texto traducido y `age` lo que se le pasa a periodColor.
 */
export const LEGEND_PERIODS: { key: string; age: string; from: number; to: number }[] = [
  { key: 'quaternary', age: 'Cuaternario', from: 2.6, to: 0 },
  { key: 'neogene', age: 'Neógeno', from: 23, to: 2.6 },
  { key: 'paleogene', age: 'Paleógeno', from: 66, to: 23 },
  { key: 'cretaceous', age: 'Cretácico', from: 145, to: 66 },
  { key: 'jurassic', age: 'Jurásico', from: 201, to: 145 },
  { key: 'triassic', age: 'Triásico', from: 252, to: 201 },
  { key: 'permian', age: 'Pérmico', from: 299, to: 252 },
  { key: 'carboniferous', age: 'Carbonífero', from: 359, to: 299 },
  { key: 'devonian', age: 'Devónico', from: 419, to: 359 },
  { key: 'silurian', age: 'Silúrico', from: 444, to: 419 },
  { key: 'ordovician', age: 'Ordovícico', from: 485, to: 444 },
  { key: 'cambrian', age: 'Cámbrico', from: 539, to: 485 },
  { key: 'neoproterozoic', age: 'Neoproterozoico', from: 1000, to: 539 },
  { key: 'mesoproterozoic', age: 'Mesoproterozoico', from: 1600, to: 1000 },
  { key: 'paleoproterozoic', age: 'Paleoproterozoico', from: 2500, to: 1600 },
  { key: 'archean', age: 'Arqueano', from: 4000, to: 2500 },
];
