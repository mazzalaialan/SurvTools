import { beforeEach, describe, expect, it, vi } from 'vitest';

// Lo guardado en el teléfono, en memoria.
const stored = new Map<string, unknown>();
vi.mock('@/modules/emergency/dataFile', () => ({
  hasDataFile: async (f: string) => stored.has(f),
  // Sin fecha: no se recuerda lo leído entre pruebas.
  storedDate: async () => null,
  loadDataFile: async (f: string) => {
    if (!stored.has(f)) throw new Error('no está');
    return stored.get(f);
  },
}));
vi.mock('@/core/settings/settings', () => ({ COUNTRIES: ['AR', 'CL'] }));

describe('qué fotos piden los paquetes guardados', () => {
  beforeEach(async () => {
    stored.clear();
    (await import('./photos')).forgetWantedPhotos();
  });

  it('suma las de todos los países sin repetir; los mariscos de Pesca piden la foto de Fauna', async () => {
    stored.set('fauna-especies.json', { species: [{ id: 'puma', image: 'puma.webp' }, { id: 'guanaco', image: 'guanaco.webp' }, { id: 'pancora', image: 'pancora.webp' }, { id: 'huemul', image: 'huemul.webp' }] });
    stored.set('fauna-AR.json', { version: 2, catalog: 'fauna-especies.json', species: [{ id: 'puma' }, { id: 'guanaco' }] });
    stored.set('fauna-CL.json', { version: 2, catalog: 'fauna-especies.json', species: [{ id: 'puma' }, { id: 'huemul' }] });
    stored.set('fish-especies.json', { species: [{ id: 'trucha', image: { file: 'trucha.webp' } }] });
    stored.set('fish-AR.json', { version: 2, catalog: 'fish-especies.json', species: [{ id: 'trucha' }], shellfish: { catalog: 'fauna-especies.json', species: [{ id: 'pancora' }] } });
    stored.set('plants-especies.json', { species: [{ id: 'ricino', image: 'ricino.webp', images: [{ image: 'ricino-flor.webp' }] }] });
    stored.set('plants-AR.json', { version: 2, catalog: 'plants-especies.json', species: [{ id: 'ricino' }] });
    const { wantedPackPhotos } = await import('./photos');
    const w = await wantedPackPhotos();
    expect([...w!.fauna!].sort()).toEqual(['guanaco.webp', 'huemul.webp', 'pancora.webp', 'puma.webp']);
    expect([...w!.fish!]).toEqual(['trucha.webp']);
    expect([...w!.plants!]).toEqual(['ricino.webp', 'ricino-flor.webp']);
    expect(w!.fungi).toBeUndefined();
  });

  it('un paquete viejo (con las fichas adentro) pide sus fotos, y los mariscos la copia de Pesca', async () => {
    stored.set('fish-AR.json', { version: 1, species: [{ id: 'trucha', image: { file: 'trucha.webp' } }], shellfish: { species: [{ id: 'pancora', image: 'shellfish-pancora.webp' }] } });
    const { wantedPackPhotos } = await import('./photos');
    expect([...(await wantedPackPhotos())!.fish!].sort()).toEqual(['shellfish-pancora.webp', 'trucha.webp']);
  });

  it('si falta el catálogo de un paquete guardado, no se sabe qué fotos hacen falta (null: no se filtra ni se borra nada)', async () => {
    stored.set('fauna-AR.json', { version: 2, catalog: 'fauna-especies.json', species: [{ id: 'puma' }] });
    const { wantedPackPhotos } = await import('./photos');
    expect(await wantedPackPhotos()).toBeNull();
  });
});
