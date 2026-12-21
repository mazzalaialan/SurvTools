import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePySup } from './pySup.mjs';

const text = `  Anexo A                                                                   SGP – RPA / RPAS
  1      SGP-RPA/S ROGA       25°17'35,00" S    57°36'05,00" W   500M    1500M     PODER EJECUTIVO
                                                                                      CONGRESO
  2      SGP-RPA/S BAHIA      25°23'48,26" S    57°30'06,98" W   450M    1500M
                                                                                       NACIONAL
        SGP-RPA/S PEN. SOC.                                                        VICEMINISTERIO DE
  27                          25°28'02,00" S    54°48'06,00" W   300M    1500M
            MINGA GUAZU                                                            POLITICA CRIMINAL
  Anexo B                                                                       SGR – RPA / RPAS
   1     SGR-RPA/S SGAS      25°14'23,44" S    57°31'08,87" W   8500M    150M            DINAC
`;

test('suplemento DINAC: prohibidas y restringidas, con nombre partido en dos renglones e institución', () => {
  const z = parsePySup(text);
  assert.equal(z.length, 4);
  assert.deepEqual(z[0], { t: 'P', id: 1, n: 'ROGA', inst: 'PODER EJECUTIVO', lat: -25.29306, lon: -57.60139, r: 500, h: 1500 });
  assert.equal(z[1].n, 'BAHIA');
  assert.equal(z[2].n, 'PEN. SOC. MINGA GUAZU');
  assert.equal(z[2].inst, 'VICEMINISTERIO DE POLITICA CRIMINAL');
  assert.deepEqual([z[3].t, z[3].n, z[3].r, z[3].h, z[3].inst], ['R', 'SGAS', 8500, 150, 'DINAC']);
});
