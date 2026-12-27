import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateDays, lev } from '../src/pharmacy/ocr.ts';
import { afficheDays, afficheLine, afficheUrl, knownAffiche, loadSantaFe, parseAfficheLines } from '../src/pharmacy/santaFe.ts';
import { matchCell, ushuaiaGrid } from '../src/pharmacy/ushuaiaOcr.ts';
import { loadUshuaia } from '../src/pharmacy/month.ts';
import { formosaAddress, formosaInterior, formosaLinks, formosaMonth, formosaName, formosaPhone, interiorDays, loadFormosa, loadFormosaInterior, parseFormosaPage, parseInteriorPage, type FormosaWeek } from '../src/pharmacy/formosa.ts';
import type { LpText } from '../src/pharmacy/laPampa.ts';
import type { OcrWord } from '../src/pharmacy/ocr.ts';
import { loadZarate, matchName, parseZarateCard, parseZarateDirectory, pickAddress } from '../src/pharmacy/zarate.ts';

/** Un PDF de una página sin texto, como un escaneo; con `text`, ese renglón como texto. */
const blankPdf = (text?: string) => {
  const stream = text ? `BT /F1 12 Tf 50 900 Td (${text}) Tj ET` : '';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    text
      ? '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 1000] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'
      : '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 1000] >>',
    ...(text ? [`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'] : []),
  ];
  let body = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
};
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url));
// Lo que leyó Tesseract en los carteles de diciembre de 2026 (las pruebas no necesitan Tesseract).
const CARDS = JSON.parse(fx('colfarmazarate-cards-2026-12.json').toString('utf8')) as Record<'zarate' | 'lima', { day: number; weekday: number; pharmacies: { name: string; address: string }[] }[]>;
const fetchDir = (async (u: string) => (u.endsWith('.js') ? new Response(fx('colfarmazarate-index.js')) : new Response(new Uint8Array([1])))) as unknown as typeof fetch;

describe('farmacias de turno: carteles en imagen (OCR)', () => {
  it('fechas de una seguidilla de días: el 30 del principio es del mes anterior y al bajar el número pasa al siguiente', () => {
    const m = dateDays([{ day: 30 }, { day: 1 }, { day: 2 }, { day: 31 }, { day: 1 }], '2026-12');
    assert.deepEqual([...m.keys()], ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-31', '2027-01-01']);
    assert.equal(lev('gallati', 'galatti'), 2);
  });

  it('Zárate: una tarjeta («LUNES 07», nombre y dirección de a pares) y el directorio corrige nombre y dirección', () => {
    const c = parseZarateCard(['LUNES 07', 'GALATTI', 'Justa Lima 701', 'SIMINI', 'Av. Antartida 2001'])!;
    assert.equal(c.day, 7);
    assert.equal(c.weekday, 1);
    assert.deepEqual(c.pharmacies.map((p) => p.name), ['GALATTI', 'SIMINI']);
    const dir = parseZarateDirectory(fx('colfarmazarate-index.js').toString('utf8'));
    assert.ok(dir.zarate.size > 20 && dir.lima.size >= 4);
    assert.equal(matchName('GALLATI', dir.zarate), 'Galatti');
    assert.equal(matchName('VAN MARREWDI', dir.zarate), 'Van Marrewijk');
    assert.equal(matchName('SIMONETTI', dir.zarate), null);
    assert.equal(pickAddress('Eálix Panola 299', 'Félix Pagola 899'), 'Félix Pagola 899');
    assert.equal(pickAddress('Otra Calle 12', 'Félix Pagola 899'), 'Otra Calle 12');
  });

  it('Zárate y Lima: el mes entero del OCR de diciembre, con teléfono del directorio; un día salteado no se arma', async () => {
    const z = (await loadZarate('zarate', '2026-12', fetchDir, async () => CARDS.zarate))!;
    assert.equal(z.changeHour, 8.5);
    assert.equal(Object.keys(z.days).length, 31);
    assert.ok(Object.keys(z.days).every((d) => d.startsWith('2026-12-')));
    assert.deepEqual(z.days['2026-12-11']!.map((p) => p.name), ['Farmacia Odriozola', 'Farmacia Lopez', 'Farmacia Pérez Ponsa']);
    assert.ok(Object.values(z.days).flat().every((p) => p.address && p.phone));
    const l = (await loadZarate('lima', '2026-12', fetchDir, async () => CARDS.lima))!;
    assert.deepEqual(l.days['2026-12-11'], [{ name: 'Farmacia Fabio', address: 'Calle 7 N° 324', phone: '03487-482311' }]);
    // Sin la tarjeta del 10: falta un día.
    await assert.rejects(loadZarate('zarate', '2026-12', fetchDir, async () => CARDS.zarate.filter((c) => c.day !== 10)), /falta un día/);
    // Un nombre mal leído una sola vez: no se arma.
    const bad = CARDS.zarate.map((c) => (c.day === 15 ? { ...c, pharmacies: [{ name: 'XQZW', address: '' }, ...c.pharmacies.slice(1)] } : c));
    await assert.rejects(loadZarate('zarate', '2026-12', fetchDir, async () => bad), /no están en el directorio/);
    // Pedido como enero (desde el 20 se pide también el mes siguiente): los días de la semana no coinciden, no es de enero.
    assert.equal(await loadZarate('zarate', '2027-01', fetchDir, async () => CARDS.zarate), null);
    assert.equal(await loadZarate('lima', '2026-11', fetchDir, async () => CARDS.lima), null);
  });
  // Lo que leyó Tesseract en el afiche de Santa Fe de diciembre de 2026 (los 12 recuadros de Santa Fe y la columna de Santo Tomé).
  const AFFICHE = JSON.parse(fx('colfarsfe-afiche-2026-12.ocr.json').toString('utf8')) as Record<'santa-fe' | 'santo-tome', string[]>;
  const home = '<a href="https://colfarsfe.org.ar/wp-content/uploads/2026/12/Afiche-de-Turnos-Diciembre-2026.pdf">Afiche</a>';
  const sfFetch = (async (u: string) => (u.endsWith('.pdf') ? (u.includes('Diciembre-2026') ? new Response(new Uint8Array([1, 2])) : new Response('', { status: 404 })) : new Response(home))) as unknown as typeof fetch;

  it('Santa Fe y Santo Tomé: los turnos del afiche, con las «sólo del …» solo ese día, corregidos con las farmacias conocidas', async () => {
    const sf = (await loadSantaFe('santa-fe', '2026-12', sfFetch, async () => AFFICHE))!;
    assert.equal(sf.changeHour, 8);
    assert.equal(Object.keys(sf.days).length, 31);
    // El 1/12 está Azanza («sólo del 01/12 al 02/12»); el 13/12, mismo turno, no.
    assert.ok(sf.days['2026-12-01']!.some((p) => p.name === 'Farmacia Azanza'));
    assert.ok(!sf.days['2026-12-13']!.some((p) => p.name === 'Farmacia Azanza'));
    // El aviso dice «Bordigrion» (OCR): es Bordignon.
    assert.ok(sf.days['2026-12-02']!.some((p) => p.name === 'Farmacia Bordignon'));
    assert.ok(!sf.days['2026-12-14']!.some((p) => p.name === 'Farmacia Bordignon'));
    // «Bosch . Stgo. del Estero 2764 454 0404» (teléfono mal leído): la conocida, con su teléfono.
    assert.deepEqual(sf.days['2026-12-10']!.find((p) => p.name === 'Farmacia Bosch'), { name: 'Farmacia Bosch', address: 'Stgo. del Estero 2764', phone: '0342 456 9919' });
    assert.ok(Object.values(sf.days).flat().every((p) => p.phone?.startsWith('0342 ')));
    const st = (await loadSantaFe('santo-tome', '2026-12', sfFetch, async () => AFFICHE))!;
    assert.equal(Object.keys(st.days).length, 31);
    assert.equal(st.days['2026-12-09']!.length, 3);
    // Enero todavía no está publicado.
    assert.equal(await loadSantaFe('santa-fe', '2027-01', sfFetch, async () => AFFICHE), null);
    assert.equal(await afficheUrl('2027-01', sfFetch), 'https://colfarsfe.org.ar/wp-content/uploads/2027/01/Afiche-de-Turnos-Enero-2027.pdf');
  });

  it('Santa Fe: un turno de menos, un día salteado o un renglón ilegible no arman el mes', () => {
    const known = knownAffiche('santa-fe');
    const turns = parseAfficheLines(AFFICHE['santa-fe'], 2026, 12);
    assert.equal(turns.length, 12);
    assert.throws(() => afficheDays(turns.slice(1), 'santa-fe', known), /11 turnos/);
    assert.throws(() => afficheDays(turns.map((t, i) => (i === 3 ? { ...t, dates: t.dates.slice(1) } : t)), 'santa-fe', known), /falta un día/);
    assert.throws(() => afficheDays(turns.map((t, i) => (i === 0 ? { ...t, lines: [...t.lines, 'Xq .... 12 452 0000'] } : t)), 'santa-fe', known), /no pudo leer/);
    // Una farmacia nueva bien leída sí entra.
    const added = afficheDays(turns.map((t, i) => (i === 0 ? { ...t, lines: [...t.lines, 'Nuevita ........ San Martín 1234 452 1111'] } : t)), 'santa-fe', known).added;
    assert.deepEqual(added, ['Nuevita (San Martín 1234)']);
    assert.equal(afficheLine('Banchio ..... Irigoyen Freyre 2200 452 2268', known).name, 'Banchio');
  });
  it('Ushuaia escaneado: la grilla sale de los días de la semana y los números; cada casilla se empareja con el directorio', async () => {
    const words = (JSON.parse(fx('colfartdf-ushuaia-2026-12.words.json').toString('utf8')).words as [string, number, number, number, number][]).map(([text, x, y, w, h]) => ({ text, x, y, w, h }));
    const grid = ushuaiaGrid(words, 31, 2784)!;
    assert.equal(grid.size, 31);
    // El 1.º es martes y el 6, domingo (otra fila, primera columna).
    assert.ok(grid.get(1)![0] > grid.get(6)![0] && grid.get(6)![1] > grid.get(1)![1]);
    const names = ['AUSTRAL', 'ANDINA', 'SAN MARTIN (Kuanip)', 'SAN MARTIN (Andorra)', 'SAN MARTIN (centro)', 'SALK Suc. JAINEN', 'SALK LUGONES', 'USHUAIA', 'USHUAIA DEL PIPO'];
    assert.deepEqual(matchCell('AUSTRAL ANDINA', names).names, ['AUSTRAL', 'ANDINA']);
    assert.deepEqual(matchCell('SAN MARTÍN (Kuanip)', names).names, ['SAN MARTIN (Kuanip)']);
    assert.deepEqual(matchCell('SAN MARTIN\n(Centro)', names).names, ['SAN MARTIN (centro)']);
    assert.deepEqual(matchCell('USHUAIA DEL PlPO', names).names, ['USHUAIA DEL PIPO']);
    assert.deepEqual(matchCell('SALK Suc. JAINÉN', names).names, ['SALK Suc. JAINEN']);
    assert.match(matchCell('FARMACIA NUEVA', names).rest, /[a-z]{4,}/);
    // En loadUshuaia: un PDF sin texto (un escaneo) pasa al OCR con el directorio y arma el mes con direcciones y teléfonos.
    const page = '<a href="https://colfartdf.wordpress.com/wp-content/uploads/2026/11/turnero-diciembre-.pdf">x</a>';
    const fetchImpl = (async (u: string) => (u.endsWith('.pdf') ? new Response(blankPdf()) : new Response(page))) as unknown as typeof fetch;
    let asked: string[] = [];
    const r = (await loadUshuaia('2026-12', fetchImpl, undefined, async (_pdf, month, dirNames) => {
      asked = dirNames;
      return month === '2026-12' ? { '1': ['ECONOFARMA'], '4': ['AUSTRAL', 'ANDINA'] } : null;
    }))!;
    assert.ok(asked.includes('SAN MARTIN (Kuanip)'));
    assert.deepEqual(Object.keys(r.days), ['2026-12-01', '2026-12-04']);
    assert.deepEqual(r.days['2026-12-04']!.map((p) => p.address), ['Pioneros Fueguinos 4631', 'San Martin 638']);
    assert.equal(r.days['2026-12-01']![0]!.phone, '2901488722');
    // Si el OCR no puede, queda la transcripción a mano del mes (diciembre de 2026 la tiene).
    const t = (await loadUshuaia('2026-12', fetchImpl, undefined, async () => null))!;
    assert.equal(Object.keys(t.days).length, 31);
  });
});

describe('Formosa capital (Ministerio de Desarrollo Humano, PDF con OCR)', () => {
  // Lo que leyó Tesseract en las 4 páginas de diciembre de 2026 (palabras con su caja, a 200 ppp).
  const PAGES = JSON.parse(fx('formosa-capital-2026-12.words.json').toString('utf8')) as OcrWord[][];
  const PAGE = '<h2 class="title">Farmacias de Turnos de Diciembre</h2><a href="https://archivos.formosa.gob.ar/media/uploads/archivo_turnos/archivo_turnos_aaa1.pdf">x</a><a href="https://archivos.formosa.gob.ar/media/uploads/archivo_turnos/archivo_turnos_bbb2.pdf">x</a>';

  it('lee cada semana: los días, tres farmacias por día y las de 24 horas del pie', () => {
    const weeks = PAGES.map((p) => parseFormosaPage(p)).filter((w): w is FormosaWeek => !!w);
    assert.deepEqual(
      weeks.map((w) => [w.from, w.to, w.rows.length]),
      [[1, 8, 24], [9, 16, 24], [17, 24, 24], [25, 31, 21]],
    );
    const m = formosaMonth(weeks, '2026-12');
    assert.equal(Object.keys(m.days).length, 31);
    assert.deepEqual(m.days['2026-12-01']!.map((p) => p.name), ['Farmacia Pasteur', 'Farmacia San Marco', 'Farmacia Argentina']);
    assert.deepEqual(m.days['2026-12-06']!.map((p) => [p.name, p.address]), [
      ['Farmacia La Nueva Estrella', 'Av. Juan Domingo Perón 1297 Esquina Puchini'],
      ['Farmacia Nueva Recalde', 'Av. Gutnisky 4605 y Fray M. Esquiú'],
      ['Farmacia Galeno', 'Fotheringham 2745'],
    ]);
    // «4473937» (mal leído dos veces) pierde contra «4473932» (cuatro); «906» pierde contra «806».
    assert.equal(m.days['2026-12-04']![0]!.phone, '0370 4473932');
    assert.deepEqual(m.allDay, [
      { name: 'Farmacia San Luis', address: 'Mariano Moreno 602' },
      { name: 'Farmacia Farmacity', address: 'Mariano Moreno 806 esq. 25 de Mayo' },
    ]);
  });

  it('una semana con filas de menos o un día salteado no se usa', () => {
    const weeks = PAGES.map((p) => parseFormosaPage(p)).filter((w): w is FormosaWeek => !!w);
    assert.throws(() => formosaMonth([{ ...weeks[0]!, rows: weeks[0]!.rows.slice(1) }, ...weeks.slice(1)], '2026-12'), /24/);
    assert.throws(() => formosaMonth([weeks[0]!, ...weeks.slice(2)], '2026-12'), /no sigue/);
  });

  it('limpia nombres, direcciones y teléfonos leídos por el OCR', () => {
    assert.equal(formosaName('MORENO S.C.S ANEXO |'), 'Farmacia Moreno S.C.S Anexo I');
    assert.equal(formosaName('SAN LUIS IIl'), 'Farmacia San Luis III');
    assert.equal(formosaName('SANTÍSIMA TRINIDAD —'), 'Farmacia Santísima Trinidad');
    assert.equal(formosaAddress('AV. GONZÁLEZ LELONG N.* 714'), 'Av. González Lelong 714');
    assert.equal(formosaAddress('— B SIMÓN BOLÍVAR - AVENIDA ESTER ELÍAS DE CÁNEPA 1846'), 'B° Simón Bolívar - Avenida Ester Elías de Cánepa 1846');
    assert.equal(formosaAddress('AV. JUAN B CABRAL N.* 190'), 'Av. Juan B Cabral 190');
    assert.equal(formosaPhone('Tel: 4456889'), '0370 4456889');
    assert.equal(formosaPhone('370-4310604 | 370-4430436'), '370 4310604');
    assert.equal(formosaPhone('3704-392357 - 3704-376595'), '3704 392357');
    assert.equal(formosaPhone(''), '');
  });

  it('busca el PDF de la capital del mes en la página; otro mes, null', async () => {
    assert.deepEqual(formosaLinks(PAGE).month, 12);
    assert.equal(formosaLinks(PAGE).pdfs.length, 2);
    const fetchImpl = (async (u: string) =>
      new Response(u.endsWith('aaa1.pdf') ? blankPdf('TURNOS DE FARMACIAS INTERIOR PROVINCIAL DICIEMBRE 2026') : u.endsWith('bbb2.pdf') ? blankPdf('TURNOS DE FARMACIAS FORMOSA CAPITAL DICIEMBRE 2026') : new TextEncoder().encode(PAGE))) as unknown as typeof fetch;
    let read = 0;
    const r = (await loadFormosa('2026-12', fetchImpl, async () => {
      read++;
      return PAGES;
    }))!;
    assert.equal(read, 1);
    assert.equal(r.changeHour, 8.5);
    assert.equal(Object.keys(r.days).length, 31);
    assert.equal(r.allDay.length, 2);
    assert.equal(await loadFormosa('2027-01', fetchImpl, async () => PAGES), null);
  });
});

describe('Formosa interior (Ministerio de Desarrollo Humano, PDF con texto)', () => {
  // Los textos de las 4 páginas de diciembre de 2026 (interiorTexts del PDF real).
  const TEXTS = JSON.parse(fx('formosa-interior-2026-12.texts.json').toString('utf8')) as LpText[][];
  const rows = TEXTS.flatMap(parseInteriorPage);

  it('lee las 90 filas, con celdas de dos renglones', () => {
    assert.equal(rows.length, 90);
    assert.deepEqual(rows[3], { name: 'DOÑA ANA', address: 'SALTA S/N ENTRE DEGUEN Y SAN MARTÍN Bº CENTRO', days: '4-8-12-16-20-24- 28', town: 'INGENIERO JUÁREZ', phone: '3735-414323' });
    assert.equal(rows.find((r) => r.name.startsWith('SINDICATO'))!.name, 'SINDICATO LUZ Y FUERZA');
    assert.equal(rows.find((r) => r.name === 'FARMASOL')!.town, 'AV. MAYOR EDMUNDO VILLAFAÑE');
  });

  it('arma cada localidad: farmacias por fecha, teléfono con característica', () => {
    const m = formosaInterior(rows, '2026-12');
    assert.equal(Object.keys(m).length, 13);
    assert.deepEqual(m['ingeniero-juarez']['2026-12-01'], [{ name: 'Farmacia Avenida', address: 'Av. Deggen s/n Belgrano Barrio Centro', phone: '3711 420030' }]);
    // «432682» lleva la característica más común de Las Lomitas; «461690» (Pirané) no completa 10 cifras y queda afuera.
    assert.equal(m['las-lomitas']['2026-12-05']![0]!.phone, '3715 432682');
    assert.equal(m.pirane['2026-12-05']![0]!.phone, undefined);
    // El 17 que el PDF perdió al cortar el renglón.
    assert.equal(m['el-espinillo']['2026-12-17']![0]!.name, 'Farmacia El Espinillo');
    assert.equal(m['estanislao-del-campo']['2026-12-17']![0]!.name, 'Farmacia Samuel');
    assert.deepEqual(m['el-colorado']['2026-12-02']!.map((p) => p.name), ['Farmacia Candela', 'Farmacia Eben-Ezer']);
    assert.deepEqual(m.clorinda['2026-12-01']!.map((p) => p.name), ['Farmacia Farmax Nielsen', 'Mi Farmacia', 'Farmacia San Luis IV']);
    assert.equal(m.clorinda['2026-12-31'], undefined);
    assert.throws(() => formosaInterior(rows.filter((r) => r.town !== 'IBARRETA'), '2026-12'), /ibarreta tiene 0/);
  });

  it('completa un día perdido de una serie regular, nada más', () => {
    assert.deepEqual(interiorDays('1-3-5-7-9-11-13-15-1 -19-21', 31), [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21]);
    assert.deepEqual(interiorDays('9-20', 31), [9, 20]);
    assert.deepEqual(interiorDays('1-5-9-13-17-21- 25-29', 31), [1, 5, 9, 13, 17, 21, 25, 29]);
    assert.deepEqual(interiorDays('2-7-17-20', 31), [2, 7, 17, 20]);
  });

  it('busca el PDF del interior del mes; otro mes, null', async () => {
    const PAGE = '<h2>Farmacias de Turnos de Diciembre</h2><a href="https://archivos.formosa.gob.ar/media/uploads/archivo_turnos/archivo_turnos_aaa1.pdf">x</a><a href="https://archivos.formosa.gob.ar/media/uploads/archivo_turnos/archivo_turnos_bbb2.pdf">x</a>';
    const fetchImpl = (async (u: string) =>
      new Response(u.endsWith('aaa1.pdf') ? blankPdf('TURNOS DE FARMACIAS FORMOSA CAPITAL DICIEMBRE 2026') : u.endsWith('bbb2.pdf') ? blankPdf('TURNOS DE FARMACIAS INTERIOR PROVINCIAL DICIEMBRE 2026') : new TextEncoder().encode(PAGE))) as unknown as typeof fetch;
    const r = (await loadFormosaInterior('clorinda', '2026-12', fetchImpl, async () => TEXTS))!;
    assert.equal(Object.keys(r.days).length, 30);
    assert.equal(await loadFormosaInterior('clorinda', '2027-01', fetchImpl, async () => TEXTS), null);
  });
});
