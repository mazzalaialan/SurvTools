/**
 * Separa las fichas de especies en «qué es la especie» (catálogo común a todos los países, `<sección>-especies.json`) y «qué pasa con
 * ella en el país» (el paquete del país, `<sección>-<país>.json`). Lo usan los generadores de Fauna, Pesca, Plantas y Hongos; la app los
 * vuelve a unir con `mergeSpecies` (app/src/modules/species/shared.ts), así que lo que se separa acá tiene que volver igual allá.
 * Plan y decisiones: docs/investigaciones/cobertura-por-pais.md §4.
 */

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Parte cada especie de `list` en su ficha común y lo del país.
 * - `country`: campos que van enteros al paquete del país (presencia, nombres locales, amenaza nacional…).
 * - `nested`: campos objeto que se parten por clave: las claves de `common[campo]` quedan en el catálogo y el resto va al país
 *   (p. ej. `estado_conservacion`: la UICN es común, lo nacional es del país).
 * - `fieldKeys`: campos lista de pares [clave, texto] (los `fields` de Plantas): los pares con estas claves van al país, al final.
 * Devuelve `{ catalog, local }`, en el mismo orden; cada elemento de `local` lleva al menos el `id`.
 */
export function splitSpecies(list, { country = [], nested = {}, fieldKeys = {} } = {}) {
  const catalog = [];
  const local = [];
  for (const src of JSON.parse(JSON.stringify(list))) {
    const own = { id: src.id };
    for (const f of country)
      if (f in src) {
        own[f] = src[f];
        delete src[f];
      }
    for (const [f, commonKeys] of Object.entries(nested)) {
      const v = src[f];
      if (!isObj(v)) continue;
      const rest = Object.fromEntries(Object.entries(v).filter(([k]) => !commonKeys.includes(k)));
      if (Object.keys(rest).length) own[f] = rest;
      src[f] = Object.fromEntries(Object.entries(v).filter(([k]) => commonKeys.includes(k)));
    }
    for (const [f, keys] of Object.entries(fieldKeys)) {
      const v = src[f];
      if (!Array.isArray(v)) continue;
      const mine = v.filter(([k]) => keys.includes(k));
      if (mine.length) own[f] = mine;
      src[f] = v.filter(([k]) => !keys.includes(k));
    }
    catalog.push(src);
    local.push(own);
  }
  return { catalog, local };
}

/**
 * Lo propio de cada especie frente a una ficha que ya está en otro catálogo (los mariscos de Pesca usan las fichas de Fauna): solo los
 * campos que la ficha común no tiene o tiene distintos. `nested` como en `splitSpecies`; `ignore`: campos que no se guardan (la foto, que
 * sale de la ficha común). Lanza un error si una especie no tiene ficha común.
 */
export function ownAgainst(list, catalogById, { nested = [], ignore = [] } = {}) {
  return list.map((sp) => {
    const common = catalogById.get(sp.id);
    if (!common) throw new Error(`«${sp.id}» no tiene ficha en el catálogo común`);
    const own = { id: sp.id };
    for (const [k, v] of Object.entries(sp)) {
      if (k === 'id' || ignore.includes(k) || v === undefined || same(common[k], v)) continue;
      if (nested.includes(k) && isObj(v) && isObj(common[k])) {
        const rest = Object.fromEntries(Object.entries(v).filter(([kk, vv]) => !same(common[k][kk], vv)));
        if (Object.keys(rest).length) own[k] = rest;
      } else own[k] = v;
    }
    return own;
  });
}
