/**
 * Balanza Xiaomi (punto 26), etapa 3: composición corporal ESTIMADA con la impedancia de la balanza. Fórmula publicada de Sun y otros,
 * «Development of bioelectrical impedance analysis prediction equations for body composition with the use of a multicomponent model for
 * use in epidemiologic surveys», Am J Clin Nutr 2003;77(2):331-340 (doi:10.1093/ajcn/77.2.331), hecha con 1829 personas de 12 a 94 años
 * (NHANES III). Coeficientes verificados el 2026-12-09 en dos trabajos que la citan (Peltz y otros 2010; validación en migrantes indios
 * asiáticos), porque el texto completo de la revista no está abierto:
 *
 *   hombres: MLG = −10,68 + 0,65·A²/R + 0,26·P + 0,02·R
 *   mujeres: MLG = −9,53 + 0,69·A²/R + 0,17·P + 0,02·R
 *
 * (MLG masa libre de grasa en kg, A altura en cm, R impedancia en Ω, P peso en kg). No es la de Xiaomi (esa no es pública). La fórmula se
 * hizo con equipos de mano a pie y la balanza mide de pie a pie: sirve como tendencia de la misma persona, no como valor clínico.
 */

export type BodySex = 'm' | 'f';

export interface BodyComposition {
  /** Masa libre de grasa (músculo, hueso, agua, órganos), kg. */
  ffmKg: number;
  fatKg: number;
  fatPct: number;
}

/** Edades con las que se hizo la fórmula. */
export const COMP_AGE: [number, number] = [12, 94];

export function estimateComposition(o: { kg: number; cm: number; ohm: number; sex: BodySex; age: number }): BodyComposition | null {
  const { kg, cm, ohm, sex, age } = o;
  if (!(kg > 0) || !(cm >= 100 && cm <= 230) || !(ohm >= 200 && ohm < 3000) || age < COMP_AGE[0] || age > COMP_AGE[1]) return null;
  const hr = (cm * cm) / ohm;
  const ffm = sex === 'm' ? -10.68 + 0.65 * hr + 0.26 * kg + 0.02 * ohm : -9.53 + 0.69 * hr + 0.17 * kg + 0.02 * ohm;
  const fat = kg - ffm;
  const pct = (fat / kg) * 100;
  // Fuera de lo posible (medida rara, calzado o mal parado): mejor nada que un número sin sentido.
  if (!(pct >= 3 && pct <= 70)) return null;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { ffmKg: r1(ffm), fatKg: r1(fat), fatPct: r1(pct) };
}

/** Años cumplidos al día `day` (AAAA-MM-DD). */
export function ageAt(birth: string, day: string): number {
  const [by, bm, bd] = birth.split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
