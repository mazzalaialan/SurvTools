import { useTranslation } from 'react-i18next';
import photos from './crop-photos.json';

/**
 * Foto de un cultivo (tools/garden-data/photos.mjs): grande con su crédito en la ficha, o miniatura en las listas (calendario,
 * canteros). Sin foto, no muestra nada (las listas siguen con el punto de color de la familia).
 */
type Photo = { image: string; author?: string; license?: string; url?: string };
const PHOTOS = photos as Record<string, Photo>;

export const hasCropPhoto = (id: string) => !!PHOTOS[id];
/** URL de la foto (para usarla de fondo, p. ej. en los cuadros del cantero), o null. */
export const cropPhotoUrl = (id: string) => (PHOTOS[id] ? `${import.meta.env.BASE_URL}garden/${PHOTOS[id].image}` : null);

export function CropThumb({ id }: { id: string }) {
  const p = PHOTOS[id];
  if (!p) return null;
  return <img className="crop-thumb" src={`${import.meta.env.BASE_URL}garden/${p.image}`} alt="" loading="lazy" width={48} height={32} />;
}

export function CropPhoto({ id, alt }: { id: string; alt: string }) {
  const { t } = useTranslation();
  const p = PHOTOS[id];
  if (!p) return null;
  return (
    <figure className="fauna-photo" data-testid="crop-photo">
      <img src={`${import.meta.env.BASE_URL}garden/${p.image}`} alt={alt} />
      {p.author && (
        <figcaption className="muted">
          {t('fauna.photo')}{' '}
          {p.url ? (
            <a href={p.url} target="_blank" rel="noreferrer">
              {p.author}
            </a>
          ) : (
            p.author
          )}
          {p.license && `, ${p.license}`}
        </figcaption>
      )}
    </figure>
  );
}
