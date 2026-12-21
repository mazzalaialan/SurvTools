/**
 * Zonas prohibidas (SU P) de la AIP de Uruguay, ENR 5.1 (DINACIA, PDF pasado por `pdftotext -layout`): cada una es un círculo con
 * centro y radio. Devuelve { id, n, r (m), h (m), res, lat, lon }. «SU P General» (unidades militares, sin geometría) no entra: va en
 * military-UY.json. La SU P18 es un sector cortado por el límite con la Argentina: se devuelve el círculo entero (aproximado).
 */
const dms = (d, m, s) => Number(d) + Number(m) / 60 + Number(s) / 3600;

export function parseUyEnr51(text) {
  const prohibited = text.slice(0, text.search(/\n *RESTRICTED AREAS\n/));
  const zones = [];
  for (const block of prohibited.split(/\n(?= SU P\d+)/).slice(1)) {
    const id = block.match(/^ SU P(\d+)/)[1];
    const rad = block.match(/Circle(?: section)?(?: of)? ([\d.]+) ?(KM|M) radius/);
    // La longitud a veces trae un decimal de segundo pegado (SU P9: 05555535W = 55°55'53,5").
    const c = block.match(/(\d{2})(\d{2})(\d{2})S\/(\d{3})(\d{2})(\d{2})(\d?)W/);
    if (!rad || !c) throw new Error(`SU P${id}: sin círculo o sin centro`);
    const first = block.split('\n')[0];
    const name = first.replace(/^ SU P\d+ ?/, '').split(/\s{2,}/)[0];
    zones.push({
      id: `SU P${id}`,
      n: name || (block.match(/\(([^)]+)\)/)?.[1] ?? ''),
      r: Number(rad[1]) * (rad[2] === 'KM' ? 1000 : 1),
      h: Number(first.match(/(\d+) M\s/)[1]),
      res: (block.match(/(?:DINACIA Resolution|Dec\.) [\d/]+/)?.[0] ?? '').replace('DINACIA Resolution', 'Res. DINACIA'),
      lat: -Math.round(dms(c[1], c[2], c[3]) * 1e5) / 1e5,
      lon: -Math.round(dms(c[4], c[5], `${c[6]}.${c[7] || 0}`) * 1e5) / 1e5,
    });
  }
  return zones;
}
