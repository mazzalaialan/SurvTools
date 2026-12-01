import { describe, expect, it } from 'vitest';
import raw from './traps-AR.json';
import type { TrapsData } from './traps';
import { hasTrapFigure } from './TrapFigure';

const data = raw as unknown as TrapsData;

describe('trampas de supervivencia', () => {
  it('cada trampa con pasos y piezas, fuentes que existen, y el aviso y la ley a la vista', () => {
    expect(data.traps.length).toBeGreaterThanOrEqual(5);
    const ids = new Set(data.sources.map((s) => s.id));
    for (const x of data.traps) {
      expect(x.steps.length, x.id).toBeGreaterThan(0);
      expect(x.parts.length, x.id).toBeGreaterThan(0);
      for (const s of x.src) expect(ids.has(s), `${x.id}: ${s}`).toBe(true);
    }
    expect(data.notice.length).toBeGreaterThan(20);
    expect(data.law.some((i) => i.conf === 'oficial')).toBe(true);
    // Salud: el hantavirus (roedores) tiene que estar, es lo más grave.
    expect(data.health.map((i) => i.text).join(' ')).toMatch(/hantavirus/i);
  });

  // Los 5 dibujos, aprobados por vikarg-critico-dibujos (como en Fuego).
  it('cada trampa tiene su dibujo', () => {
    expect(data.traps.map((x) => x.id).filter((id) => !hasTrapFigure(id))).toEqual([]);
  });
});
