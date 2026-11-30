import { describe, expect, it } from 'vitest';
import { packDirOf, photosZip } from './packPhotos';
import { photoDirsOf } from '@/modules/emergency/countryDownload';

describe('fotos de los paquetes', () => {
  it('reconoce las fotos de los paquetes que se bajan aparte y deja pasar las demás', () => {
    const b = import.meta.env.BASE_URL;
    expect(packDirOf(`${b}plants/ortiga.webp`)).toBe('plants');
    expect(packDirOf(`${b}fish/trucha.webp`)).toBe('fish');
    expect(packDirOf(`${b}garden/tomate.webp`)).toBeNull();
    expect(packDirOf(`${b}brand/logo.png`)).toBeNull();
  });

  it('cada paquete lleva sus fotos (los hongos van con las plantas)', () => {
    expect(photosZip('fauna')).toBe('fauna-fotos.zip');
    expect(photoDirsOf(['plants-AR.json', 'fungi-AR.json'])).toEqual(['plants', 'fungi']);
    expect(photoDirsOf(['fish-AR.json'])).toEqual(['fish']);
    expect(photoDirsOf(['AR.json', 'parks-AR.json'])).toEqual([]);
  });
});
