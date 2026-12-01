/**
 * Datos de hidroponía y acuaponía (`hydro-AR.json`, dentro de la app): fichas de sistemas, cultivos aptos con su pH y EC, soluciones
 * nutritivas, problemas y acuaponía. Los arma `tools/hydro-data/build.mjs` desde la investigación en `~/vikarg-fishing-work/hidroponia/`,
 * con la misma validación que Fuego y las trampas (cada texto con su confianza y fuentes).
 */
import type { HydroSystemKind } from '@/core/model/types';
import type { Confidence, FireSource, Item } from '@/modules/fire/fire';
import type { Range } from './hydro';

export type { Confidence, Item };

/**
 * Fuentes de uso no comercial (INTA «ABC de la hidroponía», CC BY-NC-SA 4.0; FAO 589, uso no comercial con crédito): se usan mientras la app
 * sea gratuita y sin publicidad (política de datos del proyecto, CLAUDE.md). En una copia paga (`COMMERCIAL_BUILD`) sale todo lo que se
 * apoya SOLO en ellas.
 */
export const NON_COMMERCIAL_SOURCES = new Set(['inta-abc', 'fao-589']);

/** Saca de los datos lo que se apoya solo en fuentes no comerciales (para una copia paga). */
export function withoutNonCommercial<T>(x: T, nc: Set<string> = NON_COMMERCIAL_SOURCES): T {
  const onlyNc = (o: unknown) => !!o && typeof o === 'object' && Array.isArray((o as { src?: unknown }).src) && (o as { src: string[] }).src.length > 0 && (o as { src: string[] }).src.every((s) => nc.has(s));
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.filter((e) => !onlyNc(e)).map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, e]) => [k, k === 'sources' && Array.isArray(e) ? e.filter((s: { id: string }) => !nc.has(s.id)) : walk(e)]));
    return v;
  };
  return walk(x) as T;
}

export interface HydroSystemInfo {
  id: HydroSystemKind;
  name: string;
  /** Qué es, en una o dos frases. */
  what: string;
  needsPower: boolean;
  /** Qué pasa si se corta la luz y cuánto aguantan las raíces (o los peces) sin bomba ni aire. */
  powerCut: string;
  pros: string[];
  cons: string[];
  parts: string[];
  steps: string[];
  /** Horas que aguanta sin bomba ni aire antes de que las raíces (o los peces) sufran; null si no depende de la luz (Kratky). */
  survivesWithoutPowerHours: number | null;
  /** Plan de emergencia si se corta la luz, paso a paso. */
  emergencyPlan: string[];
  /** Para el asistente «armá tu sistema»: superficie mínima, costo, dificultad y si va adentro de casa. */
  minAreaM2: number;
  cost: 'bajo' | 'medio' | 'alto';
  skill: 'facil' | 'media' | 'dificil';
  indoor: boolean;
  /** Cada cuántos días medir pH y EC, y cada cuántos cambiar toda la solución (o, en acuaponía, revisar el agua). */
  measureEveryDays: number;
  changeEveryDays: number;
  conf: Confidence;
  src: string[];
}

export interface HydroCrop {
  /** Id del cultivo de la huerta (modules/garden/crops.ts). */
  cropId: string;
  systems: HydroSystemKind[];
  ph: Range;
  /** Conductividad eléctrica, mS/cm. */
  ec: Range;
  /** Macetines que ocupa una planta (1 en la mayoría; 2 o más en tomate, pepino). */
  slotsPerPlant: number;
  daysToHarvest?: [number, number];
  notes?: string;
  conf: Confidence;
  src: string[];
}

export interface HydroSolution {
  id: string;
  name: string;
  kind: 'casera' | 'comercial';
  /** Cada concentrado: cuánto por litro de agua de la solución final. */
  parts: { name: string; perLiter: number; unit: 'ml' | 'g'; what: string }[];
  steps: string[];
  conf: Confidence;
  src: string[];
}

export interface HydroData {
  generatedAt: string;
  sources: FireSource[];
  /** Aviso corto de la sección. */
  notice: string;
  systems: HydroSystemInfo[];
  crops: HydroCrop[];
  /** Cultivos de la huerta que no conviene hacer en hidroponía, y por qué. */
  notSuitable: { cropId: string; why: string; conf: Confidence; src: string[] }[];
  solutions: HydroSolution[];
  /** Cómo medir pH y EC, y qué hacer sin medidor. */
  measuring: Item[];
  /** Cómo corregir el pH (con qué y con qué cuidados). */
  phAdjust: Item[];
  /** Problemas por síntoma. */
  /** Diagnóstico por síntoma, agrupado por dónde se ve (lista guiada, sin fotos). */
  problems: { area: 'hojas' | 'raices' | 'agua' | 'peces' | 'frutos'; symptom: string; cause: string; fix: string; conf: Confidence; src: string[] }[];
  /** Errores típicos de principiante que la app ayuda a evitar. */
  mistakes: Item[];
  /**
   * Fichas extra: almácigo en esponja, sustratos locales baratos, cómo hacerlo sin medidores, seguridad eléctrica y del agua, fuentes de
   * agua (cloro, cloramina, arsénico), qué hacer con la solución usada, invernadero o cobertura, plagas, higiene y glosario.
   */
  guides: { id: string; title: string; items: Item[] }[];
  /** Temperatura del agua de la solución, °C: rango bueno y límites (para el aviso de calor o helada del agua). */
  waterTempC: { ok: Range; danger: Range };
  aqua: {
    /** El ciclo del nitrógeno y cómo «ciclar» el sistema. */
    cycle: Item[];
    /** Relación peces/plantas y alimento. */
    density: Item[];
    /** Rangos del agua. */
    water: { param: 'ammonia' | 'nitrite' | 'nitrate' | 'ph' | 'temp' | 'oxygen'; range: Range; unit: string; text: string; conf: Confidence; src: string[] }[];
    /** Peces que se pueden criar, por región, con su temperatura y lo que dice la norma. */
    fish: { id: string; name: string; regions: string; tempC: Range; legal: string; conf: Confidence; src: string[] }[];
    /** Pasos del ciclado del nitrógeno (asistente), con lo que hay que medir en cada uno. */
    cycleSteps: { title: string; text: string; measure: ('ammonia' | 'nitrite' | 'nitrate' | 'ph')[]; days: Range; conf: Confidence; src: string[] }[];
    /** Alimento: gramos por m² de cama de cultivo por día (regla de la FAO). */
    feedPerM2: Range;
    /** Alimento según la temperatura del agua: % del peso de los peces por día y veces por día (0 = no alimentar). */
    feeding: { tempC: Range; percentBodyWeight: number; timesPerDay: number; conf: Confidence; src: string[] }[];
    /** Si se corta la luz: la aireación de respaldo. */
    powerCut: Item[];
    health: Item[];
  };
}
