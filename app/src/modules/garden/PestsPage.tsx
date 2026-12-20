import { Notice } from '@/ui/Notice';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Bug } from 'lucide-react';
import { Collapsible } from '@/ui/Collapsible';
import { CROP_BY_ID, cropName } from './crops';
import { CropLink } from './parts';
import { bi, fold, loadPests, pestsOfCrop, type Pest, type PestData, type Remedy } from './pests';

const KINDS = ['insect', 'mite', 'fungus', 'bacteria', 'virus', 'mollusc', 'nematode', 'vertebrate', 'other'] as const;

/** Carga los datos de plagas una vez (bajo demanda). */
function usePests(): { data: PestData | null; failed: boolean } {
  const [data, setData] = useState<PestData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void loadPests()
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  return { data, failed };
}

function Unconfirmed() {
  const { t } = useTranslation();
  return <span className="fauna-regulated">{t('farm.unconfirmed')}</span>;
}

/** Aviso arriba: solo control agroecológico, y qué hacer si es una plaga de denuncia. Se puede dar por leído. */
function PestsNotice() {
  const { t } = useTranslation();
  return <Notice id="garden.pests.notice">{t('garden.pests.notice')}</Notice>;
}

/** Lista de plagas y enfermedades, con buscador y filtro por tipo; `?crop=` filtra por cultivo. */
export function GardenPestsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { data, failed } = usePests();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string | null>(null);
  if (failed) return <p className="hint">{t('garden.pests.loadError')}</p>;
  if (!data) return null;
  const crop = params.get('crop') ? CROP_BY_ID.get(params.get('crop')!) : undefined;
  const ids = crop ? pestsOfCrop(data, crop.id) : Object.keys(data.pests);
  const needle = fold(q.trim());
  const list = ids
    .map((id) => [id, data.pests[id]] as const)
    .filter((x): x is readonly [string, Pest] => !!x[1])
    .filter(([, p]) => !kind || p.kind === kind)
    .filter(([, p]) => !needle || fold(`${bi(p.name, lang)} ${p.sci} ${p.crops.map((c) => (CROP_BY_ID.get(c) ? cropName(CROP_BY_ID.get(c)!, lang) : '')).join(' ')}`).includes(needle));
  if (!crop) list.sort((a, b) => bi(a[1].name, lang).localeCompare(bi(b[1].name, lang), lang));
  const kinds = KINDS.filter((k) => Object.values(data.pests).some((p) => p.kind === k));
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.gardenPests.title')}</h1>
      <PestsNotice />
      {crop && (
        <p style={{ margin: 0 }}>
          {t('garden.pests.ofCrop', { crop: cropName(crop, lang) })}{' '}
          <button type="button" className="btn-link" onClick={() => setParams({})}>
            {t('garden.pests.all')}
          </button>
        </p>
      )}
      <input className="input" type="search" placeholder={t('garden.pests.search')} aria-label={t('garden.pests.search')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="pests-search" />
      <div className="chips" role="group" aria-label={t('garden.pests.kindLabel')}>
        {kinds.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
            {t(`garden.pests.kind.${k}`)}
          </button>
        ))}
      </div>
      <ul className="list" data-testid="pests-list">
        {list.map(([id, p]) => (
          <li key={id}>
            <Link className="list-row" to={`/garden/pests/${id}`}>
              <Bug size={20} aria-hidden />
              <span className="list-main">
                <span className="list-title">
                  {bi(p.name, lang)} {p.senasa && <span className="pill pill-danger">{t('garden.pests.senasaPill')}</span>}
                </span>
                <span className="list-sub">
                  {t(`garden.pests.kind.${p.kind}`)} · <i>{p.sci}</i>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="hint">{t('garden.pests.none')}</p>}
      <RemediesList data={data} />
      <PestSources data={data} />
    </div>
  );
}

/** Las recetas y medidas, plegadas debajo de la lista. */
function RemediesList({ data, only }: { data: PestData; only?: string[] }) {
  const { t, i18n } = useTranslation();
  const ids = (only ?? Object.keys(data.remedies)).filter((id) => data.remedies[id]);
  if (!ids.length) return null;
  return (
    <section className="stack">
      <h2 className="section-title">{only ? t('garden.pests.remediesFor') : t('garden.pests.remedies')}</h2>
      {ids.map((id) => (
        <RemedyCard key={id} id={id} r={data.remedies[id]!} lang={i18n.language} data={data} />
      ))}
    </section>
  );
}

function RemedyCard({ id, r, lang, data }: { id: string; r: Remedy; lang: string; data: PestData }) {
  const { t } = useTranslation();
  return (
    <Collapsible
      id={`remedy-${id}`}
      testId={`remedy-${id}`}
      title={bi(r.name, lang)}
      summary={r.lastResort ? <span className="pill pill-warn">{t('garden.pests.lastResort')}</span> : r.confidence === 'low' ? <Unconfirmed /> : undefined}
    >
      {r.lastResort && r.care && (
        <p className="warning-box" style={{ margin: 0 }} data-testid={`remedy-${id}-warning`}>
          <AlertTriangle size={16} aria-hidden /> <strong>{bi(r.care, lang)}</strong>
        </p>
      )}
      {r.ingredients.length > 0 && (
        <>
          <h3 className="section-title" style={{ margin: 0 }}>{t('garden.pests.ingredients')}</h3>
          <ul style={{ margin: 0 }}>
            {r.ingredients.map((x, i) => (
              <li key={i}>{bi(x, lang)}</li>
            ))}
          </ul>
        </>
      )}
      <dl className="garden-facts">
        <dt>{t('garden.pests.prep')}</dt>
        <dd>{bi(r.prep, lang)}</dd>
        <dt>{t('garden.pests.apply')}</dt>
        <dd>{bi(r.apply, lang)}</dd>
      </dl>
      {r.care && !r.lastResort && (
        <p className="hint" style={{ margin: 0 }}>
          <AlertTriangle size={16} aria-hidden /> {bi(r.care, lang)}
        </p>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {t('garden.pests.against')}{' '}
        {r.for
          .filter((p) => data.pests[p])
          .map((p, i) => (
            <span key={p}>
              {i > 0 && ', '}
              <Link to={`/garden/pests/${p}`}>{bi(data.pests[p]!.name, lang)}</Link>
            </span>
          ))}
      </p>
      <SourceLine data={data} ids={r.src} />
    </Collapsible>
  );
}

function SourceLine({ data, ids }: { data: PestData; ids: string[] }) {
  const { t } = useTranslation();
  const list = ids.map((id) => data.sources.find((s) => s.id === id)).filter((s) => !!s);
  if (!list.length) return null;
  return (
    <p className="hint" style={{ margin: 0 }}>
      {t('garden.pests.source')}{' '}
      {list.map((s, i) => (
        <span key={s.id}>
          {i > 0 && ' · '}
          <a href={s.url} target="_blank" rel="noreferrer">
            {s.name}
          </a>
        </span>
      ))}
    </p>
  );
}

function PestSources({ data }: { data: PestData }) {
  const { t } = useTranslation();
  return (
    <details className="card">
      <summary>{t('garden.sourcesTitle')}</summary>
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
    </details>
  );
}

/** Ficha de una plaga o enfermedad. */
export function GardenPestPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { data, failed } = usePests();
  if (failed) return <p className="hint">{t('garden.pests.loadError')}</p>;
  if (!data) return null;
  const p: Pest | undefined = data.pests[id];
  if (!p) return <Navigate to="/garden/pests" replace />;
  const un = (f: NonNullable<Pest['unsourced']>[number]) => (p.unsourced?.includes(f) ? <Unconfirmed /> : null);
  const crops = p.crops.map((c) => CROP_BY_ID.get(c)).filter((c) => !!c);
  return (
    <div className="stack">
      <h1 className="page-title">{bi(p.name, lang)}</h1>
      <p className="hint" style={{ margin: 0 }}>
        {t(`garden.pests.kind.${p.kind}`)} · <i>{p.sci}</i> {p.confidence === 'low' && <Unconfirmed />}
      </p>
      {p.senasa && (
        <div className="warning-box" data-testid="pest-senasa">
          <AlertTriangle size={18} aria-hidden /> {t('garden.pests.senasa')}
        </div>
      )}
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('garden.pests.look')} {un('look')}</h2>
        <p style={{ margin: 0 }}>{bi(p.look, lang)}</p>
        <h2 className="section-title" style={{ margin: 0 }}>{t('garden.pests.when')} {un('when')}</h2>
        <p style={{ margin: 0 }}>{bi(p.when, lang)}</p>
      </section>
      {p.prevent.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>{t('garden.pests.prevent')} {un('prevent')}</h2>
          <ul style={{ margin: 0 }}>
            {p.prevent.map((x, i) => (
              <li key={i}>{bi(x, lang)}</li>
            ))}
          </ul>
        </section>
      )}
      {p.control.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>{t('garden.pests.control')} {un('control')}</h2>
          <ul style={{ margin: 0 }}>
            {p.control.map((x, i) => (
              <li key={i}>{bi(x, lang)}</li>
            ))}
          </ul>
        </section>
      )}
      <RemediesList data={data} only={p.remedies} />
      {crops.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>{t('garden.pests.crops')} {un('crops')}</h2>
          <div className="chips">
            {crops.map((c) => (
              <CropLink key={c.id} crop={c} />
            ))}
          </div>
        </section>
      )}
      <SourceLine data={data} ids={p.src} />
    </div>
  );
}

/** En la ficha del cultivo: sus plagas más comunes, con enlace a cada una. */
export function CropPestsSection({ cropId }: { cropId: string }) {
  const { t, i18n } = useTranslation();
  const { data } = usePests();
  if (!data) return null;
  const ids = pestsOfCrop(data, cropId).slice(0, 6);
  if (!ids.length) return null;
  return (
    <Collapsible id="pests" testId="crop-pests" title={t('garden.pests.cropTitle')} summary={<span className="pill">{ids.length}</span>}>
      <ul className="list">
        {ids.map((id) => (
          <li key={id}>
            <Link className="list-row" to={`/garden/pests/${id}`}>
              <Bug size={20} aria-hidden />
              <span className="list-main">
                <span className="list-title">{bi(data.pests[id]!.name, i18n.language)}</span>
                <span className="list-sub">{t(`garden.pests.kind.${data.pests[id]!.kind}`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link to={`/garden/pests?crop=${cropId}`}>{t('garden.pests.seeAll')}</Link>
    </Collapsible>
  );
}
