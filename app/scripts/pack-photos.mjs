// Fotos de los paquetes que se bajan aparte: un ZIP por carpeta en public/data/<carpeta>-fotos.zip, que la app baja junto con su
// paquete y guarda en el teléfono (src/core/storage/packPhotos.ts). Las fotos dejan de viajar dentro de la app: la APK no las trae
// (scripts/prune-native-data.mjs) y la web no las guarda al instalarse (vite.config.ts, globIgnores). Decisión del dueño, 2026-11-30.
//
// También escribe la lista de fotos de cada carpeta con una huella y el peso de cada una (src/core/storage/pack-photos.json, va en git
// como data-sizes.json): con ella el teléfono sabe qué fotos cambiaron y baja solo esas, de a una (la primera vez, el ZIP entero).
//
// El ZIP no se guarda en git (las fotos ya están en public/<carpeta>): se arma al compilar (`npm run build`) y al calcular los pesos
// (`npm run data-sizes`). Sin comprimir (las fotos ya son WebP) y con fecha fija, así sale siempre igual y su peso no cambia solo.
// Uso: node scripts/pack-photos.mjs
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

export const PACK_PHOTO_DIRS = ['plants', 'fungi', 'fauna', 'fish'];
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const manifestFile = fileURLToPath(new URL('../src/core/storage/pack-photos.json', import.meta.url));
const FIXED = new Date('2026-01-01T00:00:00Z');

/** La lista de fotos de cada carpeta: nombre → [huella, bytes]. */
export function photoManifest() {
  const out = {};
  for (const dir of PACK_PHOTO_DIRS) {
    const src = `${pub}${dir}/`;
    if (!existsSync(src)) continue;
    out[dir] = {};
    for (const name of readdirSync(src).sort()) {
      if (!statSync(src + name).isFile()) continue;
      const bytes = readFileSync(src + name);
      out[dir][name] = [createHash('sha1').update(bytes).digest('hex').slice(0, 12), bytes.length];
    }
  }
  return out;
}

export function packPhotos() {
  const manifest = photoManifest();
  const out = [];
  for (const [dir, list] of Object.entries(manifest)) {
    const files = {};
    for (const name of Object.keys(list)) files[name] = [new Uint8Array(readFileSync(`${pub}${dir}/${name}`)), { level: 0, mtime: FIXED }];
    const zip = zipSync(files);
    writeFileSync(`${pub}data/${dir}-fotos.zip`, zip);
    out.push({ dir, count: Object.keys(files).length, bytes: zip.length });
  }
  writeFileSync(manifestFile, JSON.stringify(manifest) + '\n');
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const r of packPhotos()) console.log(`${r.dir}: ${r.count} fotos, ${(r.bytes / 1048576).toFixed(1)} MB`);
}
