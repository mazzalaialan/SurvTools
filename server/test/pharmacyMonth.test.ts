import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { docText, xlsSheets, xlsxSheets } from '../src/pharmacy/office.ts';
import { collectMonths, currentMonths, MONTH_SOURCES, monthsToFetch, parseComodoro, parseEsquel, parseMadryn, parseRioNegro, parseTrelew, resetChubutIndex, splitNameAddress, osmMatch, parseTrenqueLauquen, parseTresArroyos, parseBalcarce, parseBalcarceDirectory, parseVarela, loadVarela, parseUshuaia, pdfItems, parseColfaNeuquen, loadUshuaia, ushuaiaFromTranscription, loadLaPlata } from '../src/pharmacy/month.ts';
import type { GeocodeFn } from '../src/pharmacy/today.ts';

// Turnero de Viedma de diciembre de 2026, bajado el 2026-12-11.
const VIEDMA = readFileSync(new URL('./fixtures/colfarrn-viedma-2026-12.sample.html', import.meta.url), 'utf8');
// Archivos de diciembre de 2026 del Colegio del Chubut, bajados el 2026-12-11, y la tabla de la página.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url));

describe('farmacias de turno: calendarios del mes', () => {
  it('Río Negro: las farmacias de cada día con su dirección, y el horario', () => {
    const { changeHour, days } = parseRioNegro(VIEDMA, '2026-12');
    assert.equal(changeHour, 8.5);
    assert.equal(Object.keys(days).length, 31);
    assert.deepEqual(days['2026-12-11'], [{ name: 'Farmacia Farma Sur', address: 'San Martin y Moreno' }]);
    assert.deepEqual(
      days['2026-12-25']!.map((p) => p.name),
      ['Farmacia Nueva Pasteur', 'Farmacia America Sucursal 2'],
    );
    // «America» trae coordenadas en lugar de la dirección.
    const am = days['2026-12-08']![0]!;
    assert.equal(am.lat, -40.8162804635699);
    // Bariloche escribe «Turno de 9.00 hs a 9.00 hs».
    assert.equal(parseRioNegro('<p>Turno de 9.00 hs a 9.00 hs del dia siguiente</p>', '2026-12').changeHour, 9);
    assert.equal(parseRioNegro('<p>Turno de 8am a 8am del día siguiente</p>', '2026-12').changeHour, 8);
  });

  it('baja el mes una vez por día, ubica lo que falta y lo sirve con la forma de la app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'month-'));
    const viedma = MONTH_SOURCES.filter((s) => s.id === 'rio-negro-viedma');
    let fetched = 0;
    const fetchImpl = (async () => {
      fetched++;
      return new Response(VIEDMA);
    }) as unknown as typeof fetch;
    const asked: string[] = [];
    const geocode: GeocodeFn = async (items) => {
      asked.push(...items.map((i) => `${i.localidad}|${i.address}`));
      return items.map(() => ({ lat: -40.81, lon: -62.99 }));
    };
    const at = new Date('2026-12-11T15:00:00Z');
    const r = await collectMonths(dir, at, fetchImpl, geocode, viedma);
    assert.deepEqual(r.saved, ['rio-negro-viedma-2026-12']);
    assert.ok(asked.length > 10 && asked.every((a) => a.startsWith('62007090|')));
    const [s] = currentMonths(dir, at);
    assert.equal(s!.id, 'month-rio-negro-viedma-2026-12');
    assert.equal(s!.today, false);
    assert.equal(s!.validFrom, '2026-12-01');
    assert.equal(s!.validTo, '2026-12-31');
    assert.equal(s!.changeHour, 8.5);
    // Krenz el 2, el 10 y el 31: el mismo turno.
    assert.equal(s!.days['2026-12-02'], s!.days['2026-12-10']);
    assert.equal(s!.turns[s!.days['2026-12-11']! - 1]![0]!.lat, -40.81);
    // La misma tarde no se vuelve a bajar.
    await collectMonths(dir, new Date('2026-12-11T20:00:00Z'), fetchImpl, geocode, viedma);
    assert.equal(fetched, 1);
    // Pasado el mes ya no se sirve.
    assert.deepEqual(currentMonths(dir, new Date('2027-01-02T15:00:00Z')), []);
  });

  it('desde el 20 también se baja el mes siguiente', () => {
    assert.deepEqual(monthsToFetch(new Date('2026-12-11T15:00:00Z')), ['2026-12']);
    assert.deepEqual(monthsToFetch(new Date('2026-12-21T15:00:00Z')), ['2026-12', '2027-01']);
  });

  it('lectores de Office: XLS, XLSX y DOC sin LibreOffice', () => {
    const xls = xlsSheets(fx('chubut-comodoro-2026-12.xls'));
    assert.deepEqual(xls.map((s) => s.name.trim()), ['COMODORO', 'RADA TILLY']);
    assert.equal(xls[0]!.rows[2]![2], 'FARMACIA SARTORIO-EEUU 895-4461681');
    assert.equal(xlsxSheets(fx('chubut-esquel-2026-12.xlsx'))[0]!.rows[1]![1], 'LUNES');
    assert.match(docText(fx('chubut-trelew-2026-12.doc')), /SADER \( MICHAEL JONES 1346\)/);
  });

  it('Chubut: Madryn, Comodoro (tres zonas), Esquel (grilla) y Trelew (con las de 24 horas)', () => {
    const md = parseMadryn(xlsSheets(fx('chubut-madryn-2026-12.xls')), '2026-12');
    assert.equal(Object.keys(md.days).length, 31);
    assert.deepEqual(md.days['2026-12-02'], [{ name: 'Farmacia Global Gales', address: 'Av. Gales 1310' }]);
    const cr = parseComodoro(xlsSheets(fx('chubut-comodoro-2026-12.xls')), '2026-12');
    assert.equal(cr.changeHour, 9);
    assert.deepEqual(cr.days['2026-12-01']![0], { name: 'Farmacia Sartorio', address: 'EE. UU. 895', phone: '0297 4461681' });
    assert.equal(cr.days['2026-12-01']!.length, 3);
    assert.equal(cr.days['2026-12-11']![2]!.phone, '0297 15 4933207 int. 211');
    const eq = parseEsquel(xlsxSheets(fx('chubut-esquel-2026-12.xlsx')), '2026-12');
    assert.equal(Object.keys(eq.days).length, 31);
    assert.deepEqual(eq.days['2026-12-11'], [{ name: 'Farmacia Social 14', address: '9 de julio 800', phone: '2945590345' }]);
    assert.deepEqual(eq.days['2026-12-01'], [{ name: 'Farmacia Del Barrio', address: 'Holdich 3', phone: '02945 15 687241' }]);
    const tw = parseTrelew(docText(fx('chubut-trelew-2026-12.doc')), '2026-12');
    assert.equal(Object.keys(tw.days).length, 31);
    assert.deepEqual(tw.days['2026-12-09'], [{ name: 'Farmacia Sader', address: 'Belgrano esq. Centenario' }]);
    assert.deepEqual(tw.allDay!.map((p) => p.name), ['Farmacia Gutierrez', 'Farmacias Patagonicas']);
    assert.deepEqual(splitNameAddress('PATAGONICAS 25 de mayo 540'), { name: 'PATAGONICAS', address: '25 de mayo 540' });
  });

  it('Chubut: busca el archivo del mes y la ciudad en la tabla de la página', async () => {
    resetChubutIndex();
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      if (url.endsWith('/farmacias-de-turno/')) return new Response(fx('chubut-turnos-2026-12-11.sample.html'));
      if (url.endsWith('DICIEMBRE-2026.doc')) return new Response(fx('chubut-trelew-2026-12.doc'));
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const trelew = MONTH_SOURCES.find((s) => s.id === 'chubut-trelew')!;
    const dec = await trelew.load!('2026-12', fetchImpl, { dir: '' });
    assert.equal(Object.keys(dec!.days).length, 31);
    assert.ok(asked.includes('https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/12/DICIEMBRE-2026.doc'));
    // Enero todavía no está publicado.
    assert.equal(await trelew.load!('2027-01', fetchImpl, { dir: '' }), null);
  });

  it('sin Georef: la farmacia de OSM con la misma calle y número, o la única con el mismo nombre', () => {
    const osm: { lat: number; lon: number; tags: Record<string, string> }[] = [
      { lat: -43.25, lon: -65.31, tags: { name: 'Farmacia Sader', 'addr:street': 'Michael Jones', 'addr:housenumber': '1346' } },
      { lat: -43.26, lon: -65.3, tags: { name: 'Farmacia Sader' } },
      { lat: -43.27, lon: -65.29, tags: { name: 'Farmanort' } },
    ];
    assert.deepEqual(osmMatch({ name: 'Farmacia Sader', address: 'Michael Jones 1346' }, osm), osm[0]);
    // Dos «Sader» sin la dirección: no se adivina.
    assert.equal(osmMatch({ name: 'Farmacia Sader', address: 'Mitre 1122' }, osm), null);
    assert.deepEqual(osmMatch({ name: 'Farmacia Farmanort', address: 'Cambrin 668' }, osm), osm[2]);
  });

  it('Buenos Aires: Trenque Lauquen (JSON, con refuerzo), Tres Arroyos (directorio con coordenadas) y Balcarce (directorio aparte)', () => {
    const tl = parseTrenqueLauquen(fx('trenquelauquen-2026-12-10.json').toString('utf8'), '2026-12');
    assert.equal(Object.keys(tl.days).length, 22);
    assert.deepEqual(tl.days['2026-12-12']![0], { name: 'Farmacia Cavagnaro (refuerzo, de 10 a 22)', address: 'Dorrego 630', phone: '02392 411785' });
    const ta = parseTresArroyos(fx('colfarmatsas-2026-12-11.sample.html').toString('utf8'), '2026-12')!;
    assert.equal(ta.changeHour, 8.5);
    assert.equal(Object.keys(ta.days).length, 31);
    assert.deepEqual(ta.days['2026-12-15']!.map((p) => p.name), ['Farmacia Franco Argentina', 'Farmacia San Luis']);
    assert.equal(ta.days['2026-12-15']![0]!.lat, -38.3815642);
    // Otro mes: la página no lo tiene.
    assert.equal(parseTresArroyos(fx('colfarmatsas-2026-12-11.sample.html').toString('utf8'), '2027-01'), null);
    const dir = parseBalcarceDirectory(fx('colbalcarce-farmacias-2026-12-11.sample.html').toString('utf8'));
    assert.equal(dir.size, 13);
    const bc = parseBalcarce(fx('colbalcarce-turnos-2026-12-11.sample.html').toString('utf8'), '2026-12', dir)!;
    assert.equal(Object.keys(bc.days).length, 20);
    assert.deepEqual(bc.days['2026-12-08']!.map((p) => p.name), ['Farmacia Galindo', 'Farmacia Norte']);
    // «SAN JOSE PLAZA» es la San José del directorio.
    assert.equal(bc.days['2026-12-13']![1]!.address, 'Av. Kelly 993 e/ 29 y 31');
  });

  it('Florencio Varela: las farmacias del día con las coordenadas del mapa, y un pedido por día desde hoy', async () => {
    const html = fx('varela-farmacias-2026-12-11.sample.html').toString('utf8');
    const p = parseVarela(html);
    assert.equal(p.pharmacies.length, 6);
    assert.deepEqual(p.pharmacies[0], { name: 'Farmacia Iudicelli', address: 'Montevideo y Progreso, V. Vatteone', lat: -34.81889, lon: -58.27416 });
    assert.equal(p.days.get('2026-12-01'), '9831');
    assert.ok(p.form.__VIEWSTATE);
    const bodies: string[] = [];
    const fetchImpl = (async (_u: string, o?: RequestInit) => {
      if (o?.body) bodies.push(String(o.body));
      return new Response(html);
    }) as unknown as typeof fetch;
    const r = await loadVarela('2026-12', fetchImpl, new Date('2026-12-29T15:00:00Z'), 0);
    assert.deepEqual(Object.keys(r!.days), ['2026-12-29', '2026-12-30', '2026-12-31']);
    assert.ok(bodies.every((b) => b.includes('__EVENTTARGET=tur_fecha') && b.includes('__VIEWSTATE=')));
    assert.ok(bodies[0]!.includes('__EVENTARGUMENT=9859'));
  });

  it('Ushuaia: la grilla del PDF por posición, con el directorio de abajo; un PDF sin texto no se arma', async () => {
    const items = await pdfItems(new Uint8Array(fx('colfartdf-ushuaia-2027-01.pdf')));
    const r = parseUshuaia(items, '2027-01')!;
    assert.equal(r.changeHour, 9);
    assert.equal(Object.keys(r.days).length, 31);
    // «SAN MARTÍN» y «(Kuanip)» en dos renglones son una; «AUSTRAL» y «ANDINA», dos.
    assert.deepEqual(r.days['2027-01-02'], [{ name: 'Farmacia San Martin (Kuanip)', address: 'Kuanip 1366', phone: '2901514774' }]);
    assert.deepEqual(r.days['2027-01-12']!.map((p) => p.name), ['Farmacia Austral', 'Farmacia Andina']);
    assert.ok(Object.values(r.days).flat().every((p) => p.address));
    // Otro mes con el mismo PDF: no.
    assert.equal(parseUshuaia(items, '2026-12'), null);
    assert.equal(parseUshuaia([], '2027-01'), null);
  });

  it('Ushuaia: si el PDF del mes es una imagen, la transcripción del escaneo (diciembre de 2026), con el mismo directorio', async () => {
    const page = '<a href="https://colfartdf.wordpress.com/wp-content/uploads/2026/11/turnero-diciembre-.pdf">x</a>';
    const fetchImpl = (async (u: string) => (u.endsWith('.pdf') ? new Response(new Uint8Array(fx('colfartdf-ushuaia-2027-01.pdf'))) : new Response(page))) as unknown as typeof fetch;
    // El PDF bajado no es de diciembre (no tiene el título): queda la transcripción.
    const r = (await loadUshuaia('2026-12', fetchImpl))!;
    assert.equal(r.changeHour, 9);
    assert.equal(Object.keys(r.days).length, 31);
    assert.deepEqual(r.days['2026-12-14'], [{ name: 'Farmacia San Martin (Kuanip)', address: 'Kuanip 1366', phone: '2901514774' }]);
    assert.deepEqual(r.days['2026-12-04']!.map((p) => p.name), ['Farmacia Austral', 'Farmacia Andina']);
    assert.ok(Object.values(r.days).flat().every((p) => p.address && p.phone));
    assert.equal(ushuaiaFromTranscription({ month: '2026-12', days: {}, directory: {} }, '2027-01'), null);
  });

  it('La Plata: las esquinas del PDF del mes, con nombre y teléfono de las listas del día guardadas y ubicadas con los cruces de OSM', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lp-'));
    mkdirSync(join(dir, 'pharmacy-history', 'la-plata'), { recursive: true });
    writeFileSync(join(dir, 'pharmacy-history', 'la-plata', '2026-12-10.html.gz'), gzipSync(fx('colfarmalp-turnos-2026-12-10.sample.html')));
    const fetchImpl = (async () => new Response(new Uint8Array(fx('colfarmalp-lp-2026-12.pdf')))) as unknown as typeof fetch;
    const r = (await loadLaPlata('2026-12', fetchImpl, dir))!;
    assert.equal(r.changeHour, 8.5);
    // Del 1 al 31 (el 1.º de enero del PDF no es de este mes).
    assert.equal(Object.keys(r.days).length, 31);
    assert.ok(Object.keys(r.days).every((d) => d.startsWith('2026-12-')));
    const all = Object.values(r.days).flat();
    assert.ok(all.some((p) => p.name !== 'Farmacia' && p.phone), 'con nombre de la lista del día');
    assert.ok(all.filter((p) => p.lat != null).length > all.length * 0.7, 'la mayoría ubicadas');
    assert.ok(r.days['2026-12-01']!.some((p) => p.address === '7 y 520 bis'));
    // El mismo PDF pedido como enero: todavía no está.
    assert.equal(await loadLaPlata('2027-01', fetchImpl, dir), null);
  });

  it('Neuquén: el rango de fechas del Colegio, un bloque por día; los teléfonos sin característica la toman de la localidad', () => {
    const html = fx('colfaneuquen-san-martin-de-los-andes-2026-12.sample.html').toString('utf8');
    const r = parseColfaNeuquen(html, '2026-12', '2972');
    assert.equal(r.changeHour, 8.5);
    assert.equal(Object.keys(r.days).length, 31);
    assert.deepEqual(r.days['2026-12-01'], [
      { name: 'Farmacia Perito Moreno', address: 'Perito Moreno 1210 Local 6', phone: '02972-414833' },
      { name: 'Farmacia De los Andes', address: 'La Rioja 10 Local 6', phone: '02972-426181' },
    ]);
    // «0294 5919661 (whattsap) - 02972 422228 (fijo)»: el primero.
    assert.equal(r.days['2026-12-03']![0]!.phone, '0294 5919661');
    // Ciclo de 10 días: el 11 repite el 1.
    assert.deepEqual(r.days['2026-12-11'], r.days['2026-12-01']);
    // El rango también trae enero: no entra en diciembre.
    assert.equal(Object.keys(parseColfaNeuquen(html, '2027-01').days).length, 31);
    assert.equal(parseColfaNeuquen('<div class=\'fluid title-turno\'>Farmacias de turno para el día 02/12/2026</div><div class=\'fluid cell-2\'><p class=\'text-style-22\'>X</p><p class=\'text-style-11\'>Belgrano 1</p><p class=\'text-style-11\'>4438306</p></div>', '2026-12').days['2026-12-02']![0]!.phone, '0299 4438306');
  });
});
