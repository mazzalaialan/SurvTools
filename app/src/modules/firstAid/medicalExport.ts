import type { TFunction } from 'i18next';
import { blobStore } from '@/core/db/repository';
import type { Attachment, MedicalProfile } from '@/core/model/types';
import type { PdfFile } from '@/ui/PdfActions';
import { makeMedicalPdf } from './medicalPdf';
import { medicalSheet, type SheetContext } from './medicalSheet';

/** Arma el PDF de una ficha (con su foto, si tiene); `null` si no se pudo. Abrirlo, compartirlo o bajarlo lo elige la persona. */
export async function buildMedicalPdf(profile: MedicalProfile, photo: Attachment | undefined, ctx: SheetContext): Promise<PdfFile | null> {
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
    return { pdf: pdf as Uint8Array<ArrayBuffer>, name, pages };
  } catch {
    return null;
  }
}
