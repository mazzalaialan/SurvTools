import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '@/modules/tracks/gpx';
import { cadenceBetween, detectVehicle, distanceAfter, RESUME_S, resumedOnFootS, watchesVehicle, withVehicleCut } from './vehicle';

const T0 = 1_765_000_000;
/** Metros por grado de latitud (aprox.). */
const M_PER_DEG = 111_195;

interface Leg {
  /** Duración (s). */
  s: number;
  /** Velocidad (km/h). */
  kmh: number;
  /** Pasos por minuto (0 en el vehículo o parado). */
  spm: number;
}

/** Arma una grabación con un punto cada 5 s hacia el norte y las muestras de pasos como las guarda el grabador (solo cuando llegan pasos, cada 30 s). */
function build(legs: Leg[]): { seg: TrackPoint[]; samples: number[]; times: number[] } {
  const seg: TrackPoint[] = [[-34, -58, null, T0]];
  const samples: number[] = [];
  const times: number[] = [T0];
  let lat = -34;
  let t = T0;
  let steps = 0;
  let pending = 0;
  let lastSample = -Infinity;
  for (const leg of legs) {
    for (let k = 0; k < leg.s; k += 5) {
      t += 5;
      lat += (leg.kmh / 3.6) * 5 / M_PER_DEG;
      seg.push([lat, -58, null, t]);
      times.push(t);
      pending += (leg.spm / 60) * 5;
      if (pending >= 1) {
        steps += Math.floor(pending);
        pending -= Math.floor(pending);
        if (t - lastSample >= 30) {
          samples.push(t, steps);
          lastSample = t;
        }
      }
    }
  }
  return { seg, samples, times };
}

describe('vehículo durante un entrenamiento a pie', () => {
  it('solo vigila caminata, carrera y trekking', () => {
    expect(watchesVehicle('walk')).toBe(true);
    expect(watchesVehicle('trek')).toBe(true);
    expect(watchesVehicle('run')).toBe(true);
    expect(watchesVehicle('mtb')).toBe(false);
    expect(watchesVehicle('kayak')).toBe(false);
    expect(watchesVehicle('treadmill')).toBe(false);
    expect(watchesVehicle(undefined)).toBe(false);
  });

  it('caminar, esperar en la parada y subir al colectivo: detecta y corta antes de la espera', () => {
    const { seg, samples } = build([
      { s: 600, kmh: 5, spm: 110 },
      { s: 300, kmh: 0, spm: 0 },
      { s: 600, kmh: 35, spm: 0 },
    ]);
    const hit = detectVehicle([seg], 'walk', samples)!;
    expect(hit).not.toBeNull();
    const walkEnd = T0 + 600;
    const busFrom = T0 + 900;
    // El tramo rápido arranca cuando el colectivo sale (la ventana de 30 s lo adelanta un poco).
    expect(hit.fastFromS).toBeGreaterThanOrEqual(busFrom);
    expect(hit.fastFromS).toBeLessThanOrEqual(busFrom + 30);
    expect(hit.detectedS - hit.fastFromS).toBeGreaterThanOrEqual(90);
    expect(hit.detectedS - busFrom).toBeLessThanOrEqual(150);
    // El corte queda en el final de la caminata: la espera en la parada queda afuera.
    expect(hit.cutS).toBeLessThanOrEqual(walkEnd);
    expect(hit.cutS).toBeGreaterThan(walkEnd - 60);
  });

  it('un trote rápido en caminata no salta: los pasos siguen subiendo', () => {
    const { seg, samples } = build([{ s: 600, kmh: 14, spm: 170 }]);
    expect(detectVehicle([seg], 'walk', samples)).toBeNull();
  });

  it('una carrera a 20 km/h no salta; en auto, sí', () => {
    const run = build([{ s: 600, kmh: 20, spm: 180 }]);
    expect(detectVehicle([run.seg], 'run', run.samples)).toBeNull();
    const car = build([{ s: 600, kmh: 10, spm: 170 }, { s: 300, kmh: 50, spm: 0 }]);
    const hit = detectVehicle([car.seg], 'run', car.samples)!;
    expect(hit.cutS).toBeLessThanOrEqual(T0 + 600);
  });

  it('menos de 90 s rápido no alcanza (un tirón del GPS o un tramo corto)', () => {
    const { seg, samples } = build([{ s: 300, kmh: 5, spm: 110 }, { s: 60, kmh: 40, spm: 0 }, { s: 300, kmh: 5, spm: 110 }]);
    expect(detectVehicle([seg], 'walk', samples)).toBeNull();
  });

  it('sin contador de pasos usa un umbral más alto', () => {
    const slow = build([{ s: 300, kmh: 5, spm: 0 }, { s: 300, kmh: 16, spm: 0 }]);
    expect(detectVehicle([slow.seg], 'walk')).toBeNull();
    const bus = build([{ s: 300, kmh: 5, spm: 0 }, { s: 300, kmh: 40, spm: 0 }]);
    const hit = detectVehicle([bus.seg], 'walk')!;
    expect(hit).not.toBeNull();
    expect(hit.cutS).toBeLessThanOrEqual(T0 + 300);
  });

  it('no vigila una salida en bici', () => {
    const { seg, samples } = build([{ s: 600, kmh: 30, spm: 0 }]);
    expect(detectVehicle([seg], 'mtb', samples)).toBeNull();
  });

  it('después de «Sigo a pie» no vuelve a avisar por el mismo tramo, sí por uno nuevo', () => {
    const { seg, samples } = build([
      { s: 300, kmh: 5, spm: 110 },
      { s: 300, kmh: 30, spm: 0 },
      { s: 300, kmh: 5, spm: 110 },
      { s: 300, kmh: 30, spm: 0 },
    ]);
    const first = detectVehicle([seg], 'walk', samples)!;
    expect(first.cutS).toBeLessThanOrEqual(T0 + 300);
    // «Sigo a pie» en el primer aviso: se mira desde que volvió a caminar.
    const second = detectVehicle([seg], 'walk', samples, T0 + 600)!;
    expect(second.fastFromS).toBeGreaterThanOrEqual(T0 + 900);
    expect(second.cutS).toBeGreaterThan(T0 + 600);
    expect(second.cutS).toBeLessThanOrEqual(T0 + 900);
  });

  it('si se subió en otro tramo (después de una pausa), corta en el tramo anterior', () => {
    const walk = build([{ s: 300, kmh: 5, spm: 110 }]);
    const shift = 600;
    const bus = build([{ s: 300, kmh: 35, spm: 0 }]);
    const busSeg = bus.seg.map((p) => [p[0], p[1], p[2], p[3]! + 300 + shift] as TrackPoint);
    const hit = detectVehicle([walk.seg, busSeg], 'walk', walk.samples)!;
    expect(hit).not.toBeNull();
    expect(hit.cutS).toBeLessThanOrEqual(T0 + 300);
  });

  it('cadencia entre dos horas con las muestras guardadas solo al llegar pasos', () => {
    expect(cadenceBetween(undefined, 0, 60)).toBeNull();
    // 100 pasos entre 0 y 60 s, y después nada (no hay muestras nuevas).
    const samples = [0, 0, 30, 50, 60, 100];
    expect(cadenceBetween(samples, 0, 60)).toBe(100);
    expect(cadenceBetween(samples, 60, 180)).toBe(0);
  });

  it('después de «Sigo a pie» espera a que vuelva a caminar', () => {
    const { seg, samples } = build([
      { s: 300, kmh: 5, spm: 110 },
      { s: 600, kmh: 30, spm: 0 },
      { s: 300, kmh: 5, spm: 110 },
    ]);
    // Dijo «Sigo a pie» en el colectivo: mientras sigue arriba, nada.
    const back = resumedOnFootS([seg], 'walk', samples, T0 + 500)!;
    expect(back).toBeGreaterThan(T0 + 900);
    expect(back).toBeLessThanOrEqual(T0 + 960);
    const onlyBus = build([{ s: 300, kmh: 5, spm: 110 }, { s: 600, kmh: 30, spm: 0 }]);
    expect(resumedOnFootS([onlyBus.seg], 'walk', onlyBus.samples, T0 + 500)).toBeNull();
    expect(resumedOnFootS([seg], 'mtb', samples, T0)).toBeNull();
  });

  it('la distancia que se borra es la de después del corte', () => {
    const { seg } = build([{ s: 300, kmh: 6, spm: 110 }, { s: 300, kmh: 36, spm: 0 }]);
    // 300 s a 36 km/h = 3 km.
    expect(distanceAfter([seg], T0 + 300)).toBeCloseTo(3000, -1);
    expect(distanceAfter([seg], T0 + 600)).toBe(0);
  });

  it('el corte del vehículo se suma a los descansos elegidos sin descontar dos veces', () => {
    const at = { lat: -34, lon: -58 };
    const rest = { from: 100, to: 200, lat: 0, lon: 0, tail: false, head: false };
    const crossing = { from: 250, to: 400, lat: 0, lon: 0, tail: false, head: false };
    const after = { from: 500, to: 900, lat: 0, lon: 0, tail: true, head: false };
    const out = withVehicleCut([rest, crossing, after], 300, 1000, at);
    expect(out).toEqual([rest, { ...crossing, to: 300 }, { from: 300, to: 1000, lat: -34, lon: -58, tail: true, head: false }]);
  });

  it('se bajó y siguió caminando: la bajada pide 2 minutos a pie (un semáforo no la corta; un tramo lento del colectivo, sin pasos, no cuenta)', () => {
    const { seg, samples } = build([
      { s: 300, kmh: 5, spm: 110 },
      { s: 300, kmh: 30, spm: 0 },
      // El colectivo a paso de hombre en un embotellamiento: sin pasos.
      { s: 120, kmh: 6, spm: 0 },
      { s: 300, kmh: 30, spm: 0 },
      { s: 60, kmh: 5, spm: 110 },
      { s: 30, kmh: 0, spm: 0 },
      { s: 240, kmh: 5, spm: 110 },
    ]);
    const hit = detectVehicle([seg], 'walk', samples)!;
    const back = resumedOnFootS([seg], 'walk', samples, hit.detectedS, RESUME_S)!;
    // Se bajó a los 1020 s: el semáforo de 30 s a los 1080 s no corta la racha.
    expect(back).toBeGreaterThan(T0 + 1020);
    expect(back).toBeLessThanOrEqual(T0 + 1050);
    // Solo un minuto caminando: todavía no.
    const short = build([{ s: 300, kmh: 5, spm: 110 }, { s: 300, kmh: 30, spm: 0 }, { s: 60, kmh: 5, spm: 110 }]);
    const h2 = detectVehicle([short.seg], 'walk', short.samples)!;
    expect(resumedOnFootS([short.seg], 'walk', short.samples, h2.detectedS, RESUME_S)).toBeNull();
  });

  it('la distancia en vehículo llega hasta la bajada', () => {
    const { seg } = build([{ s: 300, kmh: 6, spm: 110 }, { s: 300, kmh: 36, spm: 0 }, { s: 300, kmh: 6, spm: 110 }]);
    expect(distanceAfter([seg], T0 + 300, T0 + 600)).toBeCloseTo(3000, -1);
  });
});
