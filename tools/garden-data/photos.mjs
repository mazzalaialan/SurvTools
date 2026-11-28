/**
 * Fotos de los cultivos de Huerta: copia los recortes (720x480 webp) a app/public/garden/ y escribe
 * app/src/modules/garden/crop-photos.json con el archivo y el crédito (autor, licencia y página) de cada uno.
 * Datos de trabajo en ~/vikarg-fishing-work/huerta/ (imagenes.json y listas/<id>.webp), de Wikimedia Commons o iNaturalist
 * con licencia CC0, CC BY o CC BY-SA.
 *
 * Uso: node tools/garden-data/photos.mjs ~/vikarg-fishing-work/huerta
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const dir = process.argv[2];
if (!dir || !existsSync(join(dir, 'imagenes.json'))) {
  console.error('Uso: node tools/garden-data/photos.mjs <carpeta de huerta>');
  process.exit(1);
}
const credits = JSON.parse(readFileSync(join(dir, 'imagenes.json'), 'utf8'));
const out = here('../../app/public/garden/');
mkdirSync(out, { recursive: true });
const photos = {};
for (const [id, c] of Object.entries(credits)) {
  const src = join(dir, 'listas', `${id}.webp`);
  if (!existsSync(src) || !c) continue;
  copyFileSync(src, join(out, `${id}.webp`));
  // El autor viene del campo «Artista» de Commons: a veces trae restos de enlaces o texto largo; se limpia para mostrarlo.
  const author = String(c.credit ?? c.autor ?? '')
    .replace(/https?:\/\/\S+/g, '')
    // Nunca un mail personal (regla del proyecto) ni pedidos del autor: se corta ahí.
    .replace(/\s*(I.d |I would|appreciate|please|mail me|e-?mail)[\s\S]*$/i, '')
    .replace(/\S+@\S+/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\(\s*$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;:–-]+$/, '')
    .trim()
    .slice(0, 80) || 'Wikimedia Commons';
  photos[id] = { image: `${id}.webp`, author, license: c.license ?? c.licencia, url: c.url };
}
const file = here('../../app/src/modules/garden/crop-photos.json');
writeFileSync(file, JSON.stringify(photos));
console.log(`${Object.keys(photos).length} fotos de cultivos → ${file}`);
