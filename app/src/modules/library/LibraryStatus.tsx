import { useTranslation } from 'react-i18next';
import { BookOpen } from 'lucide-react';
import { formatBytes } from '@/modules/emergency/countryDownload';
import { useLibrary } from './store';

/**
 * Portada de la Biblioteca: cuántos libros hay bajados y cuánto ocupan en el dispositivo (revisión en el celular, 2026-11-30: la
 * pantalla tenía dos tarjetas y el resto vacío). La búsqueda sigue siendo la tarjeta «Buscar en los libros», para no tener dos.
 */
export function LibraryStatus() {
  const { t, i18n } = useTranslation();
  const ready = useLibrary((s) => s.ready);
  const installed = useLibrary((s) => s.installed);
  if (!ready) return null;
  const n = installed.size;
  const bytes = [...installed.values()].reduce((sum, b) => sum + (b.bytes || 0), 0);
  return (
    <p className="card library-status" data-testid="library-status">
      <BookOpen size={20} aria-hidden />
      <span>{n > 0 ? t('libraryStatus.status', { count: n, size: formatBytes(bytes, i18n.language) }) : t('libraryStatus.empty')}</span>
    </p>
  );
}
