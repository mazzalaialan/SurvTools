import { describe, expect, it } from 'vitest';
import { ageOn, birthCompatible, birthLabel, isApproxBirth, preciserBirth } from './birth';

describe('nacimiento aproximado', () => {
  it('la edad con solo el año o mes y año', () => {
    expect(ageOn('2022', '2026-12-27')).toBe(4);
    expect(ageOn('2022-12', '2026-11-30')).toBe(3);
    expect(ageOn('2022-03-14', '2026-03-13')).toBe(3);
  });
  it('«2022» y «2022-03-14» no se contradicen; «2021» y «2022-03» sí', () => {
    expect(birthCompatible('2022', '2022-03-14')).toBe(true);
    expect(birthCompatible('2022-03-14', '2022-03')).toBe(true);
    expect(birthCompatible('2021', '2022-03')).toBe(false);
    expect(birthCompatible('2022-03-14', '2022-03-15')).toBe(false);
    expect(birthCompatible(null, '2022')).toBe(true);
    expect(preciserBirth('2022', '2022-03-14')).toBe('2022-03-14');
    expect(preciserBirth('2022-03', null)).toBe('2022-03');
  });
  it('se muestra con lo que se sabe', () => {
    expect(isApproxBirth('2022')).toBe(true);
    expect(isApproxBirth('2022-03')).toBe(true);
    expect(isApproxBirth('2022-03-14')).toBe(false);
    expect(birthLabel('2022', 'es-AR')).toBe('2022');
    expect(birthLabel('2022-03', 'es-AR')).toBe('3/2022');
    expect(birthLabel('2022-03-14', 'es-AR')).toBe('14/3/2022');
  });
});
