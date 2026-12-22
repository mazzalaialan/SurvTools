import type { TFunction } from 'i18next';
import { blobStore } from '@/core/db/repository';
import type { Attachment, MedicalProfile } from '@/core/model/types';
import { deliverFile } from '@/ui/files';
import { makeMedicalPdf } from './medicalPdf';
import { medicalSheet, type SheetContext } from './medicalSheet';

/** Arma el PDF de una ficha (con su foto, si tiene) y lo entrega (compartir o descargar). Devuelve el aviso para mostrar. */
export async function exportMedicalPdf(profile: MedicalProfile, photo: Attachment | undefined, ctx: SheetContext): Promise<string | null> {
  const t: TFunction = ctx.t;
  try {
    const sheet = medicalSheet(profile, ctx);
    let image: ImageBitmap | null = null;
    if (photo) {
      const bytes = await blobStore.get(photo.id).catch(() => undefined);
      if (bytes) image = await createImageBitmap(new Blob([bytes], { type: photo.mime })).catch(() => null);
    }
    const date = new Intl.DateTimeFormat(ctx.language, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${ctx.today}T12:00:00`));
    const { pdf, pages } = await makeMedicalPdf({
      sheet,
      appName: t('app.name'),
      motto: t('app.motto'),
      subtitle: t('medical.pdf.made', { date }),
      allergiesLabel: t('medical.allergies'),
      footer: t('medical.pdf.footer', { app: t('app.name') }),
      pageLabel: (page, total) => t('kitCompare.pdfPage', { page, total }),
      photo: image,
    });
    image?.close();
    const name = `${sheet.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'ficha'}.pdf`;
    await deliverFile(pdf as Uint8Array<ArrayBuffer>, name, 'application/pdf');
    return t('medical.pdf.ready', { count: pages });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    return t('medical.pdf.failed');
  }
}
