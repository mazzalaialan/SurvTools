import { describe, expect, it } from 'vitest';
import type { Track, Workout } from '@/core/model/types';
import { blankWorkout } from '../store';
import type { HcRoutePoint, HcSession } from './healthConnect';
import { findWatchOuting, findWatchSession, heartFromWatch, joinWatchParts, workoutFromWatch, segmentsFromWatch, withWatchHeart, withWatchRoute } from './watchImport';

const T0 = Date.parse('2026-11-13T10:00:00Z');
const session = (start: number, end: number, hasRoute = true): HcSession => ({ id: `s${start}`, origin: 'com.xiaomi.wearable', type: 53, title: null, start, end, hasRoute });

/** Una caminata recta hacia el norte a ~1,1 m/s, un punto por segundo, sin altura (como Mi Fitness). */
function walk(n: number): HcRoutePoint[] {
  return Array.from({ length: n }, (_, i) => [T0 + i * 1000, -34.6 + i * 0.00001, -58.4, null, null] as HcRoutePoint);
}

describe('traer del reloj', () => {
  it('elige el entrenamiento que cubre la sesión, o el más cercano si la sesión no tiene duración', () => {
    const a = session(T0 - 3600_000, T0 - 1800_000);
    const b = session(T0 + 60_000, T0 + 3600_000);
    const w = { ...blankWorkout('walk', 'x', new Date(T0).toISOString()), totalS: 3600 };
    expect(findWatchSession([a, b], w)).toBe(b);
    const manual = blankWorkout('walk', 'x', new Date(T0).toISOString());
    expect(findWatchSession([a, b], manual)).toBe(b);
    expect(findWatchSession([session(T0 + 4 * 3600_000, T0 + 5 * 3600_000)], manual)).toBeNull();
  });

  it('pasa el pulso de ms a s, una muestra cada 5 s y sin lecturas imposibles', () => {
    const raw: number[] = [];
    for (let i = 0; i < 20; i++) raw.push(T0 + i * 1000, i === 3 ? 0 : 100 + i);
    const h = heartFromWatch(raw);
    expect(h).toEqual([T0 / 1000, 100, T0 / 1000 + 5, 105, T0 / 1000 + 10, 110, T0 / 1000 + 15, 115]);
  });

  it('pone la altura del relieve donde el reloj no la trae', async () => {
    const flat = new Float32Array(256 * 256).fill(812);
    const segs = await segmentsFromWatch(walk(11), async () => flat);
    expect(segs).toHaveLength(1);
    // Un punto cada 5 s (el reloj da uno por segundo), con el último.
    expect(segs[0]!.map((p) => p[3]! - T0 / 1000)).toEqual([0, 5, 10]);
    expect(segs[0]!.map((p) => p[2])).toEqual([812, 812, 812]);
    expect(segs[0]![0]![3]).toBe(T0 / 1000);
    const none = await segmentsFromWatch(walk(5), async () => null);
    expect(none[0]!.every((p) => p[2] === null)).toBe(true);
  });

  it('arma un recorrido nuevo para una sesión cargada a mano y mueve ahí su pulso', async () => {
    const s = session(T0, T0 + 600_000);
    const segs = await segmentsFromWatch(walk(600), async () => null);
    const manual: Workout = { ...blankWorkout('walk', 'Caminata', new Date(T0 + 30_000).toISOString()), heart: [T0 / 1000, 90, T0 / 1000 + 5, 92] };
    const { workout, track } = withWatchRoute(manual, undefined, segs, s);
    expect(workout.source).toBe('watch');
    expect(workout.trackId).toBe(track.id);
    expect(workout.startedAt).toBe(new Date(T0).toISOString());
    expect(workout.distanceM).toBeGreaterThan(640);
    expect(workout.totalS).toBe(599);
    expect(workout.heart).toBeUndefined();
    expect(track.heart).toEqual(manual.heart);
    expect(track.activity).toBe('walk');
  });

  it('al reemplazar la ruta del teléfono se queda con el mismo recorrido, su pulso y sus pasos', async () => {
    const s = session(T0, T0 + 600_000);
    const segs = await segmentsFromWatch(walk(600), async () => null);
    const phone = { id: 't1', heart: [1, 2], steps: 900, segments: [[[0, 0, null, 0]]], gaps: [{ fromS: 1, toS: 2 }] } as unknown as Track;
    const w: Workout = { ...blankWorkout('walk', 'x', new Date(T0).toISOString()), source: 'gps', trackId: 't1', weightKg: 70, calories: 1 };
    const r = withWatchRoute(w, phone, segs, s);
    expect(r.track.id).toBe('t1');
    expect(r.track.heart).toEqual([1, 2]);
    expect(r.track.steps).toBe(900);
    expect(r.track.gaps).toBeUndefined();
    expect(r.workout.calories).toBeGreaterThan(1);
  });

  it('el pulso va en el recorrido si lo hay y si no en la sesión, con su promedio y máximo', () => {
    const heart = [100, 120, 105, 140, 110, 130];
    const w = blankWorkout('walk', 'x');
    const alone = withWatchHeart(w, undefined, heart);
    expect(alone.workout.heart).toEqual(heart);
    expect(alone.workout.maxHr).toBe(140);
    const tr = { id: 't' } as Track;
    const both = withWatchHeart(w, tr, heart);
    expect(both.workout.heart).toBeUndefined();
    expect(both.track!.heart).toEqual(heart);
  });

  it('une las partes en que el reloj cortó la salida si cada una empieza donde terminó la anterior', async () => {
    const w = { ...blankWorkout('walk', 'x', new Date(T0).toISOString()), totalS: 9000 };
    // Tres partes de 40 min dentro de una salida de 2,5 h: ninguna cubre la mitad sola.
    const a = session(T0, T0 + 2400_000);
    const b = session(T0 + 2700_000, T0 + 5100_000);
    const c = session(T0 + 5400_000, T0 + 7800_000);
    const at = (ms: number, lat: number): HcRoutePoint => [ms, lat, -58.4, null, null];
    const routes: Record<string, HcRoutePoint[]> = {
      [a.id]: [at(a.start, -34.6), at(a.end, -34.59)],
      // Empieza a ~50 m de donde terminó a.
      [b.id]: [at(b.start, -34.5895), at(b.end, -34.58)],
      [c.id]: [at(c.start, -34.58), at(c.end, -34.57)],
    };
    const read = async (s: HcSession) => ({ points: routes[s.id]! });
    expect(findWatchSession([a, b, c], w)).toBeNull();
    const o = (await findWatchOuting([a, b, c], w, read))!;
    expect(o.parts).toBe(3);
    expect(o.session).toMatchObject({ start: a.start, end: c.end, hasRoute: true });
    expect(o.points!.map((p) => p[1])).toEqual([-34.6, -34.59, -34.5895, -34.58, -34.58, -34.57]);

    // c empieza lejos (2 km): se unen solo a y b, que ya cubren la mitad de la salida.
    routes[c.id] = [at(c.start, -34.56), at(c.end, -34.55)];
    const two = (await findWatchOuting([a, b, c], w, read))!;
    expect(two.parts).toBe(2);
    expect(two.session.end).toBe(b.end);
  });

  it('una sola parte, o partes de otra app, se buscan como siempre (sin leer rutas de más)', async () => {
    const w = { ...blankWorkout('walk', 'x', new Date(T0).toISOString()), totalS: 3600 };
    const one = session(T0, T0 + 3600_000);
    let reads = 0;
    const read = async () => ((reads += 1), { points: walk(2) });
    expect(await findWatchOuting([one], w, read)).toEqual({ session: one, parts: 1 });
    expect(reads).toBe(0);
    const other = { ...session(T0 + 1900_000, T0 + 3500_000), origin: 'com.samsung.android.wear.shealth' };
    const first = session(T0, T0 + 1700_000);
    expect((await findWatchOuting([first, other], w, async (s) => ({ points: s === first ? [[T0, -34.6, -58.4, null, null]] : [[T0 + 1900_000, -34.6, -58.4, null, null]] })))).toBeNull();
  });

  it('en la lista del reloj: une solo partes seguidas (hasta 2 h entre ellas) y no lee rutas de las que no podrían unirse', async () => {
    const at = (ms: number, lat: number): HcRoutePoint => [ms, lat, -58.4, null, null];
    const a = session(T0, T0 + 3600_000);
    const b = session(T0 + 4000_000, T0 + 7000_000);
    const tomorrow = session(T0 + 86_400_000, T0 + 90_000_000);
    const noRoute = session(T0 + 2 * 86_400_000, T0 + 2 * 86_400_000 + 3600_000, false);
    const read = async (s: HcSession) => ({ points: s === a ? [at(a.start, -34.6), at(a.end, -34.59)] : [at(s.start, -34.5899), at(s.end, -34.58)] });
    const readSpy = { n: 0 };
    const out = await joinWatchParts([tomorrow, b, noRoute, a], async (s) => ((readSpy.n += 1), read(s)));
    expect(out.map((o) => o.parts)).toEqual([2, 1, 1]);
    expect(out[0]!.session).toMatchObject({ start: a.start, end: b.end });
    expect(readSpy.n).toBe(2);
  });

  it('una salida que el teléfono no grabó: actividad nueva del reloj, con su recorrido y su pulso', async () => {
    const pts = walk(600);
    const o = { session: session(T0, T0 + 600_000), parts: 1 };
    const heart = heartFromWatch(pts.flatMap((p) => [p[0], 100]));
    const { workout, track } = workoutFromWatch({ ...blankWorkout('trek', 'Trekking'), weightKg: 70 }, o, await segmentsFromWatch(pts, async () => null), heart);
    expect(workout).toMatchObject({ kind: 'trek', source: 'watch', startedAt: new Date(T0).toISOString(), trackId: track!.id, avgHr: 100 });
    expect(workout.distanceM).toBeGreaterThan(600);
    expect(track!.heart!.length).toBeGreaterThan(0);
    // Sin ruta ni pulso: igual queda la actividad con su horario.
    const bare = workoutFromWatch(blankWorkout('walk', 'x'), { session: session(T0, T0 + 1800_000, false), parts: 1 }, [], []);
    expect(bare.track).toBeUndefined();
    expect(bare.workout.totalS).toBe(1800);
  });
});
