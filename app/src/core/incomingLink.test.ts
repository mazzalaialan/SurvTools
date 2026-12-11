import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), getLaunchUrl: vi.fn() } }));
const { isAppLink, startIncomingLinks } = await import('./incomingLink');
const { App } = await import('@capacitor/app');

describe('isAppLink', () => {
  it('acepta el enlace de transferencia de la web pública', () => {
    expect(isAppLink('https://mazzalaialan.github.io/SurvTools/#/transfer?server=https%3A%2F%2Fx.com&code=ABCD2345')).toBe(true);
  });
  it('ignora otros enlaces', () => {
    expect(isAppLink('https://mazzalaialan.github.io/SurvTools/')).toBe(false);
    expect(isAppLink('https://otro.com/SurvTools/#/transfer?server=a&code=b')).toBe(false);
  });
});

describe('enlaces de las notificaciones nativas', () => {
  it('el resumen del día abre Entrenamiento y Salud; otra ruta, no', async () => {
    vi.stubGlobal('window', { location: { hash: '' } });
    vi.mocked(App.getLaunchUrl).mockResolvedValue({ url: 'https://mazzalaialan.github.io/SurvTools/#/training' });
    window.location.hash = '';
    await startIncomingLinks();
    expect(window.location.hash).toBe('#/training');
    // Desde la etapa 3 lleva a la ficha «Hoy».
    vi.mocked(App.getLaunchUrl).mockResolvedValue({ url: 'https://mazzalaialan.github.io/SurvTools/#/training/today' });
    window.location.hash = '';
    await startIncomingLinks();
    expect(window.location.hash).toBe('#/training/today');
    vi.mocked(App.getLaunchUrl).mockResolvedValue({ url: 'https://mazzalaialan.github.io/SurvTools/#/settings' });
    window.location.hash = '';
    await startIncomingLinks();
    expect(window.location.hash).toBe('');
    vi.unstubAllGlobals();
  });

  it('un aviso cifrado del servidor abre su pantalla (PushCipherService.java)', async () => {
    vi.stubGlobal('window', { location: { hash: '' } });
    for (const route of ['#/notifications', '#/weather/navigation?lat=-34.60000&lon=-58.40000', '#/garden/hydro/a1', '#/inventory/alerts', '#/']) {
      vi.mocked(App.getLaunchUrl).mockResolvedValue({ url: `https://mazzalaialan.github.io/SurvTools/${route}` });
      window.location.hash = '';
      await startIncomingLinks();
      expect(window.location.hash).toBe(route);
    }
    vi.mocked(App.getLaunchUrl).mockResolvedValue({ url: 'https://mazzalaialan.github.io/SurvTools/#/weatherx' });
    window.location.hash = '';
    await startIncomingLinks();
    expect(window.location.hash).toBe('');
    vi.unstubAllGlobals();
  });
});
