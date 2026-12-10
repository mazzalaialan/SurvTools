import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { WrongSecretError } from '@/core/crypto/crypto';
import { db, setTestDb } from '@/core/db/db';
import { blobStore, repos } from '@/core/db/repository';
import { newEntity } from '@/core/model/entity';
import type { Attachment, MedicalProfile, Waypoint } from '@/core/model/types';
import { emptyProfile } from '@/modules/firstAid/medicalStore';
import { readNotificationState, updateNotificationState } from '@/core/notifications/state';
import { isUnlocked } from '@/core/security/session';
import { initializeOpenVault, initializeVault, isOpenVault, isVaultInitialized, lockVault, setTestIterations } from '@/core/security/vault';
import { BackupError, exportBackup, exportBackupStream, mergeAction, mergeBackup, readBackup, restoreBackup } from './backup';

setTestIterations(1_000);

const waypoint = (name: string) => newEntity<Waypoint>({ name, lat: -41, lon: -71, alt: null, icon: 'cabin', notes: '', rainAlerts: false });

async function freshDb() {
  lockVault();
  setTestDb(`test-${crypto.randomUUID()}`);
}

describe('backup', () => {
  beforeEach(freshDb);

  it('exporta y restaura en otro dispositivo con la contraseña', async () => {
    await initializeVault('contraseña-origen');
    const wp = waypoint('Refugio');
    await repos.waypoints.put(wp);
    const gone = waypoint('Viejo');
    await repos.waypoints.put(gone);
    await repos.waypoints.remove(gone.id);
    await blobStore.put('foto', new Uint8Array([9, 8, 7]));
    await db.settings.put({ key: 'app', value: { language: 'en', theme: 'red' } });
    const file = await exportBackup('1.2.3');

    // "Otro dispositivo": base vacía, sin bóveda.
    await freshDb();
    expect(await isVaultInitialized()).toBe(false);
    await restoreBackup(readBackup(file), 'contraseña-origen', 'password');

    expect(isUnlocked()).toBe(true);
    expect(await repos.waypoints.loadAll()).toEqual([wp]);
    expect((await repos.waypoints.loadAll({ includeDeleted: true })).length).toBe(2);
    expect(await blobStore.get('foto')).toEqual(new Uint8Array([9, 8, 7]));
    expect((await db.settings.get('app'))?.value).toEqual({ language: 'en', theme: 'red', notificationsEnabled: false });
  });

  it('el archivo no contiene datos en claro', async () => {
    await initializeVault('contraseña-origen');
    await repos.waypoints.put(waypoint('Escondite secreto'));
    const entries = unzipSync(await exportBackup('1.0.0'));
    const text = Object.values(entries).map((e) => strFromU8(e, true)).join('');
    expect(text).not.toContain('Escondite');
  });

  it('reemplaza los datos existentes', async () => {
    await initializeVault('contraseña-origen');
    await repos.waypoints.put(waypoint('Del backup'));
    const file = await exportBackup('1.0.0');

    await freshDb();
    await initializeVault('otra-contraseña');
    await repos.waypoints.put(waypoint('Se pierde'));
    await restoreBackup(readBackup(file), 'contraseña-origen', 'password');
    expect((await repos.waypoints.loadAll()).map((w) => w.name)).toEqual(['Del backup']);
  });

  it('reemplazar conserva la cuenta de avisos de este dispositivo, para mandarle al servidor los waypoints del backup', async () => {
    await initializeVault('contraseña-origen');
    await repos.waypoints.put({ ...waypoint('Cabaña'), rainAlerts: true });
    await db.settings.put({ key: 'app', value: { language: 'es', notificationsEnabled: false } });
    const file = await exportBackup('1.0.0');

    await freshDb();
    await initializeVault('otra-contraseña');
    const push = { serverUrl: 'https://servidor.test', deviceId: 'd1', token: 't1' };
    await updateNotificationState({ push });
    await db.settings.put({ key: 'app', value: { language: 'es', notificationsEnabled: true } });
    await restoreBackup(readBackup(file), 'contraseña-origen', 'password');

    expect((await readNotificationState()).push).toEqual(push);
    expect(((await db.settings.get('app'))?.value as { notificationsEnabled: boolean }).notificationsEnabled).toBe(true);
    expect((await repos.waypoints.loadAll()).map((w) => w.rainAlerts)).toEqual([true]);
  });

  it('rechaza una contraseña incorrecta sin tocar los datos', async () => {
    await initializeVault('contraseña-origen');
    const file = await exportBackup('1.0.0');

    await freshDb();
    await initializeVault('actual-123');
    const wp = waypoint('Intacto');
    await repos.waypoints.put(wp);
    await expect(restoreBackup(readBackup(file), 'mal-escrita', 'password')).rejects.toBeInstanceOf(WrongSecretError);
    expect(await repos.waypoints.loadAll()).toEqual([wp]);
  });

  it('restaura con la clave de recuperación', async () => {
    const recovery = await initializeVault('contraseña-origen');
    await repos.waypoints.put(waypoint('Refugio'));
    const file = await exportBackup('1.0.0');

    await freshDb();
    await restoreBackup(readBackup(file), recovery.toLowerCase(), 'recovery');
    expect((await repos.waypoints.loadAll()).length).toBe(1);
  });

  it('rechaza archivos inválidos y de versiones más nuevas', async () => {
    expect(() => readBackup(new Uint8Array([1, 2, 3]))).toThrow(BackupError);
    await initializeVault('contraseña-origen');
    const entries = unzipSync(await exportBackup('1.0.0'));
    const manifest = JSON.parse(strFromU8(entries['manifest.json']!));
    entries['manifest.json'] = strToU8(JSON.stringify({ ...manifest, formatVersion: 99 }));
    expect(() => readBackup(zipSync(entries))).toThrow('newer-version');
  });
});

describe('backup de una bóveda sin contraseña', () => {
  beforeEach(freshDb);

  it('pide una contraseña para el backup, sin clave de recuperación, y al restaurar queda sin contraseña', async () => {
    await initializeOpenVault();
    await repos.waypoints.put(waypoint('Refugio'));
    await expect(exportBackup('1.0.0')).rejects.toMatchObject({ code: 'needs-password' });
    const file = await exportBackup('1.0.0', 'clave-del-backup');
    const parsed = readBackup(file);
    expect(parsed.header.recovery).toBeUndefined();
    expect(parsed.header.open).toBe(true);

    await freshDb();
    await expect(restoreBackup(parsed, 'otra-clave', 'password')).rejects.toBeInstanceOf(WrongSecretError);
    await expect(restoreBackup(parsed, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'recovery')).rejects.toBeInstanceOf(WrongSecretError);
    await restoreBackup(parsed, 'clave-del-backup', 'password');
    expect(await isOpenVault()).toBe(true);
    expect((await repos.waypoints.loadAll()).map((w) => w.name)).toEqual(['Refugio']);
  });
});

describe('exportBackupStream (de a pedazos)', () => {
  beforeEach(freshDb);

  it('arma el mismo backup que exportBackup: se lee igual y se restaura con la contraseña', async () => {
    await initializeVault('contraseña-origen');
    await repos.waypoints.put(waypoint('Refugio'));
    await repos.waypoints.put(waypoint('Laguna'));
    // Adjuntos de varios tamaños, uno de más de un bloque de escritura.
    const big = new Uint8Array(1_700_000);
    for (let i = 0; i < big.length; i += 65536) crypto.getRandomValues(big.subarray(i, i + 65536));
    await blobStore.put('foto-grande', big);
    await blobStore.put('foto-chica', new Uint8Array([1, 2, 3]));
    await db.settings.put({ key: 'app', value: { language: 'en' } });

    const whole = readBackup(await exportBackup('1.2.3'));
    const chunks: Uint8Array[] = [];
    const size = await exportBackupStream('1.2.3', undefined, async (c) => void chunks.push(c));
    const out = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    expect(off).toBe(size);
    expect(chunks.length).toBeGreaterThan(1);
    const streamed = readBackup(out);

    expect(streamed.manifest.counts).toEqual(whole.manifest.counts);
    expect(streamed.manifest.vault).toEqual(whole.manifest.vault);
    expect([...streamed.blobs.keys()].sort()).toEqual([...whole.blobs.keys()].sort());
    for (const [id, sealed] of whole.blobs) {
      expect(new Uint8Array(streamed.blobs.get(id)!.ct)).toEqual(new Uint8Array(sealed.ct));
      expect(streamed.blobs.get(id)!.iv).toEqual(sealed.iv);
    }
    expect(streamed.data).toEqual(whole.data);

    // Y se restaura en otro dispositivo con la contraseña.
    await freshDb();
    await restoreBackup(streamed, 'contraseña-origen', 'password');
    expect(isUnlocked()).toBe(true);
    expect((await repos.waypoints.loadAll()).map((w) => w.name).sort()).toEqual(['Laguna', 'Refugio']);
    expect(await blobStore.get('foto-grande')).toEqual(big);
  }, 30_000);

  it('si falla la escritura, corta y avisa', async () => {
    await initializeVault('contraseña-origen');
    await blobStore.put('foto', new Uint8Array(2 * 1024 * 1024));
    await expect(
      exportBackupStream('1.2.3', undefined, async () => {
        throw new Error('disco lleno');
      }),
    ).rejects.toThrow('disco lleno');
  });
});

describe('sumar un backup a lo que hay (sin reemplazar)', () => {
  beforeEach(freshDb);
  const at = (w: Waypoint, updatedAt: string): Waypoint => ({ ...w, updatedAt });

  it('agrega lo que falta, queda la versión más nueva y no borra nada, aunque el backup sea de otra bóveda', async () => {
    await initializeVault('contraseña-origen');
    const nuevo = waypoint('Solo en el backup');
    const comun = waypoint('Común');
    const borrado = waypoint('Borrado en el backup');
    await repos.waypoints.put(nuevo);
    await repos.waypoints.put(at({ ...comun, name: 'Común, editado en el backup' }, '2026-12-05T00:00:00.000Z'));
    await repos.waypoints.put(at({ ...borrado, deletedAt: '2026-12-05T00:00:00.000Z' }, '2026-12-05T00:00:00.000Z'));
    await blobStore.put('foto-nueva', new Uint8Array([1, 2]));
    await blobStore.put('foto-comun', new Uint8Array([3]));
    await db.settings.put({ key: 'app', value: { language: 'en' } });
    const file = await exportBackup('1.0.0');

    await freshDb();
    await initializeVault('otra-contraseña');
    const propio = waypoint('Solo acá');
    await repos.waypoints.put(propio);
    await repos.waypoints.put(at(comun, '2026-12-01T00:00:00.000Z'));
    await repos.waypoints.put(at(borrado, '2026-12-01T00:00:00.000Z'));
    await blobStore.put('foto-comun', new Uint8Array([4]));
    await db.settings.put({ key: 'app', value: { language: 'es' } });

    const result = await mergeBackup(readBackup(file), 'contraseña-origen', 'password');
    expect(result).toEqual({ added: 1, updated: 1, blobs: 1 });
    expect(isUnlocked()).toBe(true);
    const names = (await repos.waypoints.loadAll()).map((w) => w.name).sort();
    expect(names).toEqual(['Borrado en el backup', 'Común, editado en el backup', 'Solo acá', 'Solo en el backup']);
    expect(await blobStore.get('foto-nueva')).toEqual(new Uint8Array([1, 2]));
    expect(await blobStore.get('foto-comun')).toEqual(new Uint8Array([4]));
    expect((await db.settings.get('app'))?.value).toEqual({ language: 'es' });
  });

  it('con la contraseña equivocada no toca nada', async () => {
    await initializeVault('contraseña-origen');
    await repos.waypoints.put(waypoint('Del backup'));
    const file = await exportBackup('1.0.0');
    await freshDb();
    await initializeVault('otra-contraseña');
    await expect(mergeBackup(readBackup(file), 'mal', 'password')).rejects.toBeInstanceOf(WrongSecretError);
    expect(await repos.waypoints.loadAll()).toEqual([]);
  });

  it('la regla, fila por fila', () => {
    const viejo = { updatedAt: '2026-12-01', deletedAt: null };
    const nuevo = { updatedAt: '2026-12-05', deletedAt: null };
    expect(mergeAction(undefined, nuevo)).toBe('add');
    expect(mergeAction(viejo, nuevo)).toBe('update');
    expect(mergeAction(nuevo, viejo)).toBe('skip');
    expect(mergeAction(nuevo, nuevo)).toBe('skip');
    expect(mergeAction(viejo, { updatedAt: '2026-12-09', deletedAt: '2026-12-09' })).toBe('skip');
    expect(mergeAction(undefined, { updatedAt: '2026-12-09', deletedAt: '2026-12-09' })).toBe('skip');
    // Borrado acá y vivo (más nuevo) en el backup: vuelve.
    expect(mergeAction({ updatedAt: '2026-12-01', deletedAt: '2026-12-01' }, nuevo)).toBe('update');
  });
});

describe('sumar un backup: fichas médicas', () => {
  beforeEach(freshDb);

  it('«Yo» en los dos lados queda una sola, con lo de cada una y la foto del backup', async () => {
    await initializeVault('contraseña-origen');
    const suya: MedicalProfile = { ...emptyProfile(), name: 'Alan', isMe: true, allergies: 'Abejas', updatedAt: '2026-12-01T00:00:00.000Z' };
    await repos.medicalProfiles.put(suya);
    const foto = newEntity<Attachment>({ ownerType: 'medicalProfile', ownerId: suya.id, mime: 'image/jpeg', width: 1, height: 1, order: 0, sizeBytes: 2 });
    await repos.attachments.put(foto);
    await blobStore.put(foto.id, new Uint8Array([5, 6]));
    const file = await exportBackup('1.0.0');

    await freshDb();
    await initializeVault('otra-contraseña');
    const mia: MedicalProfile = { ...emptyProfile(), name: 'Alan', isMe: true, bloodType: 'A+', allergies: 'Penicilina', updatedAt: '2026-12-05T00:00:00.000Z' };
    await repos.medicalProfiles.put(mia);

    const result = await mergeBackup(readBackup(file), 'contraseña-origen', 'password');
    const fichas = await repos.medicalProfiles.loadAll();
    expect(fichas).toHaveLength(1);
    expect(fichas[0]).toMatchObject({ id: mia.id, bloodType: 'A+', allergies: 'Penicilina\nAbejas', isMe: true });
    const fotos = await repos.attachments.loadAll();
    expect(fotos).toHaveLength(1);
    expect(fotos[0]!.ownerId).toBe(mia.id);
    expect(await blobStore.get(foto.id)).toEqual(new Uint8Array([5, 6]));
    expect(result).toMatchObject({ added: 1, updated: 1, blobs: 1 });
  });
});
