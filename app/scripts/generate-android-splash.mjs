// Pantalla de inicio de la app de Android (Capacitor) con el emblema de la marca, a partir del logo original (assets-src/logo.jpg).
// - Android 12 o más: el sistema muestra un color de fondo y un ícono (`splash_icon.png`, ver values/splash.xml y styles.xml).
// - Android 11 o menos: usa las imágenes `splash.png` de cada tamaño (se regeneran con las medidas de las que ya hay).
// Uso: npm run splash:android
import sharp from 'sharp';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';

const SRC = 'assets-src/logo.jpg';
const RES = 'android/app/src/main/res';
const BG = '#121a24';

async function emblem(size) {
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
  return sharp(SRC).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

// Android 12+: lienzo de 288 dp (a 4x = 1152 px); el sistema recorta en un círculo de 192 dp: el emblema ocupa ese círculo.
await sharp({ create: { width: 1152, height: 1152, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: await emblem(768), gravity: 'center' }])
  .png()
  .toFile(`${RES}/drawable/splash_icon.png`);

// Android 11 o menos: fondo de color y el emblema centrado sin escalar (drawable/splash.xml). Antes era una imagen entera por tamaño de
// pantalla, que Android estiraba para llenarla: en pantallas más alargadas (Redmi Note 7, 19,5:9) el emblema se deformaba.
const LOGO_DP = 176;
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, scale] of Object.entries(DENSITIES)) {
  const dir = `${RES}/drawable-${name}`;
  mkdirSync(dir, { recursive: true });
  await sharp(await emblem(Math.round(LOGO_DP * scale))).toFile(`${dir}/splash_logo.png`);
}
// Las imágenes enteras de antes, si quedaron, chocan con drawable/splash.xml (mismo nombre de recurso).
for (const dir of readdirSync(RES)) rmSync(`${RES}/${dir}/splash.png`, { force: true });
console.log(`Pantalla de inicio generada: emblema en ${Object.keys(DENSITIES).length} densidades y el ícono de Android 12`);
