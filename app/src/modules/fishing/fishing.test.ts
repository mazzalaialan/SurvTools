import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { nthWeekday, releaseActive, rulesExpired, distanceToSector, isStale, seasonStatus, sectorsInZone, sectorsNear, sectorsWithSpecies, speciesClosedUntil, speciesInZone, waters, zoneNear, type FishData, type FishSector } from './fishing';

const sector = (id: string, water: string, coords: [number, number][], species: string[]): FishSector => ({
  id,
  region: 'neuquen',
  water,
  name: `tramo ${id}`,
  geometry: { type: 'LineString', coordinates: coords },
  species: species.map((s) => ({ id: s })),
  source: 'prueba',
});

const lago: FishSector = {
  id: 'lago',
  region: 'neuquen',
  water: 'Lago Prueba',
  name: 'todo el lago',
  geometry: { type: 'Polygon', coordinates: [[[-71, -40], [-70.9, -40], [-70.9, -40.1], [-71, -40.1], [-71, -40]]] },
  species: [{ id: 'perca' }],
  source: 'prueba',
};

const data: FishData = {
  version: 1,
  generatedAt: '2026-11-23',
  sources: [],
  species: [],
  regions: [{ id: 'neuquen', name: 'Neuquén', source: 'prueba', season: { from: '11-01', to: '05-01' } }],
  sectors: [sector('a', 'Río Chimehuin', [[-71.2, -39.9], [-71.1, -39.95]], ['arcoiris', 'marron']), sector('b', 'Río Aluminé', [[-70.9, -39.2], [-70.8, -39.3]], ['arcoiris']), lago],
};

describe('pesca: temporada', () => {
  const s = { from: '11-01', to: '05-01' };
  it('una temporada que cruza el año está abierta en enero y dice hasta cuándo', () => {
    const r = seasonStatus(s, new Date(2026, 0, 15));
    expect(r.state).toBe('open');
    expect(r.state === 'open' && r.until?.toDateString()).toBe(new Date(2026, 4, 1).toDateString());
  });
  it('en noviembre ya abrió (hasta mayo del año siguiente)', () => {
    const r = seasonStatus(s, new Date(2026, 10, 23));
    expect(r.state === 'open' && r.until?.toDateString()).toBe(new Date(2027, 4, 1).toDateString());
  });
  it('en julio está en veda y dice cuándo abre', () => {
    const r = seasonStatus(s, new Date(2026, 6, 10));
    expect(r.state).toBe('closed');
    expect(r.state === 'closed' && r.from?.toDateString()).toBe(new Date(2026, 10, 1).toDateString());
  });
  it('el último día cuenta como abierto', () => {
    expect(seasonStatus(s, new Date(2026, 4, 1, 18)).state).toBe('open');
    expect(seasonStatus(s, new Date(2026, 4, 2)).state).toBe('closed');
  });
  it('temporada con años fijos y todo el año', () => {
    expect(seasonStatus({ from: '2025-11-01', to: '2026-05-01' }, new Date(2026, 6, 1)).state).toBe('closed');
    expect(seasonStatus({ allYear: true }).state).toBe('open');
    expect(seasonStatus(undefined).state).toBe('unknown');
  });
});

describe('pesca: búsquedas', () => {
  it('tramos por especie y ríos agrupados', () => {
    expect(sectorsWithSpecies(data, 'arcoiris').map((s) => s.id)).toEqual(['a', 'b']);
    expect(waters(data).map((w) => w.water)).toEqual(['Lago Prueba', 'Río Aluminé', 'Río Chimehuin']);
  });
  it('distancia a un tramo de río y dentro de un lago', () => {
    // A unos 1,1 km al norte del primer punto del Chimehuin.
    expect(distanceToSector([-71.2, -39.89], data.sectors[0]!)).toBeGreaterThan(1000);
    expect(distanceToSector([-71.2, -39.89], data.sectors[0]!)).toBeLessThan(1200);
    expect(distanceToSector([-70.95, -40.05], lago)).toBe(0);
  });
  it('tramos cerca de un punto, del más cercano al más lejano', () => {
    const near = sectorsNear(data, [-71.15, -39.93], 50_000);
    expect(near[0]!.sector.id).toBe('a');
    expect(near.map((n) => n.sector.id)).not.toContain('b');
  });
  it('avisa con datos de más de un año', () => {
    expect(isStale(data, new Date(2026, 11, 1))).toBe(false);
    expect(isStale(data, new Date(2028, 0, 1))).toBe(true);
  });
});

describe('pesca: zonas y vedas por especie', () => {
  const zoned: FishData = {
    ...data,
    zones: [{ id: 'patagonia', name: { es: 'Patagonia' } }, { id: 'litoral', name: { es: 'Litoral' } }],
    regions: [{ id: 'neuquen', name: 'Neuquén', zone: 'patagonia', source: 'x' }, { id: 'lit-santa-fe', name: 'Santa Fe', zone: 'litoral', source: 'x' }],
    species: [{ id: 'arcoiris', scientific: '', native: false, name: { es: 'Trucha' } }, { id: 'dorado', scientific: '', native: true, name: { es: 'Dorado' } }],
    sectors: [...data.sectors, { ...sector('p', 'Río Paraná', [[-60.6, -31.6], [-60.5, -31.8]], ['dorado']), region: 'lit-santa-fe' }],
  };
  it('cada zona con sus tramos y sus peces', () => {
    expect(sectorsInZone(zoned, 'litoral').map((s) => s.id)).toEqual(['p']);
    expect(speciesInZone(zoned, 'litoral').map((s) => s.id)).toEqual(['dorado']);
    expect(speciesInZone(zoned, 'patagonia').map((s) => s.id)).toEqual(['arcoiris']);
  });
  it('la zona del lugar es la del tramo más cercano', () => {
    expect(zoneNear(zoned, [-60.52, -31.74])).toBe('litoral');
    expect(zoneNear(zoned, [-71.1, -39.9])).toBe('patagonia');
  });
  it('lejos de todo tramo no hay zona del lugar (se ven todas)', () => {
    expect(zoneNear(zoned, [-60.52, -31.74], 50_000)).toBe('litoral');
    expect(zoneNear(zoned, [-20, 10], 50_000)).toBeNull();
  });
  it('veda anual de una especie (surubí del 1/11 al 31/12)', () => {
    expect(speciesClosedUntil({ id: 's', closures: [{ from: '11-01', to: '12-31' }] }, new Date(2026, 10, 24))?.getMonth()).toBe(11);
    expect(speciesClosedUntil({ id: 's', closures: [{ from: '11-01', to: '12-31' }] }, new Date(2026, 1, 1))).toBeNull();
  });
});

describe('pesca: reglas por fecha', () => {
  it('devolución obligatoria desde una fecha', () => {
    const sp = { id: 'arcoiris', limit: 1, releaseFrom: '2027-05-02' };
    expect(releaseActive(sp, new Date(2027, 4, 1))).toBe(false);
    expect(releaseActive(sp, new Date(2027, 4, 2))).toBe(true);
  });
  it('temporada con un período extra (octubre)', () => {
    const season = { from: '2026-11-01', to: '2027-05-31', also: [{ from: '2027-10-01', to: '2027-10-31' }] };
    expect(seasonStatus(season, new Date(2027, 6, 1)).state).toBe('closed');
    const st = seasonStatus(season, new Date(2027, 6, 1));
    expect(st.state === 'closed' && st.from?.getMonth()).toBe(9);
    expect(seasonStatus(season, new Date(2027, 9, 15)).state).toBe('open');
  });
});

describe('pesca: fechas por regla y temporada por especie (Chile)', () => {
  it('calcula el n-ésimo día de la semana del mes', () => {
    // 2026-27: del 13-11-2026 (2.º viernes) al 2-5-2027 (1.er domingo), según la planilla de Sernapesca.
    expect(nthWeekday('11-fri2', 2026)).toEqual(new Date(2026, 10, 13));
    expect(nthWeekday('05-sun1', 2027)).toEqual(new Date(2027, 4, 2));
    // Ñuble y Biobío: 3.er viernes de octubre (16-10-2026, Res. Ex. 2347/2025); Los Ríos: último domingo de mayo (30-5-2027, Res. Ex. 04/2024).
    expect(nthWeekday('10-fri3', 2026)).toEqual(new Date(2026, 9, 16));
    expect(nthWeekday('05-sunL', 2027)).toEqual(new Date(2027, 4, 30));
    expect(nthWeekday('11-01', 2026)).toBeNull();
  });
  it('temporada con regla que cruza el año', () => {
    const season = { from: '11-fri2', to: '05-sun1' };
    expect(seasonStatus(season, new Date(2026, 10, 12)).state).toBe('closed');
    expect(seasonStatus(season, new Date(2026, 10, 13)).state).toBe('open');
    const st = seasonStatus(season, new Date(2027, 0, 10));
    expect(st.state === 'open' && st.until).toEqual(new Date(2027, 4, 2));
    expect(seasonStatus(season, new Date(2027, 4, 3)).state).toBe('closed');
  });
  it('la temporada propia de la especie pone la veda', () => {
    const pejerrey = { id: 'pejerrey-chileno', limit: 15, season: { from: '12-16', to: '08-15' } };
    expect(speciesClosedUntil(pejerrey, new Date(2026, 9, 1))).toEqual(new Date(2026, 11, 16));
    expect(speciesClosedUntil(pejerrey, new Date(2027, 0, 1))).toBeNull();
  });
  it('períodos de solo devolución que se repiten cada año', () => {
    const sp = { id: 'trucha-arcoiris', limit: 3, releaseWindows: [{ from: '10-12', to: '11-09' }, { from: '04-02', to: '05-06' }] };
    expect(releaseActive(sp, new Date(2026, 9, 20))).toBe(true);
    expect(releaseActive(sp, new Date(2026, 11, 20))).toBe(false);
    expect(releaseActive(sp, new Date(2027, 3, 10))).toBe(true);
  });
});

describe('pesca: vencimiento de la norma', () => {
  it('pasada la vigencia, la norma cargada no vale', () => {
    expect(rulesExpired({ validUntil: '2027-10-31' }, new Date(2027, 9, 31, 12))).toBe(false);
    expect(rulesExpired({ validUntil: '2027-10-31' }, new Date(2027, 10, 1))).toBe(true);
    expect(rulesExpired({}, new Date(2030, 0, 1))).toBe(false);
  });
});

describe('pesca: paquete de Chile', () => {
  const pack = JSON.parse(readFileSync(new URL('../../../public/data/fish-CL.json', import.meta.url), 'utf8')) as FishData;

  it('la zona del lugar es la región (Santiago, Puerto Montt, Coyhaique, Punta Arenas, Arica)', () => {
    expect(zoneNear(pack, [-70.65, -33.45])).toBe('metropolitana');
    expect(zoneNear(pack, [-72.94, -41.47])).toBe('los-lagos');
    expect(zoneNear(pack, [-72.07, -45.57])).toBe('aysen');
    expect(zoneNear(pack, [-70.91, -53.16])).toBe('magallanes');
    expect(zoneNear(pack, [-70.31, -18.48])).toBe('arica-y-parinacota');
  });

  it('cada región tiene la licencia de Sernapesca y cada costa su tramo de mar', () => {
    expect(pack.regions.every((r) => r.permit?.buyUrl?.includes('sernapesca'))).toBe(true);
    const mar = pack.sectors.filter((s) => s.marine);
    expect(mar.length).toBe(15);
    expect(mar.every((s) => s.species.length > 5)).toBe(true);
    expect(pack.shellfish?.redTide.status.some((s) => s.jurisdiction === 'Los Lagos')).toBe(true);
  });

  it('las AMERB, las áreas protegidas y las caletas van en su capa, no como tramos', () => {
    const items = pack.areas?.items ?? [];
    const kinds = new Set(items.map((a) => a.kind));
    expect([...kinds].sort()).toEqual(['amerb', 'caleta', 'multiuse', 'park', 'reserve']);
    // Cada tipo tiene su texto; en el parque marino no se pesca.
    for (const k of kinds) expect(pack.areas!.kinds[k]?.text.length).toBeGreaterThan(50);
    expect(pack.areas!.kinds.park?.closed).toBe(true);
    // Cada caleta lleva al tramo de costa de su región, que existe.
    const caletas = items.filter((a) => a.kind === 'caleta');
    expect(caletas.length).toBeGreaterThan(400);
    expect(caletas.every((c) => c.geometry.type === 'Point' && pack.sectors.some((s) => s.id === c.sector && s.marine))).toBe(true);
    // Sin Rapa Nui ni Juan Fernández (como los tramos de mar).
    const lon = (a: (typeof items)[number]) => (a.geometry.type === 'Point' ? a.geometry.coordinates[0] : a.geometry.coordinates[0]![0]![0]);
    expect(items.every((a) => lon(a) > -76)).toBe(true);
    expect(pack.sectors.some((s) => s.id.startsWith('caleta') || s.id.startsWith('amerb'))).toBe(false);
  });
});
