import { beforeEach, describe, expect, it } from 'vitest';
import { db, setTestDb } from '@/core/db/db';
import { DEFAULT_SERVER_URL, OLD_SERVER_URL, useSettings } from './settings';

const loadWith = async (serverUrl: string) => {
  await db.settings.put({ key: 'app', value: { serverUrl, serverDefaulted: true } });
  await useSettings.getState().load();
  return useSettings.getState().settings.serverUrl;
};

describe('nombre nuevo del servidor', () => {
  beforeEach(() => void setTestDb(`test-${crypto.randomUUID()}`));

  it('la app guardada con el nombre viejo pasa al nuevo; otro servidor o ninguno quedan igual', async () => {
    expect(DEFAULT_SERVER_URL).toBe('https://survtools.ddns.net');
    expect(await loadWith(OLD_SERVER_URL)).toBe(DEFAULT_SERVER_URL);
    expect(await loadWith(`${OLD_SERVER_URL}/`)).toBe(DEFAULT_SERVER_URL);
    expect(await loadWith('https://mi-servidor.example.com')).toBe('https://mi-servidor.example.com');
    expect(await loadWith('')).toBe('');
  });
});

describe('nombre nuevo del servidor en la cuenta de avisos', () => {
  beforeEach(() => void setTestDb(`test-${crypto.randomUUID()}`));

  it('la cuenta del servidor de siempre sigue siendo la misma (no se da de alta otra vez)', async () => {
    const { readNotificationState, updateNotificationState } = await import('@/core/notifications/state');
    await updateNotificationState({ push: { serverUrl: OLD_SERVER_URL, deviceId: 'd1', token: 't' } });
    expect((await readNotificationState()).push).toEqual({ serverUrl: DEFAULT_SERVER_URL, deviceId: 'd1', token: 't' });
    await updateNotificationState({ push: { serverUrl: 'https://otro.example.com', deviceId: 'd2', token: 't' } });
    expect((await readNotificationState()).push?.serverUrl).toBe('https://otro.example.com');
  });
});
