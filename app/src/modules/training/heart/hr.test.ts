import { describe, expect, it } from 'vitest';
import { hrZones } from '../tools';
import { toGpx, toTcx } from '../interchange';
import { appendSample, heartRuns, heartSummary, hrAt, parseHeartRate, trimHeart, usable, zoneOf } from './hr';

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
