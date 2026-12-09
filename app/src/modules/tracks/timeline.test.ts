import { describe, expect, it } from 'vitest';
import type { TrackPoint } from './gpx';
import { buildTimeline, heartAt, playedLines, positionAt, speedAt } from './timeline';

/** Un punto cada 10 s y ~11 m hacia el norte. */
const north = (n: number, t0 = 1_000_000, lat0 = -34.5): TrackPoint[] => Array.from({ length: n }, (_, i) => [lat0 + i * 0.0001, -58.5, 20, t0 + i * 10] as TrackPoint);

describe('línea de tiempo del recorrido', () => {
  it('con hora en todos los puntos recorre el tiempo e interpola la posición', () => {
    const tl = buildTimeline([{ segments: [north(11)] }])!;
    expect(tl.by).toBe('time');
    expect(tl.start).toBe(1_000_000);
    expect(tl.end).toBe(1_000_100);
    const p = positionAt(tl, 1_000_015);
    expect(p.i).toBe(1);
    expect(p.lat).toBeCloseTo(-34.5 + 0.00015, 7);
    expect(p.t).toBe(1_000_015);
    expect(p.inGap).toBe(false);
    // Fuera del rango, la punta.
    expect(positionAt(tl, 0).lat).toBe(-34.5);
    expect(positionAt(tl, 2e9).lat).toBeCloseTo(-34.499, 7);
    // ~11 m cada 10 s.
    expect(speedAt(tl, 1_000_050)!).toBeCloseTo(1.11, 1);
  });

  it('sin hora (un GPX bajado) recorre la distancia', () => {
    const seg = north(5).map(([la, lo, e]) => [la, lo, e] as TrackPoint);
    const tl = buildTimeline([{ segments: [seg] }])!;
    expect(tl.by).toBe('distance');
    expect(tl.end).toBeCloseTo(44.5, 0);
    expect(positionAt(tl, tl.end / 2).lat).toBeCloseTo(-34.4998, 4);
    expect(speedAt(tl, 10)).toBeNull();
  });

  it('en un corte la marca va en recta y no se pinta como recorrido; varios recorridos van por su hora', () => {
    const later = north(3, 1_000_500, -34.49);
    const first = north(3);
    const tl = buildTimeline([{ segments: [later] }, { segments: [first] }])!;
    expect(tl.points[0]!.t).toBe(1_000_000);
    const gap = positionAt(tl, 1_000_250);
    expect(gap.inGap).toBe(true);
    expect(playedLines(tl, gap)).toHaveLength(1);
    const after = positionAt(tl, 1_000_505);
    expect(playedLines(tl, after)).toHaveLength(2);
    expect(playedLines(tl, after)[1]).toHaveLength(2);
  });

  it('el pulso de ese momento, si hay una muestra cerca', () => {
    const heart = [100, 120, 105, 125, 200, 140];
    expect(heartAt(heart, 104)).toBe(125);
    expect(heartAt(heart, 160)).toBeNull();
    expect(heartAt(heart, null)).toBeNull();
    expect(heartAt([], 100)).toBeNull();
  });

  it('sin puntos suficientes no hay línea de tiempo', () => {
    expect(buildTimeline([])).toBeNull();
    expect(buildTimeline([{ segments: [north(1)] }])).toBeNull();
  });
});
