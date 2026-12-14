import type { Lane, TurnKind } from './routing/guide';

/**
 * Dibujos del guiado en auto: la flecha de la maniobra (con el número de salida en una rotonda) y los carriles, con los que sirven
 * resaltados. Para que la instrucción también se vea, no solo se escuche (pedido del dueño).
 */

/** Grados de cada flecha de carril de OSM (`turn:lanes`) y de cada maniobra; 0 es derecho, positivo a la derecha. */
const LANE_DEG: Record<string, number> = {
  through: 0, none: 0, '': 0, slight_right: 45, right: 90, sharp_right: 135, slight_left: -45, left: -90, sharp_left: -135,
  merge_to_right: 30, merge_to_left: -30, reverse: 180,
};
const KIND_DEG: Record<Exclude<TurnKind, 'roundabout'>, number> = {
  straight: 0, slightLeft: -45, slightRight: 45, left: -90, right: 90, sharpLeft: -135, sharpRight: 135, uturn: 180, keepLeft: -30, keepRight: 30,
};

/** Una flecha que sube y dobla `deg` grados (en la U, baja por el costado izquierdo). */
function Arrow({ deg }: { deg: number }) {
  if (deg === 180) return <path d="M15 22 V10 a4 4 0 0 0 -8 0 V16 M4 13 l3 3 3 -3" />;
  const r = (deg * Math.PI) / 180, x = 12 + 8 * Math.sin(r), y = 12 - 8 * Math.cos(r);
  const head = (a: number) => `${x - 4 * Math.sin(r + a)},${y + 4 * Math.cos(r + a)}`;
  return <path d={`M12 22 V12 L${x},${y} M${head(-0.6)} L${x},${y} L${head(0.6)}`} />;
}

export function ManeuverIcon({ kind, exit, size = 40 }: { kind: TurnKind; exit?: number; size?: number }) {
  return (
    <svg className="drive-maneuver-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'roundabout' ? (
        <>
          {/* La flecha entra por abajo, rodea el anillo por la derecha (se circula al revés de las agujas del reloj) y sale; el anillo
              entero, tenue, y el número de salida adentro. Un anillo con un palito parecía un alfiler o un símbolo. */}
          <circle cx="12" cy="12" r="6" opacity="0.35" />
          <path d="M12 23 V18 A6 6 0 0 0 12 6 V1.5 M8.5 5 L12 1.5 L15.5 5" />
          <text x="11" y="15" textAnchor="middle" fontSize="8" fill="currentColor" stroke="none" fontWeight="700">{exit}</text>
        </>
      ) : (
        <Arrow deg={KIND_DEG[kind]} />
      )}
    </svg>
  );
}

export function LaneStrip({ lanes, label }: { lanes: Lane[]; label: string }) {
  return (
    <span className="drive-lanes" role="img" aria-label={label} data-testid="drive-lanes">
      {lanes.map((l, i) => (
        <svg key={i} className={l.good ? 'drive-lane good' : 'drive-lane'} width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" data-good={l.good}>
          {(l.turns.length ? l.turns : ['']).map((tk, k) => <Arrow key={k} deg={LANE_DEG[tk] ?? 0} />)}
        </svg>
      ))}
    </span>
  );
}

/** Cartel de radar: el de velocidad máxima (anillo rojo con el número) o, si no se sabe la máxima, una cámara. */
export function CamSign({ max, size = 44 }: { max: number; size?: number }) {
  return (
    <svg className="drive-sign" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle className="drive-sign-plate" cx="12" cy="12" r="10" strokeWidth="3" />
      {max ? (
        <text x="12" y="15.6" textAnchor="middle" fontSize={max >= 100 ? 8.5 : 10} fontWeight="800">{max}</text>
      ) : (
        <path className="drive-sign-cam" d="M6.5 9.5 h8 v6 h-8 z M14.5 11.5 l3 -1.8 v5.6 l-3 -1.8" />
      )}
    </svg>
  );
}

/** Semáforo de tres luces, con la roja y la verde marcadas. */
export function LightSign({ size = 44 }: { size?: number }) {
  return (
    <svg className="drive-light" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="1.5" width="10" height="21" rx="3" fill="#111" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="12" cy="6.5" r="2.3" fill="#e5483a" />
      <circle cx="12" cy="12" r="2.3" fill="#e8b630" opacity="0.45" />
      <circle cx="12" cy="17.5" r="2.3" fill="#3fbf6a" />
    </svg>
  );
}
