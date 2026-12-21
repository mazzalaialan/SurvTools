import { useEffect, useMemo, useState } from 'react';
import { loadParksAR, type ParksData } from '@/modules/emergency/data';
import { useTranslation } from 'react-i18next';
import { Ban, Plane, RadioTower, X } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { formatDistance } from '@/core/units/units';
import { airspaceCredit, antennaNear, antennaZones, droneZones, loadAirspace, loadMilitary, militaryNear, militaryZones, navaidNear, zonesAt, type AirspacePack, type DroneZoneProps, type MilitaryPack, type RestrictedKind } from './airspace';

const KINDS: RestrictedKind[] = ['drones', 'antennas', 'military'];
/** Consulta oficial de NOTAM: cambian a diario, así que se enlazan en vez de guardarse. */
const NOTAM_URL = 'https://ais.anac.gob.ar/notam';
const MILITARY_Z = ['milNm', 'mil', 'prison', 'sec'];
/** Crédito de OpenStreetMap de la subcapa Militares, con la fecha del extracto. */
const militaryCredit = (packs: MilitaryPack[]) =>
  packs.map((p) => `${p.source.name} (${p.source.license}, ${p.source.date}), ${p.source.url}${p.spfSource ? `; ${p.spfSource.name} (${p.spfSource.license}, ${p.spfSource.date})` : ''}`).join('; ');

/** Ficha de una zona restringida tocada: qué regla rige ahí, la norma y el aviso de que es orientativo y no oficial (GEN 0.1). */
export function RestrictedCard({ zone, packs, military = [], onClose, testId = 'map-restricted' }: { zone: DroneZoneProps; packs: AirspacePack[]; military?: MilitaryPack[]; onClose: () => void; testId?: string }) {
  const { t } = useTranslation();
  // Antenas: una radioayuda suele estar dentro del círculo del aeropuerto; se muestran todas las reglas del punto, no solo la de arriba.
  const also = zone.z.startsWith('ant') && zone.at ? zonesAt(antennaZones(packs), zone.at.lat, zone.at.lon).filter((z) => z.z !== zone.z || z.code !== zone.code) : [];
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid={testId}>
      <div className="row-between">
        <strong>
          <Ban size={16} aria-hidden /> {zone.name || t(zone.z === 'milNm' ? 'restricted.milNmTitle' : 'restricted.unnamed')}
          {zone.code ? ` (${zone.code})` : ''}
        </strong>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <p style={{ margin: 0 }}>
        <strong>{t(`restricted.level.${zone.level}`)}</strong> {zoneText(t, zone)}
      </p>
      {also.map((z) => (
        <p key={`${z.z}:${z.code}:${z.name}`} style={{ margin: 0 }}>
          <strong>{z.name}{z.code ? ` (${z.code})` : ''}:</strong> {zoneText(t, z)}
        </p>
      ))}
      {zone.z === 'milNm' && zone.at && <p style={{ margin: 0 }}><MilNear military={military} {...zone.at} /></p>}
      {zone.milType && <p style={{ margin: 0 }}>{t(`restricted.milType.${zone.milType}`, { defaultValue: zone.milType })}</p>}
      {zone.limits && <p style={{ margin: 0 }}>{t('restricted.limits', { limits: zone.limits })}</p>}
      {zone.remarks && <p className="hint" style={{ margin: 0 }}>{t('restricted.remarks', { text: zone.remarks })}</p>}
      {zone.approx && <p className="hint" style={{ margin: 0 }}>{t(zone.osm ? 'restricted.approxOsm' : 'restricted.approx')}</p>}
      {zone.rule && (
        <p className="hint" style={{ margin: 0 }}>
          {zone.url ? (
            <a href={zone.url} target="_blank" rel="noreferrer">
              {zone.rule}
            </a>
          ) : (
            zone.rule
          )}
        </p>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {MILITARY_Z.includes(zone.z) ? `${t('restricted.militaryNote')} ${militaryCredit(military)}` : `${t('restricted.notOfficial')} ${zone.z === 'park' ? '' : airspaceCredit(packs)}`}
      </p>
    </section>
  );
}

/** Leyenda de la capa: qué subcapa mostrar, sus colores, el aviso «no oficial» y el crédito a la ANAC. */
export function RestrictedLegend({ kind, onKind, packs, military = [], loaded }: { kind: RestrictedKind; onKind: (k: RestrictedKind) => void; packs: AirspacePack[]; military?: MilitaryPack[]; loaded: boolean }) {
  const { t } = useTranslation();
  if (loaded && !packs.length) return <p className="hint" style={{ margin: 0 }} data-testid="restricted-legend">{t('restricted.none')}</p>;
  return (
    <div className="stack" style={{ gap: 6 }} data-testid="restricted-legend">
      <div className="chips" role="group" aria-label={t('restricted.kindLabel')}>
        {KINDS.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => onKind(k)} data-testid={`restricted-kind-${k}`}>
            {t(`restricted.${k}`)}
          </button>
        ))}
      </div>
      <ul className="incl-legend">
        {kind !== 'antennas' && (
          <li>
            <span className="incl-swatch restricted-red" aria-hidden />
            {t(kind === 'drones' ? 'restricted.legendRed' : 'restricted.militaryLegendRed')}
          </li>
        )}
        {kind !== 'military' && (
          <li>
            <span className="incl-swatch restricted-yellow" aria-hidden />
            {t(kind === 'drones' ? 'restricted.legendYellow' : 'restricted.antennaLegendYellow')}
          </li>
        )}
      </ul>
      {kind === 'drones' && <DroneRules />}
      {kind === 'drones' && packs.some((p) => p.country === 'AR') && (
        <p className="hint" style={{ margin: 0 }}>
          {t('restricted.notam')}{' '}
          <a href={NOTAM_URL} target="_blank" rel="noreferrer" data-testid="restricted-notam">
            {t('restricted.notamLink')}
          </a>
        </p>
      )}
      {kind !== 'antennas' && <p className="hint" style={{ margin: 0 }}>{t('restricted.foreignHint')}</p>}
      <p className="hint" style={{ margin: 0 }}>
        {kind === 'military'
          ? `${t('restricted.militaryLegend')} ${t('restricted.militaryNote')} ${militaryCredit(military)}`
          : `${t(kind === 'drones' ? 'restricted.legend' : 'restricted.antennaLegend')} ${t('restricted.notOfficial')} ${airspaceCredit(packs)}`}
      </p>
    </div>
  );
}

/**
 * Aviso en la ficha de un waypoint: si cae a menos de 3 km de un aeródromo civil o a 250 m de un helipuerto, levantar ahí una torre,
 * antena o tendido necesita autorización de la ANAC (RAAC 77). Fuera de esos radios no se muestra nada.
 */
export function AntennaNotice({ lat, lon }: { lat: number; lon: number }) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const [packs, setPacks] = useState<AirspacePack[]>([]);
  useEffect(() => {
    void loadAirspace().then(setPacks, () => undefined);
  }, []);
  const near = antennaNear(packs, lat, lon);
  const nav = navaidNear(packs, lat, lon);
  if (!near && !nav) return null;
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid="antenna-notice">
      <strong>
        <RadioTower size={16} aria-hidden /> {t('restricted.antennaNotice.title')}
      </strong>
      {near && (
        <p style={{ margin: 0 }}>
          {t(near.a.t === 'hp' ? 'restricted.antennaNotice.hp' : 'restricted.antennaNotice.ad', {
            dist: formatDistance(near.m, units, i18n.language),
            name: near.a.n,
            code: near.a.icao ?? near.a.id,
          })}
        </p>
      )}
      {nav && <p style={{ margin: 0 }}>{t('restricted.antennaNotice.nav', { dist: formatDistance(nav.m, units, i18n.language), name: nav.nav.n, type: nav.nav.t, code: nav.nav.id })}</p>}
      <p className="hint" style={{ margin: 0 }}>
        {t('restricted.notOfficial')} {airspaceCredit(packs)}
      </p>
    </section>
  );
}

/** Texto de la regla de una zona, como en la ficha del mapa. */
/** De qué instalación sale la franja de 1 NM en ese punto: la más cercana, con su tipo y la distancia. */
function MilNear({ military, lat, lon }: { military: MilitaryPack[]; lat: number; lon: number }) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const near = militaryNear(military, lat, lon);
  if (!near) return null;
  return (
    <span data-testid="mil-near">
      {t('restricted.milNear', {
        name: near.i.n ?? t('restricted.unnamed'),
        type: t(`restricted.milType.${near.i.t}`, { defaultValue: near.i.t }),
        dist: formatDistance(near.m, units, i18n.language),
      })}
    </span>
  );
}

function zoneText(t: (k: string, o?: Record<string, string>) => string, z: DroneZoneProps): string {
  if (z.fk) return t(`restricted.foreign.${z.fk}`);
  return z.aip ? t('restricted.zone.aip', { type: t(`restricted.aipType.${z.aip}`) }) : t(`restricted.zone.${z.z}`);
}

/**
 * Aviso en la ficha de un waypoint: en qué zonas de drones cae el punto (aeródromos, helipuertos, AIP, parques, militares), con la
 * regla de cada una. Sin zonas, no se muestra nada. Mismos datos que la capa «Zonas restringidas».
 */
export function DroneNotice({ lat, lon }: { lat: number; lon: number }) {
  const { t } = useTranslation();
  const [data, setData] = useState<{ packs: AirspacePack[]; parks: ParksData | null; military: MilitaryPack[] } | null>(null);
  useEffect(() => {
    void Promise.all([loadAirspace(), loadParksAR().catch(() => null), loadMilitary()]).then(
      ([packs, parks, military]) => setData({ packs, parks, military }),
      () => undefined,
    );
  }, []);
  const zones = useMemo(() => {
    if (!data) return [];
    const fc = droneZones(data.packs, data.parks);
    fc.features.push(...militaryZones(data.military).features);
    return zonesAt(fc, lat, lon);
  }, [data, lat, lon]);
  if (!zones.length || !data) return null;
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid="drone-notice">
      <strong>
        <Plane size={16} aria-hidden /> {t('restricted.droneNotice.title')}
      </strong>
      <ul className="stack" style={{ gap: 4, margin: 0, paddingInlineStart: 18 }}>
        {zones.slice(0, 4).map((z) => (
          <li key={`${z.z}:${z.code ?? ''}:${z.name}`}>
            <strong>{t(`restricted.level.${z.level}`)}</strong> {z.name || t('restricted.milNmTitle')}
            {z.code ? ` (${z.code})` : ''}: {zoneText(t, z)}
            {z.limits ? ` ${t('restricted.limits', { limits: z.limits })}` : ''}
            {z.z === 'milNm' && (
              <>
                {' '}
                <MilNear military={data.military} lat={lat} lon={lon} />
              </>
            )}
          </li>
        ))}
      </ul>
      {zones.length > 4 && <p className="hint" style={{ margin: 0 }}>{t('restricted.droneNotice.more', { n: String(zones.length - 4) })}</p>}
      <p className="hint" style={{ margin: 0 }}>
        {t('restricted.droneNotice.hint')} {t('restricted.notOfficial')}
      </p>
    </section>
  );
}

/** Normas de las reglas generales: RAAC 100 (Res. ANAC 550/2025) con su enmienda 1 (Res. ANAC 312/2026), en el Boletín Oficial. */
const DRONE_RULES_SOURCES = [
  { name: 'Res. ANAC 550/2025 (RAAC 100)', url: 'https://www.boletinoficial.gob.ar/detalleAviso/primera/329510/20250808' },
  { name: 'Res. ANAC 312/2026 (enmienda 1)', url: 'https://www.boletinoficial.gob.ar/detalleAviso/primera/342275/20260522' },
];

/**
 * Reglas de drones que valen en todo el país y no se dibujan (a la vista, 122 m, gente, alta tensión, registro…), plegadas en la
 * leyenda de la subcapa Drones. Texto de la RAAC 100 leído el 2026-12-20 (docs/investigaciones/espacio-aereo.md).
 */
export function DroneRules() {
  const { t } = useTranslation();
  return (
    <details data-testid="drone-rules">
      <summary>{t('restricted.rules.title')}</summary>
      <ul className="stack" style={{ gap: 4, margin: '6px 0', paddingInlineStart: 18 }}>
        {(t('restricted.rules.items', { returnObjects: true }) as string[]).map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="hint" style={{ margin: 0 }}>
        {t('restricted.rules.source')}{' '}
        {DRONE_RULES_SOURCES.map((s, i) => (
          <span key={s.url}>
            {i > 0 && ', '}
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.name}
            </a>
          </span>
        ))}
        .
      </p>
    </details>
  );
}
