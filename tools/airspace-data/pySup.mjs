/**
 * Zonas prohibidas (Anexo A) y restringidas (Anexo B) para drones de Paraguay: Res. DINAC 1049/2026, SUP AIP A03/C03 2026, leído con
 * `pdftotext -layout`. Cada zona es un círculo (centro y radio) con su altura. El nombre y la institución vienen partidos en el renglón
 * de arriba y el de abajo del de las coordenadas (o en el mismo renglón): se juntan.
 */
const DATA = /^\s*(\d+)\s+(.*?)\s*(\d+)°(\d+)'([\d,]+)"\s*S\s+(\d+)°(\d+)'([\d,]+)"\s*W\s+(\d+)\s*M\s+(\d+)\s*M\s*(.*)$/;
const dms = (d, m, s) => -(+d + +m / 60 + +s.replace(',', '.') / 3600);
/** Renglón de texto suelto → [izquierda (nombre), derecha (institución)], partido por el primer hueco largo. */
function halves(line) {
  if (!line?.trim() || DATA.test(line)) return ['', ''];
  const m = /^(\s*)(.*?)(\s{6,}(.*))?$/.exec(line.trimEnd());
  // Texto que empieza muy a la derecha es solo de la columna de la institución.
  if (m[1].length > 60) return ['', line.trim()];
  return [m[2].trim(), (m[4] ?? '').trim()];
}

export function parsePySup(text) {
  const lines = text.split('\n');
  const zones = [];
  let kind = null;
  lines.forEach((line, i) => {
    if (/Anexo A/.test(line)) kind = 'P';
    if (/Anexo B/.test(line)) kind = 'R';
    const m = DATA.exec(line);
    if (!m || !kind) return;
    // Un renglón suelto entre dos zonas pegadas es de la que no tiene la institución en su propio renglón (la de abajo, si las dos).
    const own = (l) => !!DATA.exec(l ?? '')?.[11].trim();
    const header = (l) => /A CARGO|Anexo|RPA \/ RPAS|GUBERNAMENTAL|INSTITUCI/.test(l ?? '');
    const raw = header(lines[i - 1]) ? ['', ''] : halves(lines[i - 1]);
    // El nombre de arriba siempre empieza con «SGP-RPA/S» o «SGR-RPA/S»: ese sí es de esta zona aunque el renglón sea compartido.
    const above = DATA.test(lines[i - 2] ?? '') && own(line) ? [/^SG[PR]/.test(raw[0]) ? raw[0] : '', ''] : raw;
    const below = DATA.test(lines[i + 2] ?? '') && !own(lines[i + 2]) ? ['', ''] : halves(lines[i + 1]);
    const name = (m[2] || [above[0], below[0]].filter(Boolean).join(' ')).replace(/^SG[PR][- ]RPA\/S\s*/, '').trim();
    const inst = [above[1], m[11].trim(), below[1]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    zones.push({ t: kind, id: +m[1], n: name, inst, lat: Math.round(dms(m[3], m[4], m[5]) * 1e5) / 1e5, lon: Math.round(dms(m[6], m[7], m[8]) * 1e5) / 1e5, r: +m[9], h: +m[10] });
  });
  return zones;
}
