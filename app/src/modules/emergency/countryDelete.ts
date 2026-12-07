import { COUNTRIES, useSettings, type BrSector, type Country } from '@/core/settings/settings';
import { forgetLoadedCountry, prefetchCountry } from './country';
import { deletableFiles, downloadPhotosOf, faunaFiles, fishFiles, isCountryStored, isSharedPackFile, orphanSharedFiles, plantsFiles, removePhotosOf, sectorPackFiles, storedPackFiles } from './countryDownload';
import { forgetLoadedLimits } from '@/modules/regions/limits';
import { forgetWantedPhotos } from '@/modules/species/photos';
import { forgetLoadedParks } from './data';
import { forgetDataFile, loadDataFile, refreshStored } from './dataFile';
import { forgetLoadedFish } from '@/modules/fishing/fishing';
import { forgetLoadedFauna } from '@/modules/fauna/fauna';
import { forgetLoadedPlants } from '@/modules/plants/plants';
import { forgetLoadedFungi } from '@/modules/fungi/fungi';
import { sectorFiles } from './sectors';
import { resetTrails } from '@/modules/maps/trails';
import { resetPopular } from '@/modules/maps/popular';
import { forgetLoadedService, SERVICE_CATEGORIES } from './services';
import { forgetLoadedDuty } from './pharmacyDuty';

/**
 * Borrar del dispositivo los datos sin conexión de un país o de un sector de Brasil, para liberar espacio. Lo que usa otro país bajado (los
 * parques, repetidoras y senderos de Chile y Argentina) no se toca; las ecorregiones, que son de todos, nunca. Lo que ya viene con la app (Argentina) se puede volver a bajar.
 */

/**
 * Los archivos que se borran con el país, para decir cuánto se libera: los propios y los compartidos que ningún otro país bajado usa
 * (`downloaded` dice qué países están bajados; sin él, solo los propios).
 */
export const filesToDelete = (country: Country, downloaded?: (c: Country) => boolean): string[] =>
  country === 'BR' ? useSettings.getState().settings.brSectors.flatMap((id) => [...sectorFiles(id), ...sectorPackFiles(id)]) : [...deletableFiles(country), ...(downloaded ? orphanSharedFiles(country, downloaded) : [])];

async function forget(files: string[]): Promise<void> {
  for (const f of files) await forgetDataFile(f).catch(() => undefined);
  for (const f of files) forgetLoadedService(f);
}

/**
 * Borra un paquete aparte: primero sus archivos propios y después los compartidos (catálogo común, límites) que ya no use ningún otro
 * paquete bajado, de este país o de otro.
 */
async function forgetPack(files: string[]): Promise<void> {
  await forget(files.filter((f) => !isSharedPackFile(f)));
  const used = new Set(await storedPackFiles(COUNTRIES));
  await forget(files.filter((f) => isSharedPackFile(f) && !used.has(f)));
  forgetLoadedLimits();
  forgetWantedPhotos();
}

/** Borra los datos del país. Con Brasil, los de todos los sectores elegidos (y deja la elección vacía). */
export async function deleteCountryPack(country: Country): Promise<void> {
  // Lo compartido con otro país (parques, repetidoras y senderos de Chile y Argentina) se borra si ese otro país no está bajado.
  const stored = new Set<Country>();
  for (const c of COUNTRIES) if (c !== country && c !== 'BR' && (await isCountryStored(c))) stored.add(c);
  const files = filesToDelete(country, (c) => stored.has(c));
  if (country === 'BR') await useSettings.getState().update({ brSectors: [] });
  await forget(files);
  forgetLoadedCountry(country);
  forgetLoadedParks(country);
  if (files.includes('parks-CL.json')) forgetLoadedParks('CL');
  resetTrails();
  resetPopular();
  for (const c of SERVICE_CATEGORIES) forgetLoadedService(`${c}-${country}.json`);
  forgetLoadedDuty(country);
}

/** Baja un sector de Brasil (lo suma a la elección) y deja al día lo que ya había de él. */
export async function downloadSector(id: BrSector): Promise<void> {
  const { brSectors: current, brSectorsDeclined: declined } = useSettings.getState().settings;
  // Bajarlo a mano lo saca de los «no volver a bajar solo».
  await useSettings.getState().update({ brSectors: current.includes(id) ? current : [...current, id], brSectorsDeclined: declined.filter((s) => s !== id) });
  await prefetchCountry('BR');
  await refreshStored([...sectorFiles(id), ...sectorPackFiles(id)], true).catch(() => 0);
}

/** Borra un sector de Brasil y lo saca de la elección. */
export async function deleteSector(id: BrSector): Promise<void> {
  const { brSectors: current, brSectorsDeclined: declined } = useSettings.getState().settings;
  // Si se borra a propósito, la detección por ubicación no lo vuelve a bajar sola.
  await useSettings.getState().update({ brSectors: current.filter((s) => s !== id), brSectorsDeclined: declined.includes(id) ? declined : [...declined, id] });
  await forget([...sectorFiles(id), ...sectorPackFiles(id)]);
  resetTrails();
}

/** Baja (o actualiza) el paquete de pesca del país: es aparte de los datos generales (botón con un pez en Ajustes). */
export async function downloadFishPack(country: Country): Promise<void> {
  // Los archivos del paquete (el del país y los catálogos comunes), a la vez.
  await Promise.all(fishFiles(country).map((f) => loadDataFile(f)));
  await refreshStored(fishFiles(country), true).catch(() => 0);
  forgetWantedPhotos();
  // Si las fotos no bajan ahora, los datos ya quedaron: el paquete sigue «para actualizar» y las fotos se reintentan.
  await downloadPhotosOf(fishFiles(country)).catch(() => 0);
  forgetLoadedFish();
}

/** Borra el paquete de pesca del país. */
export async function deleteFishPack(country: Country): Promise<void> {
  await forgetPack(fishFiles(country));
  await removePhotosOf(fishFiles(country));
  forgetLoadedFish();
}

/** Baja (o actualiza) el paquete de fauna del país: es aparte de los datos generales (botón con una huella en Ajustes). */
export async function downloadFaunaPack(country: Country): Promise<void> {
  // Los archivos del paquete (el del país y los catálogos comunes), a la vez.
  await Promise.all(faunaFiles(country).map((f) => loadDataFile(f)));
  await refreshStored(faunaFiles(country), true).catch(() => 0);
  forgetWantedPhotos();
  // Si las fotos no bajan ahora, los datos ya quedaron: el paquete sigue «para actualizar» y las fotos se reintentan.
  await downloadPhotosOf(faunaFiles(country)).catch(() => 0);
  forgetLoadedFauna();
  forgetLoadedLimits();
}

/** Borra el paquete de fauna del país. */
export async function deleteFaunaPack(country: Country): Promise<void> {
  await forgetPack(faunaFiles(country));
  await removePhotosOf(faunaFiles(country));
  forgetLoadedFauna();
}

/** Baja (o actualiza) el paquete de plantas silvestres del país (botón con una hoja en Ajustes). */
export async function downloadPlantsPack(country: Country): Promise<void> {
  // Los archivos del paquete (el del país y los catálogos comunes), a la vez.
  await Promise.all(plantsFiles(country).map((f) => loadDataFile(f)));
  await refreshStored(plantsFiles(country), true).catch(() => 0);
  forgetWantedPhotos();
  // Si las fotos no bajan ahora, los datos ya quedaron: el paquete sigue «para actualizar» y las fotos se reintentan.
  await downloadPhotosOf(plantsFiles(country)).catch(() => 0);
  forgetLoadedPlants();
  forgetLoadedLimits();
  forgetLoadedFungi();
}

/** Borra el paquete de plantas del país. */
export async function deletePlantsPack(country: Country): Promise<void> {
  await forgetPack(plantsFiles(country));
  await removePhotosOf(plantsFiles(country));
  forgetLoadedPlants();
  forgetLoadedFungi();
}
