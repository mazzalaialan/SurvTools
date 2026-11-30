import type { ImgHTMLAttributes } from 'react';
import { usePackPhoto } from '@/core/storage/packPhotos';

/**
 * `<img>` para las fotos de los paquetes que se bajan aparte (Plantas, Hongos, Fauna, Pesca): las muestra desde el teléfono si se bajó el
 * paquete y, si no, desde internet (ver core/storage/packPhotos.ts). Cualquier otra imagen pasa igual.
 */
export function PackImg({ src, alt, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const url = usePackPhoto(src);
  if (!url) return null;
  return <img src={url} alt={alt} {...rest} />;
}
