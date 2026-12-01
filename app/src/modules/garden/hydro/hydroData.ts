/**
 * Datos de hidroponía y acuaponía (`hydro-AR.json`, dentro de la app): fichas de sistemas, cultivos aptos con su pH y EC, soluciones
 * nutritivas, problemas y acuaponía. Los arma `tools/hydro-data/build.mjs` desde la investigación en `~/vikarg-fishing-work/hidroponia/`,
 * con la misma validación que Fuego y las trampas (cada texto con su confianza y fuentes).
 */
import type { HydroSystemKind } from '@/core/model/types';
import type { Confidence, FireSource, Item } from '@/modules/fire/fire';
import type { Range } from './hydro';

export type { Confidence, Item };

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
  problems: { symptom: string; cause: string; fix: string; conf: Confidence; src: string[] }[];
  aqua: {
    /** El ciclo del nitrógeno y cómo «ciclar» el sistema. */
    cycle: Item[];
    /** Relación peces/plantas y alimento. */
    density: Item[];
    /** Rangos del agua. */
    water: { param: 'ammonia' | 'nitrite' | 'nitrate' | 'ph' | 'temp' | 'oxygen'; range: Range; unit: string; text: string; conf: Confidence; src: string[] }[];
    /** Peces que se pueden criar, por región, con su temperatura y lo que dice la norma. */
    fish: { id: string; name: string; regions: string; tempC: Range; legal: string; conf: Confidence; src: string[] }[];
    /** Si se corta la luz: la aireación de respaldo. */
    powerCut: Item[];
    health: Item[];
  };
}
