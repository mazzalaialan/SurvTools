/**
 * Qué fotos de cada carpeta (fauna, fish, plants, fungi) piden los paquetes guardados en el teléfono, de todos los países. Son las que se
 * bajan (core/storage/packPhotos.ts): una especie que está en dos países, o en dos secciones (los mariscos están en Fauna y en Pesca),
 * tiene una sola foto y se baja una vez; al borrar un paquete quedan las que todavía usa otro.
 *
 * Se lee lo guardado (no lo ya unido en memoria, que puede ser de antes de actualizar), sin unir todo: solo ids y nombres de fotos.
 */
import { COUNTRIES } from '@/core/settings/settings';
import type { PackPhotoDir } from '@/core/storage/packPhotos';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { isSplitPack, type SpeciesCatalog } from './shared';

type Photos = Partial<Record<PackPhotoDir, Set<string>>>;
type Entry = { id: string; image?: string | { file?: string }; images?: { image: string }[] };

/** Las fotos de una ficha: la principal (texto, o `{ file }` en Pesca) y las de sus partes (Plantas). */
const photosOf = (sp: Entry): string[] => [typeof sp.image === 'string' ? sp.image : sp.image?.file, ...(sp.images ?? []).map((x) => x.image)].filter((x): x is string => !!x);

/** Una sección: el prefijo de sus paquetes, su carpeta de fotos y, en Pesca, los mariscos (con foto en la carpeta de Fauna). */
const SECTIONS: { prefix: string; dir: PackPhotoDir }[] = [
  { prefix: 'fauna', dir: 'fauna' },
  { prefix: 'fish', dir: 'fish' },
  { prefix: 'plants', dir: 'plants' },
  { prefix: 'fungi', dir: 'fungi' },
];

/** `null` si algún paquete guardado no se pudo leer: entonces no se sabe cuáles hacen falta y no se filtra ni se borra nada. */
export async function wantedPackPhotos(): Promise<Photos | null> {
  const out: Photos = {};
  const add = (dir: PackPhotoDir, names: string[]) => {
    const set = (out[dir] ??= new Set());
    for (const n of names) set.add(n);
  };
  const catalogs = new Map<string, Map<string, Entry> | null>();
  const catalog = async (file: string) => {
    if (!catalogs.has(file)) {
      const c = await loadDataFile<SpeciesCatalog<Entry>>(file).catch(() => null);
      catalogs.set(file, c ? new Map(c.species.map((s) => [s.id, s])) : null);
    }
    return catalogs.get(file)!;
  };
  /** Las fotos de una lista de especies: de su catálogo si el paquete está partido, o de la ficha misma si es viejo. */
  const photos = async (list: Entry[] | undefined, catalogFile: string | null): Promise<string[] | null> => {
    if (!catalogFile) return (list ?? []).flatMap(photosOf);
    const c = await catalog(catalogFile);
    if (!c) return null;
    return (list ?? []).flatMap((s) => (c.get(s.id) ? photosOf(c.get(s.id)!) : []));
  };
  for (const country of COUNTRIES)
    for (const { prefix, dir } of SECTIONS) {
      const file = `${prefix}-${country}.json`;
      if (!(await hasDataFile(file))) continue;
      const d = await loadDataFile<{ species?: Entry[]; catalog?: string; shellfish?: { species?: Entry[]; catalog?: string } }>(file).catch(() => null);
      if (!d) return null;
      const split = isSplitPack(d as unknown);
      const main = await photos(d.species, split ? d.catalog! : null);
      if (!main) return null;
      add(dir, main);
      if (d.shellfish) {
        // Mariscos: en un paquete partido, la foto es la de Fauna; en uno viejo, la copia `shellfish-<id>` de Pesca.
        const sf = await photos(d.shellfish.species, split ? (d.shellfish.catalog ?? null) : null);
        if (!sf) return null;
        add(split ? 'fauna' : 'fish', sf);
      }
    }
  return out;
}
