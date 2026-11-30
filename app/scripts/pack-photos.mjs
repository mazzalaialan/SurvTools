// Fotos de los paquetes que se bajan aparte: un ZIP por carpeta en public/data/<carpeta>-fotos.zip, que la app baja junto con su
// paquete y guarda en el teléfono (src/core/storage/packPhotos.ts). Las fotos dejan de viajar dentro de la app: la APK no las trae
// (scripts/prune-native-data.mjs) y la web no las guarda al instalarse (vite.config.ts, globIgnores). Decisión del dueño, 2026-11-30.
//
// El ZIP no se guarda en git (las fotos ya están en public/<carpeta>): se arma al compilar (`npm run build`) y al calcular los pesos
// (`npm run data-sizes`). Sin comprimir (las fotos ya son WebP) y con fecha fija, así sale siempre igual y su peso no cambia solo.
// Uso: node scripts/pack-photos.mjs
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

export const PACK_PHOTO_DIRS = ['plants', 'fungi', 'fauna', 'fish'];
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const FIXED = new Date('2026-01-01T00:00:00Z');

export function packPhotos() {
  const out = [];
  for (const dir of PACK_PHOTO_DIRS) {
    const src = `${pub}${dir}/`;
    if (!existsSync(src)) continue;
    const files = {};
    for (const name of readdirSync(src).sort()) {
      if (!statSync(src + name).isFile()) continue;
      files[name] = [new Uint8Array(readFileSync(src + name)), { level: 0, mtime: FIXED }];
    }
    const zip = zipSync(files);
    const file = `${pub}data/${dir}-fotos.zip`;
    writeFileSync(file, zip);
    out.push({ dir, count: Object.keys(files).length, bytes: zip.length });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const r of packPhotos()) console.log(`${r.dir}: ${r.count} fotos, ${(r.bytes / 1048576).toFixed(1)} MB`);
}
