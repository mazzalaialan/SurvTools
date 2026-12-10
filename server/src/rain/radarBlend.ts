import { distanceKm } from '../places.ts';
import { decodePng, type Rgba } from '../radar/pixels.ts';
import { RADAR_RANGE_KM, RADARS, radarBounds, type RadarStore } from '../radar/sinarame.ts';

/**
 * Lluvia estimada con el radar donde hay cobertura (pedido del dueño, 2026-12-10). El infrarrojo del satélite estima la lluvia por lo fría
 * que está la nube por arriba: no ve la lluvia de nubes bajas (la estratiforme del borde de una tormenta). El radar ve las gotas: dentro
 * del alcance de un radar argentino con un cuadro reciente, donde el radar marca lluvia manda el radar; donde no ve nada, queda lo que
 * marque el satélite (las dos capas se superponen para que no queden huecos entre ellas; pedido del dueño, 2026-12-10).
 *
 * Del radar no se toma el azul ni el celeste (eco débil): ahí cae casi todo el ruido (rayas del sol, clutter, insectos). Verde, amarillo,
 * naranja y rojo sí. Los cuadros son los que ya limpió el servidor (rayas, centro, satélite, ecos fijos).
 */

/** Un cuadro más viejo que esto no cuenta como cobertura (el servicio publica con ~20 minutos de atraso, cada 10). */
export const RADAR_BLEND_MAX_AGE_MS = 40 * 60_000;

/**
 * mm/h para el mapa según el color del radar (escala de reflectividad del SINARAME): 0 = no se pinta. Son valores representativos de cada
 * franja, elegidos para que el mapa use el mismo color que el radar (verde 5, amarillo 10, naranja 20, rojo 40 mm/h); con Marshall-Palmer
 * el verde va de ~0,6 a ~6 mm/h, el amarillo de ~6 a ~24, el naranja ~24 a ~50 y el rojo más.
 */
export function radarRate(r: number, g: number, b: number): number {
  if (r < 100 && b >= g * 0.7) return 0; // azul y celeste: eco débil, se descarta
  if (g > r + 20 && g > b) return 5; // verde
  if (r >= 170 && g >= 170) return 10; // amarillo
  if (r >= 170 && g >= 90) return 20; // naranja
  if (r >= 150) return 40; // rojo, magenta
  return 5;
}

const R = 6_378_137;
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

export interface MapGrid {
  width: number;
  height: number;
  bounds: { west: number; east: number; south: number; north: number };
  /** Latitud del centro de cada fila (de arriba hacia abajo). */
  latOfRow: Float64Array;
}

export interface RadarLayer {
  /** 1 = el píxel está dentro del alcance de un radar con cuadro reciente. */
  covered: Uint8Array;
  /** mm/h que ve el radar en cada píxel cubierto (el mayor si hay varios radares). */
  rate: Float32Array;
  /** Hora del cuadro más nuevo usado, o null si no se usó ninguno. */
  at: number | null;
  /** Radares usados y sus cuadros: cambia cuando llega un cuadro nuevo. */
  key: string;
}

const decoded = new WeakMap<Buffer, Rgba | null>();
function pixelsOf(png: Buffer): Rgba | null {
  if (!decoded.has(png)) {
    let img: Rgba | null = null;
    try {
      img = decodePng(png);
    } catch {
      img = null;
    }
    decoded.set(png, img);
  }
  return decoded.get(png) ?? null;
}

/** Qué radares cuentan ahora y con qué cuadro (el más nuevo de cada uno, si es reciente). */
function usable(store: RadarStore, now: number) {
  const out: { radar: (typeof RADARS)[number]; at: number; img: Rgba; stamp: string }[] = [];
  for (const radar of RADARS) {
    const last = store.radars.get(radar.id)?.frames.at(-1);
    if (!last || now - last.at > RADAR_BLEND_MAX_AGE_MS) continue;
    const img = pixelsOf(last.png);
    if (img) out.push({ radar, at: last.at, img, stamp: `${radar.id}:${last.stamp}.${last.rev ?? 0}` });
  }
  return out;
}

/** Clave de los cuadros que se usarían ahora: si no cambió, no hace falta rearmar la imagen. */
export function radarKey(store: RadarStore, now: number): string {
  const keys: string[] = [];
  for (const radar of RADARS) {
    const last = store.radars.get(radar.id)?.frames.at(-1);
    if (last && now - last.at <= RADAR_BLEND_MAX_AGE_MS) keys.push(`${radar.id}:${last.stamp}.${last.rev ?? 0}`);
  }
  return keys.join('|');
}

/** Para cada píxel del mapa: si hay radar y cuánta lluvia ve. */
export function radarLayer(store: RadarStore, grid: MapGrid, now: number): RadarLayer {
  const { width, height, bounds } = grid;
  const covered = new Uint8Array(width * height);
  const rate = new Float32Array(width * height);
  const used = usable(store, now);
  let at: number | null = null;
  const lonOf = (px: number) => bounds.west + ((px + 0.5) / width) * (bounds.east - bounds.west);
  for (const { radar, at: frameAt, img } of used) {
    at = at === null ? frameAt : Math.max(at, frameAt);
    const rb = radarBounds(radar);
    const yN = mercY(rb.north);
    const yS = mercY(rb.south);
    // Columnas y filas del mapa que caen en el cuadrado del radar.
    const px0 = Math.max(0, Math.floor(((rb.west - bounds.west) / (bounds.east - bounds.west)) * width));
    const px1 = Math.min(width - 1, Math.ceil(((rb.east - bounds.west) / (bounds.east - bounds.west)) * width));
    for (let py = 0; py < height; py++) {
      const lat = grid.latOfRow[py]!;
      if (lat > rb.north || lat < rb.south) continue;
      // La imagen del radar va lineal en Mercator entre sus límites, como la dibujan la app y el visor del SINARAME.
      const iy = Math.floor(((yN - mercY(lat)) / (yN - yS)) * img.height);
      if (iy < 0 || iy >= img.height) continue;
      for (let px = px0; px <= px1; px++) {
        const lon = lonOf(px);
        if (distanceKm(radar, { lat, lon }) > RADAR_RANGE_KM) continue;
        const ix = Math.floor(((lon - rb.west) / (rb.east - rb.west)) * img.width);
        if (ix < 0 || ix >= img.width) continue;
        const p = py * width + px;
        covered[p] = 1;
        const k = (iy * img.width + ix) * 4;
        if (img.data[k + 3]! === 0) continue;
        const r = radarRate(img.data[k]!, img.data[k + 1]!, img.data[k + 2]!);
        if (r > rate[p]!) rate[p] = r;
      }
    }
  }
  return { covered, rate, at, key: used.map((u) => u.stamp).join('|') };
}
