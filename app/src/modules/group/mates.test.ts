import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { ageText, initials, mateColor, mateMode, matesGeo, STALE_S, type Mate } from './mates';

const t = ((k: string, o?: { count?: number }) => `${k}:${o?.count ?? ''}`) as unknown as TFunction;
const mate = (origin: string, time: number, trail: [number, number][] = []): Mate => ({ origin, label: 'Juan Pérez', color: mateColor(origin), lat: -41, lon: -71, alt: null, accuracy: 20, time, battery: null, trail });

describe('compañeros en el mapa', () => {
  it('iniciales, sin la marca de nombre repetido', () => {
    expect(initials('Juan Pérez')).toBe('JP');
    expect(initials('vicky (A3F0)')).toBe('VI');
    expect(initials('')).toBe('?');
  });

  it('cuánto hace', () => {
    expect(ageText(t, 30)).toBe('group.mate.now:');
    expect(ageText(t, 4 * 60)).toBe('group.mate.minutes:4');
    expect(ageText(t, 125 * 60)).toBe('group.mate.hours:2');
  });

  it('tren o subte solo si la posición dice «vehículo» y el aviso es reciente', () => {
    const now = 1_800_000_000;
    expect(mateMode({ mode: 1, rail: 5, railAt: now - 60 }, now)).toBe(5);
    expect(mateMode({ mode: 1, rail: 4, railAt: now - 8 * 60 }, now)).toBe(1); // dejó de llegar: bajó del tren
    expect(mateMode({ rail: 5, railAt: now - 60 }, now)).toBe(0); // la posición dice a pie
    expect(mateMode({ mode: 3 }, now)).toBe(3);
  });

  it('el color es siempre el mismo para cada teléfono', () => {
    expect(mateColor('0707070707070707')).toBe(mateColor('0707070707070707'));
  });

  it('punto gris pasada media hora, rastro solo con dos posiciones o más', () => {
    const now = 1_800_000_000;
    const fc = matesGeo([mate('a', now - 60, [[-71, -41], [-71, -41.01]]), mate('b', now - STALE_S - 1)], now, t);
    const points = fc.features.filter((f) => f.geometry.type === 'Point');
    expect(fc.features).toHaveLength(3);
    expect(points.map((f) => f.properties!.stale)).toEqual([false, true]);
    expect(points[0]!.properties).toMatchObject({ initials: 'JP', label: 'Juan Pérez · group.mate.minutes:1' });
    // 20 m en la latitud 41 S: unos 0,00017 px con zoom 0 (×2 por cada nivel de zoom).
    expect(points[0]!.properties!.acc0).toBeCloseTo(20 / ((40_075_016.686 / 512) * Math.cos((41 * Math.PI) / 180)), 10);
  });
});
