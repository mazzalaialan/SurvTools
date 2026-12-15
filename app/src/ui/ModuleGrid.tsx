import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { toggleCollapsed, useCollapsed } from './homeCollapsed';
import { useCapabilities } from '@/core/capabilities/capabilities';
import { useSettings } from '@/core/settings/settings';
import { MODULES, moduleStatus, type ModuleStatus, type Section } from '@/modules/registry';
import { applyOrder, moveId, saveModuleOrder, useModuleOrders } from './moduleOrder';

/** Cuánto hay que mantener apretada una tarjeta para moverla, y cuánto se puede correr el dedo antes (si no, es desplazar la página). */
const HOLD_MS = 450;
const SLOP_PX = 10;

/** `collapsible` (solo en el inicio): el título de cada grupo lo contrae o lo despliega, como las secciones. */
export function ModuleGrid({ section, collapsible = false }: { section: Section; collapsible?: boolean }) {
  const collapsed = useCollapsed();
  const { t } = useTranslation();
  const caps = useCapabilities((s) => s.caps);
  const settings = useSettings((s) => s.settings);
  const orders = useModuleOrders();
  const capNames = (list: string[]) => list.map((c) => t(`capabilities.${c}`)).join(', ');

  function badge(status: ModuleStatus): string | null {
    switch (status.kind) {
      case 'available':
        return null;
      case 'soon':
        return t('status.soon');
      case 'unavailable':
        return t('status.unavailable', { caps: capNames(status.missing) });
      case 'degraded':
        return t('status.degraded', { caps: capNames(status.missing) });
    }
  }

  const list = MODULES.filter((m) => m.section === section && !(m.hideWhenOff && !settings[m.hideWhenOff]));
  // Módulos agrupados (p. ej. Plantas: «Huerta» y «Plantas silvestres»): un título y una grilla por grupo, en el orden en que aparecen.
  const groups = [...new Set(list.map((m) => m.group ?? ''))];
  if (groups.length > 1 || groups[0]) {
    return (
      <>
        {groups.map((g) => (
          <section key={g} className="stack" style={{ gap: 'var(--sp-2)' }}>
            {g && (
              <h2 className="section-title">
                {collapsible ? (
                  <button type="button" className="section-toggle" aria-expanded={!collapsed.includes(`${section}/${g}`)} onClick={() => toggleCollapsed(`${section}/${g}`)} data-testid={`home-section-${section}-${g}`}>
                    {t(`moduleGroups.${g}`)}
                    <ChevronDown size={16} aria-hidden />
                  </button>
                ) : (
                  t(`moduleGroups.${g}`)
                )}
              </h2>
            )}
            {!(collapsible && collapsed.includes(`${section}/${g}`)) && grid(list.filter((m) => (m.group ?? '') === g), `${section}/${g}`, 'h3')}
          </section>
        ))}
      </>
    );
  }
  return grid(list, `${section}/`, 'h2');

  // El título de la tarjeta sigue al de arriba: h3 bajo el h2 de un grupo, h2 si va directo bajo el h1 de la página (lector de pantalla).
  function grid(mods: typeof list, key: string, Title: 'h2' | 'h3') {
  return (
    <SortableGrid section={section} gridKey={key} ids={applyOrder(mods, orders[key]).map((m) => m.id)}>
      {(id) => {
        const m = mods.find((x) => x.id === id)!;
        // Mientras se detectan las capacidades, se asume que están para no parpadear a "no disponible".
        const status: ModuleStatus = caps
          ? moduleStatus(m, caps)
          : m.implemented
            ? { kind: 'available' }
            : { kind: 'soon' };
        const Icon = m.icon;
        const label = badge(status);
        const body: ReactNode = (
          <>
            {/* Ícono y título en una fila: la tarjeta queda más baja y entran más módulos por pantalla. */}
            <div className="module-head">
              <Icon className="icon" size={24} aria-hidden />
              {/* Con variante por país si la hay (p. ej. «Caza por región» en Chile: `title_CL`). */}
              <Title>{t(`modules.${m.id}.title`, { context: settings.country })}</Title>
            </div>
            <p>{t(`modules.${m.id}.desc`)}</p>
            {label && <span className="badge">{label}</span>}
          </>
        );
        const usable = m.path && (status.kind === 'available' || status.kind === 'degraded');
        return usable ? (
          <Link to={m.path!} className="module-card" data-status={status.kind} data-mod={m.id} draggable={false}>
            {body}
          </Link>
        ) : (
          <article className="module-card" data-status={status.kind} data-mod={m.id}>
            {body}
          </article>
        );
      }}
    </SortableGrid>
  );
  }
}

/**
 * Grilla que se reordena manteniendo apretada una tarjeta (HOLD_MS) y arrastrándola; al soltar, el orden queda guardado en el
 * dispositivo (moduleOrder.ts). Si el dedo se mueve antes de tiempo, es un desplazamiento normal de la página; mientras se arrastra,
 * la página no se desplaza y el toque no abre la tarjeta.
 */
function SortableGrid({ section, gridKey, ids, children }: { section: Section; gridKey: string; ids: string[]; children: (id: string) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  const dragging = useRef<{ id: string; order: string[] } | null>(null);
  const swallowClick = useRef(false);

  // Mientras se arrastra, que el dedo no desplace la página (hace falta un oyente no pasivo: los de React lo son).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (dragging.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  const finish = () => {
    cancelPress();
    const d = dragging.current;
    if (!d) return;
    dragging.current = null;
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 400);
    if (d.order.join() !== ids.join()) saveModuleOrder(gridKey, d.order);
    setDragId(null);
    setLive(null);
  };
  const cardAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-mod]');
    return el && ref.current?.contains(el) ? el.dataset.mod! : null;
  };

  const order = live ?? ids;
  return (
    <div
      ref={ref}
      className="module-grid"
      data-section={section}
      data-sorting={dragId ? '' : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const id = (e.target as HTMLElement).closest<HTMLElement>('[data-mod]')?.dataset.mod;
        if (!id) return;
        cancelPress();
        const timer = window.setTimeout(() => {
          press.current = null;
          dragging.current = { id, order: ids };
          setDragId(id);
          setLive(ids);
          navigator.vibrate?.(15);
        }, HOLD_MS);
        press.current = { id, x: e.clientX, y: e.clientY, timer };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) cancelPress();
        const d = dragging.current;
        if (!d) return;
        const over = cardAt(e.clientX, e.clientY);
        if (!over || over === d.id) return;
        const next = moveId(d.order, d.id, over);
        if (next !== d.order) {
          d.order = next;
          setLive(next);
        }
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onContextMenu={(e) => {
        // El menú del enlace (Android) sale con el mismo gesto: no, si se está por mover o moviendo una tarjeta.
        if (press.current || dragging.current) e.preventDefault();
      }}
      onClickCapture={(e) => {
        if (swallowClick.current) {
          e.preventDefault();
          e.stopPropagation();
          swallowClick.current = false;
        }
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      {order.map((id) => (
        <div key={id} className="module-slot" data-dragging={id === dragId ? '' : undefined}>
          {children(id)}
        </div>
      ))}
    </div>
  );
}
