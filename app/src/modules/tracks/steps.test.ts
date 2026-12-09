import { describe, expect, it } from 'vitest';
import { addSteps, cadenceNow, stepSummary, trimStepsAfter } from './steps';

describe('pasos del recorrido', () => {
  it('suma los pasos nuevos y guarda una muestra cada 30 s como mucho', () => {
    let t = addSteps({}, 10, 1000);
    expect(t).toEqual({ steps: 10, stepSamples: [1000, 10] });
    t = addSteps(t, 20, 1010);
    expect(t).toEqual({ steps: 30, stepSamples: [1000, 10] });
    t = addSteps(t, 25, 1030);
    expect(t).toEqual({ steps: 55, stepSamples: [1000, 10, 1030, 55] });
    // Nunca resta.
    expect(addSteps(t, -5, 1100).steps).toBe(55);
  });

  it('cadencia de ahora con las muestras recientes', () => {
    // 60 pasos en 30 s: 120 por minuto.
    expect(cadenceNow([1000, 0, 1030, 60], 1040)).toBe(120);
    // Toma la muestra más vieja dentro de los últimos 2 minutos.
    expect(cadenceNow([900, 0, 1000, 100, 1030, 160, 1060, 220], 1060)).toBe(120);
    // Sin muestra reciente o con una sola, no hay cadencia.
    expect(cadenceNow([1000, 0, 1030, 60], 1200)).toBeNull();
    expect(cadenceNow([1000, 0], 1000)).toBeNull();
  });

  it('resumen: total, cadencia media y largo del paso', () => {
    expect(stepSummary({ steps: 6000, durationS: 3600, distanceM: 4500 })).toEqual({ steps: 6000, cadence: 100, strideM: 0.75 });
    expect(stepSummary({ steps: 50, durationS: 30, distanceM: 40 })).toEqual({ steps: 50, cadence: null, strideM: null });
    expect(stepSummary({ distanceM: 100 })).toBeNull();
  });

  it('al recortar el final conserva los pasos hasta la primera muestra después del corte', () => {
    const prev = { steps: 260, stepSamples: [100, 50, 130, 100, 160, 150, 400, 255] };
    expect(trimStepsAfter(prev, 140)).toEqual({ steps: 150, stepSamples: [100, 50, 130, 100, 160, 150] });
    // Sin muestras después del corte no cambia nada (no hubo pasos después).
    expect(trimStepsAfter(prev, 500)).toEqual({});
    expect(trimStepsAfter({}, 100)).toEqual({});
  });
});
