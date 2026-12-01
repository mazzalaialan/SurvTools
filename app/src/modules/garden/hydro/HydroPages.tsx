import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Droplets, PlugZap, Plus, Pencil, TriangleAlert, Fish, Wand2, Stethoscope, BookOpen } from 'lucide-react';
import type { GardenBed, HydroLogEntry, HydroSetup, HydroSystemKind, IsoDay } from '@/core/model/types';
import { v7 as uuidv7 } from 'uuid';
import { today as todayIso } from '@/modules/inventory/domain/dates';
import { Collapsible } from '@/ui/Collapsible';
import { Dialog } from '@/ui/Dialog';
import { numToInput, parseNum } from '@/ui/numbers';
import { Segmented } from '@/ui/Segmented';
import { ConfChip, Items, SourcesList, srcOf } from '@/ui/Sourced';
import { WaypointField } from '@/modules/waypoints/WaypointField';
import { useWaypoints } from '@/modules/waypoints/store';
import { CROP_BY_ID, cropName } from '../crops';
import { CropSelect, PlantingDialog } from '../PlantingDialog';
import { newBed, newPlanting, useGarden } from '../store';
import { useGardenWeather } from '../status';
import es from './hydro-AR.json';
import en from './hydro-en.json';
import pt from './hydro-pt.json';
import {
  cycleStage,
  doseFor,
  dueActions,
  feedPerDay,
  freeSlots,
  rangeState,
  rankSystems,
  sharedRange,
  slotCount,
  slotIndex,
  slotOwners,
  staggeredPlan,
  waterWeatherRisk,
  type Range,
  type WizardAnswers,
} from './hydro';
import { withoutNonCommercial, type HydroData, type HydroSystemInfo } from './hydroData';
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';

// En una copia paga sale lo que se apoya solo en fuentes no comerciales (INTA ABC, FAO 589).
const prep = (d: unknown) => (COMMERCIAL_BUILD ? withoutNonCommercial(d as HydroData) : (d as HydroData));
const BY_LANG: Record<'es' | 'en' | 'pt', HydroData> = { es: prep(es), en: prep(en), pt: prep(pt) };
/** Los datos en el idioma de la app (inglés y portugués: traducción automática pendiente de revisión, con aviso). */
function useHydroData(): HydroData {
  const { i18n } = useTranslation();
  const l = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('pt') ? 'pt' : 'es';
  return BY_LANG[l];
}
const systemInfo = (d: HydroData, id: HydroSystemKind | undefined) => d.systems.find((s) => s.id === id);
const fmtRange = (r: Range | null | undefined, unit = '') => (!r ? '—' : `${r[0] ?? '…'}–${r[1] ?? '…'}${unit ? ` ${unit}` : ''}`);
const hydroBeds = (beds: Map<string, GardenBed>) => [...beds.values()].filter((b) => b.kind === 'hydro' && !b.deletedAt && b.hydro).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

function HydroNotice() {
  const { t, i18n } = useTranslation();
  const data = useHydroData();
  return (
    <div className="fauna-warning" data-status="vieja" role="note" data-testid="hydro-notice">
      <Droplets size={18} aria-hidden /> {data.notice}
      {!i18n.language.startsWith('es') && (
        <p className="hint" data-testid="hydro-translation">
          {t('fire.translationPending')}
        </p>
      )}
    </div>
  );
}

/** Lo que pasa hoy en un sistema: qué toca hacer, la última medición fuera de rango y el aviso del agua por el pronóstico. */
function useSystemStatus(bed: GardenBed) {
  const data = useHydroData();
  const plantings = useGarden((s) => s.plantings);
  const h = bed.hydro!;
  const info = systemInfo(data, h.system);
  const today = todayIso();
  const due = info ? dueActions(h.log, today, bed.createdAt.slice(0, 10) as IsoDay, info) : { measure: null, change: null };
  const crops = [...slotOwners(bed, plantings.values()).values()].map((p) => data.crops.find((c) => c.cropId === p.cropId)).filter((c) => !!c);
  const ph = sharedRange(crops.map((c) => c.ph));
  const ec = sharedRange(crops.map((c) => c.ec));
  const last = [...h.log].filter((e) => e.kind === 'measure' || e.kind === 'change').sort((a, b) => b.on.localeCompare(a.on))[0];
  const phState = rangeState(last?.ph, ph.range);
  const ecState = rangeState(last?.ec, ec.range);
  const tempState = rangeState(last?.waterC, data.waterTempC.ok);
  return { info, due, ph, ec, last, phState, ecState, tempState };
}

function WaterWeatherLine({ bed }: { bed: GardenBed }) {
  const { t } = useTranslation();
  const data = useHydroData();
  const waypoints = useWaypoints((s) => s.waypoints);
  const wp = bed.waypointId ? waypoints.get(bed.waypointId) : undefined;
  const places = useMemo(() => (wp ? [{ lat: wp.lat, lon: wp.lon, label: wp.name }] : []), [wp]);
  const weather = useGardenWeather(places);
  const w = Object.values(weather)[0];
  if (!w) return null;
  const risk = waterWeatherRisk(w.days, todayIso(), data.waterTempC.danger, bed.greenhouse);
  return (
    <>
      {risk.heat && (
        <p className="fauna-warning" data-status="vieja" data-testid="hydro-heat">
          <TriangleAlert size={16} aria-hidden /> {t('hydro.heat', { date: risk.heat.date, max: Math.round(risk.heat.max) })}
        </p>
      )}
      {risk.frost && (
        <p className="fauna-warning" data-status="vieja" data-testid="hydro-frost">
          <TriangleAlert size={16} aria-hidden /> {t('hydro.frost', { date: risk.frost.date, min: Math.round(risk.frost.min) })}
        </p>
      )}
    </>
  );
}

function SystemSummary({ bed }: { bed: GardenBed }) {
  const { t } = useTranslation();
  const s = useSystemStatus(bed);
  const plantings = useGarden((st) => st.plantings);
  const used = slotOwners(bed, plantings.values()).size;
  const total = slotCount(bed.hydro!);
  const bad = [s.phState, s.ecState, s.tempState].some((x) => x === 'low' || x === 'high');
  return (
    <li>
      <Link className="card stack fire-tech-card" to={`/garden/hydro/${bed.id}`} data-testid={`hydro-system-${bed.id}`} style={{ display: 'grid', gap: 4 }}>
        <strong>{bed.name}</strong>
        <span className="hint">
          {s.info?.name} · {t('hydro.slotsUsed', { used, total })}
        </span>
        {s.due.change !== null && <span className="error">{t('hydro.dueChange')}</span>}
        {s.due.change === null && s.due.measure !== null && <span className="fauna-warning-text">{t('hydro.dueMeasure')}</span>}
        {bad && <span className="error">{t('hydro.outOfRange')}</span>}
        {s.ph.conflict || s.ec.conflict ? <span className="hint">{t('hydro.conflict')}</span> : null}
      </Link>
      <WaterWeatherLine bed={bed} />
    </li>
  );
}

/** Portada: el resumen del día de cada sistema, la lista y las herramientas. */
export function HydroHomePage() {
  const { t } = useTranslation();
  const data = useHydroData();
  const loaded = useGarden((s) => s.loaded);
  const beds = useGarden((s) => s.beds);
  const saveBed = useGarden((s) => s.saveBed);
  const [creating, setCreating] = useState<GardenBed | null>(null);
  const list = hydroBeds(beds);
  if (!loaded) return null;
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.gardenHydro.title')}</h1>
      <HydroNotice />
      <h2 className="section-title">{t('hydro.today')}</h2>
      {list.length ? (
        <ul className="fire-tech-list" data-testid="hydro-systems">
          {list.map((b) => (
            <SystemSummary key={b.id} bed={b} />
          ))}
        </ul>
      ) : (
        <p className="hint">{t('hydro.none')}</p>
      )}
      <div className="farm-actions">
        <Link className="btn btn-primary" to="/garden/hydro/wizard" data-testid="hydro-wizard-link">
          <Wand2 size={18} aria-hidden /> {t('hydro.wizard.title')}
        </Link>
        <button className="btn" type="button" onClick={() => setCreating(newHydroBed('kratky'))} data-testid="hydro-new">
          <Plus size={18} aria-hidden /> {t('hydro.new')}
        </button>
      </div>
      <h2 className="section-title">{t('hydro.learn')}</h2>
      <ul className="list">
        <li>
          <Link className="list-row" to="/garden/hydro/systems">
            <span className="list-main">
              <BookOpen size={16} aria-hidden /> {t('hydro.systemsTitle')}
            </span>
          </Link>
        </li>
        <li>
          <Link className="list-row" to="/garden/hydro/diagnosis" data-testid="hydro-diagnosis-link">
            <span className="list-main">
              <Stethoscope size={16} aria-hidden /> {t('hydro.diagnosis.title')}
            </span>
          </Link>
        </li>
        <li>
          <Link className="list-row" to="/garden/hydro/guides" data-testid="hydro-guides-link">
            <span className="list-main">
              <BookOpen size={16} aria-hidden /> {t('hydro.guidesTitle')}
            </span>
          </Link>
        </li>
        <li>
          <Link className="list-row" to="/garden/hydro/aqua">
            <span className="list-main">
              <Fish size={16} aria-hidden /> {t('hydro.aquaTitle')}
            </span>
          </Link>
        </li>
      </ul>
      <SourcesList sources={data.sources} ids={srcOf(data.systems)} />
      {creating && (
        <HydroDialog
          bed={creating}
          onClose={() => setCreating(null)}
          onSave={async (b) => {
            await saveBed(b);
            setCreating(null);
          }}
        />
      )}
    </div>
  );
}

export function newHydroBed(system: HydroSystemKind, fields: Partial<HydroSetup> = {}): GardenBed {
  return newBed({
    kind: 'hydro',
    // Medidas nominales: la hidroponía no usa la grilla de superficie (no se muestran).
    widthCm: 30,
    lengthCm: 30,
    hydro: { system, towers: 1, levels: 1, slotsPerLevel: 8, tankLiters: 20, fish: null, log: [], ...fields },
  });
}

/** Alta y edición de un sistema: tipo, torres × niveles × macetines, litros, lugar (para el aviso del agua) y, en acuaponía, los peces. */
function HydroDialog({ bed, onClose, onSave, onDelete }: { bed: GardenBed; onClose: () => void; onSave: (b: GardenBed) => Promise<void>; onDelete?: () => void }) {
  const { t } = useTranslation();
  const data = useHydroData();
  const h = bed.hydro!;
  const [name, setName] = useState(bed.name);
  const [system, setSystem] = useState<HydroSystemKind>(h.system);
  const [towers, setTowers] = useState(numToInput(h.towers));
  const [levels, setLevels] = useState(numToInput(h.levels));
  const [slots, setSlots] = useState(numToInput(h.slotsPerLevel));
  const [liters, setLiters] = useState(numToInput(h.tankLiters));
  const [greenhouse, setGreenhouse] = useState(bed.greenhouse);
  const [waypointId, setWaypointId] = useState(bed.waypointId);
  const [fishSpecies, setFishSpecies] = useState(h.fish?.species ?? '');
  const [fishCount, setFishCount] = useState(numToInput(h.fish?.count ?? 0));
  const [fishLiters, setFishLiters] = useState(numToInput(h.fish?.tankLiters ?? 0));
  const aqua = system === 'acuaponia';
  const n = { towers: parseNum(towers), levels: parseNum(levels), slots: parseNum(slots), liters: parseNum(liters) };
  const ok = (v: number | null, max: number) => v !== null && v >= 1 && v <= max && Number.isInteger(v);
  const valid = name.trim() !== '' && ok(n.towers, 50) && ok(n.levels, 20) && ok(n.slots, 200) && n.liters !== null && n.liters > 0 && n.liters <= 100000;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const fish = aqua ? { species: fishSpecies, count: parseNum(fishCount) ?? 0, tankLiters: parseNum(fishLiters) ?? 0 } : null;
    void onSave({
      ...bed,
      name: name.trim(),
      greenhouse,
      waypointId,
      hydro: { ...h, system, towers: n.towers!, levels: n.levels!, slotsPerLevel: n.slots!, tankLiters: n.liters!, fish },
    });
  }

  return (
    <Dialog
      title={t(onDelete ? 'hydro.edit' : 'hydro.new')}
      onClose={onClose}
      footer={
        <>
          {onDelete && (
            <button className="btn btn-danger-outline" type="button" onClick={onDelete}>
              {t('common.delete')}
            </button>
          )}
          <button className="btn btn-primary" type="submit" form="hydro-form" disabled={!valid} data-testid="hydro-save">
            {t('common.save')}
          </button>
        </>
      }
    >
      <form id="hydro-form" className="stack" onSubmit={submit}>
        <label className="field">
          <span>{t('hydro.name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} data-testid="hydro-name" />
        </label>
        <label className="field">
          <span>{t('hydro.system')}</span>
          <select className="select" value={system} onChange={(e) => setSystem(e.target.value as HydroSystemKind)} data-testid="hydro-kind">
            {data.systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">{systemInfo(data, system)?.what}</p>
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
          <label className="field">
            <span>{t('hydro.towers')}</span>
            <input className="input" inputMode="numeric" value={towers} onChange={(e) => setTowers(e.target.value)} data-testid="hydro-towers" />
          </label>
          <label className="field">
            <span>{t('hydro.levels')}</span>
            <input className="input" inputMode="numeric" value={levels} onChange={(e) => setLevels(e.target.value)} data-testid="hydro-levels" />
          </label>
          <label className="field">
            <span>{t('hydro.slotsPerLevel')}</span>
            <input className="input" inputMode="numeric" value={slots} onChange={(e) => setSlots(e.target.value)} data-testid="hydro-slots" />
          </label>
        </div>
        <p className="hint">{valid ? t('hydro.totalSlots', { count: n.towers! * n.levels! * n.slots! }) : t('hydro.sizeHint')}</p>
        <label className="field">
          <span>{t('hydro.tankLiters')}</span>
          <input className="input" inputMode="decimal" value={liters} onChange={(e) => setLiters(e.target.value)} data-testid="hydro-liters" />
        </label>
        <Segmented
          label={t('hydro.where')}
          value={greenhouse ? 'in' : 'out'}
          options={[
            { value: 'out', label: t('hydro.outdoor') },
            { value: 'in', label: t('hydro.covered') },
          ]}
          onChange={(v) => setGreenhouse(v === 'in')}
        />
        <WaypointField id="hydro-place" label={t('hydro.place')} value={waypointId} onChange={setWaypointId} newName={name} noneLabel={t('garden.noPlace')} hint={t('hydro.placeHint')} />
        {aqua && (
          <fieldset className="stack">
            <legend>{t('hydro.fish')}</legend>
            <label className="field">
              <span>{t('hydro.fishSpecies')}</span>
              <select className="select" value={fishSpecies} onChange={(e) => setFishSpecies(e.target.value)} data-testid="hydro-fish-species">
                <option value="">—</option>
                {data.aqua.fish.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            {fishSpecies && <p className="hint">{data.aqua.fish.find((f) => f.id === fishSpecies)?.legal}</p>}
            <label className="field">
              <span>{t('hydro.fishCount')}</span>
              <input className="input" inputMode="numeric" value={fishCount} onChange={(e) => setFishCount(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('hydro.fishLiters')}</span>
              <input className="input" inputMode="decimal" value={fishLiters} onChange={(e) => setFishLiters(e.target.value)} />
            </label>
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}

/** El plano de macetines: una columna por torre, una fila por nivel (de arriba hacia abajo). */
function SlotGrid({ bed, selected, onTap }: { bed: GardenBed; selected: Set<number>; onTap: (slot: number) => void }) {
  const { t, i18n } = useTranslation();
  const plantings = useGarden((s) => s.plantings);
  const h = bed.hydro!;
  const owners = slotOwners(bed, plantings.values());
  return (
    <div className="hydro-grid" data-testid="hydro-grid">
      {Array.from({ length: h.towers }, (_, tower) => (
        <div key={tower} className="hydro-tower" aria-label={t('hydro.towerN', { n: tower + 1 })}>
          {h.towers > 1 && <span className="hint">{t('hydro.towerN', { n: tower + 1 })}</span>}
          {Array.from({ length: h.levels }, (_, level) => (
            <div key={level} className="hydro-level">
              {Array.from({ length: h.slotsPerLevel }, (_, pos) => {
                const slot = slotIndex(h, tower, level, pos);
                const owner = owners.get(slot);
                const crop = owner ? CROP_BY_ID.get(owner.cropId) : undefined;
                const label = crop ? cropName(crop, i18n.language) : t('hydro.freeSlot');
                return (
                  <button
                    key={pos}
                    type="button"
                    className={`hydro-slot${owner ? ' used' : ''}${selected.has(slot) ? ' selected' : ''}`}
                    aria-pressed={selected.has(slot)}
                    aria-label={`${t('hydro.slotN', { n: slot + 1 })}: ${label}`}
                    title={label}
                    onClick={() => onTap(slot)}
                    data-testid={`hydro-slot-${slot}`}
                  >
                    {crop ? cropName(crop, i18n.language).slice(0, 2) : ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Formulario de una anotación: medición, reposición o cambio (en acuaponía, también los compuestos del nitrógeno). */
function LogForm({ bed, onSave }: { bed: GardenBed; onSave: (e: HydroLogEntry) => Promise<void> }) {
  const { t } = useTranslation();
  const aqua = bed.hydro!.system === 'acuaponia';
  const [kind, setKind] = useState<HydroLogEntry['kind']>('measure');
  const [v, setV] = useState({ ph: '', ec: '', waterC: '', ammonia: '', nitrite: '', nitrate: '', liters: '', notes: '' });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const field = (k: keyof typeof v, label: string) => (
    <label className="field">
      <span>{label}</span>
      <input className="input" inputMode="decimal" value={v[k]} onChange={set(k)} data-testid={`hydro-log-${k}`} />
    </label>
  );
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({
          id: uuidv7(),
          on: todayIso(),
          kind,
          ph: parseNum(v.ph),
          ec: parseNum(v.ec),
          waterC: parseNum(v.waterC),
          ammonia: parseNum(v.ammonia),
          nitrite: parseNum(v.nitrite),
          nitrate: parseNum(v.nitrate),
          liters: parseNum(v.liters),
          notes: v.notes.trim(),
        }).then(() => setV({ ph: '', ec: '', waterC: '', ammonia: '', nitrite: '', nitrate: '', liters: '', notes: '' }));
      }}
      data-testid="hydro-log-form"
    >
      <Segmented
        label={t('hydro.log.kind')}
        value={kind}
        options={[
          { value: 'measure', label: t('hydro.log.measure') },
          { value: 'topup', label: t('hydro.log.topup') },
          { value: 'change', label: t('hydro.log.change') },
          ...(aqua ? [{ value: 'fish' as const, label: t('hydro.log.fish') }] : []),
        ]}
        onChange={setKind}
      />
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        {field('ph', 'pH')}
        {field('ec', t('hydro.ecLabel'))}
        {field('waterC', t('hydro.waterC'))}
        {(kind === 'topup' || kind === 'change') && field('liters', t('hydro.liters'))}
        {aqua && field('ammonia', t('hydro.ammonia'))}
        {aqua && field('nitrite', t('hydro.nitrite'))}
        {aqua && field('nitrate', t('hydro.nitrate'))}
      </div>
      <label className="field">
        <span>{t('hydro.notes')}</span>
        <input className="input" value={v.notes} onChange={set('notes')} />
      </label>
      <button className="btn btn-primary" type="submit" data-testid="hydro-log-save">
        {t('hydro.log.save')}
      </button>
    </form>
  );
}

const STATE_CLASS = { ok: 'ok', low: 'error', high: 'error', unknown: 'hint' } as const;

/** Un sistema: estado, plan si se corta la luz, macetines, mediciones, calculadoras y siembra escalonada. */
export function HydroSystemPage() {
  const { t, i18n } = useTranslation();
  const data = useHydroData();
  const { id } = useParams();
  const navigate = useNavigate();
  const { loaded, beds, plantings, saveBed, deleteBed, savePlanting } = useGarden();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [cropId, setCropId] = useState('');
  const [editing, setEditing] = useState(false);
  const [openPlanting, setOpenPlanting] = useState<string | null>(null);
  const bed = id ? beds.get(id) : undefined;
  if (!loaded) return null;
  if (!bed || bed.kind !== 'hydro' || !bed.hydro) return <Navigate to="/garden/hydro" replace />;
  return (
    <SystemBody
      bed={bed}
      data={data}
      lang={i18n.language}
      t={t}
      selected={selected}
      setSelected={setSelected}
      cropId={cropId}
      setCropId={setCropId}
      plantings={plantings}
      onSaveBed={saveBed}
      onPlant={async (cells) => {
        await savePlanting(newPlanting(cropId, todayIso(), { bedId: bed.id, cells, method: 'direct', status: 'growing' }));
        setSelected(new Set());
      }}
      onOpenPlanting={setOpenPlanting}
      editing={editing}
      setEditing={setEditing}
      onDelete={async () => {
        await deleteBed(bed.id);
        navigate('/garden/hydro');
      }}
      openPlanting={openPlanting}
    />
  );
}

type T = ReturnType<typeof useTranslation>['t'];

function SystemBody(p: {
  bed: GardenBed;
  data: HydroData;
  lang: string;
  t: T;
  selected: Set<number>;
  setSelected: (s: Set<number>) => void;
  cropId: string;
  setCropId: (c: string) => void;
  plantings: Map<string, import('@/core/model/types').Planting>;
  onSaveBed: (b: GardenBed) => Promise<void>;
  onPlant: (cells: number[]) => Promise<void>;
  onOpenPlanting: (id: string | null) => void;
  editing: boolean;
  setEditing: (v: boolean) => void;
  onDelete: () => Promise<void>;
  openPlanting: string | null;
}) {
  const { bed, data, t, lang } = p;
  const h = bed.hydro!;
  const s = useSystemStatus(bed);
  const info = s.info;
  const owners = slotOwners(bed, p.plantings.values());
  const free = freeSlots(bed, p.plantings.values());
  const fitCrops = data.crops.filter((c) => c.systems.includes(h.system)).map((c) => c.cropId);
  const current = [...new Set([...owners.values()])];
  const addLog = (e: HydroLogEntry) => p.onSaveBed({ ...bed, hydro: { ...h, log: [...h.log, e] } });

  function tap(slot: number) {
    const owner = owners.get(slot);
    if (owner && p.selected.size === 0) return p.onOpenPlanting(owner.id);
    if (owner) return;
    const next = new Set(p.selected);
    if (next.has(slot)) next.delete(slot);
    else next.add(slot);
    p.setSelected(next);
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title" style={{ flex: 1, margin: 0 }}>
          {bed.name}
        </h1>
        <button className="icon-btn" type="button" onClick={() => p.setEditing(true)} aria-label={t('hydro.edit')} data-testid="hydro-edit">
          <Pencil size={20} />
        </button>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {info?.name} · {t('hydro.slotsUsed', { used: owners.size, total: slotCount(h) })} · {t('hydro.litersN', { n: h.tankLiters })}
      </p>
      <WaterWeatherLine bed={bed} />
      {/* Qué toca hoy */}
      <div className="card stack" data-testid="hydro-due">
        {/* Lo fuera de rango va primero: es lo que hay que corregir ya. */}
        {(['ph', 'ec', 'temp'] as const).map((k) => {
          const st = k === 'ph' ? s.phState : k === 'ec' ? s.ecState : s.tempState;
          return st === 'low' || st === 'high' ? (
            <strong key={k} className="error" data-testid={`hydro-fix-${k}`}>
              {t(`hydro.fix.${k}_${st}`)}
            </strong>
          ) : null;
        })}
        {s.due.change !== null ? (
          <strong className="error">{t('hydro.dueChange')}</strong>
        ) : s.due.measure !== null ? (
          <strong>{t('hydro.dueMeasure')}</strong>
        ) : [s.phState, s.ecState, s.tempState].some((x) => x === 'low' || x === 'high') ? null : (
          <span className="hint">{t('hydro.nothingDue')}</span>
        )}
        <span>
          pH: <span className={STATE_CLASS[s.phState]}>{s.last?.ph ?? '—'}</span> ({fmtRange(s.ph.range)}) · {t('hydro.ecLabel')}:{' '}
          <span className={STATE_CLASS[s.ecState]}>{s.last?.ec ?? '—'}</span> ({fmtRange(s.ec.range, 'mS/cm')}) · {t('hydro.waterC')}:{' '}
          <span className={STATE_CLASS[s.tempState]}>{s.last?.waterC ?? '—'}</span> ({fmtRange(data.waterTempC.ok, '°C')})
        </span>
        {(s.ph.conflict || s.ec.conflict) && <span className="hint">{t('hydro.conflict')}</span>}
      </div>
      {/* Si se corta la luz */}
      {info && (
        <Collapsible id="hydro-power" title={t('hydro.powerCut')} defaultOpen={info.needsPower} testId="hydro-power">
          <p>
            <PlugZap size={16} aria-hidden /> {info.powerCut} <ConfChip c={info.conf} />
          </p>
          {info.survivesWithoutPowerHours !== null && <p>{t('hydro.survives', { count: info.survivesWithoutPowerHours })}</p>}
          <ol className="fire-steps">
            {info.emergencyPlan.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          {h.system === 'acuaponia' && <Items items={data.aqua.powerCut} />}
        </Collapsible>
      )}
      {/* Macetines */}
      <h2 className="section-title">{t('hydro.slots')}</h2>
      <p className="hint">{t('hydro.slotsHint')}</p>
      <SlotGrid bed={bed} selected={p.selected} onTap={tap} />
      {p.selected.size > 0 && (
        <div className="card stack" data-testid="hydro-plant">
          <label className="field">
            <span>{t('hydro.whatToPlant', { count: p.selected.size })}</span>
            <CropSelect id="hydro-crop" value={p.cropId} onChange={p.setCropId} preferred={fitCrops} />
          </label>
          {p.cropId && !fitCrops.includes(p.cropId) && <p className="hint">{t('hydro.notForSystem')}</p>}
          {p.cropId && <CropHydroLine cropId={p.cropId} data={data} />}
          <div className="farm-actions">
            <button className="btn" type="button" onClick={() => p.setSelected(new Set())}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" type="button" disabled={!p.cropId} onClick={() => void p.onPlant([...p.selected])} data-testid="hydro-plant-save">
              {t('hydro.plant')}
            </button>
          </div>
        </div>
      )}
      {current.length > 0 && (
        <ul className="list" data-testid="hydro-plantings">
          {current.map((pl) => {
            const crop = CROP_BY_ID.get(pl.cropId);
            return (
              <li key={pl.id}>
                <button className="list-row" type="button" onClick={() => p.onOpenPlanting(pl.id)}>
                  <span className="list-main">{crop ? cropName(crop, lang) : pl.cropId}</span>
                  <span className="list-sub">{t('hydro.inSlots', { count: pl.cells.length, date: pl.sownOn })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* Anotaciones */}
      <h2 className="section-title">{t('hydro.log.title')}</h2>
      <LogForm bed={bed} onSave={addLog} />
      {h.log.length > 0 && (
        <ul className="list" data-testid="hydro-log">
          {[...h.log]
            .sort((a, b) => b.on.localeCompare(a.on))
            .slice(0, 20)
            .map((e) => (
              <li key={e.id} className="list-row">
                <span className="list-main">
                  {e.on} · {t(`hydro.log.${e.kind}`)}
                </span>
                <span className="list-sub">
                  {[e.ph != null && `pH ${e.ph}`, e.ec != null && `EC ${e.ec}`, e.waterC != null && `${e.waterC} °C`, e.ammonia != null && `NH₃ ${e.ammonia}`, e.nitrite != null && `NO₂ ${e.nitrite}`, e.nitrate != null && `NO₃ ${e.nitrate}`, e.liters != null && `${e.liters} L`, e.notes]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
        </ul>
      )}
      {/* Calculadora de la solución */}
      <Collapsible id="hydro-calc" title={t('hydro.calc.title')} testId="hydro-calc">
        <SolutionCalc liters={h.tankLiters} data={data} />
      </Collapsible>
      {/* Siembra escalonada */}
      <Collapsible id="hydro-stagger" title={t('hydro.stagger.title')} testId="hydro-stagger">
        <Stagger free={free.length} data={data} preferred={fitCrops} />
      </Collapsible>
      {h.system === 'acuaponia' && (
        <Collapsible id="hydro-aqua" title={t('hydro.aquaTitle')} defaultOpen testId="hydro-aqua-system">
          <AquaTools bed={bed} data={data} />
        </Collapsible>
      )}
      {info && (
        <Link to={`/garden/hydro/systems/${info.id}`}>{t('hydro.howToBuild')}</Link>
      )}
      {p.editing && (
        <HydroDialog
          bed={bed}
          onClose={() => p.setEditing(false)}
          onSave={async (b) => {
            await p.onSaveBed(b);
            p.setEditing(false);
          }}
          onDelete={() => void p.onDelete()}
        />
      )}
      {p.openPlanting && <PlantingDialog plantingId={p.openPlanting} onClose={() => p.onOpenPlanting(null)} />}
    </div>
  );
}

function CropHydroLine({ cropId, data }: { cropId: string; data: HydroData }) {
  const { t } = useTranslation();
  const c = data.crops.find((x) => x.cropId === cropId);
  const no = data.notSuitable.find((x) => x.cropId === cropId);
  if (no) return <p className="error">{no.why}</p>;
  if (!c) return null;
  return (
    <p className="hint">
      pH {fmtRange(c.ph)} · EC {fmtRange(c.ec, 'mS/cm')} · {t('hydro.perPlant', { count: c.slotsPerPlant })} {c.notes ?? ''} <ConfChip c={c.conf} />
    </p>
  );
}

function SolutionCalc({ liters: initial, data }: { liters: number; data: HydroData }) {
  const { t } = useTranslation();
  const [liters, setLiters] = useState(numToInput(initial));
  const [solId, setSolId] = useState(data.solutions[0]?.id ?? '');
  const sol = data.solutions.find((s) => s.id === solId);
  const l = parseNum(liters) ?? 0;
  return (
    <div className="stack">
      <label className="field">
        <span>{t('hydro.calc.solution')}</span>
        <select className="select" value={solId} onChange={(e) => setSolId(e.target.value)} data-testid="hydro-calc-solution">
          {data.solutions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('hydro.tankLiters')}</span>
        <input className="input" inputMode="decimal" value={liters} onChange={(e) => setLiters(e.target.value)} data-testid="hydro-calc-liters" />
      </label>
      {sol && (
        <>
          <ul data-testid="hydro-calc-result">
            {sol.parts.map((x) => (
              <li key={x.name}>
                <strong>
                  {doseFor(l, x.perLiter)} {x.unit}
                </strong>{' '}
                {x.name} <span className="hint">({x.what})</span>
              </li>
            ))}
          </ul>
          <ol className="fire-steps">
            {sol.steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          <ConfChip c={sol.conf} />
        </>
      )}
      <h3>{t('hydro.phAdjust')}</h3>
      <Items items={data.phAdjust} />
    </div>
  );
}

function Stagger({ free, data, preferred }: { free: number; data: HydroData; preferred: string[] }) {
  const { t } = useTranslation();
  const [cropId, setCropId] = useState(preferred[0] ?? '');
  const [every, setEvery] = useState('14');
  const [batch, setBatch] = useState('4');
  const crop = CROP_BY_ID.get(cropId);
  const hc = data.crops.find((c) => c.cropId === cropId);
  const days = hc?.daysToHarvest?.[1] ?? crop?.daysToHarvest[1] ?? 60;
  const plan = staggeredPlan({ today: todayIso(), daysToHarvest: days, everyDays: parseNum(every) ?? 14, batch: parseNum(batch) ?? 1, free });
  return (
    <div className="stack">
      <p className="hint">{t('hydro.stagger.hint')}</p>
      <label className="field">
        <span>{t('hydro.stagger.crop')}</span>
        <CropSelect id="hydro-stagger-crop" value={cropId} onChange={setCropId} preferred={preferred} />
      </label>
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        <label className="field">
          <span>{t('hydro.stagger.every')}</span>
          <input className="input" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} data-testid="hydro-stagger-every" />
        </label>
        <label className="field">
          <span>{t('hydro.stagger.batch')}</span>
          <input className="input" inputMode="numeric" value={batch} onChange={(e) => setBatch(e.target.value)} data-testid="hydro-stagger-batch" />
        </label>
      </div>
      <p data-testid="hydro-stagger-result">
        {t('hydro.stagger.need', { count: plan.slotsNeeded, days })} {plan.fits ? t('hydro.stagger.fits', { free }) : <span className="error">{t('hydro.stagger.noFit', { free })}</span>}
      </p>
      <p className="hint">{t('hydro.stagger.dates', { list: plan.dates.join(', ') })}</p>
    </div>
  );
}

function AquaTools({ bed, data }: { bed: GardenBed; data: HydroData }) {
  const { t } = useTranslation();
  const h = bed.hydro!;
  const last = [...h.log].sort((a, b) => b.on.localeCompare(a.on)).find((e) => e.waterC != null);
  const [weight, setWeight] = useState('200');
  const [area, setArea] = useState('1');
  const stage = cycleStage(h.log);
  const feed = feedPerDay({ fishCount: h.fish?.count ?? 0, avgWeightG: parseNum(weight) ?? 0, waterC: last?.waterC ?? null, growAreaM2: parseNum(area) ?? 0 }, data.aqua.feeding, data.aqua.feedPerM2);
  return (
    <div className="stack">
      <h3>{t('hydro.cycle.title')}</h3>
      <p data-testid="hydro-cycle-stage">{stage === null ? t('hydro.cycle.none') : t(`hydro.cycle.stage${stage}`)}</p>
      <ol className="fire-steps">
        {data.aqua.cycleSteps.map((c, i) => (
          <li key={c.title} className={stage === i ? 'ok' : undefined}>
            <strong>{c.title}</strong> {c.text} <span className="hint">({fmtRange(c.days, t('hydro.days'))})</span>
          </li>
        ))}
      </ol>
      <h3>{t('hydro.feed.title')}</h3>
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        <label className="field">
          <span>{t('hydro.feed.weight')}</span>
          <input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} data-testid="hydro-feed-weight" />
        </label>
        <label className="field">
          <span>{t('hydro.feed.area')}</span>
          <input className="input" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} />
        </label>
      </div>
      <p data-testid="hydro-feed-result">
        {feed.timesPerDay === 0 ? t('hydro.feed.noFeed') : t('hydro.feed.result', { grams: feed.grams, times: feed.timesPerDay })}{' '}
        <span className="hint">{last ? t('hydro.feed.atTemp', { c: last.waterC }) : t('hydro.feed.noTemp')}</span>
      </p>
      <p className="hint">{t('hydro.feed.byArea', { range: fmtRange(feed.byArea, 'g') })}</p>
    </div>
  );
}

/** Asistente «armá tu sistema»: espacio, adentro o afuera, luz, presupuesto, experiencia y peces. */
export function HydroWizardPage() {
  const { t } = useTranslation();
  const data = useHydroData();
  const navigate = useNavigate();
  const saveBed = useGarden((s) => s.saveBed);
  const [a, setA] = useState<WizardAnswers>({ areaM2: 1, indoor: false, power: true, budget: 'bajo', skill: 'facil', fish: false });
  const [area, setArea] = useState('1');
  const ranked = rankSystems(data.systems, { ...a, areaM2: parseNum(area) ?? 0 });
  return (
    <div className="stack">
      <h1 className="page-title">{t('hydro.wizard.title')}</h1>
      <HydroNotice />
      <label className="field">
        <span>{t('hydro.wizard.area')}</span>
        <input className="input" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} data-testid="hydro-wizard-area" />
      </label>
      <Segmented label={t('hydro.where')} value={a.indoor ? 'in' : 'out'} options={[{ value: 'out', label: t('hydro.outdoor') }, { value: 'in', label: t('hydro.indoor') }]} onChange={(v) => setA({ ...a, indoor: v === 'in' })} />
      <Segmented label={t('hydro.wizard.power')} value={a.power ? 'yes' : 'no'} options={[{ value: 'yes', label: t('hydro.yes') }, { value: 'no', label: t('hydro.no') }]} onChange={(v) => setA({ ...a, power: v === 'yes' })} />
      <Segmented
        label={t('hydro.wizard.budget')}
        value={a.budget}
        options={(['bajo', 'medio', 'alto'] as const).map((v) => ({ value: v, label: t(`hydro.cost.${v}`) }))}
        onChange={(v) => setA({ ...a, budget: v })}
      />
      <Segmented
        label={t('hydro.wizard.skill')}
        value={a.skill}
        options={(['facil', 'media', 'dificil'] as const).map((v) => ({ value: v, label: t(`hydro.skill.${v}`) }))}
        onChange={(v) => setA({ ...a, skill: v })}
      />
      <Segmented label={t('hydro.wizard.fish')} value={a.fish ? 'yes' : 'no'} options={[{ value: 'no', label: t('hydro.no') }, { value: 'yes', label: t('hydro.yes') }]} onChange={(v) => setA({ ...a, fish: v === 'yes' })} />
      <h2 className="section-title">{t('hydro.wizard.result')}</h2>
      {ranked.length === 0 ? (
        <p className="hint">{t('hydro.wizard.nothing')}</p>
      ) : (
        <ol className="fire-tech-list" data-testid="hydro-wizard-result">
          {ranked.map((r) => (
            <li key={r.system.id} className="card stack">
              <strong>{r.system.name}</strong>
              <span>{r.system.what}</span>
              <span className="hint">
                {[t(`hydro.cost.${r.system.cost}`), t(`hydro.skill.${r.system.skill}`), ...r.reasons.map((x) => t(`hydro.wizard.reason.${x}`))].join(' · ')}
              </span>
              <div className="farm-actions">
                <Link className="btn" to={`/garden/hydro/systems/${r.system.id}`}>
                  {t('hydro.howToBuild')}
                </Link>
                <button
                  className="btn btn-primary"
                  type="button"
                  data-testid={`hydro-wizard-create-${r.system.id}`}
                  onClick={() =>
                    void (async () => {
                      const b = { ...newHydroBed(r.system.id), name: r.system.name };
                      await saveBed(b);
                      navigate(`/garden/hydro/${b.id}`);
                    })()
                  }
                >
                  {t('hydro.wizard.create')}
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function SystemCard({ s }: { s: HydroSystemInfo }) {
  const { t } = useTranslation();
  return (
    <li>
      <Link className="card stack fire-tech-card" to={`/garden/hydro/systems/${s.id}`} style={{ display: 'grid', gap: 4 }} data-testid={`hydro-info-${s.id}`}>
        <strong>{s.name}</strong>
        <span className="hint">{s.what}</span>
        <span className="hint">{[s.needsPower ? t('hydro.needsPower') : t('hydro.noPower'), t(`hydro.cost.${s.cost}`), t(`hydro.skill.${s.skill}`)].join(' · ')}</span>
      </Link>
    </li>
  );
}

export function HydroSystemsPage() {
  const { t } = useTranslation();
  const data = useHydroData();
  return (
    <div className="stack">
      <h1 className="page-title">{t('hydro.systemsTitle')}</h1>
      <HydroNotice />
      <ul className="fire-tech-list">
        {data.systems.map((s) => (
          <SystemCard key={s.id} s={s} />
        ))}
      </ul>
      <SourcesList sources={data.sources} ids={srcOf(data.systems)} />
    </div>
  );
}

/** Ficha de un sistema: qué es, qué hace falta, pasos, qué pasa si se corta la luz, cultivos que van bien. */
export function HydroSystemInfoPage() {
  const { t, i18n } = useTranslation();
  const data = useHydroData();
  const { id } = useParams();
  const s = systemInfo(data, id as HydroSystemKind);
  if (!s) return <Navigate to="/garden/hydro/systems" replace />;
  const crops = data.crops.filter((c) => c.systems.includes(s.id));
  return (
    <div className="stack">
      <h1 className="page-title">{s.name}</h1>
      <HydroNotice />
      <p>
        {s.what} <ConfChip c={s.conf} />
      </p>
      <p className="hint">{[s.needsPower ? t('hydro.needsPower') : t('hydro.noPower'), t(`hydro.cost.${s.cost}`), t(`hydro.skill.${s.skill}`), t('hydro.minArea', { m2: s.minAreaM2 })].join(' · ')}</p>
      <h2 className="section-title">{t('hydro.pros')}</h2>
      <ul>
        {s.pros.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h2 className="section-title">{t('hydro.cons')}</h2>
      <ul>
        {s.cons.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h2 className="section-title">{t('fire.parts')}</h2>
      <ul>
        {s.parts.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h2 className="section-title">{t('fire.steps')}</h2>
      <ol className="fire-steps" data-testid="hydro-info-steps">
        {s.steps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <h2 className="section-title">{t('hydro.powerCut')}</h2>
      <p>{s.powerCut}</p>
      <ol className="fire-steps">
        {s.emergencyPlan.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <h2 className="section-title">{t('hydro.goodCrops')}</h2>
      <p>
        {crops
          .map((c) => CROP_BY_ID.get(c.cropId))
          .filter((c) => !!c)
          .map((c) => cropName(c, i18n.language))
          .join(', ') || '—'}
      </p>
      <SourcesList sources={data.sources} ids={[...s.src, ...srcOf(crops)]} />
    </div>
  );
}

/** Diagnóstico por síntoma: primero dónde se ve, después la lista de síntomas con causa y solución. */
export function HydroDiagnosisPage() {
  const { t } = useTranslation();
  const data = useHydroData();
  const areas = [...new Set(data.problems.map((p) => p.area))];
  const [area, setArea] = useState(areas[0] ?? 'hojas');
  const list = data.problems.filter((p) => p.area === area);
  return (
    <div className="stack">
      <h1 className="page-title">{t('hydro.diagnosis.title')}</h1>
      <HydroNotice />
      <Segmented label={t('hydro.diagnosis.where')} value={area} options={areas.map((a) => ({ value: a, label: t(`hydro.diagnosis.area.${a}`) }))} onChange={setArea} />
      <ul className="list" data-testid="hydro-diagnosis">
        {list.map((p) => (
          <li key={p.symptom}>
            <Collapsible id={`hydro-dx-${p.symptom}`} title={p.symptom}>
              <p>
                <strong>{t('hydro.diagnosis.cause')}</strong> {p.cause}
              </p>
              <p>
                <strong>{t('hydro.diagnosis.fix')}</strong> {p.fix} <ConfChip c={p.conf} />
              </p>
            </Collapsible>
          </li>
        ))}
      </ul>
      <SourcesList sources={data.sources} ids={srcOf(data.problems)} />
    </div>
  );
}

/** Fichas: cómo medir (y sin medidor), corregir el pH, soluciones, errores de principiante y las fichas extra. */
export function HydroGuidesPage() {
  const { t } = useTranslation();
  const data = useHydroData();
  const all = [...data.measuring, ...data.phAdjust, ...data.mistakes, ...data.guides.flatMap((g) => g.items)];
  return (
    <div className="stack">
      <h1 className="page-title">{t('hydro.guidesTitle')}</h1>
      <HydroNotice />
      <Collapsible id="hydro-mistakes" title={t('hydro.mistakes')} defaultOpen testId="hydro-mistakes">
        <Items items={data.mistakes} />
      </Collapsible>
      <Collapsible id="hydro-measuring" title={t('hydro.measuring')}>
        <Items items={data.measuring} />
      </Collapsible>
      <Collapsible id="hydro-ph" title={t('hydro.phAdjust')}>
        <Items items={data.phAdjust} />
      </Collapsible>
      {data.guides.map((g) => (
        <Collapsible key={g.id} id={`hydro-guide-${g.id}`} title={g.title} testId={`hydro-guide-${g.id}`}>
          <Items items={g.items} />
        </Collapsible>
      ))}
      <SourcesList sources={data.sources} ids={[...srcOf(all), ...srcOf(data.solutions)]} />
    </div>
  );
}

/** Acuaponía: el ciclo del nitrógeno, peces y plantas, el agua, los peces por región con su norma, el corte de luz y la salud. */
export function HydroAquaPage() {
  const { t } = useTranslation();
  const data = useHydroData();
  const a = data.aqua;
  const all = [...a.cycle, ...a.density, ...a.powerCut, ...a.health, ...a.water, ...a.fish, ...a.feeding, ...a.cycleSteps];
  return (
    <div className="stack">
      <h1 className="page-title">{t('hydro.aquaTitle')}</h1>
      <HydroNotice />
      <h2 className="section-title">{t('hydro.cycle.title')}</h2>
      <Items items={a.cycle} />
      <ol className="fire-steps">
        {a.cycleSteps.map((c) => (
          <li key={c.title}>
            <strong>{c.title}</strong> {c.text}
          </li>
        ))}
      </ol>
      <h2 className="section-title">{t('hydro.aqua.density')}</h2>
      <Items items={a.density} />
      <h2 className="section-title">{t('hydro.aqua.water')}</h2>
      <ul className="fire-items" data-testid="hydro-aqua-water">
        {a.water.map((w) => (
          <li key={w.param}>
            <strong>{t(`hydro.param.${w.param}`)}</strong>: {fmtRange(w.range, w.unit)}. {w.text} <ConfChip c={w.conf} />
          </li>
        ))}
      </ul>
      <h2 className="section-title">{t('hydro.aqua.fish')}</h2>
      <ul className="fire-items" data-testid="hydro-aqua-fish">
        {a.fish.map((f) => (
          <li key={f.id}>
            <strong>{f.name}</strong> ({f.regions}; {fmtRange(f.tempC, '°C')}): {f.legal} <ConfChip c={f.conf} />
          </li>
        ))}
      </ul>
      <p className="hint">
        <Link to="/farm/species/peces-estanque">{t('hydro.aqua.farmLink')}</Link>
      </p>
      <h2 className="section-title">{t('hydro.powerCut')}</h2>
      <Items items={a.powerCut} />
      <h2 className="section-title">{t('hydro.aqua.health')}</h2>
      <Items items={a.health} />
      <SourcesList sources={data.sources} ids={srcOf(all)} />
    </div>
  );
}
