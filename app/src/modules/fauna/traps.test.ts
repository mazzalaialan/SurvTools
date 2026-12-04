import { describe, expect, it } from 'vitest';
import raw from './traps-AR.json';
import rawEn from './traps-en.json';
import rawPt from './traps-pt.json';
import { trapsFor, type TrapsData } from './traps';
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

  it('Chile: su ley (Ley 19.473 y el reglamento, que prohíbe las trampas) y sus animales en lugar de los de Argentina; las trampas, sin la vizcacha (allá está protegida)', () => {
    const cl = trapsFor(data, 'CL');
    const law = cl.law.map((i) => i.text).join(' ');
    expect(law).toMatch(/19\.473/);
    expect(law).toMatch(/art\. 25/);
    expect(law).not.toMatch(/22\.421/);
    expect(cl.notice).toMatch(/Chile/);
    expect(cl.animals.never.map((i) => i.text).join(' ')).toMatch(/coipo/);
    // Las trampas no nombran a la vizcacha como presa, en ningún idioma; cada reemplazo encuentra su texto de Argentina.
    for (const d of [data, rawEn as unknown as TrapsData, rawPt as unknown as TrapsData]) {
      const c = trapsFor(d, 'CL');
      const all = JSON.stringify([c.signs, c.bait, c.traps.map(({ name, target, where, steps, cautions }) => [name, target, where, steps, cautions])]);
      expect(all).not.toMatch(/vi[sz]cach/i);
      expect(c.traps.flatMap((x) => x.species ?? [])).not.toContain('vizcacha');
      const original = JSON.stringify([d.signs, d.bait, d.traps]);
      for (const k of Object.keys(d.countries!.CL!.texts!)) expect(original, k).toContain(JSON.stringify(k).slice(1, -1));
    }
    expect(cl.traps.find((x) => x.id === 'foso')!.species).toEqual(['conejo-europeo']);
    // Argentina sigue igual.
    expect(JSON.stringify(data.traps)).toMatch(/vizcacha/);
    const ids = new Set(data.sources.map((s) => s.id));
    for (const i of [...cl.law, ...cl.animals.ok, ...cl.animals.never]) for (const s of i.src) expect(ids.has(s), s).toBe(true);
    // Un país sin datos propios ve los de Argentina.
    expect(trapsFor(data, 'UY')).toBe(data);
  });

  // Los 5 dibujos, aprobados por vikarg-critico-dibujos (como en Fuego).
  it('cada trampa tiene su dibujo', () => {
    expect(data.traps.map((x) => x.id).filter((id) => !hasTrapFigure(id))).toEqual([]);
  });
});
