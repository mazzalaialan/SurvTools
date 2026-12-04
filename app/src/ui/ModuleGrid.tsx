import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useCapabilities } from '@/core/capabilities/capabilities';
import { useSettings } from '@/core/settings/settings';
import { MODULES, moduleStatus, type ModuleStatus, type Section } from '@/modules/registry';

export function ModuleGrid({ section }: { section: Section }) {
  const { t } = useTranslation();
  const caps = useCapabilities((s) => s.caps);
  const settings = useSettings((s) => s.settings);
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
            {g && <h2 className="section-title">{t(`moduleGroups.${g}`)}</h2>}
            {grid(list.filter((m) => (m.group ?? '') === g))}
          </section>
        ))}
      </>
    );
  }
  return grid(list);

  function grid(mods: typeof list) {
  return (
    <div className="module-grid" data-section={section}>
      {mods.map((m) => {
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
              <h3>{t(`modules.${m.id}.title`, { context: settings.country })}</h3>
            </div>
            <p>{t(`modules.${m.id}.desc`)}</p>
            {label && <span className="badge">{label}</span>}
          </>
        );
        const usable = m.path && (status.kind === 'available' || status.kind === 'degraded');
        return usable ? (
          <Link key={m.id} to={m.path!} className="module-card" data-status={status.kind}>
            {body}
          </Link>
        ) : (
          <article key={m.id} className="module-card" data-status={status.kind}>
            {body}
          </article>
        );
      })}
    </div>
  );
  }
}
