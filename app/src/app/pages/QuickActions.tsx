import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CircleDot, Hospital, Navigation, Siren } from 'lucide-react';

/**
 * Lo que más se usa en el campo, a un toque: en el inicio y, en una fila compacta, arriba de cada categoría (pedido del dueño,
 * 2026-12-17). Pedir ayuda y servicios cercanos van en el color de emergencia (rojo).
 */
export function QuickActions({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const items = [
    { to: '/first-aid/location', icon: Siren, label: t('home.quick.emergency'), danger: true },
    { to: '/first-aid/contacts/nearby', icon: Hospital, label: t('home.quick.nearby'), danger: true },
    // Punto dentro de un círculo: se lee «grabar» (el círculo vacío parecía un botón de opción; revisión, 2026-11-30).
    { to: '/orientation/tracks', icon: CircleDot, label: t('home.quick.record') },
    { to: '/orientation/waypoints', icon: Navigation, label: t('home.quick.goTo') },
  ];
  return (
    <nav className={`quick-actions${compact ? ' quick-compact' : ''}`} aria-label={t('home.quick.title')} data-testid="quick-actions">
      {items.map(({ to, icon: Icon, label, danger }) => (
        <Link key={to} to={to} className={`btn quick-action${danger ? ' quick-danger' : ''}`}>
          <Icon size={compact ? 20 : 22} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
