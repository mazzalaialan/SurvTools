import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { fromB64, sealedFromJson, sealedToJson, toB64, wrappedFromJson, wrappedToJson, type SealedJson, type WrappedJson } from '@/core/backup/backup';
import { generateDek, open, PBKDF2_ITERATIONS, seal, unwrapDek, wrapDek } from '@/core/crypto/crypto';
import { blobStore, repos } from '@/core/db/repository';
import type { Attachment, Category, EmergencyContact, GardenBed, Id, Item, Location, Lot, MedicalProfile, PersonalDocument, Planting, Route, StockMin, Track, Waypoint } from '@/core/model/types';
import { useGarden } from '@/modules/garden/store';
import { useDocuments } from '@/modules/documents/store';
import { useContacts } from '@/modules/emergency/store';
import { emptyProfile, normalizeProfile, useMedical } from '@/modules/firstAid/medicalStore';
import { useInventory } from '@/modules/inventory/store';
import { useTracks } from '@/modules/tracks/store';
import { useWaypoints } from '@/modules/waypoints/store';
import type { LocalData, MergeResult } from './merge';

/**
 * Paquete para compartir con un familiar (ARQUITECTURA §8.3): las secciones
 * elegidas (fichas, contactos, documentos, inventario, waypoints y rutas, huerta),
 * cifradas con una contraseña elegida para el envío (no la del usuario). Del
 * otro lado se mezclan sin borrar nada (ver merge.ts).
 */

export const SHARE_FORMAT = 'vikarg-share';
/**
 * Versión que se sabe leer (1 y 2). La 2 (desde 0.195, acordada con Medicando) trae remedios con horas exactas, días de la semana
 * o «hasta»: se escribe solo si algún remedio que viaja los usa, así una VikArg vieja pide actualizar en vez de mostrarlo sin horario.
 */
export const SHARE_VERSION = 2;
/** Versión que hay que escribir para este contenido. */
export const shareVersionFor = (payload: Pick<SharePayload, 'profiles'>): 1 | 2 =>
  payload.profiles.some((p) => p.medications.some((m) => m.times?.length || m.days?.length || m.until)) ? 2 : 1;
export const SHARE_EXTENSION = '.vikshare';

/**
 * Secciones que se pueden compartir. Cada módulo con datos del usuario suma la
 * suya (y su regla de mezcla en merge.ts): así la huerta y lo que venga se
 * comparten igual.
 */
export const SHARE_SECTIONS = ['medical', 'contacts', 'documents', 'inventory', 'waypoints', 'garden'] as const;
export type ShareSection = (typeof SHARE_SECTIONS)[number];
export type ShareSelection = Record<ShareSection, boolean>;

export interface InventoryShare {
  categories: Category[];
  locations: Location[];
  items: Item[];
  lots: Lot[];
  stockMins: StockMin[];
}

/** Huerta: canteros y siembras, con los waypoints de los canteros (sin ellos no hay helada ni riego). */
export interface GardenShare {
  beds: GardenBed[];
  plantings: Planting[];
  waypoints: Waypoint[];
}

export interface SharePayload {
  createdAt: string;
  /** Nombre de quien comparte (su ficha "Yo"), para mostrarlo al importar. */
  from: string | null;
  /** Fichas médicas con su foto y sus médicos o veterinarios. */
  profiles: MedicalProfile[];
  contacts: EmergencyContact[];
  documents: PersonalDocument[];
  /** Ausentes si no se compartieron (y en archivos anteriores). */
  inventory?: InventoryShare;
  waypoints?: Waypoint[];
  /** Tracks importados (van con "Waypoints y rutas"). */
  tracks?: Track[];
  routes?: Route[];
  garden?: GardenShare;
  /** Fotos de fichas, documentos, artículos, ubicaciones y waypoints. */
  attachments: Attachment[];
  /** Bytes de cada foto (por id de adjunto), en base64. */
  blobs: Record<string, string>;
}

interface ShareFile {
  format: typeof SHARE_FORMAT;
  version: number;
  key: WrappedJson;
  data: SealedJson;
}

export class ShareError extends Error {
  constructor(public readonly code: 'invalid-file' | 'newer-version' | 'wrong-password' | 'apply-failed') {
    super(code);
    this.name = 'ShareError';
  }
}

/** Arma el contenido a compartir según lo elegido. */
/** `onlyProfiles`: qué fichas van (si se omite, todas). */
export async function collectShare(selection: ShareSelection, onlyProfiles?: ReadonlySet<Id>): Promise<SharePayload> {
  const local = await loadLocalData();
  const chosen = selection.medical ? local.profiles.filter((p) => !onlyProfiles || onlyProfiles.has(p.id)) : [];
  const profileIds = new Set(chosen.map((p) => p.id));
  const byId = new Map(local.profiles.map((p) => [p.id, p]));
  // Un contacto de emergencia que es otra ficha que no va: viaja como texto (nombre y teléfono), para no perderlo.
  // El parentesco no, porque es con quien manda.
  const sharedProfiles = chosen.map((p) =>
    (p.emergencyContacts ?? []).some((c) => c.profileId && !profileIds.has(c.profileId))
      ? {
          ...p,
          emergencyContacts: (p.emergencyContacts ?? []).flatMap((c) => {
            if (!c.profileId || profileIds.has(c.profileId)) return [c];
            const other = byId.get(c.profileId);
            const text = other ? [other.name, other.phone].filter(Boolean).join(' ') : '';
            return text ? [{ profileId: null, text }] : [];
          }),
        }
      : p,
  );
  // Los médicos y la obra social de las fichas viajan siempre con ellas; el resto de los contactos, si se eligieron.
  const doctorIds = new Set(
    sharedProfiles.flatMap((p) => [...(p.doctors ?? []).map((d) => d.contactId), p.insurance?.contactId].filter((id): id is string => !!id)),
  );
  const sharedContacts = local.contacts.filter((c) => selection.contacts || doctorIds.has(c.id));
  const sharedDocuments = (selection.documents ? local.documents : [])
    // Los documentos de una ficha que no se eligió no viajan (son de esa persona).
    .filter((d) => !(selection.medical && onlyProfiles && d.profileId && !profileIds.has(d.profileId)))
    .map((d) => ({
      ...d,
      // Sin las fichas, el documento llega como general.
      profileId: d.profileId && profileIds.has(d.profileId) ? d.profileId : null,
    }));
  const waypoints = selection.waypoints ? local.waypoints : undefined;
  const waypointIds = new Set((waypoints ?? []).map((w) => w.id));
  const inventory: InventoryShare | undefined = selection.inventory
    ? {
        ...local.inventory,
        // Sin los waypoints, las ubicaciones llegan sin su punto en el mapa.
        locations: local.inventory.locations.map((l) => ({ ...l, waypointId: l.waypointId && waypointIds.has(l.waypointId) ? l.waypointId : null })),
      }
    : undefined;

  const bedWaypointIds = new Set(local.garden.beds.map((b) => b.waypointId).filter((id): id is string => !!id));
  const garden: GardenShare | undefined = selection.garden
    ? {
        beds: local.garden.beds,
        plantings: local.garden.plantings.map((p) => ({ ...p, harvests: p.harvests.map((h) => ({ ...h, lotId: null })) })),
        waypoints: local.waypoints.filter((w) => bedWaypointIds.has(w.id)),
      }
    : undefined;

  const owners = new Set<string>([
    ...(garden ? garden.plantings.map((p) => p.id) : []),
    ...profileIds,
    ...sharedDocuments.map((d) => d.id),
    ...(inventory ? [...inventory.items, ...inventory.locations].map((e) => e.id) : []),
    ...waypointIds,
  ]);
  const sharedAttachments = local.attachments.filter((a) => owners.has(a.ownerId));
  const blobs: Record<string, string> = {};
  for (const a of sharedAttachments) {
    const bytes = await blobStore.get(a.id);
    if (bytes) blobs[a.id] = toB64(bytes);
  }
  // Quién manda: su ficha «Yo», aunque no vaya en el archivo.
  const me = local.profiles.find((p) => p.isMe && !p.deletedAt);
  return {
    createdAt: new Date().toISOString(),
    from: me?.name ?? null,
    profiles: sharedProfiles,
    contacts: sharedContacts,
    documents: sharedDocuments,
    inventory,
    waypoints,
    routes: selection.waypoints ? local.routes : undefined,
    tracks: selection.waypoints ? local.tracks : undefined,
    garden,
    attachments: sharedAttachments,
    blobs,
  };
}
/** Cifra el contenido con la contraseña del envío. */
export async function encodeShare(payload: SharePayload, password: string, iterations = PBKDF2_ITERATIONS): Promise<Uint8Array<ArrayBuffer>> {
  const key = await generateDek();
  const file: ShareFile = {
    format: SHARE_FORMAT,
    version: shareVersionFor(payload),
    key: wrappedToJson(await wrapDek(key, password, iterations)),
    data: sealedToJson(await seal(key, gzipSync(strToU8(JSON.stringify(payload))) as Uint8Array<ArrayBuffer>)),
  };
  return strToU8(JSON.stringify(file)) as Uint8Array<ArrayBuffer>;
}

export async function decodeShare(bytes: Uint8Array, password: string): Promise<SharePayload> {
  let file: ShareFile;
  try {
    file = JSON.parse(strFromU8(bytes)) as ShareFile;
  } catch {
    throw new ShareError('invalid-file');
  }
  if (file?.format !== SHARE_FORMAT || !file.key || !file.data) throw new ShareError('invalid-file');
  if (file.version > SHARE_VERSION) throw new ShareError('newer-version');
  let key: CryptoKey;
  try {
    key = await unwrapDek(wrappedFromJson(file.key), password);
  } catch {
    throw new ShareError('wrong-password');
  }
  try {
    const payload = JSON.parse(strFromU8(gunzipSync(await open(key, sealedFromJson(file.data))))) as SharePayload;
    // Lo escribe también Medicando (fichas de personas, con contactos, documentos y fotos que pueden venir vacíos o faltar):
    // las fichas se completan con los valores por defecto, como al leerlas de la base.
    return {
      ...payload,
      profiles: (payload.profiles ?? []).map((p) => normalizeProfile({ ...emptyProfile(), ...p })),
      contacts: payload.contacts ?? [],
      documents: payload.documents ?? [],
      attachments: payload.attachments ?? [],
      blobs: payload.blobs ?? {},
    };
  } catch {
    throw new ShareError('invalid-file');
  }
}

export const blobBytes = (payload: SharePayload, id: string): Uint8Array<ArrayBuffer> | null => (payload.blobs[id] ? fromB64(payload.blobs[id]) : null);

/** Lo que ya hay en este dispositivo, para mezclar. */
export async function loadLocalData(): Promise<LocalData> {
  const [profiles, contacts, documents, attachments, categories, locations, items, lots, stockMins, waypoints, routes, tracks, beds, plantings] = await Promise.all([
    repos.medicalProfiles.loadAll(),
    repos.contacts.loadAll(),
    repos.documents.loadAll(),
    repos.attachments.loadAll(),
    repos.categories.loadAll(),
    repos.locations.loadAll(),
    repos.items.loadAll(),
    repos.lots.loadAll(),
    repos.stockMins.loadAll(),
    repos.waypoints.loadAll(),
    repos.routes.loadAll(),
    repos.tracks.loadAll(),
    repos.gardenBeds.loadAll(),
    repos.plantings.loadAll(),
  ]);
  return { profiles, contacts, documents, attachments, inventory: { categories, locations, items, lots, stockMins }, waypoints, routes, tracks, garden: { beds, plantings } };
}

/**
 * Guarda la mezcla (solo agrega o completa: nunca borra) y recarga las pantallas. Si algo falla a la mitad, deshace lo que ya
 * escribió (vuelve cada registro a como estaba) y avisa con `ShareError('apply-failed')`: no queda nada a medio importar.
 */
export async function applyMerge(result: MergeResult, payload: SharePayload): Promise<void> {
  const w = result.writes;
  const undo: (() => Promise<void>)[] = [];
  const put = async <K extends keyof typeof repos>(table: K, x: Parameters<(typeof repos)[K]['put']>[0]) => {
    const repo = repos[table] as unknown as { get(id: string): Promise<{ id: string } | undefined>; put(e: unknown): Promise<void>; remove(id: string): Promise<void> };
    const before = await repo.get((x as { id: string }).id);
    await repo.put(x);
    undo.push(() => (before ? repo.put(before) : repo.remove((x as { id: string }).id)));
  };
  try {
    // Primero lo referenciado (waypoints, categorías, ubicaciones) y después lo que lo usa.
    for (const x of w.waypoints) await put('waypoints', x);
    for (const x of w.routes) await put('routes', x);
    for (const x of w.tracks) await put('tracks', x);
    for (const x of w.categories) await put('categories', x);
    for (const x of w.locations) await put('locations', x);
    for (const x of w.items) await put('items', x);
    for (const x of w.lots) await put('lots', x);
    for (const x of w.stockMins) await put('stockMins', x);
    for (const x of w.contacts) await put('contacts', x);
    // Las fotos y los estudios antes que las fichas: una ficha a la vista ya tiene todo lo suyo.
    for (const { attachment, from } of w.attachments) {
      const bytes = blobBytes(payload, from);
      if (!bytes) continue;
      await blobStore.put(attachment.id, bytes);
      undo.push(() => blobStore.remove(attachment.id));
      await put('attachments', attachment);
    }
    for (const x of w.documents) await put('documents', x);
    for (const x of w.beds) await put('gardenBeds', x);
    for (const x of w.plantings) await put('plantings', x);
    for (const x of w.profiles) await put('medicalProfiles', x);
  } catch (err) {
    for (const u of undo.reverse()) await u().catch(() => undefined);
    console.error('applyMerge', err);
    throw new ShareError('apply-failed');
  } finally {
    await Promise.all([
      useContacts.getState().load(),
      useMedical.getState().load(),
      useDocuments.getState().load(),
      useInventory.getState().load(),
      useWaypoints.getState().load(),
      useTracks.getState().load(),
      useGarden.getState().load(),
    ]);
  }
}

export function shareFileName(date = new Date()): string {
  return `vikarg-familia-${date.toISOString().slice(0, 10)}${SHARE_EXTENSION}`;
}
