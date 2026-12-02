import { describe, expect, it } from 'vitest';
import raw from './shelter-AR.json';
import { KINDS, type ShelterData } from './shelter';
import { hasShelterFigure } from './ShelterFigure';
import { KNOT_BY_ID } from '@/modules/knots/knots';
import { criticalSnow } from './ShelterPages';
import { hasAnchorFigure } from './AnchorFigure';
import { ANCHOR_BY_ID } from '@/modules/knots/anchors';
import en from './shelter-en.json';
import pt from './shelter-pt.json';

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
    // Cada nudo de un refugio enlaza a su ficha de Cabuyería (pedido del dueño): tiene que existir.
    for (const k of KINDS) for (const x of data[k]) for (const n of x.knotIds ?? []) expect(KNOT_BY_ID.has(n), `${x.id}: ${n}`).toBe(true);
    // Todo refugio con tarp usa algún nudo.
    for (const x of data.tarp) expect(x.knotIds?.length, x.id).toBeGreaterThan(0);
    expect(data.snowSafety.length).toBeGreaterThan(0);
  });

  it('el JJ Shelter 2 le agradece a su autor y cada autor está en algún refugio (decisión del dueño: sin pantalla aparte)', () => {
    const jj = data.tarp.find((x) => x.id === 'jj-shelter-2');
    expect(data.authors.find((a) => a.id === jj?.author)?.url).toMatch(/youtube/);
    const used = new Set(KINDS.flatMap((k) => data[k].flatMap((x) => [x.author, ...(x.credits ?? [])])));
    for (const a of data.authors) expect(used.has(a.id), a.id).toBe(true);
    // Los tres JJ Shelter (pedido del dueño), cada uno con el enlace a su propio video; el diamante cerrado acredita a JJ.
    for (const id of ['jj-shelter-1', 'jj-shelter-2', 'jj-shelter-3']) {
      const x = data.tarp.find((y) => y.id === id);
      expect(x?.author, id).toBe('jj');
      expect(x?.original, id).toMatch(/youtube\.com\/watch/);
    }
    expect(data.tarp.find((y) => y.id === 'diamante-cerrado')?.credits).toContain('jj');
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

  it('anclajes para el refugio: seguridad, ángulo, los cuatro terrenos, fuentes, nudos y enlaces a Cabuyería que existen, y los 4 dibujos', () => {
    const a = data.anchors;
    expect(a.safety.length).toBeGreaterThan(0);
    expect(a.angle.text).toMatch(/90°/);
    expect(a.terrains.map((x) => x.id)).toEqual(['snow', 'ground', 'rock', 'other']);
    const ids = new Set(data.sources.map((s) => s.id));
    const all = a.terrains.flatMap((x) => x.anchors);
    expect(all.length).toBeGreaterThanOrEqual(20);
    for (const x of [...a.safety, a.angle, ...all]) {
      expect(x.src.length).toBeGreaterThan(0);
      for (const s of x.src) expect(ids.has(s), s).toBe(true);
    }
    for (const x of all) {
      for (const n of x.knots ?? []) expect(KNOT_BY_ID.has(n), `${x.id}: ${n}`).toBe(true);
      if (x.see) expect(ANCHOR_BY_ID.has(x.see), `${x.id}: ${x.see}`).toBe(true);
    }
    const figs = all.map((x) => x.figure).filter(Boolean);
    expect(figs.sort()).toEqual(['rock-tie', 'snow-deadman', 'snow-t', 'stake-angle']);
    for (const f of figs) expect(hasAnchorFigure(f!), f).toBe(true);
    // En la roca suelta va la cruz de «no» del dibujo (decisión del dueño): no hay un paso de atado «en cruz».
    expect(JSON.stringify(all.find((x) => x.id === 'roca-atar-piedra-grande'))).not.toMatch(/paquete/);
    // Las traducciones tienen los mismos anclajes, con los mismos nudos y enlaces.
    for (const tr of [en, pt] as unknown as ShelterData[]) {
      const t2 = tr.anchors.terrains.flatMap((x) => x.anchors);
      expect(t2.map((x) => [x.id, x.knots, x.see, x.figure])).toEqual(all.map((x) => [x.id, x.knots, x.see, x.figure]));
    }
  });
});
