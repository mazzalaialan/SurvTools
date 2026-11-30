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

describe('lista de fotos de los paquetes (src/core/storage/pack-photos.json)', () => {
  it('coincide con las fotos de public/ (si falla: `npm run data-sizes`)', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const list = (await import('./pack-photos.json')).default as unknown as Record<string, Record<string, [string, number]>>;
    for (const dir of ['plants', 'fungi', 'fauna', 'fish']) {
      const pub = new URL(`../../../public/${dir}/`, import.meta.url);
      const real = readdirSync(pub).filter((f) => statSync(new URL(f, pub)).isFile());
      expect(Object.keys(list[dir] ?? {}).sort(), dir).toEqual(real.sort());
      for (const f of real) expect(list[dir]![f]![1], `${dir}/${f}`).toBe(statSync(new URL(f, pub)).size);
    }
  });
});
