import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countryFiles, downloadsSilently, faunaFiles, fileBytes, fishFiles, formatBytes, isSharedPackFile, networkInfo, plantsFiles } from './countryDownload';
import { SERVICE_CATEGORIES } from './services';

describe('descarga de los datos de un país', () => {
  it('los archivos de cada país: paquete, servicios, parques y repetidoras que corresponden', () => {
    const pe = countryFiles('PE');
    expect(pe).toContain('PE.json');
    expect(pe).toContain('parks-PE.json');
    expect(pe).toContain('fuel-PE.json');
    expect(pe).not.toContain('repeaters-CL.json');
    // Sin contar la geología (y con los barrios populares, los senderos, los cerros y las zonas para drones) (el paquete de cada país se suma solo cuando existe su archivo).
    expect(pe.filter((f) => !f.startsWith('geology-')).length).toBe(1 + SERVICE_CATEGORIES.length + 1 + 1 + 1 + 2 + 3 + 1);
    expect(pe).toEqual(expect.arrayContaining(['trails-PE.json', 'geo-PE.json', 'passes-CL.json', 'passes-BR.json', 'passes-PE.json']));
    expect(pe).not.toContain('passes-AR.json');
    expect(pe).not.toContain('trails-CL.json');
    expect(pe).toContain('popular-PE.json');
    expect(pe).toContain('ecoregions.json');
    // Argentina: sin paquete (viene con la app), pero con los servicios y, por la cordillera, los parques y repetidoras de Chile.
    const ar = countryFiles('AR');
    expect(ar).not.toContain('AR.json');
    expect(ar).toEqual(expect.arrayContaining(['fuel-AR.json', 'parks-CL.json', 'repeaters-CL.json', 'crime-AR-CABA.json', 'popular-AR.json', 'airspace-AR.json', 'military-AR.json']));
    expect(countryFiles('CL')).not.toContain('airspace-AR.json');
    expect(countryFiles('CL')).not.toContain('crime-AR-CABA.json');
    expect(countryFiles('UY')).toEqual(expect.arrayContaining(['crime-UY-MVD.json', 'crime-UY-HD.json']));
    expect(countryFiles('CL')).toContain('popular-CL.json');
    expect(countryFiles('UY')).toContain('popular-UY.json');
    expect(countryFiles('CL')).not.toContain('popular-AR.json');
    expect(countryFiles('UY')).toContain('parks-UY.json');
    expect(countryFiles('PY')).toEqual(expect.arrayContaining(['PY.json', 'parks-PY.json', 'fuel-PY.json']));
  });

  it('cada paquete trae su catálogo común (pesca, también el de fauna) y fauna y plantas los límites del país (lo compartido no decide si está bajado)', () => {
    expect(faunaFiles('AR')).toEqual(['fauna-especies.json', 'fauna-AR.json', 'limites-AR.json']);
    expect(plantsFiles('AR')).toEqual(['plants-especies.json', 'plants-AR.json', 'fungi-especies.json', 'fungi-AR.json', 'limites-AR.json']);
    // Pesca: su catálogo y el de Fauna (fichas y fotos de los mariscos).
    expect(fishFiles('AR')).toEqual(['fish-especies.json', 'fish-AR.json', 'fauna-especies.json']);
    // Chile: su paquete, el mismo catálogo común y sus límites (regiones y provincias).
    expect(faunaFiles('CL')).toEqual(['fauna-especies.json', 'fauna-CL.json', 'limites-CL.json']);
    expect(plantsFiles('CL')).toEqual(['plants-especies.json', 'plants-CL.json', 'fungi-especies.json', 'fungi-CL.json', 'limites-CL.json']);
    // Un país sin fauna no ofrece nada.
    expect(faunaFiles('UY')).toEqual([]);
    expect(['fauna-especies.json', 'fish-especies.json', 'plants-especies.json', 'fungi-especies.json', 'limites-AR.json'].every(isSharedPackFile)).toBe(true);
    expect(['fauna-AR.json', 'plants-AR.json', 'fungi-AR.json'].some(isSharedPackFile)).toBe(false);
  });

  it('los pesos coinciden con los archivos de public/data (si esta prueba falla: `npm run data-sizes`)', () => {
    const dir = new URL('../../../public/data/', import.meta.url);
    const real = readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const country of ['AR', 'CL', 'UY', 'BO', 'PE', 'PY'] as const) {
      for (const f of countryFiles(country)) {
        expect(existsSync(new URL(f, dir)), `${f} no existe`).toBe(true);
        const actual = statSync(new URL(f, dir)).size;
        expect(Math.abs(fileBytes(f) - actual) / actual, `${f}: el peso guardado no coincide`).toBeLessThan(0.1);
      }
    }
    expect(real.length).toBeGreaterThan(40);
  });

  it('el índice de la app (public/data/index.json) coincide con los archivos (si falla: `npm run data-sizes`)', () => {
    const dir = new URL('../../../public/data/', import.meta.url);
    const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as { files: Record<string, { date: string; bytes: number }> };
    const real = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json');
    expect(Object.keys(index.files).sort()).toEqual(real.sort());
    for (const f of real) {
      const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { generatedAt?: unknown };
      expect(index.files[f]!.date, `${f}: la fecha del índice no coincide`).toBe(typeof d?.generatedAt === 'string' ? d.generatedAt : '');
      expect(index.files[f]!.bytes, `${f}: el peso del índice no coincide`).toBe(statSync(new URL(f, dir)).size);
    }
  });

  it('sin Wi-Fi seguro se pregunta: solo Wi-Fi o cable sin ahorro de datos baja solo', () => {
    expect(networkInfo({ connection: { type: 'wifi' } })).toEqual({ kind: 'wifi', saveData: false });
    expect(networkInfo({ connection: { type: 'ethernet' } }).kind).toBe('wifi');
    expect(networkInfo({ connection: { type: 'cellular' } }).kind).toBe('cellular');
    // iPhone y la mayoría de los navegadores: no dicen el tipo → desconocida.
    expect(networkInfo({}).kind).toBe('unknown');
    expect(networkInfo({ connection: { type: undefined } }).kind).toBe('unknown');
    expect(downloadsSilently({ kind: 'wifi', saveData: false })).toBe(true);
    expect(downloadsSilently({ kind: 'wifi', saveData: true })).toBe(false);
    expect(downloadsSilently({ kind: 'cellular', saveData: false })).toBe(false);
    expect(downloadsSilently({ kind: 'unknown', saveData: false })).toBe(false);
  });

  it('el peso se muestra en MB o KB', () => {
    expect(formatBytes(4_400_000, 'es')).toBe('4,2 MB');
    expect(formatBytes(300_000, 'es')).toBe('293 KB');
    expect(formatBytes(10, 'en')).toBe('1 KB');
  });
});
