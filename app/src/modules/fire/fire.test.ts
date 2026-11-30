import { describe, expect, it } from 'vitest';
import raw from './fire-AR.json';
import { AR_PROVINCES, boilMinutes, provinceAt, provinceFire, regionOf, type FireData } from './fire';
import { hasFireFigure } from './FireFigure';

const data = raw as unknown as FireData;

describe('Fuego', () => {
  it('minutos de hervor según la altura (CDC: 1 minuto; 3 por encima de unos 2000 m; sin altura, el más largo)', () => {
    const t = [{ upToM: 1980, minutes: 1 }, { minutes: 3 }];
    expect(boilMinutes(t, 500)).toBe(1);
    expect(boilMinutes(t, 1980)).toBe(1);
    expect(boilMinutes(t, 3200)).toBe(3);
    expect(boilMinutes(t, null)).toBe(3);
  });

  it('la región de leñas sale de la provincia, sin importar las tildes', () => {
    const regions = [{ id: 'a', name: 'A', provinces: ['Río Negro'], woods: [], tinder: [] }];
    expect(regionOf(regions, 'Rio Negro')?.id).toBe('a');
    expect(regionOf(regions, 'Salta')).toBeNull();
    expect(regionOf(regions, null)).toBeNull();
  });

  it('los datos: 9 fogatas y 7 formas de encender con pasos, fuentes que existen y la tabla de hervor del CDC', () => {
    expect(data.lays).toHaveLength(9);
    expect(data.methods).toHaveLength(7);
    const ids = new Set(data.sources.map((s) => s.id));
    for (const x of [...data.lays, ...data.methods]) {
      expect(x.steps.length, x.id).toBeGreaterThan(0);
      for (const s of x.src) expect(ids.has(s), `${x.id}: ${s}`).toBe(true);
    }
    expect(boilMinutes(data.boil.byAltitude, 3000)).toBe(3);
    expect(data.nationalPhones.map((p) => p.number)).toEqual(expect.arrayContaining(['911', '100']));
    // El descargo de «si te alcanza un incendio» sin revisar por un brigadista va aparte de lo oficial.
    expect(data.wildfire.official.length).toBeGreaterThan(0);
  });

  it('la provincia según la ubicación, con los contornos del mapa base (sin paquete)', async () => {
    const geo = (await import('@/modules/weathermap/geo-data.json')).default as { regions: { country: string; name: string; rings: number[][] }[] };
    expect(provinceAt(geo.regions, -41.1335, -71.3103)).toBe('Río Negro'); // Bariloche
    expect(provinceAt(geo.regions, -31.4201, -64.1888)).toBe('Córdoba');
    expect(provinceAt(geo.regions, -34.6037, -58.3816)).toBe('Ciudad de Buenos Aires');
    expect(provinceAt(geo.regions, -34.9011, -56.1645)).toBeNull(); // Montevideo
    // Y la región de leñas sale de ese nombre; las reglas, si la provincia las tiene.
    expect(regionOf(data.regions, 'Río Negro')).not.toBeNull();
    expect(provinceFire(data, 'Rio Negro')?.phones.length).toBeGreaterThan(0);
    expect(provinceFire(data, 'Salta')).toBeUndefined();
    expect(AR_PROVINCES).toHaveLength(24);
  });

  // Los 16 dibujos van en la primera versión publicada (decisión del dueño).
  it('cada técnica tiene su dibujo', () => {
    const missing = [...data.lays, ...data.methods].map((x) => x.id).filter((id) => !hasFireFigure(id));
    expect(missing).toEqual([]);
  });
});
