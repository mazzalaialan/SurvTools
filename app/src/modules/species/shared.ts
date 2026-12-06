/**
 * Especies compartidas entre países (docs/investigaciones/cobertura-por-pais.md §4): cada sección (Fauna, Pesca, Plantas, Hongos) tiene un
 * catálogo común (`<sección>-especies.json`: lo que es la especie, una ficha y una foto para todos los países) y un paquete por país
 * (`<sección>-<país>.json`: qué especies hay en el país y lo propio de cada una allí). Los generadores los separan con
 * tools/lib/species-split.mjs; acá se vuelven a unir en la forma de siempre, así las pantallas no cambian.
 */
import { loadDataFile } from '@/modules/emergency/dataFile';
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';

/** Catálogo común de una sección. */
export interface SpeciesCatalog<T> {
  version: number;
  generatedAt: string;
  species: T[];
}

/** Lo que el paquete del país dice de una especie: el `id` y los campos propios del país. */
export type OwnSpecies = { id: string } & Record<string, unknown>;

/** ¿Es un paquete partido (versión 2, con su catálogo aparte) o uno viejo, con las fichas adentro? */
export const isSplitPack = (d: unknown): d is { version: 2; catalog: string } =>
  !!d && typeof d === 'object' && (d as { version?: unknown }).version === 2 && typeof (d as { catalog?: unknown }).catalog === 'string';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Une el catálogo con lo del país: una especie por cada una del paquete del país (en su orden; las que no tienen ficha común se dejan de
 * lado), con la ficha común y lo del país encima. Reglas, iguales a las de tools/lib/species-split.mjs:
 * - `nested`: campos objeto que se unen por clave (primero las comunes, p. ej. la UICN, después las del país);
 * - `append`: campos lista que se suman (los del país, al final; p. ej. las provincias en los campos de una planta).
 */
export function mergeSpecies<T extends { id: string }>(catalog: readonly T[], own: readonly OwnSpecies[], rules: { nested?: string[]; append?: string[] } = {}): T[] {
  const byId = new Map(catalog.map((s) => [s.id, s]));
  return own.flatMap((o) => {
    const common = byId.get(o.id);
    if (!common) return [];
    const merged: Record<string, unknown> = { ...common, ...o };
    const c = common as unknown as Record<string, unknown>;
    for (const k of rules.nested ?? []) if (isObj(c[k]) && isObj(o[k])) merged[k] = { ...c[k], ...o[k] };
    for (const k of rules.append ?? []) if (Array.isArray(c[k]) && Array.isArray(o[k])) merged[k] = [...(c[k] as unknown[]), ...(o[k] as unknown[])];
    return [merged as T];
  });
}

/** Lee un catálogo común (se baja la primera vez y queda guardado, como cualquier archivo de datos). */
export const loadCatalog = <T>(file: string) => loadDataFile<SpeciesCatalog<T>>(file);

/** Foto libre que reemplaza a una de licencia no comercial en una copia paga. */
interface PhotoFallbacks {
  /** Pesca: la foto con su crédito; `commercial` es la libre que se usa en una copia paga. */
  image?: unknown;
  /** Fauna (y los mariscos que comparte con Pesca): `imageCredit.nonCommercial` y la libre en `commercialImage`. */
  imageCredit?: { nonCommercial?: boolean };
  commercialImage?: { image: string; imageCredit: Record<string, unknown> };
}

/**
 * Fotos con licencia no comercial (CC BY-NC, casi todas de iNaturalist): se usan mientras la app sea gratuita y sin publicidad
 * (política de datos de CLAUDE.md). En una copia paga se cambian por la foto libre que había antes, si la hay, o se quitan.
 */
export function commercialPhotos<T>(list: T[], commercial: boolean = COMMERCIAL_BUILD): T[] {
  if (!commercial) return list;
  return list.map((sp) => {
    const s = sp as T & PhotoFallbacks;
    const img = s.image as { nonCommercial?: boolean; commercial?: unknown } | string | undefined;
    if (img && typeof img === 'object' && img.nonCommercial) {
      const { image: _i, ...rest } = s;
      return (img.commercial ? { ...rest, image: img.commercial } : rest) as T;
    }
    if (s.imageCredit?.nonCommercial) {
      const { image: _i, imageCredit: _c, commercialImage, ...rest } = s;
      return (commercialImage ? { ...rest, image: commercialImage.image, imageCredit: commercialImage.imageCredit } : rest) as T;
    }
    return sp;
  });
}
