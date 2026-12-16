import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { Waypoint } from '@/core/model/types';
import { GoTo } from './GoToPage';

/** Ir a unas coordenadas que no son un waypoint guardado (por ejemplo un hospital de "Buscar cercanos"). */
export function GoToPointPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const view = params.get('view') === 'map' ? 'map' : params.get('view') === '3d' ? '3d' : undefined;
  const name = params.get('name')?.trim() || t('goto.pointName');
  const valid = params.has('lat') && params.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const target = useMemo<Waypoint | null>(
    () => (valid ? ({ id: 'temp-point', name, lat, lon, alt: null, icon: 'pin', notes: '', rainAlerts: false, createdAt: 0, updatedAt: 0 } as unknown as Waypoint) : null),
    [valid, lat, lon, name],
  );
  if (!target) {
    return (
      <p className="empty">
        {t('waypoints.notFound')} <Link to="/first-aid">{t('common.back')}</Link>
      </p>
    );
  }
  // ?back=/ruta: a dónde vuelve (por ejemplo la pantalla Grupo); solo rutas de la app.
  const back = params.get('back');
  const backTo = back?.startsWith('/') && !back.startsWith('//') ? back : '/first-aid/contacts/nearby';
  return <GoTo target={target} backTo={backTo} initialView={view} />;
}
