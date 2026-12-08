import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Flame, Footprints } from 'lucide-react';
import { useSettings } from '@/core/settings/settings';
import { useToday } from './useToday';

/**
 * La racha en el inicio, primero en la tarjeta de Alertas (pedido del dueño, para incentivar). Solo si Health Connect ya dio el permiso de
 * pasos: el inicio no pide permisos. Lleva a la ficha «Hoy».
 */
export function StreakLine() {
  const { t, i18n } = useTranslation();
  const goal = useSettings((s) => s.settings.stepGoal);
  const { state } = useToday();
  if (state.kind !== 'ready') return null;
  const { streak, steps } = state.data;
  const n = (x: number) => x.toLocaleString(i18n.language);
  return (
    <Link to="/training/today" className="today-home" data-testid="home-streak">
      {streak.days > 0 ? <Flame size={22} aria-hidden /> : <Footprints size={22} aria-hidden />}
      <span>
        {streak.days > 0 && <strong>{t('today.streak', { count: streak.days })}</strong>}
        <span className="hint">
          {streak.todayDone ? t('today.homeDone', { steps: n(steps) }) : t('today.homeLeft', { steps: n(steps), goal: n(goal), left: n(streak.left) })}
        </span>
      </span>
    </Link>
  );
}
