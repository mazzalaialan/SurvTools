import type { LucideIcon } from 'lucide-react';
import { Mushroom } from '@/ui/icons/Mushroom';
import {
  Activity,
  CalendarCheck,
  PawPrint,
  Shell,
  Anchor,
  BellRing,
  BookA,
  BookHeart,
  BookOpen,
  BriefcaseMedical,
  Bug,
  Calculator,
  CalendarDays,
  CloudSun,
  Compass,
  FileText,
  Flag,
  Footprints,
  HeartPulse,
  Lasso,
  Magnet,
  Map as MapIcon,
  MapPin,
  Moon,
  Mountain,
  Package,
  Phone,
  Radio,
  RadioReceiver,
  Search,
  Sparkles,
  Spool,
  Link2,
  Sprout,
  Egg,
  Leaf,
  Stethoscope,
  ClipboardList,
  Tags,
  Triangle,
  Users,
  Warehouse, Fish, ListChecks, LifeBuoy, Scale, Shirt, Timer, Metronome, Waves, History, GitCompareArrows, Flame, FlameKindling, CloudRain, TreePine, Droplets, Siren, ShieldCheck, Tent, Snowflake } from 'lucide-react';
import type { Capability, CapabilityMap } from '@/core/capabilities/capabilities';

/** En el orden en que se muestran en Inicio. */
export const SECTIONS = ['comms', 'firstAid', 'orientation', 'weather', 'training', 'documents', 'inventory', 'knots', 'fire', 'shelter', 'garden', 'farm', 'fishing', 'fauna', 'library'] as const;
export type Section = (typeof SECTIONS)[number];

export interface ModuleDef {
  id: string;
  section: Section;
  icon: LucideIcon;
  /** Ruta de la pantalla del módulo. */
  path?: string;
  /** Grupo dentro de la sección (título en la portada de la sección; ver `moduleGroups` en los textos). */
  group?: string;
  /** `true` cuando el módulo ya tiene pantalla. */
  implemented: boolean;
  /** Se oculta cuando este interruptor de Ajustes está apagado (por ejemplo, el equipo de Entrenamiento en copias que no usan el Inventario). */
  hideWhenOff?: 'trainingGear';
  /** Sin estas capacidades el módulo no puede funcionar: se muestra deshabilitado. */
  requires?: Capability[];
  /** Sin estas capacidades funciona con carga manual. */
  degradesWithout?: Capability[];
}

export const MODULES: ModuleDef[] = [
  { id: 'inventory', section: 'inventory', icon: Package, implemented: true, path: '/inventory/items' },
  { id: 'locations', section: 'inventory', icon: Warehouse, implemented: true, path: '/inventory/locations' },
  { id: 'alerts', section: 'inventory', icon: BellRing, implemented: true, path: '/inventory/alerts' },
  { id: 'categories', section: 'inventory', icon: Tags, implemented: true, path: '/inventory/categories' },
  { id: 'recommendations', section: 'inventory', icon: Calculator, implemented: true, path: '/inventory/recommendations' },
  // Comunicaciones (pedido del dueño, 2026-12-17): las rutas siguen en /first-aid/ porque las usan los enlaces y avisos del grupo.
  { id: 'myLocation', section: 'comms', icon: Siren, implemented: true, path: '/first-aid/location', degradesWithout: ['geolocation'] },
  { id: 'contacts', section: 'comms', icon: Phone, implemented: true, path: '/first-aid/contacts' },
  { id: 'group', section: 'comms', icon: Users, implemented: true, path: '/first-aid/group' },
  { id: 'radio', section: 'comms', icon: Radio, implemented: true, path: '/first-aid/radio' },
  { id: 'radioAmFm', section: 'comms', icon: RadioReceiver, implemented: true, path: '/comms/radio-am-fm' },
  { id: 'medical', section: 'firstAid', icon: HeartPulse, implemented: true, path: '/first-aid/medical' },
  { id: 'firstAidGuides', section: 'firstAid', icon: BookHeart, implemented: true, path: '/first-aid/guides' },
  { id: 'kits', section: 'firstAid', icon: BriefcaseMedical, implemented: true, path: '/first-aid/kits' },
  { id: 'documents', section: 'documents', icon: FileText, implemented: true, path: '/documents' },
  { id: 'maps', section: 'orientation', icon: MapIcon, implemented: true, path: '/orientation/maps', degradesWithout: ['geolocation'] },
  { id: 'compass', section: 'orientation', icon: Compass, implemented: true, path: '/orientation/compass', requires: ['orientation'] },
  { id: 'declination', section: 'orientation', icon: Magnet, implemented: true, path: '/orientation/declination' },
  { id: 'inclinometer', section: 'orientation', icon: Triangle, implemented: true, path: '/orientation/inclinometer', requires: ['motion'] },
  { id: 'altimeter', section: 'orientation', icon: Mountain, implemented: true, path: '/orientation/altimeter', requires: ['geolocation'] },
  // Las rutas van dentro de Waypoints (abajo), no como módulo aparte.
  { id: 'waypoints', section: 'orientation', icon: MapPin, implemented: true, path: '/orientation/waypoints', degradesWithout: ['geolocation'] },
  { id: 'tracks', section: 'orientation', icon: Footprints, implemented: true, path: '/orientation/tracks' },
  { id: 'starmap', section: 'orientation', icon: Sparkles, implemented: true, path: '/orientation/starmap', degradesWithout: ['orientation'] },
  { id: 'today', section: 'training', icon: CalendarCheck, implemented: true, path: '/training/today', requires: ['healthConnect'] },
  { id: 'workouts', section: 'training', icon: Activity, implemented: true, path: '/training/workouts', degradesWithout: ['geolocation'] },
  { id: 'outings', section: 'training', icon: Flag, implemented: true, path: '/training/outings' },
  { id: 'heart', section: 'training', icon: HeartPulse, implemented: true, path: '/training/heart' },
  { id: 'sleep', section: 'training', icon: Moon, implemented: true, path: '/training/sleep', requires: ['healthConnect'] },
  { id: 'stopwatch', section: 'training', icon: Timer, implemented: true, path: '/training/stopwatch' },
  { id: 'metronome', section: 'training', icon: Metronome, implemented: true, path: '/training/metronome' },
  { id: 'tools', section: 'training', icon: Calculator, implemented: true, path: '/training/tools' },
  { id: 'weight', section: 'training', icon: Scale, implemented: true, path: '/training/weight' },
  { id: 'gear', section: 'training', icon: Shirt, implemented: true, path: '/training/gear', hideWhenOff: 'trainingGear' },
  { id: 'weatherMap', section: 'weather', icon: MapIcon, implemented: true, path: '/weather/map' },
  { id: 'weather', section: 'weather', icon: CloudSun, implemented: true, path: '/weather/forecast' },
  { id: 'weatherCompare', section: 'weather', icon: GitCompareArrows, implemented: true, path: '/weather/compare', degradesWithout: ['geolocation'] },
  { id: 'weatherHistory', section: 'weather', icon: History, implemented: true, path: '/weather/history', degradesWithout: ['geolocation'] },
  { id: 'navigation', section: 'weather', icon: Waves, implemented: true, path: '/weather/navigation', degradesWithout: ['geolocation'] },
  { id: 'astronomy', section: 'weather', icon: Moon, implemented: true, path: '/weather/sky', degradesWithout: ['geolocation'] },
  { id: 'knotGuide', section: 'knots', icon: Lasso, implemented: true, path: '/knots/guide' },
  { id: 'anchors', section: 'knots', icon: Anchor, implemented: true, path: '/knots/anchors' },
  { id: 'ropes', section: 'knots', icon: Spool, implemented: true, path: '/knots/ropes' },
  { id: 'carabiners', section: 'knots', icon: Link2, implemented: true, path: '/knots/carabiners' },
  { id: 'knotGlossary', section: 'knots', icon: BookA, implemented: true, path: '/knots/glossary' },
  // Fuego (sección nueva, pedido del dueño, 2026-11-30): antes de encender primero (¿se puede?), después armar, encender y apagar.
  { id: 'fireBefore', section: 'fire', icon: ShieldCheck, implemented: true, path: '/fire/before' },
  { id: 'fireLays', section: 'fire', icon: FlameKindling, implemented: true, path: '/fire/lays' },
  { id: 'fireLighting', section: 'fire', icon: Flame, implemented: true, path: '/fire/methods' },
  { id: 'fireConditions', section: 'fire', icon: CloudRain, implemented: true, path: '/fire/conditions' },
  { id: 'fireWood', section: 'fire', icon: TreePine, implemented: true, path: '/fire/wood' },
  { id: 'fireOut', section: 'fire', icon: Droplets, implemented: true, path: '/fire/out' },
  { id: 'fireUses', section: 'fire', icon: CalendarDays, implemented: true, path: '/fire/uses' },
  { id: 'fireEmergency', section: 'fire', icon: Siren, implemented: true, path: '/fire/emergency' },
  // Refugios (sección nueva, pedido del dueño, 2026-12-01): con tarp primero (lo más usado), nieve, otros y el lugar. Los autores se
  // agradecen dentro de cada refugio (decisión del dueño: sin pantalla de agradecimientos).
  { id: 'shelterTarp', section: 'shelter', icon: Tent, implemented: true, path: '/shelter/tarp' },
  { id: 'shelterSnow', section: 'shelter', icon: Snowflake, implemented: true, path: '/shelter/snow' },
  { id: 'shelterOther', section: 'shelter', icon: TreePine, implemented: true, path: '/shelter/other' },
  { id: 'shelterAnchors', section: 'shelter', icon: Anchor, implemented: true, path: '/shelter/anchors' },
  { id: 'shelterBefore', section: 'shelter', icon: ShieldCheck, implemented: true, path: '/shelter/before' },
  // Pesca: Especies primero y Crustáceos y moluscos segundo (pedido del dueño, 2026-11-30).
  { id: 'fishingSpecies', section: 'fishing', icon: Fish, implemented: true, path: '/fishing/species' },
  { id: 'fishingShellfish', section: 'fishing', icon: Shell, implemented: true, path: '/fishing/shellfish' },
  { id: 'fishingMap', section: 'fishing', icon: MapIcon, implemented: true, path: '/fishing/map' },
  { id: 'fishingWaters', section: 'fishing', icon: Waves, implemented: true, path: '/fishing/waters', degradesWithout: ['geolocation'] },
  { id: 'fishingRules', section: 'fishing', icon: ListChecks, implemented: true, path: '/fishing/rules' },
  { id: 'fishingSurvival', section: 'fishing', icon: LifeBuoy, implemented: true, path: '/fishing/survival' },
  { id: 'faunaSpecies', section: 'fauna', icon: PawPrint, implemented: true, path: '/fauna/species' },
  { id: 'faunaZone', section: 'fauna', icon: MapPin, implemented: true, path: '/fauna/zone' },
  { id: 'faunaProvinces', section: 'fauna', icon: MapIcon, implemented: true, path: '/fauna/provinces' },
  // Trampas de supervivencia (decisión del dueño, 2026-11-30): en Fauna, junto a la caza autorizada; solo en una emergencia real.
  { id: 'faunaTraps', section: 'fauna', icon: Lasso, implemented: true, path: '/fauna/traps' },
  // Urgencias primero (decisión del dueño): con un animal enfermo de noche es lo que se busca.
  { id: 'farmVet', section: 'farm', icon: Stethoscope, implemented: true, path: '/farm/vet' },
  { id: 'farmSpecies', section: 'farm', icon: Egg, implemented: true, path: '/farm/species' },
  { id: 'farmHerd', section: 'farm', icon: ClipboardList, implemented: true, path: '/farm/herd' },
  { id: 'farmPlan', section: 'farm', icon: Calculator, implemented: true, path: '/farm/plan' },
  { id: 'farmCalendar', section: 'farm', icon: CalendarDays, implemented: true, path: '/farm/calendar' },
  { id: 'farmRules', section: 'farm', icon: Scale, implemented: true, path: '/farm/rules' },
  { id: 'gardenCalendar', section: 'garden', group: 'garden', icon: CalendarDays, implemented: true, path: '/garden/calendar' },
  { id: 'plantsWild', section: 'garden', group: 'wild', icon: Leaf, implemented: true, path: '/plants' },
  { id: 'plantsZone', section: 'garden', group: 'wild', icon: MapPin, implemented: true, path: '/plants/zone' },
  { id: 'gardenBeds', section: 'garden', group: 'garden', icon: Sprout, implemented: true, path: '/garden/beds' },
  // Cuánto plantar para comer y plagas con control agroecológico (pedido del dueño, 2026-12-02).
  { id: 'gardenPlan', section: 'garden', group: 'garden', icon: Calculator, implemented: true, path: '/garden/plan' },
  { id: 'gardenPests', section: 'garden', group: 'garden', icon: Bug, implemented: true, path: '/garden/pests' },
  // Hidroponía y acuaponía (pedido del dueño, 2026-11-30): sistemas con macetines, solución, avisos y fichas.
  { id: 'gardenHydro', section: 'garden', group: 'garden', icon: Droplets, implemented: true, path: '/garden/hydro' },
  // Hongos (docs/HONGOS.md): en Plantas, con su propio grupo; mismo paquete que las plantas silvestres.
  { id: 'fungi', section: 'garden', group: 'fungi', icon: Mushroom, implemented: true, path: '/fungi' },
  { id: 'fungiZone', section: 'garden', group: 'fungi', icon: MapPin, implemented: true, path: '/fungi/zone' },
  { id: 'libraryBooks', section: 'library', icon: BookOpen, implemented: true, path: '/library/books' },
  { id: 'librarySearch', section: 'library', icon: Search, implemented: true, path: '/library/search' },
];

export type ModuleStatus =
  | { kind: 'available' }
  | { kind: 'degraded'; missing: Capability[] }
  | { kind: 'unavailable'; missing: Capability[] }
  | { kind: 'soon' };

/** La falta de una capacidad requerida tiene prioridad: el usuario debe saber que en este dispositivo nunca va a andar. */
export function moduleStatus(mod: ModuleDef, caps: CapabilityMap): ModuleStatus {
  const missingRequired = (mod.requires ?? []).filter((c) => !caps[c]);
  if (missingRequired.length) return { kind: 'unavailable', missing: missingRequired };
  if (!mod.implemented) return { kind: 'soon' };
  const missingOptional = (mod.degradesWithout ?? []).filter((c) => !caps[c]);
  if (missingOptional.length) return { kind: 'degraded', missing: missingOptional };
  return { kind: 'available' };
}
