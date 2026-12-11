import { inflateRawSync } from 'node:zlib';

/**
 * Lectores mínimos de planillas y documentos de Office, sin dependencias, para los calendarios de farmacias de turno que se publican así
 * (Chubut: XLS, XLSX y DOC; pharmacy/month.ts). Leen solo el texto y los números de las celdas, no el formato. El servidor no tiene
 * LibreOffice: por eso se leen a mano.
 *
 * - CFB (Compound File Binary, el contenedor de .xls y .doc): los «streams» por nombre.
 * - XLS (BIFF8): las filas de cada hoja (texto de la tabla de cadenas compartidas, números, fórmulas con su resultado).
 * - DOC (Word 97-2003): el texto del documento, por la tabla de piezas.
 * - XLSX: zip con XML; las filas de cada hoja.
 */

/** Los streams de un archivo CFB, por nombre. */
export function cfbStreams(buf: Buffer): Map<string, Buffer> {
  if (buf.readUInt32LE(0) !== 0xe011cfd0) throw new Error('no es un archivo de Office (CFB)');
  const sectorSize = 1 << buf.readUInt16LE(0x1e);
  const miniSize = 1 << buf.readUInt16LE(0x20);
  const sector = (n: number) => buf.subarray(512 + n * sectorSize, 512 + (n + 1) * sectorSize);
  // DIFAT: los primeros 109 sectores del FAT están en el encabezado; el resto, en una cadena aparte.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = buf.readInt32LE(0x4c + i * 4);
    if (s >= 0) fatSectors.push(s);
  }
  let dif = buf.readInt32LE(0x44);
  for (let n = buf.readUInt32LE(0x48); n > 0 && dif >= 0; n--) {
    const d = sector(dif);
    for (let i = 0; i < sectorSize / 4 - 1; i++) {
      const s = d.readInt32LE(i * 4);
      if (s >= 0) fatSectors.push(s);
    }
    dif = d.readInt32LE(sectorSize - 4);
  }
  const fat: number[] = [];
  for (const s of fatSectors) {
    const d = sector(s);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(d.readInt32LE(i * 4));
  }
  const chain = (start: number, next: number[]) => {
    const out: number[] = [];
    for (let s = start; s >= 0 && out.length < next.length; s = next[s]!) out.push(s);
    return out;
  };
  const readChain = (start: number) => Buffer.concat(chain(start, fat).map(sector));
  const dir = readChain(buf.readInt32LE(0x30));
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = dir.readUInt16LE(o + 0x40);
    entries.push({
      name: dir.subarray(o, o + Math.max(0, len - 2)).toString('utf16le'),
      type: dir[o + 0x42]!,
      start: dir.readInt32LE(o + 0x74),
      size: dir.readUInt32LE(o + 0x78),
    });
  }
  const root = entries[0]!;
  const miniStream = readChain(root.start);
  const miniFat: number[] = [];
  const mf = readChain(buf.readInt32LE(0x3c));
  for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mf.readInt32LE(i));
  const cutoff = buf.readUInt32LE(0x38);
  const out = new Map<string, Buffer>();
  for (const e of entries) {
    if (e.type !== 2) continue;
    const data =
      e.size < cutoff
        ? Buffer.concat(chain(e.start, miniFat).map((s) => miniStream.subarray(s * miniSize, (s + 1) * miniSize)))
        : readChain(e.start);
    out.set(e.name, data.subarray(0, e.size));
  }
  return out;
}

export type Sheet = { name: string; rows: string[][] };

/** Un número de celda como texto («1», «3.5»): las fechas quedan como número de serie de Excel. */
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(6))));

/** RK: número comprimido de BIFF (entero de 30 bits o los 30 bits altos de un double, quizás ÷100). */
function rk(v: number): number {
  const div = v & 1;
  let n: number;
  if (v & 2) n = v >> 2;
  else {
    const b = Buffer.alloc(8);
    b.writeInt32LE(v & 0xfffffffc, 4);
    n = b.readDoubleLE(0);
  }
  return div ? n / 100 : n;
}

/** Las hojas de un .xls (BIFF8), con sus filas de texto. */
export function xlsSheets(buf: Buffer): Sheet[] {
  const wb = cfbStreams(buf).get('Workbook') ?? cfbStreams(buf).get('Book');
  if (!wb) throw new Error('XLS sin «Workbook»');
  // Registros: tipo, largo, datos.
  const recs: { type: number; data: Buffer }[] = [];
  for (let o = 0; o + 4 <= wb.length; ) {
    const type = wb.readUInt16LE(o);
    const len = wb.readUInt16LE(o + 2);
    recs.push({ type, data: wb.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
  }
  // Tabla de cadenas compartidas (SST + CONTINUE): una cadena puede cortarse entre registros, y cada CONTINUE vuelve a decir si los
  // caracteres que siguen son de 1 o 2 bytes.
  const sst: string[] = [];
  const si = recs.findIndex((r) => r.type === 0x00fc);
  if (si >= 0) {
    const parts = [recs[si]!.data];
    for (let i = si + 1; recs[i]?.type === 0x003c; i++) parts.push(recs[i]!.data);
    let p = 0;
    let off = 8;
    const total = parts[0]!.readUInt32LE(4);
    const cur = () => parts[p]!;
    const need = (n: number) => {
      if (off + n > cur().length && p + 1 < parts.length) (p++, (off = 0));
    };
    for (let k = 0; k < total && p < parts.length; k++) {
      need(3);
      let chars = cur().readUInt16LE(off);
      let flags = cur()[off + 2]!;
      off += 3;
      const rich = flags & 8 ? (need(2), cur().readUInt16LE(off)) : 0;
      if (flags & 8) off += 2;
      const ext = flags & 4 ? (need(4), cur().readUInt32LE(off)) : 0;
      if (flags & 4) off += 4;
      let s = '';
      while (chars > 0) {
        if (off >= cur().length) {
          p++;
          off = 0;
          flags = cur()[0]!;
          off = 1;
        }
        const wide = flags & 1;
        const avail = Math.floor((cur().length - off) / (wide ? 2 : 1));
        const n = Math.min(chars, avail);
        s += wide ? cur().subarray(off, off + n * 2).toString('utf16le') : cur().subarray(off, off + n).toString('latin1');
        off += n * (wide ? 2 : 1);
        chars -= n;
      }
      // Lo que sigue (formato y extensiones) se saltea, aunque cruce a otro registro.
      let skip = rich * 4 + ext;
      while (skip > 0) {
        const n = Math.min(skip, cur().length - off);
        off += n;
        skip -= n;
        if (skip > 0) (p++, (off = 0));
      }
      sst.push(s);
    }
  }
  const names = recs.filter((r) => r.type === 0x0085).map((r) => {
    const d = r.data;
    const len = d[6]!;
    return d[7]! & 1 ? d.subarray(8, 8 + len * 2).toString('utf16le') : d.subarray(8, 8 + len).toString('latin1');
  });
  const sheets: Sheet[] = [];
  let sheet: Sheet | null = null;
  let bof = 0;
  let pendingFormula: [number, number] | null = null;
  const set = (r: number, c: number, v: string) => {
    if (!sheet) return;
    const row = (sheet.rows[r] ??= []);
    row[c] = v;
  };
  for (const { type, data: d } of recs) {
    if (type === 0x0809) {
      bof++;
      // El primer BOF es el del libro; los siguientes, uno por hoja.
      if (bof > 1) sheets.push((sheet = { name: names[sheets.length] ?? `Hoja${sheets.length + 1}`, rows: [] }));
      continue;
    }
    if (!sheet) continue;
    if (type === 0x00fd) set(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? '');
    else if (type === 0x0203) set(d.readUInt16LE(0), d.readUInt16LE(2), num(d.readDoubleLE(6)));
    else if (type === 0x027e) set(d.readUInt16LE(0), d.readUInt16LE(2), num(rk(d.readInt32LE(6))));
    else if (type === 0x00bd) {
      const r = d.readUInt16LE(0);
      const first = d.readUInt16LE(2);
      for (let i = 0; 4 + i * 6 + 6 <= d.length - 2; i++) set(r, first + i, num(rk(d.readInt32LE(4 + i * 6 + 2))));
    } else if (type === 0x0006) {
      // Fórmula: si el resultado es un número está acá; si es texto, viene en el registro STRING siguiente.
      const r = d.readUInt16LE(0);
      const c = d.readUInt16LE(2);
      if (d.readUInt16LE(12) === 0xffff) pendingFormula = d[6] === 0 ? [r, c] : null;
      else set(r, c, num(d.readDoubleLE(6)));
    } else if (type === 0x0207 && pendingFormula) {
      const len = d.readUInt16LE(0);
      set(pendingFormula[0], pendingFormula[1], d[2]! & 1 ? d.subarray(3, 3 + len * 2).toString('utf16le') : d.subarray(3, 3 + len).toString('latin1'));
      pendingFormula = null;
    } else if (type === 0x0204) {
      const len = d.readUInt16LE(6);
      set(d.readUInt16LE(0), d.readUInt16LE(2), d[8]! & 1 ? d.subarray(9, 9 + len * 2).toString('utf16le') : d.subarray(9, 9 + len).toString('latin1'));
    }
  }
  for (const s of sheets) s.rows = Array.from(s.rows, (r) => Array.from(r ?? [], (c) => c ?? ''));
  return sheets;
}

/** El texto de un .doc (Word 97-2003), con un renglón por párrafo. */
export function docText(buf: Buffer): string {
  const streams = cfbStreams(buf);
  const wd = streams.get('WordDocument');
  if (!wd) throw new Error('DOC sin «WordDocument»');
  const table = streams.get(wd.readUInt16LE(0x0a) & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('DOC sin tabla');
  const fcClx = wd.readUInt32LE(0x01a2);
  const lcbClx = wd.readUInt32LE(0x01a6);
  const clx = table.subarray(fcClx, fcClx + lcbClx);
  let o = 0;
  while (clx[o] === 0x01) o += 3 + clx.readUInt16LE(o + 1);
  if (clx[o] !== 0x02) throw new Error('DOC sin tabla de piezas');
  const lcb = clx.readUInt32LE(o + 1);
  const plc = clx.subarray(o + 5, o + 5 + lcb);
  const n = (lcb - 4) / 12;
  let text = '';
  for (let i = 0; i < n; i++) {
    const cp0 = plc.readUInt32LE(i * 4);
    const cp1 = plc.readUInt32LE((i + 1) * 4);
    const fc = plc.readUInt32LE((n + 1) * 4 + i * 8 + 2);
    const chars = cp1 - cp0;
    if (fc & 0x40000000) {
      const start = (fc & ~0x40000000) / 2;
      text += wd.subarray(start, start + chars).toString('latin1');
    } else text += wd.subarray(fc, fc + chars * 2).toString('utf16le');
  }
  return text.replace(/\r/g, '\n').replace(/[\x07\x0b\x0c]/g, '\n').replace(/[\x00-\x08\x0e-\x1f]/g, '');
}

/** Los archivos de un .zip (solo «guardado» y «deflate», que es lo que usa .xlsx). */
export function unzip(buf: Buffer): Map<string, Buffer> {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('no es un zip');
  const count = buf.readUInt16LE(eocd + 10);
  let o = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(o + 10);
    const size = buf.readUInt32LE(o + 20);
    const nameLen = buf.readUInt16LE(o + 28);
    const extra = buf.readUInt16LE(o + 30);
    const comment = buf.readUInt16LE(o + 32);
    const local = buf.readUInt32LE(o + 42);
    const name = buf.subarray(o + 46, o + 46 + nameLen).toString('utf8');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    out.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    o += 46 + nameLen + extra + comment;
  }
  return out;
}

const xmlText = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Las hojas de un .xlsx, con sus filas de texto. */
export function xlsxSheets(buf: Buffer): Sheet[] {
  const files = unzip(buf);
  const shared = [...(files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlText(t[1]!)).join(''),
  );
  const wb = files.get('xl/workbook.xml')?.toString('utf8') ?? '';
  const names = [...wb.matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => xmlText(m[1]!));
  const sheets: Sheet[] = [];
  for (let i = 1; files.has(`xl/worksheets/sheet${i}.xml`); i++) {
    const xml = files.get(`xl/worksheets/sheet${i}.xml`)!.toString('utf8');
    const rows: string[][] = [];
    for (const c of xml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...c[1]!].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const row = Number(c[2]) - 1;
      const t = c[3]!.match(/t="(\w+)"/)?.[1];
      const v = c[4]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const inline = c[4]?.match(/<is>([\s\S]*?)<\/is>/)?.[1];
      const value = t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? xmlText(inline ?? '') : v != null ? xmlText(v) : '';
      (rows[row] ??= [])[col] = value;
    }
    sheets.push({ name: names[i - 1] ?? `Hoja${i}`, rows: Array.from(rows, (r) => Array.from(r ?? [], (x) => x ?? '')) });
  }
  return sheets;
}
