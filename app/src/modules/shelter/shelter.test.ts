import { describe, expect, it } from 'vitest';
import raw from './shelter-AR.json';
import { byAuthor, KINDS, type ShelterData } from './shelter';
import { hasShelterFigure } from './ShelterFigure';
import { KNOT_BY_ID } from '@/modules/knots/knots';
import { criticalSnow } from './ShelterPages';

const data = raw as unknown as ShelterData;

describe('Refugios', () => {
  it('los datos: refugios con pasos, fuentes y autores que existen, y nudos que están en la app', () => {
    expect(data.tarp.length).toBeGreaterThanOrEqual(10);
    expect(data.snow.length).toBeGreaterThanOrEqual(4);
    expect(data.other.length).toBeGreaterThanOrEqual(3);
    const ids = new Set(data.sources.map((s) => s.id));
    const authors = new Set(data.authors.map((a) => a.id));
    for (const k of KINDS)
      for (const x of data[k]) {
        expect(x.steps.length, x.id).toBeGreaterThan(0);
        for (const s of x.src) expect(ids.has(s), `${x.id}: ${s}`).toBe(true);
        if (x.author) expect(authors.has(x.author), `${x.id}: ${x.author}`).toBe(true);
        expect(x, 'la descripción para el ilustrador no va en la app').not.toHaveProperty('drawing');
      }
    for (const k of data.tarpBasics.knots) expect(KNOT_BY_ID.has(k.knot), k.knot).toBe(true);
    expect(data.snowSafety.length).toBeGreaterThan(0);
  });

  it('el JJ Shelter 2 está y le agradece a su autor (decisión del dueño)', () => {
    const jj = data.tarp.find((x) => /jj/i.test(x.id));
    expect(jj?.author).toBeTruthy();
    const thanks = byAuthor(data).find((a) => a.author.id === jj!.author);
    expect(thanks?.shelters.map((s) => s.shelter.id)).toContain(jj!.id);
  });

  it('cada refugio tiene su dibujo', () => {
    const missing = KINDS.flatMap((k) => data[k].map((x) => x.id)).filter((id) => !hasShelterFigure(id));
    expect(missing).toEqual([]);
  });

  it('los tres puntos críticos de la nieve (siempre a la vista): ventilar, nunca fuego adentro y avalanchas', () => {
    const [vent, fire, aval] = criticalSnow(data).map((x) => x.text);
    expect(vent).toMatch(/^Ventilación/);
    expect(fire).toMatch(/fuego/);
    expect(aval).toMatch(/^Avalanchas/);
  });
});
