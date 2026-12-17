import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react';

/**
 * Emisoras favoritas de Radio AM/FM (pedido del dueño, 2026-12-17). Se guardan solo en este dispositivo (localStorage), como el orden de las
 * tarjetas: con la URL de la transmisión, así se ven y se escuchan aunque el lugar elegido cambie.
 */
export interface FavoriteStation {
  key: string;
  name: string;
  sub: string;
  url: string;
}

const KEY = 'vikarg.radioFavorites';

function read(): FavoriteStation[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is FavoriteStation => !!x && typeof x.key === 'string' && typeof x.url === 'string') : [];
  } catch {
    return [];
  }
}

let favorites = read();
const listeners = new Set<() => void>();

export function toggleFavorite(s: FavoriteStation): void {
  favorites = favorites.some((f) => f.key === s.key) ? favorites.filter((f) => f.key !== s.key) : [...favorites, s];
  try {
    localStorage.setItem(KEY, JSON.stringify(favorites));
  } catch {
    /* sin almacenamiento: vale hasta cerrar la app */
  }
  listeners.forEach((l) => l());
}

export function useFavorites(): FavoriteStation[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => favorites,
  );
}

export function FavoriteButton({ station }: { station: FavoriteStation }) {
  const { t } = useTranslation();
  const on = useFavorites().some((f) => f.key === station.key);
  const label = t(on ? 'radio.amFm.unfavorite' : 'radio.amFm.favorite', { name: station.name });
  return (
    <button type="button" className="icon-btn" onClick={() => toggleFavorite(station)} aria-pressed={on} aria-label={label} title={label} data-testid="radio-fav">
      <Star size={18} aria-hidden fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}
