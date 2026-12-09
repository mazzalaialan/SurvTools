import { describe, expect, it } from 'vitest';
import { newEntity } from '@/core/model/entity';
import type { Track } from '@/core/model/types';
import { simplify, type TrackPoint } from '@/modules/tracks/gpx';
import { blankWorkout } from './store';
import { detectVehicle } from './vehicle';
import { cutSavedTrack, restWorkout, savedVehicleHits, timeRange, workoutAfterCut } from './vehicleCut';

const T0 = 1_765_000_000;
const M_PER_DEG = 111_195;

interface Leg {
  s: number;
  kmh: number;
  spm: number;
  /** Cada cuántos segundos dobla (un zigzag de ~7 m): así la simplificación deja puntos, como en una calle de verdad. */
  turnS: number;
}

/** Una grabación con un punto cada 5 s y las muestras de pasos como las guarda el grabador; después, simplificada como al guardar (3 m). */
function saved(legs: Leg[]): { seg: TrackPoint[]; samples: number[]; steps: number } {
  const raw: TrackPoint[] = [[-34, -58, 10, T0]];
  const samples: number[] = [];
  let lat = -34;
  let lon = -58;
  let t = T0;
  let steps = 0;
  let pending = 0;
  let lastSample = -Infinity;
  let sinceTurn = 0;
  for (const leg of legs) {
    for (let k = 0; k < leg.s; k += 5) {
      t += 5;
      sinceTurn += 5;
      lat += ((leg.kmh / 3.6) * 5) / M_PER_DEG;
      if (sinceTurn >= leg.turnS) {
        lon = lon === -58 ? -58.00008 : -58;
        sinceTurn = 0;
      }
      raw.push([lat, lon, 10, t]);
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
  return { seg: simplify(raw, 3), samples, steps };
}

const walk = (s: number): Leg => ({ s, kmh: 5, spm: 110, turnS: 20 });
const bus = (s: number): Leg => ({ s, kmh: 35, spm: 0, turnS: 200 });

function track(seg: TrackPoint[], samples: number[], steps: number, extra: Partial<Track> = {}): Track {
  return newEntity<Track>({
    name: 'Caminata',
    desc: '',
    source: '',
    link: null,
    segments: [seg],
    waypoints: [],
    distanceM: 0,
    ascentM: 0,
    descentM: 0,
    minEle: null,
    maxEle: null,
    notes: '',
    recorded: true,
    durationS: seg.at(-1)![3]! - T0,
    activity: 'walk',
    steps,
    stepSamples: samples,
    ...extra,
  });
}

describe('recortar el vehículo de una sesión guardada', () => {
  it('encuentra el colectivo en el recorrido simplificado (con el hueco de lo guardado; con el de la grabación, no)', () => {
    const { seg, samples } = saved([walk(600), bus(900), walk(600)]);
    const hits = savedVehicleHits({ segments: [seg], stepSamples: samples }, 'walk');
    expect(hits).toHaveLength(1);
    const h = hits[0]!;
    expect(h.fastFromS).toBeLessThan(T0 + 800);
    // En el colectivo quedan puntos a más de 2 min uno del otro: con el hueco de la grabación se ve tarde (o no se ve).
    const live = detectVehicle([seg], 'walk', samples);
    expect(live === null || live.fastFromS > h.fastFromS + 300).toBe(true);
    expect(h.cutS).toBeLessThanOrEqual(T0 + 600);
    expect(h.cutS).toBeGreaterThan(T0 + 500);
    expect(h.resumeS).toBeGreaterThanOrEqual(T0 + 1500);
    expect(h.resumeS).toBeLessThan(T0 + 1600);
  });

  it('dos colectivos: dos tramos, el segundo después de la bajada del primero', () => {
    const { seg, samples } = saved([walk(600), bus(600), walk(600), bus(600), walk(300)]);
    const hits = savedVehicleHits({ segments: [seg], stepSamples: samples }, 'walk');
    expect(hits).toHaveLength(2);
    expect(hits[1]!.cutS).toBeGreaterThanOrEqual(hits[0]!.resumeS!);
    expect(hits[1]!.cutS).toBeGreaterThan(T0 + 1700);
  });

  it('bici o remo: no se busca solo (el recorte a mano sí anda)', () => {
    const { seg, samples } = saved([walk(600), bus(900)]);
    expect(savedVehicleHits({ segments: [seg], stepSamples: samples }, 'mtb')).toEqual([]);
    expect(cutSavedTrack(track(seg, samples, 1, { activity: 'mtb' }), T0 + 600).first).not.toBeNull();
  });

  it('vehículo en el medio: borra el tramo y lo de después queda como otra sesión', () => {
    const { seg, samples, steps } = saved([walk(600), bus(900), walk(600)]);
    const ground = [seg.map((_, i) => 100 + i)];
    const heart = [T0 + 100, 120, T0 + 900, 90, T0 + 1800, 130];
    const tr = track(seg, samples, steps, { ground, heart, laps: [{ elapsedS: 300, distanceM: 400 }, { elapsedS: 1700, distanceM: 9000 }], gaps: [{ from: (T0 + 550) * 1000, to: (T0 + 700) * 1000, joined: true }] });
    const cutS = T0 + 600;
    const resumeS = T0 + 1500;
    const { first, rest } = cutSavedTrack(tr, cutS, resumeS);
    expect(first && rest).toBeTruthy();
    const f = first!;
    const r = rest!;
    expect(f.id).toBe(tr.id);
    expect(f.segments.flat().every((p) => p[3]! <= cutS)).toBe(true);
    expect(r.segments.flat().every((p) => p[3]! >= resumeS)).toBe(true);
    expect(f.durationS).toBeLessThanOrEqual(600);
    expect(f.durationS).toBeGreaterThan(550);
    expect(r.durationS).toBeGreaterThan(550);
    // La altura del suelo sigue a sus puntos.
    expect(f.ground?.[0]?.length).toBe(f.segments[0]!.length);
    expect(r.ground?.[0]?.length).toBe(r.segments[0]!.length);
    expect(f.ground![0]![0]).toBe(100);
    expect(f.ascentSource).toBe('terrain');
    expect(f.distanceM).toBeGreaterThan(700);
    expect(f.distanceM).toBeLessThan(950);
    expect(f.heart).toEqual([T0 + 100, 120]);
    expect(r.heart).toEqual([T0 + 1800, 130]);
    expect(f.laps).toEqual([{ elapsedS: 300, distanceM: 400 }]);
    expect(f.gaps).toEqual([]);
    // Pasos: los de la primera, más los de una muestra de después (como al terminar); los de la segunda, sin los de antes.
    expect(f.steps!).toBeGreaterThan(1000);
    expect(f.steps!).toBeLessThan(1200);
    expect(r.steps!).toBeGreaterThan(1000);
    expect(f.steps! + r.steps!).toBeLessThanOrEqual(steps + 60);
    expect(r.stepSamples![0]!).toBeGreaterThanOrEqual(resumeS);
    // La segunda: otra sesión, desde la bajada.
    expect(r.id).not.toBe(tr.id);
    expect(r.name).toBe('Caminata (2)');
    expect(r.createdAt).toBe(new Date(resumeS * 1000).toISOString());
    expect(r.laps).toEqual([]);
    expect(r.recording).toBe(false);
  });

  it('vehículo al final: solo queda la primera; sin altura del suelo, el desnivel se vuelve a probar', () => {
    const { seg, samples, steps } = saved([walk(600), bus(900)]);
    const tr = track(seg, samples, steps, { ground: [[1, 2]] });
    const { first, rest } = cutSavedTrack(tr, T0 + 600);
    expect(rest).toBeNull();
    expect(first!.ground).toBeUndefined();
    expect(first!.elevationV).toBe(5);
    expect(first!.segments.flat().at(-1)![3]).toBeLessThanOrEqual(T0 + 600);
  });

  it('la actividad con los números de lo que queda; la segunda con la misma salida y el mismo equipo', () => {
    const { seg, samples, steps } = saved([walk(600), bus(900), walk(600)]);
    const tr = track(seg, samples, steps);
    const w = { ...blankWorkout('walk', 'Caminata'), source: 'gps' as const, trackId: tr.id, distanceM: 11_000, totalS: 2100, weightKg: 70, packKg: 5, outingId: 'salida', gearId: 'zapas', notes: 'linda', feeling: 4 as const, laps: [{ elapsedS: 300, distanceM: 400 }, { elapsedS: 1700, distanceM: 9000 }] };
    const { first, rest } = cutSavedTrack(tr, T0 + 600, T0 + 1500);
    const a = workoutAfterCut(w, first!);
    expect(a.id).toBe(w.id);
    expect(a.distanceM).toBeLessThan(1000);
    expect(a.totalS).toBe(first!.durationS);
    expect(a.calories).toBeGreaterThan(0);
    expect(a.calories).toBeLessThan(200);
    expect(a.laps).toEqual([{ elapsedS: 300, distanceM: 400 }]);
    expect(a.notes).toBe('linda');
    const b = restWorkout(w, rest!);
    expect(b.id).not.toBe(w.id);
    expect(b.trackId).toBe(rest!.id);
    expect(b.name).toBe('Caminata (2)');
    expect(b.outingId).toBe('salida');
    expect(b.gearId).toBe('zapas');
    expect(b.notes).toBe('');
    expect(b.startedAt).toBe(rest!.createdAt);
    expect(b.distanceM).toBeGreaterThan(700);
  });

  it('rango de horas para el recorte a mano', () => {
    const { seg } = saved([walk(300)]);
    expect(timeRange([seg])).toEqual([T0, T0 + 300]);
    expect(timeRange([[[-34, -58, null]]])).toBeNull();
  });
});

describe('recorte a mano', () => {
  it('el principio: la misma sesión empieza después, sin vueltas', () => {
    const { seg, samples, steps } = saved([walk(600), bus(300), walk(600)]);
    const tr = track(seg, samples, steps, { laps: [{ elapsedS: 300, distanceM: 400 }], heart: [T0 + 100, 120, T0 + 1200, 130] });
    const { first, rest, head } = cutSavedTrack(tr, T0 - 1, T0 + 900);
    expect(head).toBe(true);
    expect(rest).toBeNull();
    expect(first!.id).toBe(tr.id);
    expect(first!.name).toBe('Caminata');
    expect(first!.createdAt).toBe(new Date((T0 + 900) * 1000).toISOString());
    expect(first!.segments.flat().every((p) => p[3]! >= T0 + 900)).toBe(true);
    expect(first!.laps).toEqual([]);
    expect(first!.heart).toEqual([T0 + 1200, 130]);
    expect(first!.steps!).toBeLessThan(steps);
  });

  it('todo: no queda nada', () => {
    const { seg, samples, steps } = saved([walk(300)]);
    expect(cutSavedTrack(track(seg, samples, steps), T0 - 1, T0 + 301)).toEqual({ first: null, rest: null, head: false });
  });
});
