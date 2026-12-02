import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { ageOn, useMedical } from '@/modules/firstAid/medicalStore';
import { Segmented } from '@/ui/Segmented';
import { cropCalendar } from './calendar';
import { CROP_BY_ID, cropName } from './crops';
import { bedsArea, loadFood, makePlan, suggest, type Activity, type Eater, type FoodData, type Sex } from './food';
import { useGarden } from './store';
import { useGardenZone, useZonePlace } from './status';

/** Preferencia del dispositivo (no son datos médicos: solo edad, sexo y actividad de cada comensal). */
function useLocal<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  return [
    v,
    (x: T) => {
      setV(x);
      try {
        localStorage.setItem(key, JSON.stringify(x));
      } catch {
        /* sin almacenamiento: solo esta vez */
      }
    },
  ];
}

const WEIGHTS = [1, 2, 4] as const;
const DEFAULT_EATERS: Eater[] = [
  { age: 35, sex: 'x', activity: 'mid' },
  { age: 35, sex: 'x', activity: 'mid' },
];

/** «Cuánto plantar para comer»: m² por cultivo para cubrir calorías y proteínas de la familia (food.ts). */
export function GardenPlanPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [data, setData] = useState<FoodData | null>(null);
  const [failed, setFailed] = useState(false);
  const [eaters, setEaters] = useLocal<Eater[]>('vikarg.garden.plan.eaters', DEFAULT_EATERS);
  const [months, setMonths] = useLocal('vikarg.garden.plan.months', 3);
  const [share, setShare] = useLocal('vikarg.garden.plan.share', 50);
  const [chosen, setChosen] = useLocal<{ cropId: string; weight: number }[]>('vikarg.garden.plan.crops', [
    { cropId: 'papa', weight: 2 },
    { cropId: 'zapallo', weight: 1 },
  ]);
  const beds = useGarden((s) => s.beds);
  const profiles = useMedical((s) => s.profiles);
  const place = useZonePlace(false);
  const { zone } = useGardenZone(place);

  useEffect(() => {
    let live = true;
    void loadFood()
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    if (!useMedical.getState().loaded) void useMedical.getState().load().catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const plan = useMemo(() => (data ? makePlan(data, eaters, months, share / 100, chosen) : null), [data, eaters, months, share, chosen]);
  const area = bedsArea(beds.values());
  const fmt = (n: number, d = 0) => n.toLocaleString(lang, { maximumFractionDigits: d });
  const m2 = (n: number) => fmt(n, n < 10 ? 1 : 0);

  if (failed) return <p className="hint">{t('garden.foodPlan.loadError')}</p>;
  if (!data || !plan) return null;

  const people = [...profiles.values()].filter((p) => p.kind === 'person' && p.birthDate);
  const fromProfiles = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEaters(people.map((p) => ({ age: ageOn(p.birthDate!, today), sex: 'x' as Sex, activity: 'mid' as Activity })));
  };
  const setEater = (i: number, e: Partial<Eater>) => setEaters(eaters.map((x, j) => (j === i ? { ...x, ...e } : x)));
  const proteinPct = plan.goal.protein > 0 ? plan.protein / (plan.goal.protein / (share / 100)) : 0;
  const proteinShort = plan.goal.protein > 0 && plan.protein < plan.goal.protein;
  const sugg = suggest(data, chosen.map((c) => c.cropId), (id) => !!cropCalendar(zone, id), proteinShort);
  const sourceName = (id: string) => data.sources.find((s) => s.id === id);

  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.gardenPlan.title')}</h1>
      <p className="hint" style={{ margin: 0 }}>{t('garden.foodPlan.intro')}</p>

      <section className="card stack" data-testid="plan-eaters">
        <h2 className="section-title" style={{ margin: 0 }}>
          <Users size={18} aria-hidden /> {t('garden.foodPlan.eaters', { count: eaters.length })}
        </h2>
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {eaters.map((e, i) => (
            <li key={i} className="garden-plan-eater">
              <label className="field" style={{ margin: 0 }}>
                <span>{t('garden.foodPlan.age')}</span>
                <input className="input" inputMode="numeric" value={String(e.age)} onChange={(ev) => setEater(i, { age: Math.max(1, Math.min(110, Number(ev.target.value.replace(/\D/g, '')) || 0)) })} data-testid={`plan-age-${i}`} />
              </label>
              <label className="field" style={{ margin: 0 }}>
                <span>{t('garden.foodPlan.sex')}</span>
                <select className="input" value={e.sex} onChange={(ev) => setEater(i, { sex: ev.target.value as Sex })}>
                  {(['x', 'f', 'm'] as const).map((s) => (
                    <option key={s} value={s}>
                      {t(`garden.foodPlan.sexOf.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" style={{ margin: 0 }}>
                <span>{t('garden.foodPlan.activity')}</span>
                <select className="input" value={e.activity} onChange={(ev) => setEater(i, { activity: ev.target.value as Activity })}>
                  {(['low', 'mid', 'high'] as const).map((a) => (
                    <option key={a} value={a}>
                      {t(`garden.foodPlan.activityOf.${a}`)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="icon-btn" aria-label={t('garden.foodPlan.removeEater')} onClick={() => setEaters(eaters.filter((_, j) => j !== i))}>
                <Trash2 size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="btn" onClick={() => setEaters([...eaters, { age: 35, sex: 'x', activity: 'mid' }])} data-testid="plan-add-eater">
            <UserPlus size={18} aria-hidden /> {t('garden.foodPlan.addEater')}
          </button>
          {people.length > 0 && (
            <button type="button" className="btn" onClick={fromProfiles} data-testid="plan-from-profiles">
              {t('garden.foodPlan.fromProfiles', { count: people.length })}
            </button>
          )}
        </div>
      </section>

      <section className="card stack">
        <Segmented
          label={t('garden.foodPlan.months')}
          value={String(months)}
          options={[1, 3, 6, 12].map((m) => ({ value: String(m), label: String(m), name: t('garden.foodPlan.monthsN', { count: m }) }))}
          onChange={(v) => setMonths(Number(v))}
        />
        <div className="field">
          <label htmlFor="plan-share">{t('garden.foodPlan.share', { pct: share })}</label>
          <input id="plan-share" type="range" min={10} max={100} step={10} value={share} onChange={(e) => setShare(Number(e.target.value))} data-testid="plan-share" />
        </div>
        <p className="hint" style={{ margin: 0 }} data-testid="plan-goal">
          {t('garden.foodPlan.goal', { kcal: fmt(plan.goal.kcal / Math.max(1, plan.goal.days)), protein: fmt(plan.goal.protein / Math.max(1, plan.goal.days)), total: fmt(plan.goal.kcal / 1000) })}
        </p>
      </section>

      <section className="card stack" data-testid="plan-crops">
        <h2 className="section-title" style={{ margin: 0 }}>{t('garden.foodPlan.crops')}</h2>
        {plan.crops.length === 0 && <p className="hint" style={{ margin: 0 }}>{t('garden.foodPlan.noCrops')}</p>}
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {plan.crops.map((p) => {
            const crop = CROP_BY_ID.get(p.cropId)!;
            const fc = data.crops[p.cropId]!;
            const w = chosen.find((c) => c.cropId === p.cropId)?.weight ?? 1;
            const plants = Math.ceil((p.m2 * 10_000) / (crop.spacingCm * crop.spacingCm));
            return (
              <li key={p.cropId} className="garden-plan-crop" data-testid={`plan-crop-${p.cropId}`}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <Link to={`/garden/crops/${crop.id}`}>
                    <strong>{cropName(crop, lang)}</strong>
                  </Link>
                  <span className="row">
                    <button type="button" className="icon-btn" aria-label={t('garden.foodPlan.less')} disabled={w === WEIGHTS[0]} onClick={() => setChosen(chosen.map((c) => (c.cropId === p.cropId ? { ...c, weight: WEIGHTS[Math.max(0, WEIGHTS.indexOf(w as 1) - 1)]! } : c)))}>
                      <Minus size={18} aria-hidden />
                    </button>
                    <span className="small">{t('garden.foodPlan.partPct', { pct: Math.round(p.part * 100) })}</span>
                    <button type="button" className="icon-btn" aria-label={t('garden.foodPlan.more')} disabled={w === WEIGHTS[WEIGHTS.length - 1]} onClick={() => setChosen(chosen.map((c) => (c.cropId === p.cropId ? { ...c, weight: WEIGHTS[Math.min(WEIGHTS.length - 1, WEIGHTS.indexOf(w as 1) + 1)]! } : c)))}>
                      <Plus size={18} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('garden.foodPlan.remove', { crop: cropName(crop, lang) })} onClick={() => setChosen(chosen.filter((c) => c.cropId !== p.cropId))}>
                      <Trash2 size={18} aria-hidden />
                    </button>
                  </span>
                </div>
                <div data-testid={`plan-m2-${p.cropId}`}>
                  {t('garden.foodPlan.cropLine', { m2: m2(p.m2), min: m2(p.m2Range[0]), max: m2(p.m2Range[1]), kg: fmt(p.kg), plants: fmt(plants) })}
                </div>
                {p.cycles > 1 && <div className="hint">{t('garden.foodPlan.cycles', { count: p.cycles })}</div>}
                {p.shortKeep && <div className="hint">{t('garden.foodPlan.shortKeep', { days: fmt(fc.keeps.max) })}</div>}
                {fc.confidence === 'low' && <span className="fauna-regulated">{t('farm.unconfirmed')}</span>}
                {fc.note && <div className="hint">{lang.startsWith('en') ? fc.note.en : fc.note.es}</div>}
              </li>
            );
          })}
        </ul>
        <AddCrop data={data} chosen={chosen.map((c) => c.cropId)} onAdd={(id) => setChosen([...chosen, { cropId: id, weight: 1 }])} />
      </section>

      {plan.crops.length > 0 && (
        <section className="card stack" data-testid="plan-total">
          <h2 className="section-title" style={{ margin: 0 }}>{t('garden.foodPlan.total')}</h2>
          <p style={{ margin: 0 }}>
            <strong>{t('garden.foodPlan.totalM2', { m2: m2(plan.m2), min: m2(plan.m2Range[0]), max: m2(plan.m2Range[1]) })}</strong>
          </p>
          <p style={{ margin: 0 }} data-testid="plan-beds">
            {area > 0
              ? area >= plan.m2
                ? t('garden.foodPlan.bedsEnough', { area: m2(area) })
                : t('garden.foodPlan.bedsShort', { area: m2(area), missing: m2(plan.m2 - area) })
              : t('garden.foodPlan.bedsNone')}
          </p>
          {plan.goal.protein > 0 && (
            <p style={{ margin: 0 }} data-testid="plan-protein">
              {t('garden.foodPlan.protein', { pct: Math.round(proteinPct * 100) })}
            </p>
          )}
        </section>
      )}

      {sugg.length > 0 && (
        <section className="card stack" data-testid="plan-suggest">
          <h2 className="section-title" style={{ margin: 0 }}>{t('garden.foodPlan.suggestTitle')}</h2>
          <p className="hint" style={{ margin: 0 }}>{t('garden.foodPlan.suggestHint', { zone: t(`garden.zones.${zone}`) })}</p>
          <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {sugg.map((s) => {
              const crop = CROP_BY_ID.get(s.cropId)!;
              return (
                <li key={s.cropId} className="row" style={{ justifyContent: "space-between" }}>
                  <span>
                    <strong>{cropName(crop, lang)}</strong>
                    <br />
                    <span className="hint">
                      {s.reason === 'protein' ? t('garden.foodPlan.whyProtein', { g: fmt(s.proteinM2) }) : t('garden.foodPlan.whyKcal', { kcal: fmt(s.kcalM2) })}
                      {s.keeps ? ` · ${t('garden.foodPlan.keeps')}` : ''}
                    </span>
                  </span>
                  <button type="button" className="btn" onClick={() => setChosen([...chosen, { cropId: s.cropId, weight: 1 }])} data-testid={`plan-suggest-${s.cropId}`}>
                    <Plus size={18} aria-hidden /> {t('garden.foodPlan.add')}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <details className="card">
        <summary>{t('garden.foodPlan.assumptions')}</summary>
        <ul className="hint">
          {(['a1', 'a2', 'a3', 'a4'] as const).map((k) => (
            <li key={k}>{t(`garden.foodPlan.${k}`)}</li>
          ))}
          {data.needs.note && <li>{lang.startsWith('en') ? data.needs.note.en : data.needs.note.es}</li>}
        </ul>
        <h3 className="section-title">{t('garden.sourcesTitle')}</h3>
        <ul className="hint">
          {data.sources.map((s) => (
            <li key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.name}
              </a>{' '}
              ({s.license}, {s.date})
            </li>
          ))}
        </ul>
        {/* Para que quien lea vea de dónde salen las necesidades. */}
        <p className="hint">{t('garden.foodPlan.needsFrom', { list: data.needs.src.map((id) => sourceName(id)?.name ?? id).join(', ') })}</p>
      </details>
    </div>
  );
}

/** Elegir otro cultivo para el plan (los que tienen datos). */
function AddCrop({ data, chosen, onAdd }: { data: FoodData; chosen: string[]; onAdd: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const options = Object.keys(data.crops)
    .filter((id) => !chosen.includes(id) && CROP_BY_ID.has(id))
    .map((id) => ({ id, name: cropName(CROP_BY_ID.get(id)!, i18n.language) }))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language));
  if (!options.length) return null;
  return (
    <label className="field" style={{ margin: 0 }}>
      <span>{t('garden.foodPlan.addCrop')}</span>
      <select
        className="input"
        value=""
        onChange={(e) => {
          if (e.target.value) onAdd(e.target.value);
        }}
        data-testid="plan-add-crop"
      >
        <option value="">{t('garden.foodPlan.pick')}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
