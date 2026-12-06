/**
 * Qué fotos de cada carpeta (fauna, fish, plants, fungi) piden los paquetes guardados en el teléfono, de todos los países. Son las que se
 * bajan (core/storage/packPhotos.ts): una especie que está en dos países, o en dos secciones (los mariscos están en Fauna y en Pesca),
 * tiene una sola foto y se baja una vez; al borrar un paquete quedan las que todavía usa otro.
 *
 * Se lee lo guardado (no lo ya unido en memoria, que puede ser de antes de actualizar), sin unir todo: solo ids y nombres de fotos.
 */
import { COUNTRIES } from '@/core/settings/settings';
import type { PackPhotoDir } from '@/core/storage/packPhotos';
import { hasDataFile, loadDataFile, storedDate } from '@/modules/emergency/dataFile';
import { commercialPhotos, isSplitPack, type SpeciesCatalog } from './shared';

type Photos = Partial<Record<PackPhotoDir, Set<string>>>;
type Entry = { id: string; image?: string | { file?: string }; images?: { image: string }[] };

/**
 * Las fotos de una ficha: la principal (texto, o `{ file }` en Pesca) y las de sus partes (Plantas). En una copia paga, la libre en lugar
 * de la de licencia no comercial (`commercialPhotos`).
 */
const photosOf = (entry: Entry): string[] => {
  const sp = commercialPhotos([entry])[0] ?? entry;
  return [typeof sp.image === 'string' ? sp.image : sp.image?.file, ...(sp.images ?? []).map((x) => x.image)].filter((x): x is string => !!x);
};

/** Una sección: el prefijo de sus paquetes, su carpeta de fotos y, en Pesca, los mariscos (con foto en la carpeta de Fauna). */
const SECTIONS: { prefix: string; dir: PackPhotoDir }[] = [
  { prefix: 'fauna', dir: 'fauna' },
  { prefix: 'fish', dir: 'fish' },
  { prefix: 'plants', dir: 'plants' },
  { prefix: 'fungi', dir: 'fungi' },
];

/**
 * El último cálculo: leer todos los paquetes guardados es caro (el de pesca pesa 5 MB) y el estado de cada paquete lo pide seguido. Se
 * olvida al bajar, actualizar o borrar un paquete (`forgetWantedPhotos`).
 */
let memo: Promise<Photos | null> | null = null;
export function forgetWantedPhotos(): void {
  memo = null;
}

/** `null` si algún paquete guardado no se pudo leer: entonces no se sabe cuáles hacen falta y no se filtra ni se borra nada. */
export function wantedPackPhotos(): Promise<Photos | null> {
  if (!memo) {
    memo = computeWanted();
    // Lo que no se pudo saber no se guarda: se vuelve a intentar.
    void memo.then((w) => w === null && (memo = null), () => (memo = null));
  }
  return memo;
}

/**
 * Lo leído de cada archivo (paquete o catálogo), con la fecha de la copia guardada: si la fecha no cambió, no se vuelve a leer (leer la
 * fecha es barato; leer el paquete de pesca entero, no).
 */
const parsed = new Map<string, { date: string; data: unknown }>();
async function readStored<T>(file: string): Promise<T | null> {
  const date = await storedDate(file).catch(() => null);
  const hit = parsed.get(file);
  if (date && hit && hit.date === date) return hit.data as T;
  const data = await loadDataFile<T>(file).catch(() => null);
  if (data && date) parsed.set(file, { date, data: slim(data) });
  return data;
}
/** Solo lo que hace falta para las fotos: los ids y las fotos de cada especie (no se guardan en memoria los tramos de pesca). */
function slim(d: unknown): unknown {
  const x = d as { version?: number; catalog?: string; species?: Entry[]; shellfish?: { catalog?: string; species?: Entry[] } };
  const pick = (l?: Entry[]) => l && commercialPhotos(l).map((s) => ({ id: s.id, image: s.image, images: s.images?.map((i) => ({ image: i.image })) }));
  return { version: x.version, catalog: x.catalog, species: pick(x.species), shellfish: x.shellfish && { catalog: x.shellfish.catalog, species: pick(x.shellfish.species) } };
}

async function computeWanted(): Promise<Photos | null> {
  const out: Photos = {};
  const add = (dir: PackPhotoDir, names: string[]) => {
    const set = (out[dir] ??= new Set());
    for (const n of names) set.add(n);
  };
  const catalogs = new Map<string, Map<string, Entry> | null>();
  const catalog = async (file: string) => {
    if (!catalogs.has(file)) {
      const c = await readStored<SpeciesCatalog<Entry>>(file);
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
      const d = await readStored<{ species?: Entry[]; catalog?: string; shellfish?: { species?: Entry[]; catalog?: string } }>(file);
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
