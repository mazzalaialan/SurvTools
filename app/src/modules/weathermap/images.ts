/**
 * Imágenes de las capas (satélite, radar, focos de calor): se descargan una
 * vez por URL y quedan en memoria mientras se usan. Con CORS habilitado se
 * pueden dibujar en el canvas.
 */

/** Alcanza para la animación completa: 13 cuadros de radar (hasta 16 teselas c/u) más satélite y focos. */
const MAX_IMAGES = 300;
const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  const hit = cache.get(url);
  if (hit) {
    // Lo usado recién pasa al final (se descarta lo más viejo).
    cache.delete(url);
    cache.set(url, hit);
    return hit;
  }
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      cache.delete(url);
      reject(new Error(url));
    };
    img.src = url;
  });
  cache.set(url, promise);
  while (cache.size > MAX_IMAGES) cache.delete(cache.keys().next().value!);
  return promise;
}

/** Imagen ya descargada (para dibujar sin esperar), o `null`. */
const ready = new Map<string, HTMLImageElement>();

export function readyImage(url: string): HTMLImageElement | null {
  return ready.get(url) ?? null;
}

/** Las que fallaron: no se esperan para animar. */
const failed = new Set<string>();

/** Ya se sabe cómo terminó (descargada o con error). */
export function imageSettled(url: string): boolean {
  return ready.has(url) || failed.has(url);
}

export async function preload(url: string): Promise<HTMLImageElement | null> {
  try {
    const img = await loadImage(url);
    ready.delete(url);
    ready.set(url, img);
    failed.delete(url);
    while (ready.size > MAX_IMAGES) ready.delete(ready.keys().next().value!);
    return img;
  } catch {
    failed.add(url);
    return null;
  }
}

/**
 * Borde de una máscara de cobertura (RGBA: transparente donde hay radar, opaca donde no): los píxeles cubiertos que tocan uno sin cobertura,
 * con su vecino de afuera (2 px de grosor). El borde de la tesela no cuenta: la cobertura puede seguir en la de al lado.
 */
export function coverageEdge(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const covered = (x: number, y: number) => rgba[(y * w + x) * 4 + 3]! < 128;
  const edge = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!covered(x, y)) continue;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const)
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !covered(nx, ny)) {
          edge[y * w + x] = 1;
          edge[ny * w + nx] = 1;
        }
    }
  return edge;
}

const outlines = new Map<string, Promise<string>>();

/** La cobertura de radar de RainViewer como un contorno de color (imagen PNG en data URL, una vez por tesela y color). */
export function coverageOutline(src: string, color: string): Promise<string> {
  const key = `${color}|${src}`;
  let p = outlines.get(key);
  if (!p) {
    p = loadImage(src).then((img) => {
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const mask = ctx.getImageData(0, 0, cv.width, cv.height);
      const edge = coverageEdge(mask.data, cv.width, cv.height);
      const out = ctx.createImageData(cv.width, cv.height);
      for (let i = 0; i < edge.length; i++) if (edge[i]) out.data[i * 4 + 3] = 255;
      ctx.putImageData(out, 0, 0);
      // El color del tema tal cual (hexadecimal o lo que sea): se pinta solo donde quedó el borde.
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, cv.width, cv.height);
      return cv.toDataURL('image/png');
    });
    p.catch(() => outlines.delete(key));
    outlines.set(key, p);
    while (outlines.size > 64) outlines.delete(outlines.keys().next().value!);
  }
  return p;
}
