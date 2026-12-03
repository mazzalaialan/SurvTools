import { describe, expect, it } from 'vitest';
import { fecalMapPoints, fecalPoints, type FecalPoint, type FecalSet } from './fecal';

const pt = (over: Partial<FecalPoint>): FecalPoint => ({
  municipio: 'Florianópolis',
  punto: 'Praia X, Ponto 01',
  lat: -27.5,
  lon: -48.4,
  level: 'IMPROPIA',
  text: 'IMPRÓPRIO',
  date: '2026-11-27',
  ...over,
});
const NOW = Date.parse('2026-12-03T12:00:00-03:00');

describe('bacterias fecales en el mapa', () => {
  it('junta las fuentes con su origen', () => {
    const set: FecalSet = { ima: { source: 's', viewer: 'v', fetchedAt: '', points: [pt({})] }, iat: null, montevideo: { source: 's', viewer: 'v', fetchedAt: '', points: [pt({ municipio: 'Montevideo' })] } };
    expect(fecalPoints(set).map((p) => p.src)).toEqual(['ima', 'montevideo']);
    expect(fecalPoints(null)).toEqual([]);
  });
  it('muestra aptas y no aptas con dato de hasta 14 días; sin fecha o vencida, no', () => {
    const pts = [
      { ...pt({}), src: 'ima' as const },
      { ...pt({ level: 'PROPIA', text: 'PRÓPRIO' }), src: 'ima' as const },
      { ...pt({ date: '2026-11-01' }), src: 'ima' as const },
      { ...pt({ date: null }), src: 'iat' as const },
      { ...pt({ date: '2026-12-02', validUntil: '2026-12-02T23:00:00.000Z' }), src: 'montevideo' as const },
      { ...pt({ date: '2026-12-03', validUntil: '2026-12-03T23:00:00.000Z' }), src: 'montevideo' as const },
    ];
    const shown = fecalMapPoints(pts, NOW);
    expect(shown.map((p) => `${p.src}:${p.level}:${p.date}`)).toEqual(['ima:IMPROPIA:2026-11-27', 'ima:PROPIA:2026-11-27', 'montevideo:IMPROPIA:2026-12-03']);
  });
});
