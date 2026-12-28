// Fecha de nacimiento completa (AAAA-MM-DD) o aproximada (AAAA o AAAA-MM, desde 0.195, en mascotas).

/** Edad en años cumplidos a una fecha dada. Con nacimiento aproximado (solo año, o mes y año), lo que falta cuenta como el 1.º de enero o el 1.º del mes. */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm = 1, bd = 1] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty! - by! - (tm! < bm || (tm === bm && td! < bd) ? 1 : 0);
}

/** Nacimiento aproximado: «2022» (solo el año) o «2022-03» (mes y año). */
export function isApproxBirth(birthDate: string | null | undefined): boolean {
  return !!birthDate && /^\d{4}(-\d{2})?$/.test(birthDate);
}

/** «2022» y «2022-03-14» no se contradicen: una es el principio de la otra. */
export function birthCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  return !a || !b || a.startsWith(b) || b.startsWith(a);
}

/** De dos nacimientos compatibles, el más preciso. */
export const preciserBirth = (a: string | null, b: string | null): string | null => ((b?.length ?? 0) > (a?.length ?? 0) ? b : a);

/** «14/3/2022», «3/2022» o «2022», según lo cargado. */
export function birthLabel(birthDate: string, language: string): string {
  const [y, m, d] = birthDate.split('-').map(Number);
  if (d) return new Date(y!, m! - 1, d, 12).toLocaleDateString(language, { day: 'numeric', month: 'numeric', year: 'numeric' });
  if (m) return `${m}/${y}`;
  return String(y);
}
