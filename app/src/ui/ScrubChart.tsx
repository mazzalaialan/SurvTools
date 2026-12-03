import { X } from 'lucide-react';
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Punto del gráfico en las unidades del dibujo (0…W de ancho, 0…H de alto, de arriba hacia abajo). */
export interface ScrubPoint {
  x: number;
  y: number;
}

/** El punto con la x más cercana (los puntos vienen ordenados por x). */
export function nearestIndex(points: ScrubPoint[], x: number): number | null {
  if (!points.length) return null;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.x < x) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo]!.x - x) <= Math.abs(points[hi]!.x - x) ? lo : hi;
}

interface Props {
  points: ScrubPoint[];
  /** Lo que se lee del punto elegido (por ejemplo «1.234 m a 3,2 km del inicio»). */
  readout: (i: number) => string;
  /** Una etiqueta de color al lado del valor (por ejemplo la zona de pulso). */
  badge?: (i: number) => { text: string; color: string } | null;
  /** El pie del gráfico cuando no hay ningún punto elegido. */
  caption: ReactNode;
  label: string;
  testId: string;
  /** El dibujo: va dentro del SVG, debajo de la marca. */
  children: ReactNode;
  W?: number;
  H?: number;
}

/**
 * Gráfico que se toca para leer un valor (pedido del dueño, 2026-12-03): al tocar o arrastrar el dedo de costado aparece una línea vertical con un
 * punto y abajo se lee el valor de ese lugar. El dedo de arriba hacia abajo sigue moviendo la pantalla. Con el teclado: flechas para moverse
 * (con Mayúsculas, de a 10) y Escape para quitar la marca.
 */
export function ScrubChart({ points, readout, badge, caption, label, testId, children, W = 300, H = 80 }: Props) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked === null || !points.length ? null : Math.min(picked, points.length - 1);
  const p = sel === null ? null : points[sel]!;
  const chip = sel === null ? null : (badge?.(sel) ?? null);
  const text = sel === null ? undefined : chip ? `${readout(sel)} · ${chip.text}` : readout(sel);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    setPicked(nearestIndex(points, ((e.clientX - r.left) / r.width) * W));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const from = sel ?? (e.key === 'ArrowRight' ? -1 : points.length);
      setPicked(Math.max(0, Math.min(points.length - 1, from + (e.key === 'ArrowRight' ? step : -step))));
    } else if (e.key === 'Escape' && sel !== null) {
      setPicked(null);
    }
  };

  return (
    <>
      <div
        className="chart-scrub"
        data-testid={`${testId}-scrub`}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, points.length - 1)}
        aria-valuenow={sel ?? 0}
        aria-valuetext={text}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) pick(e);
        }}
        onKeyDown={onKey}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {children}
          {p && <line x1={p.x} x2={p.x} y1={0} y2={H} className="chart-scrub-line" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* El punto va fuera del SVG: con el dibujo estirado, un círculo adentro saldría ovalado. */}
        {p && <span className="chart-scrub-dot" style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }} />}
      </div>
      {sel === null ? (
        <figcaption className="hint">{caption}</figcaption>
      ) : (
        <figcaption className="chart-readout" data-testid={`${testId}-at`}>
          <span className="chart-readout-text">
            {readout(sel)}
            {chip && (
              <span className="chart-chip" style={{ background: chip.color }}>
                {chip.text}
              </span>
            )}
          </span>
          <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={() => setPicked(null)}>
            <X size={16} aria-hidden="true" />
          </button>
        </figcaption>
      )}
    </>
  );
}
