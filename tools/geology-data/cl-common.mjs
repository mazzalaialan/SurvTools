/**
 * Lo que comparten la base de Chile (build-cl.mjs, 1:1.000.000) y las cartas finas (build-cl-sheets.mjs, 1:100.000 y 1:250.000):
 * nombres de edad para colorear (los de periods.mjs) y las tildes que la fuente trae a veces sin poner.
 */
// Tablas de traducción (la fuente viene sin tildes). Se busca en orden de aparición dentro del texto de `epoca`.
export const EDADES = [
  ['holoceno', 'Holoceno'], ['pleistoceno', 'Pleistoceno'], ['cuaternario', 'Cuaternario'], ['plioceno', 'Plioceno'], ['mioceno', 'Mioceno'],
  ['neogeno', 'Neógeno'], ['oligoceno', 'Oligoceno'], ['eoceno', 'Eoceno'], ['paleoceno', 'Paleoceno'], ['paleogeno', 'Paleógeno'],
  ['terciario', 'Terciario'], ['cretacico', 'Cretácico'], ['campaniano', 'Cretácico'], ['maastrichtiano', 'Cretácico'], ['neocomiano', 'Cretácico'],
  ['aptiano', 'Cretácico'], ['barremiano', 'Cretácico'], ['hauteriviano', 'Cretácico'], ['maastrichiano', 'Cretácico'], ['cenomaniano', 'Cretácico'], ['jurasico', 'Jurásico'], ['triasico', 'Triásico'], ['permico', 'Pérmico'],
  ['carbonifero', 'Carbonífero'], ['devonico', 'Devónico'], ['silurico', 'Silúrico'], ['ordovicico', 'Ordovícico'], ['cambrico', 'Cámbrico'],
  ['paleozoico', 'Paleozoico'], ['proterozoico', 'Precámbrico'], ['mesozoico', 'Mesozoico'], ['cenozoico', 'Cenozoico'], ['precambrico', 'Precámbrico'],
];
/** Palabras que la fuente trae sin tilde (o con errores de tipeo) → como se escriben. */
export const TILDES = {
  acidas: 'ácidas', acidos: 'ácidos', antropico: 'antrópico', bahia: 'bahía', basicos: 'básicos', clasticas: 'clásticas', cordon: 'cordón',
  depositos: 'depósitos', eolicas: 'eólicas', eolicos: 'eólicos', evaporiticos: 'evaporíticos', formacion: 'formación', frias: 'frías',
  ibanez: 'Ibáñez', igneo: 'ígneo', inutil: 'inútil', lavicas: 'lávicas', metamorficas: 'metamórficas', metamorfico: 'metamórfico',
  morrenicos: 'morrénicos', ofioliricos: 'ofiolíticos', paralicas: 'parálicas', peninsula: 'península', piroclasticas: 'piroclásticas',
  piroclastico: 'piroclástico', piroclasticos: 'piroclásticos', remocion: 'remoción', rio: 'río', surpatagonico: 'surpatagónico',
  transici: 'transición', turbiditicas: 'turbidíticas', volcanica: 'volcánica', volcanicas: 'volcánicas', volcanico: 'volcánico',
  volcanicos: 'volcánicos', fluvioglacioales: 'fluvioglaciales', mitrauquen: 'Mitrauquén', ramirez: 'Ramírez', traiguen: 'Traiguén',
  plutonico: 'plutónico', transicionales: 'transicionales', subvolcanico: 'subvolcánico',
};
export const tildes = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\p{L}+/gu, (w) => {
      const fix = TILDES[w.toLowerCase()];
      if (!fix) return w;
      return w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
    });
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sinDato = (s) => !s.trim() || /^(s i|sin informacion)$/.test(s.trim());

/** Nombres de edad que aparecen en el texto, en orden. */
export function edades(texto) {
  const t = norm(texto);
  if (sinDato(t)) return [];
  const hits = [];
  for (const [k, v] of EDADES) { const m = new RegExp('\\b' + k + '\\b').exec(t); if (m) hits.push([m.index, v]); }
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
}
