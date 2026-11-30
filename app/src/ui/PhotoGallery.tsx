import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PackImg } from '@/ui/PackImg';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Images, X } from 'lucide-react';
import { pushBack } from './backStack';

/**
 * Visor a pantalla completa para recorrer una lista con fotos (los animales o las plantas de mi zona): foto grande, nombre, datos clave
 * y «pasar página» con las flechas, deslizando el dedo o con el teclado (← →, Esc). El botón «Ver ficha» abre la ficha completa.
 */
export interface GalleryItem {
  id: string;
  title: string;
  subtitle?: ReactNode;
  /** Etiquetas destacadas (venenosa, transmite enfermedades…). */
  badges?: ReactNode;
  image?: string;
  /** Varias fotos (p. ej. planta, fruto, flor, hojas): se cambian con los botones de abajo de la foto (deslizar pasa de elemento). */
  images?: { src: string; label: string }[];
  href: string;
}

export function PhotoGallery({ items, start, onClose }: { items: GalleryItem[]; start: number; onClose: () => void }) {
  const { t } = useTranslation();
  const [i, setI] = useState(Math.min(Math.max(0, start), items.length - 1));
  const touch = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const it = items[i]!;
  const [part, setPart] = useState(0);
  const go = (d: number) => {
    setPart(0);
    setI((x) => (x + d + items.length) % items.length);
  };
  const photos = it.images?.length ? it.images : it.image ? [{ src: it.image, label: '' }] : [];
  const shown = photos[Math.min(part, photos.length - 1)];
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', key);
    // Foco al botón de cerrar al abrir, y de vuelta a donde estaba al cerrar (lector de pantalla y teclado).
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    // El botón «atrás» de la app nativa cierra el visor.
    const off = pushBack(() => onCloseRef.current());
    return () => {
      window.removeEventListener('keydown', key);
      off();
      before?.focus?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      className="gallery"
      role="dialog"
      aria-modal="true"
      aria-label={t('gallery.label')}
      data-testid="gallery"
      onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const x0 = touch.current;
        const x1 = e.changedTouches[0]?.clientX;
        touch.current = null;
        if (x0 == null || x1 == null || Math.abs(x1 - x0) < 50) return;
        go(x1 < x0 ? 1 : -1);
      }}
    >
      <div className="gallery-top">
        <span className="gallery-count" data-testid="gallery-count" aria-live="polite">
          {t('gallery.count', { n: i + 1, total: items.length })}
        </span>
        <button ref={closeRef} type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose} data-testid="gallery-close">
          <X size={24} aria-hidden />
        </button>
      </div>
      <div className="gallery-photo">{shown ? <PackImg src={shown.src} alt={`${it.title}${shown.label ? ` (${shown.label})` : ''}`} /> : <span className="muted">{t('gallery.noPhoto')}</span>}</div>
      {photos.length > 1 && (
        <div className="chips gallery-parts" role="group" aria-label={t('gallery.parts')}>
          {photos.map((ph, k) => (
            <button key={k} type="button" className="chip" aria-pressed={k === part} onClick={() => setPart(k)} data-testid={`gallery-part-${k}`}>
              {ph.label}
            </button>
          ))}
        </div>
      )}
      <div className="gallery-info">
        <h2 className="gallery-title" data-testid="gallery-title">
          {it.title}
        </h2>
        {it.badges && <div className="gallery-badges">{it.badges}</div>}
        {it.subtitle && <p className="gallery-sub">{it.subtitle}</p>}
        <div className="gallery-nav">
          <button type="button" className="btn gallery-arrow" aria-label={t('gallery.prev')} onClick={() => go(-1)} data-testid="gallery-prev">
            <ChevronLeft size={28} aria-hidden />
          </button>
          <Link className="btn btn-primary" to={it.href} onClick={onClose}>
            {t('gallery.open')}
          </Link>
          <button type="button" className="btn gallery-arrow" aria-label={t('gallery.next')} onClick={() => go(1)} data-testid="gallery-next">
            <ChevronRight size={28} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Botón «Ver en pantalla grande (N)» que abre el visor con esos elementos (uno por categoría o por lista). */
/** `compact`: solo el ícono y la cantidad, para el encabezado de un desplegable (el texto completo queda como nombre accesible). */
/** `all`: el botón de «todas» de la lista (no el de un grupo): dice «Ver todas en pantalla grande». */
export function GalleryButton({ items, testId = 'gallery-open', compact = false, all = false }: { items: GalleryItem[]; testId?: string; compact?: boolean; all?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <>
      {compact ? (
        <button type="button" className="btn gallery-icon-btn" onClick={() => setOpen(0)} data-testid={testId} aria-label={`${t('gallery.show')} (${items.length})`} title={t('gallery.show')}>
          <Images size={18} aria-hidden /> <span aria-hidden>{items.length}</span>
        </button>
      ) : (
        <button type="button" className="btn zone-gallery-btn" onClick={() => setOpen(0)} data-testid={testId}>
          <Images size={18} aria-hidden /> {t(all ? 'gallery.showAll' : 'gallery.show')} ({items.length})
        </button>
      )}
      {open !== null && <PhotoGallery items={items} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}
