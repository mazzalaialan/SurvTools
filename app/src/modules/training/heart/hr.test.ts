import { describe, expect, it } from 'vitest';
import { hrZones } from '../tools';
import { toGpx, toTcx } from '../interchange';
import { appendSample, heartRuns, heartSummary, hrAt, mergeHeart, newRest, parseHeartRate, restFromSeries, sustainedMax, trimHeart, usable, zoneOf } from './hr';

const dv = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe('banda de pulso: lectura del dato estándar (0x2A37)', () => {
  it('pulso de 8 bits, sin dato de contacto', () => {
    expect(parseHeartRate(dv([0x00, 72]))).toEqual({ bpm: 72, contact: null, rr: [] });
  });
  it('pulso de 16 bits, con contacto y con intervalos RR (1/1024 s)', () => {
    // banderas: 16 bits (0x01) + contacto informado (0x04) y detectado (0x02) + RR (0x10); 140 lpm; RR 1024 y 512.
    const r = parseHeartRate(dv([0x17, 140, 0, 0x00, 0x04, 0x00, 0x02]))!;
    expect(r).toEqual({ bpm: 140, contact: true, rr: [1000, 500] });
  });
  it('se salta la energía gastada antes de los RR', () => {
    const r = parseHeartRate(dv([0x18, 90, 0x10, 0x00, 0x00, 0x04]))!;
    expect(r.bpm).toBe(90);
    expect(r.rr).toEqual([1000]);
  });
  it('sin contacto o fuera de rango no se usa; dato corto, null', () => {
    expect(usable(parseHeartRate(dv([0x04, 80]))!)).toBe(false); // contacto informado y no detectado
    expect(usable(parseHeartRate(dv([0x06, 80]))!)).toBe(true);
    expect(usable({ bpm: 0, contact: null, rr: [] })).toBe(false);
    expect(parseHeartRate(dv([0x01, 80]))).toBeNull();
    expect(parseHeartRate(dv([0x00]))).toBeNull();
  });
});

describe('banda de pulso: la serie del recorrido', () => {
  it('una muestra cada 5 s (devuelve la misma serie si no toca)', () => {
    let s = appendSample(undefined, 1000, 100);
    const same = appendSample(s, 1003, 101);
    expect(same).toBe(s);
    s = appendSample(s, 1005.4, 110);
    expect(s).toEqual([1000, 100, 1005, 110]);
  });

  it('promedio pesado por el tiempo, máximo y zonas, sin contar los huecos', () => {
    const zones = hrZones(200)!; // zonas: 100, 120, 140, 160, 180
    // 4 muestras seguidas cada 5 s y, tras un hueco de 2 minutos, otras dos.
    const s = [0, 110, 5, 130, 10, 150, 15, 170, 135, 190, 140, 90];
    const sum = heartSummary(s, zones)!;
    expect(sum.max).toBe(190);
    // Cada muestra vale 5 s (la de antes del hueco también: no se estira).
    expect(sum.coveredS).toBe(30);
    expect(sum.avg).toBe(Math.round((110 + 130 + 150 + 170 + 190 + 90) / 6));
    expect(sum.zoneS).toEqual([10, 5, 5, 5, 5]); // 90 cuenta como zona 1
    expect(zoneOf(181, zones)).toBe(5);
    expect(heartSummary([], zones)).toBeNull();
  });

  it('tramos para el gráfico: se corta en los huecos', () => {
    expect(heartRuns([0, 100, 5, 101, 100, 120]).map((r) => r.length)).toEqual([2, 1]);
  });

  it('pulso de un punto: la muestra más cercana, si está cerca', () => {
    const s = [100, 80, 105, 90, 110, 100];
    expect(hrAt(s, 104)).toBe(90);
    expect(hrAt(s, 101)).toBe(80);
    expect(hrAt(s, 200)).toBeNull();
    expect(hrAt(undefined, 100)).toBeNull();
  });

  it('al recortar un descanso salen también sus muestras', () => {
    const s = [0, 100, 5, 100, 10, 90, 15, 90, 20, 120];
    expect(trimHeart(s, [{ from: 5, to: 15, tail: false }])).toEqual([0, 100, 20, 120]);
    expect(trimHeart(s, [{ from: 10, to: 12, tail: true }])).toEqual([0, 100, 5, 100]);
  });

  it('el GPX y el TCX llevan el pulso de cada punto', () => {
    const a = { name: 'Trote', kind: 'run' as const, startedAt: '2026-12-03T10:00:00Z', segments: [[[-34.6, -58.4, 20, 1000], [-34.601, -58.4, 21, 1010], [-34.602, -58.4, 21, 2000]]] as never, heart: [1000, 120, 1005, 125, 1010, 130] };
    const gpx = toGpx(a);
    expect(gpx).toContain('xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"');
    expect(gpx.match(/<gpxtpx:hr>(\d+)<\/gpxtpx:hr>/g)).toEqual(['<gpxtpx:hr>120</gpxtpx:hr>', '<gpxtpx:hr>130</gpxtpx:hr>']);
    const tcx = toTcx(a, { totalS: 1000, distanceM: 200, calories: 10 });
    expect(tcx.match(/<HeartRateBpm><Value>\d+<\/Value><\/HeartRateBpm>/g)).toHaveLength(2);
    expect(toGpx({ ...a, heart: undefined })).not.toContain('gpxtpx');
  });
});

describe('banda de pulso: máximo y reposo calculados solos', () => {
  const steady = (from: number, n: number, bpm: (i: number) => number) => Array.from({ length: n }, (_, i) => [from + i, bpm(i)]).flat();

  it('reposo: el promedio más bajo de un minuto seguido', () => {
    // 2 minutos: el primero a 80, el segundo a 60.
    const s = steady(0, 120, (i) => (i < 60 ? 80 : 60));
    expect(restFromSeries(s)).toBe(60);
    // Menos de un minuto: no alcanza.
    expect(restFromSeries(steady(0, 40, () => 60))).toBeNull();
    // Un hueco en el medio corta la ventana: dos tramos de 40 s no hacen un minuto.
    expect(restFromSeries([...steady(0, 40, () => 60), ...steady(100, 40, () => 60)])).toBeNull();
  });

  it('el reposo nuevo reemplaza si es más bajo o si el anterior tiene más de 30 días', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    expect(newRest(null, null, 62, now)).toBe(true);
    expect(newRest(60, '2026-12-01T00:00:00Z', 62, now)).toBe(false);
    expect(newRest(60, '2026-12-01T00:00:00Z', 58, now)).toBe(true);
    expect(newRest(60, '2026-10-01T00:00:00Z', 66, now)).toBe(true);
    expect(newRest(60, null, null, now)).toBe(false);
  });

  it('máximo: el más alto sostenido en dos muestras (un pico suelto no cuenta)', () => {
    expect(sustainedMax([0, 150, 5, 210, 10, 160, 15, 170, 20, 172])).toBe(170);
    // Un hueco entre dos muestras no las une.
    expect(sustainedMax([0, 150, 5, 150, 60, 190, 120, 190])).toBe(150);
    expect(sustainedMax([0, 90, 5, 95])).toBeNull();
  });
});

describe('banda de pulso: lo que guardó el lado nativo con la app cerrada', () => {
  it('llena el hueco, ordena por hora y no repite lo que llegó por los dos lados', () => {
    // La web tiene 0, 5 y, tras cerrar la app, 60; el lado nativo (en ms) tiene 3 (repetido), 10…55 y 62 (repetido).
    const web = [0, 100, 5, 101, 60, 120];
    const native = [3000, 99, ...[10, 15, 20, 25, 30, 35, 40, 45, 50, 55].flatMap((t) => [t * 1000, 110]), 62_000, 121];
    const out = mergeHeart(web, native)!;
    const times = out.filter((_, i) => i % 2 === 0);
    expect(times).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
    expect(heartRuns(out)).toHaveLength(1);
    expect(mergeHeart(web, [])).toBe(web);
    expect(mergeHeart(undefined, [1000, 80])).toEqual([1, 80]);
  });
});
