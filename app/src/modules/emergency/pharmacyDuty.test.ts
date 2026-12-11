import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dutyDate, dutyItems, dutyLayer, dutyNow, dutyUnplaced, loadDutyToday, mergeDuty, nextDutyChange, schemeAt, schemesAt, turnOn, withOsm24, type DutyData, type DutyScheme } from './pharmacyDuty';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

// Como el turnero 2026 de Rosario: 26 turnos, el 1 de enero es el turno 2.
const scheme: DutyScheme = {
  id: 'rosario',
  city: 'Rosario',
  center: { lat: -32.9468, lon: -60.6393 },
  radiusKm: 15,
  calendar: '2026',
  validFrom: '2026-01-01',
  validTo: '2026-12-31',
  changeHour: 8,
  source: 'Colegio',
  sourceUrl: 'https://example.org',
  cycle: { length: 26, refDate: '2026-01-01', refTurn: 2 },
  turns: Array.from({ length: 26 }, (_, i) => [{ name: `Turno ${i + 1}`, address: 'Calle 1', lat: -32.95, lon: -60.64 }]),
  allDay: [
    { name: 'Siempre', address: 'Calle 2', lat: -32.9, lon: -60.6 },
    { name: 'Turno 1', address: 'Calle 1' },
  ],
};

describe('farmacias de turno', () => {
  it('arma la capa del mapa: de turno y 24 horas ubicadas, sin repetir', () => {
    const other: DutyScheme = { ...scheme, id: 'vecina', city: 'Vecina', changeHour: 8.5, turns: [[{ name: 'Siempre', address: 'Calle 2', lat: -32.9, lon: -60.6 }, { name: 'Sin ubicar', address: 'Calle 3' }]], cycle: { length: 1, refDate: '2026-01-01', refTurn: 1 }, allDay: [] };
    const nows = [dutyNow(scheme, at(2026, 12, 6)), dutyNow(other, at(2026, 12, 6))].filter((d) => d !== null);
    const fc = dutyLayer(nows);
    expect(fc.features.map((f) => [f.properties.name, f.properties.allDay, f.properties.scheme])).toEqual([
      ['Turno 3', false, 'rosario'],
      // De turno en la vecina antes que 24 horas en Rosario: se dibuja una vez, como de turno.
      ['Siempre', false, 'vecina'],
    ]);
    expect(fc.features[0]!.geometry.coordinates).toEqual([-60.64, -32.95]);
    expect(dutyUnplaced(nows)).toBe(1);
    expect(nextDutyChange(nows)).toEqual(new Date(2026, 11, 7, 8));
    expect(nextDutyChange([])).toBeNull();
  });

  it('calcula el turno con el ciclo, igual que la tabla del turnero', () => {
    expect(turnOn(scheme, '2026-01-01')).toBe(2);
    expect(turnOn(scheme, '2026-01-25')).toBe(26);
    expect(turnOn(scheme, '2026-01-26')).toBe(1);
    expect(turnOn(scheme, '2026-11-08')).toBe(1);
    expect(turnOn(scheme, '2026-12-04')).toBe(1);
    expect(turnOn(scheme, '2026-12-31')).toBe(2);
    // Fuera del período sigue contando (en ambos sentidos).
    expect(turnOn(scheme, '2027-01-01')).toBe(3);
    expect(turnOn(scheme, '2025-12-31')).toBe(1);
  });

  it('con la lista de días, usa la lista', () => {
    expect(turnOn({ days: { '2026-12-06': 7 } }, '2026-12-06')).toBe(7);
    expect(turnOn({ days: { '2026-12-06': 7 } }, '2026-12-07')).toBeNull();
  });

  it('los días que el calendario se aparta del ciclo usan su turno especial', () => {
    const e = { ...scheme, exceptions: { '2026-12-25': 27 }, turns: [...scheme.turns, [{ name: 'Feriado', address: 'Calle 9' }]] };
    expect(turnOn(e, '2026-12-25')).toBe(27);
    expect(turnOn(e, '2026-12-26')).toBe(turnOn(scheme, '2026-12-26'));
    expect(dutyNow(e, at(2026, 12, 26, 7))!.pharmacies.map((p) => p.name)).toEqual(['Feriado']);
  });

  it('con turno de 8 a 24 (San Luis), de 0 a 8 no hay de turno: solo las de 24 horas', () => {
    const sl = { ...scheme, endHour: 24 };
    const day = dutyNow(sl, at(2026, 12, 12, 23))!;
    expect(day.closed).toBeUndefined();
    expect(day.until).toEqual(new Date(2026, 11, 13, 0));
    const night = dutyNow(sl, at(2026, 12, 13, 1))!;
    expect(night.closed).toBe(true);
    expect(night.pharmacies).toEqual([]);
    // El próximo cambio es cuando empieza el turno siguiente.
    expect(night.until).toEqual(new Date(2026, 11, 13, 8));
    expect(dutyItems(night, -32.95, -60.64).every((p) => p.allDay)).toBe(true);
    // Sin farmacias de 24 horas no hay nada que mostrar.
    expect(dutyNow({ ...sl, allDay: [] }, at(2026, 12, 13, 1))).toBeNull();
    expect(dutyNow({ ...sl, allDay: [] }, at(2026, 12, 13, 8))!.turn).toBe(turnOn(scheme, '2026-12-13'));
  });

  it('antes de las 8 sigue el turno del día anterior', () => {
    expect(dutyDate(scheme, at(2026, 12, 6, 7))).toBe('2026-12-05');
    expect(dutyDate(scheme, at(2026, 12, 6, 8))).toBe('2026-12-06');
    expect(dutyDate(scheme, at(2026, 1, 1, 3))).toBe('2025-12-31');
  });

  it('con cambio a las 8:30, a las 8:15 sigue el turno anterior', () => {
    const h = { ...scheme, changeHour: 8.5 };
    expect(dutyDate(h, new Date(2026, 11, 6, 8, 15))).toBe('2026-12-05');
    expect(dutyDate(h, new Date(2026, 11, 6, 8, 30))).toBe('2026-12-06');
    expect(dutyNow(h, new Date(2026, 11, 6, 9))!.until).toEqual(new Date(2026, 11, 7, 8, 30));
  });

  it('dice hasta cuándo rige y si el calendario venció', () => {
    const d = dutyNow(scheme, at(2026, 12, 6, 7))!;
    expect(d.date).toBe('2026-12-05');
    expect(d.turn).toBe(2);
    expect(d.until).toEqual(new Date(2026, 11, 6, 8));
    expect(d.expired).toBe(false);
    expect(dutyNow(scheme, at(2027, 1, 2))!.expired).toBe(true);
  });

  it('elige el calendario que cubre el lugar', () => {
    const data: DutyData = { country: 'AR', generatedAt: '2026-12-06', source: '', schemes: [scheme] };
    expect(schemeAt(data, -32.95, -60.66)?.id).toBe('rosario');
    expect(schemeAt(data, -34.6, -58.4)).toBeNull();
    expect(schemeAt(null, -32.95, -60.66)).toBeNull();
  });

  it('junta las de turno y las de 24 horas, sin repetir y por distancia', () => {
    const items = dutyItems(dutyNow(scheme, at(2026, 11, 8))!, -32.95, -60.64);
    expect(items.map((i) => [i.name, i.allDay])).toEqual([
      ['Turno 1', false],
      ['Siempre', true],
    ]);
    expect(items[0]?.distance).toBeLessThan(1);
  });

  it('el archivo de la app trae Rosario completo', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const r = data.schemes.find((s) => s.id === 'rosario')!;
    expect(r.turns).toHaveLength(26);
    expect(r.cycle).toEqual({ length: 26, refDate: '2026-01-01', refTurn: 2 });
    expect(r.turns.every((t) => t.length >= 10)).toBe(true);
    expect(r.allDay.length).toBeGreaterThanOrEqual(15);
    const all = [...r.turns.flat(), ...r.allDay];
    // Casi todas ubicadas (Georef), y todas con nombre y dirección.
    expect(all.filter((p) => p.lat != null).length / all.length).toBeGreaterThan(0.85);
    expect(all.every((p) => p.name && p.address)).toBe(true);
  });

  it('el archivo de la app trae Hurlingham: 8 grupos, el del 6/12/2026 coincide con el Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const h = data.schemes.find((s) => s.id === 'hurlingham')!;
    expect(h.turns).toHaveLength(8);
    expect(h.inferred).toBe(true);
    expect(h.changeHour).toBe(8.5);
    const d = dutyNow(h, at(2026, 12, 6))!;
    expect(d.pharmacies.map((p) => p.name).sort()).toEqual(['Farmacia Behigo', 'Farmacia Campagnolo', 'Farmacia Moreno']);
    expect(schemeAt(data, -34.58818, -58.62626)?.id).toBe('hurlingham');
    expect(schemeAt(data, -32.95, -60.66)?.id).toBe('rosario');
  });

  it('el oeste del conurbano: el 10/12/2026 cada localidad da las mismas que la lista del día del Colegio de Morón', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const names = (id: string) => {
      const d = dutyNow(data.schemes.find((s) => s.id === id)!, at(2026, 12, 10))!;
      return [...d.pharmacies, ...d.scheme.allDay].map((p) => p.name.toLowerCase());
    };
    const has = (id: string, want: string[]) => want.forEach((w) => expect(names(id).some((n) => n.includes(w))).toBe(true));
    has('castelar', ['romero', 'nijul']);
    has('haedo', ['haedo', 'minella']);
    has('moron', ['cores', 'toscano', 'cravenna']);
    has('ituzaingo', ['gabilondo', 'gonzalez', 'sampedro', '24 hs', 'nuevo puente']);
    has('villa-tesei', ['principal tesei', 'dia y noche']);
    expect(names('hurlingham').sort()).toEqual(['farmacia amoroso', 'farmacia battaglia', 'farmacia brussolo']);
    // Castelar: 18 grupos de una farmacia y NIJUL (en todos los grupos) como de 24 horas.
    const c = data.schemes.find((s) => s.id === 'castelar')!;
    expect(c.turns).toHaveLength(18);
    expect(c.allDay.map((p) => p.name)).toEqual(['Farmacia NIJUL 24HS S.C.S.']);
    // El ciclo sigue después de fin de año sin aviso de vencido.
    expect(dutyNow(c, at(2027, 1, 15))!.expired).toBe(false);
  });

  it('en el límite de dos localidades junta las de turno de las dos, con su localidad', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    // Entre Castelar y Morón.
    const here = { lat: -34.652, lon: -58.632 };
    const ids = schemesAt(data, here.lat, here.lon).map((s) => s.id);
    expect(ids).toContain('castelar');
    expect(ids).toContain('moron');
    const nows = schemesAt(data, here.lat, here.lon).map((s) => dutyNow(s, at(2026, 12, 10))!);
    const items = dutyItems(nows, here.lat, here.lon);
    expect(new Set(items.map((i) => i.city))).toEqual(new Set(nows.map((n) => n.scheme.city)));
    const located = items.filter((i) => i.distance != null).map((i) => i.distance!);
    expect(located).toEqual([...located].sort((a, b) => a - b));
  });

  it('Bahía Blanca: 12 grupos con coordenadas; el 10/12/2026 da el grupo del calendario del Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const b = data.schemes.find((s) => s.id === 'bahia-blanca')!;
    expect(b.turns).toHaveLength(12);
    expect(b.turns.flat().every((p) => p.lat != null && p.lon != null)).toBe(true);
    const d = dutyNow(b, at(2026, 12, 10))!;
    expect(d.pharmacies.map((p) => p.name).sort()).toEqual(
      ['Farmacia ARP', 'Farmacia Cvitanovich', 'Farmacia Del Ángel SCS', 'Farmacia Etchehun', 'Farmacia Grünmann', 'Farmacia del Canal Naposta'].sort(),
    );
    expect(schemeAt(data, -38.7183, -62.2663)?.id).toBe('bahia-blanca');
  });

  it('Tucumán: ciclo de 22 en San Miguel; el 10/12/2026 da las del sitio del Colegio; El Colmenar sigue el ciclo de San Miguel', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const t = data.schemes.find((s) => s.id === 'tucuman')!;
    expect(t.cycle?.length).toBe(22);
    expect(t.changeHour).toBe(8);
    const d = dutyNow(t, at(2026, 12, 10))!;
    expect(d.turn).toBe(2);
    const names = d.pharmacies.map((p) => p.name.toLowerCase());
    for (const w of ['advenir', 'farmas colon', 'maria iii', 'avenida', 'facubel', 'rio sali', 'lujan', 'ganim']) expect(names.some((n) => n.includes(w))).toBe(true);
    // Un mes y medio después sigue el ciclo (el sitio lo confirma día por día hasta febrero de 2027).
    expect(dutyNow(t, at(2027, 1, 31))!.turn).toBe(((2 + 52 - 1) % 22) + 1);
    expect(data.schemes.find((s) => s.id === 'el-colmenar')?.cycle?.length).toBe(22);
    expect(data.schemes.find((s) => s.id === 'aguilares')?.cycle?.length).toBe(15);
    expect(schemeAt(data, -26.8303, -65.2038)?.id).toBe('tucuman');
  });

  it('Tandil: ciclo de 13 de 8:30 a 8:30; el 10/12/2026 da las del calendario de FarmaTurno', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const t = data.schemes.find((s) => s.id === 'tandil')!;
    expect(t.cycle?.length).toBe(13);
    expect(t.changeHour).toBe(8.5);
    const names = (d: Date) => dutyNow(t, d)!.pharmacies.map((p) => p.name.toLowerCase()).sort();
    expect(names(at(2026, 12, 10))).toEqual(['farmacia brasil', 'farmacia de la sierra s.c.s.', 'farmacia nova farma', 'farmacia roveda']);
    // El 23/12, una vuelta después, el mismo grupo; el 11/12, el siguiente.
    expect(names(at(2026, 12, 23))).toEqual(names(at(2026, 12, 10)));
    expect(names(at(2026, 12, 11))).toEqual(['farmacia alperin', 'farmacia avenida', 'farmacia garbellini', 'farmacia romero']);
    expect(t.turns.slice(0, 13).flat().every((p) => p.phone)).toBe(true);
    expect(schemeAt(data, -37.3217, -59.1332)?.id).toBe('tandil');
  });

  it('San Luis: 15 grupos de 8 a 24; el 12/12/2026 es el grupo A, con las dos permanentes', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const s = data.schemes.find((x) => x.id === 'san-luis')!;
    expect(s.cycle).toEqual({ length: 15, refDate: '2026-01-01', refTurn: 1 });
    expect(s.endHour).toBe(24);
    const d = dutyNow(s, at(2026, 12, 12))!;
    expect(d.turn).toBe(1);
    const names = d.pharmacies.map((p) => p.name);
    for (const n of ['Farmacia Del Sol', 'Farmacia Mas Farma San Luis', 'Farmacia Los Fresnos', 'Farmacia Junín', 'Farmacia Los Alamos', 'Farmacia Farmacity Suc 91']) expect(names).toContain(n);
    // El 11/12 es el grupo O (el último).
    expect(dutyNow(s, at(2026, 12, 11))!.turn).toBe(15);
    // A la 1 de la mañana no hay ninguna de turno (no hay farmacias de 24 horas en el documento).
    expect(dutyNow(s, at(2026, 12, 13, 1))).toBeNull();
  });

  it('San Fernando: ciclo de 17 de 8:30 a 8:30, igual que el turnero del Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const s = data.schemes.find((x) => x.id === 'san-fernando')!;
    expect(s.cycle?.length).toBe(17);
    const names = (d: Date) => dutyNow(s, d)!.pharmacies.map((p) => p.name).sort();
    expect(names(at(2026, 12, 11))).toEqual(['Farmacia Libertador 2200', 'Farmacia Pacheco Virreyes']);
    expect(names(at(2026, 12, 18))).toEqual(['Farmacia Canal San Fdo.', 'Farmacia Iriondo 609']);
    expect(names(at(2027, 1, 5))).toEqual(['Farmacia Contreras', 'Farmacia Martín']);
    expect(dutyNow(s, at(2026, 12, 14))!.pharmacies.map((p) => p.address)).toEqual(['Constitución 1286']);
  });

  it('Santa Fe (12 turnos) y Santo Tomé (9), de 8 a 8, como el afiche de diciembre del Colegio, con las de «solo ese día»', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const sf = data.schemes.find((x) => x.id === 'santa-fe')!;
    const st = data.schemes.find((x) => x.id === 'santo-tome')!;
    expect(sf.cycle?.length).toBe(12);
    expect(st.cycle?.length).toBe(9);
    const names = (s: DutyScheme, d: Date) => dutyNow(s, d)!.pharmacies.map((p) => p.name.replace('Farmacia ', ''));
    // El 11/12 es el undécimo turno (12 farmacias); el 23/12, otra vez.
    expect(names(sf, at(2026, 12, 11))).toHaveLength(12);
    expect(names(sf, at(2026, 12, 11))[0]).toBe('Argenti');
    expect(names(sf, at(2026, 12, 23))).toEqual(names(sf, at(2026, 12, 11)));
    // El 12/12, el duodécimo con Wagner Burgués y Zentner; el 24/12, sin ellas.
    expect(names(sf, at(2026, 12, 12))).toEqual(expect.arrayContaining(['Bonazzola Estefanía', 'Wagner Burgués', 'Zentner']));
    expect(names(sf, at(2026, 12, 24))).not.toContain('Zentner');
    expect(names(sf, at(2026, 12, 24))).toHaveLength(11);
    // Antes de las 8 sigue el del día anterior; el 31/12 es el séptimo y el 1/1/2027, el octavo.
    expect(names(sf, at(2026, 12, 12, 7))).toEqual(names(sf, at(2026, 12, 11)));
    expect(names(sf, at(2026, 12, 31))[0]).toBe('Bolognesi');
    expect(names(sf, at(2027, 1, 1))[0]).toBe('Barrientos');
    expect(names(st, at(2026, 12, 11))).toEqual(['Cirelli', 'Gómez', 'Zimmermann']);
    expect(names(st, at(2026, 12, 31))).toEqual(['Pescetti Julieta', 'Berta', 'Cruz', 'Curado']);
    expect(schemeAt(data, -31.6333, -60.7)?.id).toBe('santa-fe');
    expect(schemeAt(data, -31.663, -60.7618)?.id).toBe('santo-tome');
  });

  it('Zárate (ciclo de 13, con los canjes de diciembre) y Lima (ciclo de 4), de 8:30 a 8:30, como los carteles del Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const z = data.schemes.find((x) => x.id === 'zarate')!;
    const l = data.schemes.find((x) => x.id === 'lima')!;
    expect(z.cycle?.length).toBe(13);
    expect(l.cycle?.length).toBe(4);
    const names = (s: DutyScheme, d: Date) => dutyNow(s, d)!.pharmacies.map((p) => p.name.replace('Farmacia ', ''));
    // Cartel de diciembre de 2026: el 11 Odriozola, Lopez y Pérez Ponsa; el 13 vuelve al grupo del 30/11.
    expect(names(z, at(2026, 12, 11))).toEqual(['Odriozola', 'Lopez', 'Pérez Ponsa']);
    expect(names(z, at(2026, 12, 13))).toEqual(['Galatti', 'Simini', 'Infanti']);
    // Los canjes: el 20, el 24 (dos farmacias) y el 26.
    expect(names(z, at(2026, 12, 20))).toEqual(['Social Española', 'C.R. Salud', 'Justa Lima']);
    expect(names(z, at(2026, 12, 24))).toEqual(['Odriozola', 'Lopez']);
    expect(names(z, at(2026, 12, 26))).toEqual(['Galatti', 'Simini', 'Palacios']);
    expect(names(z, at(2026, 12, 31))).toEqual(['Fridman', 'Adrados', 'Justa Lima']);
    // A las 8 sigue la del día anterior.
    expect(names(z, at(2026, 12, 21, 8))).toEqual(['Social Española', 'C.R. Salud', 'Justa Lima']);
    expect(names(l, at(2026, 12, 11))).toEqual(['Fabio']);
    expect(names(l, at(2026, 12, 29))).toEqual(['Ullmann']);
    expect(schemeAt(data, -34.0957, -59.0243)?.id).toBe('zarate');
    expect(schemeAt(data, -34.0447, -59.1961)?.id).toBe('lima');
  });

  it('Chubut: Rawson y Playa Unión (ciclo de 8) y Rada Tilly (ciclo de 6), de 9 a 9, como las planillas del Colegio', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const r = data.schemes.find((x) => x.id === 'rawson')!;
    const t = data.schemes.find((x) => x.id === 'rada-tilly')!;
    expect(r.cycle?.length).toBe(8);
    expect(t.cycle?.length).toBe(6);
    const one = (s: DutyScheme, d: Date) => {
      const p = dutyNow(s, d)!.pharmacies;
      expect(p).toHaveLength(1);
      return `${p[0]!.name} · ${p[0]!.address}`;
    };
    // Planilla de diciembre de 2026 de Rawson: el 11 Fada, el 14 y el 15 Patagónicas de Rawson, el 16 De la Bahía.
    expect(one(r, at(2026, 12, 11))).toBe('Farmacia Fada · José Hernández 507, Playa Unión');
    expect(one(r, at(2026, 12, 14))).toBe('Farmacias Patagónicas · Av. Sarmiento 445');
    expect(one(r, at(2026, 12, 15))).toBe(one(r, at(2026, 12, 14)));
    expect(one(r, at(2026, 12, 16))).toBe('Farmacia De la Bahía · Playa Unión');
    // A las 8 de la mañana sigue la del día anterior (San Martín el 10/12).
    expect(one(r, at(2026, 12, 11, 8))).toBe('Farmacia San Martín · Av. Juan Vucetich 199-299');
    // Rada Tilly: el 11/12 Social XII; el 31/12 Cristal Rada y el 1/1/2027, una vuelta después del 26/12, Farmatilly.
    expect(one(t, at(2026, 12, 11))).toBe('Farmacia Social XII · Av. Moyano 1711');
    expect(one(t, at(2026, 12, 31))).toBe('Farmacia Cristal Rada · Contralmirante Guerrico 132');
    expect(one(t, at(2027, 1, 1))).toBe(one(t, at(2026, 12, 26)));
    expect(schemeAt(data, -43.3219, -65.0476)?.id).toBe('rawson');
    expect(schemeAt(data, -45.9239, -67.5574)?.id).toBe('rada-tilly');
    // Comodoro (a 12 km) no cae en Rada Tilly.
    expect(schemeAt(data, -45.8641, -67.4966)).toBeNull();
  });

  it('La Plata: ciclo de 16 del PDF de diciembre; los días que se apartan van aparte; la lista del día la reemplaza mientras rige', () => {
    const data = JSON.parse(readFileSync(new URL('../../../public/data/pharmacy-duty-AR.json', import.meta.url), 'utf8')) as DutyData;
    const s = data.schemes.find((x) => x.id === 'la-plata')!;
    expect(s.cycle).toEqual({ length: 16, refDate: '2026-12-01', refTurn: 1 });
    expect(s.changeHour).toBe(8.5);
    // El 17/12 es el grupo A, como en el PDF: 7 y 86, 26 y 75…, sin el 32 y 142 que tenía el 1/12.
    const a = dutyNow(s, at(2026, 12, 17))!.pharmacies.map((p) => p.address);
    expect(a).toContain('7 y 86');
    expect(a).toContain('26 y 75');
    expect(a).not.toContain('32 y 142');
    expect(a).toHaveLength(18);
    // El 12/12 el PDF se aparta del ciclo: es un turno aparte.
    expect(turnOn(s, '2026-12-12')).toBeGreaterThan(16);
    // La mayoría quedan ubicadas con las esquinas de OpenStreetMap.
    const all = s.turns.flat();
    expect(all.filter((p) => p.lat != null).length / all.length).toBeGreaterThan(0.7);
    // La lista «solo hoy» de La Plata reemplaza al calendario durante su turno, y al día siguiente vuelve el calendario.
    const today: DutyScheme = { ...s, id: 'today-la-plata', today: true, cycle: undefined, exceptions: undefined, days: { '2026-12-17': 1 }, turns: [[{ name: 'Farmacia Uno', address: '7 y 86' }]] };
    expect(mergeDuty(data.schemes, [today], at(2026, 12, 17)).filter((x) => x.city === 'La Plata').map((x) => x.id)).toEqual(['today-la-plata']);
    expect(mergeDuty(data.schemes, [today], at(2026, 12, 18)).filter((x) => x.city === 'La Plata').map((x) => x.id)).toEqual(['la-plata', 'today-la-plata']);
    // El calendario del mes del servidor reemplaza al de la app; la lista del día, a los dos.
    const month: DutyScheme = { ...s, id: 'month-la-plata-2026-12', today: false, cycle: undefined, exceptions: undefined, validTo: '2026-12-31', days: { '2026-12-17': 1, '2026-12-18': 1 }, turns: [[{ name: 'Farmacia Dos', address: '7 y 86' }]] };
    const ids = (d: Date) => mergeDuty(data.schemes, [today, month], d).filter((x) => x.city === 'La Plata' && dutyNow(x, d)).map((x) => x.id);
    expect(ids(at(2026, 12, 17))).toEqual(['today-la-plata']);
    expect(ids(at(2026, 12, 18))).toEqual(['month-la-plata-2026-12']);
    expect(ids(at(2026, 12, 20))).toEqual(['la-plata']);
  });

  describe('listas «solo hoy» del servidor', () => {
    const today = (day: string): DutyScheme => ({
      id: 'today-la-plata',
      city: 'La Plata',
      center: { lat: -34.9214, lon: -57.9545 },
      radiusKm: 14,
      calendar: '10 de diciembre',
      validFrom: day,
      validTo: day,
      changeHour: 8.5,
      source: 'Colegio de Farmacéuticos de La Plata',
      sourceUrl: 'https://example.org',
      today: true,
      days: { [day]: 1 },
      turns: [[{ name: 'Farmacia Aleksi', address: '7 e/ 80 y 81', lat: -34.93731, lon: -57.91915 }]],
      allDay: [],
    });
    const store = new Map<string, string>();
    const useStorage = () =>
      vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    afterEach(() => {
      vi.unstubAllGlobals();
      store.clear();
    });

    it('vale solo durante su turno: de 8:30 a 8:30 del día siguiente', () => {
      const s = today('2026-12-10');
      expect(dutyNow(s, at(2026, 12, 10, 9))?.pharmacies.map((p) => p.name)).toEqual(['Farmacia Aleksi']);
      expect(dutyNow(s, at(2026, 12, 11, 8))).not.toBeNull();
      expect(dutyNow(s, at(2026, 12, 11, 9))).toBeNull();
      expect(dutyNow(s, at(2026, 12, 10, 8))).toBeNull();
    });

    it('con conexión la baja y la guarda; sin servidor que responda, usa la guardada', async () => {
      useStorage();
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ schemes: [today(day), { basura: 1 }] }))));
      const got = await loadDutyToday('AR', 'https://srv.example/');
      expect(got.map((s) => s.id)).toEqual(['today-la-plata']);
      expect(vi.mocked(fetch).mock.calls[0]![0]).toBe('https://srv.example/api/pharmacy/today');
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('sin red'))));
      expect((await loadDutyToday('AR', 'https://srv.example')).map((s) => s.id)).toEqual(['today-la-plata']);
      // Fuera de Argentina no hay.
      expect(await loadDutyToday('CL', 'https://srv.example')).toEqual([]);
    });
  });
  it('lista «solo 24 h» de una ciudad: siempre vigente, sin farmacias de turno, y sus farmacias se suman a las del calendario de turnos', () => {
    const only: DutyScheme = {
      id: '24h-ciudad',
      city: 'Ciudad',
      center: { lat: -30, lon: -60 },
      radiusKm: 5,
      calendar: 'consultada el 2026-12-11',
      validFrom: '2026-12-11',
      validTo: '2027-12-31',
      changeHour: 0,
      source: 'Colegio',
      sourceUrl: 'https://example.org/',
      allDayOnly: true,
      cycle: { length: 1, refDate: '2026-12-11', refTurn: 1 },
      turns: [[]],
      allDay: [{ name: 'Farmacia Siempre', address: 'Calle 1', lat: -30.001, lon: -60 }],
    };
    for (const d of [at(2026, 12, 11, 3), at(2027, 3, 1, 23)]) {
      const n = dutyNow(only, d)!;
      expect(n.pharmacies).toEqual([]);
      expect(dutyItems(n, -30, -60).map((p) => [p.name, p.allDay])).toEqual([['Farmacia Siempre', true]]);
    }
    const shift: DutyScheme = { ...only, id: 'ciudad', allDayOnly: undefined, turns: [[{ name: 'Farmacia Turno', address: 'Calle 2' }]], allDay: [{ name: 'Farmacia Siempre', address: 'Calle 1' }] };
    const items = dutyItems([dutyNow(shift, at(2026, 12, 12))!, dutyNow(only, at(2026, 12, 12))!], -30, -60);
    // La misma farmacia en las dos listas sale una vez.
    expect(items.map((p) => p.name).sort()).toEqual(['Farmacia Siempre', 'Farmacia Turno']);
    expect(dutyLayer([dutyNow(only, at(2026, 12, 12))!]).features.map((f) => f.properties.allDay)).toEqual([true]);
  });
  it('las de 24 horas de OpenStreetMap se suman a la tarjeta, por distancia, sin repetir la que ya está en la lista oficial', () => {
    const items = [
      { name: 'Farmacia Turno', address: 'Calle 1', lat: -30, lon: -60, distance: 300, allDay: false, city: 'Ciudad' },
      { name: 'Farmacia Sin Ubicar', address: 'Calle 9', distance: null, allDay: true, city: 'Ciudad' },
    ];
    const osm = [
      { name: 'Farmacia Turno (OSM)', address: 'Calle 1', lat: -30.0003, lon: -60, distance: 290 },
      { name: 'Farmacia Noche', address: 'Calle 5', phone: '123', lat: -30.01, lon: -60, distance: 100 },
    ];
    const r = withOsm24(items, osm);
    expect(r.map((p) => [p.name, !!p.osm])).toEqual([
      ['Farmacia Noche', true],
      ['Farmacia Turno', false],
      ['Farmacia Sin Ubicar', false],
    ]);
    expect(r[0]).toMatchObject({ allDay: true, phone: '123' });
  });
  it('la capa del mapa suma las de 24 horas de OpenStreetMap que no están en las listas oficiales', () => {
    const s: DutyScheme = {
      id: 'c',
      city: 'Ciudad',
      center: { lat: -30, lon: -60 },
      radiusKm: 5,
      calendar: '2026',
      validFrom: '2026-01-01',
      validTo: '2027-12-31',
      changeHour: 8,
      source: 'Colegio',
      sourceUrl: 'https://example.org/',
      cycle: { length: 1, refDate: '2026-01-01', refTurn: 1 },
      turns: [[{ name: 'Farmacia Turno', address: 'Calle 1', lat: -30, lon: -60 }]],
      allDay: [],
    };
    const geo = dutyLayer([dutyNow(s, at(2026, 12, 12))!], [
      { name: 'Turno (OSM)', lat: -30.0003, lon: -60 },
      { name: 'Noche', address: 'Calle 5', phone: '123', lat: -30.01, lon: -60 },
    ]);
    expect(geo.features.map((f) => [f.properties.name, f.properties.allDay, !!f.properties.osm, f.properties.scheme])).toEqual([
      ['Farmacia Turno', false, false, 'c'],
      ['Noche', true, true, ''],
    ]);
  });
});
