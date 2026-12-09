import { describe, expect, it } from 'vitest';
import { PHOTO_CACHE } from '@/core/storage/packPhotos';
import { DATA_CACHE } from '@/modules/emergency/dataFile';
import { BOOKS_CACHE } from '@/modules/library/books';
import { cachesToDelete, databasesToDelete, DOWNLOAD_CACHES } from './wipeDevice';

describe('borrar todos mis datos de este teléfono', () => {
  it('las descargas que se conservan son las cachés de verdad', () => {
    for (const name of [DATA_CACHE, BOOKS_CACHE, PHOTO_CACHE]) expect(DOWNLOAD_CACHES).toContain(name);
  });

  it('borra las cachés de la app (los mapas siempre) y deja la del service worker', () => {
    const all = ['workbox-precache-v2-https://x/', 'vikarg-maps', 'vikarg-country', 'vikarg-library-books', 'vikarg-library', 'vikarg-photos'];
    expect(cachesToDelete(all, false)).toEqual(all.slice(1));
    expect(cachesToDelete(all, true)).toEqual(['vikarg-maps']);
  });

  it('borra la base de los datos, las bóvedas guardadas aparte y cualquier otra de la app, sin repetir', () => {
    expect(databasesToDelete(['vikarg-user', 'vikarg-user-old-1', 'otra'], ['vikarg-user-old-1', 'vikarg-user-old-2']).sort()).toEqual(['vikarg-user', 'vikarg-user-old-1', 'vikarg-user-old-2']);
  });
});
