import { strFromU8, strToU8, unzipSync, zipSync, Zip, ZipPassThrough } from 'fflate';
import { normalizeRecoveryKey, open as openSealed, openJson, seal, sealJson, unwrapDek, wrapDek, WrongSecretError, type Sealed, type WrappedKey } from '@/core/crypto/crypto';
import { ENTITY_TABLES, db, type BlobRow, type EncryptedRow } from '@/core/db/db';
import type { Attachment, EntityTable, MedicalProfile } from '@/core/model/types';
import { NOTIFICATIONS_KEY } from '@/core/notifications/state';
import { getDek, setDek } from '@/core/security/session';
import { VAULT_HEADER_KEY, isOpenHeader, kdfIterations, openHeaderFor, readStoredHeader } from '@/core/security/vault';
import type { Settings } from '@/core/settings/settings';
import { today } from '@/modules/inventory/domain/dates';
import { mergeProfiles } from './mergeProfiles';

/**
 * Backup `.vikarg` (ARQUITECTURA §8.1). Las filas viajan tal como están en la
 * base, ya cifradas con la DEK, junto con el encabezado que la envuelve: el
 * archivo se abre con la contraseña vigente al exportar o con la clave de
 * recuperación. Restaurar reemplaza todo, o suma a lo que hay (`mergeBackup`).
 *
 * Bóveda sin contraseña: el backup igual sale cifrado, con una contraseña que
 * se elige al hacerlo (no hay clave de recuperación). Al restaurarlo, el
 * dispositivo queda otra vez sin contraseña (`vault.open`).
 */

export const BACKUP_FORMAT = 'vikarg-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_EXTENSION = '.vikarg';

// ---------- serialización binaria ----------

export function toB64(bytes: Uint8Array | ArrayBuffer): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

export interface SealedJson {
  iv: string;
  ct: string;
}

export const sealedToJson = (s: Sealed): SealedJson => ({ iv: toB64(s.iv), ct: toB64(s.ct) });
export const sealedFromJson = (s: SealedJson): Sealed => ({ iv: fromB64(s.iv), ct: fromB64(s.ct).buffer });

export interface WrappedJson {
  salt: string;
  iterations: number;
  wrapped: SealedJson;
}

export const wrappedToJson = (w: WrappedKey): WrappedJson => ({ salt: toB64(w.salt), iterations: w.iterations, wrapped: sealedToJson(w.wrapped) });
export const wrappedFromJson = (w: WrappedJson): WrappedKey => ({ salt: fromB64(w.salt), iterations: w.iterations, wrapped: sealedFromJson(w.wrapped) });

// ---------- formato ----------

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  dbVersion: number;
  createdAt: string;
  /** `recovery` falta y `open` es true en los backups de una bóveda sin contraseña. */
  vault: { version: 1; createdAt: string; password: WrappedJson; recovery?: WrappedJson; open?: true };
  /** Ajustes no sensibles (idioma, tema, unidades, URLs). */
  settings: Partial<Settings> | null;
  counts: Partial<Record<EntityTable, number>>;
}

interface RowJson extends SealedJson {
  id: string;
  updatedAt: string;
  deletedAt: string | null;
}

type DataJson = Partial<Record<EntityTable, RowJson[]>>;

// Blob en el ZIP: IV (12 bytes) seguido del texto cifrado.
const IV_LENGTH = 12;

/** Encabezado del backup: la DEK envuelta con la contraseña y, si hay, con la clave de recuperación. */
export interface BackupHeader {
  version: 1;
  createdAt: string;
  password: WrappedKey;
  recovery?: WrappedKey;
  /** Viene de una bóveda sin contraseña: al restaurar queda sin contraseña. */
  open?: true;
}

export interface ParsedBackup {
  manifest: BackupManifest;
  header: BackupHeader;
  data: DataJson;
  blobs: Map<string, Sealed>;
}

export class BackupError extends Error {
  constructor(public readonly code: 'invalid-file' | 'newer-version' | 'no-vault' | 'needs-password') {
    super(code);
    this.name = 'BackupError';
  }
}

// ---------- exportar ----------

/**
 * `backupPassword`: solo con la bóveda sin contraseña (obligatoria en ese caso):
 * con ella se cifra el acceso al backup.
 */
export async function exportBackup(appVersion: string, backupPassword?: string): Promise<Uint8Array<ArrayBuffer>> {
  const { manifest, data } = await backupParts(appVersion, backupPassword);
  const files: Record<string, Uint8Array> = {};
  for (const blob of await db.blobs.toArray()) files[`blobs/${blob.id}`] = blobEntry(blob);
  files['manifest.json'] = manifest;
  files['data.json'] = data;
  // Los datos ya están cifrados (no comprimen): se guardan sin compresión salvo los JSON.
  return zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>;
}

/** Blob en el ZIP: IV (12 bytes) seguido del texto cifrado. */
function blobEntry(blob: { iv: Uint8Array; ct: ArrayBuffer }): Uint8Array {
  const ct = new Uint8Array(blob.ct);
  const bytes = new Uint8Array(IV_LENGTH + ct.length);
  bytes.set(blob.iv, 0);
  bytes.set(ct, IV_LENGTH);
  return bytes;
}

/**
 * Lo mismo que `exportBackup` pero armando el archivo de a pedazos: cada adjunto se lee, se agrega y se entrega a `write` de a uno, así la
 * memoria que hace falta es la de UN adjunto y no tres veces el archivo entero (con 200 MB de fotos el modo en memoria pedía casi 600 MB
 * más, que en un celular modesto cierra la app). El resultado es el mismo `.vikarg` (`readBackup` lo lee igual). Devuelve el tamaño total.
 */
export async function exportBackupStream(
  appVersion: string,
  backupPassword: string | undefined,
  write: (chunk: Uint8Array) => Promise<void>,
): Promise<number> {
  const { manifest, data } = await backupParts(appVersion, backupPassword);
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let total = 0;
  let failure: unknown = null;
  const zip = new Zip((err, chunk) => {
    if (err) failure = err;
    else {
      pending.push(chunk);
      pendingBytes += chunk.length;
    }
  });
  /** Entrega lo acumulado, en bloques de a ~1,5 MB. */
  const flush = async (all = false) => {
    if (failure) throw failure;
    if (!pendingBytes || (!all && pendingBytes < 1_572_864)) return;
    const out = new Uint8Array(pendingBytes);
    let off = 0;
    for (const c of pending) {
      out.set(c, off);
      off += c.length;
    }
    pending = [];
    pendingBytes = 0;
    total += out.length;
    await write(out);
  };
  const add = async (name: string, bytes: Uint8Array) => {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
    await flush();
  };
  for (const id of await db.blobs.toCollection().primaryKeys()) {
    const blob = await db.blobs.get(id);
    if (blob) await add(`blobs/${blob.id}`, blobEntry(blob));
  }
  await add('manifest.json', manifest);
  await add('data.json', data);
  zip.end();
  await flush(true);
  return total;
}

/** Todo el backup menos los adjuntos: el manifiesto (con el encabezado de la bóveda) y las filas de las tablas. */
async function backupParts(appVersion: string, backupPassword?: string): Promise<{ manifest: Uint8Array; data: Uint8Array }> {
  const stored = await readStoredHeader();
  if (!stored) throw new BackupError('no-vault');
  let vault: BackupManifest['vault'];
  if (isOpenHeader(stored)) {
    if (!backupPassword) throw new BackupError('needs-password');
    vault = { version: 1, createdAt: stored.createdAt, password: wrappedToJson(await wrapDek(getDek(), backupPassword, kdfIterations())), open: true };
  } else {
    vault = { version: stored.version, createdAt: stored.createdAt, password: wrappedToJson(stored.password), recovery: wrappedToJson(stored.recovery) };
  }

  const data: DataJson = {};
  const counts: BackupManifest['counts'] = {};
  for (const table of ENTITY_TABLES) {
    // Incluye los borrados lógicos: sin ellos una futura sincronización no sabría qué se eliminó.
    const rows = await db.entityTable(table).toArray();
    data[table] = rows.map((r) => ({ id: r.id, updatedAt: r.updatedAt, deletedAt: r.deletedAt, ...sealedToJson(r) }));
    counts[table] = rows.filter((r) => !r.deletedAt).length;
  }

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion,
    dbVersion: db.verno,
    createdAt: new Date().toISOString(),
    vault,
    settings: ((await db.settings.get('app'))?.value as Partial<Settings> | undefined) ?? null,
    counts,
  };
  return { manifest: strToU8(JSON.stringify(manifest, null, 2)), data: strToU8(JSON.stringify(data)) };
}

const LAST_BACKUP_KEY = 'lastBackupAt';

export async function markBackupDone(): Promise<void> {
  await db.meta.put({ key: LAST_BACKUP_KEY, value: new Date().toISOString() });
}

export async function lastBackupAt(): Promise<string | null> {
  return ((await db.meta.get(LAST_BACKUP_KEY))?.value as string | undefined) ?? null;
}

export function backupFileName(date = new Date()): string {
  return `vikarg-backup-${today(date)}${BACKUP_EXTENSION}`;
}

// ---------- leer ----------

export function readBackup(bytes: Uint8Array): ParsedBackup {
  let entries: Record<string, Uint8Array>;
  let manifest: BackupManifest;
  try {
    entries = unzipSync(bytes);
    manifest = JSON.parse(strFromU8(entries['manifest.json']!)) as BackupManifest;
  } catch {
    throw new BackupError('invalid-file');
  }
  if (manifest.format !== BACKUP_FORMAT || !entries['data.json']) throw new BackupError('invalid-file');
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION || manifest.dbVersion > db.verno) throw new BackupError('newer-version');

  const blobs = new Map<string, Sealed>();
  for (const [path, content] of Object.entries(entries)) {
    if (!path.startsWith('blobs/')) continue;
    blobs.set(path.slice('blobs/'.length), { iv: content.slice(0, IV_LENGTH), ct: content.slice(IV_LENGTH).buffer });
  }

  return {
    manifest,
    header: {
      version: manifest.vault.version,
      createdAt: manifest.vault.createdAt,
      password: wrappedFromJson(manifest.vault.password),
      ...(manifest.vault.recovery && { recovery: wrappedFromJson(manifest.vault.recovery) }),
      ...(manifest.vault.open && { open: true as const }),
    },
    data: JSON.parse(strFromU8(entries['data.json'])) as DataJson,
    blobs,
  };
}

// ---------- restaurar ----------

export type SecretKind = 'password' | 'recovery';

/** Verifica el secreto contra el backup sin tocar la base. Lanza `WrongSecretError`. */
export async function unlockBackup(backup: ParsedBackup, secret: string, kind: SecretKind): Promise<CryptoKey> {
  if (kind === 'password') return unwrapDek(backup.header.password, secret);
  // Backup de una bóveda sin contraseña: no tiene clave de recuperación.
  if (!backup.header.recovery) throw new WrongSecretError();
  return unwrapDek(backup.header.recovery, normalizeRecoveryKey(secret));
}

/**
 * Reemplaza todos los datos por los del backup y deja la bóveda desbloqueada.
 * Se valida el secreto antes de borrar nada.
 */
export async function restoreBackup(backup: ParsedBackup, secret: string, kind: SecretKind): Promise<void> {
  const dek = await unlockBackup(backup, secret, kind);
  setDek(null);

  // Sin contraseña (como estaba al hacer el backup) o con la contraseña y la clave de recuperación del backup.
  // Se arma antes de la transacción: adentro de una transacción de IndexedDB no se puede esperar a WebCrypto.
  const { open, recovery, ...rest } = backup.header;
  const header = open || !recovery ? await openHeaderFor(dek, rest.createdAt) : { ...rest, recovery };

  // La cuenta de avisos en el servidor es de este dispositivo, no de los datos: se conserva. Si se borrara, el servidor seguiría
  // avisando por los lugares viejos y la app ya no podría mandarle los waypoints del backup (ni borrar esa cuenta).
  const notifications = await db.meta.get(NOTIFICATIONS_KEY);
  const localSettings = (await db.settings.get('app'))?.value as Partial<Settings> | undefined;

  const tables = [db.meta, db.blobs, db.alertIndex, ...ENTITY_TABLES.map((t) => db.entityTable(t))];
  await db.transaction('rw', [...tables, db.settings], async () => {
    for (const table of tables) await table.clear();
    await db.meta.put({ key: VAULT_HEADER_KEY, value: header });
    if (notifications) await db.meta.put(notifications);
    for (const table of ENTITY_TABLES) {
      const rows: EncryptedRow[] = (backup.data[table] ?? []).map((r) => ({
        id: r.id,
        updatedAt: r.updatedAt,
        deletedAt: r.deletedAt,
        ...sealedFromJson(r),
      }));
      await db.entityTable(table).bulkPut(rows);
    }
    await db.blobs.bulkPut([...backup.blobs].map(([id, s]) => ({ id, ...s })));
    if (backup.manifest.settings) {
      // Si las notificaciones están prendidas acá, siguen prendidas (van con la cuenta de arriba), diga lo que diga el backup.
      const notificationsEnabled = notifications ? (localSettings?.notificationsEnabled ?? false) : false;
      await db.settings.put({ key: 'app', value: { ...backup.manifest.settings, notificationsEnabled } });
    }
  });

  setDek(dek);
}

// ---------- sumar (restaurar sin reemplazar) ----------

type RowStamp = Pick<RowJson, 'updatedAt' | 'deletedAt'>;

/**
 * Qué hacer con una fila del backup al sumarla a lo que hay (pedido del dueño, 2026-12-09): si no está, se agrega; si está, queda la
 * versión más nueva (por `updatedAt`). Lo que el backup trae borrado no borra nada de acá: sumar nunca saca datos.
 */
export function mergeAction(local: RowStamp | undefined, incoming: RowStamp): 'add' | 'update' | 'skip' {
  if (incoming.deletedAt) return 'skip';
  if (!local) return 'add';
  return incoming.updatedAt > local.updatedAt ? 'update' : 'skip';
}

export interface MergeResult {
  added: number;
  updated: number;
  /** Fotos y otros archivos cifrados que no estaban. */
  blobs: number;
}

/**
 * Suma el backup a los datos de este dispositivo sin borrar nada (ver mergeAction). La bóveda tiene que estar desbloqueada: cada fila se
 * descifra con la clave del backup y se vuelve a cifrar con la de acá (el backup puede venir de otra bóveda). Los ajustes, la contraseña y
 * los archivos que ya están (fotos, mapas bajados, pronóstico guardado) quedan como están. Se valida el secreto antes de tocar nada.
 */
export async function mergeBackup(backup: ParsedBackup, secret: string, kind: SecretKind): Promise<MergeResult> {
  const from = await unlockBackup(backup, secret, kind);
  const to = getDek();
  const reseal = async (s: Sealed): Promise<Sealed> => seal(to, await openSealed(from, s));
  const result: MergeResult = { added: 0, updated: 0, blobs: 0 };
  // Se arma todo antes de escribir: adentro de una transacción de IndexedDB no se puede esperar a WebCrypto.
  const writes: { table: EntityTable; rows: EncryptedRow[] }[] = [];
  const sealRow = async (e: { id: string; updatedAt: string }): Promise<EncryptedRow> => ({ id: e.id, updatedAt: e.updatedAt, deletedAt: null, ...(await sealJson(to, e)) });

  // Fichas médicas: la misma persona en los dos lados queda en una sola, con lo cargado en cada una (mergeProfiles).
  const localProfiles = await Promise.all((await db.medicalProfiles.toArray()).map((r) => openJson<MedicalProfile>(to, r)));
  const incomingProfiles = await Promise.all((backup.data.medicalProfiles ?? []).map((r) => openJson<MedicalProfile>(from, sealedFromJson(r))));
  const profiles = mergeProfiles(localProfiles, incomingProfiles, new Date().toISOString());
  if (profiles.writes.length) writes.push({ table: 'medicalProfiles', rows: await Promise.all(profiles.writes.map(sealRow)) });
  result.added += profiles.added;
  result.updated += profiles.updated;

  // Fotos de las fichas juntadas: pasan a la de acá, salvo que ya tenga foto (entonces no se traen, ni sus bytes).
  const skipped = new Set<string>();
  const remapped = new Map<string, Attachment>();
  if (profiles.idMap.size) {
    const withPhoto = new Set(
      (await Promise.all((await db.attachments.toArray()).filter((r) => !r.deletedAt).map((r) => openJson<Attachment>(to, r))))
        .filter((a) => a.ownerType === 'medicalProfile')
        .map((a) => a.ownerId),
    );
    for (const r of backup.data.attachments ?? []) {
      if (r.deletedAt) continue;
      const a = await openJson<Attachment>(from, sealedFromJson(r));
      const target = a.ownerType === 'medicalProfile' ? profiles.idMap.get(a.ownerId) : undefined;
      if (target === undefined || target === a.ownerId) continue;
      if (withPhoto.has(target)) skipped.add(a.id);
      else {
        remapped.set(a.id, { ...a, ownerId: target });
        withPhoto.add(target);
      }
    }
  }

  for (const table of ENTITY_TABLES) {
    if (table === 'medicalProfiles') continue;
    const incoming = (backup.data[table] ?? []).filter((r) => !skipped.has(r.id));
    if (!incoming.length) continue;
    const local = new Map((await db.entityTable(table).bulkGet(incoming.map((r) => r.id))).filter((r) => r !== undefined).map((r) => [r.id, r]));
    const rows: EncryptedRow[] = [];
    for (const r of incoming) {
      const action = mergeAction(local.get(r.id), r);
      if (action === 'skip') continue;
      const moved = remapped.get(r.id);
      rows.push(moved ? await sealRow(moved) : { id: r.id, updatedAt: r.updatedAt, deletedAt: null, ...(await reseal(sealedFromJson(r))) });
      result[action === 'add' ? 'added' : 'updated']++;
    }
    if (rows.length) writes.push({ table, rows });
  }
  const have = new Set((await db.blobs.bulkGet([...backup.blobs.keys()])).filter((b) => b !== undefined).map((b) => b.id));
  const blobs: BlobRow[] = [];
  for (const [id, s] of backup.blobs) if (!have.has(id) && !skipped.has(id)) blobs.push({ id, ...(await reseal(s)) });
  result.blobs = blobs.length;

  await db.transaction('rw', [db.blobs, ...ENTITY_TABLES.map((t) => db.entityTable(t))], async () => {
    for (const w of writes) await db.entityTable(w.table).bulkPut(w.rows);
    await db.blobs.bulkPut(blobs);
  });
  // Las pantallas se cargan al desbloquear: se vuelven a cargar con lo sumado (y el inventario rehace sus avisos).
  setDek(null);
  setDek(to);
  return result;
}
