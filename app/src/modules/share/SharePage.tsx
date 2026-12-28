import { Fragment, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Check, FileUp, Share2 } from 'lucide-react';
import { MIN_PASSWORD_LENGTH } from '@/core/security/vault';
import { deliverFile } from '@/ui/files';
import { BOTH_FIELDS, mergeShare, type Conflict, type LocalData, type MergeDecisions } from './merge';
import { allergiesText, conditionsText, medLine } from '@/modules/firstAid/medText';
import { useMedical } from '@/modules/firstAid/medicalStore';
import { PetsFileSection, petsNoteText } from './PetsFileSection';
import { fromPetsFile, isPetsFile, PETS_LIMITS, PetsFileError, type PetsNote } from './petsFile';
import { applyMerge, collectShare, decodeShare, encodeShare, loadLocalData, SHARE_EXTENSION, SHARE_SECTIONS, ShareError, shareFileName, type SharePayload, type ShareSelection } from './package';

/** Compartir fichas, contactos y documentos con un familiar, y recibir los suyos sin borrar nada. */
export function SharePage() {
  const { t } = useTranslation();
  const { hash } = useLocation();
  // Desde Ficha médica se llega a «Archivo de mascotas» (#pets).
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title" style={{ flex: 1 }}>{t('share.title')}</h1>
      </div>
      <p className="hint" style={{ margin: 0 }} data-testid="share-quick">
        {t('share.quickBefore')} <Link to="/first-aid/location">{t('share.quickLink')}</Link> {t('share.quickAfter')}
      </p>
      <p className="hint">{t('share.intro')}</p>
      <SendSection />
      <PetsFileSection />
      <ReceiveSection />
    </div>
  );
}

function SendSection() {
  const { t } = useTranslation();
  // Desde una ficha («Compartir esta ficha», ?ficha=id): solo esa, y las demás secciones apagadas.
  const only = new URLSearchParams(useLocation().search).get('ficha');
  const [selection, setSelection] = useState<ShareSelection>(() =>
    only ? { medical: true, contacts: false, documents: false, inventory: false, waypoints: false, garden: false } : { medical: true, contacts: true, documents: true, inventory: false, waypoints: true, garden: true },
  );
  const allProfiles = useMedical((s) => s.profiles);
  // Personas primero, después mascotas; por nombre.
  const fichas = useMemo(
    () => [...allProfiles.values()].filter((p) => !p.deletedAt).sort((a, b) => Number(a.kind === 'pet') - Number(b.kind === 'pet') || a.name.localeCompare(b.name)),
    [allProfiles],
  );
  // Sin tocar: todas (o la de la ficha de la que se vino); las fichas pueden terminar de cargarse después.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen = new Set(fichas.map((p) => p.id).filter((id) => (picked ? picked.has(id) : !only || id === only)));
  const sends = SHARE_SECTIONS.some((k) => selection[k] && (k !== 'medical' || chosen.size > 0));
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) return setError(t('share.passwordShort', { min: MIN_PASSWORD_LENGTH }));
    if (password !== repeat) return setError(t('share.passwordMismatch'));
    setBusy(true);
    try {
      const how = await deliverFile(await encodeShare(await collectShare(selection, chosen), password), shareFileName());
      setMessage(t(how === 'shared' ? 'share.sent' : 'share.downloaded'));
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) throw err;
    } finally {
      setBusy(false);
    }
  }

  const option = (key: keyof ShareSelection) => (
    <label className="check">
      <input type="checkbox" checked={selection[key]} onChange={(e) => setSelection((s) => ({ ...s, [key]: e.target.checked }))} />
      {t(`share.include.${key}`)}
    </label>
  );

  return (
    <form className="card stack" onSubmit={handleSubmit}>
      <h2 className="section-title" style={{ margin: 0 }}>{t('share.sendTitle')}</h2>
      {SHARE_SECTIONS.map((key) => (
        <Fragment key={key}>
          {option(key)}
          {key === 'medical' && selection.medical && fichas.length > 0 && (
            <fieldset className="fieldset stack" style={{ marginLeft: 24 }} data-testid="share-which-profiles">
              <legend>{t('share.whichProfiles')}</legend>
              {fichas.map((p) => (
                <label key={p.id} className="check">
                  <input
                    type="checkbox"
                    checked={chosen.has(p.id)}
                    onChange={(e) => setPicked(() => (e.target.checked ? new Set(chosen).add(p.id) : new Set([...chosen].filter((x) => x !== p.id))))}
                  />
                  {p.name}
                </label>
              ))}
            </fieldset>
          )}
        </Fragment>
      ))}
      {selection.inventory && <p className="hint" style={{ margin: 0 }}>{t('share.inventoryHint')}</p>}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="share-password">{t('share.password')}</label>
          <input id="share-password" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="share-repeat">{t('share.repeat')}</label>
          <input id="share-repeat" className="input" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </div>
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('share.passwordHint')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="success" role="status">{message}</p>}
      <div className="row-end">
        <button className="btn btn-primary" type="submit" disabled={busy || !sends}>
          <Share2 size={18} /> {busy ? t('share.creating') : t('share.create')}
        </button>
      </div>
    </form>
  );
}

function ReceiveSection() {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ payload: SharePayload; local: LocalData; notes?: PetsNote[] } | null>(null);
  // El archivo de mascotas (de Mascoteando o de otro VikArg) no tiene contraseña: se reconoce por su contenido.
  const [pets, setPets] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function handleOpen(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isPetsFile(bytes)) {
        const { payload, notes } = fromPetsFile(bytes);
        setOpened({ payload, local: await loadLocalData(), notes });
      } else {
        const payload = await decodeShare(bytes, password);
        setOpened({ payload, local: await loadLocalData() });
      }
    } catch (err) {
      if (err instanceof PetsFileError) return setError(t(`share.pets.error.${err.code}`, { mb: 50 }));
      if (!(err instanceof ShareError)) throw err;
      setError(t(`share.error.${err.code}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>{t('share.receiveTitle')}</h2>
      {done && (
        <p className="success" role="status" data-testid="share-done">
          {done}
        </p>
      )}
      {!opened ? (
        <form className="stack" onSubmit={handleOpen}>
          <p className="hint" style={{ margin: 0 }}>{t('share.receiveHint')}</p>
          <div className="field">
            <label htmlFor="share-file">
              <FileUp size={16} aria-hidden /> {t('share.chooseFile')}
            </label>
            <input
              id="share-file"
              className="input"
              type="file"
              accept={`${SHARE_EXTENSION},application/octet-stream,application/json`}
              data-testid="share-file"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setPets(false);
                setError(null);
                if (f) void (f.size > PETS_LIMITS.fileBytes ? f.slice(0, 4096) : f).arrayBuffer().then((b) => setPets(isPetsFile(new Uint8Array(b))));
              }}
            />
          </div>
          {pets ? (
            <p className="hint" style={{ margin: 0 }} data-testid="share-pets-file">
              {t('share.pets.receiving')}
            </p>
          ) : (
            <div className="field">
              <label htmlFor="share-open-password">{t('share.openPassword')}</label>
              <input id="share-open-password" className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row-end">
            <button className="btn btn-primary" type="submit" disabled={!file || (!password && !pets) || busy}>
              {busy ? t('share.opening') : t('share.open')}
            </button>
          </div>
        </form>
      ) : (
        <MergePreview
          payload={opened.payload}
          local={opened.local}
          notes={opened.notes}
          onCancel={() => setOpened(null)}
          onApplied={(summary) => {
            setOpened(null);
            setFile(null);
            setPassword('');
            setDone(summary);
          }}
        />
      )}
    </section>
  );
}

function MergePreview({ payload, local, notes, onCancel, onApplied }: { payload: SharePayload; local: LocalData; notes?: PetsNote[]; onCancel: () => void; onApplied: (summary: string) => void }) {
  const { t } = useTranslation();
  const [decisions, setDecisions] = useState<MergeDecisions>({ separate: new Set(), useTheirs: new Set(), onlyMine: new Set() });
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const result = useMemo(() => mergeShare(local, payload, decisions), [local, payload, decisions]);

  const toggle = (key: 'separate' | 'useTheirs' | 'onlyMine', value: string, on: boolean) =>
    setDecisions((d) => {
      const next = new Set(d[key] ?? []);
      if (on) next.add(value);
      else next.delete(value);
      return { ...d, [key]: next };
    });
  // Una ficha separada sigue apareciendo para poder volver a juntarla.
  const separated = payload.profiles.filter((p) => decisions.separate.has(p.id));

  async function apply() {
    setBusy(true);
    setApplyError(null);
    try {
      await applyMerge(result, payload);
      onApplied(
        t('share.applied', {
          profiles: result.newProfiles.length,
          updated: result.matches.filter((m) => m.additions > 0 || m.conflicts.some((c) => decisions.useTheirs.has(c.key))).length,
          contacts: result.newContacts,
          documents: result.newDocuments,
        }),
      );
    } catch (err) {
      if (!(err instanceof ShareError)) throw err;
      setApplyError(t(`share.error.${err.code}`));
    } finally {
      setBusy(false);
    }
  }

  const nothing = Object.values(result.writes).every((list) => list.length === 0);

  return (
    <div className="stack" data-testid="share-preview">
      <p style={{ margin: 0 }}>
        <strong>{payload.from ? t('share.from', { name: payload.from }) : t('share.fromUnknown')}</strong>
      </p>

      {result.newProfiles.length > 0 && (
        <div className="stack share-block">
          <h3 className="contact-group-title">{t('share.newProfiles', { count: result.newProfiles.length })}</h3>
          <ul className="share-list" data-testid="share-new-profiles">
            {result.newProfiles.map((p) => (
              <li key={p.id}>{p.name}</li>
            ))}
          </ul>
          <p className="hint" style={{ margin: 0 }}>{t('share.relationshipHint')}</p>
        </div>
      )}

      {result.matches.length + separated.length > 0 && (
        <div className="stack share-block">
          <h3 className="contact-group-title">{t('share.matchesTitle')}</h3>
          {result.matches.map((m) => (
            <fieldset key={m.incoming.id} className="fieldset stack share-match" data-testid="share-match">
              <legend>{m.local.name}</legend>
              {!m.sameRecord && (
                <label className="check">
                  <input type="checkbox" checked onChange={() => toggle('separate', m.incoming.id, true)} />
                  {t('share.samePerson')}
                </label>
              )}
              <p className="hint" style={{ margin: 0 }}>
                {m.additions > 0 ? t('share.additions', { count: m.additions }) : t('share.noAdditions')}
              </p>
              {m.conflicts.map((c) => (
                <ConflictChoice
                  key={c.key}
                  conflict={c}
                  choice={choiceOf(c, decisions)}
                  onChange={(v) => {
                    toggle('useTheirs', c.key, v === 'theirs');
                    toggle('onlyMine', c.key, v === 'mine');
                  }}
                />
              ))}
            </fieldset>
          ))}
          {separated.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={false} onChange={() => toggle('separate', p.id, false)} />
              {t('share.samePersonAgain', { name: p.name })}
            </label>
          ))}
        </div>
      )}

      <ul className="share-list">
        <li>{t('share.contacts', { added: result.newContacts, updated: result.updatedContacts })}</li>
        <li>{t('share.documents', { added: result.newDocuments, existing: result.existingDocuments })}</li>
        {result.inventory && <li data-testid="share-inventory">{t('share.inventory', result.inventory)}</li>}
        {result.waypoints && <li data-testid="share-waypoints">{t('share.waypoints', result.waypoints)}</li>}
        {result.garden && <li data-testid="share-garden">{t('share.garden', result.garden)}</li>}
      </ul>
      {notes && notes.length > 0 && (
        <div className="stack share-block" data-testid="share-pets-notes">
          <h3 className="contact-group-title">{t('share.pets.notesTitle')}</h3>
          <ul className="share-list">
            {notes.map((n, i) => (
              <li key={i}>{petsNoteText(n, t)}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>{t('share.neverDeletes')}</p>
      {applyError && (
        <p className="error" role="alert">
          {applyError}
        </p>
      )}

      <div className="row-end">
        <button className="btn" type="button" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </button>
        <button className="btn btn-primary" type="button" onClick={() => void apply()} disabled={busy || nothing}>
          <Check size={18} /> {nothing ? t('share.nothingNew') : t('share.apply')}
        </button>
      </div>
    </div>
  );
}

const isBoth = (c: Conflict) => (BOTH_FIELDS as readonly string[]).includes(c.field) && !c.none;
/** Lo elegido en un conflicto: por defecto el propio; alergias y enfermedades, las dos; «no tiene» contra un texto, el texto. */
function choiceOf(c: Conflict, d: MergeDecisions): 'mine' | 'theirs' | 'both' {
  if (d.useTheirs.has(c.key)) return 'theirs';
  if (c.none) return d.onlyMine?.has(c.key) ? 'mine' : 'theirs';
  return isBoth(c) && !d.onlyMine?.has(c.key) ? 'both' : 'mine';
}

/** Un dato cargado distinto: el propio (marcado por defecto) o el que llega; en alergias y enfermedades, por defecto los dos. */
function ConflictChoice({ conflict, choice, onChange }: { conflict: Conflict; choice: 'mine' | 'theirs' | 'both'; onChange: (choice: 'mine' | 'theirs' | 'both') => void }) {
  const { t } = useTranslation();
  const show = (v: string, side: 'mine' | 'theirs') => {
    // Un remedio, completo (dosis, horario, hasta); «no tiene», como se muestra en la ficha.
    if (conflict.meds) return medLine(conflict.meds[side], t);
    if (conflict.none && side === 'mine') return conflict.field === 'allergies' ? allergiesText({ kind: 'person', allergies: '', noAllergies: true }, t) : conditionsText({ kind: 'person', conditions: '', noConditions: true }, t);
    if (conflict.field === 'pet.species') return t(`medical.pet.speciesOptions.${v}`);
    if (conflict.field === 'pet.neutered') return t(v === 'true' ? 'medical.pet.yes' : 'medical.pet.no');
    return v;
  };
  const label = conflict.meds ? t('share.field.medication', { name: conflict.meds.mine.name }) : t(`share.field.${conflict.field.replace('.', '_')}`);
  return (
    <div className="share-conflict" role="radiogroup" aria-label={label} data-testid="share-conflict">
      <span className="share-conflict-field">{label}</span>
      {isBoth(conflict) && (
        <label className="check">
          <input type="radio" name={conflict.key} checked={choice === 'both'} onChange={() => onChange('both')} />
          {t('share.keepBoth')}
        </label>
      )}
      <label className="check">
        <input type="radio" name={conflict.key} checked={choice === 'mine'} onChange={() => onChange('mine')} />
        {t('share.keepMine', { value: show(conflict.mine, 'mine') })}
      </label>
      <label className="check">
        <input type="radio" name={conflict.key} checked={choice === 'theirs'} onChange={() => onChange('theirs')} />
        {t('share.useTheirs', { value: show(conflict.theirs, 'theirs') })}
      </label>
    </div>
  );
}
